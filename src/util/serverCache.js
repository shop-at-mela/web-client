/**
 * Short-lived, in-memory cache for public marketplace data that every visitor's server render needs.
 * In the browser it does nothing: there the data is fetched as usual.
 *
 * Only use it for data that is the same for everyone. Never for anything tied to a user.
 */
const TTL_MS = 5 * 60 * 1000; // 5 minutes

const cache = new Map(); // key -> { ts, promise }

/**
 * @param {string} key identifies the data
 * @param {Function} fetchData returns a promise of the data
 * @returns {Promise} the cached or fetched data
 */
export const cachedOnServer = (key, fetchData) => {
  if (typeof window !== 'undefined') {
    return fetchData();
  }
  const cached = cache.get(key);
  if (cached && Date.now() - cached.ts < TTL_MS) {
    return cached.promise;
  }
  const entry = { ts: Date.now() };
  // A failed refresh (usually the API rate limit) falls back to the last good data,
  // however old, and the next visit tries again.
  const restorePrevious = () => {
    if (cache.get(key) !== entry) return;
    if (cached) {
      cache.set(key, cached);
    } else {
      cache.delete(key);
    }
  };
  entry.promise = fetchData().catch(error => {
    restorePrevious();
    if (cached) return cached.promise;
    throw error;
  });
  cache.set(key, entry);
  return entry.promise;
};

/** Test seam: reset cached entries between test cases. */
export const clearServerCache = () => cache.clear();
