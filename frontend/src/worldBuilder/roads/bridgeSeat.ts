// Across the width of a bridge, tie the compacted fill under the soffit
// to the actual edge of the lower carriageway. The toe can follow a bend.
// Coordinates are metres, [station along span, height, lateral offset].
type P = [number,number,number];
type Section = [P,P,P];
const fixed=(n:number)=>+n.toFixed(5);
export function fitBridgeSeat(rows:Section[],axis:"x"|"z"="x") {
  const soil:P[][]=[];
  const point=([x,y,z]:P):P=>axis==="x"?[x,y,z]:[z,y,x];
  const direction=Math.sign(rows[0]?.[1][0]-rows[0]?.[0][0]);
  if(!direction || rows.length<2) throw Error("Empty seat");
  rows.forEach(([rear,heel,toe],i)=>{
    if(![rear,heel,toe].every(p=>p.every(Number.isFinite) && p[2]===rear[2]) ||
       direction*(heel[0]-rear[0])<=0 || direction*(toe[0]-heel[0])<=0 ||
       toe[1]>heel[1] || (i && rear[2]<=rows[i-1][0][2])) throw Error("Invalid bearing section");
    if(!i) return;
    for(let j=0;j<2;j++) {
      const a=rows[i-1][j], b=rows[i][j], c=rows[i][j+1], d=rows[i-1][j+1];
      if((direction>0)===(axis==="x")) soil.push([a,b,c].map(point),[a,c,d].map(point));
      else soil.push([a,c,b].map(point),[a,d,c].map(point));
    }
  });
  return soil;
}

function sample(rows:number[][],s:number) {
  const i=rows.findIndex(row=>row[0]>=s);
  if(i===0 && rows[0][0]===s) return rows[0];
  if(i<=0) throw Error("Missing shoulder survey");
  const a=rows[i-1],b=rows[i];
  return a.map((v,j)=>v+(b[j]-v)*(s-a[0])/(b[0]-a[0]));
}

export function buildPalmSeats(p:{south:number[][];north:number[][];palm:number[][]}) {
  const near=14647.5, far=14675.3, depth=1.2;
  const soil:P[][]=[], panels:number[][][]=[];
  for(const [back,heel] of [[7015.635,7034],[7128,7112]]) {
    const west=back<heel;
    const face:number[][]=[];
    const sections=[14635.387,14639,14643,near,14660,14672,far,14679,14682,14686].map((z):Section=>{
      const [,x,level]=sample(west?p.south:p.north,z);
      // Leave the 6.5 m southbound loop acceleration lane free as well.
      const toe=fixed(x+(west?-16.55:9.45)), ground=fixed(level-.25);
      const edge=Math.max(near,Math.min(far,z));
      const fall=Math.abs(z-edge)/(z<near?near-14635.387:14686-far);
      // Match the underside plane from north curb to south bicycle path.
      const at=(u:number)=>{
        const y=sample(p.palm,u)[1]-depth-.18+.01*(edge-near)/(far-near);
        return fixed(y+(1.8-y)*fall);
      };
      if(edge===z) face.push([z,heel,at(heel),toe,ground]);
      return [[back,at(back),z],[heel,at(heel),z],[toe,Math.min(ground,at(heel)),z]];
    });
    soil.push(...fitBridgeSeat(sections));
    panels.push(face);
  }
  return {depth,soil,panels};
}
