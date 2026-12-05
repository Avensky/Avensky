import { BufferGeometry, DataTexture, Float32BufferAttribute, LinearFilter, LinearMipmapLinearFilter } from "three";

// A single cutout for the entire near batch. Fan the side shoots forward
// from the spine. The same alpha test cuts the branches in shadow passes.
export function pineSpray() {
  const n=128, pixels=new Uint8Array(n*n*4);
  for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
    const u=(x+.5)/n-.5, v=(y+.5)/n;
    const r=Math.abs(u), phase=(v-r*.51)*20+(u<0?.37:0);
    const leaf=Math.sin(phase*Math.PI)*.5+.5;
    const needle=Math.sin((v-r*.79)*415)*.5+.5;
    const edge=Math.min(v/.62,(1-v)/.38);
    const spread=(.45+.58*leaf+.24*needle)*edge;
    const solid=r<.5*spread+.015 || (v<.1 && u<-.38);
    const light=Math.round(154+65*leaf+36*needle);
    const shade=u<-.38 && v<.1 ? 255 : light;
    pixels.set([shade,shade,shade,solid?255:0],(y*n+x)*4);
  }
  const map=new DataTexture(pixels,n,n);
  map.generateMipmaps=true;
  map.magFilter=LinearFilter;
  map.minFilter=LinearMipmapLinearFilter;
  map.needsUpdate=true;
  return map;
}

// One indexed draw per grove. Each bough folds over a raised spine and
// droops towards the edge, with brighter new growth at its exposed tip.
export function pineGeometry(live:boolean, distant=false) {
  const positions:number[]=[], colors:number[]=[], indices:number[]=[], uv:number[]=[];
  function vertex(x:number,y:number,z:number,r:number,g:number,b:number,u=.04,v=.04) {
    if(!distant) uv.push(u,v);
    positions.push(x,y,z);
    colors.push(r,g,b);
    return positions.length/3-1;
  }
  const trunk=vertex(0,1,0,1.28,.67,.43);
  for(let j=0;j<6;j++) {
    const a=j*Math.PI/3;
    vertex(.035*Math.cos(a),0,.035*Math.sin(a),2.2,.56,.38);
    indices.push(j+1,trunk,(j+1)%6+1);
  }
  const tiers=distant?[6,6,6,6]:[8,7,7,6,6,5,5,4];
  tiers.forEach((count,layer)=>{
    const t=layer/(tiers.length-1);
    const y=.35+.65*t, radius=.485-.37*t;
    const stem=vertex(0,y,0,.58+.44*t,.72+.5*t,.65+.4*t,.5,0);
    for(let j=0;j<count;j++) {
      const a=j*2*Math.PI/count+layer*2.4;
      const x=Math.cos(a), z=Math.sin(a), twist=Math.sin(13*a+layer);
      const r=radius*(.88+.12*Math.cos(j*5.4+layer*8));
      const tipY=y-(.21-.1*t)+.025*twist;
      const shade=.83+.34*t+.16*twist;
      const tip=vertex(x*r,tipY,z*r,shade*1.32,shade*1.18,shade*.89,.5,1);
      if(distant) {
        indices.push(tip,stem,stem+1+(j+1)%count);
        continue;
      }
      const offset=r*(.36+.16*t);
      const spine=vertex(x*r*.51,tipY+.105-.043*t,z*r*.51,shade,shade,shade*.86,.5,.51);
      for(const side of [-1,1]) {
        const d=offset*side, length=r*(.59+.09*twist*side);
        const edge=vertex(x*length-z*d,tipY-.026+.024*side*twist,z*length+x*d,
          shade*.47,shade*.62,shade*.58,.5+.5*side,.62);
        if(side===1) indices.push(stem,edge,spine,spine,edge,tip);
        else indices.push(stem,spine,edge,spine,tip,edge);
      }
    }
  });
  // Sink ground cover into the planting site on steep slopes.
  if(live && !distant) for(let i=0;i<24;i++) {
    const a=i*2.4, r=.14+.25*Math.sin(i*17)**2;
    const x=r*Math.cos(a), z=r*Math.sin(a);
    const k=vertex(x-.008,-.04,z-.006,.38,.55,.32);
    vertex(x+.008,-.04,z+.006,.48,.7,.34);
    vertex(x+.032*Math.sin(i),.054+.023*Math.cos(i*8),z+.028,2.1,1.85,.8);
    indices.push(k,k+1,k+2);
  }
  const mesh=new BufferGeometry();
  mesh.setAttribute("position",new Float32BufferAttribute(positions,3));
  mesh.setAttribute("color",new Float32BufferAttribute(colors,3));
  if(!distant) mesh.setAttribute("uv",new Float32BufferAttribute(uv,2));
  mesh.setIndex(indices);
  mesh.computeVertexNormals();
  return mesh;
}
