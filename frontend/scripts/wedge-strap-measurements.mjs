import { Box3, DoubleSide, Ray, Triangle, Vector3 } from 'three';

// UV charts survive the fit and subdivision. Tag each chart from the original
// model and measure the actual triangles emitted from that same patch of leather.
function charts(mesh) {
  const { position, uv } = mesh.geometry.attributes, index = mesh.geometry.index;
  const parent = Array.from({ length: position.count }, (_, i) => i);
  function root(i) { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; }
  const seams = new Map(), faces = [];
  for (let i = 0; i < position.count; i++) {
    const key = [Math.sign(position.getX(i)),Math.round(uv.getX(i)*1e6),Math.round(uv.getY(i)*1e6)].join(',');
    if (seams.has(key)) parent[i]=seams.get(key);
    else seams.set(key,i);
  }
  for (let i = 0; i < (index?.count ?? position.count); i += 3) {
    const face = [i,i+1,i+2].map(j => index?.getX(j) ?? j);
    const a=root(face[0]); parent[root(face[1])]=a; parent[root(face[2])]=a; faces.push(face);
  }
  const parts = new Map();
  for (const face of faces) {
    const id=root(face[0]);
    if (!parts.has(id)) parts.set(id,{ ids:new Set(), faces:[] });
    const part=parts.get(id); part.faces.push(face); face.forEach(i=>part.ids.add(i));
  }
  return [...parts.values()];
}

export function measureRegions(originals, fitted, heels, beforePositions) {
  const regions = [1,-1].map(side => {
    const box = new Box3().setFromPoints(beforePositions.filter(p=>Math.sign(p.x)===side));
    return { side,box,heel:[],sole:[], front:[],forefootAnchors:[],keeper:[], keeperRank:Infinity };
  });
  let offset=0, newOffset=0;
  for (let m=0; m<originals.length;m++) {
    const source=originals[m], output=fitted[m], old=charts(source), current=charts(output);
    for (const [sideIndex,region] of regions.entries()) {
      const { side,box }=region, size=box.getSize(new Vector3()), center=box.getCenter(new Vector3());
      const heelIds=new Set(heels[sideIndex].flat());
      const tracked=new Map();
      for (const part of old) {
        const indices=[...part.ids], bounds=new Box3().setFromPoints(indices.map(i=>beforePositions[i+offset]));
        if (Math.sign(bounds.min.x)!==side) continue;
        const c=bounds.getCenter(new Vector3()), d=bounds.getSize(new Vector3());
        const isHeel=indices.some(i=>heelIds.has(i+offset));
        const upper=!isHeel && bounds.min.z>box.min.z+.14*size.z && bounds.max.z<box.min.z+.97*size.z
          && d.z<.65*size.z && bounds.max.z>box.min.z+.63*size.z && bounds.min.y>box.min.y+.04*size.y;
        const sole=bounds.min.y<box.min.y+.22*size.y && bounds.min.z<box.min.z+.16*size.z && bounds.max.z>box.max.z-.16*size.z;
        if (!isHeel && !upper && !sole) continue;
        if (upper) for (const i of indices) {
          if (beforePositions[offset+i].z > box.min.z+.62*size.z) region.forefootAnchors.push([offset+i,newOffset+i]);
        }
        const rank=Math.abs(c.x-center.x);
        const keeper=upper && d.x<.25*size.x && d.z<.13*size.z && rank<.19*size.x;
        const info={ isHeel,sole,keeper,rank };
        for (const i of indices) tracked.set(i,info);
      }
      for (const part of current) {
        const original=[...part.ids].find(i=>tracked.has(i));
        if (original===undefined) continue;
        const info=tracked.get(original), fs=part.faces.map(f=>f.map(i=>i+newOffset));
        if (info.isHeel) region.heel.push(...fs);
        else if (info.sole) region.sole.push(...fs);
        else region.front.push(...fs);
        if (info.keeper && info.rank<region.keeperRank) {
          region.keeper=[...part.ids].map(i=>i+newOffset);
          region.keeperRank=info.rank;
        }
      }
    }
    offset+=source.geometry.attributes.position.count; newOffset+=output.geometry.attributes.position.count;
  }
  return regions;
}

export function toeAlignment(tree, post, vertices, region) {
  const crown=new Box3().setFromPoints(post.slice(post.length/2)).getCenter(new Vector3());
  const keeper=new Box3().setFromPoints(region.keeper.map(i=>vertices[i])).getCenter(new Vector3());
  const start=region.side>0?region.box.min.x-.01:region.box.max.x+.01;
  const down=new Ray(new Vector3(),new Vector3(0,-1,0));
  let toes=0, occupied=false;
  for (let d=0;d<=Math.abs(start-crown.x);d+=.00025) {
    down.origin.set(start+region.side*d,.28,crown.z);
    const skin=!!tree.raycastFirst(down,DoubleSide,0,.35);
    if (skin && !occupied) toes++;
    occupied=skin;
  }
  return { keeperSamples:region.keeper.length, medialToes:toes, gapOpen:!occupied,
    junctionDxMm:+(1000*Math.abs(keeper.x-crown.x)).toFixed(2), junctionDzMm:+(1000*Math.abs(keeper.z-crown.z)).toFixed(2) };
}

// Sample the rearmost skin-facing band at mirrored positions and fit a
// half-ellipse to its plan view. Only aggregate errors leave the runner.
export function ovalError(vertices, faces) {
  const box=new Box3().setFromPoints([...new Set(faces.flat())].map(i=>vertices[i]));
  const width=box.max.x-box.min.x, mid=(box.max.x+box.min.x)/2;
  function back(x) {
    let z=Infinity;
    for (const f of faces) for (let e=0;e<3;e++) {
      const a=vertices[f[e]],b=vertices[f[(e+1)%3]];
      if ((x-a.x)*(x-b.x)>0 || a.x===b.x) continue;
      z=Math.min(z,a.z+(b.z-a.z)*(x-a.x)/(b.x-a.x));
    }
    return z;
  }
  let best;
  for(let h=-6;h<=6;h++) {
    const cx=mid+width*h*.01, xs=Array.from({length:15},(_,i)=>(i-7)*width*.045);
    const zs=xs.map(x=>back(cx+x));
    if (!zs.every(Number.isFinite)) continue;
    const sym=Math.max(...zs.map((z,i)=>Math.abs(z-zs[14-i])));
    for(let n=0;n<=20;n++) {
      const rx=width*(.40+n*.0125), shape=xs.map(x=>Math.sqrt(1-(x/rx)**2));
      const avg=shape.reduce((a,b)=>a+b)/shape.length, zAvg=zs.reduce((a,b)=>a+b)/zs.length;
      const slope=shape.reduce((a,v,i)=>a+(v-avg)*(zs[i]-zAvg),0)/shape.reduce((a,v)=>a+(v-avg)**2,0);
      if (slope>=0) continue;
      const rms=Math.sqrt(zs.reduce((a,z,i)=>a+(z-zAvg-slope*(shape[i]-avg))**2,0)/zs.length);
      if (!best || rms<best.rms) best={ rms,sym };
    }
  }
  return best && { ellipseRmsMm:+(1000*best.rms).toFixed(2), maximumMirrorErrorMm:+(1000*best.sym).toFixed(2) };
}

export function referenceProfile(before,after,region) {
  const shoeCenter=region.box.getCenter(new Vector3()), shoeWidth=region.box.max.x-region.box.min.x;
  const centerline=region.forefootAnchors.filter(([i])=>Math.abs(before[i].x-shoeCenter.x)<.22*shoeWidth);
  const centerShift=centerline.map(([i,j])=>Math.hypot(before[i].x-after[j].x,before[i].z-after[j].z));
  const offsets=region.forefootAnchors.map(([i,j])=>Math.hypot(before[i].x-after[j].x,before[i].z-after[j].z));
  const heel=new Box3().setFromPoints([...new Set(region.heel.flat())].map(i=>after[i]));
  const center=heel.getCenter(new Vector3()), width=heel.max.x-heel.min.x;
  const back=region.heel.flat().map(i=>after[i]).filter(p=>Math.abs(p.x-center.x)<.12*width
    && p.z<heel.min.z+(heel.max.z-heel.min.z)*.35);
  return { frontPatternSamples:offsets.length, centerSamples:centerShift.length,
    centerPatternShiftMm:centerShift.length?+(Math.max(...centerShift)*1000).toFixed(3):null,
    frontPatternShiftMm:offsets.length?+(Math.max(...offsets)*1000).toFixed(3):null,
    crownRiseMm:back.length?+((Math.max(...back.map(p=>p.y))-heel.min.y)*1000).toFixed(2):null,
    archRiseToWidth:back.length?+((Math.max(...back.map(p=>p.y))-heel.min.y)/width).toFixed(3):null };
}

// Measure the finished strip from the outside. Samples in transverse planes
// catch kinks on either side even when the leather clears every skin triangle.
export function sideRunProfile(vertices, region) {
  const heelPoints = [...new Set(region.heel.flat())].map(i => vertices[i]);
  const bounds = new Box3().setFromPoints(heelPoints);
  const centers = [[],[]], span = bounds.max.z-bounds.min.z;
  for (let step=0;step<=12;step++) {
    const z = bounds.min.z+span*(.46+.44*step/12);
    const hits = [];
    for (const face of region.heel) for (let i=0;i<3;i++) {
      const a = vertices[face[i]], b = vertices[face[(i+1)%3]];
      if ((a.z-z)*(b.z-z)<=0 && Math.abs(a.z-b.z)>1e-8) hits.push(a.clone().lerp(b,(z-a.z)/(b.z-a.z)));
    }
    hits.sort((a,b) => a.x-b.x);
    let gap=0, split=0;
    for (let i=1;i<hits.length;i++) {
      if (hits[i].x-hits[i-1].x<=gap) continue;
      gap=hits[i].x-hits[i-1].x; split=i;
    }
    if (gap<.015) continue;
    for (const [k,group] of [hits.slice(0,split),hits.slice(split)].entries()) {
      centers[k].push(new Box3().setFromPoints(group).getCenter(new Vector3()));
    }
  }
  const tri = new Triangle(), closest = new Vector3();
  return centers.map((line,k) => {
    if (line.length!==13 || !region.sole.length) return { sections:line.length };
    const first=line[0], last=line.at(-1);
    const deflection=Math.max(...line.map(p=>p.distanceTo(first.clone().lerp(last,(p.z-first.z)/(last.z-first.z)))));
    const anchors=heelPoints.filter(p=>p.z>bounds.max.z-span*.15
      && (k ? p.x>last.x-.012 : p.x<last.x+.012));
    let contact=Infinity;
    for (const face of region.sole) {
      tri.set(...face.map(i=>vertices[i]));
      for (const p of anchors) contact=Math.min(contact,p.distanceTo(tri.closestPointToPoint(p,closest)));
    }
    return { sections:line.length, maxBendMm:+(deflection*1000).toFixed(2), soleDistanceMm:+(contact*1000).toFixed(2) };
  });
}
