/**
 * @jest-environment node
 */
import * as configBrands from '../../config/configBrands';
import { clearServerCache } from '../../util/serverCache';
import { queryUserListings } from './ProfilePage.duck';

// The node environment has no window, so this runs the server branch.
const brandId = 'brand-a';
const config = {
  layout: { listingImage: {} },
  accessControl: { marketplace: { private: false } },
};

const page = (params, total) => {
  const start = (params.page - 1) * 100;
  const data = Array.from({ length: Math.min(100, total - start) }, (_, i) => ({
    id: { uuid: `l${start + i}` },
    type: 'listing',
    attributes: { price: { amount: start + i === 7 ? 0 : 100 }, publicData: {} },
    relationships: { images: { data: [{ id: { uuid: `img${start + i}` }, type: 'image' }] } },
  }));
  const images = data.map(l => l.relationships.images.data[0]);
  return Promise.resolve({
    data: {
      data,
      included: [...images, { id: { uuid: brandId }, type: 'user' }],
      meta: { totalPages: Math.ceil(total / 100) },
    },
  });
};

const run = async (sdk, uuid) => {
  const actions = [];
  const dispatch = action =>
    typeof action === 'function' ? action(dispatch, () => ({}), sdk) : actions.push(action);
  await queryUserListings({ uuid }, config)(dispatch);
  const find = type => actions.find(a => a.type === type)?.payload;
  return {
    entities: find('marketplaceData/addEntities'),
    result: find('ProfilePage/queryUserListings/fulfilled'),
    error: find('ProfilePage/queryUserListings/rejected'),
  };
};

describe('brand listings on the server', () => {
  beforeEach(() => {
    clearServerCache();
    jest
      .spyOn(configBrands, 'getBrandSlugById')
      .mockImplementation(id => (id === brandId ? 'brand-a-slug' : null));
  });

  it('sends the first view with its images and the full product count', async () => {
    const sdk = { listings: { query: jest.fn(params => page(params, 250)) } };
    const { entities, result } = await run(sdk, brandId);

    expect(sdk.listings.query).toHaveBeenCalledTimes(3);
    expect(sdk.listings.query.mock.calls[0][0]['limit.images']).toBe(1);
    expect(result.sellableListingCount).toBe(249);
    expect(result.listingRefs).toHaveLength(16);

    const { data, included } = (entities.sdkResponse || entities).data;
    expect(data).toHaveLength(16);
    expect(included.filter(e => e.type === 'image')).toHaveLength(16);
    expect(included.some(e => e.type === 'user')).toBe(true);
  });

  it('reuses the first view for the next visitor', async () => {
    const sdk = { listings: { query: jest.fn(params => page(params, 250)) } };
    const first = await run(sdk, brandId);
    const second = await run(sdk, brandId);
    expect(sdk.listings.query).toHaveBeenCalledTimes(3);
    expect(second.result).toEqual(first.result);
  });

  it('does not keep a failure', async () => {
    const query = jest
      .fn(params => page(params, 10))
      .mockImplementationOnce(() => Promise.reject(new Error('rate limited')));
    const sdk = { listings: { query } };
    expect((await run(sdk, brandId)).error).toBeDefined();
    expect((await run(sdk, brandId)).result.listingRefs).toHaveLength(9);
  });

  it('sends every listing of a profile that is not a brand', async () => {
    const sdk = { listings: { query: jest.fn(params => page(params, 50)) } };
    const { result } = await run(sdk, 'some-user');
    expect(result.listingRefs).toHaveLength(50);
  });
});
