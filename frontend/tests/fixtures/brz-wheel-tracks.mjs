// Static stock BRZ tire-center rays along the GPS chords. Dimensions come from vehicle_setup.rs.
import RAPIER from "@dimforge/rapier3d-compat";

export function wheelTracks(points, decks, pavement, spacingM = 0.025, onPavementMiss, lateralOffsetM = 0) {
  const tracks = {};
  for (const [axle,along,width] of [["F",1.38,1.68],["R",-1.22,1.78]]) {
    for (const [side,sign] of [["L",-1],["R",1]]) {
      const stats={rays:0,missingDeck:0,missingPavement:0,maxErrorM:0,worst:null,maxAdjacentStepM:0,step:null};
      tracks[axle+side]=stats;
      let station=0;
      for (let i=1;i<points.length;i++) {
        const a=points[i-1], b=points[i], length=Math.hypot(b.x-a.x,b.z-a.z);
        const dx=(b.x-a.x)/length,dz=(b.z-a.z)/length, steps=Math.ceil(length/spacingM);
        // At each chord boundary test both incident headings, with +Z forward.
        let previous=null;
        for (let j=0;j<=steps;j++) {
          const distance=length*j/steps;
          const across = sign * width / 2 + lateralOffsetM;
          const x=a.x+dx*(distance+along)+dz*across;
          const z=a.z+dz*(distance+along)-dx*across;
          const y=a.y+(b.y-a.y)*j/steps;
          const ray=new RAPIER.Ray({x,y:y+3,z},{x:0,y:-1,z:0});
          stats.rays++;
          if (!decks.castRay(ray,6,true)) stats.missingDeck++;
          const hit=pavement.castRay(ray,6,true);
          if (!hit) {
            stats.missingPavement++;
            stats.firstPavementMiss ??= {stationM:station+distance,x,y,z};
            // Sample number distinguishes the two headings tested at a chord boundary.
            onPavementMiss?.(axle+side,ray,stats.rays,station+distance);
            previous=null;
            continue;
          }
          const delta=3-hit.toi;
          const road=hit.collider.parent().userData.id, surfaceY=y+delta;
          if (previous && road!==previous.road && Math.abs(surfaceY-previous.y)>stats.maxAdjacentStepM) {
            stats.maxAdjacentStepM=Math.abs(surfaceY-previous.y);
            stats.step={fromStationM:previous.station,toStationM:station+distance,
              fromRoad:previous.road,toRoad:road,changeM:surfaceY-previous.y};
          }
          previous={y:surfaceY,road,station:station+distance};
          if (Math.abs(delta)>stats.maxErrorM) {
            stats.maxErrorM=Math.abs(delta);
            stats.worst={stationM:station+distance,x,z,deltaM:delta,road};
          }
        }
        station+=length;
      }
    }
  }
  return tracks;
}
