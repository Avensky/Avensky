import assert from 'node:assert/strict';
import test from 'node:test';
import frame from '../src/worldBuilder/generation/binationalFrame.json' with {type:'json'};
import { sanDiegoWaterfront, waterfrontPlanningRules } from '../src/worldBuilder/generation/sanDiegoWaterfront.ts';

const sites = new Map(sanDiegoWaterfront.map(site => [site.id,site]));
test('San Diego County waterfront references have independent geographic pins, access records and reusable planning rules', () => {
  assert.equal(sites.size,sanDiegoWaterfront.length);
  assert.equal(new Set(sanDiegoWaterfront.map(site=>[site.lon,site.lat].join(','))).size,sites.size);
  for(const site of sites.values()) {
    const [west,south,east,north]=frame.bounds;
    assert.ok(site.lon>west && site.lon<east && site.lat>south && site.lat<north,site.id);
    if(!['mission-bay-yacht-club','oceanside-yacht-club'].includes(site.id))
      assert.ok(site.lon>-117.25 && site.lon< -117.09 && site.lat>32.60 && site.lat<32.74,site.id);
    assert.ok(site.approach && site.address && site.access && site.sourceName);
    assert.equal(new URL(site.source).protocol,'https:');
    const rules=waterfrontPlanningRules[site.typology];
    assert.ok(rules.label && rules.shore && rules.water && rules.reserve && rules.source);
  }
  for(const id of ['sd-yacht-club','southwestern-yacht-club','silver-gate-yacht-club','coronado-yacht-club',
    'coronado-cays-yacht-club','mission-bay-yacht-club','oceanside-yacht-club']) {
    assert.equal(sites.get(id).accessClass,'members-and-guests');
  }
  assert.equal(sites.get('glorietta-bay-marina').accessClass,'managed-slips');
  assert.equal(sites.get('shelter-island-launch').accessClass,'public-launch');
  assert.equal(sites.get('chula-vista-boat-launch').accessClass,'public-launch');
  assert.equal(sites.get('marriott-marquis-marina').typology,'hotel-marina');
  assert.ok(sites.get('southwestern-yacht-club').lon<sites.get('sd-yacht-club').lon);
  assert.ok(sites.get('glorietta-bay-marina').lat<sites.get('coronado-yacht-club').lat);
  assert.ok(sites.get('coronado-cays-yacht-club').lat<sites.get('glorietta-bay-marina').lat);
  assert.ok(sites.get('mission-bay-yacht-club').lat>32.77);
  assert.ok(sites.get('oceanside-yacht-club').lat>33.20);
});

test('North Embarcadero piers retain distinct Port footprints and public access',()=>{
  const terminal=sites.get('b-street-cruise-pier'),pavilion=sites.get('broadway-pier');
  assert.ok(terminal.lat>pavilion.lat);
  assert.equal(terminal.dimensions.pierLengthM,pavilion.dimensions.pierLengthM);
  assert.equal(terminal.dimensions.pierWidthM,122);
  assert.equal(pavilion.dimensions.pierWidthM,41);
  assert.equal(terminal.accessClass,'ticketed-terminal');
  assert.equal(pavilion.accessClass,'public-forecourt');
});

test('Tidelands Park locates a public shoreline view of the SR 75 bridge',()=>{
  const park=sites.get('coronado-tidelands-park');
  assert.equal(park.kind,'waterfront park');
  assert.equal(park.typology,'shoreline-viewpoint');
  assert.equal(park.accessClass,'public-park');
  assert.ok(park.lat>sites.get('coronado-yacht-club').lat);
  assert.equal(park.landmark.name,'San Diego–Coronado Bridge (SR 75)');
  assert.equal(new URL(park.landmark.source).hostname,'dot.ca.gov');
  assert.equal(new URL(park.source).hostname,'www.portofsandiego.org');
  assert.equal(park.dimensions,undefined);
});
