import assert from "node:assert/strict";
import test from "node:test";
import {BufferAttribute, BufferGeometry, Group, Mesh} from "three";
import {fitMiataBody, miataFactory} from "../src/vehicles/tools/miataBody.ts";

function fixture() {
  const root=new Group();
  function mesh(name,vertices,faces,markers) {
    const geometry=new BufferGeometry();
    geometry.setAttribute("position",new BufferAttribute(new Float32Array(vertices*3),3));
    const index=new Uint16Array(faces*3);
    for(const [face,first] of markers) index[face*3]=first;
    geometry.setIndex(new BufferAttribute(index,1));
    const node=new Mesh(geometry);
    node.name="RLA_miata_"+(name.startsWith("window") ? "" : "headlight_R_popup")+name;
    root.add(node);
    return node;
  }
  const skin=mesh("001_RRpbrPaintPrimary_0",26070,35297,[[0,149],[3842,2598],[7292,4799]]);
  const seal=mesh("_RRpbrMatteBlack_0",50073,16407,[[0,14284]]);
  mesh("_RRpbrGlossBlack_0",3627,1823,[]);
  mesh("_RRpbrPaintPrimary_0",5866,4129,[[923,837]]);
  const glass=mesh("_RLA_miata_glass_0",8650,724,[[0,4097]]);
  mesh("_RLA_miata_glass_int_0",456,724,[]);
  const lining=mesh("_RLA_miata_dash_0",525,403,[]);
  const right=mesh("window_rf_RLA_miata_glass_0",144,224,[]);
  mesh("window_lf_RLA_miata_glass_0",150,224,[]);
  const inner=mesh("window_rf_RLA_miata_glass_int_0",150,224,[[24,21]]);
  mesh("window_lf_RLA_miata_glass_int_0",144,224,[[24,21]]);
  return {root,skin,seal,glass,lining,right,inner};
}

test("Miata roof and deck work independently without cutting shared garage or driving buffers",()=>{
  const {root,skin,seal,glass,lining,right,inner}=fixture();
  const other=root.clone();
  const original=root.children.map(m=>m.geometry);
  const body=fitMiataBody(root);
  const restore=()=>root.children.forEach((m,i)=>{
    assert.equal(m.geometry,original[i]);
    assert.equal(m.visible,true);
    assert.deepEqual(m.geometry.drawRange,{start:0,count:Infinity});
  });
  for(const [roadster,cleanDeck] of [[false,true],[true,true],[true,false],[false,false],[true,true]]){
    const style={roadster,cleanDeck};
    body.set(style);
    const live=skin.geometry;
    body.set(style);
    assert.equal(skin.geometry,live);
    assert.equal(live.attributes.position,original[0].attributes.position);
    assert.equal(other.children[0].geometry,original[0]);
    assert.equal(other.children[0].geometry.index.count,35297*3);
    assert.equal(live.index.getX(live.drawRange.start),cleanDeck ? roadster ? 4799 : 2598 : 149);
    if(roadster&&!cleanDeck) assert.equal(live.index.getX(3842*3),4799);
    assert.equal(visibleFaces(skin),35297-(roadster?3450:0)-(cleanDeck?3842:0));
    assert.equal(visibleFaces(seal),16407-(roadster?4478:0));
    assert.equal(visibleFaces(right),roadster?24:224);
    assert.equal(visibleFaces(inner),roadster?24:224);
    assert.equal(lining.visible,!roadster);
    assert.equal(glass.visible,!roadster);
    if(!roadster && !cleanDeck) restore();
  }
  body.dispose();
  restore();
  fitMiataBody(root).set(miataFactory);
  restore();
});

function visibleFaces({geometry:g}) {
  return Math.min(g.index.count-g.drawRange.start,g.drawRange.count)/3;
}

test("an unfamiliar shell, window or seal cancels the whole swap",()=>{
  for(const breakFit of [
    ({seal})=>seal.geometry.index.setX(0,0),
    ({skin})=>skin.geometry.setDrawRange(2,400),
    ({right})=>right.removeFromParent(),
    ({inner})=>inner.geometry.addGroup(0,3,0),
  ]) {
    const model=fixture();
    breakFit(model);
    const original=model.root.children.map(m=>m.geometry);
    assert.equal(fitMiataBody(model.root),undefined);
    model.root.children.forEach((m,i)=>assert.ok(m.visible && m.geometry===original[i]));
  }
});

test("the two Miatas retain independent portraits and measurements even without the legacy family tile", async () => {
  const {reserveFleetPortrait} = await import("../src/game/preview/fleetCheck.ts");
  const {miataFamilyTile} = await import("../src/game/preview/miataPortrait.ts");
  const {roadMetadata} = await import("../src/vehicles/stagingTestVehicles.ts");
  const {miataBaseId:base,miataModifiedId:modified} = await import("../src/vehicles/miataBase.ts");
  const {default:centers} = await import("../src/game/preview/roadCenters.json", {with:{type:"json"}});
  const source=roadMetadata.get(modified);
  const slot=source.index;
  assert.equal(miataFamilyTile(base),slot);
  assert.equal(miataFamilyTile(modified),undefined);
  for(const order of [[base,modified],[modified,base]]) {
    const slots=new Set();
    for(const id of order) {
      const row=reserveFleetPortrait(id,slots);
      assert.equal(row.id,id);
      assert.ok(centers[row.sha256].every(Number.isFinite));
      assert.throws(()=>reserveFleetPortrait(id,slots),/Duplicate portrait path/);
    }
    assert.deepEqual(slots,new Set(order.map(id=>"/textures/vehicles/portraits/"+id+".webp")));
  }
  assert.notEqual(roadMetadata.get(base).sha256,source.sha256);
  try {
    for(const invalid of [-1,0,42,NaN]) {
      source.index=invalid;
      assert.equal(miataFamilyTile(base),undefined);
      assert.equal(reserveFleetPortrait(base,new Set()).id,base);
    }
  } finally { source.index=slot; }
});
