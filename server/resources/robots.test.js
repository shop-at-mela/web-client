const fs = require('fs');
const path = require('path');

const robotsTxt = fs.readFileSync(path.join(__dirname, 'robots.txt'), 'utf8');

// Groups of { agents, rules } as crawlers read them: consecutive User-agent lines share the rules
// that follow them.
const parseGroups = text => {
  const groups = [];
  let current = null;
  text.split('\n').forEach(raw => {
    const line = raw.replace(/#.*/, '').trim();
    if (!line) return;
    const [field, ...rest] = line.split(':');
    const value = rest.join(':').trim();
    if (field.toLowerCase() === 'user-agent') {
      if (!current || current.rules.length > 0) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
    } else if (current && field.toLowerCase() !== 'sitemap') {
      current.rules.push(`${field.toLowerCase()}: ${value}`);
    }
  });
  return groups;
};

const groupFor = agent =>
  parseGroups(robotsTxt).find(g => g.agents.includes(agent.toLowerCase())) ||
  parseGroups(robotsTxt).find(g => g.agents.includes('*'));

describe('robots.txt', () => {
  const storefrontAgents = [
    'Googlebot',
    'Google-Extended',
    'OAI-SearchBot',
    'ChatGPT-User',
    'Claude-SearchBot',
    'PerplexityBot',
    'Bingbot',
  ];

  it.each(storefrontAgents)('lets %s crawl the storefront but not private routes', agent => {
    const { rules } = groupFor(agent);
    expect(rules).toContain('allow: /');
    expect(rules).not.toContain('disallow: /');
    expect(rules).toContain('disallow: /profile-settings');
    expect(rules).toContain('disallow: /l/*/checkout');
  });

  it('never blocks the JS and CSS bundles or the API calls pages make', () => {
    const { rules } = groupFor('Googlebot');
    ['/static', '/api/transaction-line-items', '/api/'].forEach(p =>
      expect(rules).not.toContain(`disallow: ${p}`)
    );
  });

  it.each(['GPTBot', 'ClaudeBot', 'CCBot'])('keeps the %s training crawler out', agent => {
    expect(groupFor(agent).rules).toEqual(['disallow: /']);
  });

  it('points to the sitemap index the server rewrites to the real root URL', () => {
    expect(robotsTxt).toMatch(/^Sitemap: https:\/\/my\.marketplace\.com\/sitemap-index\.xml$/m);
  });
});
