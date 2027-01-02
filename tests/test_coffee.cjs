const {test} = require('node:test');
const assert = require('node:assert/strict');
const {compare, filter, hasUnknowns, distanceKm, restoreSelection, defaults, savedFilters, facetAvailability, values, defaultColumns, visibleColumns} = require('../coffee/coffee.js');
const rows = [
  {roaster:'A', coffee:'El Diviso', currency:'USD', bag_price:100, price_per_250g:10, varietal:'Pink Bourbon', process:'Honey',process_group:'Honey', location:'Colombia', date_fetched:'2026-12-13T12:00:00Z'},
  {roaster:'B', coffee:'Gesha', currency:'USD', bag_price:20, price_per_250g:null, varietal:'Gesha', process:'Washed',process_group:'Washed', date_fetched:'2026-11-01T12:00:00Z'},
  {roaster:'C', coffee:'Coffee', currency:'CAD', bag_price:1, price_per_250g:1, varietal:'Pink Bourbon', process:'Honey',process_group:'Honey'},
];
test('dictionary catalogue decoding preserves values and accepts legacy data', () => {
  const {decodeOffers} = require('../coffee/coffee.js');
  const payload = {schema_version:4,offer_count:3,offer_columns:{
    roaster:{values:['Café','Other'],indices:[0,0,1]},
    value:{values:[null,true,1],indices:[0,1,2]},
    varietals:{values:[['SL28','Batian'],[]],indices:[0,1,-1]},
  }};
  const expected = [{roaster:'Café',value:null,varietals:['SL28','Batian']},
    {roaster:'Café',value:true,varietals:[]},{roaster:'Other',value:1}];
  assert.deepEqual(decodeOffers(payload),expected);
  assert.deepEqual(decodeOffers({offers:expected}),expected);
  assert.deepEqual(decodeOffers({schema_version:4,offer_count:0,offer_columns:{}}),[]);
  assert.throws(()=>decodeOffers({...payload,offer_count:2}),/Invalid catalogue column/);
  assert.throws(()=>decodeOffers({...payload,offer_columns:{value:{values:[],indices:[0,0,0]}}}),/Invalid catalogue value index/);
});
test('farm is optional and extra columns follow a stable order', () => {
  assert.deepEqual(visibleColumns(new Set()), ['roaster','coffee','origin_country','varietal','process_group','price_per_250g','roaster_region']);
  assert.deepEqual(visibleColumns(new Set(['origin_farm','roast_level','invalid'])), ['roaster','coffee','origin_country','varietal','process_group','price_per_250g','origin_farm','roaster_region','roast_level']);
});
test('complete mode requires only displayed fields while metadata defaults remain active', () => {
  const row = {origin_farm:'El Diviso',roaster:'A',roaster_region:'New York',coffee:'Coffee',currency:'USD',origin_country:'Brazil',varietal:'Bourbon',process:'Natural',process_group:'Natural',price_per_250g:20};
  const state = {currency:'USD',search:'',selected:{},unknownMode:'complete',visibleFields:visibleColumns(new Set(['distance_km']))};
  assert.equal(filter([row],state).length,1);
  state.visibleFields = visibleColumns(new Set(['origin_city']));
  assert.equal(filter([row],state).length,0);
  assert.equal(filter([{...row,origin_city:'Pitalito'}],state).length,1);
  state.unknownMode = 'metadata';
  assert.equal(filter([row],state).length,1);
  assert.equal(filter([{...row,process_group:'Unknown'}],state).length,0);
});
test('harvest is optional, searchable and filterable at its published precision', () => {
  const offers = ['March 2025','2025','March',''].map(harvest => ({currency:'USD',harvest}));
  assert.ok(!visibleColumns(new Set()).includes('harvest'));
  assert.ok(visibleColumns(new Set(['harvest'])).includes('harvest'));
  const state = {currency:'USD',search:'',selected:{harvest:new Set(['March 2025'])}};
  assert.deepEqual(filter(offers,state).map(row=>row.harvest), ['March 2025']);
  state.selected={}; state.search='March 2025';
  assert.deepEqual(filter(offers,state).map(row=>row.harvest), ['March 2025']);
  state.search=''; state.selected={harvest:new Set(['Unknown'])};
  assert.deepEqual(filter(offers,state).map(row=>row.harvest), ['']);
});
test('prices sort numerically and unknown normalized prices stay last both ways', () => {
  assert.equal([...rows].sort((a,b) => compare(a,b,'bag_price'))[0].bag_price, 1);
  for (const direction of [1,-1]) assert.equal([...rows].sort((a,b) => compare(a,b,'price_per_250g',direction)).at(-1).roaster, 'B');
});
test('filters combine currency, search, date and independently selected enums', () => {
  const state = {currency:'USD', search:'COLOMBIA', recent:true, selected:{varietal:new Set(['Pink Bourbon']), process:new Set(['Honey'])}};
  assert.equal(filter(rows,state,Date.parse('2026-12-13T18:00:00Z')).length,1);
  state.selected.varietal.clear();
  assert.equal(filter(rows,state,Date.parse('2026-12-13T18:00:00Z')).length,0);
});
test('mixed cultivars match either component; fields combine with AND', () => {
  const mixture = [{currency:'USD', varietals:['Pink Bourbon','Caturra'], origin_countries:['Colombia'], origin_farm:'El Diviso'}];
  for (const selected of [['Pink Bourbon'], ['Caturra'], ['Pink Bourbon','Caturra']]) {
    const state = {currency:'USD', search:'', recent:false, selected:{varietal:new Set(selected)}};
    assert.equal(filter(mixture,state).length,1);
    state.selected.origin_country=new Set(['Brazil']);
    assert.equal(filter(mixture,state).length,0);
    state.selected.origin_country=new Set(['Colombia']);
    state.selected.origin_farm=new Set(['El Diviso']);
    assert.equal(filter(mixture,state).length,1);
  }
});
test('weight comparisons exclude bulk and unknown weights and combine with other filters', () => {
  const offers=[250,500,5000,null].map((weight,i)=>({currency:'USD',coffee:String(i),bag_quantity_g:weight}));
  const state={currency:'USD',search:'',recent:false,selected:{},weightOp:'lte',weightG:500};
  assert.deepEqual(filter(offers,state).map(r=>r.bag_quantity_g),[250,500]);
  state.weightOp='lt';assert.deepEqual(filter(offers,state).map(r=>r.bag_quantity_g),[250]);
  state.weightOp='eq';assert.deepEqual(filter(offers,state).map(r=>r.bag_quantity_g),[500]);
  state.weightOp='gt';assert.deepEqual(filter(offers,state).map(r=>r.bag_quantity_g),[5000]);
  state.weightOp='gte';assert.deepEqual(filter(offers,state).map(r=>r.bag_quantity_g),[500,5000]);
  state.weightOp='any';assert.equal(filter(offers,state).length,4);
  state.weightOp='eq';state.weightG='';assert.equal(filter(offers,state).length,0);
  state.weightG='283.5';assert.equal(filter([{currency:'USD',bag_quantity_g:283.495}],state).length,1);
});
test('roast and blend filters combine; hiding unknown fields is opt-in', () => {
  const complete={roaster:'A',roaster_location:'Raleigh, NC',coffee:'Coffee',date_fetched:'2026-12-13T12:00:00Z',currency:'USD',
    bag_price:20,bag_quantity_g:250,price_per_250g:20,origin_country:'Colombia',origin_city:'Pitalito',origin_region:'Huila',
    origin_farm:'El Diviso',varietal:'Pink Bourbon',process:'Washed',process_group:'Washed',roast_level:'Light',blend:'No'};
  const missing={...complete,coffee:'Unknown farm',origin_farm:''};
  const blend={...complete,coffee:'Blend',blend:'Yes',roast_level:'Medium'};
  const state={currency:'USD',search:'',selected:{},hideUnknowns:false};
  assert.equal(filter([complete,missing,blend],state).length,3);
  assert.equal(hasUnknowns(missing),true); assert.equal(hasUnknowns(complete),false);
  state.hideUnknowns=true;assert.equal(filter([complete,missing,blend],state).length,2);
  state.selected={roast_level:new Set(['Light']),blend:new Set(['No'])};
  assert.deepEqual(filter([complete,missing,blend],state).map(r=>r.coffee),['Coffee']);
});
test('distance uses city coordinates and only excludes unlocated roasters when enabled', () => {
  const offers=[{currency:'USD',roaster:'A',roaster_latitude:40,roaster_longitude:-74},
    {currency:'USD',roaster:'B',roaster_latitude:41,roaster_longitude:-74},
    {currency:'USD',roaster:'Unknown',roaster_latitude:null,roaster_longitude:null}];
  const state={currency:'USD',search:'',selected:{},radiusEnabled:false,nearLat:40,nearLon:-74,radiusKm:50};
  assert.equal(filter(offers,state).length,3);
  state.radiusEnabled=true;assert.deepEqual(filter(offers,state).map(r=>r.roaster),['A']);
  state.radiusKm=120;assert.deepEqual(filter(offers,state).map(r=>r.roaster),['A','B']);
  assert.ok(Math.abs(distanceKm(40,-74,41,-74)-111.195)<0.01);
  assert.equal(distanceKm(null,null,40,-74),null);
  assert.equal(distanceKm(0,0,0,0),0);
  state.nearLat=null;assert.equal(filter(offers,state).length,0);
});
test('missing-data modes separate useful comparisons from every-field completeness', () => {
  const row={currency:'USD',coffee:'Coffee',bag_price:20,bag_quantity_g:250,price_per_250g:20,
    origin_country:'Brazil',varietal:'Yellow Bourbon',process:'Natural',process_group:'Natural',origin_city:'',origin_farm:''};
  const state={currency:'USD',search:'',selected:{},unknownMode:'all'};
  assert.equal(filter([row],state).length,1);
  state.unknownMode='comparison';assert.equal(filter([row],state).length,1);
  state.unknownMode='metadata';assert.equal(filter([row],state).length,1);
  state.unknownMode='complete';assert.equal(filter([row],state).length,0);
  state.unknownMode='comparison';assert.equal(filter([{...row,bag_quantity_g:null}],state).length,0);
  state.unknownMode='metadata';assert.equal(filter([{...row,process_group:''}],state).length,0);
});
test('region facets match the disclosed region or address state independently', () => {
  const row={currency:'USD',origin_regions:['Campos das Vertentes','Minas Gerais']};
  const state={currency:'USD',search:'',selected:{origin_region:new Set(['Minas Gerais'])}};
  assert.equal(filter([row],state).length,1);
  state.selected.origin_region=new Set(['Campos das Vertentes']);assert.equal(filter([row],state).length,1);
});
test('saved facet selections survive canonical spelling and address corrections', () => {
  const aliases={Mejorado:['Typica Mejorado'],'SL28. Batian':['SL28','Batian']};
  assert.deepEqual([...restoreSelection(['Mejorado','SL28. Batian'],['Typica Mejorado','SL28','Batian'],aliases)],['Typica Mejorado','SL28','Batian']);
  assert.deepEqual([...restoreSelection(['ANACAFE 14'],['Anacafé 14'])],['Anacafé 14']);
  assert.equal(restoreSelection([],['Pacas']).size,0);
});

test('default views keep all bag sizes and saved filters preserve explicit choices', () => {
  assert.deepEqual(savedFilters(new URLSearchParams()), defaults);
  const offers = [
    {currency:'USD',bag_quantity_g:454,origin_country:'Colombia',varietal:'Caturra',process:'Washed',process_group:'Washed'},
    {currency:'USD',bag_quantity_g:500,origin_country:'Brazil',varietal:'Bourbon',process:'Natural',process_group:'Natural'},
    {currency:'USD',bag_quantity_g:1000,origin_country:'Brazil',varietal:'Bourbon',process:'Natural',process_group:'Natural'},
    {currency:'USD',bag_quantity_g:250,origin_country:'Unknown',varietal:'Bourbon',process:'Natural',process_group:'Natural'},
    {currency:'USD',bag_quantity_g:null,origin_country:'Brazil',varietal:'Bourbon',process:'Natural',process_group:'Natural'},
  ];
  const state = {currency:'USD',search:'',selected:{},...defaults};
  assert.deepEqual(filter(offers,state).map(r=>r.bag_quantity_g),[454,500,1000,null]);
  const all = savedFilters(new URLSearchParams('missing=all&weight_op=any&weight_g='));
  assert.equal(filter(offers,{...state,...all}).length,5);
  assert.equal(savedFilters(new URLSearchParams('hide_unknowns=1')).unknownMode,'complete');
  assert.equal(savedFilters(new URLSearchParams('hide_unknowns=0')).unknownMode,'all');
  assert.deepEqual(savedFilters(new URLSearchParams('missing=invalid&weight_op=invalid')),defaults);
});

test('facet availability follows radius, metadata and other enums without erasing selections', () => {
  const offers = [
    {roaster:'Reston A',currency:'USD',bag_quantity_g:250,origin_country:'Colombia',varietals:['Caturra','Bourbon'],varietal:'Caturra, Bourbon',process:'Washed',process_group:'Washed',roaster_latitude:38.9586,roaster_longitude:-77.3570},
    {roaster:'Reston B',currency:'USD',bag_quantity_g:500,origin_country:'Brazil',varietals:['Bourbon'],varietal:'Bourbon',process:'Natural',process_group:'Natural',roaster_latitude:38.96,roaster_longitude:-77.35},
    {roaster:'Far away',currency:'USD',bag_quantity_g:250,origin_country:'Brazil',varietals:['Gesha'],varietal:'Gesha',process:'Washed',process_group:'Washed',roaster_latitude:45,roaster_longitude:-74},
    {roaster:'Bulk only',currency:'USD',bag_quantity_g:1000,origin_country:'Brazil',varietals:['Gesha'],varietal:'Gesha',process:'Washed',process_group:'Washed',roaster_latitude:38.96,roaster_longitude:-77.35},
    {roaster:'Missing process',currency:'USD',bag_quantity_g:250,origin_country:'Brazil',varietals:['Gesha'],varietal:'Gesha',process:'Unknown',roaster_latitude:38.96,roaster_longitude:-77.35},
  ];
  const selected = Object.fromEntries(['roaster','varietal','process','origin_country'].map(key=>[key,new Set(offers.flatMap(row=>values(row,key)))]));
  const state = {currency:'USD',search:'',selected,...defaults,weightOp:'lte',radiusEnabled:true,nearLat:38.9586,nearLon:-77.357,radiusKm:10};
  let available = facetAvailability(offers,state);
  assert.deepEqual([...available.get('roaster').keys()],['Reston A','Reston B']);
  assert.deepEqual([...available.get('varietal')],[['Caturra',1],['Bourbon',2]]);
  state.selected.process = new Set(['Washed']);
  available = facetAvailability(offers,state);
  assert.deepEqual([...available.get('roaster').keys()],['Reston A']);
  // The process dropdown still lets the reader broaden their own selection.
  assert.deepEqual([...available.get('process').keys()],['Washed','Natural']);
  assert.equal(state.selected.roaster.size,5);
  state.radiusEnabled=false;
  assert.deepEqual([...facetAvailability(offers,state).get('roaster').keys()],['Reston A','Far away']);
  state.selected.roaster = new Set(['Reston B']);
  assert.equal(filter(offers,state).length,0);
  assert.deepEqual([...facetAvailability(offers,state).get('process').keys()],['Natural']);
  state.selected.process.clear();
  assert.equal(facetAvailability(offers,state).get('roaster').size,0);
  assert.deepEqual([...facetAvailability(offers,state).get('process').keys()],['Natural']);
});

test('every facet count matches independently filtering without that facet', () => {
  const offers = require('../coffee/coffee.js').decodeOffers(require('../coffee/data.json'));
  const keys = ['roaster','varietal','process','origin_country','roaster_city'];
  const selected = Object.fromEntries(keys.map(key=>[key,new Set(offers.flatMap(row=>values(row,key)))]));
  const state = {currency:'USD',search:'',selected,...defaults,weightOp:'lte',radiusEnabled:true,nearLat:38.9586,nearLon:-77.357,radiusKm:100};
  for (const search of ['', 'Colombia']) {
    state.search = search;
    const available = facetAvailability(offers,state);
    for (const key of keys) {
      const otherSelections = {...selected}; delete otherSelections[key];
      const expected = new Map();
      for (const row of filter(offers,{...state,selected:otherSelections})) {
        for (const value of new Set(values(row,key))) expected.set(value,(expected.get(value)||0)+1);
      }
      assert.deepEqual(available.get(key),expected);
    }
  }
});

test('fetch-age filter is opt-in, editable and excludes unknown or future dates', () => {
  const now = Date.parse('2026-12-20T12:00:00Z');
  const offers = [0, 7, 8, 30, -1].map(days => ({currency:'USD',coffee:String(days),date_fetched:new Date(now-days*86400000).toISOString()}));
  offers.push({currency:'USD',coffee:'unknown'});
  const state={currency:'USD',search:'',selected:{},recent:false,recentDays:7};
  assert.equal(filter(offers,state,now).length,6);
  state.recent=true;
  assert.deepEqual(filter(offers,state,now).map(r=>r.coffee),['0','7']);
  state.recentDays=30;
  assert.deepEqual(filter(offers,state,now).map(r=>r.coffee),['0','7','8','30']);
  for(const invalid of [0,-1,NaN,Infinity]) {
    state.recentDays=invalid;assert.equal(filter(offers,state,now).length,0);
  }
});

test('explicit missing-data requirements span hidden columns and preserve empty saved selections', () => {
  const {savedRequiredFields} = require('../coffee/coffee.js');
  assert.deepEqual(savedRequiredFields(new URLSearchParams()), ['origin_country','varietal','process_group']);
  assert.deepEqual(savedRequiredFields(new URLSearchParams({required:'[]'})), []);
  assert.deepEqual(savedRequiredFields(new URLSearchParams({required:'["origin_farm","harvest","bogus","harvest"]'})), ['origin_farm','harvest']);
  const row={currency:'USD',origin_country:'Brazil',varietal:'Bourbon',process:'Natural',process_group:'Natural',harvest:'2026'};
  const state={currency:'USD',search:'',selected:{},unknownMode:'metadata',requiredFields:['harvest']};
  assert.equal(filter([row],state).length,1);
  assert.equal(filter([{...row,harvest:''}],state).length,0);
  assert.equal(filter([{...row,origin_country:''}],state).length,1);
  assert.equal(filter([{...row,harvest:''}],{...state,requiredFields:[]}).length,1);
  assert.equal(filter([row],{...state,requiredFields:['distance_km']}).length,0);
  assert.equal(filter([{...row,roaster_latitude:38,roaster_longitude:-77}],{...state,requiredFields:['distance_km'],nearLat:38,nearLon:-77}).length,1);
});
test('price limits are opt-in and operate on the selected scale with inclusive endpoints', () => {
  const state={currency:'USD',search:'',selected:{},requiredFields:[],priceMin:'',priceMax:'',bagPriceMin:'',bagPriceMax:''};
  const offers=[{currency:'USD',bag_price:20,price_per_250g:10},{currency:'USD',bag_price:40,price_per_250g:20},
    {currency:'USD',bag_price:5,price_per_250g:null}];
  assert.equal(filter(offers,state).length,3);
  assert.deepEqual(filter(offers,{...state,priceMin:'10',priceMax:'10'}),[offers[0]]);
  assert.deepEqual(filter(offers,{...state,bagPriceMax:'20'}),[offers[0],offers[2]]);
  assert.equal(filter(offers,{...state,priceMin:'30',priceMax:'20'}).length,0);
  assert.equal(filter(offers,{...state,priceMin:'invalid'}).length,0);
  assert.deepEqual(filter(offers,{...state,priceMin:'5',priceMax:'15',bagPriceMin:'15',bagPriceMax:'25'}),[offers[0]]);
  assert.equal(filter(offers,{...state,priceMin:'15',bagPriceMax:'20'}).length,0);
  const {savedPriceRanges}=require('../coffee/coffee.js');
  assert.deepEqual(savedPriceRanges(new URLSearchParams({price_ranges:'2',price_min:'10',price_max:'30',bag_min:'12',bag_max:'40'})),
    {priceMin:'10',priceMax:'30',bagPriceMin:'12',bagPriceMax:'40'});
  assert.deepEqual(savedPriceRanges(new URLSearchParams({price_field:'bag_price',price_min:'10',price_max:'20'})),
    {priceMin:'',priceMax:'',bagPriceMin:'10',bagPriceMax:'20'});
  assert.deepEqual(savedPriceRanges(new URLSearchParams()),{priceMin:'',priceMax:'',bagPriceMin:'',bagPriceMax:''});
});

test('two-handle slider scale preserves endpoints and exact price positions', () => {
  const {pricePosition,positionPrice}=require('../coffee/coffee.js');
  for(const maximum of [100,3500000])for(const value of [0,10,20,maximum]) {
    assert.ok(Math.abs(positionPrice(pricePosition(value,maximum,20),maximum,20)-value)<.001);
  }
  assert.ok(pricePosition(20,3500000,20)-pricePosition(10,3500000,20)>100);
});

test('coverage sorts counts numerically, dates chronologically and triage by remaining work', () => {
  const {coverageCompare}=require('../coffee/coffee.js');
  const rows=[{roaster:'Complete',available_coffees:100,pages_checked:100,missing_listings:0,triage_priority:4,catalog_fetched_at:'2026-12-30T00:00:00Z'},
    {roaster:'Missing',available_coffees:9,pages_checked:2,missing_listings:12,triage_priority:2,catalog_fetched_at:'2026-12-01T00:00:00Z'},
    {roaster:'Unimported',available_coffees:null,pages_checked:null,missing_listings:null,triage_priority:1,catalog_fetched_at:''}];
  assert.deepEqual([...rows].sort((a,b)=>coverageCompare(a,b,'available_coffees')).map(r=>r.roaster),['Missing','Complete','Unimported']);
  assert.deepEqual([...rows].sort((a,b)=>coverageCompare(a,b,'available_coffees',-1)).map(r=>r.roaster),['Complete','Missing','Unimported']);
  assert.deepEqual([...rows].sort((a,b)=>coverageCompare(a,b)).map(r=>r.roaster),['Unimported','Missing','Complete']);
});

test('bag-grams range starts at 500 without filtering and combines with both price ranges', () => {
  const {savedWeightRange}=require('../coffee/coffee.js');
  const defaults=savedWeightRange(new URLSearchParams());
  assert.equal(defaults.weightMax,'500');assert.equal(defaults.weightEnabled,false);
  const offers=[250,500,1000,null].map(bag_quantity_g=>({currency:'USD',bag_quantity_g,bag_price:20,price_per_250g:15}));
  const state={currency:'USD',search:'',selected:{},requiredFields:[],...defaults};
  assert.equal(filter(offers,state).length,4);
  assert.deepEqual(filter(offers,{...state,weightEnabled:true,weightMin:'250'}).map(r=>r.bag_quantity_g),[250,500]);
  assert.equal(filter(offers,{...state,weightEnabled:true,weightMin:'600'}).length,0);
  assert.equal(filter(offers,{...state,weightEnabled:true,priceMin:'16'}).length,0);
  const saved=savedWeightRange(new URLSearchParams('weight_range=1&weight_min=250&weight_max=1000'));
  assert.deepEqual(filter(offers,{...state,...saved}).map(r=>r.bag_quantity_g),[250,500,1000]);
  const legacy=savedWeightRange(new URLSearchParams('weight_op=lt&weight_g=500'));
  assert.deepEqual(filter(offers,{...state,...legacy}).map(r=>r.bag_quantity_g),[250]);
});
test('coverage filters combine known missing listings, attention and inclusive UTC fetch dates', () => {
  const {filterCoverage}=require('../coffee/coffee.js');
  const rows=[{roaster:'A',missing_listings:2,triage_priority:2,catalog_fetched_at:'2026-12-20T23:00:00Z'},
    {roaster:'B',missing_listings:0,triage_priority:4,catalog_fetched_at:'2026-12-30T00:00:00Z'},
    {roaster:'C',missing_listings:null,triage_priority:1,catalog_fetched_at:''}];
  assert.equal(filterCoverage(rows).length,3);
  assert.deepEqual(filterCoverage(rows,{missingOnly:true}).map(r=>r.roaster),['A']);
  assert.deepEqual(filterCoverage(rows,{workOnly:true}).map(r=>r.roaster),['A','C']);
  assert.deepEqual(filterCoverage(rows,{afterDate:'2026-12-20',beforeDate:'2026-12-20'}).map(r=>r.roaster),['A']);
  assert.deepEqual(filterCoverage(rows,{afterDate:'2026-12-21'}).map(r=>r.roaster),['B']);
  assert.equal(filterCoverage(rows,{missingOnly:true,afterDate:'2026-12-21'}).length,0);
});
