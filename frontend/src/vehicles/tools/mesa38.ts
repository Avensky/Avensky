import {
  BoxGeometry, CanvasTexture, CylinderGeometry, Group, Mesh, MeshStandardMaterial, SRGBColorSpace, Vector3,
  type BufferGeometry, type Object3D,
} from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

import type {PickupPatrol} from '../cosmetics/pickupPatrol.ts'

// Both stock TRX detail levels carry the same roof and front sockets.
export function mountTrxPatrol(root:Object3D,parts:PickupPatrol,unit:string){
  const shell=root.getObjectByName('TRX_Crew_Cab')
  const body=shell?.getObjectByName('TRX_Body')
  if(!shell || shell.parent!==root || shell.getObjectByName('Border Patrol') ||
    !(body instanceof Mesh) || body.parent!==shell || !(body.material instanceof MeshStandardMaterial) || body.material.name!=='TRX_Paint' ||
    ![13549,5380].includes(body.geometry.attributes.position?.count))return
  const socket=(label:string,sign:number)=>shell.getObjectByName('Socket_'+label+(sign===1?'Left':'Right'))
  // The kit is batched under the cab. Hide only the hardware whose
  // sockets have moved or detached, and restore it when repaired.
  function support(label:string,x:number,y:number,z:number) {
    const left=socket(label,1),right=socket(label,-1)
    if(!left||!right)return
    const a=new Vector3(x,y,z),b=new Vector3(-x,y,z)
    const ready=()=>left.parent===shell && right.parent===shell && left.visible && right.visible &&
      left.position.distanceToSquared(a)<=1e-6 && right.position.distanceToSquared(b)<=1e-6
    return {ready,points:[right.position.clone(),left.position.clone()]}
  }
  const roofMount=parts.lightbar ? support('Roof',.47,1.99381,.21) : undefined
  const bumperMount=parts.guard ? support('BrushGuard',.48,.755,2.79961) : undefined
  if((parts.lightbar&&!roofMount?.ready()) || (parts.guard&&!bumperMount?.ready()))return
  const frame=new Group()
  frame.name='Border Patrol'
  const releases:(()=>void)[]=[]
  const lights:MeshStandardMaterial[]=[]
  if(parts.graphics){
    const graphic=sidePrint(unit)
    if(!graphic)return
    const stock=body.material, material=stock.clone(),key=stock.customProgramCacheKey()
    material.customProgramCacheKey=()=>key+'|trx-patrol-v1'
    material.onBeforeCompile=function(shader,renderer){
        stock.onBeforeCompile.call(this,shader,renderer)
        shader.uniforms.trxArt={value:graphic}
        shader.vertexShader='varying vec3 trxLocal;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
          #include <begin_vertex>
          trxLocal=position;
        `)
        shader.fragmentShader='uniform sampler2D trxArt; varying vec3 trxLocal;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
          #include <color_fragment>
          float u=(1.7-trxLocal.z)/4.4;
          float v=(trxLocal.y-.46)/1.02;
          vec2 uvPatrol=trxLocal.x>0.?vec2(u,.5+.5*v):vec2(1.-u,.5*v);
          vec4 ink=texture2D(trxArt,uvPatrol);
          if(abs(trxLocal.x)>.88 && u>0. && u<1. && v>0. && v<1.)diffuseColor.rgb=mix(diffuseColor.rgb,ink.rgb,ink.a);
        `)
      }
    body.material=material
    releases.push(()=>{
      if(body.material===material)body.material=stock
      material.dispose()
      graphic.dispose()
    })
  }
  function mesh(name:string,parts:BufferGeometry[],material:MeshStandardMaterial){
    const merged=mergeGeometries(parts)
    const item=new Mesh(merged,material)
    item.name=name
    frame.add(item)
    parts.forEach(p=>p.dispose())
    releases.push(()=>{item.geometry.dispose();material.dispose()})
  }
  const steel=()=>new MeshStandardMaterial({color:0x202932,metalness:.53,roughness:.38})
  if(bumperMount){
    const bumper=bumperMount.points
    const tubes:BufferGeometry[]=[]
    const {y,z}=bumper[0], x=Math.abs(bumper[0].x),reach=z+.16
    for(const b of bumper){
      const s=Math.sign(b.x)
      // Match the bumper tangent so the pad has a shallow, local purchase at both LODs.
      const pad=new BoxGeometry(.058,.052,.168).rotateY(.209*s).translate(b.x+s*.0174,b.y,b.z+.077)
      tubes.push(pad,
        new BoxGeometry(.057,.678,.063).rotateX(-.082).translate(b.x,y+.157,reach-.013),
        new BoxGeometry(.034,.644,.016).rotateX(-.082).translate(b.x,y+.162,reach+.021))
    }
    for(const [dy,radius] of [[.018,.032],[.235,.018],[.46,.029]]){
      tubes.push(new CylinderGeometry(radius,radius,2*x,16).rotateZ(Math.PI/2).translate(0,y+dy,reach-.082*dy))
    }
    mesh('Mesa brush guard',tubes,steel())
  }
  if(roofMount){
    const roof=roofMount.points
    const {y,z}=roof[0],deck=y+.054
    const box=(x:number,cy:number,w:number,h:number,d:number)=>new BoxGeometry(w,h,d).translate(x,cy,z)
    const housing:BufferGeometry[]=[box(0,deck,1.137,.026,.205),box(0,deck+.068,1.125,.014,.189),box(0,deck+.036,.19,.052,.181)]
    for(const r of roof){
      const sign=Math.sign(r.x)
      housing.push(new BoxGeometry(.083,.054,.126).rotateZ(-.078*sign).rotateX(-.047).translate(r.x,r.y+.021,r.z))
      for(let k=0;k<=4;k++)housing.push(box(sign*(.094+k*.116),deck+.036,.012,.055,.186))
      const lens=new MeshStandardMaterial({color:sign>0?0x153677:0x7f1428,metalness:.21,roughness:.22,emissive:sign>0?0x106bff:0xff1129,emissiveIntensity:0})
      mesh(sign>0?'Mesa blue':'Mesa red',[box(sign*.326,deck+.037,.46,.048,.18)],lens)
      lights.push(lens)
    }
    mesh('Mesa roof housing',housing,steel())
  }
  const guard=frame.getObjectByName('Mesa brush guard')
  const bar=frame.children.filter(item=>item!==guard)
  shell.add(frame)
  let active=true
  return {
    update(time:number,on:boolean,reducedMotion=false){
      if(!active)return false
      if(guard && bumperMount)guard.visible=bumperMount.ready()
      if(!roofMount)return false
      const mounted=roofMount.ready()
      for(const item of bar)item.visible=mounted
      if(!mounted)on=false
      const k=reducedMotion ? .5 : .5+.5*Math.cos(time*Math.PI*3)
      lights[0].emissiveIntensity=on ? .18+2.9*k : 0
      lights[1].emissiveIntensity=on ? .18+2.9*(1-k) : 0
      return on&&!reducedMotion
    },
    dispose(){
      if(!active)return
      active=false
      frame.removeFromParent()
      releases.forEach(fn=>fn())
    }
  }
}

function sidePrint(unit:string){
  const canvas=globalThis.document?.createElement('canvas')
  if(!canvas)return
  canvas.width=1024
  canvas.height=512
  const c=canvas.getContext('2d')
  if(!c)return

  for(const reverse of [false,true]){
    c.save()
    const sign=reverse?-1:1
    c.translate(reverse?1024:0,reverse?256:0)
    c.scale(sign,1)
    const polygon=(color:string,pts:number[][],dy=0)=>{
      c.fillStyle=color
      c.beginPath()
      for(const [x,y] of pts)c.lineTo(x,y+dy)
      c.closePath()
      c.fill()
    }
    const band=[[99,173],[146,72],[365,72],[410,92],[550,92],[720,29],[968,29],[946,53],[722,53],[565,173],[389,173],[351,173]]
    polygon('#ecb549',band,8)
    polygon('#00563d',band)
    polygon('#ecb549',[[80,173],[120,72],[135,72],[89,173]])

    c.scale(sign,1)
    c.textAlign='center'
    c.fillStyle='#fffcf4'
    c.font='bold 28px Arial, sans-serif'
    c.fillText('B O R D E R',sign*245,111,167)
    c.font='italic 900 48px Arial, sans-serif'
    c.fillText('PATROL',sign*245,154,201)
    c.fillStyle='#ecb549'
    c.font='bold 32px Arial, sans-serif'
    c.fillText('BP '+unit,sign*482,144,115)
    c.restore()
  }
  const art=new CanvasTexture(canvas)
  art.colorSpace=SRGBColorSpace
  art.anisotropy=4
  return art
}
