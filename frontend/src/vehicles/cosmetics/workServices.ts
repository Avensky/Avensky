import { garageWrap } from "./garageStyles.ts";
import { printCrop } from "./printCrop.ts";

// Side markings only. These hosts already have individually measured work
// panels. A livery grants neither vehicle access nor equipment controls.
export const serviceAspect = 8 / 3;
export type WorkService = Readonly<{ id:string; label:string; url:string }>;

function marking(id:string, label:string, ink:string, accent:string, symbol:string):WorkService {
  // The card and both material projections share one piece of artwork.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="768" height="288" viewBox="0 0 768 288">
    <path fill="${ink}" stroke="#f7faf6" stroke-width="7" d="M5 5H763V239L719 283H5Z"/>
    <path fill="${accent}" d="M8 8H246L185 280H8Z M246 226H760V238L736 262H238Z"/>
    <path fill="${ink}" d="M635 223H660L640 266H615Z M682 223H707L687 266H662Z"/>
    <g transform="translate(116 144)" fill="${ink}">${symbol}</g>
    <g font-family="Arial, Helvetica, sans-serif" font-weight="900">
      <text x="268" y="81" font-size="37" fill="${accent}" letter-spacing="6">AVENSKY</text>
      <path stroke="${accent}" stroke-width="5" d="M525 66H727"/>
      <text x="250" y="188" font-size="97" fill="#ffffff" textLength="480"
        lengthAdjust="spacingAndGlyphs">${label.toUpperCase()}</text>
    </g>
  </svg>`;
  return {id,label,url:"data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg)};
}

const works = marking("public-works","Public Works","#17293b","#ffb532",
  '<path d="M65 -69A46 46 0 0 0 3 -11L-65 49A22 22 0 1 0 -34 80L26 10A46 46 0 0 0 85 -47L50 -15L20 -37Z"/>'+
  '<circle cx="-49" cy="65" r="9" fill="#ffb532"/>');
const water = marking("water-service","Water Service","#083361","#62e4fc",
  '<path d="M0 -92C-18 -58 -66 -12 -66 23A66 66 0 0 0 66 23C66 -12 18 -58 0 -92Z"/>'+
  '<path d="M-40 19Q-38 54 -7 61" stroke="#62e4fc" stroke-width="12" stroke-linecap="round" fill="none"/>');
const parcel = marking("parcel-delivery","Parcel Delivery","#302264","#ffb579",
  '<path d="M-84 -42L0 -86L84 -42L0 2Z M-84 -31L-6 10V89L-84 48Z M84 -31L6 10V89L84 48Z"/>'+
  '<path d="M-40 -63L42 -20V16" fill="none" stroke="#ffb579" stroke-width="14"/>');
const refuse = marking("sanitation","Sanitation","#073d36","#b9ea6a",
  '<path d="M-63 -41H63L51 73Q50 84 38 84H-38Q-50 84 -51 73Z M-75 -50V-69H-28V-86H28V-69H75V-50Z"/>'+
  '<path d="M-27 -19L-23 59 M0 -19V59 M27 -19L23 59" stroke="#b9ea6a" stroke-width="11"/>');

const hosts = new Map<string, readonly WorkService[]>([
  ["stage-van", [water,works,parcel]],
  ["stage-heavy-truck-03", [works]],
  ["stage-garbage-truck", [refuse]],
]);

export function workServices(id:string):readonly WorkService[] {
  return hosts.get(id) ?? [];
}

export type WorkChoice = { art:string; crop:string; service?:string };

// Keep personal artwork under the removable service layer. Only a known
// service ID may be restored. URLs never enter player storage.
export function workChoice(id:string, saved?:Partial<WorkChoice> | null):WorkChoice {
  const crop=printCrop(saved?.crop);
  const personal=saved?.art && garageWrap(saved.art) && crop!=="factory"
    ? {art:saved.art,crop} : {art:"",crop:"centerpiece"};
  const service=workServices(id).find(s=>s.id===saved?.service);
  return service ? {...personal,service:service.id} : personal;
}
