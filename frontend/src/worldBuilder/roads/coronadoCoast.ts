import { strandWaterRings } from "./strandShore.ts";

type CoastStop = {name:string; point:[number,number]; detail:string};

// Shoreline review markers, in perimeter order from the Del's beach around
// North Island to the bay side of the Strand. Positions are on vertices of
// the 2025 county area-water footprint. They are not navigation nodes.
export const coronadoCoastStops:CoastStop[] = [
  {name:"Beach at the Del", point:[-1474.95,4137.53],
    detail:"The Pacific beach fronts Hotel del Coronado. The Victorian building sits inland of the sand."},
  {name:"Central Beach", point:[-2041.96,3755.21],
    detail:"This open beach follows Ocean Boulevard between R.H. Dana Place and the main lifeguard tower."},
  {name:"North Beach", point:[-2763.28,3399.42],
    detail:"The wide beach curves west toward the North Island end of Ocean Boulevard."},
  {name:"North Island ocean shore", point:[-4346.21,3173.93],
    detail:"The Pacific shore continues along North Island. This marker follows the waterline only."},
  {name:"Bay entrance", point:[-5701.56,3614.14],
    detail:"The North Island shore turns into the entrance channel. Point Loma is across the water."},
  {name:"North Island bayshore", point:[-4147.18,245.75],
    detail:"The shoreline rounds the north side of the peninsula inside San Diego Bay."},
  {name:"Ferry Landing", point:[-635.03,1863.72],
    detail:"The First Street waterfront faces downtown San Diego across the bay."},
  {name:"Tidelands Park", point:[-163.78,2908.83],
    detail:"The eastern shoreline reaches the park beside the Coronado Bridge landing."},
  {name:"Glorietta Bay Park", point:[-513.19,4525.99],
    detail:"The sheltered bay shore meets the park and continues south beside the Silver Strand."},
];

// Extract the open arc from the mapped water polygon. Its closing edge on
// the county crop and its mainland shore do not describe the peninsula.
function coastOutline() {
  const indexOfStop = (ring:number[][], stop:CoastStop) => ring.findIndex(
    ([x,z]) => x === stop.point[0] && z === stop.point[1]);
  const [first, next] = coronadoCoastStops;
  const last = coronadoCoastStops[coronadoCoastStops.length - 1];
  for (const ring of strandWaterRings) {
    const start = indexOfStop(ring, first), via = indexOfStop(ring, next), end = indexOfStop(ring, last);
    if (start < 0 || via < 0 || end < 0) continue;
    const forward = (i:number) => (i - start + ring.length) % ring.length;
    const direction = forward(via) < forward(end) ? 1 : -1;
    const steps = direction === 1 ? forward(end) : ring.length - forward(end);
    return Array.from({length:steps + 1}, (_,i) => ring[(start + direction * i + ring.length) % ring.length]);
  }
  return [];
}

export const coronadoCoastOutline = coastOutline();
