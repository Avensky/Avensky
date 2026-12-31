import assert from "node:assert/strict";
import test from "node:test";
import { footprint, layoutJSON, parseLayoutText, partTransform, pieceById } from "../src/worldBuilder/document/layoutDocument.ts";
import { mapExport, parseMapText, withLayoutMap } from "../src/worldBuilder/document/mapDocument.ts";
import { generateChunk, previewChunk, readChunkPlan } from "../src/worldBuilder/generation/chunkPlan.ts";
import { arrivalFirstGuestsAt, arrivalSampleAt, yachtArrivalSites } from "../src/worldBuilder/generation/yachtArrivalRehearsal.ts";
import harbor from "../../avenlab-server/src/assets/blocks/harbor_loop_colliders.json" with { type:"json" };
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";
import { isWaterRegion, waterSurfaceAt } from "../src/worldBuilder/generation/waterRegions.ts";
import { restaurantArrivalPaths, yachtClubLanding } from "../src/worldBuilder/generation/yachtClubLanding.ts";
import { yachtClubLandingLegacy } from "../src/worldBuilder/generation/yachtClubLandingLegacy.ts";
import { localBounds } from "../src/worldBuilder/roads/layoutSnapping.ts";

const seeds = [0,17,0xffffffff];
const arrivals = restaurantArrivalPaths;
const find = (doc,id) => { const o=doc.objects.find(o=>o.id===id); assert.ok(o,id); return o; };
const close = (a,b,caption) => assert.ok(Math.abs(a-b)<.001,caption+" · "+a+" vs "+b);
const radians = deg => deg*Math.PI/180;
const dimensions = (o) => ({ position:o.position,size:o.size,yaw:radians(o.yaw) });
function contains(part,x,z,margin=0) {
  const dx=x-part.position[0], dz=z-part.position[2], c=Math.cos(part.yaw), s=Math.sin(part.yaw);
  return Math.abs(c*dx-s*dz)<=part.size[0]/2+margin && Math.abs(s*dx+c*dz)<=part.size[2]/2+margin;
}
function* samples(points,spacing) {
  for(let i=1;i<points.length;i++) {
    const a=points[i-1], b=points[i], dx=b[0]-a[0], dz=b[2]-a[2];
    const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/spacing)), yaw=Math.atan2(dx,dz);
    for(let k=0;k<=steps;k++) yield {position:a.map((v,j)=>v+(b[j]-v)*k/steps),yaw};
  }
}

// A separating-axis test checks the ship's swept, rotated envelope against
// whole finger piers and other hulls, including the stern swing on departure.
function intersects(a,b) {
  const axes=r=>[[Math.cos(r),-Math.sin(r)],[Math.sin(r),Math.cos(r)]];
  const [ax,az]=axes(a.yaw), [bx,bz]=axes(b.yaw);
  const dot=(u,v)=>u[0]*v[0]+u[1]*v[1];
  const difference=[a.position[0]-b.position[0],a.position[2]-b.position[2]];
  return [ax,az,bx,bz].every(v=>Math.abs(dot(difference,v))+.001<
    (Math.abs(dot(ax,v))*a.size[0]+Math.abs(dot(az,v))*a.size[2]+
    Math.abs(dot(bx,v))*b.size[0]+Math.abs(dot(bz,v))*b.size[2])/2);
}
function allCorners(o) {
  const [x,,z]=o.position, c=Math.cos(o.yaw), s=Math.sin(o.yaw);
  return [-1,1].flatMap(i=>[-1,1].map(j=>[
    x+c*i*o.size[0]/2+s*j*o.size[2]/2,
    z-s*i*o.size[0]/2+c*j*o.size[2]/2
  ]));
}

test("the waterfront restaurant faces its guest quay, with a terrace, dedicated gates and member slips", () => {
  for(const seed of seeds) {
    const doc=yachtClubLanding(seed), get=id=>find(doc,id);
    assert.deepEqual(parseLayoutText(layoutJSON(doc)),doc);
    assert.equal(new Set(doc.groups.flatMap(g=>g.objectIds)).size,doc.objects.length);
    const restaurant=get("club-restaurant"), quay=get("club-guest-dock"), terrace=get("club-dining-terrace");
    assert.equal(restaurant.piece,"prefab-commercial-cafe-01-3x2");
    assert.equal(restaurant.yaw,-90); // The café's authored storefront is local +X.
    assert.ok(restaurant.position[2]<terrace.position[2] && terrace.position[2]<quay.position[2]);
    assert.ok(quay.size[0]>60 && quay.size[0]>quay.size[2]*10);
    const dining=new Set(doc.groups.find(g=>g.id==="club-dining").objectIds);
    for(const [piece,n] of [["harbor-table",12],["harbor-chair",48],["stage-prop-203",6]]) {
      assert.ok(pieceById(piece),piece);
      assert.equal(doc.objects.filter(o=>dining.has(o.id) && o.piece===piece).length,n);
    }
    const floor=landSurvey(doc.objects.filter(o=>o.terrain && !o.id.startsWith("club-veranda-roof-")));
    const shore=doc.objects.filter(o=>o.id==="club-shore" || o.id.startsWith("club-shore-pool-cut-")), link=get("club-terrace-link");
    assert.ok(link.position[0]-link.size[0]/2<terrace.size[0]/2);
    for(const bank of ["west","east"]) {
      const group=doc.groups.find(g=>g.id==="club-members-"+bank);
      const boats=group.objectIds.filter(id=>id.startsWith("marina-moored-")).map(get);
      assert.equal(boats.length,20);
      const spine=get("club-member-"+bank);
      assert.equal(boats.filter(o=>o.position[0]<spine.position[0]).length,10);
      for(let i=0;i<boats.length;i++) {
        assert.equal(boats[i].size[2],pieceById(boats[i].piece).size[2]);
        for(const neighbor of boats.slice(i+1))
          assert.ok(!intersects(dimensions(boats[i]),dimensions(neighbor)),boats[i].id+" crosses "+neighbor.id);
      }
      const ramp=get("club-member-"+bank+"-access"), x=ramp.position[0];
      close(floor(x,ramp.position[2]-ramp.size[2]/2),terrace.position[1]+terrace.size[1],"shore landing");
      close(floor(x,ramp.position[2]+ramp.size[2]/2),spine.position[1]+localBounds(spine).max[1],"finger landing");
      assert.ok(shore.some(o=>contains(dimensions(o),x,-16)));
    }
  }
  assert.deepEqual(yachtClubLanding(17),yachtClubLanding(17));
  assert.notDeepEqual(yachtClubLanding(0),yachtClubLanding(17));
});

test("the clubhouse fits below a single hipped roof and the shore wall closes the visible edge down to the water", () => {
  const doc=yachtClubLanding(17), cafe=find(doc,"club-restaurant");
  const roof=landSurvey(doc.objects.filter(o=>o.id.startsWith("club-veranda-roof-")));
  for(const [x,z] of footprint(cafe)) assert.ok(roof(x,z)>cafe.position[1]+cafe.size[1],"café fits under roof");
  assert.ok(roof(0,-25)>3.8 && roof(0,-21.5)>3.8,"the roof covers the outdoor veranda");
  const wall=dimensions(find(doc,"club-seawall"));
  const shores=doc.objects.filter(o=>o.id==="club-shore" || o.id.startsWith("club-shore-pool-cut-"));
  for(const x of [-195,0,195]) {
    const shore=shores.find(o=>contains(dimensions(o),x,-15));
    assert.ok(shore,"shore closes the whole waterfront");
    const edge=shore.position[2]+shore.size[2]/2;
    assert.ok(contains(wall,x,edge),"no gap under the ground");
    assert.ok(wall.position[1]<waterSurfaceAt(doc.objects,x,edge+.5));
    close(wall.position[1]+wall.size[1],shore.position[1],"stone joins land");
  }
  const parasol=find(doc,"club-parasol-1");
  assert.ok(parasol.parts[0].size[0]*parasol.size[0]>.1,"a visible full-height support");
  const courses=new Set(parasol.parts.filter(p=>p.solid===false).map(p=>p.position[1]));
  assert.ok(courses.size>=4,"stepped canopy in the lightweight preview");
});

test("both guests can walk the whole distance from a native open yacht deck through a terrace gate to the café door", () => {
  const doc=yachtClubLanding(17), restaurant=find(doc,"club-restaurant");
  for(const [i,path] of arrivals.entries()) {
    const ship={...find(doc,path.id),position:path.berth};
    const lip=find(doc,"club-guest-lip-"+(i?"low":"high")), ramp=find(doc,"club-guest-ramp-"+(i?"low":"high"));
    const terrace=find(doc,"club-dining-terrace"), native=ship.parts.map(p=>partTransform(ship,p));
    const deck=native[0], deckTop=deck.position[1]+deck.size[1]/2;
    const [startX,startY,startZ]=path.passengers[0];
    assert.ok(contains(deck,startX,startZ,-.24),"starts on board");
    close(deckTop,startY,"starts at deck height");
    // Even a decorative deckhouse should not surround the passenger on screen.
    assert.ok(native.slice(3).every(p=>!contains(p,startX,startZ,.23)),"starts clear of deckhouse");
    const front=restaurant.position[2]+restaurant.size[0]/2, [doorX,,doorZ]=path.passengers.at(-1);
    assert.ok(Math.abs(doorX-restaurant.position[0])<.01 && doorZ-front>.3 && doorZ-front<1);
    close(lip.position[2]+lip.size[2]/2,path.passengers[1][2],"hull / lip interface");
    close(lip.position[1]+lip.size[1],deckTop,"level boarding threshold");
    assert.ok(ramp.size[1]/ramp.size[2]<.0834,"walkable ramp grade");
    const grade=landSurvey([ramp]), flat=[deck,partTransform(lip,lip.parts[0]),partTransform(terrace,terrace.parts[0])];
    const furniture=doc.objects.filter(o=>/club-(?:chair|table|parasol|terrace-rail|veranda-post|bollard|entry-post|dining-glass)/.test(o.id))
      .flatMap(o=>o.parts.length?o.parts.filter(p=>p.solid!==false).map(p=>partTransform(o,p)):[dimensions(o)]);
    for(const {position:[x,y,z]} of samples(path.passengers,.125)) {
      const tops=flat.filter(p=>contains(p,x,z,.0001)).map(p=>p.position[1]+p.size[1]/2);
      tops.push(grade(x,z));
      assert.ok(tops.some(t=>t!==undefined && Math.abs(t-y)<.008),"continuous support at "+[x,y,z]);
      assert.ok(!furniture.some(p=>contains(p,x,z,.24)),"clear of furniture at "+[x,y,z]);
      assert.ok(!contains(dimensions(restaurant),x,z,.24),"guest stays outside the café wall");
    }
  }
});

test("the 60 m and 40 m yachts queue parallel to the façade, then clear the members' docks and turn out into navigable water", () => {
  for(const seed of seeds) {
    const doc=yachtClubLanding(seed), boats=arrivals.map(p=>find(doc,p.id));
    const waters=doc.objects.filter(isWaterRegion), bed=landSurvey([find(doc,"waterfront-bed")]);
    const obstacles=doc.objects.filter(o=>o.id.startsWith("club-member-") || o.id.startsWith("club-finger-") ||
      /^marina-moored-club-(west|east)/.test(o.id)).map(dimensions);
    const quay=dimensions(find(doc,"club-guest-dock"));
    assert.deepEqual(boats.map(o=>o.size[2]),[60,40]);
    assert.deepEqual(boats.map(o=>o.yaw),[90,90]);
    assert.deepEqual(boats[0].position,arrivals[0].berth);
    assert.deepEqual(boats[1].position,arrivals[1].start);
    assert.ok(arrivals[0].start[0]-30-(arrivals[1].start[0]+20)>12,"gap between arriving stern and next bow");
    for(const [i,path] of arrivals.entries()) {
      const boat=boats[i], extent=[boat.size[0],boat.size[1],boat.size[2]];
      const shipsCourse=[path.start,...path.departure];
      for(const {position,yaw} of samples(shipsCourse,2)) {
        const shape={position,size:extent,yaw};
        assert.ok(!obstacles.some(o=>intersects(shape,o)),boat.id+" clear of members at "+position);
        assert.ok(!intersects(shape,quay),boat.id+" clear of quay at "+position);
        if(i===0) assert.ok(!intersects(shape,dimensions(boats[1])),"waiting ship has room");
        assert.ok(bed.footprint(position[0],position[2],extent[0],extent[2],yaw*180/Math.PI).high<position[1]-.5);
        for(const [x,z] of allCorners(shape)) {
          assert.ok(Number.isFinite(bed(x,z)),boat.id+" under-keel depth");
          close(waterSurfaceAt(waters,x,z)??-Infinity,-2,boat.id+" continuous water");
        }
      }
      assert.ok(path.departure.at(-1)[2]>find(doc,"club-member-east").position[2]+80);
    }
  }
});

test("a saved restaurant plan preserves both visits when inserted into Harbor Loop at the host ocean level", () => {
  const plan=readChunkPlan(JSON.stringify({version:1,recipe:{kind:"waterfront",style:"yacht-club-landing",seed:17},
    anchor:null,side:"East",connect:false}));
  const source=generateChunk(plan.recipe), localSite=yachtArrivalSites(source)[0];
  assert.deepEqual(source,yachtClubLanding(17));
  const placement=previewChunk(harbor.authored_layout,plan,harbor);
  assert.ok(placement.live && placement.omitted===0);
  const reopened=parseMapText(mapExport(withLayoutMap(harbor,placement.doc)),harbor.map_id).authored_layout;
  const [site,...others]=yachtArrivalSites(reopened);
  assert.equal(others.length,0);
  assert.equal(site.id,placement.id+"-club-guest-dock");
  const shifted=point=>point.map((v,i)=>v+placement.shift[i]);
  const hostWater=harbor.authored_layout.objects.filter(isWaterRegion);
  const water=reopened.objects.filter(isWaterRegion);
  const sampleTime=arrivalFirstGuestsAt(localSite), local=arrivalSampleAt(localSite,sampleTime), moved=arrivalSampleAt(site,sampleTime);
  assert.ok(local.guests.length>=2);
  assert.equal(moved.guests.length,local.guests.length);
  for(const [i,p] of moved.guests.entries()) p.position.forEach((v,k)=>close(v,shifted(local.guests[i].position)[k],"guest pose"));
  for(const [i,path] of arrivals.entries()) {
    assert.equal(site.boats[i].id,placement.id+"-"+path.id);
    const owner=reopened.groups.find(g=>g.objectIds.includes(site.boats[i].id));
    assert.equal(owner.parentId,placement.id);
    for(const {position:[x,keel,z]} of samples([path.start,...path.departure].map(shifted),5)) {
      const ambient=waterSurfaceAt(hostWater,x,z), layers=water.filter(o=>waterSurfaceAt([o],x,z)!==null);
      assert.equal(layers.length,1,"host ocean trimmed around inserted basin");
      close(ambient,-8,"Harbor Loop ambient tide");
      close(waterSurfaceAt(layers,x,z),ambient,"unbroken ocean height");
      close(ambient-keel,-2-path.berth[1],"native yacht draft after vertical placement");
    }
  }
  for(const [i,v] of site.visits.entries()) {
    assert.equal(v.count,localSite.visits[i].count);
    const active=arrivalSampleAt(site,v.unload+.25);
    assert.ok(active.guests.length && active.boats[i]);
    active.boats[i].position.forEach((p,k)=>close(p,shifted(arrivals[i].berth)[k],"floating at its own gate"));
  }
  const finished=arrivalSampleAt(site,site.duration);
  assert.ok(finished.finished && finished.boats.every(p=>p===null));
});

test("pre-pier-kit saved restaurant layouts keep the same rehearsal and reject obstructed routes", () => {
  const old=parseLayoutText(layoutJSON(yachtClubLandingLegacy(17)));
  const current=yachtClubLanding(17);
  const legacySite=yachtArrivalSites(old)[0], currentSite=yachtArrivalSites(current)[0];
  assert.ok(legacySite && currentSite);
  assert.equal(find(old,"club-guest-dock").piece,"pier");
  assert.equal(find(current,"club-guest-dock").model.asset,"lsp-marina-guest-quay");
  close(legacySite.duration,currentSite.duration,"arrival timing preserved");
  const at=arrivalFirstGuestsAt(currentSite);
  assert.deepEqual(arrivalSampleAt(legacySite,at),arrivalSampleAt(currentSite,at));
  const unsupported=structuredClone(current);
  find(unsupported,"club-guest-dock").model.collision.floor=false;
  assert.deepEqual(yachtArrivalSites(unsupported),[],"disabled walking support invalidates the route");
  for (const source of [old,current]) {
    const blocked=structuredClone(source);
    const gate=find(blocked,"club-guest-ramp-high");
    const obstruction=structuredClone(find(blocked,"club-seawall"));
    obstruction.id="review-obstruction";
    obstruction.position=[gate.position[0],.3,-13];obstruction.size=[4,4,4];
    blocked.objects.push(obstruction);
    assert.deepEqual(yachtArrivalSites(blocked),[],"edited saved route must still be clear");
  }
});
