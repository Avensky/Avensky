import { Group } from 'three';
import { prepareNativeConsole as candidate } from './nativeConsole';
import { prepareNativeConsole as original } from './oracleStockConsole';
import { createNativeConsoleNavigation as candidateNav } from './nativeConsoleNavigation';
import { createNativeConsoleNavigation as stockNav } from './oracleStockNavigation';
const states=(window as any).auditStockPanelFaces??=new Map();
const stockViews=new WeakMap();
export function createNativeConsoleNavigation() {
  const a=candidateNav(),s=stockNav();
  return {sample(...args:any[]) {
    const view=(a.sample as any)(...args), ref=(s.sample as any)(...args);
    stockViews.set(view,ref);
    (window as any).auditNavigationArgs=args;
    return view;
  }};
}
export function prepareNativeConsole(root:any,...settings:any[]){
  const src=root.getObjectByName('Mesh116__Color_B05_1_0'), shell=new Group();
  if(src)shell.add(src.clone(false));
  const stock=original(shell), actual=(candidate as any)(root,...settings);
  if(!actual || !stock)return actual;
  const e={name:'console',actual:actual.face,stock:stock.face,samples:0,signals:new Map(),actualMaps:new Set(),stockMaps:new Set(),mode:null as any};
  states.set(actual.face.material,e);
  const update=actual.update.bind(actual),dispose=actual.dispose.bind(actual);
  let last:any; const naturalStock=stockNav();
  actual.update=(data:any,opt:any,...rest:any[])=>{
    last=[data,opt,rest];
    const raw=(window as any).auditConsoleLegacyRaw;
    const legacyNav=opt.tab==='nav' && raw ? (naturalStock.sample as any)(...raw) : undefined;
    stock.update(data,{...opt,navigation:legacyNav});
    update(data,opt,...rest);
    e.samples++;e.mode=data.signal;e.signals.set(e.mode,(e.signals.get(e.mode)??0)+1);e.actualMaps.add(e.actual.material.map);e.stockMaps.add(e.stock.material.map);
  };
  const augA=candidateNav(),augS=stockNav();
  (window as any).auditConsoleDrive=(name:string)=>{
    const [data,opt,rest]=last;
    if(name==='natural'){actual.update(data,opt,...rest);return;}
    let oa=opt,os=opt;
    if(name==='radio'){
      oa=os={...opt,tab:'radio',radio:{powered:true,playing:true,title:'Harbor Signal',artist:'Pier 5',station:'WAVE',track:'one',muted:false,volume:0.64},rating:1};
    }else if(name==='car'){
      oa=os={...opt,tab:'car'};
    }else{
      const [map,raw,dest,mission,closures]=(window as any).auditConsoleLegacyRaw;
      const pose={...raw,x:-49.25,z:-256.875,yaw:47};
      const target=name==='destination'?{x:-20,z:-190}:null;
      const view=augA.sample(map,pose,target,mission,closures),ref=augS.sample(map,pose,target,mission,closures);
      oa={...opt,tab:'nav',navigation:view,units:name==='destination'?'mph':'kmh'};
      os={...opt,tab:'nav',navigation:ref,units:oa.units};
    }
    stock.update(data,os);update(data,oa,...rest);
  };
  actual.dispose=()=>{states.delete(actual.face.material);try{dispose();}finally{stock.dispose();}};
  return actual;
}
