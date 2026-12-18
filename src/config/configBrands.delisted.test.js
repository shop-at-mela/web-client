// Brand config is chosen by REACT_APP_ENV at module load (production map is empty),
// so force the populated map before requiring the module.
process.env.REACT_APP_ENV = 'test';
const {
  DELISTED_BRAND_SLUGS,
  CURATED_BRAND_SLUG_ORDER,
  FLAGSHIP_BRAND_SLUGS,
  allBrandIds,
  brandConfigurations,
  configuredBrandSlugs,
  getAllBrandSlugs,
  getBrandIdBySlug,
  getWeeklyFlagshipBrandId,
} = require('./configBrands');

// Runs for every entry in DELISTED_BRAND_SLUGS, so a newly delisted brand needs no new test.
describe.each(DELISTED_BRAND_SLUGS)('delisted brand %s', slug => {
  it('matches a configured brand (a typo would leave the brand live)', () => {
    expect(configuredBrandSlugs).toContain(slug);
  });

  it('is left out of every public brand list', () => {
    expect(getBrandIdBySlug(slug)).toBeFalsy(); // /brands/:slug is a 404
    expect(getAllBrandSlugs()).not.toContain(slug); // sitemap
    expect(Object.values(brandConfigurations).map(b => b.slug)).not.toContain(slug);
    expect(CURATED_BRAND_SLUG_ORDER).not.toContain(slug);
    expect(FLAGSHIP_BRAND_SLUGS).not.toContain(slug);
  });
});

describe('listed brands', () => {
  it('keeps every brand that is not delisted', () => {
    const listed = configuredBrandSlugs.filter(slug => !DELISTED_BRAND_SLUGS.includes(slug));
    expect(allBrandIds.map(id => brandConfigurations[id]?.slug).sort()).toEqual(listed.sort());
  });

  it('still has a flagship brand for the weekly spotlight', () => {
    expect(getWeeklyFlagshipBrandId()).toBeTruthy();
  });
});
