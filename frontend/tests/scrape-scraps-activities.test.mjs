import test from "node:test";
import assert from "node:assert/strict";
import {Scene,Vector3} from "three";
import {scrapeTake,scrapeState,scrapeGripFrame,scrapeGeometry as g} from "../previews/home-greetings/scrape-scraps-motion.mjs";
import {rimDistance,handleDistance,scanScrapeContact,scrapeContactLimits} from "../previews/home-greetings/scrape-contact-check.mjs";
import {scrapeScrapsRoom} from "../previews/home-greetings/scrape-scraps-room.mjs";
import {clearTableRoom} from "../previews/home-greetings/clear-table-room.mjs";
import {clearTableTake} from "../previews/home-greetings/clear-table-motion.mjs";
import {partnerPose,handTarget,expression} from "../previews/home-greetings/motion.mjs";
import {suite} from "../previews/home-greetings/joint-audit.mjs";
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+" != "+b);
const setup=()=>{const scene=new Scene(),claims=new Map(),room=scrapeScrapsRoom(scene,claims);return {scene,claims,room};};
test("Scrape scraps is a distinct audited solo action for both fitted heroes",()=>{
  assert.deepEqual(suite({scrapeScraps:scrapeTake}).map(j=>j.partner),["Vesper","Dorian"]);
  assert.equal(scrapeTake.solo,true);
});
for(const [role,hero] of ["Dorian","Vesper"].entries()){
  test(hero+" keeps the plate supported while two separate scraps travel into the caddy at 60 Hz",()=>{
    const {scene,claims,room}=setup(),ticket=room.reserve(scrapeTake,hero),root=scene.children[0];
    assert.ok(ticket);
    const plate=root.getObjectByName("used plate"),tool=root.getObjectByName("scraper"),scraps=[1,2].map(i=>root.getObjectByName("scrap "+i)),at=plate.position.clone();
    const owners=[[],[]],heading=role?-1:1;
    for(let i=0;i<=Math.ceil(scrapeTake.duration*60);i++){
      const t=Math.min(scrapeTake.duration,i/60),q=scrapeState(t),p=partnerPose("scrapeScraps",t,role,false,scrapeTake);
      assert.ok(ticket.draw(t));scene.updateMatrixWorld(true);
      assert.ok(plate.position.equals(at));assert.equal(tool.userData.owner,q.owner);
      assert.deepEqual(p.feet,[[0,0,0],[0,0,0]]);
      assert.ok(Object.values(expression(p)).every(x=>x>=0&&x<=1));
      const world=tool.getWorldPosition(new Vector3());near(world.x,heading*q.center[0]);near(world.y,q.center[1]);near(world.z,heading*q.center[2]);
      const tip=tool.localToWorld(new Vector3(g.shaft,0,0));near(tip.x,heading*q.tip[0]);near(tip.y,q.tip[1]);near(tip.z,heading*q.tip[2]);
      for(const [j,s] of scraps.entries()){
        const data=q.scraps[j];assert.equal(s.userData.owner,data.owner);assert.deepEqual(s.position.toArray(),data.position);
        if(owners[j].at(-1)!==data.owner)owners[j].push(data.owner);
        if(data.owner==="scrap caddy"){
          assert.ok(Math.abs(s.position.x-g.caddy[0])<g.caddyWidth/2-.012);
          assert.ok(Math.abs(s.position.z)<g.caddyDepth/2-.012);
          assert.ok(s.position.y-.007>=g.top+.005);
        }
      }
      if(q.owner==="right"){assert.equal(q.grip,1);assert.equal(q.steady,1);}
      if(q.grip===1){
        const h=handTarget(p,true,role?1.36:1.46,.58,.05);
        const expected=scrapeGripFrame(q,role);h.palm.forEach((v,i)=>near(v,expected[i]));
        assert.ok(Math.hypot(...h.palm.map((v,i)=>v-q.center[i]))<.08);
        assert.ok(h.curl<.65);
      }
      if(q.steady===1){
        const h=handTarget(p,false,role?1.36:1.46,.58,.05);
        near(h.palm[0],g.plate[0]-.057+(role?.006:0));near(h.palm[2],-(.14+(role?.004:0)));
      }
    }
    assert.deepEqual(owners,[["used plate","in transit","scrap caddy"],["used plate","in transit","scrap caddy"]]);
    assert.equal(scrapeState(3.6).scraps[1].owner,"used plate");
    for(const right of [true,false]){
      const h=t=>handTarget(partnerPose("scrapeScraps",t,role,false,scrapeTake),right,role?1.36:1.46,.58,.05);
      assert.deepEqual(h(0),h(scrapeTake.duration));
    }
    assert.ok(ticket.draw(0));assert.equal(scraps[0].userData.owner,"used plate");
    assert.ok(ticket.draw(scrapeTake.duration));assert.equal(scraps[0].userData.owner,"scrap caddy");
    ticket.release();assert.equal(root.visible,false);assert.equal(claims.size,0);assert.equal(scraps[0].userData.owner,"used plate");
  });
}
test("Missing utensils, occupied caddy, empty plate, occupied hands and colliders deny without partial reservations",()=>{
  for(const condition of [{plateMissing:true},{scraperMissing:true},{caddyMissing:true},{caddyFull:true},{plateEmpty:true},{scrapsAlreadyClaimed:true},{leftBusy:true},{rightBusy:true},{seatOccupied:true},{actorAvailable:false},{obstacles:[{x:.1,z:.1,radius:.13}]}]){
    const {room,claims}=setup();assert.equal(room.reserve(scrapeTake,"Dorian",condition),null);assert.equal(claims.size,0);
  }
});
test("Interruption before and during both scrapes, and at release, restores all local props",()=>{
  for(const t of [1.2,2.8,3.6,4.9,5.6,6.9]){
    const {room,claims,scene}=setup(),conditions={},a=room.reserve(scrapeTake,"Dorian",conditions);
    assert.ok(a.draw(t));conditions.caddyFull=true;assert.equal(a.draw(t+.01),false);assert.equal(claims.size,0);
    const root=scene.children[0];assert.equal(root.visible,false);assert.deepEqual(root.getObjectByName("scrap 1").position.toArray(),g.startScraps[0]);
    const b=room.reserve(scrapeTake,"Vesper");assert.ok(b);a.release();assert.ok(b.draw(5.8));b.release();
  }
});
test("Table claim prevents a competing clear or scrape, and foreign reservations are never removed",()=>{
  const {scene,claims,room}=setup(),clear=clearTableRoom(scene,claims),a=room.reserve(scrapeTake,"Dorian");
  assert.equal(room.reserve(scrapeTake,"Vesper"),null);assert.equal(clear.reserve(clearTableTake(),"Vesper"),null);
  claims.set("scraper","other actor");assert.equal(a.draw(2.7),false);assert.deepEqual([...claims],[["scraper","other actor"]]);
  claims.clear();const b=room.reserve(scrapeTake,"Vesper");assert.ok(b.draw(3));
  scene.children[0].getObjectByName("scrap caddy").position.z+=.02;assert.equal(b.draw(3.1),false);assert.equal(claims.size,0);
});
test("Scraper rests on its shank without impaling the stand, and the handle stays accessible throughout both approaches",()=>{
  const {scene,room}=setup(),ticket=room.reserve(scrapeTake,"Dorian"),tool=scene.getObjectByName("scraper"),p=new Vector3();
  assert.ok(ticket);
  const fixtures=["table top","utensil rest","rest support"].map(n=>scene.getObjectByName(n));
  for(let i=0;i<=Math.ceil(scrapeTake.duration*60);i++){
    const t=Math.min(scrapeTake.duration,i/60);assert.ok(ticket.draw(t));scene.updateMatrixWorld(true);
    for(const mesh of tool.children)for(const fixture of fixtures){
      const {width,height,depth}=fixture.geometry.parameters,vertices=mesh.geometry.attributes.position;
      let nearest=Infinity;
      for(let j=0;j<vertices.count;j++){
        const v=new Vector3().fromBufferAttribute(vertices,j);
        // Cylinder side vertices are at the ends; sample the continuous shank
        // surface along its length as well so that its central support counts.
        const ys=mesh.name==="steel shank"?[v.y,0,.02,-.02]:[v.y];
        for(const y of ys){
          p.set(v.x,y,v.z);mesh.localToWorld(p);fixture.worldToLocal(p);
          const d=[Math.abs(p.x)-width/2,Math.abs(p.y)-height/2,Math.abs(p.z)-depth/2];
          nearest=Math.min(nearest,Math.min(Math.max(...d),0)+Math.hypot(...d.map(x=>Math.max(0,x))));
        }
      }
      assert.ok(nearest>=-.0005,mesh.name+" penetrates "+fixture.name+" at "+t+": "+nearest);
      if(mesh.name==="rounded wooden handle")assert.ok(nearest>.02,"insufficient handle clearance at "+t);
      if(fixture.name==="rest support"&&mesh.name==="steel shank"&&scrapeState(t).owner==="utensil rest")
        assert.ok(nearest<.0005,"unsupported tool at "+t);
    }
  }
});

test("Vesper uses the fitted shallower stance and separate rim / dock / work coordinates without changing Dorian",()=>{
  for(const role of [0,1]){
    const p=partnerPose("scrapeScraps",1.5,role,false,scrapeTake);
    near(p.squat,role?.085:.143);near(p.bow,role?.38:.33);
    const h=handTarget(p,false,role?1.36:1.46,.58,.05);
    near(h.palm[1],g.top+.0905+(role?.016:0));
    const dock=scrapeState(1.5),work=scrapeState(3);
    // The calibrated axial correction is independent of the lifting rotation.
    for(const [q,offset] of [[dock,role?-.01467:-.008],[work,role?-.01933:-.012]]){
      const grip=scrapeGripFrame(q,role);
      const axial=grip.slice(0,3).reduce((sum,v,i)=>sum+(q.center[i]-v)*q.along[i],0);
      near(axial,.04+(role?.0175:.0125)+offset);
    }
    // At half grip, the Vesper-specific axial arc clears the handle
    // on both reach and release, without changing the full-grip frame.
    for(const t of [1.245,6.92]){
      const q=scrapeState(t),grip=scrapeGripFrame(q,role);
      near(q.grip,.5);
      const axial=grip.slice(0,3).reduce((sum,v,i)=>sum+(q.center[i]-v)*q.along[i],0);
      near(axial,.04+(role?.0175:.0125)+.040*.5+(role?-.01467:-.008)*.5-(role?.010:0));
    }
  }
});
test("Fitted contact distance distinguishes clearance, exact touch and penetration at rim and handle",()=>{
  near(rimDistance(new Vector3(g.plate[0]+g.radius,g.plate[1],0)),0);
  near(rimDistance(new Vector3(g.plate[0]+g.radius+.001,g.plate[1],0)),.001);
  near(rimDistance(new Vector3(g.plate[0]+g.radius-.002,g.plate[1],0)),-.002);
  near(handleDistance(new Vector3(0,.007,0)),0);
  near(handleDistance(new Vector3(0,.005,0)),-.002);
  near(handleDistance(new Vector3(0,0,.009)),.002);
  near(handleDistance(new Vector3(.04,0,0)),.002);
  assert.equal(scrapeContactLimits.penetration,.0005);
  assert.throws(()=>scanScrapeContact({hero:"Vesper",root:new Scene(),ticket:{},tool:{}}),/both visible fitted hands/);
});
