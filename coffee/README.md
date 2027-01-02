# Sources and comparison notes

The catalogue compares disclosed bag prices and sizes from roasters' own storefronts. Prices exclude shipping, tax, subscriptions and discount codes. Cost does not establish cup quality.

The catalogue is **US-only**. Non-US roasters are excluded from offers, coverage and future exports. Original source snapshots remain archived.

## Offers, weights and dates

Each row is one distinct available bag price and size. Green/unroasted coffee, quote-only imports and nonpublic purchase variants are excluded. Royal Coffee and Copan Trade are outside this roasted-retail scope. Old Bisbee variants must appear in its public purchase form; private discount variants in its catalogue feed are excluded. Duplicate grind options are collapsed; case packs and multipacks are excluded. Prices are normalized to 250g using the labeled net coffee weight. Unverified Shopify shipping weights are retained separately and never used for bag size or normalized price. Hover or focus a bag weight to see its source. Unknown weights have no normalized price. Net/bag/package-size labels take precedence over producer narratives; an imported 60kg sack is not a retail bag. Fractional sizes such as 1/2LB (8oz) are parsed as a half pound, including retained observations. Equivalent dual units such as 10 oz (280g) use the roaster's explicit metric amount. Cached narrative-derived weights are revalidated, and ambiguous sizes have no normalized price.

The page shows USD prices from US roasters. Currency and roaster country remain in source exports for validation, without a table column or selector. No exchange rates are assumed. Each row retains its original catalogue fetch time in UTC. A successful fetch does not guarantee current inventory. Failed stores retain their last successfully fetched catalogue, and older rows are marked stale.

## Filters and origin metadata

**Roaster filters** starts collapsed. The page defaults to **Any size**, and known country, varietal and process group. No bag-size or fetch-age restriction is applied beforehand. Reset restores these defaults. Clear the **Missing data** requirements to include unknown metadata. Saved view links preserve explicit choices.

Farm is off by default because current coverage is sparse; enable it under **Show additional data** to display its column and filter. Missing-data requirements still offer Farm independently.

The table initially shows **Roaster, Coffee, Country, Varietal(s), Process group, Per 250g and Roaster state**. Roaster state/region and **Roasters near a location** are always available inside Roaster filters. Roaster city appears with its column when selected under Show additional data. Expand **Show additional data** to enable extra columns and their associated filters, including farm, harvest, roast level, bag size and dates. Unchecking an extra field clears its associated filter, except the main location filters, which remain independent of table columns. Reset returns to the seven default columns. **Missing data** provides independent checkboxes for every table column, including hidden ones. Country, Varietal(s) and Process group are selected initially; Farm, roast level, harvest and other fields are optional. Select all, Clear and Defaults control the requirements. Requiring Distance also requires a chosen reference location and known roaster coordinates. The live missing-field summary explains which fields are absent.

**Bag grams** has its own section below Search. Reset sits above the filter box. **Price per 250g** has one slider track with two draggable handles for minimum and maximum, plus numeric inputs for exact amounts. Selecting **Bag price** under Show additional data reveals a separate slider with two handles and its own independent bag-price bounds. Both ranges apply together. Unchecking Bag price clears only its range; Reset clears both. No price limits apply beforehand. The slider scale gives ordinary coffee prices more space while retaining the full range; numeric inputs accept any exact value. Unknown prices remain visible unless a bound or missing-data requirement excludes them. Shared links preserve both ranges and migrate older single-range links. Bag grams uses the same two-handle range and minimum/maximum inputs. Its starting maximum is 500g, with no size restriction applied until the range is adjusted or Enter is pressed. Reset restores that starting value. Exact amounts remain editable, and the coffee calculator applies its result to the bag-grams maximum. Each numeric field has its own sort control.

**Fetched within** is an independent, opt-in filter. Its editable age threshold starts at **7 days**, and reset switches it off and restores seven days. It uses the actual catalog fetch timestamp, excludes unknown/future timestamps while enabled, works with Date fetched hidden, and is preserved in saved view links. A retained failed-store catalog keeps its original date.

**Harvest** is an optional column and filter, off by default. It preserves the roaster's disclosed date, month, year, season or harvest window, including partial dates such as “March” or “2025/2026”. Missing information stays unknown; dates are not inferred from origin, listing updates or fetch times. This describes the green coffee harvest, separately from roasting or arrival dates.

Filter option checkboxes are built when a dropdown opens, and coverage renders 100 roasters per page to keep initial page work small. Every offer remains available for filtering and sorting.

Dropdowns show selected / available options after all other active filters. Counts beside individual options are bag offers. Selections survive when another filter temporarily removes their matches. Mixed varieties match any selected component: Pink Bourbon / Caturra appears for either variety.

Country, city, region/locality and farm describe bean origin, separately from the roaster's location. Farm extraction recognizes Farm(s), farm name, estate, finca, fazenda and hacienda labels, and stops before descriptive sentences. An explicit Finca, Fazenda or Hacienda name under Origin, Region, Producer or the coffee title can supply the farm field. A person's name, producer group, cooperative, washing station, company footer, recommendation price or descriptive paragraph cannot. A recognized farm/city/state/country address is split into its geographic fields; ambiguous locality names are not assigned a city level. Cities require explicit labels or recognized farm/city/state/country address structure. Ambiguous localities remain under region/locality. Missing details can mean a product page was not checked, the parser did not recognize its layout, or the roaster did not disclose them. They remain unknown.

Roast levels use roasters' own labels and are not calibrated across companies. Blend includes disclosed community/regional lots and field blends; a single geographic origin can pool multiple producers. Several varieties alone do not establish that separate lots were blended. **Multiple varieties?** filters cultivar mixtures independently. Tooltips retain roast labels and blend evidence.

When a cultivar in a product title conflicts with the declared variety, the default parser uses the title's cultivar, flags the conflict and retains both claims in the CSV. A source-backed reviewed correction can resolve the disagreement in either direction; the variety tooltip cites the correction.

## Calculator

**How much coffee do I need?** opens when hovering over the **Bag grams** filter inside Roaster filters. Click or tap its **?** button to keep it open; Escape, the close button or clicking outside dismisses it. It multiplies cups/day × grams/cup × shelf-life days. Defaults are **2 cups × 18g × 14 days = 504g**. All inputs are editable. The result is the total coffee budget for the chosen window, split across bags if needed. The window is a preference measured from when brewing starts. **Use this as my bag-size limit** applies the result to the ≤ grams filter.

## Roaster coverage

The on-page coverage table and [coverage CSV](coverage.csv) include both imported catalogues and reviewed discovery leads. Imported roasters and discovery checks on the same domain share one row. **Coverage / status** explains failed fetches or unsupported storefronts, including Caffè Amouri, Rare Bird and Foundation Coffee. These rows do not imply that priced offers were imported. A dash means a catalogue count is unavailable; zero means an imported catalogue was checked and that count was zero.

**Last checked** includes recorded catalogue or discovery checks. **Catalog fetched** remains the original successful catalogue fetch date. Product-page and country-coverage ratios describe the imported catalogue, and the excluded-listing count covers known non-current or inaccessible listings. These counts describe the full imported catalogue rather than the currently filtered coffee table.

[Roast Local](https://www.roastlocal.com/states) is a discovery resource, not a price or freshness authority. Directory listings are leads; only directly fetched roaster offers enter the price comparison.

[CoffeeBeaned's US directory](https://coffeebeaned.com/coffee-roaster-list/) is also imported across its published state lists, including DC. The collector checks pagination totals and retains every listing's name, state, website and map link. Shared websites are checked once, with all published names retained in the source records. Ads and the separate closed/down-site list are excluded.

The December 16, 2026 import collected 2,731 active listings across all 51 state/DC pages, representing 2,413 websites. CoffeeBeaned's [West Virginia page](https://coffeebeaned.com/coffee-roaster-list/us-wv/) explicitly returned no results; that is a directory limitation, not a claim that the state has no roasters.

Directory imports check new websites through the supported storefront adapters. This first pass uses catalogue descriptions and skips optional product-page enrichment; missing details stay unknown. Failed and unsupported websites remain in coverage with the recorded reason. Directory states can fill missing roaster states with a source reference; cities and bean origins are never guessed from them. Existing corrections and catalogue dates are retained. Run `../coffee/coffee import-directory` from the site repository to repeat the import; the sibling README documents cached resumes and retries.

The December 16 follow-up checked the roasters in [Roast magazine's award list](https://roastmag.squarespace.com/roasteroftheyear). US additions include Driftaway, Kafiex, Bridge City and Metropolis. Peerless and Crimson Cup passed fresh checks; Portola, Coda and Higher Ground remain discovery leads with updated failure reasons. Huckleberry's older snapshot marked every variant unavailable; a fresh fetch restored its available offers. Canadian, UK and other foreign stores checked earlier are excluded under the US-only scope.

Wonderstate Coffee and Taylor Lane use their current names. Previous-name aliases preserve dated observations, reviewed corrections and saved roaster-filter links. Original source names and links remain recorded.

## Nearby roasters

Distances are straight-line estimates to published storefront coordinates or approximate roaster city centers, rather than driving distances or café locations. Nearby results cover only imported roasters with coordinates and matching offers, not every local business. Unknown coordinates are excluded only while radius filtering is enabled. Roaster state/region and city have separate filters from bean origins.

City and postal searches use [Open-Meteo](https://open-meteo.com/en/docs/geocoding-api) / [GeoNames](https://www.geonames.org/). Device location is optional. Distances are calculated in the browser. Location and radius are omitted from shared view links.

## Extraction and corrections

Routine extraction, normalization, price calculation and refresh summaries use deterministic scripts in the sibling `coffee` repository with no runtime LLM calls. Optional `--review` creates diagnostics and an agent review packet; it does not automatically edit data. Source-backed metadata and location corrections can be recorded explicitly. Missing details are not guessed.

Varietal fields stop at adjacent metadata headings. Elevations, crop years, certifications, bag sizes and placeholders such as “Varies” become unknown. Actual identifiers such as USDA 762, SL28 and 74110 remain valid. Processes exclude ratings, roast instructions and adjacent fields; `process_source` retains the declaration in the CSV and process tooltip. Explicit non-coffee product categories are excluded. Roaster cities normalize case and punctuation, and ZIP codes never serve as country codes. Copper Horse remains Ithaca, New York, US, with postal code 14850.

Run `../coffee/coffee audit` to report farm missingness by unique coffee and bag offer, audit exported farm values, and audit every exported option and view example source links for failures. Exports run this audit before replacing public data. Reports are saved in the sibling repository under `reports/metadata-audit/`.

From the site repository, run `../coffee/coffee triage` to inspect saved catalogue inconsistencies. Use `note` or `ignore` to retain review decisions, or `fix` with an issue ID and source URL to save a correction. Notes are optional for corrections; the edited fields are recorded automatically. Future imports and weekly exports reuse it. Product corrections match the exact URL and reviewed source values; changed titles or values return for review. Prices and weights require a parser fix. The sibling repository's README documents the full workflow.


Process group is the primary column and filter. Raw normalized processing descriptions remain available as **Process detail** under Show additional data, with source wording in tooltips and exports. The country vocabulary covers all 249 ISO country/territory codes and their names; the dropdown shows only origins present after the other active filters, not every supported country. Origin matching prefers explicitly disclosed origin over an ambiguous locality name.


## Coverage queue and Loffee Labs discovery

Coverage shows sortable **Roaster, Available beans, Pages checked, Missing listings and Date fetched** columns. Work remaining prioritizes failed fetches, missing catalogs/adapters, known gaps and unchecked pages. Available beans counts distinct coffees, not bag-size variants. Missing listings counts eligible available URLs seen in fetched catalogs but absent from the table; unknown/unseen listings cannot be counted and are not shown as zero. Errors and remaining tasks appear beneath roaster names.

[Loﬀee Labs' US roaster directory](https://loffeelabs.com/bean-base/search?f1=AND%3Aroaster-country%3AUSA) provides discovery leads, with prices/stock obtained directly from each storefront. The sibling coffee repository's `./coffee import-loffee` collects and checks missing stores; unsupported or failed stores stay in the queue with actual failure reasons.

Selecting a missing-data requirement also selects and shows its table column. Hiding that additional column clears its requirement. The result line combines matching-offer counts with completeness and the main missing fields.

Coverage headers control sorting directly. Optional coverage filters select roasters with known missing listings, roasters needing attention, and catalog fetch dates on/after or on/before chosen UTC dates. Unknown dates are excluded while a date filter is active. Reset coverage clears these filters and returns to Work remaining order. The on-page Latest refresh summary is omitted; subscription links remain available.
