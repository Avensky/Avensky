import { charted } from "./harborChartGeometry";
import {memo,useMemo} from "react";
import {useWorldStore} from "../../store/world/worldStore";
import type {WorldLayout} from "../../worldBuilder/document/layoutDocument";

export const HarborChart=memo(function HarborChart({layout,range}:{layout:WorldLayout,range:number}){
  const bits=useWorldStore(s=>s.sectorChart);
  const fog=useMemo(()=>{
    let path="";
    for(let row=0;row<8;row++)for(let col=0;col<8;col++){
      const x=col*100-400,z=row*100-400;
      if(!charted(bits,x,z))path+=`M${x} ${z}h100v100h-100Z`;
    }
    return path;
  },[bits]);
  const sites=useMemo(()=>layout.objects.filter(o=>["fuel-station","repair-shop","service-center"].includes(o.piece)&&
    charted(bits,o.position[0],o.position[2])),[layout,bits]);
  return <g pointerEvents="none">
    <path d={fog} fill="#070e15" opacity=".86" aria-label="Unsurveyed sectors"/>
    {sites.map(o=><g key={o.id} transform={`translate(${o.position[0]} ${o.position[2]}) scale(${range/115})`} aria-label={o.name}>
      <title>{o.name}</title><rect x="-2.5" y="-2.5" width="5" height="5" rx=".6" fill="#111a20" stroke="var(--app-accent)" strokeWidth=".35"/>
      <text textAnchor="middle" y="1.25" fill="#e5eded" fontSize="3.5" fontWeight="bold">{o.piece==="fuel-station"?"F":o.piece==="repair-shop"?"R":"+"}</text>
    </g>)}
  </g>;
});
