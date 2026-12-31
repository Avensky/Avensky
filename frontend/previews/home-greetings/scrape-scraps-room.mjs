import {BoxGeometry,CylinderGeometry,TorusGeometry,Group,Mesh,MeshStandardMaterial,Matrix4,Vector3} from "three";
import {scrapeGeometry as g,scrapeState,scrapeTake} from "./scrape-scraps-motion.mjs";
function part(parent,name,geo,color,x,y,z){
  const m=new Mesh(geo,new MeshStandardMaterial({color,roughness:.68}));m.name=name;m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;parent.add(m);return m;
}
const box=(p,n,w,h,d,x,y,z,c)=>part(p,n,new BoxGeometry(w,h,d),c,x,y,z);
export function scrapeScrapsRoom(scene,claims=new Map()){
  let active=null;
  const root=new Group(),fixed=new Group(),tool=new Group(),plate=new Group(),caddy=new Group(),scraps=[];
  root.name="Scrape scraps";root.visible=false;scene.add(root);root.add(fixed,plate,caddy,tool);
  box(fixed,"table top",.64,.04,.83,.56,g.top-.02,0,0x272d2e);
  for(const x of [.28,.84])for(const z of [-.36,.36])box(fixed,"leg",.045,.75,.045,x,.375,z,0x343839);
  plate.name="used plate";plate.position.set(g.plate[0],g.top,g.plate[2]);
  part(plate,"plate foot",new CylinderGeometry(.074,.069,.018,48),0xe7dfce,0,.009,0);
  part(plate,"ceramic",new CylinderGeometry(g.radius,.074,.010,64),0xe7dfce,0,.023,0);
  part(plate,"rim",new TorusGeometry(g.radius-.003,.003,10,64),0x7d9e97,0,.028,0).rotation.x=Math.PI/2;
  caddy.name="scrap caddy";caddy.position.set(...g.caddy);
  const w=g.caddyWidth,d=g.caddyDepth;
  box(caddy,"caddy floor",w,.005,d,0,.0025,0,0x315b55);
  for(const s of [-1,1]){
    box(caddy,"caddy wall",.006,.019,d,s*(w-.006)/2,.0095,0,0x487d73);
    box(caddy,"caddy wall",w-.012,.019,.006,0,.0095,s*(d-.006)/2,0x487d73);
  }
  // The smooth ceramic spoon rest supports the shank, leaving the
  // wooden handle overhanging freely for thumb and fingertips.
  box(fixed,"utensil rest",.112,.009,.074,g.dock[0]+.106,g.top+.0045,g.dock[2],0x487d73);
  box(fixed,"rest support",.024,g.dock[1]-.0035-g.top-.009,.046,g.dock[0]+.102,(g.dock[1]-.0035+g.top+.009)/2,g.dock[2],0x487d73);
  tool.name="scraper";tool.userData.owner="utensil rest";
  part(tool,"rounded wooden handle",new CylinderGeometry(.007,.007,.076,24),0x795438,0,0,0).rotation.z=-Math.PI/2;
  part(tool,"steel shank",new CylinderGeometry(.0034,.0034,.095,20),0xbcc7c9,.082,0,0).rotation.z=-Math.PI/2;
  box(tool,"scraper blade",.035,.007,.043,g.shaft-.007,0,0,0xaebbbd);
  for(const [i,p] of g.startScraps.entries()){
    const scrap=part(root,"scrap "+(i+1),new CylinderGeometry(.012,.010,.014,10),i?0xd5933d:0x6b8b44,...p);scraps.push(scrap);
  }
  const fixedParts=[];for(const obj of [fixed,plate,caddy,tool]) obj.traverse(o=>{
    if(o===tool)return;fixedParts.push([o,o.parent,o.position.clone(),o.quaternion.clone(),o.scale.clone(),o.children.length]);
  });
  const axis=new Vector3(),normal=new Vector3(),side=new Vector3(),matrix=new Matrix4(),expected=tool.position.clone(),rot=tool.quaternion.clone();
  const poses=scraps.map(o=>o.position.clone());let q;
  function position(t){
    q=scrapeState(t);tool.position.set(...q.center);axis.set(...q.along);normal.set(...q.normal).negate();
    side.crossVectors(axis,normal).normalize();normal.crossVectors(side,axis).normalize();
    tool.quaternion.setFromRotationMatrix(matrix.makeBasis(axis,normal,side));tool.userData.owner=q.owner;
    expected.copy(tool.position);rot.copy(tool.quaternion);
    for(const [i,s] of scraps.entries()){s.position.set(...q.scraps[i].position);poses[i].copy(s.position);s.userData.owner=q.scraps[i].owner;}
  }
  position(0);
  function intact(){
    return root.parent===scene&&root.children.length===6&&root.position.lengthSq()===0&&root.rotation.x===0&&root.rotation.z===0&&root.scale.toArray().every(v=>v===1)
      &&tool.parent===root&&tool.visible&&tool.children.length===3&&tool.position.equals(expected)&&tool.quaternion.equals(rot)&&tool.scale.toArray().every(v=>v===1)&&tool.userData.owner===q.owner
      &&scraps.every((s,i)=>s.parent===root&&s.visible&&s.position.equals(poses[i])&&s.userData.owner===q.scraps[i].owner)
      &&fixedParts.every(([o,p,pos,r,scale,n])=>o.parent===p&&o.visible&&o.position.equals(pos)&&o.quaternion.equals(r)&&o.scale.equals(scale)&&o.children.length===n);
  }
  function reserve(take,hero,conditions={}){
    if(active||take.title!==scrapeTake.title||!["Dorian","Vesper"].includes(hero))return null;
    const keys=["table","used plate","scrap caddy","scraper","scrape approach"],heading=hero==="Dorian"?0:Math.PI;
    const available=()=>conditions.available!==false&&conditions.actorAvailable!==false&&!conditions.leftBusy&&!conditions.rightBusy&&!conditions.seatOccupied
      &&!conditions.plateMissing&&!conditions.scraperMissing&&!conditions.caddyMissing&&!conditions.caddyFull&&!conditions.plateEmpty&&!conditions.scrapsAlreadyClaimed&&intact()
      &&!(conditions.obstacles??[]).some(({x,z,radius})=>Math.hypot(Math.max(0,Math.abs(x)-.29),Math.max(0,Math.abs(z)-.4))<=radius);
    if(!available()||keys.some(k=>claims.has(k)))return null;
    root.rotation.y=heading;root.visible=true;position(0);
    const ticket={hero,draw(t){
      if(active!==ticket)return false;
      if(!Number.isFinite(t)||!available()||!root.visible||root.rotation.y!==heading||keys.some(k=>claims.get(k)!==ticket)){ticket.release();return false;}
      position(t);return true;
    },release(){
      if(active!==ticket)return;active=null;for(const k of keys)if(claims.get(k)===ticket)claims.delete(k);
      if(intact())position(0);root.visible=false;
    }};
    active=ticket;for(const k of keys)claims.set(k,ticket);return ticket;
  }
  return {reserve};
}
