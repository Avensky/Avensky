// Candidate selection only. No scene, physics or authored object allocation.
function inRing(ring,x,z){
 let yes=false;
 for(let i=0,j=ring.length-1;i<ring.length;j=i++){
  const [a,b]=ring[i],[c,d]=ring[j];
  if((b>z)!==(d>z)&&x<(c-a)*(z-b)/(d-b)+a)yes=!yes;
 }
 return yes;
}
export function marineIndex(district){
 const key=(x,z)=>Math.floor(x/125)+','+Math.floor(z/125);
 const tiles=new Map();
 for(const {origin:[x,z],geometry:g} of district.water){
  if(!['Polygon','MultiPolygon'].includes(g.type)||tiles.has(key(x,z)))throw Error('Invalid water mask');
  tiles.set(key(x,z),g.type==='Polygon'?[g.coordinates]:g.coordinates);
 }
 function water(x,z){
  return tiles.get(key(x,z))?.some(([shell,...holes])=>inRing(shell,x,z)&&!holes.some(r=>inRing(r,x,z)))??false;
 }
 // Call on sector changes. Depth, vessel clearance and species rules are
 // still required before presenting these anchors as actual wildlife.
 function candidates(x,z){
  const picks=[];
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
   const a=(Math.floor(x/125)+i)*125,b=(Math.floor(z/125)+j)*125;
   if(!tiles.has(key(a,b)))continue;
   for(const [u,v] of [[25,35],[90,30],[60,95]]){
    const p=a+u,q=b+v;
    if(water(p,q))picks.push([p,q]);
   }
  }
  return picks.sort(([a,b],[c,d])=>Math.hypot(x-a,z-b)-Math.hypot(x-c,z-d)).slice(0,24);
 }
 return {water,candidates};
}
