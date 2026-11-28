/**
 * This is the main entrypoint file for the application.
 *
 * When loaded in the client side, the application is rendered in the
 * #root element.
 *
 * When the bundle created from this file is imported in the server
 * side, the exported `renderApp` function can be used for server side
 * rendering.
 *
 * Note that this file is required for the build process.
 */

// Dependency libs
import React from 'react';
import ReactDOMClient from 'react-dom/client';
import { loadableReady } from '@loadable/component';

// Import default styles before other CSS-related modules are imported
// This ensures that the styles in marketplaceDefaults.css are included
// as first ones in the final build CSS build file.
import './styles/marketplaceDefaults.css';

// Configs and store setup
import appSettings from './config/settings';
import appCdnAssets from './config/appCdnAssets';
import { loadAppConfig } from './config/loadAppConfig';
import { LoggingAnalyticsHandler, GoogleAnalyticsHandler } from './analytics/handlers';
import configureStore from './store';

// Utils
// Mela: one shared browser SDK instance (see homepageSdk.js), not createInstance here.
// mergeConfig now comes from loadAppConfig() (template v12.8).
import { types as sdkTypes } from './util/sdkLoader';
import sdk from './util/homepageSdk';
import { matchPathname } from './util/routes';
import * as log from './util/log';
import { captureEntrySource } from './util/analytics/entrySource';

// Import relevant global duck files
import { authInfo } from './ducks/auth.duck';
import { fetchAppAssets } from './ducks/hostedAssets.duck';
import { getAllBrandSlugs } from './config/configBrands';
import { OCCASION_LABELS } from './util/occasionLabels';
import { getOccasionPageSlugs } from './containers/GiftingPage/giftingContent';

// Occasion page slugs for the server sitemap (search-console-indexing-fixes-prd.md R3-1)
const getOccasionSlugs = () => getOccasionPageSlugs(OCCASION_LABELS);
import { fetchCurrentUser } from './ducks/user.duck';
import { initAnonSaved } from './ducks/savedListings.duck';

// Route config
import routeConfiguration from './routing/routeConfiguration';
// App it self
import { ClientApp, renderApp } from './app';
import { setInitialInrToUsdRate } from './util/liveInrRate';

const render = (store, shouldHydrate) => {
  // If the server already loaded the auth information, render the app
  // immediately. Otherwise wait for the flag to be loaded and render
  // when auth information is present.
  const state = store.getState();
  const cdnAssetsVersion = state.hostedAssets.version;
  const authInfoLoaded = state.auth.authInfoLoaded;
  const info = authInfoLoaded ? Promise.resolve({}) : store.dispatch(authInfo());

  info
    .then(() => {
      // Load anon saved items from localStorage on boot (client-side only)
      store.dispatch(initAnonSaved());
      // Ensure that Loadable Components is ready and load hosted assets +
      // built-in defaults/mergeConfig in parallel before ClientApp.
      return Promise.all([
        loadableReady(),
        store.dispatch(fetchAppAssets(appCdnAssets, cdnAssetsVersion)),
        store.dispatch(fetchCurrentUser()),
        loadAppConfig(),
      ]);
    })
    .then(([_, fetchedAppAssets, cu, { defaultConfig, mergeConfig }]) => {
      const { translations: translationsRaw, ...rest } = fetchedAppAssets || {};
      // We'll handle translations as a separate data.
      // It's given to React Intl instead of pushing to config Context
      const translations = translationsRaw?.data || {};

      // Rest of the assets are considered as hosted configs
      const configEntries = Object.entries(rest);
      const hostedConfig = configEntries.reduce((collectedData, [name, content]) => {
        return { ...collectedData, [name]: content.data || {} };
      }, {});
      const appConfig = mergeConfig(hostedConfig, defaultConfig);

      if (shouldHydrate) {
        const container = document.getElementById('root');

        ReactDOMClient.hydrateRoot(
          container,
          <ClientApp store={store} hostedTranslations={translations} appConfig={appConfig} />,
          { onRecoverableError: log.onRecoverableError }
        );
      } else {
        const container = document.getElementById('root');
        const root = ReactDOMClient.createRoot(container);
        root.render(
          <ClientApp store={store} hostedTranslations={translations} appConfig={appConfig} />
        );
      }
    })
    .catch(e => {
      log.error(e, 'browser-side-render-failed');
    });
};

const setupAnalyticsHandlers = googleAnalyticsId => {
  let handlers = [];

  // Log analytics page views and events in dev mode
  if (appSettings.dev) {
    handlers.push(new LoggingAnalyticsHandler());
  }

  // Add Google Analytics 4 (GA4) handler if tracker ID is found
  if (googleAnalyticsId) {
    if (googleAnalyticsId.indexOf('G-') !== 0) {
      console.warn(
        'Google Analytics 4 (GA4) should have measurement id that starts with "G-" prefix'
      );
    } else {
      handlers.push(new GoogleAnalyticsHandler());
    }
  }

  return handlers;
};

// If we're in a browser already, render the client application.
if (typeof window !== 'undefined') {
  // set up logger with Sentry DSN client key and environment
  log.setup();

  // First-touch entry_source capture for cross-shop attribution (see
  // src/util/analytics/entrySource.js). This module only runs on a full page
  // load, so calling it here is naturally "once per session, first page only."
  captureEntrySource();
  // utm_* is deliberately left in the URL so GA4's native attribution sees it on the
  // first hit. Canonical/og:url drop tracking params in canonicalRoutePath instead.

  const preloadedState = window.__PRELOADED_STATE__ || '{}';
  const { inrToUsdRate, ...initialState } = JSON.parse(preloadedState, sdkTypes.reviver);
  // Before the first render, so hydration uses the same rate the server rendered with.
  setInitialInrToUsdRate(inrToUsdRate);
  // `sdk` (imported above) is the single shared browser SDK instance — do not create
  // a second `createInstance(...)` here. Two independent SDK clients built from
  // identical config default to the same cookie-backed token store (keyed only by
  // clientId), and concurrent anonymous-token refreshes from both instances raced on
  // that cookie, corrupting it and throwing "Unknown token type: undefined" from the
  // SDK's auth interceptor on nearly every public query. See homepageSdk.js.

  // Note: on localhost:3000, you need to use environment variable.
  const googleAnalyticsIdFromSSR = initialState?.hostedAssets?.googleAnalyticsId;
  const googleAnalyticsId = googleAnalyticsIdFromSSR || process.env.REACT_APP_GOOGLE_ANALYTICS_ID;
  const analyticsHandlers = setupAnalyticsHandlers(googleAnalyticsId);
  const store = configureStore({ initialState, sdk, analyticsHandlers });

  require('./util/polyfills');
  render(store, !!window.__PRELOADED_STATE__);

  if (appSettings.dev) {
    // Expose stuff for the browser REPL
    window.app = {
      appSettings,
      sdk,
      sdkTypes,
      store,
    };
  }
}

// Show warning if CSP is not enabled
const CSP = process.env.REACT_APP_CSP;
const cspEnabled = CSP === 'block' || CSP === 'report';

if (CSP === 'report' && process.env.REACT_APP_ENV === 'production') {
  console.warn(
    'Your production environment should use CSP with "block" mode. Read more from: https://www.sharetribe.com/docs/ftw-security/how-to-set-up-csp-for-ftw/'
  );
} else if (!cspEnabled) {
  console.warn(
    "CSP is currently not enabled! You should add an environment variable REACT_APP_CSP with the value 'report' or 'block'. Read more from: https://www.sharetribe.com/docs/ftw-security/how-to-set-up-csp-for-ftw/"
  );
}

// Export the function for server side rendering.
export default renderApp;

// exporting matchPathname and configureStore for server side rendering.
// matchPathname helps to figure out which route is called and if it has preloading needs
// configureStore is used for creating initial store state for Redux after preloading
// loadAppConfig loads defaultConfig + mergeConfig in a separate chunk (parallel with assets)
export {
  matchPathname,
  configureStore,
  routeConfiguration,
  appCdnAssets,
  loadAppConfig,
  fetchAppAssets,
  getAllBrandSlugs,
  getOccasionSlugs,
};
