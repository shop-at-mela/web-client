import React from 'react';
import '@testing-library/jest-dom';
import { render, screen, fireEvent } from '@testing-library/react';
import { IntlProvider } from 'react-intl';
import { MemoryRouter } from 'react-router-dom';
import { ConfigurationProvider } from '../../context/configurationContext';
import { RouteConfigurationProvider } from '../../context/routeConfigurationContext';

// Break the import chain: components/index.js → UserNav → routeConfiguration → pageDataLoadingAPI → ducks
jest.mock('../../routing/routeConfiguration', () => []);

// BrandStorefront pulls in BrandOccasionModule → CategoryShowcase → homepageSdk.js,
// which calls createInstance() at module load time. That crashes with "clientId
// must be provided" in the test env (no REACT_APP_SHARETRIBE_SDK_CLIENT_ID). Stub
// only createInstance; keep the rest of sdkLoader real since other modules in this
// import tree (e.g. BrandHeroCard) rely on real `types`/`createImageVariantConfig`.
jest.mock('../../util/sdkLoader', () => {
  const actual = jest.requireActual('../../util/sdkLoader');
  return {
    ...actual,
    createInstance: jest.fn(() => ({
      listings: { query: jest.fn() },
    })),
  };
});

import enMessages from '../../translations/en.json';
import BrandStorefront from './BrandStorefront';

// Mock specific components to avoid complex configuration dependencies
jest.mock('../../components/ListingCard/ListingCard', () => {
  return function MockListingCard({ listing }) {
    return <div data-testid="listing-card">{listing.attributes.title}</div>;
  };
});

const mockBrand = {
  id: { uuid: '68ebd6d5-ffce-4cb9-9605-3b69f2b67152' },
  type: 'user',
  attributes: {
    profile: {
      displayName: 'Masilo',
      bio: 'Premium organic baby clothing from India. Safe, sustainable, certified. We work with artisan families in Maharashtra to bring you the finest handcrafted baby products.',
      publicData: {
        certifications: ['gots_certified', 'non_toxic_dyes'],
        brandLogoUrl: 'https://example.com/masilo-logo.jpg',
        brandOrigin: 'Bangalore, India',
        establishedYear: 2018,
        brandMission: 'To provide safe, sustainable, and beautiful baby products while supporting artisan communities.',
      },
    },
  },
  profileImage: null,
};

const mockListings = [
  {
    id: { uuid: 'product-1' },
    type: 'listing',
    attributes: {
      title: 'Organic Cotton Onesie',
      price: { amount: 1200, currency: 'INR' },
    },
    images: [
      {
        id: { uuid: 'img-1' },
        attributes: {
          variants: {
            'square-small': { url: 'https://example.com/p1.jpg', width: 240, height: 240 },
          },
        },
      },
    ],
  },
  {
    id: { uuid: 'product-2' },
    type: 'listing',
    attributes: {
      title: 'Bamboo Baby Blanket',
      price: { amount: 1500, currency: 'INR' },
    },
    images: [],
  },
];

const mockConfig = {
  marketplaceName: 'Mela',
  marketplaceRootURL: 'https://mela.com',
  currency: 'INR',
  locale: 'en',
  listing: {
    listingTypes: [
      {
        id: 'product-selling',
        transactionType: {
          process: 'default-purchase',
          alias: 'default-purchase/release-1',
          unitType: 'item',
        },
        listingFields: [],
      },
    ],
  },
};

const mockRoutes = [
  { path: '/u/:id', name: 'ProfilePage' },
  { path: '/u/:id/:variant', name: 'ProfilePageVariant' },
  { path: '/l/:slug/:id', name: 'ListingPage' },
  { path: '/account/profile', name: 'ProfileSettingsPage' },
];

const mockMessages = {
  'BrandStorefront.productsTab': 'Products ({count})',
  'BrandStorefront.aboutTab': 'About & Story',
  'BrandStorefront.allProducts': 'All Products',
  'BrandStorefront.featuredProducts': 'Featured Products',
  'BrandStorefront.curatedOrderNote': 'Curated order — hero products first, basics follow',
  'BrandStorefront.vettedBadge': 'Vetted by Mela',
  'BrandStorefront.madeInIndia': 'Made in India',
  'BrandStorefront.productsCount': '{count} products',
  'BrandStorefront.metaShipping': 'Ships to the US',
  'BrandStorefront.metaShippingNone': "Doesn't ship to the US yet",
  'BrandStorefront.readFullStory': 'Read the full story →',
  'BrandStorefront.craftLabel': 'The craft:',
  'BrandStorefront.browseProducts': 'Browse {count} Products ↓',
  'BrandStorefront.elsewhereTitle': 'Elsewhere',
  'BrandStorefront.productsTitle': 'Products ({count})',
  'BrandStorefront.aboutTitle': 'About {name}',
  'BrandStorefront.ourStory': 'Our Story',
  'BrandStorefront.ourMission': 'Our Mission',
  'BrandStorefront.certifications': 'Certifications & Standards',
  'BrandStorefront.established': 'Est. {year}',
  'BrandStorefront.noProducts': 'No products available yet. Check back soon!',
  'BrandStorefront.readMore': 'Read More',
  'BrandStorefront.readLess': 'Read Less',
  'BrandStorefront.storyTip': 'Tip: Add {recommendedLength} characters for an engaging brand story. You have {currentLength} so far.',
  'ProfilePage.editProfileLinkDesktop': 'Edit Profile',
  'BrandStorefront.placeholder.logo.title': 'Add Your Brand Logo',
  'BrandStorefront.placeholder.logo.description': 'Upload a professional brand logo to build trust with customers.',
  'BrandStorefront.placeholder.tagline.title': 'Add a Brand Tagline',
  'BrandStorefront.placeholder.tagline.description': 'Write a compelling one-sentence description of what makes your brand unique.',
  'BrandStorefront.placeholder.origin.title': 'Add Brand Origin & Year',
  'BrandStorefront.placeholder.origin.description': 'Share where your brand is based and when you were established.',
  'BrandStorefront.placeholder.certifications.title': 'Add Certifications',
  'BrandStorefront.placeholder.certifications.description': 'Showcase your safety certifications (GOTS, BIS, etc.).',
  'BrandStorefront.placeholder.mission.title': 'Share Your Mission',
  'BrandStorefront.placeholder.mission.description': 'Tell customers about your brand purpose and values.',
  'BrandStorefront.placeholder.products.title': 'Add Your First Product',
  'BrandStorefront.placeholder.products.description': 'Create product listings to start selling on Mela.',
  'BrandStorefront.placeholder.cta': 'Complete Your Profile',
  // Real shipping copy, so these tests assert the exact strings shoppers see.
  ...Object.fromEntries(
    Object.entries(enMessages).filter(
      ([key]) => key.startsWith('BrandShipping.') || key.startsWith('BrandPassage.')
    )
  ),
};

const TestWrapper = ({ children }) => (
  <MemoryRouter>
    <IntlProvider locale="en" messages={mockMessages}>
      <ConfigurationProvider value={mockConfig}>
        <RouteConfigurationProvider value={mockRoutes}>{children}</RouteConfigurationProvider>
      </ConfigurationProvider>
    </IntlProvider>
  </MemoryRouter>
);

describe('BrandStorefront', () => {
  it('renders brand header with logo, name, and tagline', () => {
    render(
      <TestWrapper>
        <BrandStorefront
          user={mockBrand}
          listings={mockListings}
          userTypeRoles={{ provider: true, customer: false }}
        />
      </TestWrapper>
    );

    expect(screen.getByText('Masilo')).toBeInTheDocument();
    expect(screen.getByText(/Premium organic baby clothing from India/)).toBeInTheDocument();
    expect(screen.getByAltText('Masilo')).toBeInTheDocument();
  });

  it('displays brand origin and established year', () => {
    render(
      <TestWrapper>
        <BrandStorefront
          user={mockBrand}
          listings={mockListings}
          userTypeRoles={{ provider: true, customer: false }}
        />
      </TestWrapper>
    );

    expect(screen.getByText('Bangalore, India')).toBeInTheDocument();
    expect(screen.getByText('Est. 2018')).toBeInTheDocument();
  });

  it('renders certification badges in header', () => {
    const { container } = render(
      <TestWrapper>
        <BrandStorefront
          user={mockBrand}
          listings={mockListings}
          userTypeRoles={{ provider: true, customer: false }}
        />
      </TestWrapper>
    );

    const badges = container.querySelectorAll('[data-certification]');
    expect(badges.length).toBeGreaterThanOrEqual(2);
  });

  it('renders logo placeholder when no logo URL provided', () => {
    const brandNoLogo = {
      ...mockBrand,
      attributes: {
        profile: {
          displayName: 'TestBrand',
          publicData: {},
        },
      },
    };

    const { container } = render(
      <TestWrapper>
        <BrandStorefront
          user={brandNoLogo}
          listings={[]}
          userTypeRoles={{ provider: true, customer: false }}
        />
      </TestWrapper>
    );

    const placeholder = container.querySelector('.logoPlaceholder');
    expect(placeholder).toBeInTheDocument();
    expect(placeholder).toHaveTextContent('T');
  });

  describe('Tab navigation', () => {
    it('shows only Products and About tabs (no Reviews tab)', () => {
      render(
        <TestWrapper>
          <BrandStorefront
            user={mockBrand}
            listings={mockListings}
            userTypeRoles={{ provider: true, customer: false }}
          />
        </TestWrapper>
      );

      expect(screen.getAllByText(/Products/).length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('About & Story')).toBeInTheDocument();
      expect(screen.queryByText(/Reviews/)).not.toBeInTheDocument();
    });
  });

  it('renders products section with all listings', () => {
    render(
      <TestWrapper>
        <BrandStorefront
          user={mockBrand}
          listings={mockListings}
          userTypeRoles={{ provider: true, customer: false }}
        />
      </TestWrapper>
    );

    expect(screen.getByText('Organic Cotton Onesie')).toBeInTheDocument();
    expect(screen.getByText('Bamboo Baby Blanket')).toBeInTheDocument();
  });

  it('shows empty state when no products available', () => {
    render(
      <TestWrapper>
        <BrandStorefront
          user={mockBrand}
          listings={[]}
          userTypeRoles={{ provider: true, customer: false }}
        />
      </TestWrapper>
    );

    expect(screen.getByText('No products available yet. Check back soon!')).toBeInTheDocument();
  });

  it('renders About section with brand story', () => {
    render(
      <TestWrapper>
        <BrandStorefront
          user={mockBrand}
          listings={mockListings}
          variant="about"
          userTypeRoles={{ provider: true, customer: false }}
        />
      </TestWrapper>
    );

    expect(screen.getByText('Our Story')).toBeInTheDocument();
    expect(screen.getAllByText(/Premium organic baby clothing from India/).length).toBeGreaterThanOrEqual(1);
  });

  // Skipped: the brandMission section was intentionally removed in commit
  // 51fd826fd ("brand story in the About tab now covers both story and
  // ethos in a single field") - not a regression.
  it.skip('renders brand mission when provided', () => {
    render(
      <TestWrapper>
        <BrandStorefront
          user={mockBrand}
          listings={mockListings}
          variant="about"
          userTypeRoles={{ provider: true, customer: false }}
        />
      </TestWrapper>
    );

    expect(screen.getByText('Our Mission')).toBeInTheDocument();
    expect(
      screen.getByText(/To provide safe, sustainable, and beautiful baby products/)
    ).toBeInTheDocument();
  });

  it('renders certifications detail section', () => {
    render(
      <TestWrapper>
        <BrandStorefront
          user={mockBrand}
          listings={mockListings}
          variant="about"
          userTypeRoles={{ provider: true, customer: false }}
        />
      </TestWrapper>
    );

    expect(screen.getByText('Certifications & Standards')).toBeInTheDocument();
  });

  it('handles brand with foundedYear instead of establishedYear', () => {
    const brandWithFoundedYear = {
      ...mockBrand,
      attributes: {
        ...mockBrand.attributes,
        profile: {
          ...mockBrand.attributes.profile,
          publicData: {
            ...mockBrand.attributes.profile.publicData,
            foundedYear: 2019,
            establishedYear: undefined,
          },
        },
      },
    };

    render(
      <TestWrapper>
        <BrandStorefront
          user={brandWithFoundedYear}
          listings={mockListings}
          userTypeRoles={{ provider: true, customer: false }}
        />
      </TestWrapper>
    );

    expect(screen.getByText('Est. 2019')).toBeInTheDocument();
  });

  it('handles brand with separate brandCity and brandCountry', () => {
    const brandSeparateLocation = {
      ...mockBrand,
      attributes: {
        ...mockBrand.attributes,
        profile: {
          ...mockBrand.attributes.profile,
          publicData: {
            ...mockBrand.attributes.profile.publicData,
            brandOrigin: undefined,
            brandCity: 'Mumbai',
            brandCountry: 'India',
          },
        },
      },
    };

    render(
      <TestWrapper>
        <BrandStorefront
          user={brandSeparateLocation}
          listings={mockListings}
          userTypeRoles={{ provider: true, customer: false }}
        />
      </TestWrapper>
    );

    expect(screen.getByText('Mumbai, India')).toBeInTheDocument();
  });

  it('truncates long tagline to 120 characters', () => {
    const brandLongBio = {
      ...mockBrand,
      attributes: {
        ...mockBrand.attributes,
        profile: {
          ...mockBrand.attributes.profile,
          bio: 'This is a very long bio that exceeds one hundred and twenty characters and should be truncated with an ellipsis at the end to keep the header concise and readable for users viewing the brand storefront page.',
        },
      },
    };

    render(
      <TestWrapper>
        <BrandStorefront
          user={brandLongBio}
          listings={mockListings}
          userTypeRoles={{ provider: true, customer: false }}
        />
      </TestWrapper>
    );

    const tagline = screen.getByText(/This is a very long bio/);
    expect(tagline.textContent.length).toBeLessThanOrEqual(120);
  });

  describe('Placeholder components for brand owner', () => {
    const mockCurrentUser = {
      id: { uuid: '68ebd6d5-ffce-4cb9-9605-3b69f2b67152' },
      type: 'user',
    };

    const incompleteBrand = {
      id: { uuid: '68ebd6d5-ffce-4cb9-9605-3b69f2b67152' },
      type: 'user',
      attributes: {
        profile: {
          displayName: 'Incomplete Brand',
          bio: null,
          publicData: {},
        },
      },
      profileImage: null,
    };

    it('shows logo placeholder when owner views profile without logo', () => {
      render(
        <TestWrapper>
          <BrandStorefront
            user={incompleteBrand}
            listings={[]}
            currentUser={mockCurrentUser}
            userTypeRoles={{ provider: true, customer: false }}
          />
        </TestWrapper>
      );

      expect(screen.getByText('Add Your Brand Logo')).toBeInTheDocument();
      expect(screen.getByText(/Upload a professional brand logo/)).toBeInTheDocument();
    });

    it('shows tagline placeholder when owner views profile without bio', () => {
      render(
        <TestWrapper>
          <BrandStorefront
            user={incompleteBrand}
            listings={[]}
            currentUser={mockCurrentUser}
            userTypeRoles={{ provider: true, customer: false }}
          />
        </TestWrapper>
      );

      expect(screen.getByText('Add a Brand Tagline')).toBeInTheDocument();
    });

    it('shows origin placeholder when owner views profile without location/year', () => {
      render(
        <TestWrapper>
          <BrandStorefront
            user={incompleteBrand}
            listings={[]}
            currentUser={mockCurrentUser}
            userTypeRoles={{ provider: true, customer: false }}
          />
        </TestWrapper>
      );

      expect(screen.getByText('Add Brand Origin & Year')).toBeInTheDocument();
    });

    it('shows certifications placeholder when owner views profile without certifications', () => {
      render(
        <TestWrapper>
          <BrandStorefront
            user={incompleteBrand}
            listings={[]}
            currentUser={mockCurrentUser}
            userTypeRoles={{ provider: true, customer: false }}
          />
        </TestWrapper>
      );

      const certPlaceholders = screen.getAllByText('Add Certifications');
      expect(certPlaceholders.length).toBeGreaterThanOrEqual(1);
    });

    it('shows products placeholder when owner views profile without products', () => {
      render(
        <TestWrapper>
          <BrandStorefront
            user={incompleteBrand}
            listings={[]}
            currentUser={mockCurrentUser}
            userTypeRoles={{ provider: true, customer: false }}
          />
        </TestWrapper>
      );

      expect(screen.getByText('Add Your First Product')).toBeInTheDocument();
      expect(screen.getByText(/Create product listings to start selling/)).toBeInTheDocument();
    });

    // Skipped: the mission placeholder was removed along with the
    // brandMission section in commit 51fd826fd - not a regression.
    it.skip('shows mission placeholder when owner views profile without mission', () => {
      render(
        <TestWrapper>
          <BrandStorefront
            user={incompleteBrand}
            listings={[]}
            currentUser={mockCurrentUser}
            variant="about"
            userTypeRoles={{ provider: true, customer: false }}
          />
        </TestWrapper>
      );

      expect(screen.getByText('Share Your Mission')).toBeInTheDocument();
    });

    it('shows "Complete Your Profile" CTA in placeholders', () => {
      render(
        <TestWrapper>
          <BrandStorefront
            user={incompleteBrand}
            listings={[]}
            currentUser={mockCurrentUser}
            userTypeRoles={{ provider: true, customer: false }}
          />
        </TestWrapper>
      );

      const ctaButtons = screen.getAllByText('Complete Your Profile');
      expect(ctaButtons.length).toBeGreaterThan(0);
    });

    it('does NOT show placeholders when non-owner views incomplete profile', () => {
      const differentUser = {
        id: { uuid: 'different-user-id' },
        type: 'user',
      };

      render(
        <TestWrapper>
          <BrandStorefront
            user={incompleteBrand}
            listings={[]}
            currentUser={differentUser}
            userTypeRoles={{ provider: true, customer: false }}
          />
        </TestWrapper>
      );

      expect(screen.queryByText('Add Your Brand Logo')).not.toBeInTheDocument();
      expect(screen.queryByText('Add a Brand Tagline')).not.toBeInTheDocument();
      expect(screen.queryByText('Complete Your Profile')).not.toBeInTheDocument();
    });

    it('shows generic empty state (not placeholder) for products when non-owner views', () => {
      const differentUser = {
        id: { uuid: 'different-user-id' },
        type: 'user',
      };

      render(
        <TestWrapper>
          <BrandStorefront
            user={incompleteBrand}
            listings={[]}
            currentUser={differentUser}
            userTypeRoles={{ provider: true, customer: false }}
          />
        </TestWrapper>
      );

      expect(screen.getByText('No products available yet. Check back soon!')).toBeInTheDocument();
      expect(screen.queryByText('Add Your First Product')).not.toBeInTheDocument();
    });
  });

  describe('Hero band (P1.1)', () => {
    afterEach(() => {
      jest.clearAllMocks();
    });

    const flagshipBrand = {
      id: { uuid: '6a170717-31bf-4e1e-998f-f613e05fd9c1' },
      type: 'user',
      attributes: {
        profile: {
          displayName: 'Fizzy Goblet',
          bio: 'Handcrafted juttis, kolhapuris, and mules for the modern wardrobe.',
          publicData: {
            certifications: ['gots_certified'],
            brandLogoUrl: 'https://example.com/fizzy-goblet-logo.jpg',
            brandCity: 'Mumbai',
            brandCountry: 'India',
            brandStoreUrl: 'https://global.fizzygoblet.com',
            brandHeroImages: ['https://example.com/fizzy-goblet-hero.jpg'],
            brandStory:
              'Fizzy Goblet brings handcrafted footwear to the modern wardrobe.\n\nEvery pair is stitched by hand.',
            brandCraft: 'juttis and kolhapuris stitched by hand in Mumbai',
            melaVetted: true,
          },
        },
      },
      profileImage: null,
    };

    // 14 of 19 brands have only a logo + one-liner today — the hero band must
    // still render without any broken/empty modules for them.
    const sparseBrand = {
      id: { uuid: 'sparse-brand-id' },
      type: 'user',
      attributes: {
        profile: {
          displayName: 'Sparse Brand',
          bio: 'A brand with only the basics filled in.',
          publicData: {},
        },
      },
      profileImage: null,
    };

    it('renders full hero band for a flagship brand with complete data', () => {
      render(
        <TestWrapper>
          <BrandStorefront user={flagshipBrand} listings={mockListings} />
        </TestWrapper>
      );

      expect(screen.getByText('Vetted by Mela')).toBeInTheDocument();
      expect(screen.getByText(/The craft:/)).toBeInTheDocument();
      expect(screen.getByText(/juttis and kolhapuris/)).toBeInTheDocument();
      expect(screen.getByText(/Read the full story/)).toBeInTheDocument();
      // No outbound store link above the grid (decision 2026-07-26) — only an
      // on-Mela "Browse Products" CTA lives in the hero band.
      expect(screen.queryByText(/Visit .*'s Store/)).not.toBeInTheDocument();
      expect(screen.getByText(/Browse \d+ Products/)).toBeInTheDocument();
      // Both the banner and the logo chip use the brand name as alt text.
      const brandImages = screen.getAllByAltText('Fizzy Goblet');
      const heroImage = brandImages.find(img =>
        img.getAttribute('src').startsWith('https://example.com/fizzy-goblet-hero.jpg')
      );
      expect(heroImage).toHaveAttribute('fetchpriority', 'high');
      // Never the raw upload: every source asks the CDN for a limited width.
      expect(heroImage.getAttribute('src')).toContain('width=1200');
      expect(heroImage.getAttribute('srcset')).toContain('width=600 600w');
    });

    it('shows the full product count when the server sent only the first products', () => {
      render(
        <TestWrapper>
          <BrandStorefront user={flagshipBrand} listings={mockListings} sellableListingCount={1254} />
        </TestWrapper>
      );
      expect(screen.getByText(/Browse 1,?254 Products/)).toBeInTheDocument();
    });

    it('degrades gracefully for a sparse brand (logo + one-liner only)', () => {
      const { container } = render(
        <TestWrapper>
          <BrandStorefront user={sparseBrand} listings={[]} />
        </TestWrapper>
      );

      // No broken <img> for the missing hero image — falls back to a gradient div.
      expect(container.querySelector('.heroImg')).not.toBeInTheDocument();
      expect(screen.queryByText('Vetted by Mela')).not.toBeInTheDocument();
      expect(screen.queryByText(/The craft:/)).not.toBeInTheDocument();
      // No listings and no store URL — no dead/disabled outbound link anywhere.
      expect(screen.queryByText(/Visit .*'s Store/)).not.toBeInTheDocument();
      expect(screen.queryByText(/Brand website/)).not.toBeInTheDocument();
    });

    it('does not show the vetted pill when melaVetted is not explicitly true', () => {
      const unvettedBrand = {
        ...flagshipBrand,
        attributes: {
          ...flagshipBrand.attributes,
          profile: {
            ...flagshipBrand.attributes.profile,
            publicData: { ...flagshipBrand.attributes.profile.publicData, melaVetted: false },
          },
        },
      };

      render(
        <TestWrapper>
          <BrandStorefront user={unvettedBrand} listings={mockListings} />
        </TestWrapper>
      );

      expect(screen.queryByText('Vetted by Mela')).not.toBeInTheDocument();
    });

    // No Shopify storefront link anywhere on the page (decision 2026-07-26): a
    // prior pass put it above the grid, a follow-up moved it to a plain
    // About-tab link, and it has since been removed entirely — with no
    // affiliate tracking, an outbound exit door is a pure loss.
    it('never renders a Shopify storefront/brand-website link, in the hero band or the About tab, even when brandStoreUrl is present', () => {
      render(
        <TestWrapper>
          <BrandStorefront user={flagshipBrand} listings={mockListings} />
        </TestWrapper>
      );
      expect(screen.queryByText(/Visit .*'s Store/)).not.toBeInTheDocument();
      expect(screen.queryByText(/Brand website/)).not.toBeInTheDocument();

      render(
        <TestWrapper>
          <BrandStorefront user={flagshipBrand} listings={mockListings} variant="about" />
        </TestWrapper>
      );
      expect(screen.queryByText(/Brand website/)).not.toBeInTheDocument();
    });

    it('still shows social links in the About tab "Elsewhere" section when present', () => {
      const brandWithSocial = {
        ...flagshipBrand,
        attributes: {
          ...flagshipBrand.attributes,
          profile: {
            ...flagshipBrand.attributes.profile,
            publicData: {
              ...flagshipBrand.attributes.profile.publicData,
              brandSocial: { instagram: 'https://instagram.com/fizzygoblet' },
            },
          },
        },
      };

      render(
        <TestWrapper>
          <BrandStorefront user={brandWithSocial} listings={mockListings} variant="about" />
        </TestWrapper>
      );

      expect(screen.getByText('Instagram')).toHaveAttribute(
        'href',
        'https://instagram.com/fizzygoblet'
      );
    });

    it('does not render a primary CTA in the hero band even when brandStoreUrl is present', () => {
      render(
        <TestWrapper>
          <BrandStorefront user={flagshipBrand} listings={mockListings} />
        </TestWrapper>
      );

      // hasListings is true here, so Browse Products renders — but as the sole
      // hero CTA, never alongside an outbound button.
      expect(screen.getByText(/Browse \d+ Products/)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Visit/ })).not.toBeInTheDocument();
    });

    it('excludes $0 promo SKUs from the grid and product counts', () => {
      const listingsWithFreeSku = [
        ...mockListings,
        {
          id: { uuid: 'free-promo-sku' },
          type: 'listing',
          attributes: {
            title: 'Limited Edition FREE Bag',
            price: { amount: 0, currency: 'INR' },
          },
          images: [],
        },
      ];

      render(
        <TestWrapper>
          <BrandStorefront user={mockBrand} listings={listingsWithFreeSku} />
        </TestWrapper>
      );

      expect(screen.queryByText('Limited Edition FREE Bag')).not.toBeInTheDocument();
      expect(screen.getByText('Products (2)')).toBeInTheDocument();
    });
  });

  describe('Hero shipping line (per brand, from brandUsShipping)', () => {
    // Fresh facts: the brand page fails closed on missing or stale checkedAt.
    const FRESH = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const withUsShipping = brandUsShipping => ({
      ...mockBrand,
      attributes: {
        ...mockBrand.attributes,
        profile: {
          ...mockBrand.attributes.profile,
          publicData: { ...mockBrand.attributes.profile.publicData, brandUsShipping },
        },
      },
    });
    const renderBrand = (user, props = {}) =>
      render(
        <TestWrapper>
          <BrandStorefront user={user} listings={mockListings} {...props} />
        </TestWrapper>
      );
    const getHero = () => screen.getByText(/products$/).parentElement;

    it.each([
      ['free'],
      ['flat_rate'],
      ['flat_rate_free_over_threshold'],
      ['calculated_at_checkout'],
      ['calculated_free_over_threshold'],
    ])('shows "Ships to the US" when method is %s', method => {
      renderBrand(withUsShipping({ method, checkedAt: FRESH }));
      expect(screen.getByText('Ships to the US')).toBeInTheDocument();
    });

    it('shows no shipping fact for a brand with no data (never the old blanket claim)', () => {
      renderBrand(withUsShipping(undefined));
      expect(getHero().textContent).not.toMatch(/ships to/i);
      expect(getHero().textContent).not.toMatch(/50/);
    });

    it('shows no shipping fact when the method is missing', () => {
      renderBrand(withUsShipping({ duties: 'ddp', checkedAt: FRESH }));
      expect(screen.queryByText('Ships to the US')).not.toBeInTheDocument();
      expect(screen.queryByText('Duties included')).not.toBeInTheDocument();
    });

    it('shows no shipping fact when the data is stale or has no checkedAt', () => {
      renderBrand(withUsShipping({ method: 'flat_rate', duties: 'ddp', checkedAt: '2025-01-01' }));
      expect(screen.queryByText('Ships to the US')).not.toBeInTheDocument();
      expect(screen.queryByText('Duties included')).not.toBeInTheDocument();
    });

    it('says the brand does not ship yet when method is none', () => {
      renderBrand(withUsShipping({ method: 'none', checkedAt: FRESH }));
      expect(screen.getByText("Doesn't ship to the US yet")).toBeInTheDocument();
      expect(screen.queryByText('Ships to the US')).not.toBeInTheDocument();
    });

    it('adds "Duties included" for DDP brands, in the price or at checkout', () => {
      renderBrand(withUsShipping({ method: 'flat_rate', duties: 'ddp', checkedAt: FRESH }));
      expect(screen.getByText('Duties included')).toBeInTheDocument();
    });

    it('adds "Duties included" for DDP brands that add duties at checkout', () => {
      renderBrand(
        withUsShipping({
          method: 'flat_rate',
          duties: 'ddp',
          dutiesCollected: 'at_checkout',
          checkedAt: FRESH,
        })
      );
      expect(screen.getByText('Duties included')).toBeInTheDocument();
    });

    it('has no duty item for DDU or unknown brands', () => {
      renderBrand(withUsShipping({ method: 'flat_rate', duties: 'ddu', checkedAt: FRESH }));
      expect(screen.queryByText('Duties included')).not.toBeInTheDocument();
    });

    it('no longer claims "US cards accepted" for any brand', () => {
      renderBrand(withUsShipping({ method: 'flat_rate', duties: 'ddp', checkedAt: FRESH }));
      expect(screen.queryByText(/US cards/i)).not.toBeInTheDocument();
    });

    it('links to the shipping section from the products tab only', () => {
      const { unmount } = renderBrand(withUsShipping({ method: 'free', checkedAt: FRESH }));
      const link = screen.getByRole('link', { name: 'Shipping details ↓' });
      expect(link).toHaveAttribute('href', '#shipping-to-the-us');
      expect(document.getElementById('shipping-to-the-us')).not.toBeNull();
      unmount();
      renderBrand(withUsShipping({ method: 'free', checkedAt: FRESH }), { variant: 'about' });
      expect(screen.queryByRole('link', { name: 'Shipping details ↓' })).not.toBeInTheDocument();
      expect(document.getElementById('shipping-to-the-us')).toBeNull();
    });
  });

  describe('Shipping to the US section', () => {
    const FRESH = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const renderWith = brandUsShipping =>
      render(
        <TestWrapper>
          <BrandStorefront
            user={{
              ...mockBrand,
              attributes: {
                ...mockBrand.attributes,
                profile: {
                  ...mockBrand.attributes.profile,
                  publicData: { ...mockBrand.attributes.profile.publicData, brandUsShipping },
                },
              },
            }}
            listings={mockListings}
          />
        </TestWrapper>
      );

    it('renders after the Featured row and before All Products', () => {
      const manyListings = Array.from({ length: 8 }, (_, i) => ({
        ...mockListings[0],
        id: { uuid: `product-many-${i}` },
      }));
      render(
        <TestWrapper>
          <BrandStorefront
            user={{
              ...mockBrand,
              attributes: {
                ...mockBrand.attributes,
                profile: {
                  ...mockBrand.attributes.profile,
                  publicData: {
                    ...mockBrand.attributes.profile.publicData,
                    brandUsShipping: { method: 'free', duties: 'ddu', checkedAt: FRESH },
                  },
                },
              },
            }}
            listings={manyListings}
          />
        </TestWrapper>
      );
      const section = document.getElementById('shipping-to-the-us');
      const featured = screen.getByText('Featured Products');
      const allProducts = screen.getByText('All Products');
      expect(featured.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(section.compareDocumentPosition(allProducts) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(screen.getByRole('heading', { level: 2, name: 'Shipping to the US' })).toBeInTheDocument();
    });

    it('keeps every FAQ item collapsed by default', () => {
      renderWith({ method: 'free', duties: 'ddu', checkedAt: FRESH });
      const items = document.querySelectorAll('#shipping-to-the-us details');
      expect(items.length).toBeGreaterThan(0);
      items.forEach(item => expect(item.hasAttribute('open')).toBe(false));
    });

    it('shows the dated byline only for fresh data', () => {
      const { unmount } = renderWith({ method: 'free', duties: 'ddu', checkedAt: FRESH });
      expect(screen.getByText(/^Shipping details checked .+ · Curated by the Mela team$/)).toBeInTheDocument();
      unmount();
      renderWith({ method: 'free', duties: 'ddu', checkedAt: '2025-01-01' });
      expect(screen.queryByText(/Shipping details checked/)).not.toBeInTheDocument();
    });
  });
});
