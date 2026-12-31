import { benchSeats, catalogBenchSeats, benchDesigns, type BenchMount } from "../props/parkBench.ts";

type Site=Omit<BenchMount,"id">;
function place(site:Site,u:number,v:number) {
  const {x,y,z,yaw}=site,c=Math.cos(yaw),s=Math.sin(yaw);
  return {x:x+c*u+s*v,y,z:z-s*u+c*v,yaw};
}

export const pavilionFrame={half:5.74,n:34,bays:[2,13,25]};
export function pavilionPiers() {
  const {half,n,bays}=pavilionFrame;
  return bays.map(i=>half*(2*(i+.5)/n-1));
}
export const platformSeat={depth:3.93,top:.535,spacing:.675,pair:3.35,wing:.32};

export function forecourtBenches(site:Site,prefix="palm") {
  const along={park:-11.88,b01:-4.95,b02:4.9};
  return benchDesigns.flatMap(({piece,size,key})=>[-1,1].map((side,i)=>{
    const {x,y,z,yaw}=place(site,side*9.3,along[key]);
    return {piece,id:[prefix,key,i].join("-"),position:[x,y,z] as [number,number,number],
      size:[...size] as [number,number,number],yaw:yaw*180/Math.PI+(key==="b01"?180:0)};
  }));
}

export function trolleyBenches([x,y,z]:[number,number,number],yaw:number,pavilions:readonly Site[],prefix="palm") {
  const base={x,y:y+.4,z,yaw}, a=platformSeat;
  const seats:ReturnType<typeof benchSeats>=[];
  for(const side of [-1,1]) for(const wing of [-1,0,1]) for(const k of [-1,1]) {
    const mount=place(base,side*(2.3+1.6+a.depth),-69.5+wing*91*a.wing+k*a.pair);
    // The central armrest divides the row. Leave its cushion empty.
    seats.push(...benchSeats({...mount,id:[prefix,"rail",side,wing,k].join("-"),
      yaw:yaw-side*Math.PI/2},a.top,[-2,-1,1,2].map(i=>a.spacing*i)));
  }
  const piers=pavilionPiers();
  for(const [i,p] of pavilions.entries()) for(const k of [0,1]) for(const side of [-1,1]) {
    const mount=place(p,(piers[k]+piers[k+1])/2,side*.41);
    seats.push(...benchSeats({...mount,id:[prefix,"court",i,k,side].join("-"),
      yaw:p.yaw+(side<0?Math.PI:0)},.498,[-.9,0,.9]));
  }
  if(pavilions.length) seats.push(...forecourtBenches(pavilions[0],prefix).flatMap(catalogBenchSeats));
  return seats;
}
