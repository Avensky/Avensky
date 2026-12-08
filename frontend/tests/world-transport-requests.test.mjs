import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

test("single-world transport requests guard garage taxi, delivery and roadside rescue", async () => {
  const server = await createServer({appType:"custom",logLevel:"error",server:{middlewareMode:true,hmr:false,ws:false}});
  try {
    const {advanceTransport,validateTransportRequest,transportNeedsPickup} =
      await server.ssrLoadModule("/src/game/hub/worldTransportRequests.ts");
    const point = (districtId) => ({worldId:9,districtId,position:[15,1,23]});
    const taxi = {id:"ride-1",ownerId:"player-1",service:"taxi",origin:point("downtown"),
      destination:point("highland"),phase:"requested"};
    assert.equal(validateTransportRequest(taxi),taxi);
    assert.throws(()=>advanceTransport(taxi,"ready"),/Invalid transport transition/);
    const assigned=advanceTransport(taxi,"assigned","taxi-driver-1");
    const ready=advanceTransport(advanceTransport(assigned,"arriving"),"ready");
    assert.equal(transportNeedsPickup(ready),true);
    assert.equal(advanceTransport(ready,"enroute").phase,"enroute");
    const delivered=advanceTransport(advanceTransport(ready,"enroute"),"delivered");
    assert.throws(()=>advanceTransport(delivered,"requested"),/Invalid transport transition/);
    assert.equal(advanceTransport(taxi,"cancelled").phase,"cancelled");
    assert.throws(()=>validateTransportRequest({...taxi,destination:{...point("baja"),worldId:10}}),/cannot silently change worlds/);
    assert.throws(()=>validateTransportRequest({...taxi,service:"deliver_vehicle"}),/owned car/);
    assert.throws(()=>validateTransportRequest({...taxi,vehicleId:"frs"}),/must not move/);
    for(const service of ["deliver_vehicle","rescue_with_vehicle"]){
      assert.equal(validateTransportRequest({...taxi,id:service,service,vehicleId:"frs"}).service,service);
    }
    assert.throws(()=>advanceTransport(taxi,"assigned"),/Dispatch must confirm/);
    assert.throws(()=>validateTransportRequest({...taxi,origin:point("bad space")}),/valid owner/);
  } finally { await server.close(); }
});
