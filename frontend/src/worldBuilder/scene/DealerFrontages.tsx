import { memo, useEffect, useMemo } from "react";
import { CanvasTexture, Color, DoubleSide, SRGBColorSpace } from "three";
import type { LayoutObject } from "../document/layoutDocument";
import { accessId, districtSite, type DealerLocation } from "../generation/dealerLocations";
import { dealerPaint } from "../generation/dealerSurface";
import { DealerBikes } from "./DealerBikes";

// One facade atlas per active store. The authored building underneath is
// always solid, including in collision view or if a texture is unavailable.
function frontage(site: DealerLocation) {
  const canvas=document.createElement("canvas");
  canvas.width=1024;
  canvas.height=256;
  const g=canvas.getContext("2d");
  if(!g) return;
  const {color,style}=site;
  g.fillStyle=color;
  g.fillRect(0,0,1024,256);
  if (style==="brick") {
    g.fillStyle="#a4563b";
    for(let y=0;y<256;y+=12) for(let x=0;x<1048;x+=32) g.fillRect(x-(y%24?16:0),y,31,11);
  }
  const sheen=g.createLinearGradient(0,75,0,240);
  sheen.addColorStop(0,"#223942");
  sheen.addColorStop(.36,"#74979b");
  sheen.addColorStop(.62,"#3e5960");
  sheen.addColorStop(1,"#14272e");
  for (const x of [24,650]) {
    g.fillStyle="#19282b";
    g.fillRect(x,74,350,174);
    g.fillStyle=sheen;
    for (let j=0;j<6;j++) g.fillRect(x+5+j*57,79,53,161);
    g.fillStyle="#22353a";
    g.fillRect(x,117,350,5);
    g.fillStyle="#fae9b0";
    for (let j=0;j<3;j++) g.fillRect(x+20+j*114,84,81,3);
  }
  if(style==="timber") {
    g.fillStyle="#be8a5c";
    for(let i=0;i<10;i++) g.fillRect(10+i*15,66,6,190);
  }
  if(style==="arcade") {
    g.strokeStyle="#e2cc99"; g.lineWidth=9;
    for(const x of [112,286,738,912]){
      g.beginPath(); g.arc(x,166,82,Math.PI,2*Math.PI); g.stroke();
    }
  }
  if(style==="sport" || style==="cycle"){
    g.fillStyle=style==="sport"?"#f6f0e0":"#f3a453";
    g.beginPath(); g.moveTo(0,64); g.lineTo(220,64); g.lineTo(55,238); g.lineTo(0,238); g.fill();
  }
  g.fillStyle="#17282d";g.fillRect(20,10,984,53);
  g.fillStyle="#f8f6e8";g.font="bold 36px sans-serif";g.textAlign="center";
  g.fillText(site.name.toUpperCase(),site.id==="convoy"?360:512,49,site.id==="convoy"?640:926);
  if(site.id==="convoy"){
    g.fillStyle="#f3bd61";g.font="bold 26px sans-serif";
    g.fillText("MESA CYCLES",848,46,274);
  }
  g.fillStyle="#243238";g.fillRect(389,75,246,181);
  for(let y=122;y<256;y+=10){g.fillStyle="#58696a";g.fillRect(393,y,238,8);}
  g.fillStyle="#ffd682";g.font="bold 21px sans-serif";
  g.fillText("SERVICE  •  STOP",512,105,218);
  const texture=new CanvasTexture(canvas);
  texture.colorSpace=SRGBColorSpace;
  return texture;
}

const SalesBuilding=memo(function SalesBuilding({item,site,land}:{
  item:LayoutObject;site:DealerLocation;land:LayoutObject[];
}) {
  const sign=useMemo(()=>frontage(site),[site]);
  useEffect(()=>()=>sign?.dispose(),[sign]);
  const h=item.size[1];
  return <>
    <group position={item.position} rotation-y={item.yaw*Math.PI/180}>
      {sign && <mesh position={[0,h/2,-11.974]}>
        <planeGeometry args={[32,h]}/>
        <meshBasicMaterial map={sign} toneMapped={false}/>
      </mesh>}
      <mesh position={[0,h-.09,-15]}>
        <boxGeometry args={[32,.18,6.04]}/>
        <meshStandardMaterial color={site.style==="sport"?"#efecdd":"#25373c"}/>
      </mesh>
    </group>
    {site.bikes && <DealerBikes item={item} land={land} annex={site.id==="convoy"}/>}
  </>;
});

const Pavement=memo(function Pavement({item,land}:{item:LayoutObject;land:LayoutObject[]}) {
  const buffers=useMemo(()=>{
    const positions:number[]=[],colors:number[]=[];
    for(const [hex,vertices] of dealerPaint(land,item)) {
      const color=new Color(hex);
      for(let i=0;i<vertices.length;i+=3){
        positions.push(vertices[i],vertices[i+1],vertices[i+2]);
        colors.push(color.r,color.g,color.b);
      }
    }
    return [new Float32Array(positions),new Float32Array(colors)];
  },[land,item]);
  if (!buffers[0].length) return null;
  return <mesh name="Dealer pavement">
    <bufferGeometry>
      <bufferAttribute attach="attributes-position" args={[buffers[0],3]}/>
      <bufferAttribute attach="attributes-color" args={[buffers[1],3]}/>
    </bufferGeometry>
    <meshBasicMaterial vertexColors side={DoubleSide} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-1}/>
  </mesh>;
});

// The road paint and display fixtures require actual resident authored anchors.
// An older saved room without them must never receive phantom dealerships.
export function DealerFrontages({source,visible}:{source:LayoutObject[];visible:LayoutObject[]}) {
  const land=useMemo(()=>source.filter(o=>o.terrain && o.id.startsWith("binational-land-")),[source]);
  const pads=useMemo(()=>visible.filter(o=>o.id.startsWith("auto-row-") &&
    (o.id===accessId || (o.piece==="repair-shop" && o.solid && o.parts.length===1))),[visible]);
  return <>{pads.map(item=>{
    const site=districtSite(item.id);
    return <group key={item.id}>
      <Pavement item={item} land={land}/>
      {site && <SalesBuilding item={item} site={site} land={land}/>}
    </group>;
  })}</>;
}
