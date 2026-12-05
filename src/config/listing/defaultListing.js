/////////////////////////////////////////////////////////
// Configurations related to listing.                  //
// Main configuration here is the extended data config //
/////////////////////////////////////////////////////////

// Note: The listingFields come from listingFields asset nowadays by default.
//       To use this built-in configuration, you need to change the overwrite from
//       listing/listing.js (e.g. use mergeDefaultTypesAndFieldsForDebugging).

/**
 * Configuration options for listing fields (custom extended data fields):
 * - key:                           Unique key for the extended data field.
 * - scope (optional):              Scope of the extended data can be 'public', 'private', or 'metadata'.
 *                                  Default value: 'public'.
 *                                  Note: listing doesn't support 'protected' scope atm.
 * - schemaType (optional):         Schema for this extended data field.
 *                                  This is relevant when rendering components and querying listings.
 *                                  Possible values: 'enum', 'multi-enum', 'text', 'long', 'boolean'.
 * - enumOptions (optional):        Options shown for 'enum' and 'multi-enum' extended data.
 *                                  These are used to render options for inputs and filters on
 *                                  EditListingPage, ListingPage, and SearchPage.
 * - listingTypeConfig (optional):  Relationship configuration against listing types.
 *   - limitToListingTypeIds:         Indicator whether this listing field is relevant to a limited set of listing types.
 *   - listingTypeIds:                An array of listing types, for which this custom listing field is
 *                                    relevant and should be added. This is mandatory if limitToListingTypeIds is true.
 * - categoryConfig (optional):     Relationship configuration against categories.
 *   - limitToCategoryIds:            Indicator whether this listing field is relevant to a limited set of categories.
 *   - categoryIds:                   An array of categories, for which this custom listing field is
 *                                    relevant and should be added. This is mandatory if limitToCategoryIds is true.
 * - filterConfig:                  Filter configuration for listings query.
 *    - indexForSearch (optional):    If set as true, it is assumed that the extended data key has
 *                                    search index in place. I.e. the key can be used to filter
 *                                    listing queries (then scope needs to be 'public').
 *                                    Note: Sharetribe CLI can be used to set search index for the key:
 *                                    https://www.sharetribe.com/docs/references/extended-data/#search-schema
 *                                    Read more about filtering listings with public data keys from API Reference:
 *                                    https://www.sharetribe.com/api-reference/marketplace.html#extended-data-filtering
 *                                    Default value: false,
 *   - filterType:                    Sometimes a single schemaType can be rendered with different filter components.
 *                                    For 'enum' schema, filterType can be 'SelectSingleFilter' or 'SelectMultipleFilter'
 *   - label:                         Label for the filter, if the field can be used as query filter
 *   - searchMode (optional):         Search mode for indexed data with multi-enum schema.
 *                                    Possible values: 'has_all' or 'has_any'.
 *   - group:                         SearchPageWithMap has grouped filters. Possible values: 'primary' or 'secondary'.
 * - showConfig:                    Configuration for rendering listing. (How the field should be shown.)
 *   - label:                         Label for the saved data.
 *   - isDetail                       Can be used to hide detail row (of type enum, boolean, or long) from listing page.
 *                                    Default value: true,
 * - saveConfig:                    Configuration for adding and modifying extended data fields.
 *   - label:                         Label for the input field.
 *   - placeholderMessage (optional): Default message for user input.
 *   - isRequired (optional):         Is the field required for providers to fill
 *   - requiredMessage (optional):    Message for those fields, which are mandatory.
 */
export const listingFields = [
  // Age Group field - select one option for baby's age range
  {
    key: 'age_group',
    scope: 'public',
    schemaType: 'enum',
    enumOptions: [
      { option: 'premie', label: 'Premie' },
      { option: 'newborn', label: 'Newborn' },
      { option: '0_6_months', label: '0-6 months' },
      { option: '6_12_months', label: '6-12 months' },
      { option: '12_18_months', label: '12-18 months' },
      { option: '18_24_months', label: '18-24 months' },
      { option: '2_3_years', label: '2-3 years' },
      { option: '3_4_years', label: '3-4 years' },
      { option: '4_6_years', label: '4-6 years' },
      { option: '6_plus_years', label: '6+ years' },
      { option: '8_plus_years', label: '8+ years' },
    ],
    filterConfig: {
      indexForSearch: true,
      filterType: 'SelectSingleFilter',
      label: 'Age Group',
      group: 'primary',
    },
    showConfig: {
      label: 'Age Group',
      isDetail: true,
    },
    saveConfig: {
      label: 'Age Group',
      placeholderMessage: 'Select an age group…',
      isRequired: true,
      requiredMessage: 'You need to select an age group.',
    },
  },
  // Gender field - select the target gender for the product
  {
    key: 'gender',
    scope: 'public',
    schemaType: 'enum',
    enumOptions: [
      { option: 'male', label: 'Men' },
      { option: 'female', label: 'Women' },
      { option: 'unisex', label: 'Unisex' },
    ],
    filterConfig: {
      indexForSearch: true,
      filterType: 'SelectSingleFilter',
      label: 'Gender',
      group: 'primary',
    },
    showConfig: {
      label: 'Gender',
      isDetail: true,
    },
    saveConfig: {
      label: 'Gender',
      placeholderMessage: 'Select gender…',
      isRequired: false,
    },
  },
  // Material field - select multiple materials (for clothing & accessories)
  {
    key: 'material',
    scope: 'public',
    schemaType: 'multi-enum',
    enumOptions: [
      { option: 'organic_cotton', label: 'Organic Cotton' },
      { option: 'natural_wood', label: 'Natural Wood' },
      { option: 'solid_wood', label: 'Solid Wood' },
      { option: 'fabric', label: 'Fabric' },
      { option: 'silicone', label: 'Silicone' },
      { option: 'metal', label: 'Metal' },
      { option: 'paper_cardboard', label: 'Paper & Cardboard' },
      { option: 'mixed_materials', label: 'Mixed Materials' },
      { option: '100_organic', label: '100% Organic' },
      { option: 'bamboo', label: 'Bamboo' },
      { option: 'cotton_jersey', label: 'Cotton Jersey' },
      { option: 'kala_cotton', label: 'Kala Cotton' },
      { option: 'muslin', label: 'Muslin' },
      { option: 'other_natural', label: 'Other Natural' },
      { option: 'denim', label: 'Denim' },
      { option: 'natural_rubber', label: 'Natural Rubber' },
      { option: 'leather', label: 'Leather' },
    ],
    filterConfig: {
      indexForSearch: true,
      filterType: 'SelectMultipleFilter',
      label: 'Material',
      searchMode: 'has_any',
      group: 'primary',
    },
    showConfig: {
      label: 'Material',
      isDetail: true,
    },
    saveConfig: {
      label: 'Material',
      placeholderMessage: 'Select material(s)…',
      isRequired: false,
    },
  },
  // Certification field - select multiple certifications
  {
    key: 'certification',
    scope: 'public',
    schemaType: 'multi-enum',
    enumOptions: [
      { option: 'gots_certified', label: 'GOTS Certified' },
      { option: 'non_toxic_dyes', label: 'Non-toxic Dyes' },
      { option: 'bpa_free', label: 'BPA Free' },
      { option: 'ce_certified', label: 'CE Certified' },
      { option: 'bis_approved', label: 'BIS Approved' },
    ],
    filterConfig: {
      indexForSearch: true,
      filterType: 'SelectMultipleFilter',
      label: 'Certification',
      searchMode: 'has_any',
      group: 'primary',
    },
    showConfig: {
      label: 'Certification',
      isDetail: true,
    },
    saveConfig: {
      label: 'Certification',
      placeholderMessage: 'Select certification(s)…',
      isRequired: false,
    },
  },
  // Color field - select multiple colors
  {
    key: 'color',
    scope: 'public',
    schemaType: 'multi-enum',
    enumOptions: [
      { option: 'white', label: 'White' },
      { option: 'pink', label: 'Pink' },
      { option: 'blue', label: 'Blue' },
      { option: 'green', label: 'Green' },
      { option: 'yellow', label: 'Yellow' },
      { option: 'gray', label: 'Gray' },
      { option: 'cream', label: 'Cream' },
      { option: 'beige', label: 'Beige' },
      { option: 'lavender', label: 'Lavender' },
      { option: 'multi_color', label: 'Multi-color' },
      { option: 'pastel', label: 'Pastel Colors' },
      { option: 'red', label: 'Red' },
      { option: 'black', label: 'Black' },
      { option: 'brown', label: 'Brown' },
    ],
    filterConfig: {
      indexForSearch: true,
      filterType: 'SelectMultipleFilter',
      label: 'Color',
      searchMode: 'has_any',
      group: 'secondary',
    },
    showConfig: {
      label: 'Color',
      isDetail: true,
    },
    saveConfig: {
      label: 'Color',
      placeholderMessage: 'Select color(s)…',
      isRequired: false,
    },
  },
  // Key Features field - select multiple features
  {
    key: 'key_features',
    scope: 'public',
    schemaType: 'multi-enum',
    enumOptions: [
      { option: 'snap_closures', label: 'Snap Closures' },
      { option: 'two_way_zip', label: 'Two-way Zip' },
      { option: 'breathable', label: 'Breathable' },
      { option: 'hypoallergenic', label: 'Hypoallergenic' },
      { option: 'handcrafted', label: 'Handcrafted' },
      { option: 'adjustable', label: 'Adjustable' },
      { option: 'room_to_grow', label: 'Room to Grow' },
      { option: 'ayurvedic', label: 'Ayurvedic' },
      { option: 'talc_free', label: 'Talc-Free' },
    ],
    filterConfig: {
      indexForSearch: true,
      filterType: 'SelectMultipleFilter',
      label: 'Key Features',
      searchMode: 'has_any',
      group: 'secondary',
    },
    showConfig: {
      label: 'Key Features',
      isDetail: true,
    },
    saveConfig: {
      label: 'Key Features',
      placeholderMessage: 'Select feature(s)…',
      isRequired: false,
    },
  },
  // Skill Type field - select multiple skills developed through the product
  {
    key: 'skill_type',
    scope: 'public',
    schemaType: 'multi-enum',
    enumOptions: [
      { option: 'fine_motor', label: 'Fine Motor Skills' },
      { option: 'gross_motor', label: 'Gross Motor Skills' },
      { option: 'cognitive', label: 'Cognitive Development' },
      { option: 'problem_solving', label: 'Problem Solving' },
      { option: 'creativity', label: 'Creativity & Imagination' },
      { option: 'language', label: 'Language & Communication' },
      { option: 'stem', label: 'STEM Learning' },
      { option: 'sensory', label: 'Sensory Development' },
      { option: 'social_emotional', label: 'Social & Emotional Learning' },
    ],
    filterConfig: {
      indexForSearch: true,
      filterType: 'SelectMultipleFilter',
      label: 'Skills Developed',
      searchMode: 'has_any',
      group: 'primary',
    },
    showConfig: {
      label: 'Skills Developed',
      isDetail: true,
    },
    saveConfig: {
      label: 'Skills Developed',
      placeholderMessage: 'Select skill type(s)…',
      isRequired: false,
    },
  },
  // Play Type field - select multiple play types
  {
    key: 'play_type',
    scope: 'public',
    schemaType: 'multi-enum',
    enumOptions: [
      { option: 'solo_play', label: 'Solo Play' },
      { option: 'group_play', label: 'Group Play' },
      { option: 'parent_guided', label: 'Parent-Guided Play' },
      { option: 'open_ended', label: 'Open-Ended Play' },
      { option: 'pretend_play', label: 'Pretend Play' },
      { option: 'puzzle_logic', label: 'Puzzle & Logic Play' },
      { option: 'construction', label: 'Construction & Building' },
    ],
    filterConfig: {
      indexForSearch: true,
      filterType: 'SelectMultipleFilter',
      label: 'Play Type',
      searchMode: 'has_any',
      group: 'secondary',
    },
    showConfig: {
      label: 'Play Type',
      isDetail: true,
    },
    saveConfig: {
      label: 'Play Type',
      placeholderMessage: 'Select play type(s)…',
      isRequired: false,
    },
  },
  // Sustainability Claim field - select multiple sustainability attributes
  {
    key: 'sustainability_claim',
    scope: 'public',
    schemaType: 'multi-enum',
    enumOptions: [
      { option: 'handmade', label: 'Handmade' },
      { option: 'handwoven', label: 'Handwoven' },
      { option: 'plastic_free', label: 'Plastic-Free' },
      { option: 'low_impact_dyes', label: 'Low-Impact Dyes' },
      { option: 'organic_materials', label: 'Organic Materials' },
      { option: 'ethically_made', label: 'Ethically Made' },
      { option: 'biodegradable', label: 'Biodegradable' },
    ],
    filterConfig: {
      indexForSearch: true,
      filterType: 'SelectMultipleFilter',
      label: 'Sustainability',
      searchMode: 'has_any',
      group: 'primary',
    },
    showConfig: {
      label: 'Sustainability',
      isDetail: true,
    },
    saveConfig: {
      label: 'Sustainability',
      placeholderMessage: 'Select sustainability claim(s)…',
      isRequired: false,
    },
  },
  // Brand field - uses text schema for dynamic brands instead of enum.
  // Re-enabled as a local fallback (a hosted Console asset, if configured, still takes
  // precedence — see AGENTS.md). isRequired is false: this field previously shipped
  // `isRequired: true`, which blocks listing save/edit for any listing missing pub_brand —
  // a live regression risk on the scraper-driven ingestion path with zero buyer-facing
  // benefit, since `filterType: SelectSingleFilter` on schemaType 'text' does not actually
  // render a filter (FilterComponent.js's schemaType switch has no 'text' case — it falls to
  // `default: return null`; Sharetribe's text schema is keyword-search only, not exact-match
  // filterable, so SelectSingleFilter was never going to work here as configured).
  // Making the buyer-facing brand filter (feedback-log.md F-024) actually render needs either
  // a Console-hosted enum field with generated options, or a new filter component — tracked
  // as follow-up work, not shipped by this block.
  {
    key: 'brand',
    scope: 'public',
    schemaType: 'text',
    filterConfig: {
      indexForSearch: true,
      label: 'Brand',
      group: 'primary',
      filterType: 'SelectSingleFilter',
    },
    showConfig: {
      label: 'Brand',
      isDetail: true,
    },
    saveConfig: {
      label: 'Brand',
      placeholderMessage: 'Enter brand name…',
      isRequired: false,
    },
  },
  // {
  //   "scope": "public",
  //   "label": "Gears",
  //   "key": "gears",
  //   "schemaType": "long",
  //   "numberConfig": {
  //     "minimum": 1,
  //     "maximum": 24
  //   },
  //   "filterConfig": {
  //     "indexForSearch": true,
  //     "group": "primary",
  //     "label": "Gears"
  //   }
  // }
  // {
  //   key: 'bikeType',
  //   scope: 'public',
  //   schemaType: 'enum',
  //   enumOptions: [
  //     { option: 'city-bikes', label: 'City bikes' },
  //     { option: 'electric-bikes', label: 'Electric bikes' },
  //     { option: 'mountain-bikes', label: 'Mountain bikes' },
  //     { option: 'childrens-bikes', label: "Children's bikes" },
  //   ],
  //   categoryConfig: {
  //     limitToCategoryIds: true,
  //     categoryIds: ['cats'],
  //   },
  //   filterConfig: {
  //     showFilter: true,
  //     filterType: 'SelectMultipleFilter', //'SelectSingleFilter',
  //     label: 'Bike type',
  //     group: 'primary',
  //   },
  //   showConfig: {
  //     label: 'Bike type',
  //     isDetail: true,
  //   },
  //   saveConfig: {
  //     label: 'Bike type',
  //     placeholderMessage: 'Select an option…',
  //     isRequired: true,
  //     requiredMessage: 'You need to select a bike type.',
  //   },
  // },
  // {
  //   key: 'tire',
  //   scope: 'public',
  //   schemaType: 'enum',
  //   enumOptions: [
  //     { option: '29', label: '29' },
  //     { option: '28', label: '28' },
  //     { option: '27', label: '27' },
  //     { option: '26', label: '26' },
  //     { option: '24', label: '24' },
  //     { option: '20', label: '20' },
  //     { option: '18', label: '18' },
  //   ],
  //   filterConfig: {
  //     showFilter: true,
  //     label: 'Tire size',
  //     group: 'secondary',
  //   },
  //   showConfig: {
  //     label: 'Tire size',
  //     isDetail: true,
  //   },
  //   saveConfig: {
  //     label: 'Tire size',
  //     placeholderMessage: 'Select an option…',
  //     isRequired: true,
  //     requiredMessage: 'You need to select a tire size.',
  //   },
  // },
  // {
  //   key: 'brand',
  //   scope: 'public',
  //   schemaType: 'enum',
  //   enumOptions: [
  //     { option: 'cube', label: 'Cube' },
  //     { option: 'diamant', label: 'Diamant' },
  //     { option: 'ghost', label: 'GHOST' },
  //     { option: 'giant', label: 'Giant' },
  //     { option: 'kalkhoff', label: 'Kalkhoff' },
  //     { option: 'kona', label: 'Kona' },
  //     { option: 'otler', label: 'Otler' },
  //     { option: 'vermont', label: 'Vermont' },
  //   ],
  //   filterConfig: {
  //     showFilter: true,
  //     label: 'Brand',
  //     group: 'secondary',
  //   },
  //   showConfig: {
  //     label: 'Brand',
  //     isDetail: true,
  //   },
  //   saveConfig: {
  //     label: 'Brand',
  //     placeholderMessage: 'Select an option…',
  //     isRequired: true,
  //     requiredMessage: 'You need to select a brand.',
  //   },
  // },
  // {
  //   key: 'accessories',
  //   scope: 'public',
  //   schemaType: 'multi-enum',
  //   enumOptions: [
  //     { option: 'bell', label: 'Bell' },
  //     { option: 'lights', label: 'Lights' },
  //     { option: 'lock', label: 'Lock' },
  //     { option: 'mudguard', label: 'Mudguard' },
  //   ],
  //   filterConfig: {
  //     showFilter: true,
  //     label: 'Accessories',
  //     searchMode: 'has_all',
  //     group: 'secondary',
  //   },
  //   showConfig: {
  //     label: 'Accessories',
  //   },
  //   saveConfig: {
  //     label: 'Accessories',
  //     placeholderMessage: 'Select an option…',
  //     isRequired: false,
  //   },
  // },
  // // An example of how to use transaction type specific custom fields and private data.
  // {
  //   key: 'note',
  //   scope: 'public',
  //   schemaType: 'text',
  //   listingTypeConfig: {
  //     limitToListingTypeIds: true,
  //     listingTypeIds: ['product-selling'],
  //   },
  //   showConfig: {
  //     label: 'Extra notes',
  //   },
  //   saveConfig: {
  //     label: 'Extra notes',
  //     placeholderMessage: 'Some public extra note about this bike...',
  //   },
  // },
  // {
  //   key: 'privatenote',
  //   scope: 'private',
  //   schemaType: 'text',
  //   listingTypeConfig: {
  //     limitToListingTypeIds: true,
  //     listingTypeIds: ['daily-booking'],
  //   },
  //   saveConfig: {
  //     label: 'Private notes',
  //     placeholderMessage: 'Some private note about this bike...',
  //   },
  // },

  // Bestseller flag — boolean schemaType can't be configured via Console, so this field
  // is marked localOnly and merged in regardless of environment (see configHelpers.js
  // mergeListingConfig). Search schema is set via Sharetribe CLI:
  // sharetribe-cli search set --key isBestseller --type boolean --scope public
  {
    key: 'isBestseller',
    // Top-level label is required since template v12.8 (validListingFields drops fields
    // without one); Console-hosted fields always carry it.
    label: 'Bestseller',
    scope: 'public',
    schemaType: 'boolean',
    localOnly: true,
    filterConfig: {
      indexForSearch: true,
      showFilter: true,
      label: 'Bestseller',
      group: 'primary',
    },
    showConfig: { label: 'Bestseller', isDetail: false },
    saveConfig: { label: 'Mark as bestseller' },
  },

  // Occasion — the occasion the item is WORN/USED at (see classifier/prompt_engine.py Task 1
  // `occasion`). 'diwali-festivals' and 'gifting' are legacy values from before this field was
  // broadened (gifting-festival-traffic-prd.md §1A/1F) — kept recognized so existing tagged
  // listings stay filterable; the enrichment pipeline no longer emits them going forward.
  // ⚠️ Requires Sharetribe CLI: sharetribe-cli search-schema/set --key pub_occasion --type multi-enum
  {
    key: 'occasion',
    scope: 'public',
    schemaType: 'multi-enum',
    enumOptions: [
      { option: 'diwali-festivals', label: 'Diwali & Festivals' },
      { option: 'gifting', label: 'Gifting' },
      { option: 'diwali', label: 'Diwali' },
      { option: 'holi', label: 'Holi' },
      { option: 'eid', label: 'Eid' },
      { option: 'pongal', label: 'Pongal' },
      { option: 'navratri', label: 'Navratri' },
      { option: 'onam', label: 'Onam' },
      { option: 'raksha_bandhan', label: 'Raksha Bandhan' },
      { option: 'karva_chauth', label: 'Karva Chauth' },
      { option: 'bhai_dooj', label: 'Bhai Dooj' },
      { option: 'wedding', label: 'Wedding' },
      { option: 'mehendi', label: 'Mehendi' },
      { option: 'haldi', label: 'Haldi' },
      { option: 'naming_ceremony', label: 'Naming Ceremony' },
      { option: 'baby_shower', label: 'Baby Shower' },
      { option: 'housewarming', label: 'Housewarming' },
      { option: 'birthday', label: 'Birthday' },
      { option: 'mothers_day', label: "Mother's Day" },
      { option: 'fathers_day', label: "Father's Day" },
    ],
    filterConfig: {
      indexForSearch: true,
      label: 'Occasion',
      group: 'primary',
      searchMode: 'has_any',
    },
    showConfig: { label: 'Occasion' },
    saveConfig: { label: 'Occasion', placeholderMessage: 'Select occasion(s)…' },
  },

  // Gift Occasion — gift-SUITABILITY, distinct from `occasion` (wear/use). Bounded-inference
  // field: see classifier/prompt_engine.py Task 1 `gift_occasion` (gifting-festival-traffic-prd.md §1B).
  // ⚠️ Requires Sharetribe CLI: sharetribe-cli search-schema/set --key pub_gift_occasion --type multi-enum
  {
    key: 'gift_occasion',
    scope: 'public',
    schemaType: 'multi-enum',
    enumOptions: [
      { option: 'diwali', label: 'Diwali' },
      { option: 'raksha_bandhan', label: 'Raksha Bandhan' },
      { option: 'karva_chauth', label: 'Karva Chauth' },
      { option: 'bhai_dooj', label: 'Bhai Dooj' },
      { option: 'wedding', label: 'Wedding' },
      { option: 'anniversary', label: 'Anniversary' },
      { option: 'navratri', label: 'Navratri' },
      { option: 'holi', label: 'Holi' },
      { option: 'eid', label: 'Eid' },
      { option: 'pongal', label: 'Pongal' },
      { option: 'onam', label: 'Onam' },
      { option: 'naming_ceremony', label: 'Naming Ceremony' },
      { option: 'baby_shower', label: 'Baby Shower' },
      { option: 'housewarming', label: 'Housewarming' },
      { option: 'birthday', label: 'Birthday' },
      { option: 'mothers_day', label: "Mother's Day" },
      { option: 'fathers_day', label: "Father's Day" },
      { option: 'general_gifting', label: 'General Gifting' },
    ],
    filterConfig: {
      indexForSearch: true,
      label: 'Gift Occasion',
      group: 'primary',
      searchMode: 'has_any',
    },
    showConfig: { label: 'Great Gift For' },
    saveConfig: { label: 'Gift Occasion', placeholderMessage: 'Select gift occasion(s)…' },
  },

  // Recipient — bounded inference of who the product naturally suits, see
  // classifier/prompt_engine.py Task 1 `recipient` (gifting-festival-traffic-prd.md §1C).
  // ⚠️ Requires Sharetribe CLI: sharetribe-cli search-schema/set --key pub_recipient --type multi-enum
  {
    key: 'recipient',
    scope: 'public',
    schemaType: 'multi-enum',
    enumOptions: [
      { option: 'for_mom', label: 'For Mom' },
      { option: 'for_dad', label: 'For Dad' },
      { option: 'for_him', label: 'For Him' },
      { option: 'for_her', label: 'For Her' },
      { option: 'for_kids', label: 'For Kids' },
      { option: 'for_baby', label: 'For Baby' },
      { option: 'for_new_parents', label: 'For New Parents' },
      { option: 'for_couple', label: 'For Couple' },
      { option: 'for_host', label: 'For Host' },
      { option: 'for_self', label: 'For Self' },
    ],
    filterConfig: {
      indexForSearch: true,
      label: 'Recipient',
      group: 'primary',
      searchMode: 'has_any',
    },
    showConfig: { label: 'Recipient' },
    saveConfig: { label: 'Recipient', placeholderMessage: 'Select recipient(s)…' },
  },
];

///////////////////////////////////////////////////////////////////////
// Configurations related to listing types and transaction processes //
///////////////////////////////////////////////////////////////////////

// A presets of supported listing configurations
//
// Note 1: The listingTypes come from listingTypes asset nowadays by default.
//         To use this built-in configuration, you need to change the overwrite from configHelper.js
//         (E.g. use mergeDefaultTypesAndFieldsForDebugging func)
// Note 2: transaction type is part of listing type. It defines what transaction process and units
//         are used when transaction is created against a specific listing.

/**
 * Configuration options for listing experience:
 * - listingType:         Unique string. This will be saved to listing's public data on
 *                        EditListingWizard.
 * - label                Label for the listing type. Used as microcopy for options to select
 *                        listing type in EditListingWizard.
 * - transactionType      Set of configurations how this listing type will behave when transaction is
 *                        created.
 *   - process              Transaction process.
 *                          The process must match one of the processes that this client app can handle
 *                          (check src/util/transactions/transaction.js) and the process must also exists in correct
 *                          marketplace environment.
 *   - alias                Valid alias for the aforementioned process. This will be saved to listing's
 *                          public data as transctionProcessAlias and transaction is initiated with this.
 *   - unitType             Unit type is mainly used as pricing unit. This will be saved to
 *                          transaction's protected data.
 *                          Recommendation: don't use same unit types in completely different processes
 *                          ('item' sold should not be priced the same as 'item' booked).
 * - stockType            This is relevant only to listings using default-purchase process.
 *                        If set to 'oneItem', stock management is not showed and the listing is
 *                        considered unique (stock = 1).
 *                        Possible values: 'oneItem', 'multipleItems', 'infiniteOneItem', and 'infiniteMultipleItems'.
 *                        Default: 'multipleItems'.
 * - availabilityType     This is relevant only to listings using default-booking process.
 *                        If set to 'oneSeat', seat management is not showed and the listing is
 *                        considered per person (seat = 1).
 *                        Possible values: 'oneSeat' and 'multipleSeats'.
 *                        Default: 'oneSeat'.
 * - priceVariations      This is relevant only to listings using default-booking process.
 *   - enabled:             If set to true, price variations are enabled.
 *                          Default: false.
 * - imageSettings        Optional. Limits how many images can be attached to a listing of this type.
 *                        If omitted, or if limitImages is false, there is no client-side max.
 *                        Example: { limitImages: true, maxImages: 9 }
 * - defaultListingFields These are tied to transaction processes. Different processes have different flags.
 *                        E.g. default-inquiry can toggle price and location to true/false value to indicate,
 *                        whether price (or location) tab should be shown. If defaultListingFields.price is not
 *                        explicitly set to _false_, price will be shown.
 *                        If the location or pickup is not used, listing won't be returned with location search.
 *                        Use keyword search as main search type if location is not enforced.
 *                        The payoutDetails flag allows provider to bypass setting of payout details.
 *                        Note: customers can't order listings, if provider has not set payout details! Monitor
 *                        providers who have not set payout details and contact them to ensure that they add the details.
 * - transactionFields    You can define an array of custom transaction fields for each listing type. Each transaction field
 *                        should have the following attributes:
 *                        - key (string)
 *                        - label (string)
 *                        - showTo (string, options: 'customer', 'provider'). Option 'provider' is only used for negotiation process.
 *                        - schemaType (string, options: 'enum', 'multi-enum', 'text', 'long', 'boolean', 'youtubeVideoUrl')
 *                        - saveConfig (object, optional,  { required: true })
 *                        - schema specific attributes:
 *                          - numberConfig (object, for schemaType: 'long'): { minimum: number, maximum: number }
 *                          - enumOptions (array, for schemaType: 'enum', 'multi-enum'): [{ label: string, option: string }]
 * - messagingOptions     Options for the messaging experience
 *  - fileAttachments:    - if set to true, uploading file attachments to messages is enabled. Marketplace level access control
 *                          configuration may still disable uploading and downloading files, even if enabled in the listing type.
 */

export const listingTypes = [
  /* commenting this out to use Console based asset configurations. Also this type is incorrect
  {
    listingType: 'daily-booking',
    label: 'Daily booking',
    transactionType: {
      process: 'default-booking',
      alias: 'default-booking/release-1',
      unitType: 'day',
    },
    availabilityType: 'oneSeat',
    defaultListingFields: {
      location: true,
      payoutDetails: true,
    },
  },
  */
  // // Here are some examples of listingTypes
  // // TODO: SearchPage does not work well if both booking and product selling are used at the same time
  // {
  //   listingType: 'daily-booking',
  //   label: 'Daily booking',
  //   transactionType: {
  //     process: 'default-booking',
  //     alias: 'default-booking/release-1',
  //     unitType: 'day',
  //   },
  //   availabilityType: 'oneSeat',
  //   defaultListingFields: {
  //     location: true,
  //     payoutDetails: true,
  //   },
  //   transactionFields: [
  //     {
  //       showTo: 'customer',
  //       label: 'Extra requests for the hosts',
  //       key: 'requests',
  //       schemaType: 'text',
  //     },
  //     {
  //       showTo: 'customer',
  //       label: 'Are you traveling with minors?',
  //       key: 'minors',
  //       schemaType: 'boolean',
  //     },
  //     {
  //       showTo: 'customer',
  //       numberConfig: {
  //         minimum: 1,
  //         maximum: 10,
  //       },
  //       label: 'How many people are staying at the venue',
  //       key: 'peopleStaying',
  //       schemaType: 'long',
  //       saveConfig: {
  //         required: true,
  //       },
  //     },
  //     {
  //       showTo: 'customer',
  //       enumOptions: [
  //         {
  //           label: 'Morning cleanup (10am-12am)',
  //           option: 'morning',
  //         },
  //         {
  //           label: 'Afternoon cleanup (2pm-4pm)',
  //           option: 'afternoon',
  //         },
  //       ],
  //       label: 'Schedule preference',
  //       key: 'schedulePreference',
  //       schemaType: 'enum',
  //     },
  //     {
  //       showTo: 'customer',
  //       enumOptions: [
  //         {
  //           label: 'Vegetarian',
  //           option: 'vegetarian',
  //         },
  //         {
  //           label: 'Vegan',
  //           option: 'vegan',
  //         },
  //         {
  //           label: 'Gluten free',
  //           option: 'glutenFree',
  //         },
  //         {
  //           label: 'No caffeine',
  //           option: 'decaf',
  //         },
  //         {
  //           label: 'Nut free',
  //           option: 'nutFree',
  //         },
  //         {
  //           label: 'Dairy free',
  //           option: 'dairyFree',
  //         },
  //       ],
  //       label: 'Dietary preferences',
  //       key: 'dietaryPreferences',
  //       schemaType: 'multi-enum',
  //     },
  //   ],
  //   messagingOptions	{ fileAttachments: false }
  // },
  // {
  //   listingType: 'nightly-booking',
  //   label: 'Nightly booking',
  //   transactionType: {
  //     process: 'default-booking',
  //     alias: 'default-booking/release-1',
  //     unitType: 'night',
  //   },
  // },
  // {
  //   listingType: 'hourly-booking',
  //   label: 'Hourly booking',
  //   transactionType: {
  //     process: 'default-booking',
  //     alias: 'default-booking/release-1',
  //     unitType: 'hour',
  //   },
  // },
  // {
  //   listingType: 'product-selling',
  //   label: 'Sell bicycles',
  //   transactionType: {
  //     process: 'default-purchase',
  //     alias: 'default-purchase/release-1',
  //     unitType: 'item',
  //   },
  //   stockType: 'multipleItems',
  //   defaultListingFields: {
  //     shipping: true,
  //     pickup: true,
  //     payoutDetails: true,
  //   },
  // },
  // {
  //   listingType: 'inquiry',
  //   label: 'Inquiry',
  //   transactionType: {
  //     process: 'default-inquiry',
  //     alias: 'default-inquiry/release-1',
  //     unitType: 'inquiry',
  //   },
  //   defaultListingFields: {
  //     price: false,
  //     location: true,
  //   },
  // },
  //   {
  //   label: 'Digital file upload',
  //   listingType: 'digital-file',
  //   transactionType: {
  //     process: 'default-download',
  //     alias: 'default-download/release-1',
  //     unitType: 'file',
  //   },
  //   transactionFields: [
  //     {
  //       label: 'Arbitrary field',
  //       key: 'arbitrary',
  //       schemaType: 'shortText',
  //       showTo: 'customer',
  //       helpText: 'A text field with a 70 char limit',
  //     },
  //   ],
  //   defaultListingFields: {
  //     description: true,
  //     availability: false,
  //     payoutDetails: true,
  //     images: false,
  //     pickup: false,
  //     title: true,
  //     shipping: false,
  //     location: false,
  //     price: true,
  //     stock: false,
  //   },
  // },
];

// SearchPage can enforce listing query to only those listings with valid listingType
// However, it only works if you have set 'enum' type search schema for the public data fields
//   - listingType
//
//  Similar setup could be expanded to 2 other extended data fields:
//   - transactionProcessAlias
//   - unitType
//
// Read More:
// https://www.sharetribe.com/docs/how-to/search/manage-search-schemas-with-sharetribe-cli/#adding-listing-search-schemas
export const enforceValidListingType = false;
