import assert from "node:assert/strict";
import test from "node:test";
import RAPIER from "@dimforge/rapier3d-compat";
import { buildDrivingMap } from "../src/navigation/lanes/drivingLanes.ts";
import { lanePath, routePoints } from "../src/navigation/lanes/laneRoute.ts";
import { pilotCourse } from "../src/navigation/lanes/lanePilot.ts";
import { makePieceObject } from "../src/worldBuilder/document/layoutDocument.ts";
import { snapLayoutPosition } from "../src/worldBuilder/roads/layoutSnapping.ts";
import { roadProfile, profilePoint } from "../src/worldBuilder/roads/roadProfiles.ts";
import { controlledApproach, streetControls } from "../src/worldBuilder/roads/streetControls.ts";
import { makeWorld } from "./fixtures/threeCityCollisionWorld.mjs";

function piece(kind, id, position, yaw = 0) {
  const profile = roadProfile(kind);
  return makePieceObject(profile.piece, id, profile.piece.label, position, yaw);
}
function joinedFixture(shape, regulation, lanes) {
  const kind = 'junction-'+shape+'-'+regulation+'-'+lanes;
  const junction = piece(kind, "junction", [30,3,-12], 27);
  const spec = roadProfile(kind);
  const streetKind = 'section-street-'+lanes;
  const distance = (spec.piece.size[2]+roadProfile(streetKind).piece.size[2])/2;
  const arms = spec.arms.map(([x,z],i) => {
    const position = profilePoint(junction,spec,[distance*x,0,distance*z]);
    const segment = piece(streetKind,'arm-'+i,position,27+(x ? 90 : 0));
    const norm=Math.hypot(position[0]-30,position[2]+12);
    return {segment, dx:(30-position[0])/norm, dz:(-12-position[2])/norm};
  });
  const objects = [junction,...arms.map(a=>a.segment)];
  return {junction, spec, arms, objects, graph:buildDrivingMap(objects)};
}

test("profile magnets preserve directional capacity and never substitute a bounding-box snap", () => {
  for (const lanes of [3,5,7]) {
    for (const family of ["freeway","viaduct"]) {
      const kind='section-'+family+'-'+lanes;
      const a=piece(kind,"fixed",[0,0,0]);
      const b=piece(kind,"moving",[.1,0,36.4]);
      const connected=snapLayoutPosition(b,b.position,[a],"outer",1);
      assert.equal(connected.lock?.lock.kind,"socket");
      assert.ok(Math.hypot(connected.position[0],connected.position[2]-36)<1e-8);
      const oriented={...b,position:connected.position,yaw:connected.yaw};
      const map=buildDrivingMap([a,oriented]);
      const through=map.lanes.reduce((n,l)=>n+l.next.filter(i=>map.lanes[i].road!==l.road).length,0);
      assert.equal(through,lanes,kind+" connected lanes");
      const reversed={...b,yaw:180};
      assert.equal(snapLayoutPosition(reversed,reversed.position,[a],"outer",1).lock,null);
    }
  }
  const small=piece("section-street-2","small",[0,0,36.1]);
  const wide=piece("section-street-4","wide",[0,0,0]);
  assert.equal(snapLayoutPosition(small,small.position,[wide],"outer",1).lock,null);
});

test("each controlled mouth has one facing stop or phased signal and ignores adjacent decks", () => {
  for (const shape of ["bend","tee","cross"]) for (const lanes of [2,4,6]) for (const regulation of ["stop","signal"]) {
    const {junction,spec,arms} = joinedFixture(shape,regulation,lanes);
    const controls = streetControls(junction);
    assert.equal(controls.length,arms.length);
    for (const [i,{dx,dz}] of arms.entries()) {
      const control=controls[i];
      assert.equal(control.rule,regulation);
      assert.ok(control.inbound[0]*dx+control.inbound[1]*dz>.9999);
      const at=control.stopLine.map((v,k)=>v-(k===0?dx:k===2?dz:0)*8);
      const approaching=controlledApproach(controls,at,[dx,dz],0);
      assert.equal(approaching.control, control);
      assert.ok(Math.abs(approaching.distance-8)<1e-6);
      assert.equal(controlledApproach([control],at,[-dx,-dz],0),undefined);
      assert.equal(controlledApproach([control],[at[0],at[1]+8,at[2]],[dx,dz],0),undefined);
      if (regulation==="stop") assert.equal(approaching.indication,"stop");
      else {
        assert.equal(approaching.indication,spec.arms[i][0]!==0?"green":"red");
        assert.equal(controlledApproach(controls,at,[dx,dz],27).indication,"red");
        assert.notEqual(controlledApproach(controls,at,[dx,dz],28).indication,approaching.indication);
      }
    }
  }
});

test("every stop plate stands in front of its mast on rotated and multi-lane junctions", () => {
  for (const shape of ["tee","cross"]) for (const rule of ["stop","minor-stop"]) for (const lanes of [2,4,6]) {
    const fixture=joinedFixture(shape,rule,lanes);
    const poles=fixture.junction.parts.filter(part=>part.color==="#929a95");
    const plateBack=.045/2;
    for (const control of streetControls(fixture.junction)) {
      const [x,,z]=control.anchor, [dx,dz]=control.inbound;
      const points=poles.map(part=>profilePoint(fixture.junction,fixture.spec,part.position.map((n,i)=>n*fixture.spec.piece.size[i])));
      const nearest=points.sort((a,b)=>Math.hypot(x-a[0],z-a[2])-Math.hypot(x-b[0],z-b[2]))[0];
      const rearFace=(nearest[0]-x)*dx+(nearest[2]-z)*dz-plateBack;
      assert.ok(Math.abs(rearFace-.08)<.001,"stop plate must touch the near face of its mast");
    }
  }
});

test("a minor-road stop controls only approaching north/south drivers", () => {
  for (const shape of ["tee","cross"]) for (const lanes of [2,4,6]) {
    const {junction,arms,spec}=joinedFixture(shape,"minor-stop",lanes);
    const controls=streetControls(junction);
    assert.equal(controls.length,shape==="tee"?1:2);
    for (const [i,{dx,dz}] of arms.entries()) {
      const [ax,az] = spec.arms[i];
      const shift=spec.median/2+spec.laneWidth/2;
      const at=profilePoint(junction,spec,[ax*(spec.piece.size[2]/2+7)+az*shift,spec.pavement,
        az*(spec.piece.size[2]/2+7)-ax*shift]);
      const detected=controlledApproach(controls,at,[dx,dz],0);
      assert.equal(detected?.indication,ax===0?"stop":undefined);
    }
  }
});

test("all permitted arm-to-arm turns keep a stock car's four wheels on connected pavement", async () => {
  await RAPIER.init();
  for (const shape of ["bend","tee","cross"]) for (const lanes of [2,4,6]) {
    const {junction,arms,objects,graph}=joinedFixture(shape,"signal",lanes);
    const world=makeWorld({objects});
    try {
      function approach(arm,inbound) {
        return graph.lanes.flatMap((l,i)=>l.road===arm.segment.id &&
          ((l.end.x-l.start.x)*arm.dx+(l.end.z-l.start.z)*arm.dz>0)===inbound ? [i] : []);
      }
      for(const from of arms) for(const to of arms) {
        if(from===to)continue;
        let turns=0;
        for (const start of approach(from,true)) for (const finish of approach(to,false)) {
          const route=lanePath(graph,{lane:start,t:0},{lane:finish,t:1});
          if (!route) continue;
          assert.ok(route.slice(1,-1).every(i=>graph.lanes[i].road===junction.id));
          turns++;
          const course=pilotCourse({points:routePoints(graph,route,graph.lanes[start].start,graph.lanes[finish].end)});
          for(let m=0;m<course.length;m+=.6) {
            const p=course.sample(m), a=course.sample(Math.max(0,m-.2)), b=course.sample(Math.min(course.length,m+.2));
            const h=Math.hypot(b.x-a.x,b.z-a.z),dx=(b.x-a.x)/h,dz=(b.z-a.z)/h;
            for(const [axle,track] of [[1.38,.84],[-1.22,.89]]) for(const side of [-track,track]) {
              const ray=new RAPIER.Ray({x:p.x+axle*dx-side*dz,y:p.y+.5,z:p.z+axle*dz+side*dx},{x:0,y:-1,z:0});
              const hit=world.castRayAndGetNormal(ray,1,true);
              assert.ok(hit && Math.abs(hit.toi-.5)<.035 && hit.normal.y>.97,
                shape+" "+lanes+" lanes, "+from.segment.id+" to "+to.segment.id+" at "+m.toFixed(1)+" m touched "+hit?.toi);
            }
          }
        }
        const forward=from.dx*to.dx+from.dz*to.dz<-.99;
        assert.equal(turns,forward ? lanes/2 : 1,shape+" direct turning choices");
      }
    } finally {world.free();}
  }
});
