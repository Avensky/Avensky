import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { act, createElement as h } from "react";
import { createServer } from "vite";
import { createProjectIndexedDB } from "./helpers/projectIndexedDB.mjs";
import { emptyLayout, parseLayout } from "../src/worldBuilder/document/layoutDocument.ts";
import {
  applySectorEditAcceptance,
  beginSectorEdit,
  prepareSectorEditAcceptance,
  previewSectorEdit,
  saveSectorEdit,
} from "../src/worldBuilder/document/sectorEditTransaction.ts";
import { placeSceneKit } from "../src/worldBuilder/generation/sceneKits.ts";
import { selectedRoundaboutAccess } from "../src/worldBuilder/generation/roundabouts.ts";
import {
  commitWorldProject, makeWorldProject, updateStoredWorldProject, updateWorldProjectSectorAcceptance,
} from "../src/worldBuilder/state/worldProjectStorage.ts";

const hash = letter => letter.repeat(64);
const local = (id, x) => ({ id, name:id, piece:"terrain-grid", position:[x,0,0], size:[8,.2,8],
  yaw:0, color:"#505457", locked:false, solid:true, parts:[],
  terrain:{columns:2,points:[[-.5,.5,-.5],[-.5,.5,.5],[.5,.5,-.5],[.5,.5,.5]]} });

function acceptedFixture() {
  const placed = placeSceneKit(emptyLayout("binational_practice"), "circle-y", null, [0,4,0], 37);
  const group = placed.layout.groups.find(entry => entry.id === placed.groupId);
  const approach = placed.layout.objects.find(object => group.objectIds.includes(object.id) &&
    object.piece.startsWith("section-street-"));
  const east = local("circle-y-east-local",96);
  const layout = parseLayout({ ...placed.layout, title:"Accepted Coastal fork", spawns:[],
    objects:[...placed.layout.objects,east] });
  const manifest = {
    format:"avensky-regional-manifest", version:3, world_id:"sd_baja",
    map_id:layout.map_id, source_hash:hash("6"),
    sectors:[
      {id:"u4-west",bounds:[-256,-256,256,256],object_ids:[...group.objectIds],dependencies:[],source_hash:hash("7")},
      {id:"u4-east",bounds:[64,-256,256,256],object_ids:[east.id],dependencies:[...group.objectIds],source_hash:hash("8")},
    ],
    shared_features:[{object_id:approach.id,owner_sector_id:"u4-west",sector_ids:["u4-west","u4-east"]}],
  };
  const transaction = beginSectorEdit(layout,manifest,"u4-west");
  const changed = { ...approach, name:"Accepted Coastal approach" };
  const patch = saveSectorEdit(previewSectorEdit(transaction,[changed],manifest),manifest);
  const receipt = prepareSectorEditAcceptance(manifest,patch,hash("a"),{"u4-west":hash("b"),"u4-east":hash("c")});
  const accepted = applySectorEditAcceptance(layout,manifest,patch,receipt);
  const source = {
    schema_version:2,map_id:layout.map_id,
    coordinate_system:{units:"meters",up_axis:"y",forward_axis:"-z"},
    cell:[512,512],surface:{road_y:4},layout:{kind:"fixed_grid",origin:[0,0],size:[1,1]},
    visuals:[],roads:[],buildings:[],authored_layout:layout,regional_manifest:manifest,
  };
  return {source,layout,approach,accepted,receipt};
}

function acceptedLabelEdit(layout,manifest,approachId,name,{source,owner,neighbor}) {
  const transaction=beginSectorEdit(layout,manifest,"u4-west");
  const approach=transaction.preview_objects.find(object=>object.id===approachId);
  assert.ok(approach,"accepted approach is missing from its owner sector");
  const patch=saveSectorEdit(previewSectorEdit(transaction,[{...approach,name}],manifest),manifest);
  const receipt=prepareSectorEditAcceptance(manifest,patch,source,
    {"u4-west":owner,"u4-east":neighbor});
  return {receipt,accepted:applySectorEditAcceptance(layout,manifest,patch,receipt)};
}

async function withEditor(run) {
  const database=createProjectIndexedDB();
  const dom=new JSDOM("<div id=\"root\"></div>",{url:"http://localhost/",pretendToBeVisual:true});
  const old=new Map();
  for (const [key,value] of Object.entries({window:dom.window,document:dom.window.document,
    navigator:dom.window.navigator,HTMLElement:dom.window.HTMLElement,
    HTMLInputElement:dom.window.HTMLInputElement,Event:dom.window.Event,
    CustomEvent:dom.window.CustomEvent,localStorage:dom.window.localStorage,
    indexedDB:database.factory,requestAnimationFrame:dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame:dom.window.cancelAnimationFrame.bind(dom.window),IS_REACT_ACT_ENVIRONMENT:true})) {
    old.set(key,Object.getOwnPropertyDescriptor(globalThis,key));
    Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
  }
  const server=await createServer({server:{middlewareMode:true,hmr:false,ws:false},
    optimizeDeps:{noDiscovery:true,include:[]},appType:"custom",logLevel:"error"});
  try {
    const load=path=>server.ssrLoadModule("/src/"+path);
    const {useBuilderStore:builder}=await load("worldBuilder/state/builderStore.ts");
    const {useLayoutStore:layout}=await load("worldBuilder/state/layoutStore.ts");
    const projects=await load("worldBuilder/state/worldProjectStore.ts");
    const actions=await load("worldBuilder/state/builderActions.ts");
    const {useUIStore:ui}=await load("store/menus/uiStore.ts");
    ui.setState({screen:"world_builder",overlay:null,isModeLoading:false});
    await run({actions,projects,builder,layout,database,dom,load});
  } finally {
    await server.close();dom.window.close();
    for (const [key,descriptor] of old) {
      if (descriptor) Object.defineProperty(globalThis,key,descriptor);
      else delete globalThis[key];
    }
  }
}

test("accepted roundabout save retains its receipt and advances both editor histories once",async()=>{
  await withEditor(async({actions,projects,builder,layout})=>{
    const fixture=acceptedFixture();
    const project=await actions.createWorldProject({name:"Accepted junction",source:fixture.source});
    layout.getState().select(fixture.approach.id);
    const sourceBefore=builder.getState().doc,layoutBefore=layout.getState().doc;
    const revision=projects.useWorldProjectStore.getState().selectionRevision;
    assert.equal(builder.getState().saved,sourceBefore,"fresh project source is saved");
    assert.equal(layout.getState().saved,layoutBefore,"fresh project layout is saved");
    assert.equal(builder.getState().projectId,project.id);
    assert.equal(layout.getState().projectId,project.id);
    assert.equal(sourceBefore.regional_manifest.source_hash,fixture.accepted.receipt.base_source_hash);
    assert.equal(fixture.accepted.manifest.source_hash,fixture.accepted.receipt.next_source_hash);
    const acceptedLayout=parseLayout(fixture.accepted.layout);
    assert.deepEqual(layoutBefore.groups,acceptedLayout.groups);
    assert.deepEqual(layoutBefore.spawns,acceptedLayout.spawns);
    assert.equal(layoutBefore.objects.length,acceptedLayout.objects.length);
    const changed=new Set(fixture.accepted.receipt.object_ids);
    for (const object of layoutBefore.objects) if (!changed.has(object.id))
      assert.deepEqual(acceptedLayout.objects.find(next=>next.id===object.id),object,object.id);
    const result=await actions.saveActiveSectorAcceptance(fixture.accepted);
    assert.equal(result,true,JSON.stringify({project:projects.useWorldProjectStore.getState().status,
      builder:builder.getState().status,layout:layout.getState().status}));
    assert.equal(projects.useWorldProjectStore.getState().activeProjectId,project.id);
    assert.equal(projects.useWorldProjectStore.getState().selectionRevision,revision);
    assert.equal(layout.getState().selected,fixture.approach.id);
    assert.deepEqual(layout.getState().past,[layoutBefore]);
    assert.deepEqual(builder.getState().past,[sourceBefore]);
    assert.equal(layout.getState().doc.objects.find(object=>object.id===fixture.approach.id).name,
      "Accepted Coastal approach");
    assert.equal(layout.getState().saved,layout.getState().doc);
    assert.equal(builder.getState().saved,builder.getState().doc);
    const reopened=await projects.readWorldProject(project.id);
    assert.deepEqual(reopened.sector_edit_acceptance,fixture.receipt);
    assert.deepEqual(selectedRoundaboutAccess(reopened.document.authored_layout,fixture.approach.id),
      selectedRoundaboutAccess(fixture.layout,fixture.approach.id));
    layout.getState().undo();builder.getState().undo();
    assert.equal(layout.getState().doc,layoutBefore);
    assert.equal(builder.getState().doc,sourceBefore);
    assert.equal(layout.getState().selected,fixture.approach.id);
    assert.equal(projects.useWorldProjectStore.getState().activeProjectId,project.id);
  });
});

test("a project switch during accepted save cannot replace the newly selected editor",async()=>{
  await withEditor(async({actions,projects,builder,layout,database})=>{
    const fixture=acceptedFixture();
    const first=await actions.createWorldProject({name:"First junction",source:fixture.source});
    const other=await projects.persistWorldProject(makeWorldProject({name:"Other junction",source:fixture.source},
      {id:"other-junction"}));
    database.holdWrites();
    const saving=actions.saveActiveSectorAcceptance(fixture.accepted);
    await database.waitForPendingWrite();
    projects.activateWorldProject(other.project);
    builder.getState().load(other.document,"Other project",true);
    layout.setState({doc:other.document.authored_layout,saved:other.document.authored_layout,
      projectId:other.project.id,past:[],future:[],selected:fixture.approach.id});
    const selectedSource=builder.getState().doc,selectedLayout=layout.getState().doc;
    database.releaseWrites();
    assert.equal(await saving,true);
    assert.equal(projects.useWorldProjectStore.getState().activeProjectId,other.project.id);
    assert.equal(builder.getState().doc,selectedSource);
    assert.equal(layout.getState().doc,selectedLayout);
    assert.deepEqual((await projects.readWorldProject(first.id)).sector_edit_acceptance,fixture.receipt);
  });
});

test("Review saves a validated junction and Back or cancel cannot change the saved project",async()=>{
  await withEditor(async({actions,projects,builder,layout,dom,load})=>{
    const {createRoot}=await import("react-dom/client");
    const {SectorStreetReview}=await load("worldBuilder/panels/SectorStreetReview.tsx");
    const fixture=acceptedFixture();
    const project=await actions.createWorldProject({name:"Review acceptance",source:fixture.source});
    layout.getState().select(fixture.approach.id);
    const revision=projects.useWorldProjectStore.getState().selectionRevision;
    const root=createRoot(document.getElementById("root"));
    const button=label=>[...document.querySelectorAll("button,[role=button]")]
      .find(control=>(control.getAttribute("aria-label")??control.textContent.trim())===label);
    const click=async label=>{
      const control=button(label);assert.ok(control,label);
      await act(async()=>control.click());
    };
    const acceptance={projectId:project.id,selectionRevision:revision,receipt:fixture.receipt};
    const renderReview=async handoff=>{
      await act(async()=>root.render(h(SectorStreetReview,{doc:layout.getState().doc,
        source:builder.getState().doc,streetId:fixture.approach.id,
        acceptance:handoff})));
    };
    try {
      await renderReview(acceptance);
      const field=document.querySelector('input[aria-label="Reviewed street name"]');
      await act(async()=>{
        Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,"value").set
          .call(field,"Accepted Coastal approach");
        field.dispatchEvent(new dom.window.Event("input",{bubbles:true}));
      });
      const originalLayout=layout.getState().doc;
      for (const stale of [{...acceptance,projectId:project.id+"-copy"},
                           {...acceptance,selectionRevision:revision-1}]) {
        await renderReview(stale);
        await click("Preview saved approach");
        await click("Save accepted approach");
        assert.match(document.querySelector('[role="alert"]')?.textContent??"",/different project selection/);
        assert.equal(layout.getState().doc,originalLayout);
        assert.equal((await projects.readWorldProject(project.id)).sector_edit_acceptance,undefined);
      }
      await renderReview(acceptance);
      await click("Preview saved approach");
      await renderReview(undefined);
      await click("Save accepted approach");
      assert.match(document.querySelector('[role="alert"]')?.textContent??"",/withdrawn/);
      assert.equal(layout.getState().doc,originalLayout);
      await renderReview(acceptance);
      await click("Preview saved approach");
      assert.ok(button("Save accepted approach"));
      await click("Save accepted approach");
      await act(async()=>new Promise(resolve=>setTimeout(resolve,20)));
      assert.equal(layout.getState().doc.objects.find(object=>object.id===fixture.approach.id).name,
        "Accepted Coastal approach");
      assert.equal(layout.getState().selected,fixture.approach.id);
      assert.equal(projects.useWorldProjectStore.getState().activeProjectId,project.id);
      assert.equal(projects.useWorldProjectStore.getState().selectionRevision,revision);
      assert.deepEqual((await projects.readWorldProject(project.id)).sector_edit_acceptance,fixture.receipt);

      await act(async()=>root.render(h(SectorStreetReview,{doc:layout.getState().doc,
        source:builder.getState().doc,streetId:fixture.approach.id})));
      await click("Preview saved approach");
      const back=new dom.window.Event("avenlab:cancel-authoring",{cancelable:true});
      await act(async()=>window.dispatchEvent(back));
      assert.equal(back.defaultPrevented,true);
      assert.equal(button("Apply reviewed approach"),undefined);
      assert.equal(layout.getState().selected,fixture.approach.id);
      assert.equal(projects.useWorldProjectStore.getState().activeProjectId,project.id);
      assert.deepEqual((await projects.readWorldProject(project.id)).sector_edit_acceptance,fixture.receipt);

      await click("Preview saved approach");
      await click("Cancel review");
      assert.equal(layout.getState().selected,fixture.approach.id);
      assert.equal(projects.useWorldProjectStore.getState().activeProjectId,project.id);
      assert.equal(layout.getState().doc.objects.find(object=>object.id===fixture.approach.id).name,
        "Accepted Coastal approach");
      assert.deepEqual((await projects.readWorldProject(project.id)).sector_edit_acceptance,fixture.receipt);

      // Remount after the accepted save advanced the manifest. A publisher
      // replay must not silently become an ordinary unsaved label edit.
      const savedLayout=layout.getState().doc, savedSource=builder.getState().doc;
      const history=layout.getState().past;
      await act(async()=>root.render(h(SectorStreetReview,{key:"reopened",
        doc:savedLayout,source:savedSource,streetId:fixture.approach.id,
        acceptance})));
      const reopenedField=document.querySelector('input[aria-label="Reviewed street name"]');
      await act(async()=>{
        Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,"value").set
          .call(reopenedField,"Unaccepted replacement");
        reopenedField.dispatchEvent(new dom.window.Event("input",{bubbles:true}));
      });
      await click("Preview saved approach");
      const confirm=button("Save accepted approach")??button("Apply reviewed approach");
      assert.ok(confirm);
      await act(async()=>confirm.click());
      assert.equal(layout.getState().doc,savedLayout,"stale receipt mutated the editor layout");
      assert.match(document.querySelector('[role="alert"]')?.textContent??"",/receipt is stale/);
      assert.equal(layout.getState().past,history);
      assert.equal(builder.getState().doc,savedSource);
      assert.equal(layout.getState().selected,fixture.approach.id);
      assert.equal(projects.useWorldProjectStore.getState().activeProjectId,project.id);
      assert.deepEqual((await projects.readWorldProject(project.id)).sector_edit_acceptance,fixture.receipt);
    } finally {
      await act(async()=>root.unmount());
    }
  });
});

test("World Builder passes the selected-project receipt through Review to the durable save",async()=>{
  await withEditor(async({actions,projects,builder,layout,dom,load})=>{
    const {createRoot}=await import("react-dom/client");
    const {WorldBuilderPanel}=await load("worldBuilder/panels/WorldBuilderPanel.tsx");
    const fixture=acceptedFixture();
    const project=await actions.createWorldProject({name:"Panel handoff",source:fixture.source});
    layout.getState().select(fixture.approach.id);
    const revision=projects.useWorldProjectStore.getState().selectionRevision;
    const acceptance={projectId:project.id,selectionRevision:revision,receipt:fixture.receipt};
    const root=createRoot(document.getElementById("root"));
    const button=label=>[...document.querySelectorAll("button,[role=button],[role=tab]")]
      .find(control=>(control.getAttribute("aria-label")??control.textContent.trim())===label);
    const click=async label=>{
      const control=button(label);assert.ok(control,JSON.stringify([...document.querySelectorAll("button,[role=button],[role=tab]")]
        .map(candidate=>candidate.getAttribute("aria-label")??candidate.textContent.trim())));
      await act(async()=>control.click());
    };
    try {
      await act(async()=>root.render(h(WorldBuilderPanel,{planOnly:true,
        modelReference:false,streetAcceptance:acceptance})));
      await click("Review");
      const field=document.querySelector('input[aria-label="Reviewed street name"]');
      assert.ok(field,"Review did not receive the selected street");
      await act(async()=>{
        Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,"value").set
          .call(field,"Accepted Coastal approach");
        field.dispatchEvent(new dom.window.Event("input",{bubbles:true}));
      });
      await click("Preview saved approach");
      await click("Save accepted approach");
      await act(async()=>new Promise(resolve=>setTimeout(resolve,20)));
      assert.equal(layout.getState().doc.objects.find(object=>object.id===fixture.approach.id).name,
        "Accepted Coastal approach");
      assert.equal(layout.getState().selected,fixture.approach.id);
      assert.equal(projects.useWorldProjectStore.getState().activeProjectId,project.id);
      assert.equal(projects.useWorldProjectStore.getState().selectionRevision,revision);
      assert.deepEqual((await projects.readWorldProject(project.id)).sector_edit_acceptance,
        fixture.receipt);
      assert.deepEqual(builder.getState().doc.authored_layout,layout.getState().doc);
    } finally {
      await act(async()=>root.unmount());
    }
  });
});

test("World Builder withdrawal and project switch preserve the accepted junction and both projects",async()=>{
  await withEditor(async({actions,projects,builder,layout,dom,load})=>{
    const {createRoot}=await import("react-dom/client");
    const {WorldBuilderPanel}=await load("worldBuilder/panels/WorldBuilderPanel.tsx");
    const fixture=acceptedFixture();
    const first=await actions.createWorldProject({name:"Accepted shell junction",source:fixture.source});
    layout.getState().select(fixture.approach.id);
    assert.equal(await actions.saveActiveSectorAcceptance(fixture.accepted),true);
    const acceptedProject=await projects.readWorldProject(first.id);
    const acceptedLayout=layout.getState().doc;
    const other=await projects.persistWorldProject(makeWorldProject({name:"Other shell junction",
      source:fixture.source},{id:"other-shell-junction"}));
    const otherProject=await projects.readWorldProject(other.project.id);
    const revision=projects.useWorldProjectStore.getState().selectionRevision;
    const acceptance={projectId:first.id,selectionRevision:revision,receipt:fixture.receipt};
    const root=createRoot(document.getElementById("root"));
    const button=label=>[...document.querySelectorAll("button,[role=button],[role=tab]")]
      .find(control=>(control.getAttribute("aria-label")??control.textContent.trim())===label);
    const click=async label=>{
      const control=button(label);assert.ok(control,label);
      await act(async()=>control.click());
    };
    const render=async handoff=>act(async()=>root.render(h(WorldBuilderPanel,{planOnly:true,
      modelReference:false,streetAcceptance:handoff})));
    const rename=async name=>{
      const field=document.querySelector('input[aria-label="Reviewed street name"]');
      assert.ok(field,"Review did not retain the selected junction");
      await act(async()=>{
        Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,"value").set.call(field,name);
        field.dispatchEvent(new dom.window.Event("input",{bubbles:true}));
      });
    };
    try {
      await render(acceptance);
      await click("Review");
      await rename("Withdrawn shell review");
      await click("Preview saved approach");
      await render(undefined);
      await click("Save accepted approach");
      assert.match(document.querySelector('[role="alert"]')?.textContent??"",/withdrawn/);
      assert.equal(layout.getState().doc,acceptedLayout);
      assert.equal(projects.useWorldProjectStore.getState().activeProjectId,first.id);
      assert.deepEqual(await projects.readWorldProject(first.id),acceptedProject);

      await render(acceptance);
      await click("Preview saved approach");
      assert.ok(button("Save accepted approach"));
      await act(async()=>actions.openWorldProject(other.project.id));
      await render(undefined);
      assert.equal(button("Save accepted approach"),undefined);
      assert.equal(projects.useWorldProjectStore.getState().activeProjectId,other.project.id);
      assert.deepEqual(builder.getState().doc,otherProject.document);
      assert.deepEqual(layout.getState().doc,otherProject.document.authored_layout);
      assert.deepEqual(await projects.readWorldProject(first.id),acceptedProject);
      assert.deepEqual(await projects.readWorldProject(other.project.id),otherProject);
    } finally {
      await act(async()=>root.unmount());
    }
  });
});

test("reopened accepted project requires a fresh selection revision for its next publisher receipt",async()=>{
  await withEditor(async({actions,projects,builder,layout,dom,load})=>{
    const {createRoot}=await import("react-dom/client");
    const {WorldBuilderPanel}=await load("worldBuilder/panels/WorldBuilderPanel.tsx");
    const fixture=acceptedFixture();
    const first=await actions.createWorldProject({name:"Reopened accepted junction",source:fixture.source});
    layout.getState().select(fixture.approach.id);
    assert.equal(await actions.saveActiveSectorAcceptance(fixture.accepted),true);
    const firstAcceptance=await projects.readWorldProject(first.id);
    const other=await projects.persistWorldProject(makeWorldProject({name:"Unchanged sibling junction",
      source:fixture.source},{id:"unchanged-sibling-junction"}));
    const siblingBefore=await projects.readWorldProject(other.project.id);
    const staleRevision=projects.useWorldProjectStore.getState().selectionRevision;

    await actions.openWorldProject(other.project.id);
    await actions.openWorldProject(first.id);
    layout.getState().select(fixture.approach.id);
    const reopenedRevision=projects.useWorldProjectStore.getState().selectionRevision;
    assert.ok(reopenedRevision>staleRevision,"reopening did not advance the project selection revision");
    assert.deepEqual((await projects.readWorldProject(first.id)).sector_edit_acceptance,
      firstAcceptance.sector_edit_acceptance);

    const next=acceptedLabelEdit(layout.getState().doc,builder.getState().doc.regional_manifest,
      fixture.approach.id,"Reopened accepted approach",
      {source:hash("d"),owner:hash("e"),neighbor:hash("f")});
    const stale={projectId:first.id,selectionRevision:staleRevision,receipt:next.receipt};
    const fresh={...stale,selectionRevision:reopenedRevision};
    const root=createRoot(document.getElementById("root"));
    const button=label=>[...document.querySelectorAll("button,[role=button],[role=tab]")]
      .find(control=>(control.getAttribute("aria-label")??control.textContent.trim())===label);
    const click=async label=>{
      const control=button(label);assert.ok(control,label);
      await act(async()=>control.click());
    };
    const render=async handoff=>act(async()=>root.render(h(WorldBuilderPanel,{planOnly:true,
      modelReference:false,streetAcceptance:handoff})));
    const rename=async name=>{
      const field=document.querySelector('input[aria-label="Reviewed street name"]');
      assert.ok(field,"Review did not reopen the selected junction");
      await act(async()=>{
        Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,"value").set.call(field,name);
        field.dispatchEvent(new dom.window.Event("input",{bubbles:true}));
      });
    };
    try {
      await render(stale);
      await click("Review");
      await rename("Reopened accepted approach");
      await click("Preview saved approach");
      await click("Save accepted approach");
      assert.match(document.querySelector('[role="alert"]')?.textContent??"",/different project selection/);
      assert.deepEqual(await projects.readWorldProject(first.id),firstAcceptance);
      assert.deepEqual(await projects.readWorldProject(other.project.id),siblingBefore);
      assert.equal(layout.getState().doc.objects.find(object=>object.id===fixture.approach.id).name,
        "Accepted Coastal approach");

      await render(fresh);
      await click("Preview saved approach");
      await click("Save accepted approach");
      await act(async()=>new Promise(resolve=>setTimeout(resolve,20)));
      assert.equal(projects.useWorldProjectStore.getState().activeProjectId,first.id);
      assert.equal(projects.useWorldProjectStore.getState().selectionRevision,reopenedRevision);
      assert.equal(layout.getState().selected,fixture.approach.id);
      assert.equal(layout.getState().doc.objects.find(object=>object.id===fixture.approach.id).name,
        "Reopened accepted approach");
      assert.deepEqual((await projects.readWorldProject(first.id)).sector_edit_acceptance,next.receipt);
      assert.deepEqual(await projects.readWorldProject(other.project.id),siblingBefore);
      assert.deepEqual(builder.getState().doc.authored_layout,layout.getState().doc);
    } finally {
      await act(async()=>root.unmount());
    }
  });
});

test("cold project open restores the latest accepted receipt and all Coastal fork sockets", async () => {
  await withEditor(async ({actions, projects, layout, builder}) => {
    const fixture = acceptedFixture();
    const access = selectedRoundaboutAccess(fixture.layout, fixture.approach.id);
    assert.equal(access.approaches.length, 3);

    // Write through the project storage API without populating an editor session.
    const record = await commitWorldProject(makeWorldProject({name: "Cold Coastal fork", source: fixture.source}));
    const id = record.project.id;
    const persist = accepted => updateStoredWorldProject(id, current =>
      updateWorldProjectSectorAcceptance(current, current.document, accepted));
    const first = await persist(fixture.accepted);
    const label = "Second accepted Coastal approach";
    const second = acceptedLabelEdit(first.document.authored_layout, first.document.regional_manifest,
      fixture.approach.id, label, {source: hash("d"), owner: hash("e"), neighbor: hash("f")});
    await persist(second.accepted);

    const store = projects.useWorldProjectStore;
    assert.equal(store.getState().activeProjectId, null);
    const initialRevision = store.getState().selectionRevision;
    await actions.openWorldProject(id);
    assert.equal(store.getState().activeProjectId, id);
    assert.equal(store.getState().selectionRevision, initialRevision + 1);
    const reopened = await projects.readWorldProject(id);
    assert.deepEqual(reopened.sector_edit_acceptance, second.receipt);
    assert.equal(builder.getState().doc.regional_manifest.source_hash, second.receipt.next_source_hash);
    const restored = layout.getState().doc;
    assert.deepEqual(restored, reopened.document.authored_layout);
    assert.equal(restored.objects.find(object => object.id === fixture.approach.id)?.name, label);
    for (const socket of access.approaches) {
      assert.deepEqual(selectedRoundaboutAccess(restored, socket.objectId), access);
    }
  });
});
