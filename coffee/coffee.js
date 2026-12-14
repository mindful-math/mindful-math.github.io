/* Static source data; no analytics, API keys or third-party table dependency. */
"use strict";

const CoffeeTable = (() => {
  const numeric = new Set(["bag_price", "bag_quantity_g", "price_per_250g", "distance_km"]);
  const unknown = "Unknown";
  const label = value => value || unknown;
  const required = ['roaster', 'roaster_location', 'coffee', 'date_fetched', 'bag_price', 'bag_quantity_g',
    'price_per_250g', 'origin_country', 'origin_city', 'origin_region', 'origin_farm', 'varietal', 'process', 'roast_level', 'blend'];
  const missingModes = {all:[], comparison:['bag_price','bag_quantity_g','price_per_250g'],
    metadata:['origin_country','varietal','process'], complete:required};
  const requiredFields = mode => missingModes[mode] || [];
  const facetKey = value => String(value).toLocaleLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').trim();
  function restoreSelection(saved, available, aliases={}) {
    const byKey=new Map(available.map(value=>[facetKey(value),value]));
    return new Set(saved.flatMap(value=>aliases[value] || [value]).map(value=>byKey.get(facetKey(value))).filter(Boolean));
  }
  const hasUnknowns = (row, fields=required) => fields.some(key => row[key] == null || row[key] === '' || /^unknown$|^not disclosed$/i.test(String(row[key])));
  const validCoordinates = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
  function distanceKm(lat1, lon1, lat2, lon2) {
    if (!validCoordinates(lat1, lon1) || !validCoordinates(lat2, lon2)) return null;
    const rad = d => d * Math.PI / 180;
    const a = Math.sin(rad(lat2-lat1)/2)**2 + Math.cos(rad(lat1))*Math.cos(rad(lat2))*Math.sin(rad(lon2-lon1)/2)**2;
    return 6371.0088 * 2 * Math.asin(Math.sqrt(Math.min(1, a)));
  }
  const values = (row, key) => {
    const value = key === 'varietal' ? (row.varietals ?? row.varietal) : key === 'origin_country' ? (row.origin_countries ?? row.origin_country) : key === 'origin_region' ? (row.origin_regions ?? row.origin_region) : row[key];
    return Array.isArray(value) ? (value.length ? value : [unknown]) : [label(value)];
  };
  const compare = (a, b, key, direction = 1) => {
    const x = a[key], y = b[key];
    // Missing facts stay last in either direction.
    if (x == null || x === "") return y == null || y === "" ? 0 : 1;
    if (y == null || y === "") return -1;
    if (numeric.has(key)) return (x - y) * direction;
    if (key === "date_fetched") return (Date.parse(x) - Date.parse(y)) * direction;
    return String(x).localeCompare(String(y), undefined, {numeric: true, sensitivity: "base"}) * direction;
  };
  function filter(offers, state, now = Date.now()) {
    const query = state.search.trim().toLocaleLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
    return offers.filter(row => {
      if (row.currency !== state.currency) return false;
      const missingMode = state.unknownMode || (state.hideUnknowns ? 'complete' : 'all');
      if (hasUnknowns(row, requiredFields(missingMode))) return false;
      if (state.radiusEnabled) {
        const distance = distanceKm(state.nearLat, state.nearLon, row.roaster_latitude, row.roaster_longitude);
        if (distance == null || !(state.radiusKm > 0) || distance > state.radiusKm) return false;
      }
      if (state.weightOp && state.weightOp !== 'any') {
        const weight = row.bag_quantity_g, threshold = Number(state.weightG);
        if (!Number.isFinite(weight) || !(threshold > 0) || !Number.isFinite(threshold)) return false;
        const predicates = {eq: () => Math.round(weight * 10) === Math.round(threshold * 10),
          lt: () => weight < threshold, lte: () => weight <= threshold, gt: () => weight > threshold, gte: () => weight >= threshold};
        if (!predicates[state.weightOp]?.()) return false;
      }
      const age = now - Date.parse(row.date_fetched);
      if (state.recent && !(age >= 0 && age <= 7 * 86400000)) return false;
      if (query && ![row.roaster, row.roaster_location, row.coffee, row.location, row.varietal, row.process, row.roast_level].join(" ")
        .toLocaleLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").includes(query)) return false;
      return Object.entries(state.selected).every(([key, selected]) => values(row,key).some(value => selected.has(value)));
    });
  }
  return {compare, filter, label, values, hasUnknowns, distanceKm, requiredFields, restoreSelection};
})();
if (typeof module !== "undefined") module.exports = CoffeeTable;

if (typeof document !== "undefined") (async () => {
  const $ = id => document.getElementById(id);
  const fields = [["roaster", "Roaster"], ["varietal", "Varietal"], ["process", "Process"],
    ["process_group", "Process group"], ["origin_country", "Country"], ["origin_city", "City"],
    ["origin_region", "Region / locality"], ["origin_farm", "Farm"], ["roast_level", "Roast level"],
    ["blend", "Blend?"], ["multiple_varieties", "Multiple varieties?"], ["coffee_type", "Coffee type"], ["roaster_country", "Roaster country"], ["roaster_region", "Roaster state / region"], ["roaster_city", "Roaster city"]];
  const keys = [...document.querySelectorAll("th[data-key]")].map(th => th.dataset.key);
  const state = {search: "", currency: "USD", recent: false, unknownMode:'all', radiusEnabled:false,
    nearLat:null, nearLon:null, radiusKm:null, weightOp:'any', weightG:'', selected: {}, sort: "price_per_250g", direction: 1, page: 0};
  const pageSize = 50;
  let offers = [];
  const initialParams = new URLSearchParams(location.search);
  function viewParams() {
    const params = new URLSearchParams();
    params.set("currency", state.currency);
    params.set('weight_op',state.weightOp); params.set('weight_g',String(state.weightG));
    if (state.search) params.set("q", state.search);
    if (state.recent) params.set("recent", "1");
    if (state.unknownMode !== 'all') params.set('missing', state.unknownMode);
    if (state.sort !== 'distance_km') params.set("sort", state.sort);
    params.set("direction", String(state.direction));
    for (const [key] of fields) {
      const all = new Set(offers.filter(r => r.currency === state.currency).flatMap(r => CoffeeTable.values(r,key)));
      if (state.selected[key].size !== all.size) params.set(key, JSON.stringify([...state.selected[key]]));
    }
    return params;
  }
  const make = (tag, text) => { const el = document.createElement(tag); if (text != null) el.textContent = text; return el; };
  const link = (name, url) => {
    if (!/^https:\/\//i.test(url || "")) return make("span", name);
    const el = make("a", name); el.href = url; el.target = "_blank"; el.rel = "noopener noreferrer"; return el;
  };
  function buildFacets() {
    $("facets").replaceChildren();
    const sameCurrency = offers.filter(row => row.currency === state.currency);
    for (const [key, title] of fields) {
      const values = [...new Set(sameCurrency.flatMap(row => CoffeeTable.values(row,key)))].sort((a,b) => a.localeCompare(b));
      state.selected[key] = new Set(values);
      const details = make("details"), summary = make("summary", title);
      details.className = "facet";
      const options = make("div"), actions = make("div"), list = make("div");
      options.className = "facet-options"; actions.className = "facet-actions"; list.className = "facet-list";
      const updateLabel = () => { summary.textContent = `${title} (${state.selected[key].size}/${values.length})`; };
      for (const [text, checked] of [["Select all", true], ["Deselect all", false]]) {
        const button = make("button", text); button.type = "button";
        button.addEventListener("click", () => {
          state.selected[key] = new Set(checked ? values : []);
          list.querySelectorAll("input").forEach(input => { input.checked = checked; });
          updateLabel(); state.page = 0; render();
        });
        actions.append(button);
      }
      for (const value of values) {
        const label = make("label"), input = make("input"); input.type = "checkbox"; input.checked = true;
        input.addEventListener("change", () => {
          if (input.checked) state.selected[key].add(value); else state.selected[key].delete(value);
          updateLabel(); state.page = 0; render();
        });
        label.append(input, make("span", value)); list.append(label);
      }
      const search = make("input"); search.type = "search"; search.placeholder = `Find ${title.toLowerCase()}…`;
      search.setAttribute("aria-label", `Find ${title.toLowerCase()} filter options`); search.className = "facet-search";
      search.addEventListener("input", () => {
        const query = search.value.toLocaleLowerCase();
        list.querySelectorAll("label").forEach(el => { el.hidden = !el.textContent.toLocaleLowerCase().includes(query); });
      });
      details.addEventListener("toggle", () => {
        if (details.open) for (const other of $("facets").children) if (other !== details) other.open = false;
      });
      updateLabel(); options.append(actions, search, list); details.append(summary, options); $("facets").append(details);
    }
  }
  function render() {
    const rows = CoffeeTable.filter(offers, state).map(row => ({...row,
      distance_km:CoffeeTable.distanceKm(state.nearLat, state.nearLon, row.roaster_latitude, row.roaster_longitude)})).sort((a,b) => CoffeeTable.compare(a,b,state.sort,state.direction)
      || CoffeeTable.compare(a,b,"roaster") || CoffeeTable.compare(a,b,"coffee"));
    const pages = Math.max(1, Math.ceil(rows.length / pageSize)); state.page = Math.min(state.page, pages - 1);
    const fragment = document.createDocumentFragment();
    for (const row of rows.slice(state.page * pageSize, (state.page + 1) * pageSize)) {
      const tr = make("tr");
      for (const key of keys) {
        const td = make("td"), value = row[key];
        if (key === "roaster" || key === "coffee") td.append(link(value, row[`${key}_url`]));
        else if (key === 'distance_km') {
          td.className = 'numeric';
          td.textContent = value == null ? '—' : (value / ($('near-unit').value === 'mi' ? 1.609344 : 1)).toLocaleString(undefined,{maximumFractionDigits:1});
          td.title = 'Approximate straight-line distance to the published roaster city';
        }
        else if (["bag_price", "price_per_250g", "bag_quantity_g"].includes(key)) {
          td.className = "numeric";
          td.textContent = value == null ? "Unknown" : Number(value).toLocaleString(undefined,
            key === "bag_quantity_g" ? {maximumFractionDigits: 1} : {minimumFractionDigits: 2, maximumFractionDigits: 2});
          if (key === "bag_quantity_g") {
            td.title = `Weight source: ${row.weight_source || "Not recorded"}` + (row.shipping_weight_g ? ` (${row.shipping_weight_g}g shipping weight, unverified)` : ""); td.tabIndex = 0;
            if (row.weight_source === "Shopify grams") td.append(make("small", " *"));
            if (row.bag_label && row.bag_label !== 'Default Title') { const bag = make('span', row.bag_label); bag.className='date-note'; td.append(bag); }
          }
        } else if (key === "date_fetched") {
          const date = new Date(value), age = Date.now() - date.getTime();
          td.textContent = Number.isNaN(date.getTime()) ? "Unknown" : date.toISOString().slice(0, 10);
          td.title = value || "Fetch date unknown";
          const note = make("span", Number.isNaN(date.getTime()) ? "Unknown check date" : age < 0 ? "Future check date" : age > 7 * 86400000 ? "Stale catalog" : `${date.toISOString().slice(11,16)} UTC`);
          note.className = "date-note" + (!(age >= 0 && age <= 7 * 86400000) ? " stale" : ""); td.append(note);
        } else {
          td.textContent = CoffeeTable.label(value);
          if (key.startsWith('origin_')) td.title = `${row.location_source || 'No origin field extracted'}. Page: ${row.page_status || 'Not checked'}`;
          if (key === 'varietal') {
            td.title = row.metadata_review || row.varietal_source || 'No variety extracted';
            if (row.metadata_review) { const warning=make('span','Source conflict · name used');warning.className='date-note metadata-warning';td.append(warning); }
          }
          if (key === 'blend') td.title = [row.blend_kind, row.blend_evidence].filter(Boolean).join(': ');
          if (key === 'roast_level') td.title = row.roast_level_source || 'No roast level extracted; roaster labels are not calibrated across companies';
          if (key === 'roaster_location') td.title = row.roaster_location_accuracy === 'city' ? 'Published roaster city; approximate city-center coordinates' : row.roaster_location_accuracy ? 'Published storefront map coordinates' : 'Published roaster location; coordinates unknown';
        }
        tr.append(td);
      }
      fragment.append(tr);
    }
    if (!rows.length) { const td = make("td", "No coffees match these filters."); td.colSpan = keys.length; const tr = make("tr"); tr.append(td); fragment.append(tr); }
    $("rows").replaceChildren(fragment);
    $("count").textContent = `${rows.length.toLocaleString()} bag offers · ${new Set(rows.map(r => r.roaster)).size} roasters in this catalog · ${state.currency}. * Unverified shipping weight; excluded from normalization.`;
    if (state.weightOp !== 'any' && !(Number(state.weightG) > 0)) $('count').textContent='Enter a positive bag weight in grams to apply this comparison.';
    if (state.unknownMode !== 'all') $('count').textContent += ' Missing-data filter is on.';
    $('missing-summary').textContent='';
    if (state.unknownMode !== 'all') {
      const before=CoffeeTable.filter(offers,{...state,unknownMode:'all',hideUnknowns:false});
      const labels={origin_city:'origin city',origin_farm:'farm',origin_region:'region / locality',roast_level:'roast level',
        origin_country:'country',varietal:'varietal',process:'process',blend:'blend status',roaster_location:'roaster location',
        bag_quantity_g:'bag grams',bag_price:'bag price',price_per_250g:'price per 250g',date_fetched:'fetch date'};
      const gaps=CoffeeTable.requiredFields(state.unknownMode).map(key=>({key,count:before.filter(row=>CoffeeTable.hasUnknowns(row,[key])).length}))
        .filter(x=>x.count).sort((a,b)=>b.count-a.count).slice(0,3);
      $('missing-summary').textContent=`${rows.length.toLocaleString()} of ${before.length.toLocaleString()} otherwise matching offers have the required fields. `+
        (gaps.length?'Most often missing: '+gaps.map(x=>`${labels[x.key] || x.key} (${x.count.toLocaleString()})`).join(', ')+'. ':'')+
        (state.unknownMode==='complete'?'Every-field mode requires city, farm, roast level and blend status too; it may leave no rows.':'');
    }
    if (state.radiusEnabled) $('count').textContent += ' Radius filter is on. Coverage is incomplete; unlocated roasters are excluded.';
    $("page-info").textContent = `Page ${state.page + 1} of ${pages}`;
    $("prev").disabled = state.page === 0; $("next").disabled = state.page === pages - 1;
    document.querySelectorAll("th[data-key]").forEach(th => {
      th.removeAttribute("aria-sort");
      if (th.dataset.key === state.sort) th.setAttribute("aria-sort", state.direction === 1 ? "ascending" : "descending");
    });
    document.querySelectorAll(".currency-label").forEach(el => { el.textContent = state.currency; });
    // No email addresses or subscriber details are stored in this URL.
    history.replaceState(null, "", `${location.pathname}?${viewParams()}${location.hash}`);
  }
  try {
    const response = await fetch("data.json", {cache: "no-cache"});
    if (!response.ok) throw new Error("Data unavailable");
    const data = await response.json(); offers = data.offers;
    const currencies = [...new Set(offers.map(row => row.currency))].sort();
    state.currency = currencies.includes("USD") ? "USD" : currencies[0] || "USD";
    if (currencies.includes(initialParams.get("currency"))) state.currency = initialParams.get("currency");
    state.search = initialParams.get("q") || "";
    state.recent = initialParams.get("recent") === "1";
    state.unknownMode = ['all','comparison','metadata','complete'].includes(initialParams.get('missing')) ? initialParams.get('missing') : initialParams.get('hide_unknowns')==='1' ? 'complete' : 'all';
    $('missing-mode').value=state.unknownMode;
    if (['any','eq','lt','lte','gt','gte'].includes(initialParams.get('weight_op'))) state.weightOp = initialParams.get('weight_op');
    if (initialParams.has('weight_g')) state.weightG = initialParams.get('weight_g');
    $('weight-op').value=state.weightOp; $('weight-g').value=state.weightG; $('weight-g').disabled=state.weightOp==='any';
    if (keys.includes(initialParams.get("sort"))) state.sort = initialParams.get("sort");
    if (initialParams.get("direction") === "-1") state.direction = -1;
    $("search").value = state.search; $("recent").checked = state.recent;
    for (const currency of currencies) { const option = make("option", currency); option.value = currency; $("currency").append(option); }
    $("currency").value = state.currency;
    const dates = offers.map(r => Date.parse(r.date_fetched)).filter(Number.isFinite);
    $("freshness").textContent = dates.length ? `Latest catalog fetch: ${new Date(Math.max(...dates)).toISOString().replace("T", " ").slice(0,19)} UTC. Each row carries its own fetch date.` : "Catalog fetch dates unknown.";
    const failures = data.statuses.filter(s => s.status === "failed");
    $("coverage").append(make("p", `${data.statuses.filter(s => s.status === "ok").length} stores fetched in this run; ${failures.length} failed. Stores not fetched retain older dated offers, when available.`));
    if (failures.length) { const list = make("ul"); failures.forEach(s => list.append(make("li", `${s.roaster}: ${s.error || "Fetch failed"}`))); $("coverage").append(list); }
    for (const row of data.coverage || []) {
      const tr=make('tr'), roaster=make('td'); roaster.append(link(row.roaster,row.roaster_url)); tr.append(roaster);
      for (const value of [row.catalog_fetched_at || 'Never verified',`${row.pages_checked}/${row.available_coffees}`,row.available_offers,`${row.country_known_offers}/${row.available_offers}`,row.excluded_coffees ?? 0]) tr.append(make('td',value));
      $('coverage-rows').append(tr);
    }
    for (const row of data.discovery || []) {
      const li=make('li');li.append(link(row.name,row.url),document.createTextNode(` — ${row.adapter_status}. Checked ${row.checked_at?.slice(0,10) || 'unknown date'}.`));
      $('discovery-checks').append(li);
    }
    $('coverage').append(make('p','Unknown origin fields can mean a page was not checked, a layout was not parsed, or the source did not publish the detail. Cities use explicit labels or recognized farm/city/state/country addresses; ambiguous localities are not guessed.'));
    $("update-summary").textContent = data.summary.title + (data.summary.baseline ? ". Future refreshes will identify new listings against this baseline." : ".");
    for (const row of data.summary.new_coffees.slice(0, 15)) {
      const li = make("li"); li.append(link(`${row.roaster} — ${row.coffee}`, row.coffee_url));
      const details = [row.varietal, row.process].filter(Boolean).join(" · "); if (details) li.append(document.createTextNode(` — ${details}`)); $("new-coffees").append(li);
    }
    if (data.summary.new_coffees.length > 15) $("new-coffees").append(make("li", "See the table for more additions."));
    buildFacets();
    // Restore explicit selections, including an empty set. New enum values are
    // included only when a facet was saved in its default 'all' state.
    for (const [key] of fields) {
      try {
        const saved = JSON.parse(initialParams.get(key));
        const selected = Array.isArray(saved) ? saved.map(value => value === 'Not disclosed' ? 'Unknown' : value) : saved;
        if (Array.isArray(selected)) {
          const restored=CoffeeTable.restoreSelection(selected,[...state.selected[key]],data.facet_aliases?.[key]);
          const facet = [...$("facets").children][fields.findIndex(([field]) => field === key)];
          facet.querySelectorAll("label").forEach(el => {
            const input = el.querySelector("input"), value = el.querySelector("span").textContent;
            input.checked = restored.has(value);
            if (!input.checked) state.selected[key].delete(value);
          });
          facet.querySelector("summary").textContent = `${fields.find(([field]) => field === key)[1]} (${state.selected[key].size}/${facet.querySelectorAll('input[type="checkbox"]').length})`;
        }
      } catch (_) { /* Invalid URL filters keep the complete facet. */ }
    }
    render();
    $("search").addEventListener("input", e => {state.search = e.target.value; state.page = 0; render();});
    $("recent").addEventListener("change", e => {state.recent = e.target.checked; state.page = 0; render();});
    $('missing-mode').addEventListener('change', e => {state.unknownMode=e.target.value;state.page=0;render();});
    $('weight-op').addEventListener('change', e => {state.weightOp=e.target.value; $('weight-g').disabled=state.weightOp==='any'; state.page=0;render();});
    $('weight-g').addEventListener('input', e => {state.weightG=e.target.value;state.page=0;render();});
    $("currency").addEventListener("change", e => {state.currency = e.target.value; state.page = 0; buildFacets(); render();});
    $("reset").addEventListener("click", () => {
      state.search = ""; state.recent = false; state.page = 0;
      state.unknownMode='all';$('missing-mode').value='all';
      clearNearby();
      state.weightOp='any';state.weightG='';$('weight-op').value='any';$('weight-g').value='';$('weight-g').disabled=true;
      state.currency = currencies.includes("USD") ? "USD" : currencies[0] || "USD";
      $("search").value = ""; $("recent").checked = false; $("currency").value = state.currency;
      buildFacets(); render();
    });
    $("copy-view").addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(location.href); $("copy-view").textContent = "Link copied"; }
      catch (_) { $("copy-view").textContent = "Copy the link from your address bar"; }
    });
    for (const [id, delta] of [["prev", -1], ["next", 1]]) $(id).addEventListener("click", () => {state.page += delta; render();});
    let nearTimer, nearController, nearSequence=0;
    function clearNearby() {
      nearSequence++; clearTimeout(nearTimer); nearController?.abort();
      state.nearLat=null; state.nearLon=null;state.nearName='';state.radiusEnabled=false;state.radiusKm=null;
      $('near-search').value='';$('near-radius').value='';$('near-enabled').checked=false;$('near-enabled').disabled=true;
      $('near-results').replaceChildren();$('near-pin').hidden=true;
      $('near-status').textContent='Choose a location and enter a radius to enable this filter.';
    }
    function radiusChanged() {
      const value=Number($('near-radius').value);
      state.radiusKm=Number.isFinite(value) && value>0 ? value * ($('near-unit').value==='mi' ? 1.609344 : 1) : null;
      $('near-enabled').disabled=state.nearLat==null || state.radiusKm==null;
      if ($('near-enabled').disabled) $('near-enabled').checked=false;
      state.radiusEnabled=$('near-enabled').checked;state.page=0;
      if(state.nearLat!=null)$('near-status').textContent=`📍 ${state.nearName} (${state.nearLat.toFixed(3)}, ${state.nearLon.toFixed(3)}). ` +
        (state.radiusEnabled ? `Filtering within ${$('near-radius').value} ${$('near-unit').value==='mi'?'miles':'km'}.` : 'Radius filter is off. Enter a radius and enable it to filter.');
      document.querySelectorAll('.distance-unit').forEach(el=>{el.textContent=$('near-unit').value==='mi'?'miles':'km';});
      render();
    }
    function chooseLocation(lat, lon, name) {
      state.nearLat=lat;state.nearLon=lon;state.nearName=name;$('near-search').value=name;$('near-results').replaceChildren();
      $('near-status').textContent=`📍 ${name} (${lat.toFixed(3)}, ${lon.toFixed(3)}). Enter a radius and enable the filter.`;
      $('near-pin').href=`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=11/${lat}/${lon}`;$('near-pin').hidden=false;
      radiusChanged();
    }
    $('near-search').addEventListener('input', () => {
      clearTimeout(nearTimer);nearController?.abort();const sequence=++nearSequence;
      state.nearLat=null;state.nearLon=null;state.radiusEnabled=false;$('near-enabled').checked=false;$('near-enabled').disabled=true;$('near-pin').hidden=true;
      $('near-results').replaceChildren();render();
      const query=$('near-search').value.trim();
      if(query.length<2){$('near-status').textContent='Type at least two characters to find a city or postal code.';return;}
      nearTimer=setTimeout(async()=>{
        nearController=new AbortController();$('near-status').textContent='Finding locations…';
        try {
          const params=new URLSearchParams({name:query,count:'5',language:'en',format:'json'});
          const response=await fetch(`https://geocoding-api.open-meteo.com/v1/search?${params}`,{signal:nearController.signal});
          if(!response.ok)throw new Error('Location search unavailable');
          const payload=await response.json();if(sequence!==nearSequence)return;
          const results=(payload.results || []).filter(r=>Number.isFinite(r.latitude)&&Number.isFinite(r.longitude)&&r.feature_code?.startsWith('PPL'));
          $('near-status').textContent=results.length?'Select a matching location.':'No matching location found. Try City, State or City, Country.';
          for(const result of results){
            const name=[result.name,result.admin1,result.country].filter(Boolean).join(', ');
            const li=make('li'),button=make('button',name);button.type='button';
            button.addEventListener('click',()=>chooseLocation(result.latitude,result.longitude,name));li.append(button);$('near-results').append(li);
          }
        }catch(error){if(error.name!=='AbortError' && sequence===nearSequence)$('near-status').textContent='Location search is unavailable. Try again or use your device location.';}
      },400);
    });
    $('near-radius').addEventListener('input',radiusChanged);$('near-unit').addEventListener('change',radiusChanged);$('near-enabled').addEventListener('change',radiusChanged);
    $('use-location').addEventListener('click',()=>{
      if(!navigator.geolocation){$('near-status').textContent='Device location is unavailable. Search for a city instead.';return;}
      const sequence=++nearSequence;clearTimeout(nearTimer);nearController?.abort();
      $('near-results').replaceChildren();$('near-status').textContent='Requesting device location…';
      navigator.geolocation.getCurrentPosition(position=>{
        if(sequence===nearSequence)chooseLocation(position.coords.latitude,position.coords.longitude,'Your device location');
      },()=>{if(sequence===nearSequence)$('near-status').textContent='Device location was unavailable or declined. Search for a city instead.';},{enableHighAccuracy:false,timeout:10000,maximumAge:300000});
    });
    document.querySelectorAll("th[data-key]").forEach(th => th.querySelector("button").addEventListener("click", () => {
      if (state.sort === th.dataset.key) state.direction *= -1; else {state.sort = th.dataset.key; state.direction = 1;}
      state.page = 0; render();
    }));
  } catch (error) {
    $("count").textContent = "The coffee table could not load. Try refreshing or download the CSV.";
    $("freshness").textContent = "Catalog data unavailable.";
    console.error(error);
  }
  try {
    const response = await fetch('config.json', {cache:'no-cache'});
    if (response.ok) {
      const config = await response.json();
      if (/^[a-z0-9_.+-]+@[a-z0-9.-]+$/i.test(config.subscribe_email || '')) {
        $('subscribe-link').href = `mailto:${config.subscribe_email}`;
        $('subscribe-address').textContent = config.subscribe_email;
      }
      if (/^https:\/\//i.test(config.signup_url || '')) $('group-link').href = config.signup_url;
    }
  } catch (_) { /* The static signup links remain available. */ }
})();
