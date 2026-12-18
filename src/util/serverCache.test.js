/**
 * @jest-environment node
 */
import { cachedOnServer, clearServerCache } from './serverCache';

describe('cachedOnServer', () => {
  beforeEach(() => clearServerCache());
  afterEach(() => {
    jest.restoreAllMocks();
    delete global.window;
  });

  it('shares one fetch until the entry expires', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(0);
    const fetchData = jest.fn(() => Promise.resolve('data'));
    await Promise.all([cachedOnServer('a', fetchData), cachedOnServer('a', fetchData)]);
    expect(fetchData).toHaveBeenCalledTimes(1);
    now.mockReturnValue(5 * 60 * 1000);
    await cachedOnServer('a', fetchData);
    expect(fetchData).toHaveBeenCalledTimes(2);
  });

  it('does not keep a failure', async () => {
    const fail = jest.fn(() => Promise.reject(new Error('nope')));
    await expect(cachedOnServer('a', fail)).rejects.toThrow('nope');
    expect(await cachedOnServer('a', () => Promise.resolve('data'))).toBe('data');
  });

  it('serves the last good data when a refresh fails, then retries', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(0);
    await cachedOnServer('a', () => Promise.resolve('good'));
    now.mockReturnValue(60 * 60 * 1000);
    expect(await cachedOnServer('a', () => Promise.reject(new Error('429')))).toBe('good');
    expect(await cachedOnServer('a', () => Promise.resolve('new'))).toBe('new');
  });

  it('does nothing in the browser', async () => {
    global.window = {};
    const fetchData = jest.fn(() => Promise.resolve('data'));
    await cachedOnServer('a', fetchData);
    await cachedOnServer('a', fetchData);
    expect(fetchData).toHaveBeenCalledTimes(2);
  });
});
