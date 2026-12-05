import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, IcosahedronGeometry,
  InstancedMesh, Object3D, Vector3 } from "three";
import type { LayoutObject } from "../document/layoutDocument";
import { useFrame } from "@react-three/fiber";
import { vehiclePresentationSeconds } from "../../hooks/usePhysicsInterpolator";
import { useNetworkStore } from "../../store/session/networkStore";
import { useWorldStore } from "../../store/world/worldStore";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { surfaceWeatherAt, tornadoSite } from "../../world/tornadoTrack";
import { gust } from "../../world/landscapeWeather";
import { pineBatches, uploadInstances } from "./pineLod";
import { streetTree } from "./streetTree";
import { surfaceShader } from "./streetSurface";
import type { DataTexture } from "three";
import { terrainIndices } from "../document/terrainGrid";

export function TerrainSurface({ item, wireframe, concrete }: { item: LayoutObject; wireframe: boolean; concrete?:DataTexture|null }) {
  const geometry = useMemo(() => {
    const grid = item.terrain!, mesh = new BufferGeometry();
    // Compute slope in metres before normalization for the editor transform.
    mesh.setAttribute("position", new Float32BufferAttribute(grid.points.flatMap(p =>
      p.map((v,i) => v * item.size[i])), 3));
    mesh.setIndex(terrainIndices(grid));
    if(concrete){
      // Signed distances interpolate linearly over each trapezoid, so the
      // curb retains its width on the slanted side and after a resize.
      const points=grid.points.map(([x,,z])=>[x*item.size[0],z*item.size[2]]);
      const edges=points.flatMap(([x,z])=>[[0,2],[0,1],[1,3],[2,3]].map(([i,j])=>{
        const [a,b]=points[i],[c,d]=points[j];
        return Math.abs((x-a)*(d-b)-(z-b)*(c-a))/Math.max(.001,Math.hypot(c-a,d-b));
      }));
      mesh.setAttribute("walkEdges",new Float32BufferAttribute(edges,4));
    }
    mesh.computeVertexNormals();
    const color = new Color(item.color), stone = new Color("#777972"), tint = new Color();
    const colors: number[] = [];
    grid.points.forEach(([x,y,z],i) => {
      const slope = Math.abs(mesh.attributes.normal.getY(i));
      const steep = Math.min(1, Math.max(0,(.86-slope)*4));
      const grain = Math.sin(117*x+19*y+76*z)*.09 + Math.cos(61*z-51*y)*.065;
      tint.copy(color);
      if (!concrete && item.piece === "terrain-grid") tint.lerp(stone,steep).multiplyScalar(.95+grain);
      colors.push(tint.r,tint.g,tint.b);
    });
    mesh.setAttribute("color", new Float32BufferAttribute(colors, 3));
    mesh.scale(1/item.size[0],1/item.size[1],1/item.size[2]);
    return mesh;
  }, [item,concrete]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh geometry={geometry} receiveShadow castShadow>
    {concrete?<meshStandardMaterial vertexColors roughness={.95} side={DoubleSide}
      onBeforeCompile={surfaceShader(concrete,"concrete")} customProgramCacheKey={()=>"exchange-walk"}/>:
      <meshStandardMaterial vertexColors roughness={.95} side={DoubleSide} wireframe={wireframe}/>}
  </mesh>;
}

function pineGeometry(live: boolean, distant = false) {
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  // Tapered trunk and overlapping branch layers. All pines share one mesh.
  for (let layer=0; layer<=6; layer++) {
    if (distant && (layer===2 || layer===4)) continue;
    const trunk = layer === 0, base = positions.length/3, sides = trunk || distant ? 6 : 13;
    const foot = trunk ? 0 : .11 + (layer-1)*.123, top = trunk ? .72 : .45 + (layer-1)*.11;
    const radius = trunk ? .034 : .49 - (layer-1)*.061;
    // At distance each retained layer shares a tip. Keep the same trunk,
    // crown height, staggered tiers and tint, without the grass blades.
    if (distant) {
      positions.push(0,top,0);
      colors.push(...(trunk ? [1.2,.4,.25] : [1.22,1.28,1.12]));
    }
    for (let j=0; j<sides; j++) {
      const a = j*2*Math.PI/sides+layer*1.7, r = radius*(trunk ? 1 : .82+.18*Math.sin(j*4+layer));
      const x = r*Math.cos(a), z = r*Math.sin(a);
      positions.push(x,foot+(trunk ? 0 : .04*Math.sin(8*a)),z);
      const shade = .52+layer*.055;
      if (trunk) colors.push(1.85,.58,.32);
      else colors.push(shade,shade,shade);
      if (distant) {
        indices.push(base+1+j,base,base+1+(j+1)%sides);
        continue;
      }
      positions.push(x*.12,top,z*.12);
      if (trunk) colors.push(1.2,.4,.25);
      else colors.push(1.22,1.28,1.12);
      const k = base+j*2, next = base+((j+1)%sides)*2;
      indices.push(k,k+1,next,next,k+1,next+1);
    }
  }
  // Low blades share the pine draw and wind shear. Sink their roots to
  // accommodate the planting depth on sloped World Builder patches.
  if (live && !distant) for (let i=0; i<45; i++) {
    const a=i*2.4, r=.14+.25*Math.sin(i*17)**2;
    const x=r*Math.cos(a), z=r*Math.sin(a), k=positions.length/3;
    positions.push(x-.008,-.04,z-.006,x+.008,-.04,z+.006,x+.032*Math.sin(i),.054+.023*Math.cos(i*8),z+.028);
    colors.push(.38,.55,.32,.48,.7,.34,2.1,1.85,.8);
    indices.push(k,k+1,k+2);
  }
  const mesh = new BufferGeometry();
  mesh.setAttribute("position",new Float32BufferAttribute(positions,3));
  mesh.setAttribute("color",new Float32BufferAttribute(colors,3));
  mesh.setIndex(indices); mesh.computeVertexNormals();
  return mesh;
}

function rockGeometry() {
  const mesh = new IcosahedronGeometry(.5, 1), p = mesh.attributes.position;
  const v = new Vector3();
  for (let i=0; i<p.count; i++) {
    v.fromBufferAttribute(p,i);
    v.multiplyScalar(.93+.14*Math.sin(v.x*14+v.z*7+v.y*5));
    p.setXYZ(i,v.x,Math.min(.92,v.y+.5),v.z);
  }
  mesh.computeVertexNormals();
  return mesh;
}

export function ScenicProps({ items, pine, onSelect, live = false, local = false, adaptive = true, broadleaf=false }: {
  items: LayoutObject[]; pine: boolean; live?: boolean; adaptive?: boolean; broadleaf?:boolean; onSelect?: (id:string) => void; local?: boolean;
}) {
  const ref = useRef<InstancedMesh>(null), far = useRef<InstancedMesh>(null);
  const batches = useRef<ReturnType<typeof pineBatches> | null>(null);
  // Interactive editor instances keep their stable source indices and full mesh.
  const split = adaptive && pine && live && !local && !onSelect && items.length>=32;
  const distant = useMemo(()=>split ? (broadleaf?streetTree(true):pineGeometry(true,true)) : null,[split,broadleaf]);
  const geometry = useMemo(() => broadleaf ? streetTree(!adaptive) : pine ? pineGeometry(live) : rockGeometry(), [pine,live,broadleaf,adaptive]);
  const last = useRef(-Infinity);
  const reduced = useMemo(() => window.matchMedia?.("(prefers-reduced-motion: reduce)"), []);
  useFrame(({camera}) => {
    if (!live || !pine || !ref.current) return;
    const lod = batches.current;
    lod?.update(camera);
    const still = reduced?.matches || usePreferencesStore.getState().reducedMotion;
    const t = vehiclePresentationSeconds(useNetworkStore.getState().snapshot);
    const tick = still ? -1 : Math.floor(t*15);
    if (tick === last.current) return;
    last.current = tick;
    const map = useWorldStore.getState().map, site = tornadoSite(map);
    const primary = ref.current;
    // Local Y becomes a leaning axis in world space. Root translation,
    // picking and shadow geometry all use the same matrix.
    items.forEach(({position:[x,y,z],size:[,h]},i) => {
      const mesh = lod ? lod.meshes[lod.level[i]] : primary;
      const offset = (lod ? lod.slot[i] : i)*16;
      const matrix = mesh.instanceMatrix.array;
      if (still) { matrix[offset+4]=matrix[offset+6]=0; return; }
      const wind = surfaceWeatherAt(site,t,x,z,y+1,map);
      const flex = h * .0055 * gust(t,x,z);
      matrix[offset+4] = flex * wind.windX;
      matrix[offset+6] = flex * wind.windZ;
    });
    uploadInstances(primary.instanceMatrix,primary.count);
    if (far.current) uploadInstances(far.current.instanceMatrix,far.current.count);
  });
  useEffect(() => () => geometry.dispose(),[geometry]);
  useEffect(() => () => distant?.dispose(),[distant]);
  useLayoutEffect(() => {
    const mesh = ref.current!, transform = new Object3D(), color = new Color();
    mesh.count=items.length;
    mesh.visible=true;
    items.forEach((item,i) => {
      if (!local) {
        transform.position.fromArray(item.position);
        transform.rotation.y = item.yaw*Math.PI/180;
        transform.scale.fromArray(item.size);
      }
      transform.updateMatrix();
      mesh.setMatrixAt(i,transform.matrix);
      mesh.setColorAt(i,color.set(item.color));
    });
    uploadInstances(mesh.instanceMatrix,mesh.count);
    if (mesh.instanceColor) uploadInstances(mesh.instanceColor,mesh.count);
    batches.current = far.current ? pineBatches(items,mesh,far.current) : null;
    if (!batches.current) mesh.computeBoundingSphere();
    last.current = -Infinity;
  }, [items,local,distant,geometry]);
  return <><instancedMesh ref={ref} args={[geometry,undefined,items.length]} castShadow receiveShadow
    onClick={onSelect ? e => {
      if (e.button === 0 && e.delta < 5 && e.instanceId !== undefined) {
        e.stopPropagation(); onSelect(items[e.instanceId].id);
      }
    } : undefined}>
    <meshStandardMaterial roughness={.97} vertexColors={pine} side={DoubleSide}/>
  </instancedMesh>
  {distant && <instancedMesh ref={far} args={[distant,undefined,items.length]} castShadow receiveShadow>
    <meshStandardMaterial roughness={.97} vertexColors side={DoubleSide}/>
  </instancedMesh>}</>;
}
