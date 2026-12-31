import { BoxGeometry, BufferGeometry, CylinderGeometry, Float32BufferAttribute } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { recoveryParts } from "./recoveryModel.ts";

// Metres relative to the deck centre in trailer.rs. Local +Z points at the Sierra.
export const trailerAxles = [-.95, .05] as const;
export const trailerTrack = 1.98;
export const trailerTire = .32;

// A covered recovery car travels as freight. Its shape comes from sections of
// stretched fabric with a pinched hem and a shoulder line over the fenders.
function cover() {
  // z, half width, crown, hem height
  const stations = [
    [-2.056,.65,.49,.32],[-2.02,.79,.80,.32],[-1.92,.87,.96,.31],
    [-1.68,.90,.96,.32],[-1.47,.92,.94,.39],[-1.29,.93,.95,.43],
    [-1.06,.92,1.08,.42],[-.60,.89,1.36,.29],[-.47,.895,1.405,.30],
    [-.30,.90,1.43,.28],[.27,.89,1.43,.31],[.51,.899,1.39,.29],
    [.63,.895,1.345,.30],[1.15,.91,.954,.33],[1.28,.925,.926,.39],
    [1.52,.93,.90,.44],[1.75,.924,.855,.43],[2.02,.90,.79,.34],
    [2.22,.86,.742,.30],[2.34,.78,.65,.29],[2.38,.66,.43,.29],
  ];
  const verts: number[] = [], triangles: number[] = [];
  const columns = 15;
  for (const [i,[z,w,top,hem]] of stations.entries()) {
    const shoulder = Math.min(.84,top-.07);
    const ridge = Math.min(top-.05,shoulder+.045);
    const side = [
      [.99*w,hem],[w*1.003,hem+.018],
      [w+Math.sin(i*4.1)*.016,(hem+shoulder)/2],[w,shoulder],[w*.963,ridge],
      [.8*w,top-.05],[.67*w,top-.012]
    ];
    const arc = [...side.map(([x,y])=>[-x,y]),[0,top],...side.reverse()];
    for (const [j,[x,y]] of arc.entries()) {
      const a = verts.length/3;
      verts.push(x,y,z);
      if (i && j) triangles.push(a-columns-1,a-1,a, a-columns-1,a,a-columns);
    }
  }
  for (let i=1;i<columns-1;i++) {
    const f = verts.length/3-columns;
    triangles.push(0,i,i+1,f,f+i+1,f+i);
  }
  const shape = new BufferGeometry();
  shape.setAttribute("position",new Float32BufferAttribute(verts,3));
  shape.setAttribute("uv",new Float32BufferAttribute(new Float32Array(verts.length/3*2),2));
  shape.setIndex(triangles);
  shape.computeVertexNormals();
  return shape;
}

export function recoveryTrailerModel() {
  const {part,join,drum,dispose} = recoveryParts();
  const steel = "#a6b6c0", frame = "#263442", black = "#161d25", gold = "#e39016";
  const white = "#f3e9d3", red = "#f13724", orange = "#ff7618";
  const tire = new CylinderGeometry(.5,.5,1,20);
  // One wheel master, outside face on +X. Spin four instances independently
  // of the static, strapped car wheels and deck.
  part(black,0,0,0,.64,.21,.64,0,Math.PI/2,tire);
  part("#29323d",.095,0,0,.55,.036,.55,0,Math.PI/2,tire);
  part(steel,.114,0,0,.416,.026,.416,0,Math.PI/2,tire);
  part(frame,.13,0,0,.35,.012,.35,0,Math.PI/2,tire);
  for (let i=0;i<3;i++) part("#d2d9dc",.14,0,0,.022,.36,.048,i*Math.PI/3);
  part(black,.154,0,0,.135,.025,.135,0,Math.PI/2,drum);
  part(steel,.167,0,0,.088,.018,.088,0,Math.PI/2,drum);
  const wheel = join();

  // The socket follows the trailer, the receiver stays aligned to the pickup.
  // Run the drawbar under the socket so the ball remains visible at full lock.
  part(frame,0,-.629,-2.949,.126,.089,.50);
  part(steel,0,-.629,-2.99,.146,.106,.076);
  part(steel,0,-.58,-3.14,.084,.107,.084,0,0,drum);
  const receiver = join();

  // Steel flatbed, axle beam and inset runways. The top of each tire tucks
  // under the lip, leaving the frame rails clear of the tandem.
  part(frame,0,-.008,0,1.77,.18,5.369);
  part("#657580",0,.07,0,2.36,.057,5.4);
  for (const z of trailerAxles) part(black,0,-.33,z,1.97,.105,.105);
  for (const s of [-1,1]) {
    part(black,s*.722,.1,0,.372,.01,5.35);
    part(steel,s*1.156,.075,0,.036,.089,5.4);
    part(gold,s*1.162,.021,0,.036,.047,5.4);
    for (const z of [-2.03,1.58]) {
      const length = z<0 ? 1.306 : 2.24;
      part(frame,s*1.016,-.047,z,.301,.146,length);
      for (const side of [-1,1]) part(side<0?red:white,s*1.17,-.039,z+side*.154,.015,.062,.295);
    }
    part(black,s*.81,-.235,-.45,.084,.13,1.59);
    part(black,s*1.01,-.32,-1.345,.271,.44,.034);
    for (const z of [-2.54,-1.43,.55,2.55]) part(orange,s*1.172,.061,z,.016,.056,.112);

    // Folding ladder ramps in their travel latches.
    const x = s*.695;
    for (const edge of [-1,1]) part(frame,x+edge*.184,.49,-2.592,.049,.84,.062,-.13);
    for (let i=0;i<6;i++) part(steel,x,.18+i*.133,-2.553-i*.017,.34,.061,.042);
    part(gold,x,.895,-2.644,.411,.081,.08);
    part(steel,x,.104,-2.532,.117,.439,.117,0,Math.PI/2,drum);
    part(red,s*.998,-.033,-2.682,.267,.1,.036);
    part(white,s*.794,-.033,-2.682,.092,.1,.036);
    for (let i=0;i<3;i++) part(i===1?red:white,s*(.135+i*.21),-.039,-2.69,.2,.062,.02);

    // A-frame tongue with the coupler's socket centred at (0,−.1,4.2).
    const tongue = new BoxGeometry(.108,.115,Math.hypot(.88,1.51)).rotateY(-s*Math.atan2(.88,1.51));
    part(frame,s*.44,-.073,3.295,1,1,1,0,0,tongue);
    tongue.dispose();
    part(gold,s*.208,.169,2.878,.047,.35,.22);
    part(black,s*.168,.222,2.88,.27,.032,.27,0,Math.PI/2,drum);

  }
  part(steel,0,-.1,4.03,.155,.127,.393);
  part(steel,0,-.1,4.2,.151,.134,.151,0,0,drum);
  part(black,0,-.006,4.124,.078,.06,.219,.21);
  part(frame,0,-.023,2.886,.91,.131,.318);
  part(steel,0,.222,2.88,.176,.329,.176,0,Math.PI/2,drum);
  part(black,0,.222,2.88,.212,.204,.212,0,Math.PI/2,drum);
  part(steel,0,.32,2.56,.019,.02,.62);
  const bareDeck = join();

  // Only the contract vehicle uses these static wheels, cover and straps.
  for (const s of [-1,1]) {
    for (const z of [-1.16,1.57]) {
      part(black,s*.73,.415,z,.626,.216,.626,0,Math.PI/2,tire);
      part(steel,s*.848,.415,z,.385,.04,.385,0,Math.PI/2,tire);
      part(frame,s*.87,.415,z,.26,.02,.26,0,Math.PI/2,drum);
      part(gold,s*.73,.164,z+Math.sign(z)*.27,.25,.116,.144);
    }
  }
  const tarp = cover();
  part("#466e88",0,0,0,1,1,1,0,0,tarp);
  // Stitch down both roof panels and the weighted hem of the cover.
  const positions = tarp.attributes.position;
  const seams = new BufferGeometry(), stitching = [], indices = [];
  for (const [column,dy] of [[5,.004],[9,.004],[0,.001],[14,.001]]) {
    for (let i=column;i<positions.count;i+=15) {
      const x=positions.getX(i), y=positions.getY(i)+dy, z=positions.getZ(i);
      const j = stitching.length/3;
      if (column===0 || column===14) {
        const side = Math.sign(x);
        stitching.push(x+side*.004,y,z, x+side*.017,y+.019,z);
      } else stitching.push(x-.007,y,z, x+.007,y,z);
      if (i>column) {
        if (column===14) indices.push(j-2,j-1,j, j,j-1,j+1);
        else indices.push(j-2,j,j-1, j,j+1,j-1);
      }
    }
  }
  seams.setAttribute("position",new Float32BufferAttribute(stitching,3));
  seams.setAttribute("uv",new Float32BufferAttribute(new Float32Array(stitching.length/3*2),2));
  seams.setIndex(indices);
  seams.computeVertexNormals();
  part("#284558",0,0,0,1,1,1,0,0,seams);
  seams.dispose();
  // Straps cradle the front and rear overhangs. Keep each run tangent to
  // the fabric, then lead it down to the outboard ratchet on the deck.
  for (const [z,w,y] of [[-1.68,.90,.96],[2.02,.90,.79]]) {
    part(orange,0,y+.007,z,1.24,.022,.087);
    for (const s of [-1,1]) {
      const shoulder = Math.min(.84,y-.07);
      const angle = Math.atan2(y-shoulder,w-.6);
      part(orange,s*(w+.62)/2,(y+shoulder)/2+.014,z,Math.hypot(w-.6,y-shoulder),.023,.087,0,-s*angle);
      part(orange,s*.963,(shoulder+.115)/2,z,.022,Math.hypot(shoulder-.095,.11),.087,0,s*.11/(shoulder-.095));
      part(frame,s*.999,.248,z,.045,.139,.116);
      part(steel,s*1.024,.238,z,.023,.091,.085);
      part(steel,s*1.023,.138,z,.116,.065,.154);
    }
  }
  const coveredCar = join();
  const body = mergeGeometries([bareDeck, coveredCar]);
  coveredCar.dispose();
  dispose(); tire.dispose(); tarp.dispose();
  return {body,bareDeck,wheel,receiver};
}
