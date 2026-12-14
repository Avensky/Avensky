/* Offline DOM + exact Canvas2D execution. These are not browser screenshots,
 * native gameplay, physical-device layout or frame-rate acceptance. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {createRequire}=require('node:module');
const projectRequire=createRequire(process.env.AVENSKY_FRONTEND_PACKAGE||path.resolve(__dirname,'../../frontend/package.json'));
const {JSDOM}=projectRequire('jsdom');
const {createCanvas}=require('@napi-rs/canvas');
const file=process.argv[2],out=process.argv[3];
if(!file||!out)throw new Error('Usage: node check_mall_viewer.cjs <inspector.html> <output-directory>');
fs.mkdirSync(out,{recursive:true});const html=fs.readFileSync(file,'utf8');
const results=[];
function create(w,h){
 const frames=new Map();let serial=0,draws=0;const errors=[],requests=[],native=createCanvas(w,h),ctx=native.getContext('2d');
 const reset=ctx.setTransform.bind(ctx);ctx.setTransform=(...v)=>{draws++;reset(...v)};
 const dom=new JSDOM(html,{url:'https://offline.invalid/mall-plan',runScripts:'dangerously',beforeParse(win){
  win.innerWidth=w;win.innerHeight=h;win.devicePixelRatio=1;
  win.requestAnimationFrame=fn=>{frames.set(++serial,fn);return serial};
  win.cancelAnimationFrame=id=>frames.delete(id);
  win.HTMLCanvasElement.prototype.getContext=()=>ctx;
  win.HTMLCanvasElement.prototype.setPointerCapture=()=>{};
  win.fetch=()=>{requests.push('fetch');throw Error('Unexpected network request')};
  win.addEventListener('error',e=>errors.push(e.message));
 }});
 function flush(){for(let k=0;k<10&&frames.size;k++){const jobs=[...frames.values()];frames.clear();jobs.forEach(fn=>fn(k*16))}assert.equal(frames.size,0,'idle renderer must settle');assert.deepEqual(errors,[])}
 flush();return{dom,native,ctx,flush,frames,errors,requests,getDraws:()=>draws};
}
function point(view,x,y){return[(view.panY-y)/view.zoom,(x-view.panX)/view.zoom]}
function near(a,b){a.forEach((v,i)=>assert.ok(Math.abs(v-b[i])<1e-7,`${v} != ${b[i]}`))}
function hud(r,w,h){
 const c=r.ctx,doc=r.dom.window.document,mobile=w<=760;c.setTransform(1,0,0,1,0,0);c.textAlign='left';c.textBaseline='alphabetic';
 c.fillStyle='#0b1729';c.beginPath();c.moveTo(0,0);c.lineTo(w*.85,0);c.lineTo(w*.85-30,74);c.lineTo(0,74);c.closePath();c.fill();
 c.fillStyle='#82b7ff';c.fillRect(0,0,w,3);c.font='bold 20px sans-serif';c.fillText('AVENSKY',20,32);c.font='11px sans-serif';c.fillStyle='#a6b9d3';c.fillText('MALL / AUTHORED PLAN',20,55);
 c.font='12px sans-serif';c.fillStyle='#e6efff';if(!mobile)c.fillText(doc.getElementById('title').textContent,230,38);
 c.fillStyle='#0b1729';const buttons=[...doc.querySelectorAll('nav button')];
 if(mobile){c.fillRect(8,h-77,w-16,65);buttons.forEach((b,i)=>{let x=15+i*(w-30)/buttons.length;c.font='9px sans-serif';c.fillStyle=b.getAttribute('aria-pressed')==='true'?'#58e0b0':'#a6b9d3';c.fillText(b.textContent.trim(),x,h-40)})}
 else{
  buttons.forEach((b,i)=>{c.fillStyle='#0b1729';c.fillRect(16,95+i*51,132,44);c.fillStyle=b.getAttribute('aria-pressed')==='true'?'#58e0b0':'#e6efff';c.font='12px sans-serif';c.fillText(b.textContent.trim(),30,122+i*51)});
  const x=w-322;c.fillStyle='#0b1729';c.fillRect(x,95,306,h-170);c.fillStyle='#58e0b0';c.font='10px sans-serif';c.fillText('AUTHORED PLAN RENDER',x+18,118);c.fillStyle='#e6efff';c.font='bold 14px sans-serif';c.fillText('Floor and item inspector',x+18,148);
  let y=184;c.font='12px sans-serif';for(const li of doc.querySelectorAll('#notes li')){let ll='';for(const word of li.textContent.split(' ')){if(c.measureText(ll+' '+word).width>267&&ll){c.fillStyle='#a6b9d3';c.fillText(ll,x+18,y);y+=17;ll=word}else ll=(ll+' '+word).trim()}if(ll){c.fillText(ll,x+18,y);y+=17}y+=16}
 }
 c.fillStyle='#0b1729';c.fillRect(10,mobile?h-137:h-60,230,40);c.fillStyle='#e6efff';c.font='12px sans-serif';c.fillText('Fit       -       +       Labels       Inspect',22,mobile?h-112:h-35);
 c.fillStyle='#a6b9d3';c.font='10px sans-serif';c.fillText('Offline Canvas2D + illustrated HUD; not a browser / engine capture',12,h-8);
}
for(const size of [[1440,1000],[390,844],[844,390],[320,568]]){
 const[w,h]=size,r=create(w,h),win=r.dom.window,doc=win.document,api=win.__planInspector;
 assert.ok(api);const data=JSON.parse(doc.getElementById('plan-data').textContent);assert.equal(api.sceneCount,data.scenes.length);
 for(const s of data.scenes){api.selectScene(s.id);r.flush();assert.equal(api.scene(),s.id);assert.ok(doc.getElementById('plans').options.length);}
 results.push(`Every ${api.sceneCount} scene executes and selects at ${w}x${h}.`);
 api.selectScene('site');r.flush();hud(r,w,h);fs.writeFileSync(path.join(out,`Avensky-Mall-Canvas-${w}x${h}.png`),r.native.toBuffer('image/png'));
 if(w===1440){
  const cv=doc.getElementById('scene');let v=api.view(),anchor=point(v,400,300);
  cv.dispatchEvent(new win.WheelEvent('wheel',{clientX:400,clientY:300,deltaY:-120,bubbles:true,cancelable:true}));r.flush();near(anchor,point(api.view(),400,300));assert.ok(api.view().zoom>v.zoom);results.push('Wheel zoom preserves the world point under the pointer.');
  function p(type,id,x,y){const e=new win.MouseEvent(type,{clientX:x,clientY:y,bubbles:true});Object.defineProperty(e,'pointerId',{value:id});cv.dispatchEvent(e)}
  v=api.view();p('pointerdown',1,300,300);p('pointermove',1,340,280);p('pointerup',1,340,280);r.flush();near([api.view().panX,api.view().panY],[v.panX+40,v.panY-20]);assert.equal(api.selectedId(),undefined);results.push('Drag pans without selecting a room.');
  v=api.view();anchor=point(v,350,300);p('pointerdown',11,300,300);p('pointerdown',12,400,300);p('pointermove',11,280,300);p('pointermove',12,420,300);p('pointerup',11,280,300);p('pointerup',12,420,300);r.flush();near(anchor,point(api.view(),350,300));assert.ok(Math.abs(api.view().zoom-v.zoom*1.4)<1e-8);assert.equal(api.pointerCount(),0);results.push('Pinch preserves centroid focus, scales correctly, releases pointers and avoids selection.');
  api.selectScene('fitout-GE02');r.flush();const item=doc.getElementById('items');item.value='sd-plaza-bonita/GE02/fixture-01';item.dispatchEvent(new win.Event('change',{bubbles:true}));r.flush();assert.equal(api.selectedId(),item.value);assert.match(doc.getElementById('facts').textContent,/Plan size:/);results.push('Accessible item selection exposes exact ID and dimensions.');
  const count=r.getDraws();for(let k=0;k<10;k++)doc.getElementById('plus').click();assert.equal(r.frames.size,1);r.flush();assert.equal(r.getDraws(),count+1);r.flush();assert.equal(r.getDraws(),count+1);results.push('Repeated input coalesces into one drawing frame; idle has no drawing loop.');
  api.selectScene('ENT-U');r.flush();hud(r,w,h);fs.writeFileSync(path.join(out,'Avensky-Mall-Cinema-Canvas.png'),r.native.toBuffer('image/png'));
 }
 if(w===390){doc.getElementById('mobile-inspect').click();assert.ok(doc.body.classList.contains('inspect'));doc.getElementById('mobile-inspect').click();assert.ok(!doc.body.classList.contains('inspect'));results.push('Mobile inspector opens/closes through the actual DOM controls.');}
 assert.deepEqual(r.requests,[]);assert.deepEqual(r.errors,[]);r.dom.window.close();
}
const receipt={evidenceType:'offline DOM functional checks and native Canvas2D execution',htmlSha256:crypto.createHash('sha256').update(html).digest('hex'),checks:results,noNetworkRequests:true,noBrowserScreenshot:true,noNativeAcceptance:true,
 browserGate:'Local Chromium binary unavailable; Playwright browser download returned HTTP403. CSS layout and physical-device acceptance remain open. Rendered images combine exact Canvas commands with an illustrated HUD.'};
fs.writeFileSync(path.join(out,'viewer-checks.json'),JSON.stringify(receipt,null,2)+'\n');console.log(JSON.stringify(receipt));
