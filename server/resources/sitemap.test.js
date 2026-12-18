// getRootURL needs a valid site url
process.env.REACT_APP_MARKETPLACE_ROOT_URL = 'https://example.com';

const sdkUtils = require('../api-util/sdk.js');
const { categoryPaths } = require('./sitemap');

describe('sitemap categoryPaths', () => {
  it('lists level 1 and level 2 category URLs', () => {
    expect(
      categoryPaths([
        {
          id: 'Fashion',
          subcategories: [{ id: 'Women', subcategories: [{ id: 'Deep' }] }, { id: 'Men' }],
        },
        { id: 'Toys' },
      ])
    ).toEqual([
      { url: '/categories/Fashion', query: { pub_categoryLevel1: 'Fashion' } },
      {
        url: '/categories/Fashion/Women',
        query: { pub_categoryLevel1: 'Fashion', pub_categoryLevel2: 'Women' },
      },
      {
        url: '/categories/Fashion/Men',
        query: { pub_categoryLevel1: 'Fashion', pub_categoryLevel2: 'Men' },
      },
      { url: '/categories/Toys', query: { pub_categoryLevel1: 'Toys' } },
    ]);
  });

  it('tolerates missing or malformed input', () => {
    expect(categoryPaths(undefined)).toEqual([]);
    expect(categoryPaths([{ name: 'no id' }, null])).toEqual([]);
  });
});

const { listingSitemapPaths, queryAllListingPaths } = require('./sitemap');

const listing = (uuid, title) => ({ id: { uuid }, attributes: { title } });

describe('sitemap listings', () => {
  it('emits canonical l/:slug/:id paths, never bare l/:id', () => {
    const paths = listingSitemapPaths([
      listing('aaa', 'Rose Print Kurta Set'),
      listing('bbb', ''),
      { attributes: { title: 'no id' } },
    ]);
    expect(paths).toEqual(['l/rose-print-kurta-set/aaa', 'l/no-slug/bbb']);
    paths.forEach(p => expect(p).toMatch(/^l\/[^/]+\/[^/]+$/));
  });

  it('pages through every published listing, titles only', async () => {
    const query = jest.fn(({ page }) =>
      Promise.resolve({
        data: {
          data: [listing(`id-${page}`, `Item ${page}`)],
          meta: { totalPages: 3 },
        },
      })
    );
    const paths = await queryAllListingPaths({ listings: { query } });
    expect(query).toHaveBeenCalledTimes(3);
    expect(query).toHaveBeenCalledWith({ page: 1, perPage: 100, 'fields.listing': ['title'] });
    expect(paths).toEqual(['l/item-1/id-1', 'l/item-2/id-2', 'l/item-3/id-3']);
  });

  it('stops at 100 pages (10 000 listings)', async () => {
    const query = jest.fn(() => Promise.resolve({ data: { data: [], meta: { totalPages: 500 } } }));
    await queryAllListingPaths({ listings: { query } });
    expect(query).toHaveBeenCalledTimes(100);
  });
});

const {
  occasionEntries,
  filterNonEmpty,
  buildDefaultPaths,
  buildListingsSitemap,
  handleSitemaps,
  sitemapIndexPaths,
  _resetListingsSitemapState,
} = require('./sitemap');

// sdk whose listings.query reports totalItems per filter value
const countingSdk = (counts, { failFor } = {}) => ({
  listings: {
    query: jest.fn(params => {
      const key = params.pub_occasion || params.pub_categoryLevel2 || params.pub_categoryLevel1;
      if (failFor && key === failFor) {
        return Promise.reject(new Error('boom'));
      }
      const totalItems = counts[key] || 0;
      return Promise.resolve({ data: { data: totalItems ? [{}] : [], meta: { totalItems } } });
    }),
  },
});

describe('sitemap occasion pages (R3-1)', () => {
  it('builds /occasions/:slug entries with the GiftingPage filter', () => {
    expect(occasionEntries(['diwali', '', null, 'wedding'])).toEqual([
      { url: '/occasions/diwali', query: { pub_occasion: 'has_any:diwali' } },
      { url: '/occasions/wedding', query: { pub_occasion: 'has_any:wedding' } },
    ]);
    expect(occasionEntries(undefined)).toEqual([]);
  });
});

describe('sitemap filterNonEmpty (R3-1 to R3-3)', () => {
  it('keeps pages with listings and drops confirmed-empty ones', async () => {
    const sdk = countingSdk({ 'has_any:diwali': 12 });
    const result = await filterNonEmpty(occasionEntries(['diwali', 'anniversary']), sdk);
    expect(result).toEqual({ paths: [{ url: '/occasions/diwali' }], complete: true });
    expect(sdk.listings.query).toHaveBeenCalledWith(
      expect.objectContaining({ pub_occasion: 'has_any:diwali', perPage: 1 })
    );
  });

  it('keeps a page whose check failed, and reports the result incomplete', async () => {
    const sdk = countingSdk({}, { failFor: 'has_any:diwali' });
    const result = await filterNonEmpty(occasionEntries(['diwali', 'anniversary']), sdk);
    expect(result).toEqual({ paths: [{ url: '/occasions/diwali' }], complete: false });
  });
});

describe('sitemap buildDefaultPaths', () => {
  const loaders = {
    brands: () => [{ url: '/brands/nicobar' }],
    categories: () =>
      Promise.resolve([
        { url: '/categories/Fashion', query: { pub_categoryLevel1: 'Fashion' } },
        { url: '/categories/Toys', query: { pub_categoryLevel1: 'Toys' } },
      ]),
    occasions: () => occasionEntries(['diwali', 'anniversary']),
  };

  it('lists /gifts, brands, and only non-empty categories and occasions', async () => {
    const sdk = countingSdk({ Fashion: 40, 'has_any:diwali': 3 });
    const { paths, complete } = await buildDefaultPaths(sdk, false, loaders);
    const urls = paths.map(p => p.url);
    expect(urls).toEqual(
      expect.arrayContaining(['/', '/gifts', '/brands', '/categories', '/brands/nicobar'])
    );
    expect(urls).toContain('/categories/Fashion');
    expect(urls).toContain('/occasions/diwali');
    expect(urls).not.toContain('/categories/Toys');
    expect(urls).not.toContain('/occasions/anniversary');
    expect(new Set(urls).size).toBe(urls.length);
    expect(complete).toBe(true);
  });

  it('is incomplete (not cached) when a loader failed', async () => {
    const sdk = countingSdk({ Fashion: 1 });
    const result = await buildDefaultPaths(sdk, false, { ...loaders, occasions: () => null });
    expect(result.complete).toBe(false);
  });

  it('private marketplace lists only the built-in pages', async () => {
    const sdk = countingSdk({});
    const { paths } = await buildDefaultPaths(sdk, true, loaders);
    expect(paths.map(p => p.url)).not.toContain('/gifts');
    expect(sdk.listings.query).not.toHaveBeenCalled();
  });
});

// Minimal express-like response
const mockRes = () => {
  const res = { headers: {}, statusCode: 200, sent: [] };
  res.set = (h, v) => {
    if (typeof h === 'string') {
      res.headers[h] = v;
    } else {
      Object.assign(res.headers, h);
    }
  };
  res.send = body => {
    res.sent.push(String(body));
    return res;
  };
  res.status = code => {
    res.statusCode = code;
    return res;
  };
  res.end = () => {
    res.sent.push('<end>');
    return res;
  };
  // sitemap streams pipe into res; collect writes
  res.write = chunk => {
    res.sent.push(String(chunk));
    return true;
  };
  res.on = () => res;
  res.once = () => res;
  res.emit = () => true;
  res.removeListener = () => res;
  return res;
};

const flush = () => new Promise(resolve => setTimeout(resolve, 0));

describe('sitemap index (R3-4)', () => {
  it('lists exactly default and recent-listings', () => {
    expect(sitemapIndexPaths(false)).toEqual([
      '/sitemap-default.xml',
      '/sitemap-recent-listings.xml',
    ]);
    expect(sitemapIndexPaths(true)).toEqual(['/sitemap-default.xml']);
  });

  it('passes the retired recent-pages sitemap on to next() (404)', () => {
    const next = jest.fn();
    handleSitemaps({ params: { resource: 'recent-pages.xml' } }, mockRes(), next, {}, false);
    expect(next).toHaveBeenCalled();
  });
});

describe('sitemap listings build (R3-5, R3-6)', () => {
  beforeEach(() => _resetListingsSitemapState());

  const listingsSdk = () => ({
    listings: {
      query: jest.fn(() =>
        Promise.resolve({
          data: { data: [listing('aaa', 'Rose Kurta')], meta: { totalPages: 1 } },
        })
      ),
    },
  });

  it('shares one build between concurrent cold calls', async () => {
    const sdk = listingsSdk();
    const builds = await Promise.all(
      [1, 2, 3, 4, 5].map(() => buildListingsSitemap(sdk, 'https://example.com'))
    );
    expect(sdk.listings.query).toHaveBeenCalledTimes(1);
    builds.forEach(xml => expect(String(xml)).toContain('/l/rose-kurta/aaa'));
  });

  it('serves the stale copy after the TTL and rebuilds in the background', async () => {
    const sdk = listingsSdk();
    await buildListingsSitemap(sdk, 'https://example.com');
    // The response is sent before the rebuild, so the rebuild needs its own memory-store sdk:
    // the request's cookie-based one throws ERR_HTTP_HEADERS_SENT.
    const backgroundSdk = {
      listings: {
        query: jest.fn(() =>
          Promise.resolve({
            data: { data: [listing('bbb', 'New Saree')], meta: { totalPages: 1 } },
          })
        ),
      },
    };
    const getSdk = jest.spyOn(sdkUtils, 'getSdk').mockReturnValue(backgroundSdk);
    const realNow = Date.now;
    Date.now = () => realNow() + 7 * 3600 * 1000; // past the 6 h TTL
    try {
      const res = mockRes();
      handleSitemaps({ params: { resource: 'recent-listings.xml' } }, res, jest.fn(), sdk, false);
      // answered synchronously with the stale body
      expect(res.sent[0]).toContain('/l/rose-kurta/aaa');
      expect(Number(res.headers.Age)).toBeGreaterThan(21600);
      expect(res.headers['Cache-Control']).toBe('public, max-age=21600');
      await buildListingsSitemap(backgroundSdk, 'https://example.com'); // joins the running build
      expect(getSdk).toHaveBeenCalledWith(null, null, expect.anything());
      expect(backgroundSdk.listings.query).toHaveBeenCalledTimes(1);
      expect(sdk.listings.query).toHaveBeenCalledTimes(1); // only the first build

      // the next request gets the rebuilt copy
      const next = mockRes();
      handleSitemaps({ params: { resource: 'recent-listings.xml' } }, next, jest.fn(), sdk, false);
      expect(next.sent[0]).toContain('/l/new-saree/bbb');
      expect(next.sent[0]).not.toContain('/l/rose-kurta/aaa');
      expect(Number(next.headers.Age)).toBeLessThan(60);
    } finally {
      getSdk.mockRestore();
      Date.now = realNow;
    }
  });

  it('answers a 403 with one empty urlset and no 500', async () => {
    const err = Object.assign(new Error('forbidden'), { status: 403 });
    const sdk = { listings: { query: jest.fn(() => Promise.reject(err)) } };
    const res = mockRes();
    handleSitemaps({ params: { resource: 'recent-listings.xml' } }, res, jest.fn(), sdk, false);
    await flush();
    await flush();
    expect(res.sent).toEqual([expect.stringContaining('<urlset')]);
    expect(res.statusCode).toBe(200);
  });
});
