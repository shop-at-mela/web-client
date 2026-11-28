import { isUnknownOccasionSlug, OCCASION_LANDING_CONTENT } from './giftingContent';

describe('isUnknownOccasionSlug', () => {
  const labels = { wedding: 'Wedding', baby_shower: 'Baby Shower' };

  it('treats /gifts (no slug) as known', () => {
    expect(isUnknownOccasionSlug(undefined, labels)).toBe(false);
  });

  it('keeps occasion values and curated slugs as pages', () => {
    expect(isUnknownOccasionSlug('wedding', labels)).toBe(false);
    expect(isUnknownOccasionSlug(Object.keys(OCCASION_LANDING_CONTENT)[0], {})).toBe(false);
  });

  it('flags anything else so the page answers 404', () => {
    expect(isUnknownOccasionSlug('nope', labels)).toBe(true);
    // Object prototype keys are not occasions
    expect(isUnknownOccasionSlug('toString', labels)).toBe(true);
    expect(isUnknownOccasionSlug('constructor', labels)).toBe(true);
  });
});

describe('getOccasionPageSlugs (sitemap R3-1)', () => {
  const { getOccasionPageSlugs, OCCASION_LANDING_CONTENT } = require('./giftingContent');

  it('lists curated slugs and config occasion values once each', () => {
    const slugs = getOccasionPageSlugs({ diwali: 'Diwali', onam: 'Onam' });
    Object.keys(OCCASION_LANDING_CONTENT).forEach(slug => expect(slugs).toContain(slug));
    expect(slugs).toContain('onam');
    expect(slugs.filter(s => s === 'diwali')).toHaveLength(1);
  });
});

describe('isGiftingConfirmedEmpty (noindex for empty occasion pages, R3-2)', () => {
  const { isGiftingConfirmedEmpty } = require('./giftingContent');
  const empty = {
    searchInProgress: false,
    searchListingsError: null,
    pagination: { totalItems: 0 },
    listings: [],
    hasChipFilter: false,
  };

  it('is true only for a finished, successful, unfiltered empty search', () => {
    expect(isGiftingConfirmedEmpty(empty)).toBe(true);
  });

  it('is false while loading, on error, before any search, with a chip filter, or with results', () => {
    expect(isGiftingConfirmedEmpty({ ...empty, searchInProgress: true })).toBe(false);
    expect(isGiftingConfirmedEmpty({ ...empty, searchListingsError: new Error('x') })).toBe(false);
    expect(isGiftingConfirmedEmpty({ ...empty, pagination: null })).toBe(false);
    expect(isGiftingConfirmedEmpty({ ...empty, hasChipFilter: true })).toBe(false);
    expect(
      isGiftingConfirmedEmpty({ ...empty, pagination: { totalItems: 3 }, listings: [{}] })
    ).toBe(false);
  });
});
