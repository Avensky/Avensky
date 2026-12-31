import {bindFront} from './front.mjs'
import {bindSteel} from './steel.mjs'
import {bindCabin} from './cabin.mjs'
export {bindFocus} from './focus.mjs'

// Only per-instance state belongs here. The source GLB owns every baked map.
// Keep the measured lens mesh for beam placement without drawing an overlay
// across the textured reflector or any of the three rear lens bands.
const mounted = new WeakMap()
export function driveLights(root, state) {
  const apply=mounted.get(root)
  apply?.(state)
  return !!apply
}

export function prepareLightbody(root, extra, tint) {
  const dash=root.getObjectByName('LB85_Dashboard')?.material
  if (!dash || !root.getObjectByName('Lightbody_85')) return ()=>{}
  const owned=[],before=[]
  const color = new Map()
  const signals=[]
  const front=bindFront(root)
  const steel=bindSteel(root)
  const cabin=bindCabin(root,{cluster:dash.emissiveMap,normal:dash.normalMap,finish:dash.roughnessMap})
  for (const tree of new Set([root,...extra])) tree.traverse(mesh=>{
    if(!mesh.isMesh||!['Glazing','Tail','Reverse','Alloy','Front signal','Rear signal'].includes(mesh.material.name))return
    if(before.some(x=>x[0]===mesh))return
    const m=mesh.material,g=mesh.geometry
    before.push([mesh,m,g])
    if(m.name.endsWith(' signal')) {
      // Each shell contains one contiguous index range per side. Use
      // chassis space (negative X for the game's left indicator).
      const geometry=mesh.geometry=g.clone()
      geometry.clearGroups()
      owned.push(geometry)
      const parts=[]
      const side=i=>g.attributes.position.getX(g.index.getX(i))<0
      for(let start=0,end;start<g.index.count;start=end){
        const left=side(start)
        for(end=start+1;end<g.index.count && side(end)===left;end++){}
        if(end%3||parts.length>=2)throw Error('Changed indicator topology')
        geometry.addGroup(start,end-start,parts.length)
        const mat=m.clone()
        parts.push(mat);owned.push(mat)
        mat.emissive.set(0xffffff)
        signals.push({mat,left})
      }
      mesh.material=parts
      return
    }
    if(!color.has(m.name)){
      const mat=m.clone()
      color.set(m.name,mat)
      owned.push(mat)
      if(m.name==='Glazing'){
        mat.transparent=true;mat.depthWrite=false;mat.opacity=tint.opacity
        mat.userData.cabinWindow=true;mat.forceSinglePass=true
        mat.color.set(tint.color);mat.metalness=0;mat.roughness=.2
      } else if(m.name==='Alloy'){
        mat.bumpMap=mat.map;mat.bumpScale=.25
      } else mat.emissive.set(0xffffff)
    }
    mesh.material=color.get(m.name)
  })
  const bar=root.getObjectByName('LB85_Bed_Bar')
  const tail=color.get('Tail'),reverse=color.get('Reverse')
  function apply(state){
    const {brake,headlights,high,left,right}=state
    front.apply({headlights,high,spots:high,bedBar:bar.visible})
    cabin.apply(state)
    tail.emissiveIntensity=brake?5.25:headlights?.88:0
    reverse.emissiveIntensity=state.reverse?4.3:0
    for(const item of signals)item.mat.emissiveIntensity=(item.left?left:right)?4.7:0
  }
  mounted.set(root,apply)
  apply({})
  return ()=>{
    mounted.delete(root)
    for(const [mesh,m,g] of before){mesh.material=m;mesh.geometry=g}
    for(const item of owned)item.dispose()
    cabin.dispose();steel.dispose();front.dispose()
  }
}
