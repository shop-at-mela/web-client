/**
 * giftingContent.js
 *
 * Per-route copy + SEO metadata for GiftingPage (`/gifts` and `/occasions/:occasionSlug`).
 * Kept data-only — no config/env reads here — so GiftingPage.js is the single place that
 * resolves absolute URLs (e.g. config.marketplaceRootURL for an OG image), per
 * gifting-festival-traffic-prd.md Day 2 Phase 1 ("no inline env literals" in this file).
 */

// Occasions with hand-written landing copy — the near-term festival sequence
// (gifting-festival-traffic-prd.md's Shopper-behavior model: Pinterest's 6-8wk lead time
// means these need to be live before copy can be written for every enum value). Any other
// occasion slug in configListing.js's `occasion` enumOptions still renders a working page —
// see getGiftingContent's generic fallback below — so adding a new occasion value never
// produces a blank/broken /occasions/:slug page while it waits for curated copy.
export const OCCASION_LANDING_CONTENT = {
  diwali: {
    heading: 'Diwali Gifts',
    subheading: 'Curated Diwali gifts from independent Indian brands: diyas to festive wear.',
    metaDescription:
      'Shop Diwali gifts from independent Indian brands: home décor, festive fashion, and gourmet hampers, ethically made.',
  },
  'diwali-festivals': {
    heading: 'Diwali & Festival Gifts',
    subheading: 'Festive wear, décor, and gifts for Diwali and the festival season.',
    metaDescription: 'Shop Diwali and festival-season gifts from independent Indian brands.',
  },
  navratri: {
    heading: 'Navratri Gifts',
    subheading:
      'Vibrant Navratri-ready fashion and gifting picks from independent Indian designers.',
    metaDescription: 'Shop Navratri gifts and festive fashion from independent Indian brands.',
  },
  karva_chauth: {
    heading: 'Karva Chauth Gifts',
    subheading:
      'Thoughtful Karva Chauth gifts: jewelry, fashion, and self-care from Indian brands.',
    metaDescription: 'Shop Karva Chauth gifts from independent Indian brands.',
  },
  raksha_bandhan: {
    heading: 'Raksha Bandhan Gifts',
    subheading: 'Gifts for siblings this Raksha Bandhan, from independent Indian brands.',
    metaDescription: 'Shop Raksha Bandhan gifts from independent Indian brands.',
  },
  bhai_dooj: {
    heading: 'Bhai Dooj Gifts',
    subheading: 'Gifts for Bhai Dooj, from independent Indian brands.',
    metaDescription: 'Shop Bhai Dooj gifts from independent Indian brands.',
  },
  wedding: {
    heading: 'Wedding Gifts',
    subheading: 'Wedding and wedding-guest gifts from independent Indian brands.',
    metaDescription: 'Shop wedding gifts from independent Indian brands.',
  },
};

// Fallback for /gifts (no occasionSlug) — the broad, always-on gifting landing.
export const DEFAULT_GIFTING_CONTENT = {
  heading: 'Gifts',
  subheading: 'Curated gifts from independent Indian brands, for every celebration.',
  metaDescription:
    'Shop curated gifts from independent Indian brands: home décor, fashion, jewelry, and more.',
};

// "Under $X" price bands — value is the `price` query param (min,max in whole currency
// units, matching config/configSearch.js's priceFilter format), not subunits.
export const GIFT_PRICE_BANDS = [
  { label: 'Under $25', priceParam: '0,25' },
  { label: 'Under $50', priceParam: '0,50' },
  { label: 'Under $100', priceParam: '0,100' },
];

// Curated subset of configListing.js's `recipient` enumOptions — the full 10-value list
// is too many chips for a single row; these are the highest-signal gifting recipients.
// Query lights up once Day 1's `flex-cli search set --key recipient` has run
// (gifting-festival-traffic-prd.md §1G) — until then it silently returns unfiltered results.
export const GIFT_RECIPIENT_CHIPS = [
  { option: 'for_mom', label: 'For Mom' },
  { option: 'for_dad', label: 'For Dad' },
  { option: 'for_couple', label: 'For Couple' },
  { option: 'for_kids', label: 'For Kids' },
  { option: 'for_baby', label: 'For Baby' },
  { option: 'for_host', label: 'For Host' },
];

/**
 * @param {string|undefined} occasionSlug
 * @param {(slug: string) => string} getLabel - slug→label lookup, see util/occasionLabels.js
 * @returns {{heading: string, subheading: string, metaDescription: string}}
 */
export const getGiftingContent = (occasionSlug, getLabel) => {
  if (!occasionSlug) return DEFAULT_GIFTING_CONTENT;

  const curated = OCCASION_LANDING_CONTENT[occasionSlug];
  if (curated) return curated;

  // Generic template for any occasion slug that doesn't have hand-written copy yet.
  const label = getLabel(occasionSlug);
  return {
    heading: `${label} Gifts`,
    subheading: `Curated ${label} gifts from independent Indian brands.`,
    metaDescription: `Shop ${label} gifts from independent Indian brands.`,
  };
};

/**
 * An /occasions/:slug is a page only if the slug is an occasion value (from the listing
 * config labels) or has curated copy. Anything else renders the 404 page, not a generic
 * "<slug> Gifts" page (search-console-indexing-fixes-prd.md R1-4).
 *
 * @param {String?} occasionSlug
 * @param {Object} knownLabels map of occasion value -> label (OCCASION_LABELS)
 * @returns {Boolean}
 */
const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

export const isUnknownOccasionSlug = (occasionSlug, knownLabels = {}) =>
  !!occasionSlug &&
  !hasOwn(OCCASION_LANDING_CONTENT, occasionSlug) &&
  !hasOwn(knownLabels, occasionSlug);

/**
 * Every /occasions/:slug that is a page: slugs with curated copy plus the occasion values
 * from the listing config. Used by the server sitemap (search-console PRD R3-1), which
 * then keeps only the ones with listings.
 *
 * @param {Object} knownLabels map of occasion value -> label (OCCASION_LABELS)
 * @returns {Array<String>}
 */
export const getOccasionPageSlugs = (knownLabels = {}) =>
  Array.from(new Set([...Object.keys(OCCASION_LANDING_CONTENT), ...Object.keys(knownLabels)]));

/**
 * True only when the occasion's listings query finished successfully and returned
 * nothing: the page then sends `noindex, follow` (R3-2). False while loading, before a
 * search ran (pagination null), on a fetch error, and while a price or recipient chip
 * filter is active (an empty filtered view says nothing about the occasion itself).
 */
export const isGiftingConfirmedEmpty = ({
  searchInProgress,
  searchListingsError,
  pagination,
  listings,
  hasChipFilter,
}) =>
  !searchInProgress &&
  !searchListingsError &&
  !hasChipFilter &&
  pagination?.totalItems === 0 &&
  (listings || []).length === 0;
