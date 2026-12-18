import * as configBrands from '../../config/configBrands';
import { clearBrandProfileCache } from '../../util/brandProfileCache';
import {
  SET_BESTSELLER_PRODUCTS,
  fetchBestsellersForBrands,
  fetchBrandProfiles,
  fetchBrands,
} from './BrandsPage.duck';

const listingsResponse = ids => ({
  data: {
    data: ids.map(uuid => ({ id: { uuid }, type: 'listing', attributes: { title: uuid } })),
    included: [{ id: { uuid: `img-${ids[0]}` }, type: 'image' }],
  },
});

const userResponse = uuid => ({
  data: { data: { id: { uuid }, type: 'user', attributes: {} }, included: [] },
});

describe('BrandsPage rate-limit batching', () => {
  let sdk;

  beforeEach(() => {
    clearBrandProfileCache();
    jest.restoreAllMocks();
    sdk = {
      users: { show: jest.fn(({ id }) => Promise.resolve(userResponse(id))) },
      listings: {
        query: jest.fn(params =>
          Promise.resolve(listingsResponse(params.ids || [`live-${params.author_id}`]))
        ),
      },
    };
  });

  describe('fetchBestsellersForBrands', () => {
    it('batches cached-pool brands into ids queries (no per-brand author_id query)', async () => {
      jest
        .spyOn(configBrands, 'getBestsellerProductIds')
        .mockImplementation(id => (id === 'cached' ? ['l1', 'l2', 'l3'] : []));

      const result = await fetchBestsellersForBrands(sdk, ['cached']);

      // One batched call, keyed by ids — never by author_id for a cached brand.
      expect(sdk.listings.query).toHaveBeenCalledTimes(1);
      const params = sdk.listings.query.mock.calls[0][0];
      expect(params.ids).toEqual(expect.arrayContaining(['l1', 'l2', 'l3']));
      expect(params.author_id).toBeUndefined();
      expect(params.pub_isBestseller).toBeUndefined();

      // Result keeps the { brandId, data, included } seam callers expect.
      const cached = result.find(r => r.brandId === 'cached');
      expect(cached.data.length).toBeGreaterThan(0);
      expect(cached.data.every(l => ['l1', 'l2', 'l3'].includes(l.id.uuid))).toBe(true);
    });

    it('asks for one image per listing and only the fields a card needs', async () => {
      await fetchBestsellersForBrands(sdk, ['cached', 'uncached']);
      sdk.listings.query.mock.calls.forEach(([params]) => {
        expect(params['limit.images']).toBe(1);
        expect(params['fields.listing']).not.toContain('publicData');
        expect(params['fields.listing']).toContain('publicData.priceInINR');
        expect(params['imageVariant.square-small']).toMatch(/q:75;f:auto/);
      });
    });

    it('falls back to the live author_id + pub_isBestseller query when no pool', async () => {
      jest.spyOn(configBrands, 'getBestsellerProductIds').mockReturnValue([]);

      const result = await fetchBestsellersForBrands(sdk, ['uncached']);

      expect(sdk.listings.query).toHaveBeenCalledTimes(1);
      const params = sdk.listings.query.mock.calls[0][0];
      expect(params.author_id).toBe('uncached');
      expect(params.pub_isBestseller).toBe(true);
      expect(params.ids).toBeUndefined();
      expect(result.map(r => r.brandId)).toContain('uncached');
    });

    it('mixes both paths: cached brands batched, uncached brands per-author', async () => {
      jest
        .spyOn(configBrands, 'getBestsellerProductIds')
        .mockImplementation(id => (id === 'cached' ? ['l1', 'l2'] : []));

      const result = await fetchBestsellersForBrands(sdk, ['cached', 'uncached']);

      const idsCalls = sdk.listings.query.mock.calls.filter(c => c[0].ids);
      const authorCalls = sdk.listings.query.mock.calls.filter(c => c[0].author_id);
      expect(idsCalls).toHaveLength(1); // one batched query covers all cached brands
      expect(authorCalls).toHaveLength(1); // one per uncached brand
      expect(result.map(r => r.brandId).sort()).toEqual(['cached', 'uncached']);
    });

    it('chunks batched ids to stay within the 100-per-query cap', async () => {
      // 20 brands x 8 buffered ids = 160 ids -> 2 chunks of <=100.
      const brandIds = Array.from({ length: 20 }, (_, i) => `b${i}`);
      jest
        .spyOn(configBrands, 'getBestsellerProductIds')
        .mockImplementation(id => Array.from({ length: 12 }, (_, i) => `${id}-l${i}`));

      await fetchBestsellersForBrands(sdk, brandIds);

      const idsCalls = sdk.listings.query.mock.calls.filter(c => c[0].ids);
      expect(idsCalls.length).toBeGreaterThan(1);
      idsCalls.forEach(([params]) => {
        expect(params.ids.length).toBeLessThanOrEqual(100);
      });
    });
  });

  describe('fetchBrandProfiles', () => {
    it('returns profile docs in input order', async () => {
      const result = await fetchBrandProfiles(sdk, ['a', 'b', 'c']);
      expect(result.map(r => r.data.id.uuid)).toEqual(['a', 'b', 'c']);
    });

    it('deduplicates repeat brand ids via the shared cache', async () => {
      await fetchBrandProfiles(sdk, ['a', 'b']);
      await fetchBrandProfiles(sdk, ['a', 'b']); // second page / remount
      // Each unique brand fetched once despite two passes.
      expect(sdk.users.show).toHaveBeenCalledTimes(2);
    });

    it('substitutes null for a failed brand without failing the batch', async () => {
      sdk.users.show = jest.fn(({ id }) =>
        id === 'bad' ? Promise.reject(new Error('nope')) : Promise.resolve(userResponse(id))
      );
      const result = await fetchBrandProfiles(sdk, ['good', 'bad']);
      expect(result[0].data.id.uuid).toBe('good');
      expect(result[1]).toBeNull();
    });
  });

  describe('rate limiting', () => {
    const rateLimited = () => Object.assign(new Error('Too many'), { status: 429 });

    beforeEach(() => {
      jest.spyOn(console, 'error').mockImplementation(() => {});
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('retries a rate-limited brand profile instead of dropping the brand', async () => {
      sdk.users.show
        .mockImplementationOnce(() => Promise.reject(rateLimited()))
        .mockImplementationOnce(() => Promise.reject(rateLimited()));
      const onFailure = jest.fn();

      const pending = fetchBrandProfiles(sdk, ['brand-a'], onFailure);
      await jest.advanceTimersByTimeAsync(3000);

      expect((await pending)[0].data.id.uuid).toBe('brand-a');
      expect(sdk.users.show).toHaveBeenCalledTimes(3);
      expect(onFailure).not.toHaveBeenCalled();
    });

    it('reports a failure that outlasts the retries, so a later load can repair it', async () => {
      sdk.users.show.mockImplementation(() => Promise.reject(rateLimited()));
      const onFailure = jest.fn();

      const pending = fetchBrandProfiles(sdk, ['brand-a'], onFailure);
      await jest.advanceTimersByTimeAsync(3000);

      expect(await pending).toEqual([null]);
      expect(onFailure).toHaveBeenCalledTimes(1);
    });

    it('does not treat a 404 as repairable', async () => {
      sdk.users.show.mockImplementation(() =>
        Promise.reject(Object.assign(new Error('Gone'), { status: 404 }))
      );
      const onFailure = jest.fn();

      expect(await fetchBrandProfiles(sdk, ['brand-a'], onFailure)).toEqual([null]);
      expect(sdk.users.show).toHaveBeenCalledTimes(1);
      expect(onFailure).not.toHaveBeenCalled();
    });
  });

  describe('fetchBrands after a server render', () => {
    const loadedState = extra => ({
      BrandsPage: { brandIds: ['brand-a'], pagination: { page: 1 }, brandsLoadIncomplete: false, ...extra },
    });

    it('reuses a complete result with no API calls', async () => {
      const dispatch = jest.fn();
      await fetchBrands({ page: 1 })(dispatch, () => loadedState(), sdk);
      expect(dispatch).not.toHaveBeenCalled();
      expect(sdk.users.show).not.toHaveBeenCalled();
      expect(sdk.listings.query).not.toHaveBeenCalled();
    });

    it('fetches again when the earlier load was incomplete', async () => {
      const dispatch = jest.fn();
      const getState = () => loadedState({ brandsLoadIncomplete: true });
      jest.spyOn(configBrands, 'getPaginatedBrandIds').mockReturnValue({
        brandIds: ['brand-a'],
        totalPages: 1,
        totalItems: 1,
      });
      jest.spyOn(configBrands, 'getBestsellerProductIds').mockReturnValue([]);
      jest.spyOn(configBrands, 'getFeaturedProductIds').mockReturnValue([]);
      await fetchBrands({ page: 1 })(dispatch, getState, sdk);
      expect(dispatch).toHaveBeenCalled();
      expect(sdk.users.show).toHaveBeenCalled();
    });

    it('stores ids per brand and only the images of the picked products', async () => {
      jest.spyOn(configBrands, 'getPaginatedBrandIds').mockReturnValue({
        brandIds: ['brand-a', 'brand-b'],
        totalPages: 1,
        totalItems: 2,
      });
      jest
        .spyOn(configBrands, 'getBestsellerProductIds')
        .mockImplementation(id => Array.from({ length: 8 }, (_, i) => `${id}-l${i}`));
      jest.spyOn(configBrands, 'getFeaturedProductIds').mockReturnValue([]);
      sdk.listings.query = jest.fn(({ ids }) =>
        Promise.resolve({
          data: {
            data: ids.map(uuid => ({
              id: { uuid },
              type: 'listing',
              attributes: { title: uuid },
              relationships: { images: { data: [{ id: { uuid: `img-${uuid}` }, type: 'image' }] } },
            })),
            included: ids.map(uuid => ({ id: { uuid: `img-${uuid}` }, type: 'image' })),
          },
        })
      );

      const dispatch = jest.fn();
      const getState = () => loadedState({ brandIds: [], pagination: null });
      await fetchBrands({ page: 1 })(dispatch, getState, sdk);
      const actions = dispatch.mock.calls.map(([action]) => action);

      const { payload } = actions.find(a => a.type === SET_BESTSELLER_PRODUCTS);
      expect(Object.keys(payload)).toEqual(['brand-a', 'brand-b']);
      expect(payload['brand-a'].data).toHaveLength(4);
      expect(Object.keys(payload['brand-a'])).toEqual(['data']);
      expect(Object.keys(payload['brand-a'].data[0])).toEqual(['id', 'type']);

      const entities = actions.find(a => a.type === 'marketplaceData/addEntities').payload;
      const { included } = (entities.sdkResponse || entities).data;
      const shown = Object.values(payload).flatMap(b => b.data.map(l => `img-${l.id.uuid}`));
      expect(included.map(e => e.id.uuid).sort()).toEqual(shown.sort());
    });
  });
});
