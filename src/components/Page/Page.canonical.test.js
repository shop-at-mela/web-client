/**
 * @jest-environment node
 */
import React from 'react';
import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import { IntlProvider } from 'react-intl';

import routeConfiguration from '../../routing/routeConfiguration';
import { ConfigurationProvider } from '../../context/configurationContext';
import { RouteConfigurationProvider } from '../../context/routeConfigurationContext';

import Page, { stripTrailingSlash } from './Page';

const config = {
  marketplaceName: 'Mela',
  marketplaceRootURL: 'https://mela.test',
  branding: {},
  address: {},
};
const routes = routeConfiguration({
  searchPage: { variantType: 'map' },
  listingPage: { variantType: 'carousel' },
});

// Mirrors the server path (server/renderer.js -> app.js renderApp): StaticRouter given the
// raw req.url, query string included, and the head collected via HelmetProvider's context.
const renderHeadFor = (url, pageProps = {}) => {
  const helmetContext = {};
  renderToString(
    <HelmetProvider context={helmetContext}>
      <StaticRouter location={url} context={{}}>
        <IntlProvider locale="en" messages={{}} onError={() => {}}>
          <ConfigurationProvider value={config}>
            <RouteConfigurationProvider value={routes}>
              <Page title="t" description="d" scrollingDisabled={false} {...pageProps}>
                <div />
              </Page>
            </RouteConfigurationProvider>
          </ConfigurationProvider>
        </IntlProvider>
      </StaticRouter>
    </HelmetProvider>
  );
  const { link, meta } = helmetContext.helmet;
  return { link: link.toString(), meta: meta.toString() };
};

describe('Page canonical and og:url (server render)', () => {
  const id = '00000000-0000-0000-0000-000000000000';

  it('omits utm_* from canonical and og:url but keeps other params', () => {
    const { link, meta } = renderHeadFor(`/l/some-slug/${id}?utm_source=x&foo=1`);
    expect(link).toContain(`href="https://mela.test/l/${id}?foo=1"`);
    expect(meta).toContain(`content="https://mela.test/l/${id}?foo=1"`);
    expect(link).not.toContain('utm_');
    expect(meta).not.toContain('utm_');
  });

  it('has a bare canonical when the only params are tracking params', () => {
    const { link, meta } = renderHeadFor(
      `/l/some-slug/${id}?utm_source=pinterest&utm_campaign=a_w1&fbclid=z`
    );
    expect(link).toContain(`href="https://mela.test/l/${id}"`);
    expect(meta).toContain(`content="https://mela.test/l/${id}"`);
  });

  it('drops a trailing slash from the canonical and og:url, but keeps the root slash', () => {
    const { link, meta } = renderHeadFor('/categories/Fashion/');
    expect(link).toContain('href="https://mela.test/categories/Fashion"');
    expect(meta).toContain('content="https://mela.test/categories/Fashion"');

    expect(renderHeadFor('/brands/?x=1').link).toContain('href="https://mela.test/brands?x=1"');
    expect(renderHeadFor('/').link).toContain('href="https://mela.test/"');
  });

  it('drops a trailing slash from a caller-supplied canonicalURL', () => {
    const { link } = renderHeadFor('/brands/suta/', {
      canonicalURL: 'https://mela.test/brands/suta/',
    });
    expect(link).toContain('href="https://mela.test/brands/suta"');
  });

  it('renders index, follow by default and a single noindex, follow robots tag with noIndex', () => {
    expect(renderHeadFor('/brands').meta).toContain('name="robots" content="index, follow"');

    const { meta } = renderHeadFor('/s?keywords=x', { noIndex: true });
    expect(meta).toContain('name="robots" content="noindex, follow"');
    expect(meta.match(/name="robots"/g)).toHaveLength(1);
  });

  it('lists only the configured profile URLs in Organization sameAs', () => {
    const sameAsConfig = {
      ...config,
      siteInstagramPage: 'https://www.instagram.com/shopatmela/',
      sitePinterestPage: 'https://www.pinterest.com/shopatmela/',
      siteLinkedInPage: 'https://www.linkedin.com/company/shopatmela',
    };
    const helmetContext = {};
    renderToString(
      <HelmetProvider context={helmetContext}>
        <StaticRouter location="/" context={{}}>
          <IntlProvider locale="en" messages={{}} onError={() => {}}>
            <ConfigurationProvider value={sameAsConfig}>
              <RouteConfigurationProvider value={routes}>
                <Page title="t" description="d" scrollingDisabled={false}>
                  <div />
                </Page>
              </RouteConfigurationProvider>
            </ConfigurationProvider>
          </IntlProvider>
        </StaticRouter>
      </HelmetProvider>
    );
    const script = helmetContext.helmet.script.toString();
    const json = JSON.parse(script.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, ''));
    const org = json['@graph'].find(n => n['@type'] === 'Organization');
    expect(org.sameAs).toEqual([
      'https://www.instagram.com/shopatmela/',
      'https://www.pinterest.com/shopatmela/',
      'https://www.linkedin.com/company/shopatmela',
    ]);
  });
});

describe('stripTrailingSlash', () => {
  it.each([
    ['https://mela.test/categories/Fashion/', 'https://mela.test/categories/Fashion'],
    ['https://mela.test/categories/Fashion//', 'https://mela.test/categories/Fashion'],
    ['https://mela.test/a/?q=1#h', 'https://mela.test/a?q=1#h'],
    ['https://mela.test/', 'https://mela.test/'],
    ['https://mela.test//', 'https://mela.test/'],
    ['https://mela.test', 'https://mela.test'],
    ['https://mela.test/?ref=1', 'https://mela.test/?ref=1'],
    ['/s/', '/s'],
    ['/', '/'],
    ['https://mela.test/a?next=/b/', 'https://mela.test/a?next=/b/'],
  ])('%s -> %s', (input, expected) => {
    expect(stripTrailingSlash(input)).toBe(expected);
  });
});
