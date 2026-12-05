const { redirectTrailingSlash } = require('./trailingSlash');

const run = (originalUrl, method = 'GET') => {
  const req = { method, originalUrl };
  const res = { redirect: jest.fn() };
  const next = jest.fn();
  redirectTrailingSlash(req, res, next);
  return { res, next };
};

describe('redirectTrailingSlash', () => {
  it('301s a trailing-slash path to the path without it', () => {
    const { res, next } = run('/categories/Fashion/');
    expect(res.redirect).toHaveBeenCalledWith(301, '/categories/Fashion');
    expect(next).not.toHaveBeenCalled();
  });

  it('keeps the query string', () => {
    const { res } = run('/brands/suta/?utm_source=x&page=2');
    expect(res.redirect).toHaveBeenCalledWith(301, '/brands/suta?utm_source=x&page=2');
  });

  it('removes several trailing slashes in one hop', () => {
    const { res } = run('/gifts///');
    expect(res.redirect).toHaveBeenCalledWith(301, '/gifts');
  });

  it('redirects HEAD requests too', () => {
    const { res } = run('/gifts/', 'HEAD');
    expect(res.redirect).toHaveBeenCalledWith(301, '/gifts');
  });

  it.each([
    ['root', '/'],
    ['root with query', '/?ref=1'],
    ['no trailing slash', '/categories/Fashion'],
    ['slash only inside the query', '/l/x/1?next=/b/'],
    ['api path', '/api/login/'],
    ['well-known path', '/.well-known/openid-configuration/'],
    ['static path', '/static/js/'],
  ])('passes through: %s', (_, url) => {
    const { res, next } = run(url);
    expect(res.redirect).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalled();
  });

  it('passes through POST requests', () => {
    const { res, next } = run('/categories/Fashion/', 'POST');
    expect(res.redirect).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalled();
  });

  it('never redirects to another site', () => {
    for (const url of ['//evil.com/', '///evil.com/', '//evil.com//?x=1']) {
      const { res, next } = run(url);
      expect(res.redirect).not.toHaveBeenCalled();
      expect(next).toHaveBeenCalled();
    }
  });
});
