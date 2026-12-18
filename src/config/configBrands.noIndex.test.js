// Brand config is chosen by REACT_APP_ENV at module load (production map is empty),
// so force the populated map before requiring the module.
process.env.REACT_APP_ENV = 'test';
const { getAllBrandSlugs, isBrandNoIndex } = require('./configBrands');

describe('brand noIndex flag', () => {
  it('does not flag other brands or unknown slugs', () => {
    expect(isBrandNoIndex('masilo')).toBe(false);
    expect(isBrandNoIndex('does-not-exist')).toBe(false);
    expect(isBrandNoIndex(undefined)).toBe(false);
  });

  it('getAllBrandSlugs keeps brands that are not noIndex', () => {
    const slugs = getAllBrandSlugs();
    expect(slugs).toContain('masilo');
  });
});
