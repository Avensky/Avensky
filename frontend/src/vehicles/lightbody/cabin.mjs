import {instruments,radiansForSpeed} from './instruments.mjs'
import {Vector4} from 'three'

export function bindCabin(root,{cluster,finish,normal}){
 const old=[],all=new Map(),lit={value:0},drive={value:new Vector4()},main={value:0}
 root.traverse(mesh=>{
   if(!mesh.isMesh||mesh.material.name!=='Interior')return
   const prev=mesh.material,dash=mesh.name==='LB85_Dashboard'
   old.push([mesh,prev])
   if(!all.has(dash)){
     const mat=prev.clone()
     mat.roughnessMap=finish;mat.normalMap=normal;mat.roughness=1;mat.metalness=.015
     mat.emissiveMap=null
     if(dash){
       mat.customProgramCacheKey=()=>'lb85-gauges-1'
       mat.onBeforeCompile=shader=>{
         shader.uniforms.lbDials={value:cluster}
         shader.uniforms.lbGlow=lit;shader.uniforms.lbDrive=drive;shader.uniforms.lbMainBeam=main
         shader.fragmentShader='uniform sampler2D lbDials;\nuniform float lbGlow,lbMainBeam; uniform vec4 lbDrive;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
           #include <map_fragment>
           vec2 lbTexel=vMapUv*2048.;
           vec2 lbUv=(lbTexel-vec2(800.,1728.))/vec2(896.,320.);
           vec3 face=texture2D(lbDials,lbUv).rgb;
           float aa=clamp(length(fwidth(lbTexel))*.39,.68,6.);
           if(all(greaterThan(lbUv,vec2(.001)))&&all(lessThan(lbUv,vec2(.999)))){
             ${instruments}
             diffuseColor.rgb=min(vec3(.89),face*2.25);
             vec3 ink=mix(vec3(.76,1.,.78),vec3(1.,.7,.42),smoothstep(.01,.11,face.r-face.b));
             totalEmissiveRadiance+=lbGlow*face*ink*3.7*smoothstep(.006,.037,max(face.r,face.g));
           }
           if(lbTexel.x>255. && lbTexel.x<637. && lbTexel.y>1550. && lbTexel.y<1590.)
             totalEmissiveRadiance+=lbGlow*diffuseColor.rgb*.73;
         `)
       }
     }
     all.set(dash,mat)
   }
   mesh.material=all.get(dash)
 })
 if(!all.has(true)||old.length!==7)throw Error('Unexpected cabin revision')
 return {apply({running,headlights,high,speed=0,left,right}={}){
   lit.value=running||headlights?1:0;main.value=high?1:0
   const a=radiansForSpeed(speed)
   drive.value.set(Math.cos(a),Math.sin(a),left?1:0,right?1:0)
 },dispose(){
   for(const [mesh,mat] of old)mesh.material=mat
   for(const mat of all.values())mat.dispose()
 }}
}
