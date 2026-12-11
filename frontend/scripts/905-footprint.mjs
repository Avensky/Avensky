// Generated game metres only. A common footprint does not grant a GPS turn.
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { terrainFaces } from "../src/worldBuilder/generation/landSurvey.ts";

const cross = (a,b,p) => (b[0]-a[0])*(p[2]-a[2]) - (b[2]-a[2])*(p[0]-a[0]);
const round = value => Number(value.toFixed(6));
function area(poly) {
  let sum = 0;
  for (let i=2; i<poly.length; i++) sum += cross(poly[0],poly[i-1],poly[i]);
  return Math.abs(sum)/2;
}

// Preserve the first face's Y through every cut. The second face is affine,
// so even a tilted crossing can be split exactly at a given height difference.
export function clip(poly, distance) {
  const result = [];
  let a = poly.at(-1);
  for (const b of poly) {
    const u = distance(a), v = distance(b);
    if ((u<0)!==(v<0)) result.push(a.map((n,i)=>n+(b[i]-n)*u/(u-v)));
    if (v>=0) result.push(b);
    a = b;
  }
  return result;
}

function intersect(poly, face) {
  const sign = Math.sign(cross(...face));
  for (const [i,a] of face.entries()) {
    const b = face[(i+1)%3];
    poly = clip(poly,p=>sign*cross(a,b,p));
  }
  return poly;
}

function triangles(item) {
  const faces = [...terrainFaces([item])];
  if (!faces.length || faces.some(f=>!(area(f)>1e-9))) throw Error("Invalid pavement: "+item.id);
  // Summing intersections is valid only if each ribbon covers itself once.
  for (const [i,f] of faces.entries()) {
    for (let j=0; j<i; j++) {
      if (area(intersect(f,faces[j]))>1e-8) throw Error("Overlapping faces: "+item.id);
    }
  }
  return faces;
}

export function compareFootprints(ramp, other) {
  const first = triangles(ramp), second = triangles(other);
  const rampArea = first.reduce((sum,f)=>sum+area(f),0);
  let common = 0, higher = 0, lower = 0, low, high;
  for (const f of first) for (const g of second) {
    const poly = intersect(f,g), shared = area(poly);
    if (shared<=1e-9) continue;
    const [a,b,c] = g, det = cross(a,b,c);
    const rise = p => a[1]-p[1]+((b[1]-a[1])*cross(a,p,c)+(c[1]-a[1])*cross(a,b,p))/det;
    common += shared;
    const values = poly.map(rise);
    for (const [i,delta] of values.entries()) {
      const [x,,z] = poly[i];
      if (!low || delta<low.delta) low = {delta,x,z};
      if (!high || delta>high.delta) high = {delta,x,z};
    }
    // Match the 0.01 mm tie band in review-905, including constant planes.
    for (const sign of [1,-1]) {
      if (!values.some(v=>sign*v>1e-5)) continue;
      const part = area(clip(poly,p=>sign*rise(p)-1e-5));
      if (sign===1) higher += part;
      else lower += part;
    }
  }
  return {
    ramp:ramp.id, other:other.id, rampM2:round(rampArea), commonM2:round(common),
    rampOnlyM2:round(rampArea-common), otherAboveM2:round(higher), otherBelowM2:round(lower),
    tiedM2:round(Math.max(0,common-higher-lower)),
    otherMinusRampM:common ? [round(low.delta),round(high.delta)] : null,
    extremaXZ:common ? [low,high].map(p=>[round(p.x),round(p.z)]) : null,
  };
}

export function reviewFootprint(objects) {
  function ribbon(prefix) {
    const rows = objects.filter(o=>o.id.startsWith(prefix) && o.terrain?.traffic);
    if (rows.length!==1) throw Error("Expected one traffic ribbon for "+prefix);
    return rows[0];
  }
  return {basis:"generated_game_geometry",
    ...compareFootprints(ribbon("bi-i5-905-ramp-"),ribbon("bi-sr905-west-"))};
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const { binationalRoads } = await import("../src/worldBuilder/roads/binationalRoads.ts");
  console.log(JSON.stringify(reviewFootprint(binationalRoads().objects),null,2));
}
