# Learnings Log

This file tracks patterns, solutions, and insights discovered while working on the Mela project.

## Patterns

### Category Name Resolution
- **Follow CategoryBreadcrumb pattern**: Use `findCategoryById` + `resolveCategoryNames` helpers
- **Data source**: `config.categoryConfiguration?.categories` contains category objects with `name` property
- **Display logic**: `categoryItem?.name || categoryId` resolves IDs to human-readable names
- **Never**: Create custom humanization functions - use the configuration data

### Variable Name Verification
- **Always check actual variable names** before referencing in components
- **Example**: ListingPage components use `currentListing` not `listing`
- **Pattern**: Read component code to verify variable names, don't assume based on other components

### Redux Duck Pattern
- **File Structure**: `src/ducks/[feature].duck.js` - actions, reducer, thunk in one file
- **Registration**: Add to `src/ducks/index.js` import/export
- **Thunk signature**: `(config) => (dispatch, getState, sdk) => Promise`

### Sharetribe SDK Integration
- **Import pattern**: `import { types as sdkTypes } from '../util/sdkLoader'` (never direct `sharetribe-sdk`)
- **API response**: `sdk.listings.query()` returns `{ data: { data: [], included: [] } }`
- **Image handling**: Attach images from `included` array via relationships
- **Query optimization**: Use `fields.listing`, `fields.image`, `imageVariant.*` for efficiency

### Testing Patterns
```javascript
// Redux Duck Tests
describe('feature.duck', () => {
  describe('Reducer', () => { /* test initial state, actions */ });
  describe('Action creators', () => { /* test action functions */ });
  describe('Thunk', () => { /* test async with mocked SDK */ });
});

// Redux Component Tests - Mock store setup
const store = createStore(() => mockState);
store.dispatch = jest.fn();

// Complete test wrapper (prevents route/context failures)
const TestWrapper = ({ children, config = mockConfig }) => (
  <MemoryRouter>
    <IntlProvider locale="en" messages={mockMessages}>
      <ConfigurationProvider value={config}>
        <RouteConfigurationProvider value={mockRoutes}>
          {children}
        </RouteConfigurationProvider>
      </ConfigurationProvider>
    </IntlProvider>
  </MemoryRouter>
);

// Mock route configuration (required for NamedLink components)
const mockRouteConfiguration = [
  { path: '/signup', exact: true, name: 'SignupPage' },
  { path: '/login', exact: true, name: 'LoginPage' }
];
```

## Issues & Solutions

### SearchPage.duck.js Testing (Duck with Nested Thunks)
- **Issue**: Tests for `searchListings` showed SDK not being called with expected fields
- **Root cause**: `loadData` is the public API that adds `fields.listing`/`include`, then calls `searchListings`
- **Solution**: Test `loadData` not `searchListings`, and make mockDispatch execute thunks
```javascript
// CRITICAL: mockDispatch must execute thunks
const mockDispatch = jest.fn(action => {
  if (typeof action === 'function') {
    return action(mockDispatch, mockGetState, mockSdk);
  }
  return action;
});

// Test loadData (adds fields), not searchListings (makes SDK call)
const thunk = loadData(params, '?page=1', config);
await thunk(mockDispatch, mockGetState, mockSdk);

// Now mockQuery.mock.calls[0][0] has fields.listing, include, etc.
```
- **Required config**: `currency`, `listing.enforceValidListingType`, `layout.listingImage`, `accessControl.marketplace.private`
- **Mock dependencies**: Mock `../../ducks/marketplaceData.duck` addMarketplaceEntities

### CategoryProducts Display Fix (Product Pages)
- **Issue**: UI showed category IDs ("baby-clothing") instead of readable names ("Baby Clothing")
- **Solution**: Applied CategoryBreadcrumb resolution pattern to convert IDs to display names
- **Additional**: Increased products 6→9, exclude current listing from recommendations
- **Key fix**: Used `currentListing?.id?.uuid` not `listing?.id?.uuid` in both ListingPage variants

### Sharetribe Category Hierarchy
- **3-level structure**: Top level (Baby Clothes & Accessories) → Level 2 (Clothing, Shoes) → Level 3 (Tops, Bottoms)
- **Showcase pattern**: Use level 2 for main categories, level 3 for featured items
- **Helper function**: `getShowcaseCategories` extracts subcategories from top-level config
- **Dynamic mapping**: `formatCategoryForDisplay` converts category structure to UI data

### Sharetribe Image Quality Optimization
- **Predefined variants priority**: Use `landscape-crop6x` (2400px), `landscape-crop4x` (1600px) over custom variants
- **Quality enhancement**: Set `q: 85, f: 'auto'` in `createImageVariantConfig` for better quality + WebP support
- **ResponsiveImage pattern**: Always include fallback `src` attribute, not just `srcSet`
- **Sizes optimization**: Use responsive sizes like `(max-width: 767px) 100vw, (max-width: 1024px) 80vw` for high-DPI
- **Variant ordering**: List highest quality first: `['landscape-crop6x', 'landscape-crop4x', 'landscape-crop2x', 'scaled-xlarge']`
- **Test updates**: Update duck tests to expect enhanced quality params: `'w:400;h:400;fit:crop;q:85;f:auto'`

### Sharetribe Listing Fields & Item Aspects Integration
- **Listing Fields**: User-facing filters configured in Sharetribe Console with Name|Value pairs (e.g., "Organic Cotton|organic_cotton")
- **Item Aspects**: Raw classified metadata from ML prompt_engine.py stored as semicolon-separated key-value pairs
- **Integration**: Item Aspects feed into Listing Fields via name-to-value mapping for consistent filtering
- **Configuration**: Use `/scrapper and classifiers/documentation/listing-fields-mapping.json` for field definitions

### Common Test Issues & Solutions
- **SDK import errors**: Use `../util/sdkLoader` not `sharetribe-sdk`
- **Multiple elements**: Use `getAllByTestId` when elements share test IDs
- **Redux connection**: Always wrap with Provider + mock store
- **RouteConfiguration errors**: "reduce is not a function" = missing RouteConfigurationProvider array
- **State shape**: Match exact Redux state structure in test mocks
- **IntersectionObserver errors**: JSDOM limitation - mock needed for components using viewport detection

### SDK Initialization (Follow index.js Pattern)
```javascript
const baseUrl = appSettings.sdk.baseUrl ? { baseUrl: appSettings.sdk.baseUrl } : {};
const sdk = createInstance({
  transitVerbose: appSettings.sdk.transitVerbose,
  clientId: appSettings.sdk.clientId,
  secure: appSettings.usingSSL,
  typeHandlers: apiUtils.typeHandlers,
  ...baseUrl,
  ...assetCdnBaseUrl,
});
```

### Parallel SDK Fetches + Entity Accumulation
- **Issue**: Updating shared object in parallel async = race condition
- **Fix**: Fetch parallel, accumulate sequential
```javascript
const results = await Promise.all(fetchPromises);
let allEntities = {};
results.forEach(r => allEntities = updatedEntities(allEntities, r.responseData, config));
```

### Image Variant Fallback
- **Issue**: Filtering for `listing-card` variants returns empty array if only `default` exists
- **Fix**: `const variants = prefixedVariants.length > 0 ? prefixedVariants : availableVariants;`
- **Pitfall**: that fallback means a `variant` prefix with no match puts EVERY variant on the image into the srcset. If a query adds a variant with a different crop (e.g. a 4:5 `portrait-card`), a component using a non-matching prefix can start picking the wrong crop. Name the exact variants you want, as `BrandPhotoCard` does.

### Different crop per breakpoint (art direction)
- `ResponsiveImage` builds one srcset, and the browser picks by width only, so it cannot switch between a 4:3 and a 4:5 crop. Use `<picture>` with `<source media="(max-width: 767px)" srcSet={portrait}>` plus an `<img>` carrying the landscape srcset; the browser downloads only one. Example: `BrandPhotoCard` main photo (2026-11-27).
- Keep the frame shape stable across a photo swap: only use the portrait frame if every swappable product has the crop.
- A shared carousel that needs a page-specific card width gets an opt-in prop (`BrandCarousel cardSize="wide"`, `.cardWide` declared after `.card`) rather than an override from the page's CSS module, which cannot reach the hashed class.

### ListingCard Badges (Phase 2)
- **TrustBadges**: Top-left, max 2 certs, white bg
- **ConversionBadges**: Top-right, priority: bestseller > low stock (≤5, red) > new
- **Pattern**: Absolute position within `position: relative` parent

### Sharetribe addMarketplaceEntities Payload Format
- **Issue**: `TypeError: curr is undefined` in `util/data.js` when dispatching entities
- **Root cause**: `addMarketplaceEntities` expects `{ data: { data: [...], included: [...] } }` (nested data structure)
- **Wrong**: `dispatch(addMarketplaceEntities({ data: [...users], included: [...] }))`
- **Correct**: `dispatch(addMarketplaceEntities({ data: { data: [...users], included: [...] } }))`
- **Function signature**: `addMarketplaceEntities(sdkResponse, sanitizeConfig)` where `sdkResponse.data` contains the entities
- **Why nested**: Matches Sharetribe SDK response format where `response.data.data` contains entities

### Entity Denormalization for Relationships
- **Issue**: Profile images not appearing even though included in API response
- **Root cause**: Selectors returning raw entities without joining relationships
- **Solution**: Use `denormalisedEntities(entities, entityRefs, throwIfNotFound)` to join relationships
- **When needed**: Accessing `user.profileImage`, `listing.images`, `listing.author`, or any relationship
- **Entity refs format**: `[{ id: { uuid: 'xxx' }, type: 'user' }]`
- **Example**: See ProfilePage or BrandsPage selectors for pattern

### Handling Null Relationships in Entities
- **Issue**: Reducer errors when entity has `relationships.profileImage.data: null`
- **Root cause**: Users without profile images have null relationship data which breaks marketplace reducer
- **Solution**: Filter out relationships with `data === null` before dispatching to `addMarketplaceEntities`
- **Pattern**: Create clean entity objects with only valid (non-null) relationships
- **Don't mutate**: Build fresh objects instead of using `delete` on SDK response objects

### Mobile-First CSS for Feature Sections
- **Apply visual treatments progressively**: Minimal on mobile (maximize content), enhanced on desktop (breathing room)
- **Mobile (< 768px)**: Padding only, no backgrounds/borders/gradients
- **Tablet+**: Add backgrounds, borders, rounded corners
- **Why**: Mobile screen real estate is precious, desktop benefits from visual polish

### Horizontal Scroll Affordance
- **Show 15-20% of next card** to indicate scrollability (Netflix/Amazon/Airbnb pattern)
- **Progressive card counts**: 1+peek (mobile) → 2+peek (tablet) → 3+peek (desktop) → 4+peek (XL)
- **Use calc() for responsive widths**: `calc(31vw - 32px)` shows 3 full + 20% peek
- **Gradient indicator positioning**: Use `::before` on parent container (not scrolling child) so it stays fixed at edge
- **Padding structure**: Parent = vertical only, Header = horizontal, Scroll container = left only (right extends to edge)

### Tab Navigation Component Selection
- **LinkTabNavHorizontal**: For route-based navigation (`linkProps.name`, `linkProps.params`)
- **ButtonTabNavHorizontal**: For state-based navigation (`onClick` handlers)
- **Common mistake**: Using ButtonTabNavHorizontal with linkProps → empty/non-rendering tabs

### Lazy Loading Pattern
- **Intersection Observer** with 200px `rootMargin` for smooth loading before user reaches end
- **Batch size**: 12 items (3-4 rows on desktop grid)
- **Trigger element**: Invisible div with `ref` at end of visible items

### Test Prop Name Consistency
- **Issue**: Using parent component's variable name instead of child's actual prop name
- **Example**: BrandStorySection expects `brandStory` prop, not `bio` (even though parent has `bio`)
- **Pattern**: Read component implementation to verify exact prop names, don't assume

### path-to-regexp v8 Incompatibility with React Router v5 Optional Params
- **Issue**: `createResourceLocatorString` and `NamedLink` call `compile()` from path-to-regexp v8, which doesn't support the `?` optional param syntax (e.g., `/:level2?`). React Router v5 uses its own bundled path-to-regexp v1 for matching which does support `?`.
- **Impact**: Routes with optional params (like `/categories/:level1/:level2?/:level3?`) will throw at link-building time, not at match time.
- **Solution**: Build paths manually for routes with optional params instead of using `createResourceLocatorString`:
```javascript
const categoryPath = (level1, level2, level3) => {
  let path = `/categories/${level1}`;
  if (level2) path += `/${level2}`;
  if (level3) path += `/${level3}`;
  return path;
};
// Use <Link to={categoryPath(l1, l2)}> instead of <NamedLink name="CategoryPage" params={...}>
```
- **Applies to**: Any container that generates links to routes with `?` optional params.

### Canonical URL Override on Page Component
- **Pattern**: `Page` accepts a `canonicalURL` prop that overrides the auto-generated canonical.
- **Use case**: Brand pages at `/u/:uuid` should canonicalize to `/brands/:slug`. Category pages should canonicalize to the clean path (no query params).
- **Implementation**: `<Page canonicalURL={brandCanonicalUrl}>` — if `null`/`undefined`, falls back to normal behavior.

### Brand Slug ↔ UUID Resolution
- **Pattern**: `getBrandSlugById(uuid)` and `getBrandIdBySlug(slug)` in `src/config/configBrands.js`.
- **Used in**: `ProfilePage.js` (canonical URL), `ProfilePage.duck.js` (loadData for /brands/:brandSlug route), `BrandCard.js`, `BrandCardHome.js` (link routing).
- **Duck**: `loadData` branches on `params.brandSlug` — resolves slug → UUID, then calls shared `loadProfileByUserId`. Returns 404 error if slug not found.

### CategoryPage Reuses SearchPage Duck
- **No new duck needed**: CategoryPage connects to `state.SearchPage` (currentPageResultIds, searchInProgress).
- **loadData**: Points to `pageDataLoadingAPI.SearchPage.loadData` in routeConfiguration.
- **Category filtering**: Handled by `convertCategoryPathParamsToQueryParams` in SearchPage.shared.js — the URL params are automatically converted to search filters.

### Testing Connected Pages (with Page/Helmet)
- **Requires HelmetProvider** from `react-helmet-async` wrapping the render tree.
- **Mock TopbarContainer and FooterContainer** to avoid deep dependency chain in unit tests.
- **Required mock state shape**: `{ SearchPage: { currentPageResultIds: [], searchInProgress: false }, marketplaceData: { entities: {} }, ui: { disableScrollRequests: [] } }`.
- `ui.scrollingDisabled: false` is WRONG — the actual key is `ui.disableScrollRequests: []` (array).

### Sharetribe Upstream Merge Strategy
- **Remote chain**: `sharetribe/web-template` (remote: `sharetribe`) → `shop-at-mela/web-client` (remote: `upstream`) → `ppjogani/web-client` (remote: `origin`)
- **Push branch**: Local `main` → `upstream/test` (not `upstream/main`): `git push upstream main:test`
- **Merge incrementally by version tag** — never merge all 900+ commits at once; go tag-by-tag (v9.0.0, v9.1.0, v10.0.0, ...) to keep conflict scope manageable
- **CHANGELOG.md**: Always `git rm CHANGELOG.md` — Mela doesn't use it, sharetribe modifies it every release

### Mela Brand Values — Always Keep in Conflicts
- **Primary color**: `--marketplaceColor: #262261` (purple) — never accept sharetribe's default
- **Button color**: `--colorPrimaryButton: #e67e71` (coral) — never accept sharetribe's default
- **Topbar navigation**: Keep `CategoriesPage` and `BrandsPage` links; sharetribe repurposes these components for SignupPage/LoginPage
- **Mobile menu Browse section**: Keep Mela's custom Browse/Account sections; sharetribe removes them

### Redux Toolkit Migration (v9.0.0+)
- **`@reduxjs/toolkit`**: Added as dependency in v9.0.0. Run `yarn install` after first merge that includes it.
- **`CURRENT_USER_SHOW_SUCCESS` removed**: Replaced with `fetchCurrentUserThunk.fulfilled.type` from `user.duck`. Import `fetchCurrentUserThunk` and derive the type — payload shape (user entity) is unchanged.
- **`migrateLocalSavesToProfile`**: Must be preserved in `login` and `signupWithIdp` wrappers in `auth.duck.js`. Chain `.then(() => dispatch(migrateLocalSavesToProfile()))` after `.unwrap()` in both wrappers.
- **Test pattern changed**: Duck tests now use Redux store + action type assertions, not direct dispatch mocks.

### Babel Compatibility (v9.0.0+)
- **`@babel/plugin-proposal-private-property-in-object`**: Add to `devDependencies` — sharetribe's dependencies import it transitively but don't declare it, causing a crash at startup.

### SearchPage SEO (Keep Mela Logic in Conflicts)
- **`SearchPage.shared.js` `createSearchResultSchema`**: Our version uses `location` param to generate custom SEO titles for `/categories/*` and `/brands/*` URLs. Sharetribe adds `pageHeading` param. Resolution: accept both params; pass `pageHeading` in the default case's `schemaTitle` interpolation.

### Semantic HTML Changes (v10.7.0+)
- Sharetribe replaced `<div>` with `<ul>/<li>` for listing cards and menu items (accessibility).
- **SearchResultsPanel**: Accept `<ul>/<li>` structure, keep Mela badge calculation logic inside.
- **TopbarMobileMenu authenticated links**: Accept `<ul>/<li>`, keep Mela Browse section as-is.

### USD Currency Display: Always 0 Decimal Digits
- **Rule**: `currencyFormatting()` in `src/config/settingsCurrency.js` hardcodes `minimumFractionDigits`/`maximumFractionDigits: 0` for USD specifically (and for genuinely 0-decimal currencies like JPY) — **every** USD amount renders without cents, rounded, not just round-dollar amounts. `$21.98` → `$22`, `$55.00` → `$55`, `-$30.00` → `-$30`.
- **Does not generalize**: Other 2-decimal currencies (EUR, INR, GBP, ...) always keep `minimumFractionDigits: 2` — a round €30.00 still renders `€30.00`. Don't assume the "hide cents" behavior applies outside USD fixtures.
- **Test impact**: Any test asserting a literal USD string with cents (`'$21.98'`, `'-$1.00'`) will never match rendered text. Fix by rounding the literal to whole dollars.

### Shared Mutable Test Fixture Objects
- **Issue**: A fixture-building helper (e.g. `createEnhancedUser`) that assigns `publicData: attributes.profile.publicData` — the same object reference — to every user it constructs. One test mutating `user.attributes.profile.publicData.userType = 'x'` in place permanently pollutes every later test in the file that reuses the helper.
- **Symptom**: Test passes in isolation, fails only when run as part of the full file/suite (order-dependent failure).
- **Fix**: Copy (`{ ...attributes.profile.publicData }`), never alias, when a helper builds fixtures that tests are expected to mutate.

### Page.js JSON-LD Schema Structure
- **Structure**: `Page.js` renders a single `<script id="page-schema" type="application/ld+json">` whose content wraps page-specific schema, marketplace `Organization`, and `WebSite` together inside one `{"@context":..., "@graph": [...]}` array — not one script per `@type`.
- **Timing**: Rendered via `<Helmet>` into `document.head` (outside RTL's `container`), committed asynchronously via `requestAnimationFrame` — absent immediately after `render()`/`act()`.
- **Test pattern**: `await waitFor(() => { const script = document.querySelector('script[type="application/ld+json"]'); const parsed = script && JSON.parse(script.textContent); /* find entry in parsed['@graph'] */ })`. Query `document`, not the RTL `container`.

### Extracting a Reusable Component Can Break a Parent's Barrel Mock
- **Issue**: A container test mocks the components barrel (`jest.mock('../../../../components', ...)`) to stub `NamedLink`/`ListingCard`. When you extract inline JSX into a new reusable component that imports those leaves **directly** (`../NamedLink/NamedLink`, to avoid the barrel's known circular-dep chain), the parent's barrel mock no longer intercepts them — the real `NamedLink` → `routes.js` → `sdkLoader` loads and fails (`Cannot destructure 'LatLng' of types`) because the test also mocked `sdkLoader` without `types`.
- **Fix**: In the parent's test, `jest.mock` the **extracted component** with a lightweight stand-in that still emits whatever the parent's assertions check (headings, `listing-card` testids, `data-*` attrs). Don't try to satisfy the deep import chain.
- **Applies to**: OccasionStrip → OccasionCard extraction (CategoryShowcase.test.js).

### Reusable Presentational Components: Direct Leaf Imports + jest-dom
- **Import leaves directly** (`../CategoryIcon/CategoryIcon`, `../NamedLink/NamedLink`, `../ListingImage/ListingImage`) in new `src/components/*` rather than the barrel — matches the CategoryIcon precedent and dodges the barrel's sdkLoader circular chain.
- **Every test must `import '@testing-library/jest-dom'`** — `setupFilesAfterEnv` is empty, so `toBeInTheDocument`/`toHaveAttribute` are otherwise undefined.
- **CSS Modules map via identity-obj-proxy** → assert on literal class names (`container.querySelector('.thumbActive')`).
- **Hover/tap swap without gesture conflict**: thumbnail `onMouseEnter`(desktop) + `onClick`(mobile/tap) + `onFocus`(a11y) driving local `useState` index — no swipe, so it never fights a horizontally-scrolling parent row (BrandPhotoCard).

### ProductCarousel: Configurable ListingCard Content Mix
- **Issue**: `ProductCarousel` hardcoded `showAuthorInfo={false}`/`showTrustBadges={true}`/`showConversionBadges={true}` — fine for catalog carousels (CategoryShowcase, BrandSpotlight) but wrong for editorial modules like NewFromIndia that show the brand name instead of badges.
- **Fix**: Made these three props (plus `subtitle`, `onItemClick`) configurable on `ProductCarousel`, defaulted to the existing catalog-carousel behavior so current callers are unaffected. `NewFromIndia` now passes `showAuthorInfo={true} showTrustBadges={false} showConversionBadges={false}`.
- **CSS caveat**: Before merging a page-specific carousel into `ProductCarousel`, diff the CSS Modules directly — `ProductCarousel.module.css` uses hardcoded hex/rem values (not `--color*`/`--font*` custom properties), so a component using the design-system tokens will visually shift (card width strategy, gap, title font) even though "it's the same carousel pattern." Confirm the visual delta with the user before adopting.
- **Test pitfall**: Mocking the shared `../../components` barrel in the parent's test to stub `ProductCarousel` (not `ListingCard`) is required once the parent imports `ProductCarousel` instead of `ListingCard` directly — same pattern as the OccasionCard extraction below (deep import chain otherwise breaks via the barrel's `sdkLoader`).

### Sharetribe Dev Rate Limit (429) — brand fan-out
- **Cause**: Dev/Test envs rate-limit at ~1 req/sec. Brand grids fanned out **one API call per brand** — `sdk.users.show` per brand AND `listings.query({ author_id, pub_isBestseller })` per brand — in `.map()` loops across `fetchBrands` / `fetchFeaturedBrands` / `fetchHeroBrands` (all in `BrandsPage.duck.js`). A cold `/brands` load = ~24 users.show + ~24 bestseller queries in one <2s burst → 429s. Sari (Sharetribe DevAdvocate) confirmed the top offenders: listings.query 847, users.show 428 over 7 days.
- **Fix (data-presence gated, keeps prod path)**:
  1. **Bestsellers** → cache a pool of listing UUIDs per brand in `configBrands.js` `bestsellerProductIds` (harvest via `scripts/harvest-bestseller-ids.js`). `fetchBestsellersForBrands` picks a small buffer from the pool and batch-fetches ALL brands' bestsellers in ONE `listings.query({ ids })` (chunked to ≤100). Brands with NO pool fall back to the live `author_id + pub_isBestseller` query — so production (empty pools) is unchanged. Over-fetch buffer (8→show 4) survives the *Listing ID Drift* closed-listing drop-out.
  2. **Brand profiles** → `src/util/brandProfileCache.js`: TTL(15min) promise cache keyed by brandId, shared across sections/remounts/SSR (public data, safe). Failures never cached.
  3. **Burst control** → `src/util/mapWithConcurrency` caps the users.show fan-out at 5 concurrent (the real cold-load fix; cache only helps warm loads).
- **Batched `ids` query drops `pub_isBestseller`/stock filters** — the pool is trusted to already be the bestseller set, so it MUST be harvested from a `pub_isBestseller` query to stay identical to the fallback path.
- **Test seam**: `fetchBestsellersForBrands`/`fetchBrandProfiles` exported; `jest.spyOn(configBrands, 'getBestsellerProductIds')` intercepts the named import (Babel CJS interop) to exercise cached vs fallback branches.
- **Deferred (long tail)**: `CategoryPage.duck.js` carousel (category-scoped per-brand queries) and `BrandSpotlight`/`NewFromIndia` local-state re-fetchers — same cache/limiter utils apply.

### Local `configListing.js` Edits Don't Reach the Running App by Default
- **Issue**: `configHelpers.js`'s `mergeListingConfig` merges `hostedListingFields` (Sharetribe **Console**-managed asset) with local `configListing.js` only when `shouldMerge` is true — and `shouldMerge = mergeDefaultTypesAndFieldsForDebugging(false)` hardcodes `false`. So by default `listingFields = union(hostedListingFields, localOnlyListingFields, 'key')`: a field's real definition (enumOptions, filterConfig, etc.) comes from **Console**, not this file, unless the field is marked `localOnly: true` (e.g. `isBestseller`, a `boolean` schemaType Console can't configure at all).
- **Consequence**: Adding a new enum value (or a whole new field) to `configListing.js` locally does nothing for the running app until the same value/field is also added in Sharetribe Console. `sanitizeMultiEnum` (`src/util/sanitize.js`) silently **drops** any `publicData` value not present in the field's live (Console) `enumOptions` during `updatedEntities`/`denormalisedEntities` — even when the raw API response already contains it (search-schema registration via `flex-cli` is a separate, also-required step; this is a third, distinct gap).
- **Symptom to watch for**: A client-side query genuinely returns matching listings (visible in `console.debug`/network before denormalization), but the same listings render zero results after `denormalisedEntities` — check whether the field's enum value is new and whether Console has been updated, before assuming a filtering/schema bug.
- **Found via**: gifting-festival-traffic-prd.md Day 2 — OccasionStrip's Raksha Bandhan panel had 4 API-matching listings but rendered 0 cards.

### Sort Param Supports Up to 3 Comma-Separated Attributes
- **Sharetribe `/listings/query` `sort`**: accepts up to 3 comma-separated attributes, applied first-to-last as tiebreakers; each is descending by default, prefix `-` for ascending. E.g. `pub_isBestseller,createdAt` = bestsellers first, newest-first as tiebreaker.
- **Used for**: gifting-context merchandised sort (`SearchPage.duck.js` `GIFTING_DEFAULT_SORT`) — bestseller-aware ordering without any query-time scoring.

### SelectSingleFilter/FieldSelectTree Can't Carry Extra Option Data
- **Issue**: `FieldSelectTree.js`'s `pickValidOptions` only keeps `option`/`label`/`suboptions` per option — any other field (e.g. a second description line) is silently dropped, and `FilterPopup.js` always wraps its `children` in `FilterForm` (Cancel/Clear/Apply), which can't be bypassed per-usage without editing `FilterPopup` itself — a component every `SearchPage` filter depends on.
- **When richer option content is needed for exactly one filter**: don't touch the shared stack. Build a small, page-scoped popup reusing the same low-level primitives `FilterPopup` itself is built from — `PopupOpenerButton` (`SearchPage/PopupOpenerButton`), `OutsideClickHandler`, `KeyboardListener` — instead of `FieldSelectTree`/`FilterForm`. See `CategoryPage/BrandFilterPopup/BrandFilterPopup.js` (shows a brand's craft line under its name; applies selection immediately on click instead of FilterForm's Apply/Cancel step).
- **Import `KeyboardListener`/`OutsideClickHandler` directly** (`components/KeyboardListener/KeyboardListener`, not the barrel) — same barrel→`SavedPageRecommendations`→`homepageSdk`→`createInstance()` crash as the *Extracting a Reusable Component* pattern above.
- **Deterministic scroll-clip beats a fade/gradient for a popup option list**: set the scrollable container's `max-height` to a non-whole multiple of the row height (e.g. `4.5 × rowHeight`) instead of a round pixel value or a `::after` fade. A physically truncated row is an honest "there's more" cue that needs no JS scroll-position check (a static fade can't tell whether the list actually overflows) and reads better for low-vision/magnifier users. Panel-reviewed via `/ux-design panel` before adopting — see `CategoryPage/BrandFilterPopup/BrandFilterPopup.module.css`.

### Brand US shipping terms (PRD international-shipping-transparency)
- **Read path**: `publicData.brandUsShipping` is on the brand (author) user entity, not the listing. `ListingPage.duck.js` (`include: ['author']`) and `savedListings.duck.js` both return it with default `fields.user`, and `sanitizeUser` passes unknown publicData keys through (tested in `sanitize.test.js`). Read it with `getBrandUsShipping(author)` from `util/brandShipping.js`; never copy it onto listings.
- **Every shopper string is built in `util/brandShipping.js` from small `BrandShipping.*` en.json keys.** Missing, malformed or stale (`isShippingStale`, 180 days, fail closed) data returns the neutral "sets shipping and duties at its checkout" copy, never a blanket claim. A missing `checkedAt` counts as stale (Nicobar today).
- **The 100 character shipping line budget is not met by dropping the threshold alone**: calculated shipping plus a duty sentence (SuperBottoms, DDU) is 109. `getShippingTerms` has a second tier ("Its checkout shows the cost"). Test the budget against real brand data, not a hand made list.
- **Analytics**: `duties_type` is `null` when the surface has no brand profile (author entity without `publicData`), `'unknown'` when the profile loaded without usable terms. Use `getDutiesTypeForAnalytics(author)`.
- **Hosted translations override en.json**: fetch `sdk.assetByAlias({ path: '/content/translations.json', alias: 'latest' })` (leading slash) and diff your changed keys before assuming a copy change will show. `Page.schemaDescription` and `LandingPage.schemaDescription` are hosted as "An online marketplace.".
- **Rich Results Test code mode** cannot be driven with the Chrome tool: keyboard copy does not reach the clipboard and a Google page cannot fetch from localhost (hangs). Paste the server rendered `<head>` by hand.
- **Stage 3 surfaces share one source.** `getBrandShippingSection()` builds the brand page passage, FAQ and byline; the visible `BrandShippingSection` and the FAQPage JSON-LD in `ProfilePage` both call it, so their text cannot drift (tested for equality, and curl-checked in SSR). `getShippingSentence(..., ns)` serves the product line (`BrandShipping.*`), the trust sheet (`RedirectTrustSheet.shipping.*`) and the passage (`BrandPassage.*`): add a template once per namespace.
- **Passage length is enforced by tests over every method x duties combination with the shortest and longest names.** Short states (free shipping, duties in prices) fall under 40 words, so a fixed `BrandPassage.role` sentence (or `roleLong` under 27 words) is appended below the minimum. Changing any passage template means rerunning `brandShipping.brandPage.test.js`.
- **InfoTooltip**: after Escape, refocusing the trigger fires `onFocus`, and in a real browser `:focus-visible` is true after keyboard use, so the tooltip reopened. Guard programmatic refocus with a ref. Measure the popover at its final width (hidden first render) before placing it, or an upward popover overlaps its trigger. It reads `window.innerWidth/innerHeight`, so an iframe cannot emulate a phone for tooltip geometry (layout and media queries do work in an iframe).
- **`.priceContainer` in OrderPanel was a flex row**: grey lines added to it sat beside the price. It is now a column; the CTA variants override it.
- **First load fold at 375 x 667 (Fizzy Goblet, 2026-10-07)**: the shipping line spans y=562 to 598, the sticky bar starts at y=587, so the second visual line and the ⓘ sit partly under the bar until the shopper scrolls. Photo height decides this per listing.
- **Duty copy states no date and no "any value" claim.** The "since August 2025" clause was removed on 2026-10-08. De minimis is still suspended for all countries (Federal Register, 2026-06-24) and the India deal did not zero duties (18% reciprocal in Feb 2026, then a 10% Section 301 duty from 2026-07-24 per one source), so the DDU copy only says the courier collects duties and Mela cannot estimate the amount.
- **Chrome tool**: `resize_window` reports success but the viewport stays 1420 x 746 (outerWidth 0); a stale `yarn dev-server` on port 4000 serves an old build and `yarn build` overwrites what it serves, so stop it before building.
- **zsh**: `echo =====` fails with "= not found" (`=` expansion); quote it.

### Homepage declutter v3 patterns (2026-10-24)
- **NamedLink takes `ariaLabel`, not `aria-label`.** A raw `aria-label` prop is dropped. Image-only `ListingCard`s (`showCardInfo={false}`) set it so the image link always has a name.
- **The `<img>` inside `ListingImage` is lazy and does not render in jsdom.** Assert the link's `aria-label`, not the img alt.
- **Filtering a Console footer link**: footer blocks are markdown (`- [Label](/l/new)`). Match by link target (`pathByRouteName('NewListingPage', routes)`), never by label, and drop the whole list line (`SectionFooter/footerLinks.js`). `showCreateListingLinkForUser` returns true for signed-out users, so add an explicit `currentUser?.id` check.
- **Occasion photos**: one marketplace-wide `listings.query` per occasion (`limit.images: 1`, `scaled-medium`/`scaled-large`) instead of `fetchListingsAcrossBrands` (19 requests per occasion). De-duplicate across tiles (`pickMosaicImages`) and hide a tile with no tagged listing (Karva Chauth had none on 2026-10-24).
- **Ingested titles end with the brand, and `publicData.brand` and the author display name often differ** ("Banjaaran Studio" vs "Banjaaran", "Vilvah Store" vs "Vilvah", "Superbottoms" vs the typo "Supper Bottoms"). Use `stripTrailingBrand` and `isSameBrandName` from `ListingCard.helpers.js`; the typo still shows as a separate author line.
- **Phone-width visual check when the Chrome window cannot resize**: replace the page with a same-origin `<iframe src="/" style="width:390px">`. Media queries and layout follow the iframe; use `zoom` with a region inside the 746px viewport for screenshots. Port 3000 (`scripts/start.js`) is client-only, so check SSR HTML against `yarn build` + `node server/index.js` on another port.

## Session Log
2024-10-10: Fixed CategoryProducts to display proper category names + product filtering improvements
2025-10-10: Implemented HeroProducts with real API integration, randomization, and comprehensive testing
2025-10-13: Resolved image quality issues - switched to predefined high-res variants + enhanced quality settings
2025-11-18: Phase 2 - CategoryShowcase product-first, ListingCard badges, image variant fallback
2025-11-29: Fixed addMarketplaceEntities payload format issue in Brands page implementation
2025-12-15: Brand storefront UX - scroll affordance, mobile-first CSS, lazy loading, tab navigation component fix
2026-04-19: Sharetribe upstream merge v8.8.0→v10.7.0 — incremental tag-by-tag strategy, Redux Toolkit migration fixes, Mela brand color/nav preservation patterns
2026-07-31: Homepage redesign build — hero copy (story-led + global shipping); new reusable components CategoryTiles, OccasionCard (extracted from OccasionStrip), BrandPhotoCard (hover/tap photo swap); EarnedItsPlace section reusing FeaturedBrandPartners data path; TrustAssurance retitled "Shop with Confidence". 4 new test suites, 115 homepage-tree tests passing.
2026-08-08: Sharetribe Dev 429 rate-limit fix — batched bestsellers by cached config ids (BrandsPage.duck) + brandProfileCache (TTL) + mapWithConcurrency burst cap; keeps live author_id path for prod via data-presence gate; scripts/harvest-bestseller-ids.js to populate pools. 20 new tests (57 duck+util, 75 incl. component suites) passing.
2026-08-25: gifting-festival-traffic-prd.md Day 2 — entry_source/utm attribution, GiftingPage (/gifts + /occasions/:slug) with price/recipient/occasion chips, OccasionStrip generalized to a 7-occasion season selector (getActiveSeasonOccasion), gifting-context bestseller-aware sort. Found the Console-vs-local-listingFields gap (see Patterns above) live-verifying OccasionStrip. 151/151 suites green.
2026-10-07: International shipping transparency Stages 0 to 2 — P0 false claim removal, util/brandShipping + util/productSchema, Product JSON-LD seller fix, duties_type analytics. Branch feat/us-shipping-transparency. 166 suites green.
2026-10-07: International shipping transparency Stage 3 — ListingShippingTerms, InfoTooltip, DDP chip, trust sheet with full data, brand hero line, Shipping to the US section, FAQPage JSON-LD. Branch feat/us-shipping-stage3.
2026-10-24: Homepage declutter v3 (branch homepage/declutter-v3) — hero badges removed, hedged VettingStrip shipping line, OccasionMosaic + CategoryChips, image-only Spotlight cards (ProductCarousel showCardInfo), NewFromIndia grid (ProductCarousel layout="grid", showVariantCount=false), ListingCard 2-line titles + stripTrailingBrand + author dedupe, HowWeVet band, FAQ <details> accordion, footer Post-a-listing filter, 46-word answer block. 181 suites green.

2026-11-01: Homepage answer block removed (definition moved to hero sub + first FAQ "What is Mela?"), curated order completed for all brands (guarded by configBrands.order.test.js), spotlight rotation changed, New from India fixed (branch homepage/answer-block-and-brand-coverage). Patterns: (1) Sharetribe `sort: 'createdAt'` is NEWEST first and `'-createdAt'` is OLDEST first (descending is the default, the minus prefix reverses it); New from India and SavedPageRecommendations had the wrong one for months and no test asserted the sort. (2) A single `createdAt` query is dominated by whichever brand was ingested last and there is no multi-author filter (a comma-separated `author_id` returns 400), so cross-brand "newest" rows use a harvested id list (scripts/harvest-new-from-india-ids.js, same idea as bestsellerProductIds) fetched in one `ids` query, filtered to the last 30 days at runtime, hiding the section when fewer than 4 remain. (3) Onboarding a brand needs two manual steps the checklist used to miss: add the slug to CURATED_BRAND_SLUG_ORDER, and add it to LIVE_BRANDS in product-listing-integration/scripts/update-brand-hero-image.js; without hero images a brand is skipped by the hero carousel and Craft Stories. (4) Open: getISOWeek in configBrands.js mixes local getDate() with UTC setters, so US-timezone clients compute a different ISO week than the UTC server (11-01 gives week 48 in New York, 44 in UTC).

2026-11-05: /brands lost brands in the browser. Routes.js re-runs loadData after a server render, about 47 API calls, and Dev rate-limit 429s dropped brands from the list. `fetchBrands` now reuses a complete server result, retries 429s in the browser, and the reducer never removes a loaded brand. Other pages that re-run loadData can hit the same limit.

2026-11-05: One price per item — no hard-coded INR rate anywhere. `server/fxRate.js` fetches the live rate and passes it as `inrToUsdRate` in the preloaded state; `renderApp` and `src/index.js` seed `util/liveInrRate.js` before first render so server and browser match (no hydration errors). Show or publish any listing price through `getDisplayMoney`/`useDisplayPrice`, never `attributes.price` directly. With no rate, INR listings show only the ₹ price. New listing queries with an explicit `fields.listing` must include `publicData.priceInINR`. `price.amount` in Sharetribe stays stale until re-priced, and the price filter searches on it.

2026-11-27: Homepage bigger images (branch feat/homepage-bigger-images): hero card 340→440px, mosaic `sizes` from tile count, Craft Stories mobile lead + 2-up grid, Earned Its Place 2.5 cards on desktop and a 4:5 `portrait-card` crop on phones. Findings and tuning table: mela-docs/product/prds/homepage-image-sizing-findings.md. To measure the live dev page at exact viewports, headless Chrome via playwright-core with `channel: 'chrome'` works; the Chrome extension's window resize does not change the viewport.

2026-12-17: Brand pages were slow because of `__PRELOADED_STATE__`, not markup (Tarinika 7.3MB HTML, 55KB of it markup). Everything a server `loadData` dispatches is embedded in the HTML. Fixes: card queries use `LISTING_CARD_FIELDS` + `limit.images: 1` (src/util/listings.js; add a field there when a card starts reading it); the storefront server render keeps only `pickFirstViewListings` (src/util/brandStorefrontListings.js, shared with BrandStorefront so the first view matches the full list) plus `sellableListingCount`; public per-brand server data goes through `cachedOnServer` (src/util/serverCache.js, 5 min, serves the last good copy on failure). Cache per brand, not per page: an all-or-nothing cache of ~20 per-brand queries never filled under the Dev rate limit. Local load tests hit the same rate limit as production, so pace them (10s+ between loads). ProfilePage loadData skips `setInitialState` when the browser refreshes the same user, so the grid no longer empties after hydration.
