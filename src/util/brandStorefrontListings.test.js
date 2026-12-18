import {
  FEATURED_COUNT,
  FEATURED_COUNT_MOBILE,
  GRID_PAGE_SIZE,
  OCCASION_PANEL_COUNT,
  isSellable,
  listingOccasions,
  pickFirstViewListings,
  sortBestsellersFirst,
} from './brandStorefrontListings';

const makeListing = (n, publicData = {}, amount = 1000) => ({
  id: { uuid: `l${n}` },
  type: 'listing',
  attributes: { price: { amount }, publicData },
});

// 300 products with bestsellers, occasions and $0 items scattered through the list
const all = Array.from({ length: 300 }, (_, n) =>
  makeListing(
    n,
    {
      isBestseller: n % 23 === 5,
      ...(n % 31 === 0 ? { occasion: ['diwali'] } : {}),
      ...(n % 37 === 0 ? { occasion: 'diwali-festivals' } : {}),
      ...(n % 41 === 0 ? { occasion: ['gifting', 'wedding'] } : {}),
    },
    n % 10 === 1 ? 0 : 1000
  )
);

// The same steps BrandStorefront and BrandOccasionModule do
const firstView = (listings, featuredCount) => {
  const sellable = listings.filter(isSellable);
  const featured = sellable.slice(0, featuredCount);
  const ids = ls => ls.map(l => l.id.uuid);
  const panel = tags =>
    ids(
      sellable
        .filter(l => listingOccasions(l).some(t => tags.includes(t)))
        .slice(0, OCCASION_PANEL_COUNT)
    );
  return {
    featured: ids(featured),
    grid: ids(
      sortBestsellersFirst(sellable.filter(l => !featured.includes(l))).slice(0, GRID_PAGE_SIZE)
    ),
    diwali: panel(['diwali', 'diwali-festivals']),
    gifting: panel(['gifting']),
    wedding: panel(['wedding']),
  };
};

describe('pickFirstViewListings', () => {
  it.each([FEATURED_COUNT_MOBILE, FEATURED_COUNT])(
    'renders the same first view as the full list (%i featured products)',
    featuredCount => {
      const picked = pickFirstViewListings(all);
      expect(picked.length).toBeLessThan(60);
      expect(firstView(picked, featuredCount)).toEqual(firstView(all, featuredCount));
    }
  );

  it('handles short and empty lists', () => {
    expect(pickFirstViewListings([])).toEqual([]);
    expect(pickFirstViewListings(all.slice(0, 1))).toEqual(all.slice(0, 1));
  });
});
