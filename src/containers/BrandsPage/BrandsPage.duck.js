import { isNotFoundError, isTooManyRequestsError, storableError } from '../../util/errors';
import { LISTING_CARD_FIELDS, pickRandom } from '../../util/listings';
import { addMarketplaceEntities } from '../../ducks/marketplaceData.duck';
import {
  getCuratedBrandIds,
  getPaginatedBrandIds,
  getFeaturedProductIds,
  getBestsellerProductIds,
  getBrandConfiguration,
  getBrandCategory,
  getOrderedSectionBrandIds,
  BRAND_CATEGORIES,
  MIN_BRANDS_FOR_OWN_SECTION,
  MORE_TO_DISCOVER_CATEGORY,
} from '../../config/configBrands';
import { denormalisedEntities } from '../../util/data';
import { mapWithConcurrency } from '../../util/concurrencyLimit';
import { cachedOnServer } from '../../util/serverCache';
import { showBrandProfileDoc } from '../../util/brandProfileCache';

// Cap on brand-profile fetches (sdk.users.show) in flight at once. The
// Marketplace API has no bulk users endpoint, so brand cards fan out one call
// per brand; throttling keeps a cold /brands load (24 brands) under
// Sharetribe's ~1 req/sec Dev rate limit. See util/concurrencyLimit.js.
// Portrait (4:5) crops for BrandPhotoCard's main photo on phones (homepage
// "Earned Its Place", 2026-11-27). Requested next to the 4:3 square-small pair on
// every query that feeds brand product photos; only URLs are added to the
// payload, nothing is downloaded unless a card renders them.
export const PORTRAIT_CARD_IMAGE_FIELDS = ['variants.portrait-card', 'variants.portrait-card2x'];
export const PORTRAIT_CARD_IMAGE_VARIANTS = {
  'imageVariant.portrait-card': 'w:480;h:600;fit:crop;q:75;f:auto',
  'imageVariant.portrait-card2x': 'w:960;h:1200;fit:crop;q:75;f:auto',
};

// Same crops as before, compressed and served as WebP/AVIF where the browser supports it.
const SQUARE_SMALL_IMAGE_VARIANTS = {
  'imageVariant.square-small': 'w:400;h:300;fit:crop;q:75;f:auto',
  'imageVariant.square-small2x': 'w:800;h:600;fit:crop;q:75;f:auto',
};

const BRAND_FETCH_CONCURRENCY = 5;

// Waits between retries of a rate-limited (429) request.
const RATE_LIMIT_RETRY_DELAYS_MS = [1000, 2000];

/**
 * Runs an SDK call, waiting and retrying if it's rate limited. Browser only: holding a server
 * render open for retries would slow every visitor, and the browser can repair a partial result.
 */
const retryOnRateLimit = (call, attempt = 0) =>
  call().catch(error => {
    const delay = RATE_LIMIT_RETRY_DELAYS_MS[attempt];
    if (typeof window === 'undefined' || !isTooManyRequestsError(error) || delay === undefined) {
      throw error;
    }
    return new Promise(resolve => setTimeout(resolve, delay)).then(() =>
      retryOnRateLimit(call, attempt + 1)
    );
  });

// How many bestseller ids to pull from a brand's cached pool per load. We
// over-fetch a small buffer beyond the 4 shown so closed/out-of-stock ids
// (silently dropped by the ids query) don't leave the grid short, and so the
// per-load random rotation stays varied.
const BESTSELLER_FETCH_BUFFER = 8;

// Sharetribe listings.query returns at most 100 results, and the `ids` filter
// is bounded by that page size — chunk the batched id list accordingly.
const LISTINGS_IDS_PER_QUERY = 100;

// ================ Utility Functions ================ //

/**
 * Does this brand user carry at least one hero-image source?
 * (`publicData.brandHeroImageIds` — Sharetribe UUIDs — OR `brandHeroImages` —
 * Shopify URLs — is a non-empty array.) Used to filter the hero carousel so
 * BrandHeroCard's skip-if-empty contract never yields an empty slide or a dead
 * dot (brand-hero-card-webclient-prd.md §5).
 */
export const hasHeroImageSource = brand => {
  const publicData = brand?.attributes?.profile?.publicData || {};
  const { brandHeroImageIds, brandHeroImages } = publicData;
  return (
    (Array.isArray(brandHeroImageIds) && brandHeroImageIds.filter(Boolean).length > 0) ||
    (Array.isArray(brandHeroImages) && brandHeroImages.filter(Boolean).length > 0)
  );
};

/**
 * Batch-fetch the Sharetribe listings referenced by the brands'
 * `publicData.brandHeroImageListingIds` so their image entities (and variant
 * URLs) land in marketplaceData for BrandHeroCard to resolve against.
 * Requests the square hero variants PLUS the square-small variants already
 * used app-wide: entity merge is shallow on `attributes`, so a response
 * carrying only hero variants would clobber square-small for images shared
 * with the bestseller grids.
 */
const fetchHeroListings = (sdk, brandUsers) => {
  const heroListingIds = [
    ...new Set(
      brandUsers
        .flatMap(u => u?.attributes?.profile?.publicData?.brandHeroImageListingIds || [])
        .filter(Boolean)
    ),
  ];

  if (heroListingIds.length === 0) {
    return Promise.resolve({ data: [], included: [] });
  }

  return sdk.listings
    .query({
      ids: heroListingIds,
      include: ['images'],
      'fields.listing': ['title'],
      'fields.image': [
        'variants.square-hero',
        'variants.square-hero2x',
        'variants.square-small',
        'variants.square-small2x',
      ],
      // f:auto serves WebP/AVIF to browsers that support it (matches
      // util/sdkLoader.js's createImageVariantConfig, which every other
      // image variant in the app goes through) — omitting it was serving
      // these hero images as plain JPEG regardless of browser support,
      // the likely driver of Lighthouse's "increase compression" finding
      // once the dimension-sizing half of that finding was fixed.
      'imageVariant.square-hero': 'w:600;h:600;fit:crop;q:75;f:auto',
      'imageVariant.square-hero2x': 'w:1200;h:1200;fit:crop;q:75;f:auto',
      ...SQUARE_SMALL_IMAGE_VARIANTS,
      perPage: 100,
    })
    .then(response => {
      const { data = [], included = [] } = response.data || {};
      return { data, included };
    })
    .catch(error => {
      // Non-fatal: BrandHeroCard falls back to the Shopify URL at the same index.
      console.warn('Failed to fetch hero listings:', error);
      return { data: [], included: [] };
    });
};

const fetchBestsellerListingsForBrand = (sdk, brandId, onFailure) => {
  // Cached per brand, so when the API rate limit stops some of these queries, the next visit
  // repeats only those. Which products are shown is still picked per visit by the caller.
  return cachedOnServer(`brandBestsellers/${brandId}`, () =>
    retryOnRateLimit(() =>
      sdk.listings.query({
        'fields.listing': LISTING_CARD_FIELDS,
        'limit.images': 1,
        'fields.image': [
          'variants.square-small',
          'variants.square-small2x',
          ...PORTRAIT_CARD_IMAGE_FIELDS,
        ],
        ...SQUARE_SMALL_IMAGE_VARIANTS,
        ...PORTRAIT_CARD_IMAGE_VARIANTS,
        include: ['author', 'images'],
        author_id: brandId,
        pub_isBestseller: true,
        perPage: 20,
      })
    )
  )
    .then(response => {
      const { data = [], included = [] } = response.data || {};
      return { data, included };
    })
    .catch(error => {
      console.warn(`Failed to fetch bestseller listings for brand ${brandId}:`, error);
      if (onFailure) onFailure();
      return { data: [], included: [] };
    });
};

/**
 * The images of the given listings only. A batched query shares one `included` between all its
 * brands, so without this every brand would carry the images of every other brand.
 */
const includedForListings = (listings, included) => {
  const imageIds = new Set(
    listings.flatMap(l => (l?.relationships?.images?.data || []).map(ref => ref.id.uuid))
  );
  return included.filter(entity => imageIds.has(entity?.id?.uuid));
};

/**
 * What the store keeps per brand: ids only. The listings and images themselves are already in
 * marketplaceData, and whatever is stored here is also embedded in the server-rendered HTML.
 */
const toBestsellerRefs = bestsellersByBrand =>
  Object.fromEntries(
    Object.entries(bestsellersByBrand).map(([brandId, { data }]) => [
      brandId,
      { data: data.map(({ id, type }) => ({ id, type })) },
    ])
  );

const chunkArray = (arr, size) => {
  const out = [];
  for (let i = 0; i < arr.length; i += size) {
    out.push(arr.slice(i, i + size));
  }
  return out;
};

/**
 * Batch-fetch bestseller listings by explicit ids (the cached-pool path).
 * Unlike the per-brand author_id query this drops the `pub_isBestseller` and
 * stock filters — the cached pool is trusted to already be the bestseller set
 * (harvested from a pub_isBestseller query), and closed/out-of-stock ids are
 * silently dropped by the ids filter (hence the over-fetch buffer upstream).
 */
const queryBestsellersByIds = (sdk, ids, onFailure) => {
  return retryOnRateLimit(() =>
    sdk.listings.query({
      ids,
      include: ['author', 'images'],
      'fields.listing': LISTING_CARD_FIELDS,
      'limit.images': 1,
      'fields.image': [
        'variants.square-small',
        'variants.square-small2x',
        ...PORTRAIT_CARD_IMAGE_FIELDS,
      ],
      ...SQUARE_SMALL_IMAGE_VARIANTS,
      ...PORTRAIT_CARD_IMAGE_VARIANTS,
      perPage: LISTINGS_IDS_PER_QUERY,
    })
  )
    .then(response => {
      const { data = [], included = [] } = response.data || {};
      return { data, included };
    })
    .catch(error => {
      console.warn('Failed to batch-fetch bestseller listings:', error);
      if (onFailure) onFailure();
      return { data: [], included: [] };
    });
};

/**
 * Fetch bestseller listings for a set of brands, returning the same
 * `[{ brandId, data, included }]` shape the per-brand loop used to produce, so
 * the callers' downstream processing is unchanged.
 *
 * Brands WITH a cached `bestsellerProductIds` pool are served from ONE (chunked)
 * batched `listings.query({ ids })` — collapsing what was one query per brand
 * into ~1-2 total. Brands WITHOUT a pool fall back to the live per-brand
 * `author_id + pub_isBestseller` query (the production path), throttled so the
 * fallback fan-out can't spike the rate limit either.
 */
export const fetchBestsellersForBrands = (sdk, brandIds, onFailure) => {
  const cachedBrandIds = [];
  const uncachedBrandIds = [];
  brandIds.forEach(id => {
    (getBestsellerProductIds(id).length > 0 ? cachedBrandIds : uncachedBrandIds).push(id);
  });

  // --- Cached path: pick a buffer from each pool, batch-query by ids. ---
  const idToBrand = {};
  const selectedIds = [];
  cachedBrandIds.forEach(brandId => {
    pickRandom(getBestsellerProductIds(brandId), BESTSELLER_FETCH_BUFFER).forEach(listingId => {
      idToBrand[listingId] = brandId;
      selectedIds.push(listingId);
    });
  });

  const cachedPromise =
    selectedIds.length === 0
      ? Promise.resolve([])
      : Promise.all(
          chunkArray(selectedIds, LISTINGS_IDS_PER_QUERY).map(ids => queryBestsellersByIds(sdk, ids, onFailure))
        ).then(chunks => {
          const allData = chunks.flatMap(c => c.data);
          const allIncluded = chunks.flatMap(c => c.included);

          const dataByBrand = {};
          allData.forEach(listing => {
            const brandId = idToBrand[listing?.id?.uuid];
            if (!brandId) return;
            if (!dataByBrand[brandId]) dataByBrand[brandId] = [];
            dataByBrand[brandId].push(listing);
          });

          // Shared `included` (images + authors) is attached to every brand
          // entry that has data; addMarketplaceEntities dedups by id downstream,
          // so the duplication is harmless and every rendered brand's images
          // still land in marketplaceData.
          return cachedBrandIds.map(brandId => {
            const data = dataByBrand[brandId] || [];
            return { brandId, data, included: data.length > 0 ? allIncluded : [] };
          });
        });

  // --- Uncached / production path: per-brand author_id query, throttled. ---
  const uncachedPromise = mapWithConcurrency(uncachedBrandIds, BRAND_FETCH_CONCURRENCY, brandId =>
    fetchBestsellerListingsForBrand(sdk, brandId, onFailure).then(result => ({ brandId, ...result }))
  );

  return Promise.all([cachedPromise, uncachedPromise]).then(([cached, uncached]) => [
    ...cached,
    ...uncached,
  ]);
};

/**
 * Fetch brand-profile documents for a set of brand ids through the shared
 * TTL cache and a concurrency cap. Returns `[{ data, included } | null]` in
 * input order — the same shape the inline `sdk.users.show(...).then(...)` maps
 * used to produce, so callers' downstream filtering is unchanged.
 */
export const fetchBrandProfiles = (sdk, brandIds, onFailure) =>
  mapWithConcurrency(brandIds, BRAND_FETCH_CONCURRENCY, brandId =>
    retryOnRateLimit(() => showBrandProfileDoc(sdk, brandId)).catch(error => {
      console.error(`Failed to fetch brand ${brandId}:`, error);
      // A 404 is a brand that doesn't exist, so fetching again wouldn't help.
      if (onFailure && !isNotFoundError(error)) onFailure();
      return null;
    })
  );

// ================ Action types ================ //

export const FETCH_BRANDS_REQUEST = 'app/BrandsPage/FETCH_BRANDS_REQUEST';
export const FETCH_BRANDS_SUCCESS = 'app/BrandsPage/FETCH_BRANDS_SUCCESS';
export const FETCH_BRANDS_ERROR = 'app/BrandsPage/FETCH_BRANDS_ERROR';

export const FETCH_FEATURED_BRANDS_REQUEST = 'app/BrandsPage/FETCH_FEATURED_BRANDS_REQUEST';
export const FETCH_FEATURED_BRANDS_SUCCESS = 'app/BrandsPage/FETCH_FEATURED_BRANDS_SUCCESS';
export const FETCH_FEATURED_BRANDS_ERROR = 'app/BrandsPage/FETCH_FEATURED_BRANDS_ERROR';

export const FETCH_HERO_BRANDS_REQUEST = 'app/BrandsPage/FETCH_HERO_BRANDS_REQUEST';
export const FETCH_HERO_BRANDS_SUCCESS = 'app/BrandsPage/FETCH_HERO_BRANDS_SUCCESS';
export const FETCH_HERO_BRANDS_ERROR = 'app/BrandsPage/FETCH_HERO_BRANDS_ERROR';

export const SET_BESTSELLER_PRODUCTS = 'app/BrandsPage/SET_BESTSELLER_PRODUCTS';

// ================ Reducer ================ //

const initialState = {
  brandIds: [],
  featuredBrandIds: [],
  heroBrandIds: [],
  pagination: null,
  fetchBrandsInProgress: false,
  fetchBrandsError: null,
  // True when the last load lost data to a failure that a later load could repair.
  brandsLoadIncomplete: false,
  fetchFeaturedBrandsInProgress: false,
  fetchFeaturedBrandsError: null,
  fetchHeroBrandsInProgress: false,
  fetchHeroBrandsError: null,
  bestsellerProductsByBrand: {}, // Map of brandId -> { data: [{ id, type }] }
};

export default function brandsPageReducer(state = initialState, action = {}) {
  const { type, payload } = action;
  switch (type) {
    case FETCH_BRANDS_REQUEST:
      return {
        ...state,
        fetchBrandsInProgress: true,
        fetchBrandsError: null,
      };

    case FETCH_BRANDS_SUCCESS:
      // Keep brands already loaded. A failed request means we don't know about a brand, not that
      // it's gone, so a later load must never remove one from the page.
      return {
        ...state,
        brandIds: [...new Set([...state.brandIds, ...payload.brandIds])],
        pagination: payload.pagination,
        brandsLoadIncomplete: !!payload.incomplete,
        fetchBrandsInProgress: false,
      };

    case FETCH_BRANDS_ERROR:
      return {
        ...state,
        fetchBrandsInProgress: false,
        fetchBrandsError: payload,
      };

    case FETCH_FEATURED_BRANDS_REQUEST:
      return {
        ...state,
        fetchFeaturedBrandsInProgress: true,
        fetchFeaturedBrandsError: null,
      };

    case FETCH_FEATURED_BRANDS_SUCCESS:
      return {
        ...state,
        featuredBrandIds: payload.brandIds,
        fetchFeaturedBrandsInProgress: false,
      };

    case FETCH_FEATURED_BRANDS_ERROR:
      return {
        ...state,
        fetchFeaturedBrandsInProgress: false,
        fetchFeaturedBrandsError: payload,
      };

    case FETCH_HERO_BRANDS_REQUEST:
      return {
        ...state,
        fetchHeroBrandsInProgress: true,
        fetchHeroBrandsError: null,
      };

    case FETCH_HERO_BRANDS_SUCCESS:
      return {
        ...state,
        heroBrandIds: payload.brandIds,
        fetchHeroBrandsInProgress: false,
      };

    case FETCH_HERO_BRANDS_ERROR:
      return {
        ...state,
        fetchHeroBrandsInProgress: false,
        fetchHeroBrandsError: payload,
      };

    case SET_BESTSELLER_PRODUCTS:
      return {
        ...state,
        bestsellerProductsByBrand: { ...state.bestsellerProductsByBrand, ...payload },
      };

    default:
      return state;
  }
}

// ================ Action creators ================ //

export const fetchBrandsRequest = () => ({
  type: FETCH_BRANDS_REQUEST,
});

export const fetchBrandsSuccess = (brandIds, pagination, incomplete = false) => ({
  type: FETCH_BRANDS_SUCCESS,
  payload: { brandIds, pagination, incomplete },
});

export const fetchBrandsError = error => ({
  type: FETCH_BRANDS_ERROR,
  payload: error,
  error: true,
});

export const fetchFeaturedBrandsRequest = () => ({
  type: FETCH_FEATURED_BRANDS_REQUEST,
});

export const fetchFeaturedBrandsSuccess = brandIds => ({
  type: FETCH_FEATURED_BRANDS_SUCCESS,
  payload: { brandIds },
});

export const fetchFeaturedBrandsError = error => ({
  type: FETCH_FEATURED_BRANDS_ERROR,
  payload: error,
  error: true,
});

export const fetchHeroBrandsRequest = () => ({
  type: FETCH_HERO_BRANDS_REQUEST,
});

export const fetchHeroBrandsSuccess = brandIds => ({
  type: FETCH_HERO_BRANDS_SUCCESS,
  payload: { brandIds },
});

export const fetchHeroBrandsError = error => ({
  type: FETCH_HERO_BRANDS_ERROR,
  payload: error,
  error: true,
});

export const setBestsellerProducts = bestsellersByBrand => ({
  type: SET_BESTSELLER_PRODUCTS,
  payload: bestsellersByBrand,
});

// ================ Thunks ================ //

/**
 * Fetch brand details from Marketplace API
 * Uses the user show endpoint for each brand ID
 * Also batch-fetches featured products for all brands in one query (performance optimization)
 */
export const fetchBrands = (params = {}) => (dispatch, getState, sdk) => {
  const { page = 1, perPage = 24 } = params;

  // The browser re-runs loadData right after a server render. Refetching all that data again
  // wastes the API rate limit and is what used to shrink the page, so reuse a complete result.
  const { brandIds: loadedBrandIds, brandsLoadIncomplete, pagination: loadedPagination } =
    getState().BrandsPage;
  if (loadedBrandIds.length > 0 && !brandsLoadIncomplete && loadedPagination?.page === page) {
    return Promise.resolve();
  }

  dispatch(fetchBrandsRequest());

  let incomplete = false;
  const markIncomplete = () => {
    incomplete = true;
  };

  // Get brand IDs from config
  const { brandIds, totalPages, totalItems } = getPaginatedBrandIds(page, perPage);

  if (brandIds.length === 0) {
    // No brands to fetch
    dispatch(
      fetchBrandsSuccess([], {
        page,
        perPage,
        totalPages: 0,
        totalItems: 0,
      })
    );
    return Promise.resolve();
  }

  // Fetch brand profiles (throttled + TTL-cached) and bestseller listings
  // (batched by cached ids where available, else the live author_id query).
  const brandsPromise = fetchBrandProfiles(sdk, brandIds, markIncomplete);
  const bestsellersPromise = fetchBestsellersForBrands(sdk, brandIds, markIncomplete);

  // Batch fetch ALL featured products for these brands in ONE query (performance optimization)
  const allProductIds = getFeaturedProductIds(brandIds);
  const productsPromise =
    allProductIds.length > 0
      ? retryOnRateLimit(() =>
          sdk.listings.query({
            ids: allProductIds,
            include: ['images'],
            'fields.listing': LISTING_CARD_FIELDS,
            'limit.images': 1,
            'fields.image': [
              'variants.square-small',
              'variants.square-small2x',
              ...PORTRAIT_CARD_IMAGE_FIELDS,
            ],
            ...SQUARE_SMALL_IMAGE_VARIANTS,
            ...PORTRAIT_CARD_IMAGE_VARIANTS,
            perPage: 100, // Fetch up to 100 products (4 per brand * 24 brands = 96 max)
          })
        )
          .then(response => {
            if (response && response.data) {
              return response.data;
            }
            console.warn('Invalid response for products');
            return { data: [], included: [] };
          })
          .catch(error => {
            console.error('Failed to fetch featured products:', error);
            markIncomplete();
            return { data: [], included: [] };
          })
      : Promise.resolve({ data: [], included: [] });

  // Wait for brands, bestsellers, and configured products to fetch in parallel
  return Promise.all([brandsPromise, bestsellersPromise, productsPromise])
    .then(([brandResponses, bestsellerResponses, configProductsResponse]) => {
      // Filter out failed brand requests
      const validResponses = brandResponses.filter(r => r !== null);

      // Build bestseller products map by brand ID
      const bestsellersByBrand = {};
      (bestsellerResponses || []).forEach(({ brandId, data = [], included = [] }) => {
        if (data.length > 0) {
          // Randomize and select up to 4 bestseller products
          const picked = pickRandom(data, 4);
          bestsellersByBrand[brandId] = {
            data: picked,
            included: includedForListings(picked, included),
          };
        }
      });

      // Combine all responses and filter out any invalid user objects
      const users = validResponses
        .map(r => r?.data)
        .filter(user => {
          return (
            user &&
            typeof user === 'object' &&
            user.id &&
            user.id.uuid &&
            user.type === 'user' &&
            user.attributes
          );
        });

      // Filter included entities to ensure they're valid
      const included = validResponses
        .flatMap(r => r?.included || [])
        .filter(entity => {
          return (
            entity &&
            typeof entity === 'object' &&
            entity.id &&
            entity.id.uuid &&
            entity.type
          );
        });

      // Create clean copies of user objects without any problematic properties
      const validUsers = users
        .filter(u => u !== undefined && u !== null)
        .map(user => {
          // Build a clean user object from scratch
          const cleanUser = {
            id: user.id,
            type: user.type,
            attributes: user.attributes,
          };

          // Only include relationships if they exist and have valid (non-null) data
          if (user.relationships) {
            const cleanRelationships = {};
            Object.keys(user.relationships).forEach(key => {
              const rel = user.relationships[key];
              // Only include relationships where data is not null
              if (rel && rel.data && rel.data !== null) {
                cleanRelationships[key] = rel;
              }
            });
            // Only add relationships property if there are valid relationships
            if (Object.keys(cleanRelationships).length > 0) {
              cleanUser.relationships = cleanRelationships;
            }
          }

          return cleanUser;
        });

      const validIncluded = included.filter(e => e !== undefined && e !== null);

      // Process configured products response
      const configProducts = configProductsResponse.data || [];
      const configProductImages = configProductsResponse.included || [];

      // Filter valid configured products
      const validConfigProducts = configProducts.filter(
        listing =>
          listing &&
          typeof listing === 'object' &&
          listing.id &&
          listing.id.uuid &&
          listing.type === 'listing'
      );

      const validConfigProductImages = configProductImages.filter(
        entity =>
          entity &&
          typeof entity === 'object' &&
          entity.id &&
          entity.id.uuid &&
          entity.type === 'image'
      );

      // Process bestseller products and include them
      let bestsellerProducts = [];
      let bestsellerImages = [];
      Object.values(bestsellersByBrand).forEach(({ data = [], included = [] }) => {
        bestsellerProducts = bestsellerProducts.concat(
          data.filter(
            listing =>
              listing &&
              typeof listing === 'object' &&
              listing.id &&
              listing.id.uuid &&
              listing.type === 'listing'
          )
        );
        bestsellerImages = bestsellerImages.concat(
          included.filter(
            entity =>
              entity &&
              typeof entity === 'object' &&
              entity.id &&
              entity.id.uuid &&
              entity.type === 'image'
          )
        );
      });

      // Combine all entities (users + configured products + bestseller products + images)
      const allEntities = [...validUsers, ...validConfigProducts, ...bestsellerProducts];
      const allIncluded = [...validIncluded, ...validConfigProductImages, ...bestsellerImages];

      // Only dispatch if we have valid data
      if (allEntities.length > 0 || allIncluded.length > 0) {
        // Build entity payload
        const entityPayload = { data: allEntities };
        if (allIncluded.length > 0) {
          entityPayload.included = allIncluded;
        }

        // Wrap in sdkResponse format that addMarketplaceEntities expects
        dispatch(addMarketplaceEntities({ data: entityPayload }));
      }

      // Store brand IDs, bestseller products info, and pagination
      const successfulBrandIds = validUsers.map(user => user.id.uuid);
      dispatch(
        fetchBrandsSuccess(
          successfulBrandIds,
          {
            page,
            perPage,
            totalPages,
            totalItems,
          },
          incomplete
        )
      );

      // Store bestseller products metadata for selector to use
      dispatch(setBestsellerProducts(toBestsellerRefs(bestsellersByBrand)));

      return { data: validUsers };
    })
    .catch(e => {
      dispatch(fetchBrandsError(storableError(e)));
      throw e;
    });
};

/**
 * Fetch featured brand details
 */
export const fetchFeaturedBrands = () => (dispatch, getState, sdk) => {
  dispatch(fetchFeaturedBrandsRequest());

  const featuredIds = getCuratedBrandIds(10);

  if (featuredIds.length === 0) {
    dispatch(fetchFeaturedBrandsSuccess([]));
    return Promise.resolve();
  }

  // Fetch brand profiles (throttled + TTL-cached) and bestseller listings
  // (batched by cached ids where available, else the live author_id query).
  const brandsPromise = fetchBrandProfiles(sdk, featuredIds);
  const bestsellersPromise = fetchBestsellersForBrands(sdk, featuredIds);

  // Batch fetch ALL featured products for these brands in ONE query (performance optimization)
  const allProductIds = getFeaturedProductIds(featuredIds);
  const productsPromise =
    allProductIds.length > 0
      ? sdk.listings
          .query({
            ids: allProductIds,
            include: ['images'],
            'fields.listing': LISTING_CARD_FIELDS,
            'limit.images': 1,
            'fields.image': [
              'variants.square-small',
              'variants.square-small2x',
              ...PORTRAIT_CARD_IMAGE_FIELDS,
            ],
            ...SQUARE_SMALL_IMAGE_VARIANTS,
            ...PORTRAIT_CARD_IMAGE_VARIANTS,
            perPage: 100,
          })
          .then(response => {
            if (response && response.data) {
              return response.data;
            }
            console.warn('Invalid response for featured products');
            return { data: [], included: [] };
          })
          .catch(error => {
            console.error('Failed to fetch featured products:', error);
            return { data: [], included: [] };
          })
      : Promise.resolve({ data: [], included: [] });

  // Wait for brands, bestsellers, and configured products to fetch in parallel
  return Promise.all([brandsPromise, bestsellersPromise, productsPromise])
    .then(([brandResponses, bestsellerResponses, configProductsResponse]) => {
      const validResponses = brandResponses.filter(r => r !== null);

      // Build bestseller products map by brand ID
      const bestsellersByBrand = {};
      (bestsellerResponses || []).forEach(({ brandId, data = [], included = [] }) => {
        if (data.length > 0) {
          // Randomize and select up to 4 bestseller products
          const picked = pickRandom(data, 4);
          bestsellersByBrand[brandId] = {
            data: picked,
            included: includedForListings(picked, included),
          };
        }
      });

      // Filter out any invalid user objects
      const users = validResponses
        .map(r => r?.data)
        .filter(user => {
          return (
            user &&
            typeof user === 'object' &&
            user.id &&
            user.id.uuid &&
            user.type === 'user' &&
            user.attributes
          );
        });

      // Filter included entities to ensure they're valid
      const included = validResponses
        .flatMap(r => r?.included || [])
        .filter(entity => {
          return (
            entity &&
            typeof entity === 'object' &&
            entity.id &&
            entity.id.uuid &&
            entity.type
          );
        });

      // Create clean copies of user objects without any problematic properties
      const validUsers = users
        .filter(u => u !== undefined && u !== null)
        .map(user => {
          // Build a clean user object from scratch
          const cleanUser = {
            id: user.id,
            type: user.type,
            attributes: user.attributes,
          };

          // Only include relationships if they exist and have valid (non-null) data
          if (user.relationships) {
            const cleanRelationships = {};
            Object.keys(user.relationships).forEach(key => {
              const rel = user.relationships[key];
              // Only include relationships where data is not null
              if (rel && rel.data && rel.data !== null) {
                cleanRelationships[key] = rel;
              }
            });
            // Only add relationships property if there are valid relationships
            if (Object.keys(cleanRelationships).length > 0) {
              cleanUser.relationships = cleanRelationships;
            }
          }

          return cleanUser;
        });

      const validIncluded = included.filter(e => e !== undefined && e !== null);

      // Process configured products response
      const configProducts = configProductsResponse.data || [];
      const configProductImages = configProductsResponse.included || [];

      // Filter valid configured products
      const validConfigProducts = configProducts.filter(
        listing =>
          listing &&
          typeof listing === 'object' &&
          listing.id &&
          listing.id.uuid &&
          listing.type === 'listing'
      );

      const validConfigProductImages = configProductImages.filter(
        entity =>
          entity &&
          typeof entity === 'object' &&
          entity.id &&
          entity.id.uuid &&
          entity.type === 'image'
      );

      // Process bestseller products and include them
      let bestsellerProducts = [];
      let bestsellerImages = [];
      Object.values(bestsellersByBrand).forEach(({ data = [], included = [] }) => {
        bestsellerProducts = bestsellerProducts.concat(
          data.filter(
            listing =>
              listing &&
              typeof listing === 'object' &&
              listing.id &&
              listing.id.uuid &&
              listing.type === 'listing'
          )
        );
        bestsellerImages = bestsellerImages.concat(
          included.filter(
            entity =>
              entity &&
              typeof entity === 'object' &&
              entity.id &&
              entity.id.uuid &&
              entity.type === 'image'
          )
        );
      });

      // Combine all entities (users + configured products + bestseller products + images)
      const allEntities = [...validUsers, ...validConfigProducts, ...bestsellerProducts];
      const allIncluded = [...validIncluded, ...validConfigProductImages, ...bestsellerImages];

      // Only dispatch if we have valid data
      if (allEntities.length > 0 || allIncluded.length > 0) {
        // Build entity payload
        const entityPayload = { data: allEntities };
        if (allIncluded.length > 0) {
          entityPayload.included = allIncluded;
        }

        // Wrap in sdkResponse format that addMarketplaceEntities expects
        dispatch(addMarketplaceEntities({ data: entityPayload }));
      }

      const successfulBrandIds = validUsers.map(user => user.id.uuid);
      dispatch(fetchFeaturedBrandsSuccess(successfulBrandIds));

      // Store bestseller products metadata for selector to use
      dispatch(setBestsellerProducts(toBestsellerRefs(bestsellersByBrand)));

      return { data: validUsers };
    })
    .catch(e => {
      dispatch(fetchFeaturedBrandsError(storableError(e)));
      throw e;
    });
};

/**
 * Fetch hero-carousel brand data: a dedicated, lean fetch independent of
 * fetchFeaturedBrands. Two reasons it's separate rather than sharing that
 * thunk/state:
 * 1. BrandHeroCard renders no products at all, so this never runs the
 *    per-brand bestseller-listing queries fetchFeaturedBrands needs for
 *    BrandCardHome's 2x2 grid — cheaper, and it means a brand with a hero
 *    image but zero bestseller/configured products still qualifies (the old
 *    getHeroBrandsWithProducts incorrectly inherited a products-required
 *    filter from getFeaturedBrandsWithProducts).
 * 2. It evaluates ALL curated brand candidates (not just the first 10 used
 *    by fetchFeaturedBrands for FeaturedBrandPartners/BrandCardHome), so hero
 *    coverage isn't capped at whatever fraction of the top 10 happen to have
 *    brandHeroImageIds/brandHeroImages set. Bumping the shared 10-brand fetch
 *    instead would also grow FeaturedBrandPartners' carousel — a different
 *    section this work must not touch.
 */
export const fetchHeroBrands = () => (dispatch, getState, sdk) => {
  dispatch(fetchHeroBrandsRequest());

  const candidateIds = getCuratedBrandIds();

  if (candidateIds.length === 0) {
    dispatch(fetchHeroBrandsSuccess([]));
    return Promise.resolve();
  }

  return fetchBrandProfiles(sdk, candidateIds)
    .then(brandResponses => {
      // Each brandResponses[i] is { data: user, included: [...] } — profile
      // Image (requested via include:['profileImage']) lands in `included`,
      // NOT on the user object itself. Dropping it here (as an earlier
      // version of this thunk did) leaves a dangling relationship: the user
      // entity's relationships.profileImage still points at an image id that
      // was never added to marketplaceData.entities.image, and
      // denormalisedEntities throws synchronously on that dangling reference
      // — crashing mapStateToProps and silently freezing HeroSection's last
      // committed render (no error boundary catches it). Must collect
      // `included` per-brand, same as fetchBrands/fetchFeaturedBrands.
      const brandUsers = brandResponses
        .map(r => r?.data)
        .filter(
          user =>
            user &&
            typeof user === 'object' &&
            user.id &&
            user.id.uuid &&
            user.type === 'user' &&
            user.attributes
        );

      const profileImages = brandResponses
        .flatMap(r => r?.included || [])
        .filter(
          entity =>
            entity &&
            typeof entity === 'object' &&
            entity.id &&
            entity.id.uuid &&
            entity.type === 'image'
        );

      return fetchHeroListings(sdk, brandUsers).then(heroListingsResponse => ({
        brandUsers,
        profileImages,
        heroListingsResponse,
      }));
    })
    .then(({ brandUsers, profileImages, heroListingsResponse }) => {
      // Clean copies (mirrors fetchBrands/fetchFeaturedBrands) — only valid,
      // non-null relationships, no stray SDK response properties.
      const validUsers = brandUsers.map(user => {
        const cleanUser = { id: user.id, type: user.type, attributes: user.attributes };
        if (user.relationships) {
          const cleanRelationships = {};
          Object.keys(user.relationships).forEach(key => {
            const rel = user.relationships[key];
            if (rel && rel.data && rel.data !== null) {
              cleanRelationships[key] = rel;
            }
          });
          if (Object.keys(cleanRelationships).length > 0) {
            cleanUser.relationships = cleanRelationships;
          }
        }
        return cleanUser;
      });

      const heroListings = (heroListingsResponse.data || []).filter(
        listing =>
          listing &&
          typeof listing === 'object' &&
          listing.id &&
          listing.id.uuid &&
          listing.type === 'listing'
      );
      const heroImages = (heroListingsResponse.included || []).filter(
        entity =>
          entity &&
          typeof entity === 'object' &&
          entity.id &&
          entity.id.uuid &&
          entity.type === 'image'
      );

      const allEntities = [...validUsers, ...heroListings];
      const allIncluded = [...profileImages, ...heroImages];

      if (allEntities.length > 0 || allIncluded.length > 0) {
        const entityPayload = { data: allEntities };
        if (allIncluded.length > 0) {
          entityPayload.included = allIncluded;
        }
        dispatch(addMarketplaceEntities({ data: entityPayload }));
      }

      // Eligibility gate lives here (fetch time), not in the selector: only
      // brands with a real hero source become part of heroBrandIds.
      const heroEligibleIds = validUsers.filter(hasHeroImageSource).map(user => user.id.uuid);
      dispatch(fetchHeroBrandsSuccess(heroEligibleIds));

      return { data: validUsers };
    })
    .catch(e => {
      dispatch(fetchHeroBrandsError(storableError(e)));
      throw e;
    });
};

/**
 * Load data for server-side rendering
 */
export const loadData = (params, search) => dispatch => {
  const { page = 1, perPage = 24 } = params;
  // Only fetch all brands for the /brands page.
  // Homepage random brands are fetched client-side by HeroSection and FeaturedBrandPartners.
  return dispatch(fetchBrands({ page, perPage }));
};

// ================ Selectors ================ //

/**
 * Get brand user entities from marketplace data (denormalized with profileImage)
 */
export const getBrands = state => {
  const { brandIds } = state.BrandsPage;
  const { entities } = state.marketplaceData;

  // Create entity references for denormalization
  const entityRefs = brandIds.map(id => ({ id: { uuid: id }, type: 'user' }));

  // Denormalize to include profileImage relationships
  const throwIfNotFound = false;
  return denormalisedEntities(entities, entityRefs, throwIfNotFound);
};

/**
 * Get brands with their featured products
 * Returns array of { brand, products } objects
 */
export const getBrandsWithProducts = state => {
  const { brandIds, bestsellerProductsByBrand } = state.BrandsPage;
  const { entities } = state.marketplaceData;

  // Get denormalized brands
  const brands = denormalisedEntities(
    entities,
    brandIds.map(id => ({ id: { uuid: id }, type: 'user' })),
    false
  );

  // Attach products to each brand
  return brands.map(brand => {
    const brandId = brand.id.uuid;
    const brandConfig = getBrandConfiguration(brandId);

    // Try to use bestseller products first; fallback to configured products
    let products = [];
    const bestsellerInfo = bestsellerProductsByBrand?.[brandId];

    if (bestsellerInfo?.data && bestsellerInfo.data.length > 0) {
      // Denormalize bestseller product IDs to attach images from marketplace entities
      products = denormalisedEntities(
        entities,
        bestsellerInfo.data.map(listing => ({ id: { uuid: listing.id.uuid }, type: 'listing' })),
        false
      );
    } else {
      // Fallback to configured featured product IDs
      const configuredProductIds = brandConfig?.featuredProductIds || [];
      products = denormalisedEntities(
        entities,
        configuredProductIds.map(id => ({ id: { uuid: id }, type: 'listing' })),
        false
      );
    }

    return {
      brand,
      products,
    };
  }).filter(({ products }) => products.length > 0);
};

export const getFeaturedBrands = state => {
  const { featuredBrandIds } = state.BrandsPage;
  const { entities } = state.marketplaceData;

  // Create entity references for denormalization
  const entityRefs = featuredBrandIds.map(id => ({ id: { uuid: id }, type: 'user' }));

  // Denormalize to include profileImage relationships
  const throwIfNotFound = false;
  return denormalisedEntities(entities, entityRefs, throwIfNotFound);
};

/**
 * Get featured brands with their featured products
 * Returns array of { brand, products } objects
 */
export const getFeaturedBrandsWithProducts = state => {
  const { featuredBrandIds, bestsellerProductsByBrand } = state.BrandsPage;
  const { entities } = state.marketplaceData;

  // Get denormalized brands
  const brands = denormalisedEntities(
    entities,
    featuredBrandIds.map(id => ({ id: { uuid: id }, type: 'user' })),
    false
  );

  // Attach products to each brand
  return brands.map(brand => {
    const brandId = brand.id.uuid;
    const brandConfig = getBrandConfiguration(brandId);

    // Try to use bestseller products first; fallback to configured products
    let products = [];
    const bestsellerInfo = bestsellerProductsByBrand?.[brandId];

    if (bestsellerInfo?.data && bestsellerInfo.data.length > 0) {
      // Denormalize bestseller product IDs to attach images from marketplace entities
      products = denormalisedEntities(
        entities,
        bestsellerInfo.data.map(listing => ({ id: { uuid: listing.id.uuid }, type: 'listing' })),
        false
      );
    } else {
      // Fallback to configured featured product IDs
      const configuredProductIds = brandConfig?.featuredProductIds || [];
      products = denormalisedEntities(
        entities,
        configuredProductIds.map(id => ({ id: { uuid: id }, type: 'listing' })),
        false
      );
    }

    return {
      brand,
      products,
    };
  }).filter(({ products }) => products.length > 0);
};

/**
 * Hero-carousel slide list (brand-hero-card-webclient-prd.md §5). Built from
 * `heroBrandIds` (fetchHeroBrands' own state, already gated on
 * hasHeroImageSource at fetch time) — deliberately NOT layered on top of
 * getFeaturedBrandsWithProducts, which requires bestseller/configured
 * products to be non-empty. BrandHeroCard renders no products at all, so a
 * brand with a real hero image but zero fetched products must still qualify;
 * gating on products here would silently drop it. Curated order is preserved
 * (heroBrandIds is written from fetchHeroBrands' candidate order, filter-only
 * here, no re-sort). Each entry is augmented with `heroImagesById` —
 * Sharetribe image UUID → the raw image entity (so BrandHeroCard can build a
 * responsive srcSet from its variants, instead of hardcoding one variant's
 * URL). BrandHeroCard falls back to the Shopify URL at the same index for
 * any id missing from the map.
 */
export const getHeroBrands = state => {
  const { heroBrandIds } = state.BrandsPage;
  const { entities } = state.marketplaceData;
  const imageEntities = entities?.image || {};

  const brands = denormalisedEntities(
    entities,
    heroBrandIds.map(id => ({ id: { uuid: id }, type: 'user' })),
    false
  );

  return brands
    .filter(hasHeroImageSource)
    .map(brand => {
      const { brandHeroImageIds = [] } = brand.attributes?.profile?.publicData || {};
      const heroImagesById = {};
      (Array.isArray(brandHeroImageIds) ? brandHeroImageIds : []).forEach(imageId => {
        const image = imageEntities[imageId];
        const variants = image?.attributes?.variants || {};
        const hasUsableVariant =
          variants['square-hero2x'] || variants['square-hero'] || variants['square-small2x'];
        if (hasUsableVariant) {
          heroImagesById[imageId] = image;
        }
      });
      return { brand, heroImagesById };
    });
};

/**
 * Get all brands grouped by category
 * Returns an object keyed by category id, each value is an array of { brand, products }
 */
export const getBrandsGroupedByCategory = state => {
  const all = getBrandsWithProducts(state);
  const groups = {};
  all.forEach(({ brand, products }) => {
    const cat = getBrandCategory(brand.id.uuid) || 'uncategorized';
    if (!groups[cat]) groups[cat] = [];
    groups[cat].push({ brand, products });
  });
  return groups;
};

/**
 * Get /brands page sections: categories with >= MIN_BRANDS_FOR_OWN_SECTION
 * live brands get their own section (ordered biggest-first, so section order
 * follows actual catalog depth rather than a hand-maintained list); every
 * category below that threshold is folded into one MORE_TO_DISCOVER_CATEGORY
 * section, so no section ever renders a header over 2-3 lonely cards. Within
 * each section, brands are ordered via getOrderedSectionBrandIds (stable
 * anchor picks + weekly-seeded rotation) instead of a per-render shuffle.
 *
 * See homepage-hero-prd.md brand-order research/design/critique (2026-07-16).
 *
 * @returns {Array<{id: string, label: string, brands: Array<{brand, products}>}>}
 */
export const getBrandsPageSections = state => {
  const groups = getBrandsGroupedByCategory(state);

  const bigCategories = [];
  const thinCategoryEntries = [];

  BRAND_CATEGORIES.forEach(({ id, label }) => {
    const entries = groups[id] || [];
    if (entries.length >= MIN_BRANDS_FOR_OWN_SECTION) {
      bigCategories.push({ id, label, entries });
    } else {
      thinCategoryEntries.push(...entries);
    }
  });
  // Categories not present in BRAND_CATEGORIES (defensive; shouldn't happen
  // in practice) are treated the same as a thin category.
  if (groups.uncategorized) {
    thinCategoryEntries.push(...groups.uncategorized);
  }

  bigCategories.sort((a, b) => b.entries.length - a.entries.length);

  const sections = [...bigCategories];
  if (thinCategoryEntries.length > 0) {
    sections.push({
      id: MORE_TO_DISCOVER_CATEGORY.id,
      label: MORE_TO_DISCOVER_CATEGORY.label,
      entries: thinCategoryEntries,
    });
  }

  return sections.map(({ id, label, entries }) => {
    const entryById = {};
    entries.forEach(entry => {
      entryById[entry.brand.id.uuid] = entry;
    });
    const orderedIds = getOrderedSectionBrandIds(
      id,
      entries.map(entry => entry.brand.id.uuid)
    );
    return { id, label, brands: orderedIds.map(brandId => entryById[brandId]) };
  });
};

export const getBrandsPagination = state => state.BrandsPage.pagination;
export const getBrandsInProgress = state => state.BrandsPage.fetchBrandsInProgress;
export const getBrandsError = state => state.BrandsPage.fetchBrandsError;
export const getFeaturedBrandsInProgress = state =>
  state.BrandsPage.fetchFeaturedBrandsInProgress;
export const getFeaturedBrandsError = state => state.BrandsPage.fetchFeaturedBrandsError;
export const getHeroBrandsInProgress = state => state.BrandsPage.fetchHeroBrandsInProgress;
export const getHeroBrandsError = state => state.BrandsPage.fetchHeroBrandsError;
