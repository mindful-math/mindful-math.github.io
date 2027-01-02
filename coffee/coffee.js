/* Static source data; no API keys or third-party table dependency. */
"use strict";

const CoffeeTable = (() => {
  function decodeOffers(data) {
    if (Array.isArray(data.offers)) return data.offers;
    if (data.schema_version !== 4 || !Number.isSafeInteger(data.offer_count) || data.offer_count < 0 ||
        !data.offer_columns || typeof data.offer_columns !== 'object') throw new Error('Unsupported catalogue data format');
    const rows = Array.from({length:data.offer_count}, () => ({}));
    for (const [field, column] of Object.entries(data.offer_columns)) {
      if (!Array.isArray(column.values) || !Array.isArray(column.indices) || column.indices.length !== rows.length)
        throw new Error(`Invalid catalogue column: ${field}`);
      column.indices.forEach((index, row) => {
        if (!Number.isSafeInteger(index) || index < -1 || index >= column.values.length)
          throw new Error(`Invalid catalogue value index: ${field}`);
        if (index !== -1) rows[row][field] = column.values[index];
      });
    }
    return rows;
  }
  const numeric = new Set(["bag_price", "bag_quantity_g", "price_per_250g", "distance_km"]);
  const unknown = "Unknown";
  const label = value => value || unknown;
  const required = ['roaster', 'roaster_location', 'coffee', 'date_fetched', 'bag_price', 'bag_quantity_g',
    'price_per_250g', 'origin_country', 'origin_city', 'origin_region', 'origin_farm', 'varietal', 'process', 'roast_level', 'blend'];
  const missingModes = {all:[], comparison:['bag_price','bag_quantity_g','price_per_250g'],
    metadata:['origin_country','varietal','process_group'], complete:required};
  const requiredFields = (mode, displayed = required) => mode === 'complete' ? displayed.filter(key => key !== 'distance_km') : missingModes[mode] || [];
  const defaultColumns = Object.freeze(['roaster','coffee','origin_country','varietal','process_group','price_per_250g','roaster_region']);
  const additionalColumns = Object.freeze([
    ['origin_farm','Farm'],
    ['roast_level','Roast level'], ['origin_city','Origin city'], ['bag_price','Bag price'],
    ['bag_quantity_g','Bag grams'], ['roaster_location','Roaster location'], ['distance_km','Distance'],
    ['date_fetched','Date fetched'], ['harvest','Harvest'], ['origin_region','Region / locality'],
    ['blend','Blend?'], ['process','Process detail'], ['multiple_varieties','Multiple varieties?'],
    ['coffee_type','Coffee type'],
    ['roaster_city','Roaster city'],
  ]);
  const visibleColumns = selected => [
    ...defaultColumns.flatMap(key => key === 'roaster_region' && selected.has('origin_farm') ? ['origin_farm', key] : [key]),
    ...additionalColumns.map(([key]) => key).filter(key => key !== 'origin_farm' && selected.has(key)),
  ];
  const defaults = Object.freeze({unknownMode:'metadata', weightOp:'any', weightG:'500'});
  function savedFilters(params) {
    return {
      unknownMode: Object.hasOwn(missingModes, params.get('missing')) ? params.get('missing') :
        params.has('hide_unknowns') ? (params.get('hide_unknowns') === '1' ? 'complete' : 'all') : defaults.unknownMode,
      weightOp: ['any','eq','lt','lte','gt','gte'].includes(params.get('weight_op')) ? params.get('weight_op') : defaults.weightOp,
      weightG: params.has('weight_g') ? params.get('weight_g') : defaults.weightG,
    };
  }
  function savedWeightRange(params) {
    const legacy=savedFilters(params), op=legacy.weightOp, grams=legacy.weightG;
    const read=(key,fallback='')=>{
      const value=params.get(key);
      return value==null?fallback:value===''?'':Number.isFinite(Number(value))&&Number(value)>=0?value:fallback;
    };
    if(params.has('weight_range'))return {weightEnabled:params.get('weight_range')==='1',
      weightMin:read('weight_min'),weightMax:read('weight_max','500'),weightOp:'any',weightG:grams};
    return {weightEnabled:op!=='any',weightMin:['eq','gt','gte'].includes(op)?grams:'',
      weightMax:['eq','lt','lte'].includes(op)?grams:op==='any'?'500':'',weightOp:op,weightG:grams};
  }
  function savedRequiredFields(params, displayed = defaultColumns) {
    try {
      const fields = JSON.parse(params.get('required'));
      if (Array.isArray(fields)) {
        const allowed = new Set([...defaultColumns, ...additionalColumns.map(([key]) => key)]);
        return [...new Set(fields.filter(key => allowed.has(key)))];
      }
    } catch (_) { /* Fall back to older saved views. */ }
    return [...requiredFields(savedFilters(params).unknownMode, displayed)];
  }
  function missingField(row, key, state) {
    return key === 'distance_km'
      ? distanceKm(state.nearLat, state.nearLon, row.roaster_latitude, row.roaster_longitude) == null
      : hasUnknowns(row, [key]);
  }
  function savedPriceRanges(params) {
    const read = key => {
      const value = params.get(key);
      return value != null && value !== '' && Number.isFinite(Number(value)) && Number(value) >= 0 ? value : '';
    };
    const result = {priceMin:read('price_min'), priceMax:read('price_max'),
      bagPriceMin:read('bag_min'), bagPriceMax:read('bag_max')};
    // Older shared links used one range whose scale depended on a dropdown.
    if (params.get('price_ranges') !== '2' && params.get('price_field') === 'bag_price') {
      result.bagPriceMin = result.bagPriceMin || result.priceMin;
      result.bagPriceMax = result.bagPriceMax || result.priceMax;
      result.priceMin = ''; result.priceMax = '';
    }
    return result;
  }
  // Put ordinary coffee prices within easy reach while preserving the full
  // catalogue range. Numeric inputs still accept any exact dollar amount.
  function pricePosition(value, ceiling, focus) {
    return 1000 * (value / (value + focus)) / (ceiling / (ceiling + focus));
  }
  function positionPrice(position, ceiling, focus) {
    if (position >= 1000) return ceiling;
    const fraction = Math.max(0,position) / 1000 * (ceiling / (ceiling + focus));
    return focus * fraction / (1 - fraction);
  }
  function coverageCompare(a,b,key='triage_priority',direction=1) {
    if(key==='triage_priority')return (a.triage_priority??1)-(b.triage_priority??1)
      || (b.missing_listings??-1)-(a.missing_listings??-1)
      || (b.pages_unchecked??-1)-(a.pages_unchecked??-1)
      || compare(a,b,'catalog_fetched_at') || compare(a,b,'roaster');
    const numeric=new Set(['available_coffees','pages_checked','missing_listings']);
    const x=a[key],y=b[key];
    if(x==null||x==='')return y==null||y===''?0:1;
    if(y==null||y==='')return -1;
    if(numeric.has(key))return (Number(x)-Number(y))*direction || compare(a,b,'roaster');
    if(key==='catalog_fetched_at')return (Date.parse(x)-Date.parse(y))*direction || compare(a,b,'roaster');
    return compare(a,b,key,direction);
  }
  function filterCoverage(rows,filters={}) {
    return rows.filter(row=>{
      if(filters.missingOnly && !(Number(row.missing_listings)>0))return false;
      if(filters.workOnly && (row.triage_priority??1)>=4)return false;
      if(filters.afterDate || filters.beforeDate) {
        const time=Date.parse(row.catalog_fetched_at);
        if(!Number.isFinite(time))return false;
        const date=new Date(time).toISOString().slice(0,10);
        if(filters.afterDate && date<filters.afterDate)return false;
        if(filters.beforeDate && date>filters.beforeDate)return false;
      }
      return true;
    });
  }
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
      const required = state.requiredFields ?? requiredFields(missingMode, state.visibleFields);
      if (required.some(key => missingField(row, key, state))) return false;
      for (const [priceKey, minimum, maximum] of [
          ['price_per_250g', state.priceMin, state.priceMax], ['bag_price', state.bagPriceMin, state.bagPriceMax],
          ['bag_quantity_g', state.weightEnabled?state.weightMin:'',state.weightEnabled?state.weightMax:'']]) {
        for (const [bound, direction] of [[minimum, 1], [maximum, -1]]) {
          if (bound == null || bound === '') continue;
          const value = Number(bound);
          if (!Number.isFinite(value) || value < 0 || !Number.isFinite(row[priceKey]) ||
              (row[priceKey] - value) * direction < 0) return false;
        }
      }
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
      if (state.recent) {
        const age = now - Date.parse(row.date_fetched), recentDays = Number(state.recentDays ?? 7);
        if (!(recentDays > 0 && Number.isFinite(recentDays) && age >= 0 && age <= recentDays * 86400000)) return false;
      }
      if (query && ![row.roaster, row.roaster_location, row.coffee, row.location, row.varietal, row.process, row.process_group, row.roast_level, row.harvest].join(" ")
        .toLocaleLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").includes(query)) return false;
      return Object.entries(state.selected).every(([key, selected]) => values(row,key).some(value => selected.has(value)));
    });
  }
  // An option is available when it matches every condition except its own facet.
  // Compute all facets together so a radius/search change updates every dropdown.
  function facetAvailability(offers, state, now = Date.now()) {
    const keys = Object.keys(state.selected);
    const available = new Map(keys.map(key => [key, new Map()]));
    for (const row of filter(offers, {...state, selected:{}}, now)) {
      const failed = keys.filter(key => !values(row,key).some(value => state.selected[key].has(value)));
      if (failed.length > 1) continue;
      for (const key of failed.length ? failed : keys) {
        const counts = available.get(key);
        for (const value of new Set(values(row,key))) counts.set(value, (counts.get(value) || 0) + 1);
      }
    }
    return available;
  }
  return {compare, filter, label, values, hasUnknowns, distanceKm, requiredFields, restoreSelection, defaults, savedFilters, savedWeightRange, facetAvailability,
    defaultColumns, additionalColumns, visibleColumns, decodeOffers, savedRequiredFields, missingField, savedPriceRanges, pricePosition, positionPrice, coverageCompare, filterCoverage};
})();
if (typeof module !== "undefined") module.exports = CoffeeTable;

if (typeof document !== "undefined") (async () => {
  const $ = id => document.getElementById(id);
  const fields = [["roaster", "Roaster"], ["origin_country", "Country"], ["varietal", "Varietal(s)"], ["process_group", "Process group"],
    ["process", "Process detail"], ["harvest", "Harvest"], ["origin_city", "Origin city"],
    ["origin_region", "Region / locality"], ["origin_farm", "Farm"], ["roast_level", "Roast level"],
    ["blend", "Blend?"], ["multiple_varieties", "Multiple varieties?"], ["coffee_type", "Coffee type"], ["roaster_region", "Roaster state"], ["roaster_city", "Roaster city"]];
  const headers = [...document.querySelectorAll('#coffee-table th[data-key]')];
  const allKeys = headers.map(th => th.dataset.key);
  const basicFacets = new Set(['roaster','origin_country','varietal','process_group','roaster_region']);
  const additional = new Set();
  let keys = [...CoffeeTable.defaultColumns];
  const state = {search: "", currency: "USD", recent: false, recentDays:7, ...CoffeeTable.defaults, radiusEnabled:false,
    priceMin:'', priceMax:'', bagPriceMin:'', bagPriceMax:'', nearLat:null, nearLon:null, radiusKm:null, selected: {}, sort: "price_per_250g", direction: 1, page: 0};
  const facetControls = new Map();
  const pageSize = 50;
  let offers = [];
  const initialParams = new URLSearchParams(location.search);
  function viewParams() {
    const params = new URLSearchParams();
    params.set('weight_op',state.weightOp); params.set('weight_g',String(state.weightG));
    if(state.weightOp==='any') {
      params.set('weight_range',state.weightEnabled?'1':'0');
      if(state.weightMin!=='')params.set('weight_min',state.weightMin);
      if(state.weightMax!=='')params.set('weight_max',state.weightMax);
    }
    if (state.search) params.set("q", state.search);
    if (state.recent) params.set("recent", "1");
    if (state.recentDays !== 7) params.set('recent_days',String(state.recentDays));
    params.set('required', JSON.stringify(state.requiredFields));
    params.set('price_ranges','2');
    if (state.priceMin !== '') params.set('price_min', state.priceMin);
    if (state.priceMax !== '') params.set('price_max', state.priceMax);
    if (state.bagPriceMin !== '') params.set('bag_min', state.bagPriceMin);
    if (state.bagPriceMax !== '') params.set('bag_max', state.bagPriceMax);
    if (state.sort !== 'distance_km') params.set("sort", state.sort);
    params.set("direction", String(state.direction));
    if (additional.size) params.set('columns', JSON.stringify(CoffeeTable.additionalColumns.map(([key])=>key).filter(key=>additional.has(key))));
    for (const [key] of fields) {
      if (state.selected[key].size !== facetControls.get(key).values.length) params.set(key, JSON.stringify([...state.selected[key]]));
    }
    return params;
  }
  const make = (tag, text) => { const el = document.createElement(tag); if (text != null) el.textContent = text; return el; };
  function updateColumns() {
    keys = CoffeeTable.visibleColumns(additional);
    state.visibleFields = keys;
    for (const th of headers) th.hidden = !keys.includes(th.dataset.key);
    $('coffee-table').classList.toggle('has-additional', additional.size > 0);
    for (const [key, control] of facetControls) control.details.hidden = !basicFacets.has(key) && !additional.has(key);
    for (const input of $('additional-fields').querySelectorAll('input')) input.checked = additional.has(input.value);
  }
  let nearTimer, nearController, nearSequence=0;
  function clearNearby() {
    nearSequence++; clearTimeout(nearTimer); nearController?.abort();
    state.nearLat=null; state.nearLon=null;state.nearName='';state.radiusEnabled=false;state.radiusKm=null;
    $('near-search').value='';$('near-radius').value='';$('near-enabled').checked=false;$('near-enabled').disabled=true;
    $('near-results').replaceChildren();
    $('near-status').textContent='Choose a location and enter a radius to enable this filter.';
  }
  function buildAdditionalFields() {
    for (const [key, title] of CoffeeTable.additionalColumns) {
      const label = make('label'), input = make('input');
      input.type = 'checkbox'; input.value = key; input.checked = additional.has(key);
      input.addEventListener('change', () => {
        if (input.checked) additional.add(key);
        else {
          additional.delete(key);
          state.requiredFields=state.requiredFields.filter(field=>field!==key);
          if (key === 'bag_price') {state.bagPriceMin = ''; state.bagPriceMax = '';}
          const control = facetControls.get(key);
          if (control && !basicFacets.has(key)) state.selected[key] = new Set(control.values);
          if (state.sort === key) {state.sort = 'price_per_250g'; state.direction = 1;}
        }
        state.page = 0; render();
      });
      label.append(input, make('span',title)); $('additional-fields').append(label);
    }
  }
  const link = (name, url) => {
    if (!/^https?:\/\//i.test(url || "")) return make("span", name);
    const el = make("a", name); el.href = url; el.target = "_blank"; el.rel = "noopener noreferrer"; return el;
  };
  function buildFacets() {
    $("facets").replaceChildren();
    $('additional-facets').replaceChildren();
    facetControls.clear();
    const sameCurrency = offers.filter(row => row.currency === state.currency);
    for (const [key, title] of fields) {
      const values = [...new Set(sameCurrency.flatMap(row => CoffeeTable.values(row,key)))].sort((a,b) => a.localeCompare(b));
      state.selected[key] = new Set(values);
      const details = make("details"), summary = make("summary", title);
      details.className = "facet";
      const options = make("div"), actions = make("div"), list = make("div");
      options.className = "facet-options"; actions.className = "facet-actions"; list.className = "facet-list";
      const entries = new Map();
      facetControls.set(key, {title, details, summary, values, list, search:null, entries, counts:new Map()});
      for (const [text, checked] of [["Select all", true], ["Deselect all", false]]) {
        const button = make("button", text); button.type = "button";
        button.addEventListener("click", () => {
          // Selecting all restores the unrestricted facet, including options that
          // become available later when another condition is relaxed.
          state.selected[key] = new Set(checked ? values : []);
          state.page = 0; render();
        });
        actions.append(button);
      }
      const search = make("input"); search.type = "search"; search.placeholder = `Find ${title.toLowerCase()}…`;
      search.setAttribute("aria-label", `Find ${title.toLowerCase()} filter options`); search.className = "facet-search";
      facetControls.get(key).search = search;
      search.addEventListener("input", () => paintFacet(key, facetControls.get(key)));
      details.addEventListener("toggle", () => {
        if (details.open) {
          paintFacet(key, facetControls.get(key));
          for (const other of document.querySelectorAll('.facet')) if (other !== details) other.open = false;
        }
      });
      options.append(actions, search, list); details.append(summary, options);
      (basicFacets.has(key) ? $('facets') : $('additional-facets')).append(details);
    }
  }
  function updateFacets() {
    const availability = CoffeeTable.facetAvailability(offers, state);
    for (const [key, control] of facetControls) {
      const counts = availability.get(key), selected = state.selected[key];
      const restricted = selected.size !== control.values.length;
      const selectedAvailable = [...counts.keys()].filter(value => selected.has(value)).length;
      const unavailableSelected = restricted ? [...selected].filter(value => !counts.has(value)).length : 0;
      control.summary.textContent = `${control.title} (${selectedAvailable}/${counts.size})` +
        (unavailableSelected ? ` | ${unavailableSelected} unavailable selected` : '');
      control.summary.title = 'Selected / available options after all other filters. Counts beside options are bag offers.';
      control.counts=counts;
      if (control.details.open) paintFacet(key, control);
    }
  }
  function paintFacet(key, control) {
    const selected=state.selected[key], restricted=selected.size !== control.values.length;
    const query=control.search.value.toLocaleLowerCase();
    const fragment=document.createDocumentFragment();
    for (const value of control.values) {
      const count=control.counts.get(value) || 0;
      const visible=(count || (restricted && selected.has(value))) && value.toLocaleLowerCase().includes(query);
      let entry=control.entries.get(value);
      if (!entry && visible) {
        const label=make('label'),input=make('input'),text=make('span');input.type='checkbox';
        input.addEventListener('change',()=>{
          if(input.checked)state.selected[key].add(value);else state.selected[key].delete(value);
          state.page=0;render();
        });
        label.append(input,text);
        entry={label,input,text};control.entries.set(value,entry);
      }
      if (!entry) continue;
      entry.input.checked=selected.has(value);entry.label.hidden=!visible;
      entry.text.textContent=`${value} (${count})`;
      entry.label.classList.toggle('unavailable',!count);
      entry.label.title=count?`${count} matching bag offers before this facet's selection`:'No offers match the other active filters; uncheck to remove this selection';
      fragment.append(entry.label);
    }
    control.list.replaceChildren(fragment);
  }
  const fieldTitle = key => headers.find(th => th.dataset.key === key)?.textContent.trim() || key;
  function buildRequiredFields() {
    for (const key of allKeys) {
      const label = make('label'), input = make('input');
      input.type = 'checkbox'; input.value = key;
      input.addEventListener('change', () => {
        state.requiredFields = [...$('required-fields').querySelectorAll('input:checked')].map(el => el.value);
        state.page = 0; render();
      });
      label.append(input, make('span', fieldTitle(key))); $('required-fields').append(label);
    }
    for (const [id, fields] of [['require-all', allKeys], ['require-none', []],
        ['require-defaults', CoffeeTable.requiredFields('metadata')]]) {
      $(id).addEventListener('click', () => {state.requiredFields = [...fields]; state.page = 0; render();});
    }
  }
  const numericControls = [
    {prefix:'weight',field:'bag_quantity_g',minKey:'weightMin',maxKey:'weightMax',unit:'g',enabledKey:'weightEnabled'},
    {prefix:'price', field:'price_per_250g', minKey:'priceMin', maxKey:'priceMax'},
    {prefix:'bag-price', field:'bag_price', minKey:'bagPriceMin', maxKey:'bagPriceMax'},
  ];
  const numericScales = new Map();
  function updateNumericControls() {
    $('bag-price-filter').hidden = !additional.has('bag_price');
    for (const {prefix,field,minKey,maxKey,unit,enabledKey} of numericControls) {
      const minimum = state[minKey], maximum = state[maxKey];
      const amount=value=>unit?`${value}${unit}`:`$${value}`;
      $(prefix+'-min').value = minimum; $(prefix+'-max').value = maximum;
      $(prefix+'-sort').value = state.sort === field ? String(state.direction) : 'table';
      if (!numericScales.has(field)) {
        const prices=offers.map(row=>row[field]).filter(value=>Number.isFinite(value) && value>0).sort((a,b)=>a-b);
        numericScales.set(field,{maximum:prices.at(-1)||1, focus:prices[Math.floor(prices.length/2)]||1});
      }
      const {maximum:catalogMax,focus}=numericScales.get(field);
      const ceiling = Math.max(1,Math.ceil(catalogMax),Number(minimum)||0,Number(maximum)||0);
      const low = minimum === '' ? 0 : Math.max(0,Number(minimum));
      const high = maximum === '' ? ceiling : Math.max(0,Number(maximum));
      const lower = $(prefix+'-lower'), upper = $(prefix+'-upper'), range = $(prefix+'-range');
      lower.max = 1000; upper.max = 1000;
      const lowPoint=CoffeeTable.pricePosition(Math.min(low,high),ceiling,focus),highPoint=CoffeeTable.pricePosition(Math.max(low,high),ceiling,focus);
      lower.value=lowPoint;upper.value=highPoint;
      range.dataset.ceiling=ceiling;range.dataset.focus=focus;
      lower.setAttribute('aria-valuemax',String(highPoint)); upper.setAttribute('aria-valuemin',String(lowPoint));
      lower.setAttribute('aria-valuetext',minimum === '' ? 'No minimum' : amount(minimum));
      upper.setAttribute('aria-valuetext',maximum === '' ? 'No maximum' : amount(maximum));
      range.style.setProperty('--lower',`${lowPoint/10}%`);
      range.style.setProperty('--upper',`${highPoint/10}%`);
      lower.style.zIndex = low === ceiling ? '3' : '2';
      $(prefix+'-max').setAttribute('aria-invalid',String(low>high));
    }
  }
  function bindNumericControls() {
    for (const {prefix,field,minKey,maxKey,unit,enabledKey} of numericControls) {
      const activate=()=>{if(enabledKey){state[enabledKey]=true;state.weightOp='any';}};
      $(prefix+'-sort').addEventListener('change', e => {
        if (e.target.value === 'table') return;
        if(field==='bag_quantity_g')additional.add(field);
        state.sort=field; state.direction=Number(e.target.value); state.page=0; render();
      });
      for (const [suffix,key] of [['min',minKey],['max',maxKey]]) {
        $(prefix+'-'+suffix).addEventListener('input',e=>{state[key]=e.target.value;activate();state.page=0;render();});
        $(prefix+'-'+suffix).addEventListener('keydown',e=>{if(e.key==='Enter'){activate();state.page=0;render();}});
      }
      const move = (side,value) => {
        const low=Number(state[minKey])||0,high=state[maxKey]===''?Number($(prefix+'-range').dataset.ceiling):Number(state[maxKey]);
        state[side === 'lower' ? minKey : maxKey]=String(side === 'lower' ? Math.min(value,high) : Math.max(value,low));
        activate();state.page=0;render();
      };
      for (const side of ['lower','upper']) $(prefix+'-'+side).addEventListener('input',e=>{
        const range=$(prefix+'-range');
        move(side,Math.round(CoffeeTable.positionPrice(Number(e.target.value),Number(range.dataset.ceiling),Number(range.dataset.focus))*(unit?10:100))/(unit?10:100));
      });
      // Both native range thumbs share one visual track. Track clicks/drags
      // select the nearer endpoint; keyboard input uses the native controls.
      const range=$(prefix+'-range');let dragSide;
      const pointValue=e=>{
        const box=range.getBoundingClientRect(),position=Math.max(0,Math.min(1,(e.clientX-box.left)/box.width))*1000;
        return Math.round(CoffeeTable.positionPrice(position,Number(range.dataset.ceiling),Number(range.dataset.focus))*(unit?10:100))/(unit?10:100);
      };
      range.addEventListener('pointerdown',e=>{
        if(e.target.tagName==='INPUT')return;
        const value=pointValue(e);
        const position=CoffeeTable.pricePosition(value,Number(range.dataset.ceiling),Number(range.dataset.focus));
        dragSide=Math.abs(position-Number($(prefix+'-lower').value))<=Math.abs(position-Number($(prefix+'-upper').value))?'lower':'upper';
        range.setPointerCapture(e.pointerId);move(dragSide,value);
      });
      range.addEventListener('pointermove',e=>{if(dragSide)move(dragSide,pointValue(e));});
      range.addEventListener('pointerup',()=>{dragSide=undefined;});
      range.addEventListener('pointercancel',()=>{dragSide=undefined;});
    }
  }
  function render() {
    let revealed=false;
    for (const [key] of CoffeeTable.additionalColumns) if (state.requiredFields.includes(key) && !additional.has(key)) {additional.add(key);revealed=true;}
    if(revealed)$('additional-data').open=true;
    updateNumericControls();
    $('required-summary').textContent = `Require known fields (${state.requiredFields.length})`;
    for (const input of $('required-fields').querySelectorAll('input')) input.checked = state.requiredFields.includes(input.value);
    updateColumns();
    updateFacets();
    let rows = CoffeeTable.filter(offers, state);
    if (keys.includes('distance_km') || state.sort === 'distance_km') rows=rows.map(row=>({...row,
      distance_km:CoffeeTable.distanceKm(state.nearLat,state.nearLon,row.roaster_latitude,row.roaster_longitude)}));
    rows.sort((a,b) => CoffeeTable.compare(a,b,state.sort,state.direction)
      || CoffeeTable.compare(a,b,"roaster") || CoffeeTable.compare(a,b,"coffee"));
    const pages = Math.max(1, Math.ceil(rows.length / pageSize)); state.page = Math.min(state.page, pages - 1);
    const fragment = document.createDocumentFragment();
    for (const row of rows.slice(state.page * pageSize, (state.page + 1) * pageSize)) {
      const tr = make("tr");
      for (const key of keys) {
        const td = make("td"), value = row[key]; td.dataset.key = key;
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
          if (key === 'process' || key === 'process_group') td.title = row.process_source || 'No processing method disclosed';
          if (key === 'harvest') td.title = value ? 'Green coffee harvest as published by the roaster; omitted date details remain unknown' : 'No harvest date or window disclosed';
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
    $("count").textContent = `${rows.length.toLocaleString()} matching offers.`;
    if (state.recent) $('count').textContent += state.recentDays>0 && Number.isFinite(state.recentDays)
      ? ` Fetched within ${state.recentDays} days.` : ' Enter a positive fetch age in days.';
    if (state.weightOp !== 'any' && !(Number(state.weightG) > 0)) $('count').textContent='Enter a positive bag weight in grams to apply this comparison.';

    if (state.requiredFields.length > 0) {
      const before=CoffeeTable.filter(offers,{...state,requiredFields:[],unknownMode:'all',hideUnknowns:false});
      const labels={origin_city:'origin city',origin_farm:'farm',origin_region:'region / locality',roast_level:'roast level',
        origin_country:'country',varietal:'varietal',process:'process',blend:'blend status',roaster_location:'roaster location',
        bag_quantity_g:'bag grams',bag_price:'bag price',price_per_250g:'price per 250g',date_fetched:'fetch date'};
      const gaps=state.requiredFields.map(key=>({key,count:before.filter(row=>CoffeeTable.missingField(row,key,state)).length}))
        .filter(x=>x.count).sort((a,b)=>b.count-a.count).slice(0,3);
      $('count').textContent=`${rows.length.toLocaleString()} of ${before.length.toLocaleString()} matching offers have the selected fields. `+
        (gaps.length?'Most often missing: '+gaps.map(x=>`${labels[x.key] || fieldTitle(x.key)} (${x.count.toLocaleString()})`).join(', ')+'.':'');
    }
    if (state.radiusEnabled) $('count').textContent += ' Radius filter is on. Coverage is incomplete; unlocated roasters are excluded.';
    $("page-info").textContent = `Page ${state.page + 1} of ${pages}`;
    $("prev").disabled = state.page === 0; $("next").disabled = state.page === pages - 1;
    document.querySelectorAll("#coffee-table th[data-key]").forEach(th => {
      th.removeAttribute("aria-sort");
      if (th.dataset.key === state.sort) th.setAttribute("aria-sort", state.direction === 1 ? "ascending" : "descending");
    });
    // No email addresses or subscriber details are stored in this URL.
    history.replaceState(null, "", `${location.pathname}?${viewParams()}${location.hash}`);
  }
  try {
    const response = await fetch("data.json", {cache: "no-cache"});
    if (!response.ok) throw new Error("Data unavailable");
    const data = await response.json(); offers = CoffeeTable.decodeOffers(data);
    state.search = initialParams.get("q") || "";
    state.recent = initialParams.get("recent") === "1";
    const savedDays=Number(initialParams.get('recent_days') || 7);
    state.recentDays=Number.isFinite(savedDays) && savedDays>0 ? savedDays : 7;
    $('recent-days').value=state.recentDays;
    Object.assign(state, CoffeeTable.savedFilters(initialParams),CoffeeTable.savedWeightRange(initialParams));


    try {
      const savedColumns = JSON.parse(initialParams.get('columns'));
      if (Array.isArray(savedColumns)) for (const [key] of CoffeeTable.additionalColumns) if (savedColumns.includes(key)) additional.add(key);
    } catch (_) { /* Invalid display settings keep the default columns. */ }
    // Existing saved views reveal the extra fields they actively use.
    for (const [key] of CoffeeTable.additionalColumns) {
      if ((!basicFacets.has(key) && initialParams.has(key)) || initialParams.get('sort') === key) additional.add(key);
    }
    state.requiredFields = CoffeeTable.savedRequiredFields(initialParams, CoffeeTable.visibleColumns(additional));
    Object.assign(state,CoffeeTable.savedPriceRanges(initialParams));
    if (state.bagPriceMin !== '' || state.bagPriceMax !== '') additional.add('bag_price');
    if (allKeys.includes(initialParams.get("sort"))) state.sort = initialParams.get("sort");
    if (initialParams.get("direction") === "-1") state.direction = -1;
    $("search").value = state.search; $("recent").checked = state.recent;
    const coverage=data.coverage || [];let coveragePage=0,coverageSort='triage_priority',coverageDirection=1;
    function renderCoverage() {
      const ordered=CoffeeTable.filterCoverage(coverage,{missingOnly:$('coverage-missing').checked,workOnly:$('coverage-work').checked,
        afterDate:$('coverage-after').value,beforeDate:$('coverage-before').value})
        .sort((a,b)=>CoffeeTable.coverageCompare(a,b,coverageSort,coverageDirection));
      const total=ordered.length;coveragePage=Math.min(coveragePage,Math.max(0,Math.ceil(total/100)-1));
      const fragment=document.createDocumentFragment();
      for(const row of ordered.slice(coveragePage*100,(coveragePage+1)*100)) {
        const tr=make('tr'),roaster=make('td');roaster.append(link(row.roaster,row.roaster_url));
        const note=make('span',row.triage_status || row.coverage_status);note.className='date-note';
        note.title=row.coverage_status || '';roaster.append(note);tr.append(roaster);
        for(const [key,value] of [['available_coffees',row.available_coffees],['pages_checked',row.pages_checked],['missing_listings',row.missing_listings]]) {
          const td=make('td',value==null?'—':Number(value).toLocaleString());td.className='numeric';
          td.title=key==='missing_listings'?'Available coffee URLs seen in the fetched catalog but absent from this table. Unseen listings cannot be counted.':key==='pages_checked'?`${value??'Unknown'} pages checked; ${row.pages_unchecked??'unknown'} available product pages remain unchecked.`:'';
          tr.append(td);
        }
        const date=make('td',row.catalog_fetched_at?row.catalog_fetched_at.slice(0,10):'Not fetched');
        date.title=row.catalog_fetched_at || 'No successful catalog fetch recorded';tr.append(date);fragment.append(tr);
      }
      if(!ordered.length){const tr=make('tr'),td=make('td','No roasters match these filters.');td.colSpan=5;tr.append(td);fragment.append(tr);}
      $('coverage-rows').replaceChildren(fragment);
      $('coverage-page').textContent=`${total?coveragePage*100+1:0}–${Math.min((coveragePage+1)*100,total)} of ${total.toLocaleString()} matching roasters`;
      $('coverage-prev').disabled=coveragePage===0;$('coverage-next').disabled=(coveragePage+1)*100>=total;
      for(const th of document.querySelectorAll('#coverage-table th[data-key]')) {
        th.removeAttribute('aria-sort');
        if(th.dataset.key===coverageSort)th.setAttribute('aria-sort',coverageDirection===1?'ascending':'descending');
      }
    }
    for(const id of ['coverage-missing','coverage-work','coverage-after','coverage-before']) $(id).addEventListener('change',()=>{coveragePage=0;renderCoverage();});
    $('coverage-reset').addEventListener('click',()=>{
      $('coverage-missing').checked=false;$('coverage-work').checked=false;$('coverage-after').value='';$('coverage-before').value='';
      coverageSort='triage_priority';coverageDirection=1;coveragePage=0;renderCoverage();
    });
    for(const th of document.querySelectorAll('#coverage-table th[data-key]')) th.querySelector('button').addEventListener('click',()=>{
      if(coverageSort===th.dataset.key)coverageDirection*=-1;else{coverageSort=th.dataset.key;coverageDirection=1;}
      coveragePage=0;renderCoverage();
    });
    $('coverage-prev').addEventListener('click',()=>{coveragePage--;renderCoverage();});
    $('coverage-next').addEventListener('click',()=>{coveragePage++;renderCoverage();});
    renderCoverage();
    buildAdditionalFields(); buildRequiredFields(); buildFacets();
    if (additional.size) $('additional-data').open = true;
    // Restore explicit selections, including an empty set. New enum values are
    // included only when a facet was saved in its default 'all' state.
    for (const [key] of fields) {
      try {
        const saved = JSON.parse(initialParams.get(key));
        const selected = Array.isArray(saved) ? saved.map(value => value === 'Not disclosed' ? 'Unknown' : value) : saved;
        if (Array.isArray(selected)) {
          const restored=CoffeeTable.restoreSelection(selected,[...state.selected[key]],data.facet_aliases?.[key]);
          state.selected[key] = restored;
        }
      } catch (_) { /* Invalid URL filters keep the complete facet. */ }
    }
    render();
    let searchTimer;
    $("search").addEventListener("input", e => {state.search = e.target.value; state.page = 0; clearTimeout(searchTimer); searchTimer=setTimeout(render,120);});
    $("recent").addEventListener("change", e => {state.recent = e.target.checked; state.page = 0; render();});
    $('recent-days').addEventListener('input', e => {state.recentDays=Number(e.target.value);state.page=0;render();});
    bindNumericControls();
    $('bag-size-control').addEventListener('coffee-weight-range',e=>{
      state.weightEnabled=true;state.weightOp='any';state.weightMin=String(e.detail.min??'');state.weightMax=String(e.detail.max??'');
      state.page=0;render();
    });
    $("reset").addEventListener("click", () => {
      state.search = ""; state.recent = false; state.recentDays=7; $('recent-days').value=7; state.page = 0;
      additional.clear(); $('additional-data').open = false;
      state.sort = 'price_per_250g'; state.direction = 1;
      Object.assign(state, CoffeeTable.defaults);
      state.requiredFields = [...CoffeeTable.requiredFields('metadata')];
      state.priceMin = ''; state.priceMax = ''; state.bagPriceMin = ''; state.bagPriceMax = '';
      clearNearby();
      Object.assign(state,CoffeeTable.savedWeightRange(new URLSearchParams()));
      $("search").value = ""; $("recent").checked = false;
      buildFacets(); render();
    });
    for (const [id, delta] of [["prev", -1], ["next", 1]]) $(id).addEventListener("click", () => {state.page += delta; render();});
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
      radiusChanged();
    }
    $('near-search').addEventListener('input', () => {
      clearTimeout(nearTimer);nearController?.abort();const sequence=++nearSequence;
      state.nearLat=null;state.nearLon=null;state.radiusEnabled=false;$('near-enabled').checked=false;$('near-enabled').disabled=true;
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
    document.querySelectorAll("#coffee-table th[data-key]").forEach(th => th.querySelector("button").addEventListener("click", () => {
      if (state.sort === th.dataset.key) state.direction *= -1; else {state.sort = th.dataset.key; state.direction = 1;}
      state.page = 0; render();
    }));
  } catch (error) {
    $("count").textContent = "The coffee table could not load. Try refreshing or download the CSV.";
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
