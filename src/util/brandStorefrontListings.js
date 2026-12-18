/**
 * Product selection rules of the brand storefront (/brands/:brandSlug). BrandStorefront uses them
 * to lay out the page, and ProfilePage.duck.js to decide which products the server sends, so both
 * have to agree.
 */

// Featured row: 3 products on mobile, 4 on larger screens.
export const FEATURED_COUNT_MOBILE = 3;
export const FEATURED_COUNT = 4;
// "All products" grid: products shown first, and added per scroll step.
export const GRID_PAGE_SIZE = 12;
// Products shown per occasion panel.
export const OCCASION_PANEL_COUNT = 6;

// P0.2: $0 promo SKUs are excluded from every public grid.
export const isSellable = listing => (listing.attributes?.price?.amount ?? 0) > 0;

// publicData.occasion is stored as an array (schema-aware ingestion) or,
// for older listings ingested before the schema was configured, a bare string.
export const listingOccasions = listing => {
  const occasions = listing?.attributes?.publicData?.occasion;
  if (Array.isArray(occasions)) return occasions;
  if (typeof occasions === 'string') return [occasions];
  return [];
};

/** Bestsellers first, original order otherwise. */
export const sortBestsellersFirst = listings => {
  const rank = l => (l.attributes?.publicData?.isBestseller ? 1 : 0);
  return [...listings].sort((a, b) => rank(b) - rank(a));
};

/**
 * The products needed to render the first view of a brand storefront exactly as the full list
 * would: the featured row, the first grid page and the occasion panels. Original order is kept.
 *
 * @param {Array} listings all listings of the brand
 * @returns {Array} subset of listings
 */
export const pickFirstViewListings = listings => {
  const sellable = listings.filter(isSellable);
  const picked = new Set(sellable.slice(0, FEATURED_COUNT));

  // Start from the smaller featured row: its 4th product is in the grid on mobile.
  sortBestsellersFirst(sellable.slice(FEATURED_COUNT_MOBILE))
    .slice(0, GRID_PAGE_SIZE + FEATURED_COUNT - FEATURED_COUNT_MOBILE)
    .forEach(l => picked.add(l));

  // Panels can combine several tags, so keep enough products for every single tag.
  const countByTag = {};
  sellable.forEach(listing => {
    listingOccasions(listing).forEach(tag => {
      countByTag[tag] = (countByTag[tag] || 0) + 1;
      if (countByTag[tag] <= OCCASION_PANEL_COUNT) picked.add(listing);
    });
  });

  return sellable.filter(l => picked.has(l));
};
