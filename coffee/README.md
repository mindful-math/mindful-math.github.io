# Sources and comparison notes

The catalogue compares disclosed bag prices and sizes from roasters' own storefronts. Prices exclude shipping, tax, subscriptions and discount codes. Cost does not establish cup quality.

## Offers, weights and dates

Each row is one distinct available bag price and size. Duplicate grind options are collapsed; case packs and multipacks are excluded. Prices are normalized to 250g using the labeled net coffee weight. Unverified Shopify shipping weights are retained separately and never used for bag size or normalized price. Hover or focus a bag weight to see its source. Unknown weights have no normalized price.

Original currencies remain separate; no exchange rates are assumed. Each row retains its original catalogue fetch time in UTC. A successful fetch does not guarantee current inventory. Failed stores retain their last successfully fetched catalogue, and older rows are marked stale.

## Filters and origin metadata

The page defaults to USD, bags at most 500g, and known country, varietal and process. Reset restores these defaults. Choose **Any size** and **Show all rows** to include other sizes and unknown metadata. Saved view links preserve explicit choices. **Require every displayed field** also needs city, farm, roast level and blend status, excluding distance, so it can leave no results. The live missing-field summary explains which fields are absent.

Dropdowns show selected / available options after all other active filters. Counts beside individual options are bag offers. Selections survive when another filter temporarily removes their matches. Mixed varieties match any selected component: Pink Bourbon / Caturra appears for either variety.

Country, city, region/locality and farm describe bean origin, separately from the roaster's location. Cities require explicit labels or recognized farm/city/state/country address structure. Ambiguous localities remain under region/locality. Missing details can mean a product page was not checked, the parser did not recognize its layout, or the roaster did not disclose them. They remain unknown.

Roast levels use roasters' own labels and are not calibrated across companies. Blend includes disclosed community/regional lots and field blends; a single geographic origin can pool multiple producers. Several varieties alone do not establish that separate lots were blended. **Multiple varieties?** filters cultivar mixtures independently. Tooltips retain roast labels and blend evidence.

When a cultivar in a product title conflicts with the declared variety, the default parser uses the title's cultivar, flags the conflict and retains both claims in the CSV. A source-backed reviewed correction can resolve the disagreement in either direction; the variety tooltip cites the correction.

## Calculator

**How much coffee do I need?** appears near the top. It multiplies cups/day × grams/cup × shelf-life days. Defaults are **2 cups × 18g × 14 days = 504g**. All inputs are editable. The result is the total coffee budget for the chosen window, split across bags if needed. The window is a preference measured from when brewing starts. **Use this as my bag-size limit** applies the result to the ≤ grams filter.

## Roaster coverage

The on-page coverage table and [coverage CSV](coverage.csv) include both imported catalogues and reviewed discovery leads. Imported roasters and discovery checks on the same domain share one row. **Coverage / status** explains failed fetches or unsupported storefronts, including Caffè Amouri, Rare Bird and Foundation Coffee. These rows do not imply that priced offers were imported. A dash means a catalogue count is unavailable; zero means an imported catalogue was checked and that count was zero.

**Last checked** includes recorded catalogue or discovery checks. **Catalog fetched** remains the original successful catalogue fetch date. Product-page and country-coverage ratios describe the imported catalogue, and the excluded-listing count covers known non-current or inaccessible listings. These counts describe the full imported catalogue rather than the currently filtered coffee table.

[Roast Local](https://www.roastlocal.com/states) is a discovery resource, not a price or freshness authority. Directory listings are leads; only directly fetched roaster offers enter the price comparison.

## Nearby roasters

Distances are straight-line estimates to published storefront coordinates or approximate roaster city centers, rather than driving distances or café locations. Nearby results cover only imported roasters with coordinates and matching offers, not every local business. Unknown coordinates are excluded only while radius filtering is enabled. Roaster country, state/region and city have separate filters from bean origins.

City and postal searches use [Open-Meteo](https://open-meteo.com/en/docs/geocoding-api) / [GeoNames](https://www.geonames.org/). Device location is optional. Distances are calculated in the browser. Location and radius are omitted from shared view links.

## Extraction and corrections

Routine extraction, normalization, price calculation and refresh summaries use deterministic scripts in the sibling `coffee` repository with no runtime LLM calls. Optional `--review` creates diagnostics and an agent review packet; it does not automatically edit data. Source-backed metadata and location corrections can be recorded explicitly. Missing details are not guessed.

From the site repository, run `../coffee/triage` to inspect saved catalogue inconsistencies. Use `note` or `ignore` to retain review decisions, or `fix` with an issue ID and source URL to save a correction. Notes are optional for corrections; the edited fields are recorded automatically. Future imports and weekly exports reuse it. Product corrections match the exact URL and reviewed source values; changed titles or values return for review. Prices and weights require a parser fix. The sibling repository's README documents the full workflow.
