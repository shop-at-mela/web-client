const { isRelativePath } = require('./api-util/url');

// Paths that must never be redirected: API calls (POST bodies, OAuth callbacks), OIDC
// endpoints and static assets keep their exact URL.
const SKIP_PREFIXES = ['/api/', '/.well-known/', '/static/'];

/**
 * Express middleware: a GET or HEAD request for a path that ends in "/" (other than the
 * root "/") gets a 301 to the same path without the slash, with the query string kept.
 * /categories/Fashion/ and /categories/Fashion are otherwise two 200 URLs for one page.
 * Canonical tags already drop the slash (Page.js stripTrailingSlash); the redirect is the
 * stronger signal Google recommends (search-console-indexing-fixes-prd.md R4-4).
 */
const redirectTrailingSlash = (req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return next();
  }

  const queryIndex = req.originalUrl.indexOf('?');
  const path = queryIndex === -1 ? req.originalUrl : req.originalUrl.slice(0, queryIndex);
  const query = queryIndex === -1 ? '' : req.originalUrl.slice(queryIndex);

  if (path.length <= 1 || !path.endsWith('/')) {
    return next();
  }
  if (SKIP_PREFIXES.some(prefix => path.startsWith(prefix))) {
    return next();
  }

  const target = path.replace(/\/+$/, '');
  // "//evil.com/" would become "//evil.com", a link to another site: never redirect to that.
  if (!target || !isRelativePath(target)) {
    return next();
  }

  return res.redirect(301, `${target}${query}`);
};

module.exports = { redirectTrailingSlash };
