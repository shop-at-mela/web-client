const { Readable } = require('stream');
const sharetribeSdk = require('sharetribe-flex-sdk');
const { SitemapIndexStream, SitemapStream, streamToPromise } = require('sitemap');
const log = require('../log.js');
const { createTTLCache } = require('../api-util/cache.js');
const { getRootURL } = require('../api-util/rootURL.js');
const sdkUtils = require('../api-util/sdk.js');
const { createSlug } = require('../api-util/slug.js');
const { getExtractors } = require('../importer.js');

const isSitemapDisabled = process.env.SITEMAP_DISABLED === 'true';
const dev = process.env.REACT_APP_ENV === 'development';

///////////////////////////////////////////////////////////////////////////////
// This file generates sitemaps.                                             //
// 1. The robotsTxt.js adds link to the sitemap-index.xml                    //
// 2. sitemap-index.xml links to 2 sub sitemaps (search-console PRD R3-4):   //
//   a. sitemap-default.xml                                                  //
//     - Contains links to public built-in pages of the client app.          //
//     - It also shows landing-page, terms-of-service and privacy-policy     //
//       pages as they have fixed paths unlike other CMS pages.              //
//     - Mela: also lists /brands, every /brands/:slug (slugs come from      //
//       src/config/configBrands.js via the server bundle) and the           //
//       /categories pages (from the hosted listing-categories.json asset).  //
//     - /signup, /login and /s are intentionally omitted (/s is noindex).   //
//   b. sitemap-recent-listings.xml                                          //
//     - Max 10 000 published listings, as canonical /l/:slug/:id URLs       //
//       (cached 6 hours; /l/:id would be a 301). Warmed at server start,    //
//       one build at a time, stale copy served while it rebuilds (R3-5).    //
//   sitemap-recent-pages.xml was removed (always empty: every CMS page has  //
//   a fixed path listed in sitemap-default.xml). The route now 404s.        //
//                                                                           //
// Only 200, indexable, non-empty pages are listed: empty categories and     //
// empty occasion pages send noindex, so they are left out (R3-1 to R3-3).   //
//                                                                           //
// Note: There's simple memory cache in use (ttl = 1 day).                   //
//       These middlewares also add cache control headers, but googlebot     //
//       does not respect those.                                             //
//       Other tags than <loc> are omitted:                                  //
//       - Google ignores <priority> and <changefreq> values.                //
//       - Google uses the <lastmod> value only if it's consistently and     //
//         verifiably accurate. This is hard to detect reliably on API level //
//         as data entity might have changed, but page UI is not.            //
///////////////////////////////////////////////////////////////////////////////

// The default sitemap (/sitemap-default.xml) contains public built-in pages.
// If you create new pages that are accessible by unauthenticated user,
// you can add them here.
//
// Note 1: The value of these key-value pairs should be:
//         { url: '/path/to/the/page' }
//
// Note 2: landing page (/), /terms-of-service, and /privacy-policy are fixed routes on this client app
//       even though the content comes from hosted assets
//
// Note 3: You can add relevant searches here
//         E.g. searchHats: { url: '/s?pub_category=hats' },
const defaultPublicPaths = {
  landingPage: { url: '/' },
  termsOfService: { url: '/terms-of-service' },
  privacyPolicy: { url: '/privacy-policy' },
  // Code-owned page (src/containers/AboutPage), not a Console CMS page
  about: { url: '/p/about' },
};

// Mela-specific public pages. Not shown in private marketplace mode
// (the routes require auth there).
const publicDirectoryPaths = {
  brands: { url: '/brands' },
  categories: { url: '/categories' },
  gifts: { url: '/gifts' },
};

const EMPTY_URLSET = `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml"></urlset>`;

/**
 * Brand page paths (/brands/:slug). Brand slugs live in src/config/configBrands.js,
 * which is ESM and part of the app bundle, so they are read through the server
 * bundle entrypoint (same one the SSR renderer uses). Returns null if unavailable.
 */
const loadBrandPaths = () => {
  try {
    const { getAllBrandSlugs } = getExtractors().nodeExtractor.requireEntrypoint();
    if (typeof getAllBrandSlugs !== 'function') {
      return null;
    }
    return getAllBrandSlugs().map(slug => ({ url: `/brands/${encodeURIComponent(slug)}` }));
  } catch (e) {
    log.error(e, 'sitemap-default-brand-slugs-failed');
    return null;
  }
};

/**
 * Category page paths from the hosted listing-categories.json tree:
 * /categories/:category and /categories/:category/:subcategory.
 *
 * @param {Array} categories nested categories: [{ id, subcategories: [...] }]
 * @returns {Array<{url: string, query: Object}>} query = the listings filter the page uses
 */
const categoryPaths = categories =>
  (Array.isArray(categories) ? categories : []).flatMap(cat => {
    if (!cat?.id) {
      return [];
    }
    const base = `/categories/${encodeURIComponent(cat.id)}`;
    const subs = (Array.isArray(cat.subcategories) ? cat.subcategories : [])
      .filter(sub => sub?.id)
      .map(sub => ({
        url: `${base}/${encodeURIComponent(sub.id)}`,
        query: { pub_categoryLevel1: cat.id, pub_categoryLevel2: sub.id },
      }));
    return [{ url: base, query: { pub_categoryLevel1: cat.id } }, ...subs];
  });

const loadCategoryPaths = sdk =>
  sdk
    .assetsByAlias({ paths: ['/listings/listing-categories.json'], alias: 'latest' })
    .then(response => categoryPaths(response?.data?.data?.[0]?.attributes?.data?.categories))
    .catch(e => {
      log.error(e, 'sitemap-default-categories-failed');
      return null;
    });

/**
 * Occasion page entries (/occasions/:slug) with the listings filter GiftingPage uses
 * (GiftingPage.duck.js: pub_occasion has_any:<slug>). Slugs come from the app bundle
 * (getOccasionSlugs: curated copy + listing config labels). Returns null if unavailable.
 *
 * @param {Array<String>} slugs
 * @returns {Array<{url: string, query: Object}>}
 */
const occasionEntries = slugs =>
  (Array.isArray(slugs) ? slugs : [])
    .filter(slug => typeof slug === 'string' && slug)
    .map(slug => ({
      url: `/occasions/${encodeURIComponent(slug)}`,
      query: { pub_occasion: `has_any:${slug}` },
    }));

const loadOccasionEntries = () => {
  try {
    const { getOccasionSlugs } = getExtractors().nodeExtractor.requireEntrypoint();
    if (typeof getOccasionSlugs !== 'function') {
      return null;
    }
    return occasionEntries(getOccasionSlugs());
  } catch (e) {
    log.error(e, 'sitemap-default-occasion-slugs-failed');
    return null;
  }
};

const NON_EMPTY_CHECK_CONCURRENCY = 5;

/**
 * Whether a listings filter matches at least one published listing.
 * Resolves true/false, or null when the check failed (unknown).
 */
const hasListings = (sdk, query) =>
  sdk.listings
    .query({ ...query, page: 1, perPage: 1, 'fields.listing': ['title'] })
    .then(response => {
      const totalItems = response?.data?.meta?.totalItems;
      const count = Number.isFinite(totalItems) ? totalItems : (response?.data?.data || []).length;
      return count > 0;
    })
    .catch(e => {
      log.error(e, 'sitemap-non-empty-check-failed');
      return null;
    });

/**
 * Keep only entries whose page has listings. The pages send noindex only when they are
 * confirmed empty (not on an error), so an entry whose check failed is kept, and the
 * result is reported incomplete so the caller doesn't cache it.
 *
 * @param {Array<{url: string, query: Object}>} entries
 * @param {Object} sdk
 * @returns {Promise<{paths: Array<{url: string}>, complete: boolean}>}
 */
const filterNonEmpty = async (entries, sdk) => {
  const paths = [];
  let complete = true;
  const list = entries || [];
  for (let i = 0; i < list.length; i += NON_EMPTY_CHECK_CONCURRENCY) {
    const batch = list.slice(i, i + NON_EMPTY_CHECK_CONCURRENCY);
    const results = await Promise.all(batch.map(entry => hasListings(sdk, entry.query)));
    results.forEach((result, j) => {
      if (result === null) {
        complete = false;
      }
      if (result !== false) {
        paths.push({ url: batch[j].url });
      }
    });
  }
  return { paths, complete };
};

// Time-to-live (ttl) is set to one day aka 86400 seconds
const ttl = 86400; // seconds
const cache = createTTLCache(ttl);

// Listings change more often (re-harvests close and delete them), so their sitemap is
// rebuilt every 6 hours.
const listingsTtl = 21600; // seconds
const listingsCache = createTTLCache(listingsTtl);

const LISTINGS_PER_PAGE = 100;
const MAX_LISTING_PAGES = 100; // 10 000 listings
const LISTING_CAP_WARN_RATIO = 0.8;

/**
 * Canonical sitemap paths for listings: l/:slug/:id, with the slug built from the title
 * exactly as the client does (search-console-indexing-fixes-prd.md R1-2). The bare
 * /l/:id answers with a 301, so it must not be listed.
 *
 * @param {Array<Object>} listings listing entities with attributes.title
 * @returns {Array<String>}
 */
const listingSitemapPaths = listings =>
  (listings || [])
    .filter(l => l?.id?.uuid)
    .map(l => `l/${createSlug(l.attributes?.title || '')}/${l.id.uuid}`);

/**
 * Page through published listings (titles only) and return their sitemap paths.
 * listings.query returns published listings only, so closed listings drop out.
 *
 * @param {Object} sdk
 * @returns {Promise<Array<String>>}
 */
const queryAllListingPaths = async sdk => {
  const paths = [];
  let page = 1;
  let totalPages = 1;
  do {
    const response = await sdk.listings.query({
      page,
      perPage: LISTINGS_PER_PAGE,
      'fields.listing': ['title'],
    });
    paths.push(...listingSitemapPaths(response?.data?.data));
    totalPages = response?.data?.meta?.totalPages || 1;
    page += 1;
  } while (page <= totalPages && page <= MAX_LISTING_PAGES);
  if (paths.length >= LISTINGS_PER_PAGE * MAX_LISTING_PAGES * LISTING_CAP_WARN_RATIO) {
    // Time to split the listings sitemap (search-console PRD R3-5)
    log.error(
      new Error(
        `Listings sitemap has ${paths.length} URLs, near the ${LISTINGS_PER_PAGE *
          MAX_LISTING_PAGES} cap`
      ),
      'sitemap-listings-near-cap'
    );
  }
  return paths;
};

/**
 * Child sitemaps listed in sitemap-index.xml. sitemap-recent-pages.xml is not listed:
 * it was always empty (search-console PRD R3-4).
 *
 * @param {Boolean} isPrivateMarketplace
 * @returns {Array<String>}
 */
const sitemapIndexPaths = isPrivateMarketplace =>
  isPrivateMarketplace
    ? ['/sitemap-default.xml']
    : ['/sitemap-default.xml', '/sitemap-recent-listings.xml'];

/////////////////////////////////////////////
// Handlers for /sitemap-* prefixed routes //
/////////////////////////////////////////////

/**
 * This sitemap-index.xml links to the sub sitemaps:
 * - sitemap-default.xml
 * - sitemap-recent-listings.xml (public marketplaces only)
 *
 * @param {Object} req request
 * @param {Object} res response
 * @param {String} rootUrl location from where these sitemap paths can be found
 * @param {Boolean} isPrivateMarketplace is private marketplace mode set
 */
const sitemapIndex = (req, res, rootUrl, isPrivateMarketplace) => {
  res.set({
    'Content-Type': 'application/xml',
    'Cache-Control': `public, max-age=${ttl}`,
  });

  // If we have a cached content send it
  const { data, timestamp } = cache.sitemapIndex;
  if (data && timestamp) {
    const age = Math.floor((Date.now() - timestamp) / 1000);
    res.set('Age', age);
    res.send(data);
    return;
  }

  try {
    const smiStream = new SitemapIndexStream({ level: 'warn' });

    // Sitemap-index will contain the following sitemaps:
    const sitemaps = sitemapIndexPaths(isPrivateMarketplace);

    // Add sitemaps to the index
    sitemaps.forEach(sitemapPath => {
      smiStream.write({ url: `${rootUrl}${sitemapPath}` });
    });

    streamToPromise(smiStream).then(sm => (cache.sitemapIndex = sm));

    smiStream.pipe(res).on('error', e => {
      throw e;
    });

    // Since we manually add content to the stream, we need to close it.
    smiStream.end();
  } catch (e) {
    log.error(e, 'sitemap-index-render-failed');
    res.status(500).end();
  }
};

/**
 * The default sitemap contains links to public built-in pages of the client app.
 * It also shows landing-page, terms-of-service, and privacy-policy pages
 * as they have fixed paths unlike other CMS pages.
 *
 * @param {Object} req request
 * @param {Object} res response
 * @param {String} rootUrl location from where these sitemap paths can be found
 * @param {Boolean} isPrivateMarketplace is private marketplace mode set
 */
const sitemapDefault = (req, res, rootUrl, isPrivateMarketplace, sdk) => {
  res.set({
    'Content-Type': 'application/xml',
    'Cache-Control': `public, max-age=${ttl}`,
  });

  // If we have a cached content send it
  const { data, timestamp } = cache.sitemapDefault;
  if (data && timestamp) {
    const age = Math.floor((Date.now() - timestamp) / 1000);
    res.set('Age', age);
    res.send(data);
    return;
  }

  buildDefaultPaths(sdk, isPrivateMarketplace)
    .then(({ paths, complete }) => {
      const smStream = new SitemapStream({ hostname: rootUrl });
      Readable.from(paths).pipe(smStream);

      // Save to in-memory cache, but only a complete sitemap: if brands, categories,
      // occasions or a non-empty check failed, serve what we have and retry next time.
      const done = streamToPromise(smStream);
      if (complete) {
        done.then(sm => (cache.sitemapDefault = sm));
      } else {
        done.catch(() => {});
      }

      // Write the stream to the response
      smStream.pipe(res).on('error', e => {
        throw e;
      });
    })
    .catch(e => {
      log.error(e, 'sitemap-default-render-failed');
      res.status(500).end();
    });
};

/**
 * Paths for sitemap-default.xml: built-in pages, directories, brands, and the category
 * and occasion pages that have listings (empty ones send noindex, R3-1 to R3-3).
 *
 * @param {Object} sdk
 * @param {Boolean} isPrivateMarketplace
 * @param {Object} loaders injectable for tests: { brands, categories, occasions }
 * @returns {Promise<{paths: Array<{url: string}>, complete: boolean}>}
 */
const buildDefaultPaths = async (sdk, isPrivateMarketplace, loaders = {}) => {
  const staticPaths = Object.values(defaultPublicPaths);
  if (isPrivateMarketplace) {
    return { paths: staticPaths, complete: true };
  }
  const {
    brands = loadBrandPaths,
    categories = loadCategoryPaths,
    occasions = loadOccasionEntries,
  } = loaders;

  const brandPaths = brands();
  const categoryEntries = await categories(sdk);
  const occasionList = occasions();
  const checked = await filterNonEmpty([...(categoryEntries || []), ...(occasionList || [])], sdk);

  const paths = [
    ...staticPaths,
    ...Object.values(publicDirectoryPaths),
    ...(brandPaths || []),
    ...checked.paths,
  ];
  // /categories and /gifts are already in publicDirectoryPaths; drop duplicates by url
  const uniquePaths = paths.filter((p, i) => paths.findIndex(q => q.url === p.url) === i);
  const complete =
    brandPaths !== null && categoryEntries !== null && occasionList !== null && checked.complete;
  return { paths: uniquePaths, complete };
};

// Listings sitemap build state (R3-5): one build at a time, and the last good body is
// kept past its TTL so a request never waits for a rebuild once one build has finished.
let inflightListingsBuild = null;
let lastListingsSitemap = null; // { data, timestamp }

/**
 * Build the listings sitemap once, sharing the build between concurrent callers.
 * Resolves the XML (Buffer or string). An empty result is not cached.
 *
 * @param {Object} sdk
 * @param {String} rootUrl
 * @returns {Promise<Buffer|String>}
 */
const buildListingsSitemap = (sdk, rootUrl) => {
  if (inflightListingsBuild) {
    return inflightListingsBuild;
  }
  inflightListingsBuild = queryAllListingPaths(sdk)
    .then(paths => {
      // Canonical URLs only: https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls
      if (paths.length === 0) {
        return EMPTY_URLSET;
      }
      const smStream = new SitemapStream({ hostname: rootUrl });
      Readable.from(paths).pipe(smStream);
      return streamToPromise(smStream).then(sm => {
        listingsCache.sitemapRecentListings = sm;
        lastListingsSitemap = { data: sm, timestamp: Date.now() };
        return sm;
      });
    })
    .finally(() => {
      inflightListingsBuild = null;
    });
  return inflightListingsBuild;
};

/**
 * Anonymous SDK with an in-memory token store, for work that is not tied to a response.
 * The request's own SDK stores tokens in cookies, so once the response is sent it throws
 * ERR_HTTP_HEADERS_SENT as soon as it fetches a token.
 *
 * @returns {Object} sdk
 */
const createBackgroundSdk = () =>
  sdkUtils.getSdk(null, null, sharetribeSdk.tokenStore.memoryStore());

/**
 * This recent listings sitemap returns max 10 000 listings.
 *
 * @param {Object} req request
 * @param {Object} res response
 * @param {String} rootUrl location from where these sitemap paths can be found
 * @param {Object} sdk
 */
const sitemapListings = (req, res, rootUrl, sdk) => {
  res.set({
    'Content-Type': 'application/xml',
    'Cache-Control': `public, max-age=${listingsTtl}`,
  });

  const sendWithAge = ({ data, timestamp }) => {
    res.set('Age', Math.floor((Date.now() - timestamp) / 1000));
    res.send(data);
  };

  // Fresh cache
  const cached = listingsCache.sitemapRecentListings;
  if (cached.data && cached.timestamp) {
    sendWithAge(cached);
    return;
  }

  // Expired: serve the last good copy now and rebuild in the background. The response is
  // already sent by then, so the rebuild must not use the request's cookie-based sdk.
  if (lastListingsSitemap) {
    sendWithAge(lastListingsSitemap);
    buildListingsSitemap(createBackgroundSdk(), rootUrl).catch(e =>
      log.error(e, 'sitemap-recent-listings-background-rebuild-failed')
    );
    return;
  }

  buildListingsSitemap(sdk, rootUrl)
    .then(data => res.send(data))
    .catch(e => {
      // Private marketplace mode might throw
      if (e.status === 403) {
        res.send(EMPTY_URLSET);
        return;
      }
      log.error(e, 'sitemap-recent-listings-render-failed');
      res.status(500).end();
    });
};

/**
 * Render different sitemap resources.
 *
 * @param {Object} req request
 * @param {Object} res response
 * @param {function} next
 * @param {Object} sdk
 * @param {Boolean} isPrivateMarketplace
 */
const handleSitemaps = (req, res, next, sdk, isPrivateMarketplace) => {
  const resource = req.params.resource;
  const parts = resource.split('.');
  const sitemapResource = parts[0];
  // Resolve hostname inside the request
  const rootUrl = getRootURL();

  if (sitemapResource === 'index') {
    sitemapIndex(req, res, getRootURL({ useDevApiServerPort: true }), isPrivateMarketplace);
  } else if (sitemapResource === 'default') {
    sitemapDefault(req, res, rootUrl, isPrivateMarketplace, sdk);
  } else if (sitemapResource === 'recent-listings' && !isPrivateMarketplace) {
    sitemapListings(req, res, rootUrl, sdk);
  } else {
    // Includes the retired recent-pages sitemap (R3-4), which now 404s.
    // If none of the resource-routes mapped, we pass this forward.
    next();
  }
};
/**
 * Route: "sitemap-:resource". resource can point to index, default or recent-listings.
 *
 * @param {Object} req request
 * @param {Object} res response
 * @param {function} next
 */
const sitemapMiddleware = (req, res, next) => {
  // Making it a bit faster to react to DDOS attacks, since the generation is a bit resource intensive.
  // You might want to consider adding cron job and avoid sitemap generation on request time.
  if (isSitemapDisabled) {
    res.status(503).end();
    console.log('Sitemap functionality is disabled.'); // eslint-disable-line no-console
    return;
  }

  const sdk = sdkUtils.getSdk(req, res);
  sdkUtils
    .fetchAccessControlAsset(sdk)
    .then(response => {
      const accessControlAsset = response.data.data[0];

      const { marketplace } =
        accessControlAsset?.type === 'jsonAsset' ? accessControlAsset.attributes.data : {};
      const isPrivateMarketplace = marketplace?.private === true;
      handleSitemaps(req, res, next, sdk, isPrivateMarketplace);
    })
    .catch(e => {
      const is404 = e.status === 404;
      if (is404) {
        // If access-control.json asset is not found, we default to "public" marketplace.
        handleSitemaps(req, res, next, sdk, false);

        if (dev) {
          // Log error
          console.error('sitemap-render-failed-no-asset-found');
        }
      } else {
        next();
      }
    });
};

/**
 * Build the listings and default sitemaps at server start, so Googlebot never waits on
 * a cold build after a deploy (R3-5). Uses an anonymous SDK with an in-memory token store
 * (no request, no cookies). Errors are logged, never thrown.
 *
 * @returns {Promise<void>}
 */
const warmSitemaps = () => {
  if (isSitemapDisabled) {
    return Promise.resolve();
  }
  const sdk = createBackgroundSdk();
  const rootUrl = getRootURL();
  const warmListings = buildListingsSitemap(sdk, rootUrl).catch(e => {
    if (e?.status !== 403) {
      log.error(e, 'sitemap-warm-listings-failed');
    }
  });
  const warmDefault = buildDefaultPaths(sdk, false)
    .then(({ paths, complete }) => {
      if (!complete) {
        return;
      }
      const smStream = new SitemapStream({ hostname: rootUrl });
      Readable.from(paths).pipe(smStream);
      return streamToPromise(smStream).then(sm => {
        cache.sitemapDefault = sm;
      });
    })
    .catch(e => log.error(e, 'sitemap-warm-default-failed'));
  return Promise.all([warmListings, warmDefault]).then(() => undefined);
};

module.exports = sitemapMiddleware;
module.exports.warmSitemaps = warmSitemaps;
// Exposed for tests
module.exports.categoryPaths = categoryPaths;
module.exports.listingSitemapPaths = listingSitemapPaths;
module.exports.queryAllListingPaths = queryAllListingPaths;
module.exports.occasionEntries = occasionEntries;
module.exports.sitemapIndexPaths = sitemapIndexPaths;
module.exports.filterNonEmpty = filterNonEmpty;
module.exports.buildDefaultPaths = buildDefaultPaths;
module.exports.buildListingsSitemap = buildListingsSitemap;
module.exports.handleSitemaps = handleSitemaps;
module.exports._resetListingsSitemapState = () => {
  inflightListingsBuild = null;
  lastListingsSitemap = null;
  listingsCache.sitemapRecentListings = null;
};
