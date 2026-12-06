import {
  BufferGeometry, CanvasTexture, Color, DoubleSide, Float32BufferAttribute,
  MeshStandardMaterial, SRGBColorSpace,
} from "three";
import type { ModelAsset, ModelMask } from "./modelCatalog";

type Point = [number, number, number];
const tile = 128;
const geometryCache = new Map<string, BufferGeometry>();
let facadeMaterial: MeshStandardMaterial | undefined;
let ghostMaterial: MeshStandardMaterial | undefined;

// Sixteen original, repeatable bays share one atlas and one draw per exterior.
// A bay is a real-world window spacing, so narrow alley faces retain their scale.
export function cityExteriorMaterial(ghost: boolean) {
  if (ghost) return ghostMaterial ??= new MeshStandardMaterial({
    color: "#67c5ff", transparent: true, opacity: .4, depthWrite: false, side: DoubleSide,
  });
  if (facadeMaterial) return facadeMaterial;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 4 * tile;
  const ctx = canvas.getContext("2d")!;
  for (let i = 0; i < 16; i++) {
    ctx.save();
    ctx.translate(i % 4 * tile, Math.floor(i / 4) * tile);
    const rect = (x: number,y: number,w: number,h: number,color: string) => {
      ctx.fillStyle = color;
      ctx.fillRect(x,y,w,h);
    };
    const industrial = i >= 8 && i <= 11;
    const shop = i === 1 || i === 5;
    const door = i === 2 || i === 6 || i === 10;
    rect(0,0,tile,tile,i === 15 ? "#ffffff" : industrial ? "#c0b4a3" : "#d4b7a7");
    if (i < 12) {
      for (let row = 0; row < 16; row++) {
        const y = row * 8;
        rect(0,y,128,1,"#aa9e94");
        for (let x = row % 2 * 13; x < 128; x += 26) rect(x,y,1,8,"#ab9c92");
      }
      const curtain = i === 7;
      const x = curtain ? 2 : shop || industrial ? 8 : 26;
      const y = curtain ? 4 : shop ? 28 : 23;
      const width = 128 - 2*x;
      const height = curtain ? 113 : door ? 105 : shop ? 82 : 68;
      rect(x-4,y-4,width+8,height+8,"#a59081");
      rect(x-1,y-1,width+2,height+2,"#302f30");
      const glass=ctx.createLinearGradient(0,y,width,height+y);
      glass.addColorStop(0,i % 4 === 3 ? "#8e9a9e" : "#9bb0b8");
      glass.addColorStop(.55,"#657982");
      glass.addColorStop(1,i % 4 === 3 ? "#ad9b83" : "#344750");
      ctx.fillStyle=glass; ctx.fillRect(x+3,y+3,width-6,height-6);
      const panes = industrial ? 4 : shop ? 3 : 2;
      for (let col=1; col<panes; col++) rect(x+width*col/panes-1,y,2,height,"#40494a");
      rect(x,y+height*(industrial ? .48 : .34),width,3,"#434b4b");
      rect(x-5,y-5,width+10,4,"#e1d2be");
      if (!door) rect(x-5,y+height+1,width+10,5,"#cbbdad");
      if (shop) {rect(3,9,122,15,"#374d4a");rect(5,22,118,3,"#bda984");}
      if (door) rect(x+width*.63,90,3,11,"#d8cbb0");
      rect(0,122,128,6,industrial ? "#958c7d" : "#ada199");
    } else if (i===12 || i===13) {
      rect(0,0,128,128,i===12 ? "#666c6d" : "#988c80");
      for(let y=4;y<128;y+=12) rect(0,y,128,2,i===12 ? "#575d5c" : "#84796e");
    } else if(i===14) {
      rect(0,0,128,128,"#d6c5ae");rect(0,24,128,5,"#a99c8b");rect(0,87,128,9,"#ab9d8b");
    }
    ctx.restore();
  }
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  facadeMaterial = new MeshStandardMaterial({map, vertexColors: true, roughness: .86, side: DoubleSide});
  return facadeMaterial;
}

const farMaterials = new Map<string, MeshStandardMaterial>();
export function exterior(asset: ModelAsset, mask: ModelMask, far = false) {
  const key = (far ? "far:" : "middle:") + asset.id + [mask.floor,mask.walls,mask.roof,mask.details].map(Number).join("");
  const existing = geometryCache.get(key);
  if (existing) return existing;
  const positions: number[] = [], colors: number[] = [], uv: number[] = [];
  const paint = new Color();
  function triangle(a: Point,b: Point,c: Point,cell: number,tint: string, corners: number[]) {
    paint.set(tint);
    const coords = [[0,0],[1,0],[1,1],[0,1]];
    for (const [i,p] of [a,b,c].entries()) {
      positions.push(...p); colors.push(paint.r,paint.g,paint.b);
      const [u,v]=coords[corners[i]];
      uv.push((cell%4+(2+u*(tile-4))/tile)/4,1-(Math.floor(cell/4)+(2+(1-v)*(tile-4))/tile)/4);
    }
  }
  function quad(a:Point,b:Point,c:Point,d:Point,cell:number,tint:string) {
    triangle(a,b,c,cell,tint,[0,1,2]); triangle(a,c,d,cell,tint,[0,2,3]);
  }
  function box(x:number,y:number,z:number,w:number,h:number,d:number,tint:string,cell=15) {
    const f:Point[]=[[-w/2,0,-d/2],[w/2,0,-d/2],[w/2,0,d/2],[-w/2,0,d/2]].map(([u,v,t])=>[u+x,v+y,t+z]);
    const r:Point[]=f.map(([a,b,c])=>[a,b+h,c]);
    for(let i=0;i<4;i++) {const j=(i+1)%4;quad(f[j],f[i],r[i],r[j],cell,tint);}
    quad(r[3],r[2],r[1],r[0],cell,tint); quad(f[0],f[1],f[2],f[3],cell,tint);
  }
  const [w,h,d] = asset.size, id=asset.id;
  const floor=asset.colliders.find(part=>part.role==="floor")!.vertices;
  const footprint:Point[] = floor.map(([x,,z])=>[x/w,0,z/d]);
  if(id.includes("-prop-")) {
    if(mask.walls) {
      if(id.includes("lamp-assembly")) {
        const x=-asset.origin[0]/w;
        box(x,0,0,.07,.94,.32,"#59656a");
        if(mask.details) {box(x*.04,.91,0,.90,.035,.32,"#687980");box(-x*.86,.93,0,.22,.055,.82,"#e1ddc3");}
      } else if(id.includes("sign-assembly")) {
        box(0,0,0,.08,1,.55,"#869494");
        if(mask.details) box(0,.66,0,1,.27,1,"#527d65");
      } else if(id.includes("forklift")) {
        box(0,.12,-.14,.77,.43,.58,"#ba8741");box(0,.49,-.26,.77,.37,.12,"#455358");
        box(0,.85,-.13,.82,.065,.51,"#455358");
        for(const x of [-.3,.3]) {box(x,.1,.12,.08,.9,.07,"#3b4649");box(x,.08,.31,.09,.07,.38,"#596268");}
      } else if(id.includes("cone") || id.includes("trashbags")) {
        const cone=id.includes("cone");
        const rings=cone ? [[.49,0],[.30,.3],[.19,.56],[.07,1]] : [[.32,0],[.50,.32],[.39,.68],[.08,1]];
        for(let k=1;k<rings.length;k++) for(let i=0;i<8;i++) {
          const point=(j:number, n:number):Point=>[Math.cos(j*Math.PI/4)*rings[n][0],rings[n][1],Math.sin(j*Math.PI/4)*rings[n][0]];
          quad(point(i+1,k-1),point(i,k-1),point(i,k),point(i+1,k),15,cone ? (k===2 ? "#e5dfcb" : "#d86e35") : "#444e4d");
        }
      } else {
        const crate=id.includes("crate");
        box(0,.05,0,.96,.86,.94,crate ? "#a08462" : "#536d60");
        if(mask.roof) box(0,.91,0,1,.09,1,crate ? "#84694b" : "#384d48");
        if(mask.details) for(const x of [-.36,.36]) box(x,.09,.47,.055,.77,.02,crate ? "#67553d" : "#78847b");
      }
    }
  } else {
    const factory=id.includes("industrial-") || id.includes("freight-") || id.includes("public-works");
    const home=id.includes("ridge-") && !id.includes("library");
    const salt=Array.from(id).reduce((n,c)=>(31*n+c.charCodeAt(0))>>>0,0);
    const tint=(factory ? ["#b99781","#b9a99a","#ad9284"] : ["#d2c0b6","#dbd4c8","#cab9ad","#c1c3bf"])[salt%(factory?3:4)];
    const glazing = id.endsWith("-office") || id.endsWith("-corneroffice") || id.endsWith("-retailtower");
    const color = id.includes("yellow-brick") ? "#d3b96b" : id.includes("brick-commercial") || id.includes("foundry")
      ? "#b47860" : glazing ? "#c6d1ce" : tint;
    const eave=home ? .76 : .96;
    const farAtlas = far && !farMaterials.has(id) ? document.createElement("canvas") : undefined;
    if (farAtlas) {
      farAtlas.width = farAtlas.height = 2 * tile;
      farAtlas.getContext("2d")!.scale(.5, .5);
      const source = cityExteriorMaterial(false).map!.image as HTMLCanvasElement;
      farAtlas.getContext("2d")!.drawImage(source, 0, 0);
    }
    const peak:Point=[0,1,0];
    const floors=Math.min(15,Math.max(1,Math.round(h*eave/(factory?4.2:3.3))));
    footprint.forEach((a,i)=>{
      const b=footprint[(i+1)%footprint.length];
      const at=(u:number,y:number):Point=>[a[0]+(b[0]-a[0])*u,y,a[2]+(b[2]-a[2])*u];
      if(mask.walls || farAtlas) {
        const bays=Math.min(18,Math.max(1,Math.round(Math.hypot((b[0]-a[0])*w,(b[2]-a[2])*d)/(factory?4.2:3.1))));
        for(let row=0;row<floors;row++) for(let col=0;col<bays;col++) {
          const door=row===0 && col===Math.floor(bays/2) && i%2===0;
          const detail=glazing && row > 0 ? 7 : factory ? (door?10:8+(col+row)%2) : door?2 : row===0 && !home?1 : (col+i+row)%5===0?3:4;
          if (!far) quad(at((col+1)/bays,row/floors*eave),at(col/bays,row/floors*eave),at(col/bays,(row+1)/floors*eave),at((col+1)/bays,(row+1)/floors*eave),mask.details?detail:15,color);
          if (farAtlas) {
            // Bake whole elevations from the very same bays used at street level.
            const source = cityExteriorMaterial(false).map!.image as HTMLCanvasElement;
            const x = (i % 4 + 1 - (col + 1) / bays) * tile, y = (Math.floor(i / 4) + 1 - (row + 1) / floors) * tile;
            farAtlas.getContext("2d")!.drawImage(source, detail % 4 * tile + 2, Math.floor(detail / 4) * tile + 2,
              tile - 4, tile - 4, x, y, tile / bays + .15, tile / floors + .15);
          }
        }
        if (mask.walls && far) quad(at(1,0),at(0,0),at(0,eave),at(1,eave), mask.details ? i : 15, color);
        if(mask.walls && !home) quad(at(1,eave),at(0,eave),at(0,1),at(1,1),14,color);
      }
      if(mask.roof) triangle(at(1,home?eave:1),at(0,home?eave:1),peak,home?13:12,"#bcb4a8",[1,0,2]);
      if(mask.floor) triangle([0,0,0],a,b,15,"#746d66",[0,1,2]);
    });
    if (farAtlas) {
      const map = new CanvasTexture(farAtlas);
      map.colorSpace = SRGBColorSpace;
      farMaterials.set(id, new MeshStandardMaterial({map, vertexColors:true, side:DoubleSide, roughness:.86}));
    }
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute("position",new Float32BufferAttribute(positions,3));
  geometry.setAttribute("color",new Float32BufferAttribute(colors,3));
  geometry.setAttribute("uv",new Float32BufferAttribute(uv,2));
  geometry.computeVertexNormals(); geometry.computeBoundingSphere();
  geometryCache.set(key,geometry);
  return geometry;
}

export function farExteriorMaterial(asset: ModelAsset) {
  return farMaterials.get(asset.id) ?? cityExteriorMaterial(false);
}
