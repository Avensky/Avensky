import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {createServer} from 'vite';
import {act, createElement as h, Profiler} from 'react';
import {createRoot} from 'react-dom/client';

test('HUD widgets compose independently and old parent gates migrate once', async t => {
  const dom = new JSDOM('<div id="root"></div>', {url:'http://localhost',pretendToBeVisual:true}), previous = new Map();
  for (const [key,value] of Object.entries({window:dom.window,document:dom.window.document,navigator:dom.window.navigator,HTMLElement:dom.window.HTMLElement,Event:dom.window.Event,CustomEvent:dom.window.CustomEvent,localStorage:dom.window.localStorage,requestAnimationFrame:dom.window.requestAnimationFrame.bind(dom.window),cancelAnimationFrame:dom.window.cancelAnimationFrame.bind(dom.window),IS_REACT_ACT_ENVIRONMENT:true})) {
    previous.set(key,Object.getOwnPropertyDescriptor(globalThis,key));
    Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});
  }
  const vite = await createServer({define:{'import.meta.env.MODE':JSON.stringify('staging')},server:{middlewareMode:true,hmr:false,ws:false},appType:'custom',logLevel:'error',cacheDir:'node_modules/.vite-independent-hud-test'}), load = path => vite.ssrLoadModule('/src/'+path);
  const root = createRoot(document.getElementById('root'));
  try {
    const {usePreferencesStore:prefs,sanitizePreferences,DEFAULT_PREFERENCES}=await load('store/preferences/preferencesStore.ts');
    const {HUD_GROUPS}=await load('store/preferences/hudVisibility.ts');
    const {useHudPanelsStore:panels}=await load('store/hud/hudPanelsStore.ts');
    const {useUIStore:ui}=await load('store/menus/uiStore.ts');
    const {useInputStore:input}=await load('store/input/inputStore.ts');
    const {UtilityDock}=await load('ui/hud/UtilityDock.tsx');
    const {default:ControlsPanel}=await load('ui/ControlsPanel.tsx');
    const {default:Steering}=await load('ui/Steering.tsx');
    const {ClimatePage}=await load('ui/Cockpit/panels/ClimatePage.tsx');
    const allHidden=Object.fromEntries(HUD_GROUPS.map(id=>[id,false]));
    const setOnly=async (...ids)=>act(async()=>{
      prefs.getState().update({showDriveControls:false,showTouchControls:false,hudGroups:{...allHidden,...Object.fromEntries(ids.map(id=>[id,true]))}});
      panels.setState({map:true,radio:true,climate:true});
    });
    ui.setState({screen:'sandbox',overlay:null,isModeLoading:false});
    await t.test('legacy effective visibility is retained and a migrated layout no longer has hidden parents',()=>{
      const old=sanitizePreferences({showTouchControls:false,showDriveControls:false,researchHud:true,climateHudSize:'compact',hudGroups:{wheel:true,stalks:true,pedals:true,climate:true,hazards:true,display:true,shifter:true,gauges:true,futuristic:true}});
      for (const id of ['wheel','stalks','pedals','turret','climate','hazards','display','missions','performance','shifter']) assert.equal(old.hudGroups[id],false,id);
      assert.equal(old.hudGroups.gauges,true);assert.equal(old.hudGroups.futuristic,true);assert.equal(old.hudVisibilityVersion,2);
      const migrated=sanitizePreferences({...old,showTouchControls:false,showDriveControls:false,researchHud:true,hudGroups:{...old.hudGroups,climate:true,display:true,pedals:true}});
      assert.equal(migrated.hudGroups.climate,true);assert.equal(migrated.hudGroups.display,true);assert.equal(migrated.hudGroups.pedals,true);assert.equal(migrated.showTouchControls,true);assert.equal(migrated.showDriveControls,true);
      assert.deepEqual(sanitizePreferences(migrated),migrated,'migration is idempotent');
      assert.equal(sanitizePreferences({showDriveControls:true,researchHud:true,climateHudSize:'compact',hudGroups:{climate:true,hazards:true}}).hudGroups.performance,true,'old visible performance is preserved');
      assert.equal(sanitizePreferences({showDriveControls:true,researchHud:false,hudGroups:{climate:true,hazards:true}}).hudGroups.hazards,false,'hidden legacy child does not appear on upgrade');
    });
    await t.test('bulk presets can be followed by a single widget without revealing siblings',async()=>{
      await setOnly('climate');
      for(const id of HUD_GROUPS) assert.equal(prefs.getState().hudGroups[id],id==='climate',id);
      assert.equal(prefs.getState().showDriveControls,true);
      prefs.getState().setHudGroup('pedals',true);
      assert.equal(prefs.getState().showTouchControls,true);assert.equal(prefs.getState().hudGroups.wheel,false);assert.equal(prefs.getState().hudGroups.turret,false);
      const saved=JSON.parse(localStorage.getItem('avenlab-preferences-v1')).state;
      assert.equal(saved.hudVisibilityVersion,2);assert.equal(sanitizePreferences(saved).hudGroups.climate,true);assert.equal(sanitizePreferences(saved).hudGroups.pedals,true);
    });
    await t.test('single climate bar omits performance, and performance works by itself',async()=>{
      await setOnly('climate');await act(async()=>{prefs.getState().update({climateHudSize:'single'});root.render(h(UtilityDock));});
      assert.equal(document.querySelector('.climate-panel').dataset.size,'single');assert.equal(document.querySelector('.cabin-performance'),null);assert.equal(document.querySelector('.climate-three-knobs'),null);assert.equal(document.querySelector('.cockpit-radio'),null);assert.equal(document.querySelector('.hud-minimap'),null);
      await setOnly('performance');assert(document.querySelector('.cabin-performance'));assert.equal(document.querySelector('.climate-panel'),null);assert.equal(document.querySelector('.cockpit-radio'),null);
      await setOnly('climate','performance');assert(document.querySelector('.climate-panel'));assert.equal(document.querySelector('.cabin-performance'),null,'one-line mode has no second readout');
      await act(async()=>document.querySelector('[aria-label="Show two-line climate dash"]').click());
      assert(document.querySelector('.climate-status-row .cabin-performance'),'the second line restores the performance readout');
    });
    await t.test('radio, Missions and hazards each work without their former parent',async()=>{
      await setOnly('missions');assert(document.querySelector('.mission-apps'));assert.equal(document.querySelector('.cockpit-radio'),null);assert(document.querySelector('[aria-label="Minimize missions"]'));
      await setOnly('display');assert(document.querySelector('.cockpit-radio'));assert.equal(document.querySelector('.mission-apps'),null);assert.equal(document.querySelector('[aria-label="Missions"]'),null);
      await setOnly('hazards');assert(document.querySelector('[aria-label="Hazards"]'));assert.equal(document.querySelector('.climate-panel'),null);
    });
    await t.test('native Mission Log stays compact while retaining deliberate expansion, Clear history and the saved collapse choice',async()=>{
      const {bindDriverCockpit}=await load('vehicles/cockpit/cockpitProjection.ts');
      const {useCockpitView:view}=await load('ui/Cockpit/cockpitView.ts');
      const {useMissionRadioStore:missions}=await load('store/missions/missionRadioStore.ts');
      const previousView=view.getState(),previousMissions=missions.getState(),previousPanels=panels.getState();
      const owner=bindDriverCockpit('native-missions',{wheel:true,instruments:true,stalks:true,console:true});
      try{
        await setOnly('missions');
        await act(async()=>{view.setState({centerConsole:true});owner.update(true,{});root.render(h(UtilityDock));});
        assert.equal(document.querySelector('.mission-summary'),null);
        await act(async()=>panels.setState({displayTab:'missions'}));
        assert.equal(document.querySelector('.console-display').dataset.compactMissions,'true');
        assert.match(document.querySelector('.mission-open').getAttribute('aria-label'),/^Open Mission Log/);
        const summary=document.querySelector('.mission-summary'),groups=prefs.getState().hudGroups;
        await act(async()=>missions.getState().publish({id:'native-complete',title:'Delivery complete',message:'Confirmed delivery retained in Mission Log',kind:'complete'}));
        assert.equal(document.querySelector('.mission-summary'),summary);
        await act(async()=>document.querySelector('[aria-label="Dismiss mission update"]').click());
        assert.equal(missions.getState().current,null);assert.equal(missions.getState().history[0].id,'native-complete');
        await act(async()=>document.querySelector('[aria-label="Minimize missions"]').click());
        assert.equal(panels.getState().radio,false);assert.equal(document.querySelector('.mission-apps'),null);
        await act(async()=>missions.getState().publish({id:'native-next',title:'Next work update',message:'Read this when ready',kind:'update'}));
        assert.equal(panels.getState().radio,false,'new notices cannot force the compact app open');
        assert.equal(document.querySelector('.mission-apps'),null);assert.equal(prefs.getState().hudGroups,groups);
        await act(async()=>document.querySelector('[aria-label="Open missions"]').click());
        assert.match(document.querySelector('.mission-summary').textContent,/Next work update/);assert.equal(ui.getState().overlay,null);
        await act(async()=>document.querySelector('.mission-open').click());
        assert.equal(ui.getState().overlay,'missions');assert.equal(panels.getState().radio,true);
        assert.equal(missions.getState().history.length,2,'reading and Clear preserve confirmed update history');
        assert.equal(document.querySelector('.cockpit-radio'),null);
      }finally{
        await act(async()=>{root.render(null);owner.dispose();view.setState(previousView);missions.setState(previousMissions);panels.setState(previousPanels);ui.setState({overlay:null});});
      }
    });
    await t.test('physical controls and wheel levers can each be the only widget',async()=>{
      await setOnly('shifter');await act(async()=>root.render(h(ControlsPanel)));assert(document.querySelector('.hud-shifter'));assert.equal(document.querySelector('.pedal-hud'),null);assert.equal(document.querySelector('.hud-parking'),null);assert.equal(document.querySelector('.ignition-hud'),null);
      await setOnly('pedals');assert(document.querySelector('.pedal-hud'));assert.equal(document.querySelector('.hud-shifter'),null);assert.equal(document.querySelector('.hud-assists'),null);
      await setOnly('stalks');await act(async()=>root.render(h(Steering)));assert(document.querySelector('.column-stalks'));assert.equal(document.querySelector('.wheel-rotor'),null);
      await setOnly('wheel');assert(document.querySelector('.wheel-rotor'));assert.equal(document.querySelector('.column-stalks'),null);
    });
    await t.test('drivetrain telemetry leaves the climate strip idle and ambient changes still reach it',async()=>{
      const {ClimatePanel}=await load('ui/Cockpit/ClimatePanel.tsx');
      const {useVehicleTelemetryStore:telemetry}=await load('store/telemetry/vehicleTelemetryStore.ts');
      const previous=telemetry.getState().data;
      let commits=0;
      await act(async()=>root.render(h(Profiler,{id:'hvac',onRender:()=>commits++},h(ClimatePanel,{size:'compact'}))));
      const mounted=commits;
      for(let i=0;i<10;i++){
        await act(async()=>telemetry.setState({data:{...previous,gear:i%6,parkingFraction:i/10}}));
      }
      assert.equal(commits,mounted);
      await act(async()=>telemetry.setState({data:{...previous,config:{...previous.config,ambientTempC:35}}}));
      assert.equal(document.querySelector('[aria-label="Ambient temperature"]').textContent,'95°F');
      await act(async()=>{root.render(null);telemetry.setState({data:previous});});
    });
    await t.test('single bar preset and independent performance switch change no vehicle input',async()=>{
      await setOnly('climate','performance');const before=structuredClone(input.getState().input);
      await act(async()=>root.render(h(ClimatePage)));
      await act(async()=>document.querySelector('[aria-label="SINGLE BAR HUD"]').click());
      assert.equal(prefs.getState().climateHudSize,'single');assert.equal(prefs.getState().hudGroups.performance,false);assert.equal(prefs.getState().hudGroups.climate,true);assert.equal(prefs.getState().hudGroups.hazards,false);
      await act(async()=>document.querySelector('[aria-label="Performance readout on driving HUD"]').click());
      assert.equal(prefs.getState().hudGroups.performance,true);assert.equal(prefs.getState().climateHudSize,'single');assert.deepEqual(input.getState().input,before);
      await act(async()=>prefs.setState(DEFAULT_PREFERENCES));
    });
    await t.test('the shared corner header opens Pause once and the minimap clears it across input devices',async()=>{
      const {DrivingOverlay}=await load('ui/DrivingHUD.tsx');
      const {useNetworkStore:network}=await load('store/session/networkStore.ts'),{useHubStore:hub}=await load('game/hub/hubStore.ts');
      const previousNetwork=network.getState(),previousHub=hub.getState();
      const oldRect=HTMLElement.prototype.getBoundingClientRect,oldFrame=window.requestAnimationFrame,oldCancel=window.cancelAnimationFrame;
      const openPause=ui.getState().openPause,frames=new Map();let frame=0,presses=0;
      const rect=(left,top,width,height)=>({left,top,width,height,right:left+width,bottom:top+height,x:left,y:top,toJSON(){return this;}});
      HTMLElement.prototype.getBoundingClientRect=function(){
        if(this.matches('.gameplay-header'))return rect(214,8,96,44);
        if(this.matches('.hud-utilities'))return rect(140,parseFloat(this.style.top)||8,170,100);
        return oldRect.call(this);
      };
      window.requestAnimationFrame=callback=>{const id=++frame;frames.set(id,callback);return id;};
      window.cancelAnimationFrame=id=>frames.delete(id);
      const flush=async()=>act(async()=>{const pending=[...frames.values()];frames.clear();for(const callback of pending)callback(performance.now());});
      try{
        await setOnly('minimap');
        await act(async()=>{
          prefs.getState().update({inputDevice:'touch'});
          ui.setState({screen:'sandbox',overlay:null,openPause:()=>{presses++;openPause();}});
          root.render(h('div',{className:'game-wrapper'},h(DrivingOverlay,{hud:true})));
        });
        await flush();
        const button=document.querySelector('[aria-label="Pause menu"]');
        assert(button);assert.equal(button.tagName,'BUTTON');assert.equal(button.tabIndex,0);
        assert(button.closest('.gameplay-header'),'Pause belongs to the shared corner header');
        assert.equal(button.getAttribute('aria-keyshortcuts'),'Escape');
        assert(button.querySelector('svg.menu-icon[aria-hidden="true"]'));
        assert.equal(button.textContent,'','the visible control is a discreet glyph');
        assert.equal(document.querySelector('.hud-utilities').style.top,'60px','the map clears the full header target with an 8px gap');
        await act(async()=>{
          const release=new Event('pointerup',{bubbles:true,cancelable:true});
          Object.defineProperties(release,{pointerType:{value:'mouse'},button:{value:0}});button.dispatchEvent(release);
        });
        assert.equal(presses,0,'releasing a pointer that started in the world cannot open Pause');
        await act(async()=>{
          network.setState({playerId:'driver',room_id:2,snapshot:{tick:1,entities:[{id:'driver',kind:'car',vehicle_id:'brz',room_id:2,team:'blue',position:[0,0,0],rotation:[0,0,0,1],speed:0,rpm:0,gear:0,fuel:0,temp:20}]}});
          hub.setState({world:2,actors:{},walkingVehicles:['brz']});
        });
        await flush();
        assert.equal(document.querySelector('[data-actions-launcher], .driving-essentials, .driving-brake-hints'),null,'no persistent Actions toolbar or hint strip returns when a vehicle is confirmed');
        assert(document.querySelector('.drive-dock .driving-exit-action'),'Get out remains directly available with the physical driving controls');
        assert.equal(document.querySelectorAll('[data-comms-launcher]').length,1,'Comms keeps its direct button without an Actions launcher');
        assert.equal(document.querySelector('.utility-comms-row'),null,'the utility column does not duplicate direct controls');
        assert.equal(document.querySelector('.hub-actions'),null,'driving does not duplicate the old corner interaction');
        assert.equal(document.querySelector('.hud-utilities').style.top,'60px','direct controls do not change the header/map clearance');
        await act(async()=>{
          for(const type of ['pointerdown','pointerup']){
            const event=new Event(type,{bubbles:true,cancelable:true});
            Object.defineProperties(event,{pointerType:{value:'touch'},button:{value:0}});button.dispatchEvent(event);
          }
          const click=new window.MouseEvent('click',{bubbles:true,cancelable:true,detail:0});
          Object.defineProperty(click,'pointerType',{value:'touch'});button.dispatchEvent(click);
        });
        assert.equal(presses,1,'touch release plus compatibility click opens once');
        assert.equal(ui.getState().overlay,'pause');
        await act(async()=>{ui.getState().closeOverlay();hub.setState({world:null});root.render(h('div',{className:'game-wrapper'},h(DrivingOverlay,{hud:false})));});
        assert(document.querySelector('[aria-label="Pause menu"]'),'the essential menu remains available when optional HUD widgets are hidden');
        await act(async()=>root.render(h('div',{className:'game-wrapper'},h(DrivingOverlay,{hud:true}))));
        await flush();
        await act(async()=>prefs.getState().update({inputDevice:'keyboard'}));
        await flush();
        assert(document.querySelector('.gameplay-header [aria-label="Pause menu"]'),'keyboard users retain the same corner menu');
        assert.equal(document.querySelector('.hud-utilities').style.top,'60px','changing input device does not move widgets into the header');
      }finally{
        await act(async()=>{root.render(null);ui.setState({openPause,overlay:null});network.setState(previousNetwork);hub.setState(previousHub);prefs.setState(DEFAULT_PREFERENCES);});
        HTMLElement.prototype.getBoundingClientRect=oldRect;window.requestAnimationFrame=oldFrame;window.cancelAnimationFrame=oldCancel;
      }
    });
  } finally {
    await act(async()=>root.unmount());await vite.close();dom.window.close();
    for(const [key,value] of previous){if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key];}
  }
});
