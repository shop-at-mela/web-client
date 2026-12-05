/**
 * This is the main server to run the production application.
 *
 * Running the server requires that `npm run build` is run so that the
 * production JS bundle can be imported.
 *
 * This server renders the requested URL in the server side for
 * performance, SEO, etc., and properly handles redirects, HTTP status
 * codes, and serving the static assets.
 *
 * When the application is loaded in a browser, the client side app
 * takes control and all the functionality such as routing is handled
 * in the client.
 */

// This enables nice stacktraces from the minified production bundle
require('source-map-support').install();

// Configure process.env with .env.* files
require('./env').configureEnv();

// Setup Sentry
// Note 1: This needs to happen before other express requires
// Note 2: this doesn't use instrument.js file but log.js
const log = require('./log');

const fs = require('fs');
const express = require('express');
const helmet = require('helmet');
const compression = require('compression');
const cookieParser = require('cookie-parser');
const bodyParser = require('body-parser');
const enforceSsl = require('express-enforces-ssl');
const path = require('path');
const passport = require('passport');

const auth = require('./auth');
const apiRouter = require('./apiRouter');
const wellKnownRouter = require('./wellKnownRouter');
const webmanifestResourceRoute = require('./resources/webmanifest');
const robotsTxtRoute = require('./resources/robotsTxt');
const sitemapResourceRoute = require('./resources/sitemap');
const { getExtractors } = require('./importer');
const renderer = require('./renderer');
const dataLoader = require('./dataLoader');
const { generateCSPNonce, csp } = require('./csp');
const sdkUtils = require('./api-util/sdk');
const { getSDKProxy } = require('./api-util/sdkCacheProxy');
const profoundAnalytics = require('./profoundAnalytics');
const { getInrToUsdRate } = require('./fxRate');
const { redirectTrailingSlash } = require('./trailingSlash');

const buildPath = path.resolve(__dirname, '..', 'build');
const dev = process.env.REACT_APP_ENV === 'development';
const PORT = parseInt(process.env.PORT, 10);
const redirectSSL =
  process.env.SERVER_SHARETRIBE_REDIRECT_SSL != null
    ? process.env.SERVER_SHARETRIBE_REDIRECT_SSL
    : process.env.REACT_APP_SHARETRIBE_USING_SSL;
const REDIRECT_SSL = redirectSSL === 'true';
const TRUST_PROXY = process.env.SERVER_SHARETRIBE_TRUST_PROXY || null;
const CSP = process.env.REACT_APP_CSP;
const cspReportUrl = '/csp-report';
const cspEnabled = CSP === 'block' || CSP === 'report';

// Without these, something will break for sure
const MANDATORY_ENV_VARIABLES = [
  'REACT_APP_SHARETRIBE_SDK_CLIENT_ID',
  'SHARETRIBE_SDK_CLIENT_SECRET',
  'REACT_APP_MARKETPLACE_NAME',
  'REACT_APP_MARKETPLACE_ROOT_URL',
];
const isEmpty = value => value == null || (value.hasOwnProperty('length') && value.length === 0);
const checkEnvVariables = variables => {
  const missingEnvVariables = variables.filter(v => isEmpty(process.env?.[v]));
  if (missingEnvVariables.length > 0) {
    console.error(`Required environment variable is not set: ${missingEnvVariables.join(', ')}`);
    process.exit(9);
  }
};
checkEnvVariables(MANDATORY_ENV_VARIABLES);

const app = express();

const errorPage500 = fs.readFileSync(path.join(buildPath, '500.html'), 'utf-8');
const errorPage404 = fs.readFileSync(path.join(buildPath, '404.html'), 'utf-8');

// Forward request logs to Profound Agent Analytics. Mounted first so that every request,
// including bot traffic rejected by the filter below, is recorded. See server/profoundAnalytics.js
app.use(profoundAnalytics);

// Filter out bot requests that scan websites for php vulnerabilities
// from paths like /asdf/index.php, //cms/wp-includes/wlwmanifest.xml, etc.
// There's no need to pass those to React app rendering as it causes unnecessary asset fetches.
// Note: you might want to do this on the edge server instead.
app.use(
  /.*(\.php|\.php7|\/wp-.*\/.*|cgi-bin.*|htdocs\.rar|htdocs\.zip|root\.7z|root\.rar|root\.zip|www\.7z|www\.rar|wwwroot\.7z)$/,
  (req, res) => {
    return res.status(404).send(errorPage404);
  }
);

// The helmet middleware sets various HTTP headers to improve security.
// See: https://www.npmjs.com/package/helmet
// Helmet 4 doesn't disable CSP by default so we need to do that explicitly.
// If csp is enabled we will add that separately.

app.use(
  helmet({
    contentSecurityPolicy: false,
    referrerPolicy: {
      policy: 'origin',
    },
  })
);

if (cspEnabled) {
  app.use(generateCSPNonce);

  // When a CSP directive is violated, the browser posts a JSON body
  // to the defined report URL and we need to parse this body.
  app.use(
    bodyParser.json({
      type: ['json', 'application/csp-report'],
    })
  );

  // CSP can be turned on in report or block mode. In report mode, the
  // browser checks the policy and calls the report URL when the
  // policy is violated, but doesn't block any requests. In block
  // mode, the browser also blocks the requests.

  // In Helmet 4,supplying functions as directive values is not supported.
  // That's why we need to create own middleware function that calls the Helmet's middleware function
  const reportOnly = CSP === 'report';
  app.use((req, res, next) => {
    csp(cspReportUrl, reportOnly)(req, res, next);
  });
}

// Redirect HTTP to HTTPS if REDIRECT_SSL is `true`.
// This also works behind reverse proxies (load balancers) as they are for example used by Heroku.
// In such cases, however, the TRUST_PROXY parameter has to be set (see below)
//
// Read more: https://github.com/aredo/express-enforces-ssl
//
if (REDIRECT_SSL) {
  app.use(enforceSsl());
}

// Set the TRUST_PROXY when running the app behind a reverse proxy.
//
// For example, when running the app in Heroku, set TRUST_PROXY to `true`.
//
// Read more: https://expressjs.com/en/guide/behind-proxies.html
//
if (TRUST_PROXY === 'true') {
  app.enable('trust proxy');
} else if (TRUST_PROXY === 'false') {
  app.disable('trust proxy');
} else if (TRUST_PROXY !== null) {
  app.set('trust proxy', TRUST_PROXY);
}

// /categories/Fashion/ -> 301 /categories/Fashion, so each page has one URL.
// See server/trailingSlash.js.
app.use(redirectTrailingSlash);

app.use(compression());
app.use(
  '/static',
  express.static(path.join(buildPath, 'static'), {
    setHeaders: (res, path) => {
      const isMain = path.match(
        /^\/.*static\/(js|css)\/main\.[a-z0-9]+\.(css|js|css\.map|js\.map)$/g
      );
      const isChunk = path.match(
        /^\/.*static\/(js|css)\/.*\.[a-z0-9]+\.chunk\.(css|js|css\.map|js\.map)$/g
      );
      const isMapboxSDK = path.match(
        /^\/.*static\/scripts\/mapbox\/mapbox-sdk@0.16.2\/mapbox-sdk\.min\.js$/g
      );

      if (isMain || isChunk || isMapboxSDK) {
        // cache for one year
        res.setHeader('Cache-Control', 'public, max-age=31557600');
      }
    },
  })
);
app.use(cookieParser());

// We don't serve favicon.ico from root. PNG images are used instead for icons through link elements.
app.get('/favicon.ico', (req, res) => {
  res.status(404).send('favicon.ico not found.');
});

// robots.txt is generated by resources/robotsTxt.js
// It creates the sitemap URL with the correct marketplace URL
app.get('/robots.txt', robotsTxtRoute);

// Handle different sitemap-* resources. E.g. /sitemap-index.xml
app.get('/sitemap-:resource', sitemapResourceRoute);

// Generate web app manifest
// When developing with "yarn run dev",
// you can reach the manifest from http://localhost:3500/site.webmanifest
// The corresponding <link> element is set in src/components/Page/Page.js
app.get('/site.webmanifest', webmanifestResourceRoute);

// These .well-known/* endpoints will be enabled if you are using this template as OIDC proxy
// https://www.sharetribe.com/docs/cookbook-social-logins-and-sso/setup-open-id-connect-proxy/
// We need to handle these endpoints separately so that they are accessible by Sharetribe backend
// even if you have enabled basic authentication e.g. in staging environment.
app.use('/.well-known', wellKnownRouter);

// Use basic authentication when not in dev mode. This is
// intentionally after the static middleware and /.well-known
// endpoints as those will bypass basic auth.
if (!dev) {
  const USERNAME = process.env.BASIC_AUTH_USERNAME;
  const PASSWORD = process.env.BASIC_AUTH_PASSWORD;
  const hasUsername = typeof USERNAME === 'string' && USERNAME.length > 0;
  const hasPassword = typeof PASSWORD === 'string' && PASSWORD.length > 0;

  // If BASIC_AUTH_USERNAME and BASIC_AUTH_PASSWORD have been set - let's use them
  if (hasUsername && hasPassword) {
    app.use(auth.basicAuth(USERNAME, PASSWORD));
  }
}

// Initialize Passport.js  (http://www.passportjs.org/)
// Passport is authentication middleware for Node.js
// We use passport to enable authenticating with
// a 3rd party identity provider (e.g. Facebook or Google)
app.use(passport.initialize());

// Server-side routes that do not render the application
app.use('/api', apiRouter);

const noCacheHeaders = {
  'Cache-control': 'no-cache, no-store, must-revalidate',
};

// Deep search-result pages (e.g. /s?page=385) are essentially never requested
// by real users but are a common bot/scraper pattern. Rendering one costs the
// same memory as any other page (fresh Redux store + SSR render + serialized
// preloaded state), so a burst of concurrent deep-page requests can exhaust
// the server's memory even though no single request is unusually large.
// Rejecting them before any data loading or rendering happens is what
// actually bounds memory use; the 404 status also causes Googlebot to reduce
// its crawl rate for the URL pattern.
const MAX_SSR_SEARCH_PAGE = parseInt(process.env.MAX_SSR_SEARCH_PAGE, 10) || 20;

// Caps how many requests are allowed to be inside the data-loading/render
// pipeline at the same time. Without this, a burst of concurrent requests
// (bot fan-out, traffic spike) each hold their own Redux store and SSR
// render tree in memory simultaneously with no upper bound. Requests beyond
// the limit wait in a FIFO queue instead of starting immediately.
const MAX_CONCURRENT_RENDERS = parseInt(process.env.MAX_CONCURRENT_RENDERS, 10) || 8;
// Caps how many requests may wait for a slot. Without this, sustained
// (not just bursty) overload grows the queue without bound -- each queued
// request still holds its req/res objects and open socket, so an unbounded
// queue just delays the same memory growth instead of preventing it. Once
// the queue is full, further requests are rejected immediately with 503
// rather than parked.
const MAX_RENDER_QUEUE_LENGTH = parseInt(process.env.MAX_RENDER_QUEUE_LENGTH, 10) || 40;
let activeRenderCount = 0;
const renderQueue = [];
const acquireRenderSlot = () => {
  if (activeRenderCount < MAX_CONCURRENT_RENDERS) {
    activeRenderCount += 1;
    return Promise.resolve();
  }
  if (renderQueue.length >= MAX_RENDER_QUEUE_LENGTH) {
    return Promise.reject(new Error('render-queue-full'));
  }
  return new Promise(resolve => renderQueue.push(resolve));
};
const releaseRenderSlot = () => {
  const next = renderQueue.shift();
  if (next) {
    next();
  } else {
    activeRenderCount -= 1;
  }
};

app.get('/{*splat}', async (req, res) => {
  if (req.url.startsWith('/static/')) {
    // The express.static middleware only handles static resources
    // that it finds, otherwise passes them through. However, we don't
    // want to render the app for missing static resources and can
    // just return 404 right away.
    return res.status(404).send('Static asset not found.');
  }

  if (req.url === '/_status.json') {
    return res.status(200).send({ status: 'ok' });
  }

  const requestUrl = new URL(req.url, 'http://localhost');
  const requestedPage = parseInt(requestUrl.searchParams.get('page'), 10);
  const isSearchPath = requestUrl.pathname === '/s' || requestUrl.pathname.startsWith('/s/');
  if (isSearchPath && requestedPage > MAX_SSR_SEARCH_PAGE) {
    res.set({ 'X-Robots-Tag': 'noindex' });
    return res.status(404).send(errorPage404);
  }

  const context = {};

  // Until we have a better plan for caching dynamic content and we
  // make sure that no sensitive data can appear in the prefetched
  // data, let's disable response caching altogether.
  res.set(noCacheHeaders);

  // Bound how many requests can be inside data-loading/rendering at once.
  // Requests beyond MAX_CONCURRENT_RENDERS wait here instead of piling up
  // memory by all starting immediately; once the wait queue itself is full,
  // reject fast instead of growing it further.
  try {
    await acquireRenderSlot();
  } catch (e) {
    res.set({ 'Retry-After': '5' });
    return res.status(503).send(errorPage500);
  }

  // Everything below this point runs while a render slot is held. Some of
  // it (chunk extractor construction, SDK setup) is synchronous and can
  // throw (e.g. loadable-stats.json missing/partial mid-deploy) before any
  // promise chain exists to attach a .finally to. Without this try/catch,
  // a synchronous throw here would leak the slot permanently, and repeated
  // failures would eventually wedge every request behind a queue that never
  // drains -- a full outage, which is worse than the OOM this is meant to
  // prevent.
  let nodeExtractor;
  let webExtractor;
  let renderApp;
  let appInfo;
  let sdk;
  try {
    // Get chunk extractors from node and web builds
    // https://loadable-components.com/docs/api-loadable-server/#chunkextractor
    ({ nodeExtractor, webExtractor } = getExtractors());

    // Server-side entrypoint provides us the functions for server-side data loading and rendering
    const nodeEntrypoint = nodeExtractor.requireEntrypoint();
    ({ default: renderApp, ...appInfo } = nodeEntrypoint);

    // Note: Check ttl (time-to-live) and maxBytes (10MB by default for cached data) from sdkCacheProxy.js
    // You could also define maxBytes based on free memory: const maxBytes = os.freemem() * 0.5;
    const sharetribeSDK = sdkUtils.getSdk(req, res);
    sdk = getSDKProxy(sharetribeSDK);
  } catch (e) {
    releaseRenderSlot();
    log.error(e, 'server-side-render-failed');
    return res.status(500).send(errorPage500);
  }

  res.locals.beforeLoadDataTimestamp = Date.now();

  // Wrapped in Promise.resolve().then(...) so that a synchronous throw
  // inside loadData (e.g. configureStore failing) becomes a rejection that
  // flows through the .finally(releaseRenderSlot) below, rather than
  // escaping the chain entirely and leaking the render slot.
  Promise.resolve()
    .then(() => Promise.all([dataLoader.loadData(req.url, sdk, appInfo), getInrToUsdRate()]))
    .then(([data, inrToUsdRate]) => {
      res.locals.timestampAfterLoadData = Date.now();
      const cspNonce = cspEnabled ? res.locals.cspNonce : null;
      const dataWithRate = {
        ...data,
        preloadedState: { ...data.preloadedState, inrToUsdRate },
      };

      return renderer.render(req.url, context, dataWithRate, renderApp, webExtractor, cspNonce);
    })
    .finally(releaseRenderSlot)
    .then(html => {
      res.locals.timestampAfterRender = Date.now();

      if (dev) {
        // Simple logging to inspect the SSR behavior against localhost:4000 (yarn run dev-server)
        const debugData = {
          url: req.url,
          context,
          loadDataMs: res.locals.timestampAfterLoadData - res.locals.beforeLoadDataTimestamp,
          renderingMs: res.locals.timestampAfterRender - res.locals.timestampAfterLoadData,
        };
        console.log(`\nRender info:\n${JSON.stringify(debugData, null, '  ')}`); // eslint-disable-line no-console
      }

      if (context.unauthorized) {
        // Routes component injects the context.unauthorized when the
        // user isn't logged in to view the page that requires
        // authentication.
        sdk.authInfo().then(authInfo => {
          if (authInfo && authInfo.isAnonymous === false) {
            // It looks like the user is logged in.
            // Full verification would require actual call to API
            // to refresh the access token
            res.status(200).send(html);
          } else {
            // Current token is anonymous.
            res.status(401).send(html);
          }
        });
      } else if (context.forbidden) {
        res.status(403).send(html);
      } else if (context.url) {
        // React Router injects the context.url if a redirect was rendered.
        // Pages mark permanent moves (e.g. /l/:id -> /l/:slug/:id) with
        // context.permanentRedirect; everything else stays a 302.
        res.redirect(context.permanentRedirect ? 301 : 302, context.url);
      } else if (context.notfound) {
        // NotFoundPage component injects the context.notfound when a
        // 404 should be returned
        res.status(404).send(html);
      } else if (context.unavailable) {
        // A temporary failure (API error, rate limit, data load failed): ask crawlers to
        // come back later instead of indexing an error or loading page as a 200.
        res.set('Retry-After', '300');
        res.set('X-Robots-Tag', 'noindex');
        res.status(503).send(html);
      } else {
        res.send(html);
      }
    })
    .catch(e => {
      log.error(e, 'server-side-render-failed');
      res.status(500).send(errorPage500);
    });
});

// Set error handler. If Sentry is set up, all error responses
// will be logged there.
log.setupExpressErrorHandler(app);

if (cspEnabled) {
  // Dig out the value of the given CSP report key from the request body.
  const reportValue = (req, key) => {
    const report = req.body ? req.body['csp-report'] : null;
    return report && report[key] ? report[key] : key;
  };

  // Handler for CSP violation reports.
  app.post(cspReportUrl, (req, res) => {
    const effectiveDirective = reportValue(req, 'effective-directive');
    const blockedUri = reportValue(req, 'blocked-uri');
    const msg = `CSP: ${effectiveDirective} doesn't allow ${blockedUri}`;
    log.error(new Error(msg), 'csp-violation');
    res.status(204).end();
  });
}

const server = app.listen(PORT, () => {
  const mode = dev ? 'development' : 'production';
  console.log(`Listening to port ${PORT} in ${mode} mode`); // eslint-disable-line no-console
  if (dev) {
    console.log(`Open http://localhost:${PORT}/ and start hacking!\n`); // eslint-disable-line no-console
  }
  // Build the sitemaps now so Googlebot never waits on a cold build after a deploy
  // (search-console-indexing-fixes-prd.md R3-5). warmSitemaps never throws.
  sitemapResourceRoute.warmSitemaps();
});

// Graceful shutdown:
// https://expressjs.com/en/advanced/healthcheck-graceful-shutdown.html
['SIGINT', 'SIGTERM'].forEach(signal => {
  process.on(signal, () => {
    console.log('Shutting down...'); // eslint-disable-line no-console
    server.close(() => {
      console.log('Server shut down.'); // eslint-disable-line no-console
    });
  });
});
