import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { act, createElement as h, Fragment } from "react";
import { createRoot } from "react-dom/client";
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Vector3 } from "three";

test("character-facing movement keeps steering, camera look and pace independent", async t => {
  const dom = new JSDOM('<main id="root"></main>', { url: "http://localhost/", pretendToBeVisual: true });
  const old = new Map(), frames = new Map(), sent = [];
  let serial = 0, clock = 1000, vite, root, transport;
  class Socket {
    static OPEN = 1; static CONNECTING = 0; static CLOSED = 3;
    readyState = 1;
    send(value) { sent.push(JSON.parse(value)); }
    close() { this.readyState = 3; }
  }
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document,
    navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement, HTMLSelectElement: dom.window.HTMLSelectElement,
    Event: dom.window.Event, CustomEvent: dom.window.CustomEvent, localStorage: dom.window.localStorage, WebSocket: Socket,
    IS_REACT_ACT_ENVIRONMENT: true, requestAnimationFrame: callback => { frames.set(++serial, callback); return serial; },
    cancelAnimationFrame: id => frames.delete(id) })) {
    old.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  document.hasFocus = () => true;
  Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
  HTMLElement.prototype.scrollIntoView = () => {};
  HTMLElement.prototype.setPointerCapture = () => {};
  const pad = { connected: true, index: 0, id: "hub-movement", axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 18 }, () => ({ pressed: false, value: 0 })) };
  navigator.getGamepads = () => [pad];
  const poll = () => act(async () => {
    const next = frames.entries().next().value; assert(next, "controller has a live input poll");
    frames.delete(next[0]); next[1](performance.now());
  });
  const button = async (index, pressed) => { pad.buttons[index] = { pressed, value: Number(pressed) }; await poll(); };
  const key = (type, code, repeat = false) => act(async () => window.dispatchEvent(new window.KeyboardEvent(type, { code, repeat, bubbles: true, cancelable: true })));
  const pointer = (target, type, x, y, id = 1) => act(async () => {
    const event = new window.MouseEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true });
    Object.defineProperty(event, "pointerId", { value: id }); target.dispatchEvent(event);
  });
  const near = (a, b, label) => assert.ok(Math.abs(a - b) < 1e-8, `${label}: ${a} versus ${b}`);
  try {
    vite = await createServer({ mode: "staging", define: { "import.meta.env.VITE_RUST_WS_URL": JSON.stringify("ws://localhost:9999") },
      server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] } });
    const load = path => vite.ssrLoadModule(`/src/${path}`);
    const { Keyboard } = await load("controls/Keyboard.ts"), { GameController } = await load("controls/GameController.ts");
    const { HubHud } = await load("game/hub/HubHud.tsx");
    const controls = await load("game/hub/hubControls.ts"), movement = await load("game/hub/hubMovement.ts");
    const transition = await load("game/hub/hubTransitionStore.ts");
    const { useHubStore: hub, resetHub, receiveHubActors } = await load("game/hub/hubStore.ts");
    const { useUIStore: ui } = await load("store/menus/uiStore.ts"), { useGameStore: game } = await load("store/presentation/gameStore.ts");
    const { useNetworkStore: network } = await load("store/session/networkStore.ts"), { useInputStore: input } = await load("store/input/inputStore.ts");
    const { usePreferencesStore: preferences } = await load("store/preferences/preferencesStore.ts");
    const { HubCameraObstruction } = await load("game/hub/hubCameraObstruction.ts");
    transport = await load("net/rustSocket.ts");
    const socket = transport.connectRustServer();
    const send = async (neutral = false) => {
      await act(async () => controls.sendHubMotion(socket, clock += 50, neutral));
      return sent.at(-1);
    };
    const reset = async (yaw = 0) => {
      await act(async () => {
        window.dispatchEvent(new window.Event("blur"));
        document.activeElement?.blur();
        transition.resetHubTransitions(); resetHub(); controls.resetHubControls();
        pad.axes.fill(0); pad.buttons = pad.buttons.map(() => ({ pressed: false, value: 0 }));
        game.setState({ editor: false, screen: "sandbox", camera: "DEFAULT", selectedVehicle: "brz", selectedMap: "harbor_gate" });
        ui.setState({ screen: "sandbox", overlay: null, isModeLoading: false });
        preferences.getState().update({ inputDevice: "keyboard", controllerDeadzone: .12 });
        network.setState({ connected: true, playerId: "me", room_id: 4, snapshot: { received_at_ms: performance.now(),
          entities: [{ id: "me", kind: "vehicle", vehicle_id: "brz", room_id: 4, position: [0, 1, 4], rotation: [0, 0, 0, 1], speed: 0 }] } });
        hub.setState({ world: 4, actors: { me: { id: "me", feet: [0, 0, 0], yaw, speed: 0, grounded: true } } });
        input.getState().releaseControls(); window.dispatchEvent(new window.Event("focus"));
      });
      await poll();
    };
    root = createRoot(document.getElementById("root"));
    await act(async () => root.render(h(Fragment, null, h(Keyboard), h(GameController), h(HubHud, { walking: true, drivingVehicle: false }))));
    const check = (name, action) => t.test(name, async () => { await reset(); await action(); });

    await check("greeting offers use the interaction control and require reciprocal authoritative progress", async () => {
      const me = hub.getState().actors.me;
      const peer = {...me, id:"peer", feet:[0,0,.82], yaw:Math.PI};
      const deliver = (tick, actors) => act(async () => receiveHubActors({ world_id:4,tick,actors },4));
      const action = () => document.querySelector(".hub-interact-action");
      await deliver(1, [me,peer]);
      assert.match(action().textContent,/Handshake/);
      await act(async () => document.querySelector(".hub-run-action").click());
      assert.match(action().textContent,/High five/);
      await act(async () => action().click());
      assert.deepEqual(sent.at(-1).greeting, {peer:"peer", kind:"high_five"});
      assert.equal(hub.getState().actors.me.partner, undefined);
      assert.equal((await send(true)).greeting, undefined);
      await key("keydown", "ShiftLeft");
      await key("keyup", "ShiftLeft");
      assert.match(action().textContent,/Fist bump/);
      await act(async () => action().click());
      assert.deepEqual(sent.at(-1).greeting, {peer:"peer",kind:"fist_bump"});
      await act(async () => document.querySelector(".hub-run-action").click());
      assert.match(action().textContent,/Handshake/);
      assert.equal(controls.useHubPaceStore.getState().runMode,false);
      const a = {...me,greeting:{peer:"peer",kind:"handshake",progress:.44}};
      const b = {...peer,greeting:{peer:"me",kind:"handshake",progress:.44}};
      await deliver(2, [me,{...peer,greeting:{peer:"me",kind:"handshake"}}]);
      assert.match(action().textContent,/Accept handshake/);
      await act(async () => action().click());
      assert.deepEqual(sent.at(-1).greeting,{peer:"peer",kind:"handshake"});
      for (const invalid of [[a,peer],[a,{...b,feet:[0,0,3]}],[a,{...b,greeting:{...b.greeting,progress:.65}}],
        [a,{...b,greeting:{...b.greeting,kind:"high_five"}}],[a,{...b,swimming:true}]]) {
        await deliver(3,invalid);
        assert.equal(hub.getState().tick,2);
      }
      await deliver(4,[b,a]);
      assert.deepEqual(hub.getState().actors.me.partner,{kind:"handshake",progress:.44,other:peer.feet});
      assert.match(action().textContent,/End greeting/);
      await act(async () => action().click());
      assert.deepEqual(sent.at(-1).greeting,{peer:"peer",kind:"cancel"});
      await deliver(5,[me]);
      assert.equal(hub.getState().actors.me.partner,undefined);
      assert.doesNotMatch(action().textContent,/handshake|high five|fist bump/i);
      await deliver(6,[me,{...peer,greeting:{peer:"me",kind:"fist_bump"}}]);
      assert.match(action().textContent,/Accept fist bump/);
      await act(async () => action().click());
      assert.deepEqual(sent.at(-1).greeting,{peer:"peer",kind:"fist_bump"});
      await deliver(7,[{...a,greeting:{...a.greeting,kind:"fist_bump"}},{...b,greeting:{...b.greeting,kind:"fist_bump"}}]);
      assert.equal(hub.getState().actors.me.partner.kind,"fist_bump");
    });

    await check("W+A strafes diagonally without turning and releasing A keeps W aimed forward", async () => {
      await reset(.8);
      assert.match(document.body.textContent, /Strafe/);
      assert.match(document.body.textContent, /Hold left mouse to turn/);
      await key("keydown", "KeyW"); await key("keydown", "KeyA");
      for (let i = 0; i < 12; i++) {
        const row = await send();
        near(row.yaw, .8, "facing is retained");
        near(row.x, Math.sin(.8 + Math.PI / 4), "diagonal X");
        near(row.z, Math.cos(.8 + Math.PI / 4), "diagonal Z");
      }
      await key("keyup", "KeyA");
      const forward = await send();
      near(forward.yaw, .8, "facing is retained");
      near(forward.x, Math.sin(.8), "forward X"); near(forward.z, Math.cos(.8), "forward Z");
      await key("keyup", "KeyW"); const idle = await send();
      near(idle.x, 0, "released X"); near(idle.z, 0, "released Z");
    });
    await check("held S backs up without flipping the facing, and D strafes to screen-right", async () => {
      await reset(.8); await key("keydown", "KeyS");
      for (let i = 0; i < 12; i++) {
        const row = await send(); near(row.yaw, .8, "backward facing");
        near(row.x, -Math.sin(.8), "backward X"); near(row.z, -Math.cos(.8), "backward Z");
        await act(async () => hub.setState({ actors: { me: { ...hub.getState().actors.me, yaw: row.yaw } } }));
      }
      await reset(); await key("keydown", "KeyD"); const right = await send();
      near(right.yaw, 0, "strafe heading");
      near(right.x, -1, "strafe right X"); near(right.z, 0, "strafe right Z");
      await key("keydown", "KeyW"); const diagonal = await send();
      near(diagonal.x, -Math.SQRT1_2, "diagonal X"); near(diagonal.z, Math.SQRT1_2, "diagonal Z");
    });
    await check("touch and gamepad retain stick turning while stationary", async () => {
      for (const device of ["touch", "gamepad"]) {
        await reset();
        controls.setHubMove(device, 1, 0);
        const row = await send();
        assert.ok(row.yaw < 0, device);
        near(row.x, 0, "stationary X"); near(row.z, 0, "stationary Z");
      }
    });
    await check("a held mouse turns in place and W retains that bearing without an orbit rebound", async () => {
      await reset(.8);
      controls.turnHubCamera(.45);
      controls.turnHubWalker(-.35);
      const idle = await send();
      near(idle.x, 0, "turning in place X"); near(idle.z, 0, "turning in place Z");
      near(idle.yaw, .45, "turning starts from confirmed heading");
      near(controls.getHubCameraYaw(), idle.yaw, "a mouse turn clears the previous look-around");
      const me = hub.getState().actors.me;
      near(controls.hubSteeringYaw(me), idle.yaw, "rendered yaw between packets");
      assert.equal(controls.hubSteeringYaw({ ...me, id: "another" }), undefined);
      assert.equal(controls.hubSteeringYaw({ ...me, climbing: true }), undefined);
      await key("keydown", "KeyW");
      controls.turnHubWalker(-.75);
      for (let i = 0; i < 10; i++) {
        const row = await send();
        near(row.yaw, -.30, "no drift after release");
        near(row.x, Math.sin(row.yaw), "forward along steering X");
        near(row.z, Math.cos(row.yaw), "forward along steering Z");
      }
      await act(async () => ui.setState({ overlay: "phone" }));
      controls.turnHubWalker(1.6);
      assert.equal((await send()).yaw, undefined);
      await act(async () => ui.setState({ overlay: null }));
      near((await send()).yaw, -.30, "a phone drag never changes the bearing");
    });
    await check("temporary look-around never steers the body and the camera returns behind confirmed yaw", async () => {
      await reset(1.2); controls.setHubCameraYaw(1.2);
      await key("keydown", "KeyW");
      controls.turnHubCamera(1); const looking = controls.getHubCameraYaw(); assert.ok(looking > 2);
      const row = await send(); near(row.yaw, 1.2, "camera leaves facing alone"); near(row.x, Math.sin(1.2), "movement ignores orbit");
      const afterLook = performance.now() + 1000;
      for (let i = 0; i < 100; i++) controls.advanceHubCameraYaw(1.2, 1 / 60, afterLook + i * 17);
      assert.ok(Math.abs(controls.getHubCameraYaw() - 1.2) < .002);
      const wrap = movement.followHubYaw(Math.PI - .01, -Math.PI + .01, .05);
      assert.ok(Math.abs(wrap) > 3, "camera follows the short arc across ±π");
    });
    await check("Shift temporarily runs and the visible mode toggle persists only until a world reset", async () => {
      await key("keydown", "KeyW"); assert.equal((await send()).run, false);
      await key("keydown", "ShiftLeft"); assert.equal((await send()).run, true);
      assert.match(document.querySelector(".hub-run-action").textContent, /Shift held/);
      await key("keyup", "ShiftLeft"); assert.equal((await send()).run, false);
      await act(async () => document.querySelector(".hub-run-action").click());
      assert.equal((await send()).run, true); assert.equal(document.querySelector(".hub-run-action").getAttribute("aria-pressed"), "true");
      await act(async () => controls.resetHubControls());
      assert.equal(controls.useHubPaceStore.getState().runMode, false); assert.equal((await send()).run, false);
    });
    await check("controller L3 toggles once per press and pause requires neutral before movement resumes", async () => {
      await act(async () => preferences.getState().update({ inputDevice: "controller" }));
      pad.axes[1] = -1; await poll(); assert.ok((await send()).z > .9);
      await button(10, true); await poll(); await poll(); assert.equal((await send()).run, true);
      await button(10, false); await button(10, true); assert.equal((await send()).run, false);
      await button(10, false);
      await act(async () => ui.setState({ overlay: "pause" })); near((await send()).z, 0, "pause neutral");
      await act(async () => ui.setState({ overlay: null })); await poll(); near((await send()).z, 0, "held stick stays disarmed");
      pad.axes[1] = 0; await poll(); pad.axes[1] = -1; await poll(); assert.ok((await send()).z > .9);
    });
    await check("airborne snapshots reject impossible jump speeds without changing input or collision", async () => {
      const tick=hub.getState().tick;
      const flying={id:"me",feet:[0,.6,.2],yaw:0,speed:1,
        grounded:false,swimming:false,climbing:false,vaulting:false,
        vault_progress:0,vertical_speed:4.4,dead:false,health:100,deaths:0,
        grip_seconds:17,climb_shift:0};
      receiveHubActors({world_id:4,tick:tick+1,actors:[flying]},4);
      assert.equal(hub.getState().tick,tick+1);
      assert.equal(hub.getState().actors.me.vertical_speed,4.4);
      for (const forged of [
        {...flying,vertical_speed:Infinity},
        {...flying,vertical_speed:-40},
        {...flying,vertical_speed:12},
        {...flying,grounded:true,vertical_speed:4.4},
        {...flying,swimming:true,vertical_speed:4.4},
        {...flying,vaulting:true,vertical_speed:4.4},
      ]) {
        receiveHubActors({world_id:4,tick:tick+2,actors:[forged]},4);
        assert.equal(hub.getState().tick,tick+1,"bad vertical velocity must reject snapshot");
      }
      receiveHubActors({world_id:4,tick:tick+2,actors:[
        {...flying,grounded:true,vertical_speed:0,feet:[0,0,.2]}]},4);
      assert.equal(hub.getState().actors.me.vertical_speed,0);
      assert.equal(hub.getState().actors.me.grounded,true);
    });
    await check("parkour comes from confirmed airborne snapshots and never goes back as input", async () => {
      const tick = hub.getState().tick;
      const air = {id:"me",feet:[0,1,.2],yaw:0,speed:5.15,grounded:false,vertical_speed:3};
      const run = {kind:"wall_run",side:1,progress:.2,distance:.42};
      const receive = (step,actor) => act(async () => receiveHubActors({world_id:4,tick:tick+step,actors:[actor]},4));
      await receive(1,{...air,parkour:run});
      assert.deepEqual(hub.getState().actors.me.parkour,run);
      assert.match(document.body.textContent,/Jump again to push off/);
      assert.equal(Object.hasOwn(await send(),"parkour"),false);
      for (const invalid of [null,{}, {...run,kind:"fly"}, {...run,progress:NaN}, {...run,progress:1.1},
        {...run,side:0}, {...run,distance:1}, {...run,kind:"ledge_leap"}]) {
        await receive(2,{...air,parkour:invalid});
        assert.equal(hub.getState().tick,tick+1);
      }
      for(const bad of [{grounded:true},{swimming:true},{climbing:true},{vaulting:true},{dead:true}]){
        await receive(2,{...air,...bad,vertical_speed:0,parkour:run});
        assert.equal(hub.getState().tick,tick+1);
      }
      await receive(2,{...air,parkour:{kind:"ledge_leap",side:-1,progress:.6}});
      assert.match(document.body.textContent,/Hold Jump to catch/);
      await receive(3,{...air,grounded:true,vertical_speed:0});
      assert.equal(hub.getState().actors.me.parkour,undefined);
    });
    await check("low fence vault locks repeat jumps and vehicle entry until a safe landing", async () => {
      await act(async () => hub.setState({actors:{me:{...hub.getState().actors.me,
        feet:[0,.75,.9],grounded:false,swimming:false,climbing:false,
        vaulting:true,vault_progress:.44,dead:false}}}));
      assert.match(document.body.textContent,/Vaulting a low fence or rail/);
      assert.equal(document.querySelector(".hub-jump-action").disabled,true);
      assert.equal(document.querySelector(".hub-interact-action").disabled,true);
      await key("keydown","KeyW");
      await key("keydown","Space");
      let row=await send();
      near(row.z,0,"vault ignores new movement input");
      near(row.x,0,"vault ignores turning");
      assert.equal(row.climb,false);
      assert.equal(row.jump,0,"cannot queue another Jump while vaulting");
      const original=hub.getState().tick;
      const actor={id:"me",feet:[0,.75,.9],yaw:0,speed:0,grounded:false,
        swimming:false,climbing:false,vaulting:true,vault_progress:3,
        climb_shift:0,health:100,deaths:0,dead:false,grip_seconds:17};
      receiveHubActors({world_id:4,tick:original+1,actors:[actor]},4);
      assert.equal(hub.getState().tick,original,
        "an impossible or forged vault progress must be ignored");
      const valid={...actor,vault_progress:.44,vault_height:.91,vault_front:.62};
      receiveHubActors({world_id:4,tick:original+1,actors:[valid]},4);
      assert.equal(hub.getState().tick,original+1);
      assert.equal(hub.getState().actors.me.vault_height,.91);
      assert.equal(hub.getState().actors.me.vault_front,.62);
      for(const bad of [
        {...valid,vault_height:1.8},
        {...valid,vault_front:NaN},
        {...valid,vault_front:1.2},
        {...valid,vault_front:undefined},
        {...valid,vaulting:false,vault_progress:0},
      ]){
        receiveHubActors({world_id:4,tick:original+2,actors:[bad]},4);
        assert.equal(hub.getState().tick,original+1,
          "invalid, missing or stale rail geometry cannot replace actor snapshots");
      }
      await key("keyup","Space");
      await key("keyup","KeyW");
      await act(async () => hub.setState({actors:{me:{...hub.getState().actors.me,
        feet:[0,0,1.6],grounded:true,vaulting:false,vault_progress:0}}}));
      assert.equal(document.querySelector(".hub-jump-action").disabled,false);
      assert.equal(document.querySelector(".hub-interact-action").disabled,true,
        "landing alone must not make an unknown car reachable");
      await act(async () => hub.setState({nearby:{
        id:"me",label:"Your BRZ",kind:"vehicle",reachable:true,
      }}));
      assert.equal(document.querySelector(".hub-interact-action").disabled,false,
        "confirmed nearby car can be entered once the real vault finishes");
      assert.equal(document.querySelector('[data-vaulting="true"]'),null);
    });
    await check("swimmers retain human movement, faster strokes and cannot jump or enter a car", async () => {
      await act(async () => hub.setState({actors:{me:{...hub.getState().actors.me,
        grounded:false,swimming:true,feet:[0,-.8,0]}}}));
      assert.match(document.querySelector(".hub-swim-status")?.textContent??"",/Aim for shore/);
      assert.equal(document.querySelector(".hub-jump-action").disabled,false,
        "the jump button is reused for deliberate canal wall grips");
      assert.equal(document.querySelector(".hub-interact-action").disabled,true);
      await key("keydown","KeyW");
      const normal=await send();
      assert.ok(normal.z>.9);
      assert.equal(normal.run,false);
      await key("keydown","ShiftLeft");
      const faster=await send();
      assert.equal(faster.run,true,"same run control speeds up paddling in water");
      await key("keyup","ShiftLeft");
      await key("keyup","KeyW");
      await act(async () => hub.setState({actors:{me:{...hub.getState().actors.me,
        swimming:false,grounded:true,feet:[0,0,0]}}}));
      assert.equal(document.querySelector(".hub-jump-action").disabled,false);
      assert.equal(document.querySelector(".hub-swim-status"),null);
    });
    await check("automatic catches display the short hold-Jump window and enforce snapshot bounds", async () => {
      const actor={...hub.getState().actors.me,grounded:false,swimming:false,
        climbing:true,climb_mode:"hanging",grip_seconds:11.5,catch_seconds:.45,
        health:100,dead:false};
      await act(async () => hub.setState({actors:{me:actor}}));
      assert.match(document.body.textContent,/Ledge caught!/);
      assert.match(document.body.textContent,/Hold Jump now/);
      await key("keydown","Space");
      assert.equal((await send()).climb,true,"hold to secure the server-owned catch");
      await key("keyup","Space");
      assert.equal((await send()).climb,false,"releasing grip permits real fall physics");
      const original=hub.getState().tick;
      receiveHubActors({world_id:4,tick:original+1,actors:[{
        id:"me",feet:[0,4,0],yaw:0,speed:0,grounded:false,
        swimming:false,climbing:true,climb_mode:"hanging",
        climb_shift:0,health:100,dead:false,deaths:0,
        grip_seconds:11.5,catch_seconds:0.4,climb_contact:{front:.70,height:1.35},
      }]},4);
      assert.equal(hub.getState().actors.me.catch_seconds,0.4);
      const held = hub.getState().actors.me;
      assert.deepEqual(held.climb_contact, {front:.70,height:1.35});
      assert.equal(Object.hasOwn(await send(), "climb_contact"), false);
      for (const invalid of [null, [], {front:NaN}, {front:-.1}, {front:.86},
        {front:.6,height:2}, {front:.6,height:null}, {front:.6,height:Infinity}]) {
        receiveHubActors({world_id:4,tick:original+2,actors:[{...held,climb_contact:invalid}]},4);
        assert.equal(hub.getState().tick,original+1,"invalid surface must reject the snapshot");
      }
      for (const mode of ["ascending","cornering",undefined]) {
        receiveHubActors({world_id:4,tick:original+2,actors:[{...held,climb_mode:mode}]},4);
        assert.equal(hub.getState().tick,original+1,"only hanging has a top surface");
      }
      const tick=hub.getState().tick;
      receiveHubActors({world_id:4,tick:tick+1,actors:[{
        id:"me",feet:[0,4,0],yaw:0,speed:0,grounded:false,
        swimming:false,climbing:true,climb_mode:"hanging",
        climb_shift:0,health:100,dead:false,deaths:0,
        grip_seconds:11.5,catch_seconds:7,
      }]},4);
      assert.equal(hub.getState().tick,tick,
        "client must reject forged or impossible catch-reaction times");
    });
    await check("held Space plus forward movement grips walls and releases without repeating jumps", async () => {
      await key("keydown","KeyW");
      await key("keydown","Space");
      const climbing=await send();
      assert.equal(climbing.climb,true,"hold Jump while moving into a wall");
      assert.ok(climbing.jump>0,"a fresh Space press still supplies the normal dry jump edge");
      await key("keydown","Space",true);
      const repeated=await send();
      assert.equal(repeated.jump,climbing.jump,"key repeats cannot add jump impulses");
      await key("keyup","Space");
      assert.equal((await send()).climb,false,"release lets go of the wall");
      await key("keydown","Space");
      assert.equal((await send()).climb,true);
      await act(async () => window.dispatchEvent(new window.Event("blur")));
      assert.equal((await send(true)).climb,false,"focus loss must release grip");
      await key("keyup","Space");
      await key("keyup","KeyW");
    });
    await check("holding Jump alone hangs, W/S climbs vertically, A/D shimmies and release drops", async () => {
      await act(async () => hub.setState({actors:{me:{...hub.getState().actors.me,
        feet:[0,8,0],grounded:false,climbing:true,climb_mode:"hanging",
        climb_shift:0,grip_seconds:10,dead:false}}}));
      assert.match(document.body.textContent,/Hanging from ledge/);
      await key("keydown","Space");
      let row=await send();
      assert.equal(row.climb,true,"held Jump alone must keep the grip");
      assert.equal(row.climb_vertical,0);
      assert.equal(row.climb_lateral,0);
      await key("keydown","KeyD");
      row=await send();
      assert.equal(row.climb_lateral,1,"D is a right-side shimmy");
      assert.equal(row.climb_vertical,0);
      assert.equal(row.yaw,0,"shimmy does not turn the body off its wall");
      await key("keyup","KeyD");
      await key("keydown","KeyA");
      row=await send();
      assert.equal(row.climb_lateral,-1,"A shimmies in the opposite direction");
      await key("keyup","KeyA");
      await key("keydown","KeyW");
      assert.equal((await send()).climb_vertical,1,"W pulls upward");
      await key("keyup","KeyW");
      await key("keydown","KeyS");
      assert.equal((await send()).climb_vertical,-1,"S descends the wall");
      await key("keyup","KeyS");
      await key("keyup","Space");
      row=await send();
      assert.equal(row.climb,false,"releasing grip causes the server to drop");
      assert.equal(row.climb_lateral,0);
      assert.equal(row.climb_vertical,0);
    });
    await check("sideways input holds an actual corner transfer without local yaw snapping", async () => {
      await act(async () => hub.setState({actors:{me:{...hub.getState().actors.me,
        feet:[0,8,0],grounded:false,swimming:false,climbing:true,
        climb_mode:"cornering",climb_shift:.75,grip_seconds:9,dead:false,yaw:Math.PI/4}}}));
      assert.match(document.body.textContent,/Turning a wall corner/);
      await key("keydown","Space");
      await key("keydown","KeyD");
      let row=await send();
      assert.equal(row.climb,true);
      assert.equal(row.climb_lateral,1);
      assert.equal(row.climb_vertical,0);
      assert.ok(Math.abs(row.yaw-Math.PI/4)<.001,"camera steering must not rewrite the server-facing wall normal");
      await key("keyup","KeyD");
      row=await send();
      assert.equal(row.climb_lateral,0,"releasing lateral input stops a new corner step");
      await key("keyup","Space");
      assert.equal((await send()).climb,false,"releasing Jump falls back to server gravity");
    });
    await check("human fatal falls and stamina are displayed without allowing dead input", async () => {
      await act(async () => hub.setState({actors:{me:{...hub.getState().actors.me,
        grounded:false,swimming:false,climbing:true,grip_seconds:7.1,health:35,deaths:0}}}));
      assert.match(document.body.textContent,/Grip 8s/);
      assert.match(document.body.textContent,/35\/100/);
      await key("keydown","KeyW");
      await key("keydown","Space");
      assert.equal((await send()).climb,true);
      await act(async () => hub.setState({actors:{me:{...hub.getState().actors.me,
        grounded:true,climbing:false,dead:true,health:0,deaths:1}}}));
      assert.match(document.body.textContent,/Fatal fall/);
      assert.equal(document.querySelector(".hub-jump-action").disabled,true);
      assert.equal(document.querySelector(".hub-interact-action").disabled,true);
      await key("keyup","Space");
      await key("keyup","KeyW");
    });
    await check("touch move and Run are separate, and cancelling the pointer releases movement", async () => {
      await act(async () => preferences.getState().update({ inputDevice: "touch" }));
      const stick = document.querySelector(".hub-move-stick"); assert(stick);
      stick.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100 });
      await pointer(stick, "pointerdown", 50, 15); let row = await send();
      assert.ok(row.z > .9); assert.equal(row.run, false, "full stick remains walk until Run is selected");
      await act(async () => document.querySelector(".hub-run-action").click()); row = await send(); assert.equal(row.run, true);
      await pointer(stick, "pointercancel", 50, 15); row = await send(); near(row.x, 0, "cancel X"); near(row.z, 0, "cancel Z");
    });
    await check("hood controls send only a fresh, in-reach service request and never start boarding", async () => {
      const buttons = () => [...document.querySelectorAll(".hub-hood-actions button")];
      const snapshot = (hood, age = 0) => network.setState({ snapshot: { received_at_ms: performance.now() - age,
        entities: [{ ...network.getState().getMe(), health: { road_parts: 2 << 12, hood } }] } });
      await act(async () => snapshot(4));
      assert.equal(buttons().length, 0, "out of reach");
      await act(async () => hub.setState({ actors: { me: { ...hub.getState().actors.me, feet: [0, 0, 6.7] } } }));
      assert.deepEqual(buttons().map(button => button.textContent), ["Tie down hood", "Toss hood"]);
      const before = sent.length;
      await act(async () => { snapshot(4, 800); buttons()[0].click(); });
      assert.equal(sent.length, before, "stale car snapshot");
      for (const [index, target] of ["hood_tie", "hood_toss"].entries()) {
        await act(async () => { snapshot(4); buttons()[index].click(); buttons()[1 - index].click(); });
        const request = hub.getState().pending;
        assert.ok(request);
        assert.equal(sent.length, before + index + 1, "double taps cannot send competing actions");
        assert.deepEqual(sent.at(-1), { type: "hub_interact", world_id: 4, request, target });
        assert.equal(transition.hubTransitionLocked(), false);
        assert.ok(buttons().every(button => button.disabled));
        await act(async () => controls.receiveHubResult({ world_id: 4, request, walking: true }));
        assert.equal(controls.hubMode(), "foot");
      }
      await act(async () => snapshot(81));
      assert.equal(buttons().length, 0, "tied down");
    });
    await check("preparation locks movement/jump but keeps visible Cancel and Escape available", async () => {
      let cancelled;
      await key("keydown", "KeyW"); await send();
      await act(async () => transition.prepareHubTransition({ actorId: "me", vehicle: "brz", kind: "enter" }, ready => { cancelled = ready; }));
      await key("keydown", "Space"); let row = await send(); near(row.z, 0, "preparation neutral"); assert.equal(row.jump, 0);
      assert.equal(document.querySelector(".hub-run-action").disabled, true);
      assert.match(document.querySelector(".hub-interact-action").textContent, /Cancel preparation/);
      await key("keydown", "Escape"); assert.equal(cancelled, false);
      row = await send(); near(row.z, 0, "held W cannot resume after cancellation");
      await key("keyup", "KeyW"); await key("keydown", "KeyW"); assert.ok((await send()).z > .9);
    });
    await check("bystander action uses a live roadside ticket and ignores stale targets", async () => {
      const social = await load("net/socialClient.ts");
      const target = { id: "owner", kind: "vehicle", label: "BRZ", reachable: false, rollover: true };
      await act(async () => { social.setSocialConnection(socket); hub.setState({ nearby: target }); });
      const button = document.querySelector(".hub-interact-action");
      assert.match(button.textContent, /Help flip car/);
      const answer = data => act(async () => social.receiveSocialResult({ request_id: sent.at(-1).request_id, ok: true, data }));
      await act(async () => button.click());
      assert.equal(sent.at(-1).command, "right_status");
      assert.equal(sent.at(-1).target, "owner");
      assert.equal(sent.at(-1).world, 4);
      assert.ok(button.disabled);
      await answer({ righting: null });
      assert.match(hub.getState().notice, /open tow call/);
      await act(async () => button.click());
      const before = sent.length;
      await act(async () => hub.setState({ nearby: { ...target, id: "other" } }));
      await answer({ righting: { ticket: "stale" } });
      assert.equal(sent.length, before);
      assert.equal(hub.getState().pending, null);
      await act(async () => button.click());
      assert.equal(sent.at(-1).target, "other");
      await answer({ righting: { ticket: "live" } });
      assert.equal(sent.at(-1).command, "right");
      assert.equal(sent.at(-1).id, "live");
      assert.equal(sent.at(-1).action, "roadside");
      await answer({ righted: true });
      assert.match(hub.getState().notice, /upright/);
      assert.equal(hub.getState().pending, null);
    });
    await check("blur and connection loss clear the movement owner", async () => {
      await key("keydown", "KeyW"); assert.ok((await send()).z > .9);
      await act(async () => window.dispatchEvent(new window.Event("blur"))); near((await send()).z, 0, "blur neutral");
      await act(async () => window.dispatchEvent(new window.Event("focus")));
      await key("keydown", "KeyW"); await send();
      await act(async () => transport.disconnectRustServer());
      const count = sent.length;
      assert.equal(controls.sendHubMotion(socket, clock += 50, false), false);
      assert.equal(sent.length, count); assert.equal(controls.useHubPaceStore.getState().held, false);
    });
    await check("touch vehicle input is neutralized during preparation and the sent request stays locked without Cancel", async () => {
      await act(async () => {
        hub.setState({ actors: {} });
        transition.prepareHubTransition({ actorId: "me", vehicle: "brz", kind: "exit" }, () => {});
        input.getState().setAnalogFromSource("touch-pedals", { throttle: 1, brake: 0 });
      });
      assert.equal(input.getState().input.throttle, 1);
      await act(async () => assert.equal(controls.sendHubMotion(socket, clock += 50, false), false,
        "the normal vehicle sender remains responsible for transmitting the neutral packet"));
      assert.equal(input.getState().input.throttle, 0);
      await act(async () => { transition.hubTransitionAssetReady("me", "hero"); transition.hubTransitionAssetReady("me", "vehicle"); });
      assert.equal(transition.hubTransitionLocked(), true);
      assert.equal(transition.useHubTransitionStore.getState().preparing, null);
      assert.doesNotMatch(document.querySelector(".hub-interact-action").textContent, /Cancel/);
      assert.equal(document.querySelector(".hub-run-action").disabled, true);
      await act(async () => transition.finishHubTransitionPreparation("me"));
      assert.equal(transition.hubTransitionLocked(), false);
    });
    await t.test("camera retracts before a wall and ignores hidden or transparent HUD geometry", () => {
      const obstruction = new HubCameraObstruction(), target = new Vector3(0, 1, 0), desired = new Vector3(0, 2, -5);
      const wall = new Mesh(new BoxGeometry(10, 5, .25), new MeshBasicMaterial()); wall.position.set(0, 2, -2);
      const group = new Group(); group.add(wall); group.updateMatrixWorld(true);
      const blocked = obstruction.constrain(target, desired.clone(), [group]);
      assert.ok(blocked.z > -1.9 && blocked.z < -1.5, "eye stays in front of the nearest wall");
      group.visible = false; assert.deepEqual(obstruction.constrain(target, desired.clone(), [group]).toArray(), desired.toArray());
      group.visible = true; wall.material.transparent = true; wall.material.opacity = .25;
      assert.deepEqual(obstruction.constrain(target, desired.clone(), [group]).toArray(), desired.toArray());
      wall.material.transparent = false; group.name = "layout-authoring-scene";
      assert.deepEqual(obstruction.constrain(target, desired.clone(), [group]).toArray(), desired.toArray(), "authoring-only helpers cannot silently obstruct gameplay");
      wall.geometry.dispose(); wall.material.dispose();
    });
    await t.test("stationary camera probes stay bounded and refresh when another object enters the view", () => {
      const obstruction = new HubCameraObstruction(), target = new Vector3(0, 1, 0), desired = new Vector3(0, 2, -5);
      const wall = new Mesh(new BoxGeometry(10, 5, .25), new MeshBasicMaterial()); wall.position.set(0, 2, -2);
      const distant = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial()); distant.position.set(100, 1, 0);
      let fullProbes = 0; const raycast = distant.raycast;
      distant.raycast = function (...args) { fullProbes++; return raycast.apply(this, args); };
      const objects = [wall, distant]; for (const object of objects) object.updateMatrixWorld(true);
      for (let frame = 0; frame <= 60; frame++) {
        const eye = obstruction.constrain(target, desired.clone(), objects, frame * 1000 / 60);
        assert.ok(eye.z > -2, "cached close wall continues to retract every display frame");
      }
      assert.ok(fullProbes <= 9, `whole-scene probes stay near 8 Hz, received ${fullProbes}`);
      const idle = new HubCameraObstruction(); wall.visible = false;
      idle.constrain(target, desired.clone(), objects, 0);
      wall.visible = true;
      assert.ok(idle.constrain(target, desired.clone(), objects, 130).z > -2, "idle refresh sees a newly visible/moving blocker");
      fullProbes = 0;
      const moving = new HubCameraObstruction();
      for (let frame = 0; frame <= 60; frame++) {
        const x = frame / 60;
        moving.constrain(target.clone().setX(x), desired.clone().setX(x), objects, frame * 1000 / 60);
      }
      assert.ok(fullProbes <= 16, `moving whole-scene probes stay at most 15 Hz plus initial, received ${fullProbes}`);
      wall.geometry.dispose(); wall.material.dispose(); distant.geometry.dispose(); distant.material.dispose();
    });
  } finally {
    if (root) await act(async () => root.unmount());
    transport?.disconnectRustServer(); await vite?.close(); dom.window.close();
    for (const [key, value] of old) if (value) Object.defineProperty(globalThis, key, value); else delete globalThis[key];
  }
});
