import * as T from "three"
import {GLTFLoader} from "three/examples/jsm/loaders/GLTFLoader.js"
import {DRACOLoader} from "three/examples/jsm/loaders/DRACOLoader.js"
import {RoomEnvironment} from "three/examples/jsm/environments/RoomEnvironment.js"
import {prepareVehicleVisual} from "./src/vehicles/tools/vehicleMaterials.ts"
import {terrainIndices} from "./src/worldBuilder/document/terrainGrid.ts"
import layout from "./local.json"
const el=(id)=>document.getElementById(id),msg=el('msg')
const keys=new Set(),vec=(...p)=>new T.Vector3(...p)
let state,enter=false,reset=false,yaw=1.76,pitch=-.09,orbit=0,hold=0,drag=false
function notice(t,duration=3300){msg.textContent=t;hold=performance.now()+duration}
const fail=e=>notice('Playtest paused · '+String(e.message||e)+' · Reload to retry',Infinity)
window.addEventListener('unhandledrejection',e=>fail(e.reason))
async function start(){
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(67,innerWidth/innerHeight,.035,220)
 const render=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'})
 document.body.appendChild(render.domElement)
 render.shadowMap.enabled=true;render.shadowMap.type=T.PCFSoftShadowMap
 render.toneMapping=T.ACESFilmicToneMapping;render.toneMappingExposure=1.03
 const resize=()=>{cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix();render.setPixelRatio(Math.min(1.5,devicePixelRatio));render.setSize(innerWidth,innerHeight)}
 resize();window.addEventListener('resize',resize)
 const sky=0xb6d7ee;scene.background=new T.Color(sky);scene.fog=new T.Fog(sky,36,83)
 scene.environment=new T.PMREMGenerator(render).fromScene(new RoomEnvironment(),.04).texture
 scene.environmentIntensity=.53
 const sun=new T.DirectionalLight(0xfff0d5,2.5)
 sun.position.set(23,48,28);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048)
 Object.assign(sun.shadow.camera,{top:40,bottom:-40,left:-40,right:40,near:1,far:130})
 sun.shadow.camera.updateProjectionMatrix();sun.shadow.normalBias=.025
 scene.add(new T.HemisphereLight(0xfffeff,0xc0a590,1.2),sun)
 for(let x of [-15.5,-11,-6])for(let z of [4.5,8]){const l=new T.PointLight(0xf3fbff,21,9);l.position.set(x,4.35,z);scene.add(l)}
 const home=layout.objects.at(-1)
 for(const o of layout.objects.slice(0,-1)){
  const g=new T.BufferGeometry(),v=o.terrain.points.flatMap(p=>p.map((c,i)=>o.position[i]-home.position[i]+o.size[i]*c))
  g.setAttribute('position',new T.Float32BufferAttribute(v,3))
  g.setIndex(terrainIndices(o.terrain));g.computeVertexNormals()
  const mesh=new T.Mesh(g,new T.MeshStandardMaterial({color:o.color,roughness:.93}))
  mesh.receiveShadow=true;scene.add(mesh)
 }
 function line(x,z,w,d,h,col){const m=new T.Mesh(new T.PlaneGeometry(w,d),new T.MeshStandardMaterial({color:col}));m.rotation.x=-Math.PI/2;m.position.set(x,h,z);scene.add(m)}
 const bay=-11.073384
 line(bay,49,7.9,.16,-.651,0xf8ebbd)
 for(const side of [-1,1]){
  line(bay+side*9.65,46.336,.12,15,-.65,0xffedcf)
  for(let z of [39.1,46,53.5]){
   let post=new T.Mesh(new T.CylinderGeometry(.07,.12,.8,12),new T.MeshStandardMaterial({color:0xe69949}))
   post.position.set(bay+side*9.45,-.26,z);post.castShadow=true;scene.add(post)
  }
 }
 const decoder=new DRACOLoader().setDecoderPath('/draco/'),loader=new GLTFLoader().setDRACOLoader(decoder)
 async function model(name,expected){
   const r=await fetch('/'+name+'.glb');if(!r.ok)throw Error('Missing '+name)
   const bytes=await r.arrayBuffer(),hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('')
   if(hash!==expected)throw Error(name+' revision mismatch')
   return (await loader.parseAsync(bytes,'/')).scene
 }
 const [building,brz]=await Promise.all([model('home',home.model.source_sha256),model('brz','3f6b5f2ebd6c5bbf7f1badfcc6d4d04e4b97d229dcbfe578516a1df0ece06f9d')])
 const car=prepareVehicleVisual(brz,'brz').root
 const wheels=['FL','FR','RL','RR'].map(s=>car.getObjectByName('WHEEL_'+s))
 for(const obj of [building,car]){
  obj.traverse(o=>{if(o.isMesh){o.receiveShadow=true;o.castShadow=!o.material.transparent}})
  scene.add(obj)
 }
 const socket=new WebSocket('ws://'+location.host+'/sim')
 const clear=()=>{keys.clear();enter=false;reset=false;drag=false}
 addEventListener('blur',clear);document.addEventListener('visibilitychange',clear)
 el('action').onclick=()=>enter=true;el('reset').onclick=()=>reset=true
 addEventListener('keydown',e=>{if(e.repeat)return;keys.add(e.code);if(e.code==='KeyE')enter=true;if(e.code==='KeyR')reset=true;if(e.code==='Space')e.preventDefault()})
 addEventListener('keyup',e=>keys.delete(e.code))
 const canvas=render.domElement
 canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);drag=true}
 canvas.onlostpointercapture=()=>drag=false
 canvas.onpointermove=e=>{if(!drag)return;if(state?.walk){yaw-=e.movementX*.004;pitch=T.MathUtils.clamp(pitch-e.movementY*.004,-1.28,1.2)}else orbit-=e.movementX*.004}
 const key=k=>Number(keys.has(k))
 let last=0,pending=false,acc=0,previous=null
 socket.onerror=()=>fail('Local simulation unavailable')
 socket.onclose=()=>fail('Local session ended')
 socket.onmessage=e=>{
   const next=JSON.parse(e.data);pending=false
   if(next.msg)notice(next.msg)
   if(!state||!!next.walk!==!!state.walk){
    if(!state)notice('Drag to look · Walk up to the driver’s door to enter')
    orbit=0;pitch=-.09
    el('action').textContent=next.walk?'E · Get in':'E · Get out'
    el('help').textContent=next.walk?'WASD   Walk     ·     Shift   Run     ·     Drag   Look':'W   Gas    ·    A/D   Steer    ·    S   Reverse    ·    Space   Brake'
   }
   state=next
 }
 function draw(now){
  const dt=Math.min(.1,(now-last)/1000);last=now
  if(socket.readyState!==1)return
  acc=Math.min(.1,acc+dt)
  yaw+=dt*(key('ArrowLeft')-key('ArrowRight'))*1.8
  const f=key('KeyW')-key('KeyS'),r=key('KeyD')-key('KeyA'),s=Math.sin(yaw),c=Math.cos(yaw)
  if(!pending && acc>=1/60){
    let steps=Math.floor(acc*60);acc-=steps/60
    socket.send(JSON.stringify({steps,enter,reset,run:!!(key('ShiftLeft')||key('ShiftRight')),x:f*s-r*c,z:f*c+r*s,go:!!key('KeyW'),steer:r,reverse:!!key('KeyS'),brake:!!key('Space')}))
    if(reset){yaw=1.76;orbit=0;previous=null;pitch=-.09;notice('Back at the garage')}
    enter=reset=false;pending=true
  }
  if(!state)return
  const q=new T.Quaternion(...state.q),forward=vec(0,0,1).applyQuaternion(q)
  car.quaternion.copy(q);car.position.set(...state.car).add(vec(0,-.895,0).applyQuaternion(q))
  if(previous){const dx=car.position.clone().sub(previous).dot(forward);for(const w of wheels)if(w)w.rotation.x+=dx/.325}
  previous=car.position.clone()
  if(state.walk){
    cam.position.set(...state.walk);cam.position.y+=1.64
    cam.lookAt(cam.position.clone().add(vec(s*Math.cos(pitch),Math.sin(pitch),c*Math.cos(pitch))))
    el('speed').textContent='On foot   /   '+(cam.position.z>21.3?'Driveway':cam.position.x>5?'House':cam.position.x> -3?'Pool deck':'Garage')
  }else{
    const back=forward.clone().applyAxisAngle(vec(0,1,0),orbit)
    cam.position.copy(car.position).addScaledVector(back,-5.4);cam.position.y+=2.35
    cam.lookAt(car.position.clone().add(vec(0,.9,0)).addScaledVector(back,2.4))
    el('speed').textContent='BRZ   /   '+Math.round(state.speed*2.23694)+' mph'
  }
  if(now>hold)msg.textContent=!state.walk&&state.car[2]>39?'Temporary apron · Auto brake active at 41 m · S to reverse':''
  render.render(scene,cam)
 }
 render.setAnimationLoop(draw)
}
start().catch(fail)
