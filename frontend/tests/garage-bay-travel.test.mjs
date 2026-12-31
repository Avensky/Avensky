import assert from "node:assert/strict";
import test from "node:test";
import { PerspectiveCamera, Spherical, Vector3 } from "three";
import { bayFrame, copyGarageView, inspectionNear, showroomZoom, vehicleAimHeight, vehicleEye, vehicleEyeCeiling, vehicleOpening } from "../src/game/preview/workshopFraming.ts";
import { blendGarageOrbit, orbitGarageCamera } from "../src/game/preview/garageOrbitAngles.ts";
import { GARAGE_PARKING } from "../src/game/preview/garageServiceLayout.ts";
import { GarageCameraTravel } from "../src/game/preview/garageCameraTravel.ts";
import { garageMenuCamera } from "../src/game/preview/garageMenuCamera.ts";
import { rosterCamera } from "../src/game/preview/rosterCamera.ts";

test("the bay-wall camera keeps the driver in frame during the turn in both directions", () => {
  for (const [width, height] of [[844, 390], [375, 812], [320, 568], [1280, 720]]) {
    for (const station of ["roster", "wardrobe", "vehicle", "world_editor"]) {
      const other = station === "roster" ? rosterCamera() : garageMenuCamera(station);
      other.subject = "ready";
      const entry = garageMenuCamera("enter_world");
      for (const [source, target] of [[other, entry], [entry, other]]) {
        for (const yaw of [-.24, 0, .24]) for (const pitch of [-.09, 0, .09]) {
          const travel = new GarageCameraTravel(), camera = new PerspectiveCamera();
          const frame = (shot, time, immediate = false) =>
            travel.frame(camera, shot, width, height, 1, yaw, pitch, time, immediate);
          frame(source, 0, true);
          const start = camera.position.clone();
          frame(target, 10);
          assert.ok(start.distanceTo(camera.position) < 1e-8);
          for (let ms = 35; ms <= 1010; ms += 25) {
            frame(target, ms);
            camera.updateMatrixWorld();
            for (const y of [0, 1.74]) {
              const point = new Vector3(0, y, 0).project(camera);
              assert.ok(Math.abs(point.x) < 1 && Math.abs(point.y) < 1 && Math.abs(point.z) < 1,
                `${station} ${width}x${height} at ${ms} ms`);
            }
          }
          assert.equal(travel.moving, false);
        }
      }
    }
  }
});

test("returning to the same garage station starts from the displayed inspection angle and zoom", () => {
  const travel = new GarageCameraTravel();
  const room = new PerspectiveCamera(), inspector = new PerspectiveCamera(60);
  const shot = garageMenuCamera("wardrobe");
  const frame = (time, immediate) => travel.frame(room, shot, 844, 390, 1, 0, 0, time, immediate);
  frame(0, true);
  const destination = room.position.clone();
  inspector.position.set(.4, 1.6, 2.4);
  inspector.lookAt(0, 1.45, 0);
  inspector.zoom = 1.3;
  inspector.setViewOffset(844, 390, 160, -12, 844, 390);
  copyGarageView(inspector, room);
  room.userData.returnedFromWorkshop = true;
  frame(100);
  assert.ok(room.position.distanceTo(inspector.position) < 1e-8);
  assert.ok(room.quaternion.angleTo(inspector.quaternion) < 1e-6);
  assert.ok(Math.abs(room.fov - inspector.getEffectiveFOV()) < 1e-8);
  assert.equal(room.view.offsetX, 160);
  assert.equal(room.view.offsetY, -12);
  for (let time = 150; time <= 600; time += 50) frame(time);
  assert.ok(room.position.distanceTo(destination) > .1 && room.position.distanceTo(inspector.position) > .1);
  for (let time = 650; time <= 1100; time += 50) frame(time);
  assert.ok(room.position.distanceTo(destination) < 1e-8);
  assert.equal(travel.moving, false);
});

test("the rotating showroom car fits the actual open rectangle in portrait and landscape", () => {
  for (const [width, height, left, top, openWidth, openHeight] of [
    [375, 812, 6, 54, 361, 313], [844, 390, 15, 40, 454, 308], [1280, 720, 18, 52, 690, 560],
  ]) {
    const camera = new PerspectiveCamera(width < height ? 75 : 42, width / height);
    const target = new Vector3(0, .84, 0);
    camera.position.set(2.8, 2.5, 5.8);
    camera.lookAt(target);
    const distance = camera.position.distanceTo(target);
    const x = 1.2, y = .84, z = 2.65;
    const elevation = Math.asin((camera.position.y - target.y) / distance);
    camera.zoom = Math.min(1, showroomZoom({radius:Math.hypot(x,z), halfHeight:y}, distance, elevation,
      camera.fov, height, openWidth, openHeight));
    camera.setViewOffset(width, height, width / 2 - (left + openWidth / 2),
      height / 2 - (top + openHeight / 2), width, height);
    camera.updateMatrixWorld();
    const axis = new Vector3(0,1,0);
    for (let yaw = 0; yaw < Math.PI * 2; yaw += Math.PI / 12) {
      for (const dx of [-x,x]) for (const dy of [-y,y]) for (const dz of [-z,z]) {
        const p = new Vector3(dx,dy,dz).applyAxisAngle(axis,yaw).add(target).project(camera);
        const screenX = (p.x + 1) * width / 2, screenY = (1 - p.y) * height / 2;
        assert.ok(screenX >= left && screenX <= left + openWidth, `vehicle width at ${width}×${height}`);
        assert.ok(screenY >= top && screenY <= top + openHeight, `vehicle height at ${width}×${height}`);
      }
    }
  }
});

test("oversized trial vehicles fit the same rotating showroom frame as cars",async()=>{
  const {bayFrame,trialDisplayScale}=await import("../src/game/preview/workshopFraming.ts");
  for(const [diameter,height] of [[4.9,1.5],[2.2,1.1],[15,3],[150,45],[3,6]]){
    const scale=trialDisplayScale(diameter,height);
    assert.ok(scale*diameter<=2*GARAGE_PARKING.radius+1e-7 && scale*height<=2*bayFrame.halfHeight+1e-7);
  }
  assert.equal(trialDisplayScale(4.9,1.5),1);
  assert.equal(trialDisplayScale(2.2,1.1),1);
});

test("catalog framing ignores changing titles and thumbnails, studio framing follows each tab", () => {
  const editor = {left:20,top:100,width:840,height:520};
  const next = {...editor,left:140,width:690};
  const catalog = vehicleOpening(1400,800,"catalog",false,null);
  assert.deepEqual(vehicleOpening(1400,800,"catalog",false,editor),catalog);
  assert.deepEqual(vehicleOpening(1400,800,"catalog",false,next),catalog);
  assert.deepEqual(vehicleOpening(1400,800,"studio",false,editor),{...editor,width:796,height:470});
  assert.deepEqual(vehicleOpening(1400,800,"studio",false,next),{...next,width:646,height:470});
  assert.deepEqual(vehicleOpening(1400,800,"hidden",true,next),{left:0,top:0,width:1400,height:800});
});

test("Camaro at 100% keeps the same exterior lens through the front of the deck and extreme drags", () => {
  const deck = new Vector3(...GARAGE_PARKING.position);
  const target = deck.clone().setY(vehicleAimHeight);
  const initial = new Vector3(...vehicleEye).add(deck);
  const distance = initial.distanceTo(target);
  const front = -Math.atan2(vehicleEye[0],vehicleEye[2]);
  const sphere = new Spherical();
  for (const [w,h,editor] of [
    [1138,559,{left:160,top:48,width:572,height:476}],
    [2048,955,{left:284,top:72,width:1032,height:805}],
  ]) {
    const frame = vehicleOpening(w,h,"studio",false,editor);
    const camera = new PerspectiveCamera(50,w/h,inspectionNear(.1,distance));
    for (const pitch of [-10,-.35,0,.09,10]) {
      let lens;
      for (let i=0;i<24;i++) {
        const yaw = front + i*Math.PI/12;
        const eye = camera.position.copy(initial);
        const actual = orbitGarageCamera(eye,target,yaw,pitch,sphere,vehicleEyeCeiling);
        assert.ok(Math.abs(eye.distanceTo(target)-distance)<1e-9);
        assert.ok(eye.y>=.30-1e-9 && eye.y<=vehicleEyeCeiling+1e-9);
        if (i===0) assert.ok(Math.abs(eye.x-target.x)<1e-9 && eye.z>target.z);
        if (pitch===0) assert.ok(Math.abs(actual)<1e-9);
        const elevation = Math.asin((eye.y-target.y)/distance);
        camera.lookAt(target);
        camera.zoom = showroomZoom(bayFrame,distance,elevation,camera.fov,h,frame.width,frame.height,vehicleAimHeight-bayFrame.centerY);
        lens ??= camera.getEffectiveFOV();
        assert.ok(lens < 75 && Math.abs(camera.getEffectiveFOV()-lens)<1e-9);
        camera.setViewOffset(w,h,w/2-frame.left-frame.width/2,h/2-frame.top-frame.height/2,w,h);
        camera.updateMatrixWorld();
        for (let a=0;a<2*Math.PI;a+=Math.PI/24) for (const y of [0,2*bayFrame.halfHeight]) {
          const p = new Vector3(bayFrame.radius*Math.cos(a),y,bayFrame.radius*Math.sin(a)).add(deck).project(camera);
          const x = (p.x+1)*w/2-frame.left, top = (1-p.y)*h/2-frame.top;
          assert.ok(x>0 && x<frame.width && top>0 && top<frame.height && Math.abs(p.z)<1);
        }
      }
    }
    const reset = camera.position.copy(initial);
    orbitGarageCamera(reset,target,0,0,sphere,vehicleEyeCeiling);
    assert.ok(reset.distanceTo(initial)<1e-9);
  }
});

test("a half-turn reset stays level and crosses the heading seam by the short route", () => {
  const target = new Vector3(...GARAGE_PARKING.position).setY(vehicleAimHeight);
  const home = new Vector3(...vehicleEye).add(new Vector3(...GARAGE_PARKING.position));
  const sphere = new Spherical();
  const at = yaw => {
    const point = home.clone();
    orbitGarageCamera(point,target,yaw,0,sphere,vehicleEyeCeiling);
    return point;
  };
  for (const yaw of [Math.PI,Math.PI-.01,-Math.PI+.01]) {
    const eye = at(yaw);
    for (let i=0;i<80;i++) {
      blendGarageOrbit(eye,target,home,.25,sphere);
      assert.ok(Math.abs(eye.y-home.y)<1e-9);
      assert.ok(Math.abs(eye.distanceTo(target)-home.distanceTo(target))<1e-9);
    }
    assert.ok(eye.distanceTo(home)<1e-7);
  }
  const seam = Math.PI - Math.atan2(vehicleEye[0],vehicleEye[2]);
  const eye = at(seam-.1);
  blendGarageOrbit(eye,target,at(seam+.1),.5,sphere);
  assert.ok(eye.distanceTo(at(seam))<1e-9);
});

test("a collapsed or stale editor measurement cannot force a fisheye lens", () => {
  const opening = editor => vehicleOpening(1138,559,"studio",false,editor);
  const valid = {left:160,top:48,width:572,height:476};
  for (const change of [{width:45},{height:51},{left:850},{top:Infinity},{width:NaN}]) {
    assert.deepEqual(opening({...valid,...change}),opening(null));
  }
});

test("Reset view clears the part and zoom and signals another reset even from Exterior", async () => {
  const {selectVehicleView,useVehicleBrowsePreview: browse} = await import("../src/game/preview/vehicleBrowsePreviewStore.ts");
  const {usePreviewZoom: zoom} = await import("../src/game/preview/previewZoomStore.ts");
  const {resetView} = browse.getState();
  try {
    browse.setState({inspectionView:"Rims"});
    for (let i=1;i<=2;i++) {
      zoom.setState({level:3});
      selectVehicleView("Exterior");
      assert.equal(browse.getState().inspectionView,"Exterior");
      assert.equal(browse.getState().resetView,resetView+i);
      assert.equal(zoom.getState().level,0);
    }
  } finally {
    browse.setState(browse.getInitialState());
    zoom.setState(zoom.getInitialState());
  }
});

test("a hologram uses real vehicle dimensions to choose suitable parking",async()=>{
  const {storageFor}=await import("../src/game/preview/vehicleStorage.ts");
  const truck={id:"stage-medium-truck",motion:"ground",dimensions:[2.6,3.4,8]};
  const home={accessible:true,clearWidth:4,clearLength:10,clearHeight:4};
  assert.equal(storageFor(truck),"Work yard");
  assert.equal(storageFor(truck,home),"Home parking");
  assert.equal(storageFor(truck,{...home,clearHeight:3}),"Work yard");
  assert.equal(storageFor(truck,{...home,accessible:false}),"Work yard");
  for(const [motion,place] of [["boat","Marina"],["plane","Airfield"],["helicopter","Helipad"],["drone","Flight pad"]])
    assert.equal(storageFor({...truck,motion},home),place);
});

test("Large SUV clears both side catalog positions and portrait tiles at default zoom", async()=>{
  for(const left of [false,true]) for(const [w,h] of [[1920,1080],[2048,1009],[1366,768],[1024,768],[844,390],[390,844]]){
    const camera=new PerspectiveCamera(42,w/h);
    camera.position.set(...vehicleEye);
    camera.lookAt(0,vehicleAimHeight,0);
    const frame=vehicleOpening(w,h,"catalog",left,null);
    const shift=w/2-(frame.left+frame.width/2);
    const range=camera.position.distanceTo(new Vector3(0,vehicleAimHeight,0));
    const elevation=Math.asin((vehicleEye[1]-vehicleAimHeight)/range);
    camera.zoom=showroomZoom(bayFrame,range,elevation,camera.fov,h,frame.width,frame.height,vehicleAimHeight-bayFrame.centerY);
    camera.setViewOffset(w,h,shift,h/2-(frame.top+frame.height/2),w,h);
    camera.updateMatrixWorld();
    assert.ok(Math.abs(new Vector3().project(camera).x+2*shift/w)<1e-6);
    const points=[];
    for(const x of [-3.1,3.1])for(const y of [0,2.48])for(const z of [-1.34,1.34]){
      const p=new Vector3(x,y,z).project(camera);
      assert.ok(Math.abs(p.x)<.97 && p.y<.86 && p.y>-.62);
      if(w>h)assert.ok(left ? p.x>-.42 : p.x<.42,"side panel clearance");
      else assert.ok(p.y>.08,"portrait inspector clearance");
      if(!left && h>=460 && w/h>1.52)assert.ok(p.x<.31,"leave room for the bumper and inset");
      points.push((p.x+1)*w/2);
    }
    assert.ok(Math.max(...points)-Math.min(...points)>.80*Math.min(w,h));
  }
});

test("the full rotating bay stays clear at fitted zoom, including a wall-clamped orbit", () => {
  const target = new Vector3(0,vehicleAimHeight,0);
  for (const [w,h] of [[320,568],[568,320],[390,844],[768,1024],[844,390],[1024,768],[1920,1080],[2560,1080]]) {
    const editor = {left:w*.04,top:h*.075,width:w*(w>h ? .60 : .94),height:h*(w>h ? .78 : .43)};
    for (const view of ["catalog","customizer","inspect","studio","hidden"]) {
      const frame = vehicleOpening(w,h,view,false,editor);
      const center = frame.left + frame.width/2;
      if (view === "inspect") assert.equal(center,w/2);
      if (["catalog","customizer"].includes(view) && w<=h) assert.ok(frame.top+frame.height < h*.5);
      if (view === "customizer" && w>h) assert.ok(frame.left + frame.width < w - Math.min(440,Math.max(228,w*.28)));
      for (const [distance,elevation] of [[8.66,.092],[7.1,-.1],[6.2,.48],[5.9,1.25]]) {
        const camera = new PerspectiveCamera(50,w/h,inspectionNear(.1,distance));
        camera.position.set(0,vehicleAimHeight+distance*Math.sin(elevation),distance*Math.cos(elevation));
        camera.lookAt(target);
        camera.zoom = showroomZoom(bayFrame,distance,elevation,camera.fov,h,frame.width,frame.height,vehicleAimHeight-bayFrame.centerY);
        camera.setViewOffset(w,h,w/2-center,h/2-frame.top-frame.height/2,w,h);
        camera.updateMatrixWorld();
        let fill = 0;
        for (let angle=0;angle<Math.PI*2;angle+=Math.PI/90) for (const y of [0,2*bayFrame.halfHeight]) {
          const p = new Vector3(bayFrame.radius*Math.cos(angle),y,bayFrame.radius*Math.sin(angle)).project(camera);
          const x = (p.x+1)*w/2, top = (1-p.y)*h/2;
          const fraction = Math.max(Math.abs(x-center)*2/frame.width, Math.abs((top-frame.top)*2/frame.height-1));
          assert.ok(fraction<=.971 && Math.abs(p.z)<1, `${view} ${w}×${h} clips at ${angle}`);
          fill = Math.max(fill,fraction);
        }
        assert.ok(fill>.96,"a fitted car uses the available space");
      }
    }
  }
});

test("wheel and pinch zoom share limits and do not replay a rotation after lifting one finger", async () => {
  const {connectVehicleZoom,PREVIEW_ZOOM_LEVELS: levels,usePreviewZoom} = await import("../src/game/preview/previewZoomStore.ts");
  const surface = new EventTarget();
  const disconnect = connectVehicleZoom(surface);
  const emit = (type,values) => surface.dispatchEvent(Object.assign(new Event(type,{cancelable:true}),values));
  const wheel = (deltaY,extra={}) => emit("wheel",{deltaX:0,deltaMode:0,deltaY,...extra});
  const zoom = () => levels[usePreviewZoom.getState().level];
  assert.equal(zoom(),1);
  assert.equal(wheel(-100,{ctrlKey:true}),true);
  assert.equal(wheel(-100,{deltaX:210}),true);
  assert.equal(zoom(),1);
  for (let i=0;i<12;i++) assert.equal(wheel(-100),false);
  assert.equal(zoom(),3);
  for (let i=0;i<12;i++) wheel(100);
  assert.equal(zoom(),1);
  let drags=0;
  surface.addEventListener("pointermove",()=>drags++);
  const touch = (action,pointerId,clientX) => emit("pointer"+action,{pointerId,clientX,clientY:1,pointerType:"touch"});
  touch("down",1,0);
  touch("down",2,100);
  touch("move",2,310);
  assert.equal(zoom(),3);
  touch("move",2,115);
  assert.equal(zoom(),1.15);
  touch("up",2,115);
  touch("move",1,45);
  touch("cancel",1,45);
  assert.equal(drags,0);
  touch("down",3,0);
  touch("move",3,10);
  touch("up",3,10);
  assert.equal(drags,1);
  disconnect();
  assert.equal(wheel(-100),true);
  assert.equal(zoom(),1.15);
  usePreviewZoom.setState({level:0});
});
