import assert from "node:assert/strict";
import test from "node:test";
import {createStagingTabSession,tabSlotKey} from "../../frontend/src/net/stagingTabSession.mjs";

const origin="https://staging.avensky.example";
const ids=["11111111-1111-4111-8111-111111111111","22222222-2222-4222-8222-222222222222",
  "33333333-3333-4333-8333-333333333333","44444444-4444-4444-8444-444444444444"];
function storage(copy={}) {
  const values=new Map(Object.entries(copy));
  return {getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v)),removeItem:k=>values.delete(k)};
}
function lockManager() {
  const active=new Set();
  return {async request(name,options,callback) {
    assert.deepEqual(options,{mode:"exclusive",ifAvailable:true});
    if(active.has(name)) return callback(null);
    active.add(name);
    try{return await callback({name});}finally{active.delete(name);}
  }};
}
function fixture(shared,store,uuid=ids[0]) {
  const calls=[];
  const obj=createStagingTabSession({storage:store,locks:shared,randomUUID:()=>uuid,origin,
    fetch:(url,options)=>{calls.push({url,options});return {url,options};}});
  return {obj,calls};
}
const slot = uuid => uuid.replaceAll("-","");

test("three tabs select independent accounts and stay isolated during reload, logout and reconnect",async()=>{
  const locks=lockManager(), stores=ids.slice(0,3).map(()=>storage());
  const tabs=stores.map((s,i)=>fixture(locks,s,ids[i]));
  for(const [i,{obj,calls}] of tabs.entries()) {
    assert.equal((await obj.initialize()).state,"unassigned");
    assert.throws(()=>obj.scopedFetch("/__alpha/account"),/No independently selected/);
    assert.equal((await obj.beginIndependentSignIn()).slot,slot(ids[i]));
    obj.scopedFetch("/sign-in",{method:"POST",body:new URLSearchParams()});
    obj.scopedFetch("/__alpha/account",{headers:{Accept:"application/json"}});
    assert.equal(calls.length,2);
    assert.deepEqual(calls.map(c=>new URL(c.url).pathname), ["/__alpha/tab-session/sign-in","/__alpha/tab-session/account"]);
    for(const c of calls){
      assert.equal(c.options.headers.get("x-avensky-tab-slot"),slot(ids[i]));
      assert.equal(c.options.mode,"same-origin");
      assert.equal(c.options.credentials,"same-origin");
      assert.equal(c.options.cache,"no-store");
    }
    assert.equal(obj.socketProtocol(),"avensky-tab-v1."+slot(ids[i]));
    assert.equal(obj.socketProtocol(true),"avensky-tab-reconnect-v1."+slot(ids[i]));
  }
  tabs[0].obj.closeDocument();
  await Promise.resolve();
  const reloaded=fixture(locks,stores[0],ids[3]).obj;
  assert.deepEqual(await reloaded.initialize(),{state:"selected",slot:slot(ids[0])});
  tabs[1].obj.scopedFetch("/__alpha/sign-out",{method:"POST"});
  assert.deepEqual(tabs[1].obj.clearAfterConfirmedSignOut(),{state:"unassigned"});
  assert.equal(stores[1].getItem(tabSlotKey),null);
  assert.equal(reloaded.socketProtocol(),"avensky-tab-v1."+slot(ids[0]));
  assert.equal(tabs[2].obj.socketProtocol(),"avensky-tab-v1."+slot(ids[2]));
  assert.throws(()=>tabs[1].obj.socketProtocol(),/No independently selected/);
  assert.equal(stores[2].getItem(tabSlotKey),slot(ids[2]));
  reloaded.closeDocument();tabs[2].obj.closeDocument();
});

test("duplicated tab fails closed instead of selecting or revoking the original account",async()=>{
  const locks=lockManager(), originalStore=storage();
  const original=fixture(locks,originalStore).obj;
  await original.beginIndependentSignIn();
  const clonedStore=storage({[tabSlotKey]:originalStore.getItem(tabSlotKey)});
  const clone=fixture(locks,clonedStore,ids[3]);
  assert.equal((await clone.obj.initialize()).state,"duplicate-or-unavailable");
  assert.throws(()=>clone.obj.scopedFetch("/__alpha/sign-out",{method:"POST"}),/No independently selected/);
  assert.throws(()=>clone.obj.socketProtocol(true),/No independently selected/);
  assert.equal(clone.calls.length,0);
  assert.equal((await clone.obj.beginIndependentSignIn()).slot,slot(ids[3]));
  assert.equal(original.socketProtocol(),"avensky-tab-v1."+slot(ids[0]));
  assert.equal(clone.obj.socketProtocol(),"avensky-tab-v1."+slot(ids[3]));
  assert.equal(originalStore.getItem(tabSlotKey),slot(ids[0]));
  await assert.rejects(original.beginIndependentSignIn(),/Sign out of this tab/);
  original.closeDocument(); clone.obj.closeDocument();
});

test("unavailable storage/locks, malformed selectors and external routes never fall back to a legacy grant",async()=>{
  const locks=lockManager(), invalid=fixture(locks,storage({[tabSlotKey]:"INVALID"}));
  assert.equal((await invalid.obj.initialize()).state,"invalid");
  assert.throws(()=>invalid.obj.scopedFetch("/"),/No independently selected/);
  assert.equal(invalid.calls.length,0);
  const noLocks=fixture(null,storage({[tabSlotKey]:slot(ids[0])}));
  assert.equal((await noLocks.obj.initialize()).state,"unavailable");
  assert.equal((await noLocks.obj.beginIndependentSignIn()).state,"unavailable");
  assert.throws(()=>noLocks.obj.socketProtocol(),/No independently selected/);
  const inaccessible=fixture(locks,{getItem(){throw Error("disabled");},setItem(){throw Error("disabled");}});
  assert.equal((await inaccessible.obj.initialize()).state,"unavailable");
  assert.equal((await inaccessible.obj.beginIndependentSignIn()).state,"unavailable");
  const saved=storage(), selected=fixture(locks,saved);
  await selected.obj.beginIndependentSignIn();
  assert.throws(()=>selected.obj.scopedFetch("https://other.example/"),/another origin/);
  assert.throws(()=>selected.obj.scopedFetch("/sign-in",{headers:{"X-Avensky-Tab-Slot":slot(ids[1])}}),/tab lease/);
  assert.throws(()=>selected.obj.socketProtocol("yes"),/Reconnect must be explicit/);
  saved.setItem(tabSlotKey,slot(ids[1]));
  assert.throws(()=>selected.obj.scopedFetch("/__alpha/account"),/selection changed/);
  assert.equal(selected.calls.length,0);
  assert.equal(selected.obj.snapshot().state,"invalid");
});

test("a lock cannot be released by a failed concurrent selection",async()=>{
  const locks=lockManager(), first=fixture(locks,storage());
  const pending=first.obj.beginIndependentSignIn();
  await assert.rejects(first.obj.beginIndependentSignIn(),/already being resolved/);
  assert.equal((await pending).state,"selected");
  assert.equal(first.obj.socketProtocol(),"avensky-tab-v1."+slot(ids[0]));
  first.obj.closeDocument();
});
