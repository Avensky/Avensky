import { Suspense, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Box3, BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Object3D, Vector3 } from "three";
import { AssetBoundary } from "../components/debugger/AssetBoundary";
import { useAssetGLTF } from "../assets/useAssetGLTF";
import { furnitureBatches, furnitureSites, padSize } from "./ibFurniture.ts";

const library="/models/staging-evaluation/world/street-props/exterior-props-library.glb";
const batches=furnitureBatches();

function FurnitureModels(){
  // Use the same cached loader and node IDs as the garage. Leave source art
  // and materials under loader ownership, including the separate glass pane.
  const gltf=useAssetGLTF(library,false);
  const root=useRef<Group>(null);
  const models=useMemo(()=>{
    const nodes=new Map<number,Object3D>();
    gltf.scene.traverse(child=>{
      const id=gltf.parser.associations.get(child)?.nodes;
      if(id!==undefined)nodes.set(id,child);
    });
    const result=new Map<number,Mesh[]>();
    for(const {model} of furnitureSites){
      if(result.has(model.node))continue;
      const source=nodes.get(model.node);
      if(!source)throw Error("Missing street prop "+model.kind);
      const copy=source.clone(true);
      copy.position.set(0,0,0);
      copy.updateMatrix();
      const box=new Box3().setFromObject(copy,true);
      const size=box.getSize(new Vector3()),center=box.getCenter(new Vector3());
      if(box.isEmpty() || size.toArray().some((v,i)=>Math.abs(v-model.size[i])>.025))
        throw Error("Street prop bounds changed for "+model.kind);
      copy.scale.multiply(new Vector3().fromArray(model.size).divide(size));
      copy.position.set(-center.x,-box.min.y,-center.z).multiply(copy.scale);
      copy.updateMatrix();
      copy.updateMatrixWorld(true);
      const parts:Mesh[]=[];
      copy.traverse(part=>{if(part instanceof Mesh)parts.push(part);});
      result.set(model.node,parts);
    }
    return result;
  },[gltf]);
  useLayoutEffect(()=>{
    const group=root.current!;
    const instances:InstancedMesh[]=[];
    const pad=new BoxGeometry(padSize[0],padSize[1],padSize[2]);
    const concrete=new MeshStandardMaterial({color:"#a5a49c",roughness:.94});
    function add(mesh:InstancedMesh){
      mesh.instanceMatrix.needsUpdate=true;
      mesh.computeBoundingSphere();
      mesh.receiveShadow=true;
      instances.push(mesh);
      group.add(mesh);
    }
    const matrix=new Matrix4();
    for(const [key,sites] of batches){
      for(const part of models.get(sites[0].model.node)!){
        const mesh=new InstancedMesh(part.geometry,part.material,sites.length);
        mesh.name="ib-furniture:"+key;
        sites.forEach(({x,y,z,yaw},i)=>mesh.setMatrixAt(i,
          matrix.makeRotationY(yaw).setPosition(x,y,z).multiply(part.matrixWorld)));
        add(mesh);
      }
    }
    for(const cell of new Set(furnitureSites.map(s=>s.block))){
      const sites=furnitureSites.filter(s=>s.block===cell);
      const mesh=new InstancedMesh(pad,concrete,sites.length);
      mesh.name="ib-pad:"+cell;
      sites.forEach(({x,y,z},i)=>mesh.setMatrixAt(i,matrix.makeTranslation(x,y-padSize[1]/2,z)));
      add(mesh);
    }
    return ()=>{
      for(const mesh of instances){group.remove(mesh);mesh.dispose();}
      pad.dispose();
      concrete.dispose();
    };
  },[models]);
  return <group ref={root} dispose={null}/>;
}

export function EighthFurniture(){
  const [near,setNear]=useState(false);
  const eye=useMemo(()=>new Vector3(),[]);
  useFrame(({camera})=>{
    camera.getWorldPosition(eye);
    const distance=Math.hypot(eye.x-4338,Math.max(15090-eye.z,0,eye.z-15440));
    if(!near && distance<760)setNear(true);
    else if(near && distance>860)setNear(false);
  });
  return near?<AssetBoundary fallback={null}><Suspense fallback={null}><FurnitureModels/></Suspense></AssetBoundary>:null;
}
