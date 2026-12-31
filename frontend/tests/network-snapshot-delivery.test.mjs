import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import {createServer} from 'vite';

test('socket snapshots coalesce without delaying ACKs, life transitions or leaking across worlds', async () => {
  const dom = new JSDOM('', {url:'http://localhost/', pretendToBeVisual:true});
  const originals = new Map();
  const frames = new Map();
  let nextFrame = 0, now = 100;
  dom.window.requestAnimationFrame = callback => { frames.set(++nextFrame, callback); return nextFrame; };
  dom.window.cancelAnimationFrame = handle => frames.delete(handle);
  class FakeSocket {
    static OPEN=1; static CONNECTING=0;
    readyState=0; bufferedAmount=0; sent=[];
    close(){this.readyState=3;this.onclose?.();}
    open(){this.readyState=1;this.onopen?.();}
    receive(data){this.onmessage?.({data:JSON.stringify(data)});}
    send(data){this.sent.push(JSON.parse(data));}
  }
  for (const [key,value] of Object.entries({window:dom.window,document:dom.window.document,
    localStorage:dom.window.localStorage,navigator:dom.window.navigator,HTMLElement:dom.window.HTMLElement,
    CustomEvent:dom.window.CustomEvent,WebSocket:FakeSocket})) {
    originals.set(key,Object.getOwnPropertyDescriptor(globalThis,key));
    Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});
  }
  const clock = Object.getOwnPropertyDescriptor(performance,'now');
  Object.defineProperty(performance,'now',{value:()=>now,configurable:true});
  const vite = await createServer({cacheDir:'node_modules/.vite-snapshot-delivery',
    optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false,ws:false},appType:'custom',logLevel:'error'});
  let transport, stop;
  const render = () => {
    now += 16;
    const ready = [...frames.values()]; frames.clear();
    for (const callback of ready) callback(now);
  };
  try {
    transport = await vite.ssrLoadModule('/src/net/rustSocket.ts');
    const {useNetworkStore:net} = await vite.ssrLoadModule('/src/store/session/networkStore.ts');
    const peer = transport.connectRustServer(); peer.open();
    peer.receive({type:'welcome',player_id:'self',room_id:4});
    peer.receive({type:'world_changed',world:{id:4,map:'harbor',team:'red'}});
    const body = {id:'self',vehicle_id:'brz',position:[0,0,0],rotation:[0,0,0,1],health:{defeated:false}};
    const send = (tick, entity=body, world_id=4) => {
      now += 1;
      peer.receive({type:'snapshot',world_id,data:{tick,entities:[entity]}});
      return now;
    };
    let publications = 0;
    stop = net.subscribe((state,previous)=>{if(state.snapshot!==previous.snapshot)publications++;});
    send(1,{...body,driver:{body:'invalid'}});render();
    assert.equal(publications,0,'invalid legacy driver data never reaches instance batches');
    send(1);
    assert.equal(net.getState().tick,1);
    transport.recordInputPacketSent(7,now-8);
    send(2,{...body,last_input_seq:7});
    assert.equal(net.getState().tick,1,'movement waits for the next render');
    assert.equal(transport.getInputSenderStats().acknowledgedInputSeq,7,'input receipt ACK does not wait for UI work');
    assert.equal(transport.getInputSenderStats().inputAckMs,9);
    let latestArrival;
    for(let tick=3;tick<=60;tick++) latestArrival=send(tick);
    assert.equal(publications,1);
    assert.equal(frames.size,1);
    render();
    assert.equal(publications,2);
    assert.equal(net.getState().tick,60);
    assert.equal(net.getState().snapshot.received_at_ms,latestArrival,'keeps arrival clock, not flush clock');
    assert.equal(transport.getInputSenderStats().coalescedSnapshots,58);

    send(65); send(61); render();
    assert.equal(net.getState().tick,65,'pending tick order is guarded as well as displayed tick order');
    send(66);
    send(67,{...body,health:{defeated:true}});
    assert.equal(net.getState().tick,67,'death stops controls without waiting for a render');
    assert.equal(frames.size,0);
    send(68);
    assert.equal(net.getState().tick,68,'respawn starts controls without waiting for a render');

    send(69,{...body,vehicle_id:'hawaii_rescue'});
    assert.equal(net.getState().tick,69,'vehicle replacement is a lifecycle boundary');
    send(70);
    send(71);
    peer.receive({type:'snapshot',world_id:4,data:{tick:72,entities:[]}});
    assert.equal(net.getState().tick,72,'local body removal stops controls immediately');
    send(73);
    assert.equal(net.getState().tick,73,'a newly spawned local body is immediate');
    for(const [tick,phase] of [[74,'running'],[75,'ended']]) {
      peer.receive({type:'snapshot',world_id:4,data:{tick,entities:[body],match_state:{match_id:'round',phase}}});
      assert.equal(net.getState().tick,tick,'match boundaries are not lost when render frames stall');
    }
    send(76); // Clear the round before queuing ordinary motion.
    send(77);
    const staleWorldCallback = [...frames.values()][0];
    peer.receive({type:'world_changed',world:{id:5,map:'canal',team:'red'}});
    assert.equal(net.getState().snapshot,null);
    send(0,body,5); send(1,body,5);
    staleWorldCallback();
    assert.equal(net.getState().tick,0,'old-world callback cannot flush new-world data');
    render(); assert.equal(net.getState().tick,1);

    // A long task stalls both the renderer and the independent socket rAF.
    // Replay the same acknowledged input with and without the pre-render hook.
    const {addEffect, flushGlobalEffects} = await import('@react-three/fiber');
    const {PhysicsInterpolationBuffer} = await vite.ssrLoadModule('/src/hooks/usePhysicsInterpolator.ts');
    function firstMovingFrame(hook, nextFrameMs) {
      peer.receive({type:'world_changed',world:{id:6,map:'harbor',team:'red'}});
      const poses = new PhysicsInterpolationBuffer();
      const detach = net.subscribe(state => {
        if (state.snapshot) poses.setSnapshot('self',state.getMe(),state.snapshot);
      });
      const detachEffect = hook ? addEffect(transport.publishSnapshotForRender) : undefined;
      try {
        send(1,body,6);
        const count = publications;
        const sampled = [];
        const paint = timestamp => {
          flushGlobalEffects('before',timestamp);
          const pose = poses.getInterpolated('self',undefined,timestamp);
          if (pose.position[0] === 1) sampled.push(timestamp);
        };
        // The continuous render loop was queued before the packet's rAF.
        dom.window.requestAnimationFrame(paint);
        now += 24;
        const inputAt = now;
        transport.recordInputPacketSent(8,inputAt);
        now += 8;
        const received = send(3,{...body,position:[1,0,0],last_input_seq:8},6);
        assert.equal(transport.getInputSenderStats().inputAckMs,9);
        assert.equal(net.getState().tick,1,'no per-packet scene updates');
        now = inputAt + 80 - 16;
        render();
        dom.window.requestAnimationFrame(paint);
        now += nextFrameMs - 16;
        render();
        assert.equal(publications,count+1);
        assert.equal(net.getState().snapshot.received_at_ms,received);
        assert.equal(frames.size,0);
        return sampled[0] - inputAt;
      } finally {
        detachEffect?.();
        detach();
      }
    }
    for (const period of [16,33]) {
      assert.equal(firstMovingFrame(false,period),80 + period);
      assert.equal(firstMovingFrame(true,period),80);
    }

    // A blocked browser can sample after socket receipt and before the queued
    // requestAnimationFrame. Only the four-dial display may use that receipt.
    const telemetry = await vite.ssrLoadModule('/src/store/telemetry/vehicleTelemetryStore.ts');
    const {useMapTelemetryStore: map} = await vite.ssrLoadModule('/src/store/telemetry/mapTelemetry.ts');
    const displayed = () => {
      telemetry.updateVehicleTelemetry(now);
      const state = telemetry.useVehicleTelemetryStore.getState();
      return telemetry.selectDashboardTelemetry(state);
    };
    const enter = room => peer.receive({type:'world_changed',world:{id:room,map:'harbor',team:'red'}});
    enter(9);
    const appearance = {body:'female',hairStyle:'short',headwear:'none',skin:'#aa7766',hair:'#553322',
      headwearColor:'#443322',top:'#556677',bottom:'#332211'};
    const parked = {...body,driver:appearance,room_id:9,speed:0,rpm:1250,telemetry_mask:1,vehicle_mask:0};
    const moving = {...parked,speed:12,rpm:3000,fuel:32.5,temp:88.5,telemetry_mask:13,
      position:[30,4,12],cockpit_mask:1,vehicle_mask:32};
    send(1,parked,9);
    assert.equal(displayed().speedKph,0);
    const published = net.getState().snapshot, count = publications;
    now += telemetry.HUD_STALE_MS + 30;
    const receiptAt = send(2,moving,9);
    const sent = peer.sent.length;
    telemetry.updateVehicleTelemetry(receiptAt - 1);
    assert.equal(telemetry.selectDashboardTelemetry(telemetry.useVehicleTelemetryStore.getState()).signal,
      'stale','a sample earlier than the recorded receipt cannot use the future packet');
    now += 31;
    assert.equal(displayed().speedKph,43.2,'the dial uses the accepted packet before its next scene publication');
    assert.equal(displayed().rpm,3000);
    assert.equal(displayed().tempC,88.5);
    assert.equal(displayed().fuelLiters,null,'a pending fuel reading still requires a configured tank capacity');
    peer.receive({type:'vehicle_config',data:{player_id:'self',config:{max_speed:70,hud:{fuel_capacity_liters:50}}}});
    assert.equal(displayed().fuelLiters,32.5);
    assert.equal(telemetry.useVehicleTelemetryStore.getState().data.signal,'stale','command consumers still see published state');
    assert.equal(telemetry.useVehicleTelemetryStore.getState().data.cockpitMask,null);
    assert.equal(map.getState().x,null,'the minimap never advances to a pending car position');
    assert.equal(net.getState().snapshot,published);
    assert.equal(net.getState().tick,1);
    assert.equal(publications,count);
    assert.equal(peer.sent.length,sent,'HUD samples do not send or acknowledge anything');
    assert.equal(frames.size,1);
    send(2,{...moving,speed:95},9);
    send(20,{...moving,speed:99},99);
    assert.equal(displayed().speedKph,43.2,'duplicates and wrong-world packets cannot replace the accepted reading');
    now = receiptAt + telemetry.HUD_STALE_MS;
    assert.equal(displayed().signal,'live');
    now++;
    assert.equal(displayed().signal,'stale','repeated samples and rejected packets cannot extend the original receipt');
    const expired = displayed();
    assert.deepEqual([expired.speedKph,expired.rpm,expired.fuelLiters,expired.tempC],[null,null,null,null]);
    render();
    assert.equal(net.getState().snapshot.received_at_ms,receiptAt,'rAF keeps the original arrival time');
    send(3,{...moving,speed:18,telemetry_mask:0},9);
    assert.equal(displayed().speedKph,64.8);
    assert.equal(displayed().rpm,null,'pending data honors field availability');
    net.getState().setPlayerId('different-driver');
    assert.equal(displayed().signal,'waiting','a queued old driver cannot supply the new driver');
    net.getState().setPlayerId('self');
    send(4,{...parked,health:{defeated:true}},9);
    assert.equal(net.getState().tick,4,'death still publishes immediately');
    now += telemetry.HUD_STALE_MS + 1;
    send(5,{...moving,health:{defeated:true}},9);
    assert.equal(displayed().signal,'stale','pending defeated-body telemetry cannot claim a live driving display');
    send(6,parked,9);
    assert.equal(net.getState().tick,6,'respawn still publishes immediately');
    assert.equal(displayed().speedKph,0);
    now += telemetry.HUD_STALE_MS + 1;
    send(7,{...moving,room_id:5},9);
    assert.equal(displayed().signal,'stale','a local body tagged for another room is ineligible');
    send(8,{...moving,driver:undefined},9);
    assert.equal(displayed().signal,'stale','an unoccupied local car cannot supply driving readings');
    peer.receive({type:'snapshot',world_id:9,data:{tick:9,entities:[]}});
    assert.equal(net.getState().tick,9);
    assert.equal(displayed().signal,'waiting','removing the body invalidates its queued readings');
    send(10,parked,9);
    now += telemetry.HUD_STALE_MS + 1;
    send(11,moving,9);
    send(12,{...parked,vehicle_id:'ae86'},9);
    assert.equal(net.getState().tick,12,'a replacement car still publishes immediately');
    assert.equal(displayed().vehicleId,'AE86');
    assert.equal(displayed().speedKph,0);
    now += telemetry.HUD_STALE_MS + 1;
    send(13,{...moving,vehicle_id:'ae86'},9);
    enter(10);
    assert.equal(displayed().signal,'waiting','a new world clears the previous queued car');

    // The decoder must not accept an old world's keyframe and then reject valid
    // current-world deltas because their immutable baseline was overwritten.
    const fixture = JSON.parse(readFileSync(new URL('./fixtures/compact-snapshot.json',import.meta.url),'utf8'));
    peer.receive({type:'world_changed',world:{id:fixture.keyframe.world_id,map:'fixture',team:'red'}});
    peer.receive(fixture.keyframe);
    const negotiations = () => peer.sent.filter(message=>message.type==='snapshot_format').length;
    const before = negotiations();
    peer.receive({...fixture.keyframe,world_id:999,base_id:999});
    peer.receive({...fixture.delta,world_id:999});
    peer.receive(fixture.delta);
    render();
    assert.equal(net.getState().tick,fixture.updated.data.tick);
    assert.equal(negotiations(),before,'unrelated worlds do not poison or resync the active decoder');

    peer.receive(fixture.return_delta);
    const staleCloseCallback = [...frames.values()][0];
    const oldMessage = peer.onmessage;
    transport.disconnectRustServer();
    staleCloseCallback?.();
    render();
    assert.equal(net.getState().snapshot,null);
    assert.equal(net.getState().connected,false);
    assert.equal(displayed().signal,'offline');
    assert.equal(frames.size,0);
    const replacement = transport.connectRustServer();
    replacement.open();
    replacement.receive({type:'welcome',player_id:'self',room_id:9});
    replacement.receive({type:'world_changed',world:{id:9,map:'harbor',team:'red'}});
    replacement.receive({type:'snapshot',world_id:9,data:{tick:1,entities:[parked]}});
    now += telemetry.HUD_STALE_MS + 1;
    oldMessage({data:JSON.stringify({type:'snapshot',world_id:9,data:{tick:80,entities:[moving]}})});
    assert.equal(displayed().signal,'stale','a retired socket cannot revive gauges after rejoining the same room');
    assert.equal(net.getState().tick,1);
    assert.equal(frames.size,0);
  } finally {
    stop?.(); transport?.disconnectRustServer();
    if(clock)Object.defineProperty(performance,'now',clock);else delete performance.now;
    await vite.close();dom.window.close();
    for(const[key,value]of originals){if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key];}
  }
});
