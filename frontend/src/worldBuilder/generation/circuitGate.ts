import { colliderBox } from "./excavation.ts";

// Both city circuits leave the parking junction heading east.
export function circuitGate(id:string,name:string) {
  const gate=colliderBox(id,"bay-stripe",[12,.046,-122],[9,.02,1.2],"#faf6e6",90,false);
  gate.name=name+" · start / finish";
  gate.parts=[];
  for(let row=0;row<2;row++) for(let k=0;k<16;k++)
    gate.parts.push({shape:"box",position:[(k+.5)/16-.5,.5,row/2-.25],size:[1/16,1,.5],
      color:(row+k)%2?"#fbf6e2":"#192329",solid:false});
  return gate;
}
