/** Existing armed-mode fixtures explicitly model the trusted map setup packet.
 * This does not alter saved loadouts or grant a starter-world entitlement. */
export async function admitArmedRoom(vite, roomId) {
  const {useWorldStore:world}=await vite.ssrLoadModule('/src/store/world/worldStore.ts');
  world.setState({map:{map_id:'test_armed_room',combat_allowed:true,combat_world_id:roomId,
    chunks:[],visuals:[],cell:[360,360],layout:{kind:'fixed_grid',origin:[0,0]},authored_layout:{repeat:false,objects:[]}}});
  return world;
}
