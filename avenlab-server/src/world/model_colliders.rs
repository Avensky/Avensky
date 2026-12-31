//! Approved prefab structures, separate from visual dressing and bounding boxes.
use std::sync::OnceLock;
use rapier3d::prelude::*;
use serde::{Deserialize,Serialize};
use super::{authored_layout::LayoutObject,road_colliders::{RoadAsset,prepared_shapes}};
#[derive(Deserialize)]struct ModelCatalog{assets:Vec<RoadAsset>}
pub fn assets()->&'static [RoadAsset]{static DATA:OnceLock<Vec<RoadAsset>>=OnceLock::new();DATA.get_or_init(||{let mut catalog:ModelCatalog=serde_json::from_str(include_str!("../assets/models/placement-colliders.json")).expect("valid generated prefab catalog");let buildings:ModelCatalog=serde_json::from_str(include_str!("../assets/models/commercial-buildings.json")).expect("valid commercial building prefab catalog");catalog.assets.extend(buildings.assets);
    let cities: ModelCatalog = serde_json::from_str(include_str!("../assets/models/tricity-buildings.json"))
        .expect("valid Three Cities building and prop catalog");
    catalog.assets.extend(cities.assets);
    let transport: ModelCatalog = serde_json::from_str(include_str!("../assets/models/transport.json"))
        .expect("valid transport prefab catalog");
    catalog.assets.extend(transport.assets);
    let piers: ModelCatalog = serde_json::from_str(include_str!("../assets/models/landing-stage-pier.json"))
        .expect("valid Landing Stage Pier collision catalog");
    catalog.assets.extend(piers.assets);
    let loft: ModelCatalog = serde_json::from_str(include_str!("../assets/models/loft-interior-13.json"))
        .expect("valid Loft Interior 13 measured prefab catalog");
    catalog.assets.extend(loft.assets);
    let home: ModelCatalog = serde_json::from_str(include_str!("../assets/models/modern-house-16.json"))
        .expect("valid Modern House 16 authored proxy catalog");
    catalog.assets.extend(home.assets);
    let furniture: ModelCatalog = serde_json::from_str(include_str!("../assets/models/gray-house.json"))
        .expect("valid Gray House furniture catalog");
    catalog.assets.extend(furniture.assets);
    let workshop: ModelCatalog = serde_json::from_str(include_str!("../assets/models/garage-workshop.json"))
        .expect("valid workshop authored-proxy catalog");
    catalog.assets.extend(workshop.assets);
    catalog.assets}).as_slice()}
#[derive(Debug,Clone,Deserialize,Serialize)]
#[serde(deny_unknown_fields)]
pub struct ModelPlacement {
    pub asset: String, pub source_sha256: String, pub visible: Visibility, pub collision: Collision,
    /// Only a hash-pinned room provider can bind a private structural asset.
    #[serde(skip)] pub(crate) room_asset: Option<std::sync::Arc<RoadAsset>>,
}
#[derive(Debug,Clone,Deserialize,Serialize)]
#[serde(deny_unknown_fields)]
pub struct Visibility{pub floor:bool,pub walls:bool,pub roof:bool,pub details:bool}
#[derive(Debug,Clone,Deserialize,Serialize)]
#[serde(deny_unknown_fields)]
pub struct Collision{pub floor:bool,pub walls:bool,pub roof:bool}
impl ModelPlacement{
 pub fn definition(&self) -> Option<&RoadAsset> {
     if let Some(asset) = self.room_asset.as_deref() { return Some(asset); }
     if self.asset == "shopping-mall-galleria" {
         #[cfg(any(test, feature = "public-integration-server"))]
         if let Some(asset) = super::shopping_mall::public_fixture::definition(&self.asset, &self.source_sha256) {
             return Some(asset);
         }
         return super::shopping_mall::definition(&self.asset);
     }
     if super::corner_hotel::accepts_id(&self.asset) {
         return super::corner_hotel::definition(&self.asset);
     }
     // Load the city survey only when a map places one of its structures.
     static TIMES_SQUARE: OnceLock<ModelCatalog> = OnceLock::new();
     let catalog = if self.asset.starts_with("times-square-") {
         &TIMES_SQUARE.get_or_init(|| serde_json::from_str(include_str!("../assets/models/times-square.json"))
             .expect("valid Times Square structural catalog")).assets[..]
     } else {
         assets()
     };
     catalog.iter().find(|asset| asset.id == self.asset)
 }
 pub fn validate(&self)->anyhow::Result<()>{let a=self.definition().ok_or_else(||anyhow::anyhow!("Unknown prefab asset"))?;anyhow::ensure!(self.source_sha256==a.lods[0].sha256,"Prefab collision revision mismatch");Ok(())}
 pub fn role_enabled(&self,role:&str)->bool{match role{"floor"=>self.visible.floor&&self.collision.floor,"walls"=>self.visible.walls&&self.collision.walls,"roof"=>self.visible.roof&&self.collision.roof,_=>false}}
 pub fn shape_count(&self)->usize{self.definition().map_or(0,|a|a.colliders.iter().filter(|m|self.role_enabled(&m.role)).count())}
 pub fn spawn(&self,o:&LayoutObject,bodies:&mut RigidBodySet,colliders:&mut ColliderSet,origin:[f32;3],groups:InteractionGroups)->Option<RigidBodyHandle>{
  if !o.solid||self.shape_count()==0{return None;}let asset=self.definition().expect("validated prefab");let shapes=if self.room_asset.is_some() { super::road_colliders::cook_shapes(asset,o.size) } else { prepared_shapes(asset,o.size) };
  let handle=bodies.insert(RigidBodyBuilder::fixed().translation(vector![origin[0]+o.position[0],origin[1]+o.position[1],origin[2]+o.position[2]]).rotation(vector![0.0,o.yaw.to_radians(),0.0]).build());
  for (role, shape) in shapes.iter().filter(|(role, _)| self.role_enabled(role)) {
      let pavement = asset.pavement && role == "floor";
      let tag = if pavement { crate::weather::pavement::PAVEMENT_TAG } else { 0 };
      let collider = ColliderBuilder::new(shape.clone()).user_data(tag)
          .collision_groups(groups).friction(1.2).restitution(0.0);
      colliders.insert_with_parent(collider, handle, bodies);
  }
  Some(handle)
 }
}

#[cfg(test)]
mod tests{
 use super::*;
 use crate::world::authored_layout::AuthoredLayout;
 fn fixture()->AuthoredLayout{let value:serde_json::Value=serde_json::from_str(include_str!("../assets/blocks/workshop_yard_colliders.json")).unwrap();serde_json::from_value(value["authored_layout"].clone()).unwrap()}
 fn spawn(layout:&AuthoredLayout)->ColliderSet{let mut b=RigidBodySet::new();let mut c=ColliderSet::new();layout.spawn(&mut b,&mut c,[0.0;3],InteractionGroups::all());c}
 fn height(c:&ColliderSet,x:f32,z:f32)->Option<f32>{let ray=Ray::new(point![x,20.0,z],vector![0.0,-1.0,0.0]);c.iter().filter_map(|(_,c)|c.shape().cast_ray(c.position(),&ray,50.0,true)).min_by(f32::total_cmp).map(|t|20.0-t)}
 #[test]fn measured_prefab_has_structural_triangles_and_a_real_open_interior(){let mut d=fixture();d.objects.truncate(1);d.validate("workshop_yard").unwrap();let c=spawn(&d);assert_eq!(c.len(),3);assert!(c.iter().all(|(_,c)|c.shape().as_trimesh().is_some()));let ray=Ray::new(point![0.0,2.0,20.0],vector![0.0,0.0,-1.0]);assert!(!c.iter().any(|(_,c)|c.shape().cast_ray(c.position(),&ray,20.0,true).is_some()),"front bay and room must stay open");let wall=Ray::new(point![-20.0,2.0,0.0],vector![1.0,0.0,0.0]);assert!(c.iter().any(|(_,c)|c.shape().cast_ray(c.position(),&wall,20.0,true).is_some()));}
 #[test]fn roof_cutaway_and_display_only_masks_change_only_explicit_physics(){let mut d=fixture();d.objects.truncate(1);assert!(height(&spawn(&d),0.0,0.0).unwrap()>7.0);d.objects[0].model.as_mut().unwrap().visible.roof=false;let c=spawn(&d);assert_eq!(c.len(),2);assert!(height(&c,0.0,0.0).unwrap().abs()<0.0001);d.objects[0].model.as_mut().unwrap().visible.details=false;assert_eq!(spawn(&d).len(),2);d.objects[0].solid=false;assert!(spawn(&d).is_empty());}
 #[test]fn floor_anchor_rotation_and_resize_match_the_visual_normalization(){let mut d=fixture();d.objects.truncate(1);let o=&mut d.objects[0];o.model.as_mut().unwrap().visible.roof=false;o.position=[10.0,3.0,20.0];o.yaw=90.0;o.size[0]*=2.0;o.size[1]*=1.5;d.validate("workshop_yard").unwrap();let c=spawn(&d);assert!((height(&c,10.0,20.0).unwrap()-3.0).abs()<0.0001);assert!(height(&c,50.0,20.0).is_none());}
 #[test]fn stale_prefab_references_and_road_prefab_mix_are_rejected(){let mut d=fixture();d.objects[0].model.as_mut().unwrap().source_sha256="old".into();assert!(d.validate("workshop_yard").is_err());let mut d=fixture();d.objects[0].road=d.objects[1].road.clone();assert!(d.validate("workshop_yard").is_err());}

 #[test]
 fn landing_stage_pier_collision_keeps_deck_and_guardrails_at_authored_positions() {
     let asset = assets().iter().find(|a| a.id == "lsp-straight").unwrap();
     let shapes = prepared_shapes(asset, asset.size);
     let floor = &shapes.iter().find(|(role, _)| role == "floor").unwrap().1;
     let walls = &shapes.iter().find(|(role, _)| role == "walls").unwrap().1;
     for x in [-2.2, 0.0, 2.2] {
         let ray = Ray::new(point![x, 2.0, -3.6], vector![0.0, -1.0, 0.0]);
         let distance = floor.cast_local_ray(&ray, 4.0, true).unwrap();
         assert!((2.0 - distance).abs() < 0.01, "continuous deck at local zero");
     }
     let guard = Ray::new(point![0.0, 0.8, -3.6], vector![1.0, 0.0, 0.0]);
     assert!(walls.cast_local_ray(&guard, 3.2, true).is_some(), "rail guards the deck edge");
     let mut layout = fixture();
     layout.objects.truncate(1);
     let object = &mut layout.objects[0];
     object.piece = "prefab-lsp-straight".into();
     object.model.as_mut().unwrap().asset = asset.id.clone();
     object.model.as_mut().unwrap().source_sha256 = asset.lods[0].sha256.clone();
     object.model.as_mut().unwrap().visible.walls = false;
     object.model.as_mut().unwrap().visible.roof = false;
     object.size = asset.size;
     object.position = [10.0, 3.0, 20.0];
     object.yaw = 90.0;
     layout.validate("workshop_yard").unwrap();
     assert!((height(&spawn(&layout), 6.4, 20.0).unwrap() - 3.0).abs() < 0.01);
 }

 #[test]
 fn landing_stage_catalog_cooks_every_measured_collision_role() {
     let mut count = 0;
     for asset in assets().iter().filter(|a| a.id.starts_with("lsp-")) {
         let shapes = prepared_shapes(asset, asset.size);
         assert_eq!(shapes.len(), asset.colliders.len(), "{}", asset.id);
         assert!(shapes.iter().all(|(_,shape)| shape.as_trimesh().is_some()));
         count += 1;
     }
     assert!(count >= 30);
 }

 #[test]
 fn measured_transport_assets_cook_and_preserve_both_crossing_levels() {
     let kit: Vec<_> = assets().iter().filter(|a| a.id.starts_with("wb-")).collect();
     assert_eq!(kit.len(), 145);
     for asset in kit {
         let shapes = prepared_shapes(asset, asset.size);
         assert_eq!(shapes.len(), asset.colliders.len());
         if asset.id == "wb-bridgeset-underpath03" {
             let floor = &shapes.iter().find(|(role, _)| role == "floor").unwrap().1;
             for (y, expected) in [(15.0, 6.422), (4.0, 0.2)] {
                 let ray = Ray::new(point![0.0, y, 0.0], vector![0.0, -1.0, 0.0]);
                 let t = floor.cast_local_ray(&ray, 16.0, true).unwrap();
                 assert!((y - t - expected).abs() < 0.01);
             }
         }
     }
 }

 #[test]
 fn gray_house_bed_rotates_after_layout_reload() {
     let mut layout = fixture();
     layout.objects.truncate(1);
     let item = &mut layout.objects[0];
     let model = item.model.as_mut().unwrap();
     model.asset = "gray-house-bed".into();
     model.source_sha256 = "8e3afa955dce0afc70609ca44417d3aa5acfd14cb5afb62359472a6504cca09b".into();
     item.size = [2.18, 0.9, 2.3];
     item.position = [4.0, 0.0, 2.0];
     item.yaw = 90.0;
     let saved = serde_json::to_vec(&layout).unwrap();
     let restored: AuthoredLayout = serde_json::from_slice(&saved).unwrap();
     let colliders = spawn(&restored);
     assert!((height(&colliders, 5.05, 2.0).unwrap() - 0.5538).abs() < 0.001);
     assert!(height(&colliders, 4.0, 3.05).is_none());
 }

 #[test]
 fn gray_house_fixtures_cook_and_reload_independently() {
     let mut count = 0;
     for asset in assets().iter().filter(|a| a.id.starts_with("gray-house-")) {
         let mut layout = fixture();
         layout.objects.truncate(1);
         let item = &mut layout.objects[0];
         let model = item.model.as_mut().unwrap();
         model.asset = asset.id.clone();
         model.source_sha256 = asset.lods[0].sha256.clone();
         model.validate().unwrap();
         item.size = asset.size;
         item.yaw = 90.0;
         let data = serde_json::to_vec(&layout).unwrap();
         let restored: AuthoredLayout = serde_json::from_slice(&data).unwrap();
         assert!(!spawn(&restored).is_empty(), "{}", asset.id);
         count += 1;
     }
     assert_eq!(count, 9);
 }

 #[test]
 fn garage_workshop_cooks_all_authored_proxies_at_the_pinned_bundle_revision() {
     let document: serde_json::Value = serde_json::from_str(include_str!(
         "../assets/models/garage-workshop.json")).unwrap();
     let release: serde_json::Value = serde_json::from_str(include_str!(
         "../../../frontend/scripts/staging-garage-workshop-models.json")).unwrap();
     let records = document["assets"].as_array().unwrap();
     assert_eq!(records.len(), 19);
     for record in records {
         let id = record["id"].as_str().unwrap();
         let asset = assets().iter().find(|asset| asset.id == id).expect("shared workshop registration");
         assert_eq!(record["collision_kind"], "authored-proxy");
         let url = record["lods"][0]["url"].as_str().unwrap();
         assert_eq!(record["lods"][0]["sha256"], release[url]["sha256"]);
         assert_eq!(record["source_bytes"], release[url]["size"]);
         let shapes = prepared_shapes(asset, asset.size);
         assert_eq!(shapes.len(), 1);
         assert_eq!(shapes[0].0, "walls");
         assert!(shapes[0].1.as_trimesh().is_some());
         assert_eq!(asset.colliders[0].indices.len(), 12);
         let down = Ray::new(point![0., asset.size[1] + 1., 0.], -Vector::y());
         let hit = shapes[0].1.cast_local_ray(&down, 2., true).unwrap();
         assert!((hit - 1.).abs() < 0.0001, "{} top contact", asset.id);
     }
 }

 #[test]
 fn garage_workshop_saved_proxies_follow_rotation_scale_and_masks() {
     for asset in assets().iter().filter(|asset| asset.id.starts_with("garage-workshop-")) {
         let mut layout = fixture();
         layout.objects.truncate(1);
         let object = &mut layout.objects[0];
         object.id = format!("{}-copy", asset.id);
         object.piece = format!("prefab-{}", asset.id);
         object.position = [8., 2., -6.];
         object.size = [asset.size[0] * 1.5, asset.size[1] * 1.25, asset.size[2] * 0.75];
         object.yaw = 90.;
         let model = object.model.as_mut().unwrap();
         model.asset = asset.id.clone();
         model.source_sha256 = asset.lods[0].sha256.clone();
         layout.validate("workshop_yard").unwrap();
         let restored: AuthoredLayout = serde_json::from_slice(&serde_json::to_vec(&layout).unwrap()).unwrap();
         let object = &restored.objects[0];
         let colliders = spawn(&restored);
         assert_eq!(colliders.len(), 1);
         assert!((height(&colliders, 8., -6.).unwrap() - (2. + object.size[1])).abs() < 0.0001);
         assert!(height(&colliders, 8., -6. + object.size[0] * 0.49).is_some());
         assert!(height(&colliders, 8., -6. + object.size[0] * 0.51).is_none());
         assert!(height(&colliders, 8. + object.size[2] * 0.51, -6.).is_none());
         assert!(height(&colliders, 0., 0.).is_none());
         let mut disabled = restored.clone();
         disabled.objects[0].model.as_mut().unwrap().collision.walls = false;
         assert!(spawn(&disabled).is_empty());
         disabled.objects[0].model.as_mut().unwrap().source_sha256 = "stale".into();
         assert!(disabled.validate("workshop_yard").is_err());
     }
 }

 #[test]
 fn modern_house_16_furnished_loft_walk_and_return() {
     use rapier3d::control::KinematicCharacterController;
     let catalog: serde_json::Value = serde_json::from_str(include_str!(
         "../assets/models/modern-house-16.json")).unwrap();
     let mut bodies = RigidBodySet::new();
     let mut colliders = ColliderSet::new();
     let mut doors = 0;
     for placed in catalog["placements"].as_array().unwrap() {
         let id = placed["asset"].as_str().unwrap();
         let asset = assets().iter().find(|asset| asset.id == id).unwrap();
         let item: LayoutObject = serde_json::from_value(serde_json::json!({
             "id": placed["id"], "name": id, "piece": format!("prefab-{id}"),
             "position": placed["position"], "yaw": placed["yaw"], "size": asset.size,
             "color": "#888888", "locked": false, "solid": true, "parts": [],
             "model": {"asset": id, "source_sha256": asset.lods[0].sha256,
                 "visible": {"floor": true, "walls": true, "roof": true, "details": true},
                 "collision": {"floor": true, "walls": true, "roof": true}}
         })).unwrap();
         let model = item.model.as_ref().unwrap();
         model.validate().unwrap();
         model.spawn(&item, &mut bodies, &mut colliders, [0.; 3], InteractionGroups::all()).unwrap();
         if item.yaw != 0.0 { doors += 1; }
     }
     assert_eq!(doors, 4);
     assert_eq!(bodies.len(), 13);
     // A level lot supports the street approach and rear patio.
     colliders.insert(ColliderBuilder::cuboid(10., 0.1, 10.).translation(vector![0., -0.102, 0.]));
     let mut queries = QueryPipeline::new();
     queries.update(&colliders);
     let controller = KinematicCharacterController::default();
     assert!(controller.autostep.is_none());
     let shape = Capsule::new_y(0.52, 0.29);
     let dt = crate::physics::SIMULATION_DT;
     let mut feet = vector![0.59_f32, 0.04, 6.6];
     let mut vertical = 0_f32;
     let entry = vector![0.59, 0., 4.98];
     let kitchen = vector![-0.37, 0., 4.98];
     let hall = vector![-0.37, 0., 0.37];
     let lounge = vector![0.11, 0., 0.12];
     let passage = vector![0.11, 0., -2.37];
     let landing = vector![0.59, 3., 0.25];
     let bedroom = vector![-0.79, 3., 0.25];
     for target in [entry, kitchen, hall, lounge, passage, vector![0.38, 0., -2.96],
         passage, lounge, hall, kitchen, entry, landing, bedroom, vector![-0.79, 3., 1.40],
         bedroom, landing, entry, vector![0.59, 0., 6.60]] {
         let mut arrived = false;
         for _ in 0..(9.0 / dt) as usize {
             let delta = vector![target.x - feet.x, 0., target.z - feet.z];
             let dist = delta.norm();
             let travel = delta / dist.max(0.0001) * (2.45 * dt).min(dist);
             vertical = (vertical - 14.5 * dt).max(-24.);
             let movement = controller.move_shape(dt, &bodies, &colliders, &queries, &shape,
                 &Isometry::translation(feet.x, feet.y + 0.81, feet.z),
                 vector![travel.x, vertical * dt, travel.z], QueryFilter::default(), |_| {});
             feet += movement.translation;
             if movement.grounded && vertical < 0. { vertical = 0.; }
             if dist < 0.035 && (feet.y - target.y).abs() < 0.06 && movement.grounded {
                 arrived = true;
                 break;
             }
         }
         assert!(arrived, "blocked at {feet:?} going to {target:?}");
     }
 }

 fn loft_fixture() -> (RigidBodySet, ColliderSet) {
     let layout: serde_json::Value = serde_json::from_str(include_str!(
         "../../../frontend/src/worldBuilder/generation/loftInterior13Layout.json")).unwrap();
     let mut bodies = RigidBodySet::new();
     let mut colliders = ColliderSet::new();
     for placed in layout["placements"].as_array().unwrap() {
         let id = placed["asset"].as_str().unwrap();
         let asset = assets().iter().find(|asset| asset.id == id).expect("registered loft asset");
         let item: LayoutObject = serde_json::from_value(serde_json::json!({
             "id": placed["id"], "name": id, "piece": format!("prefab-{id}"),
             "position": placed["position"], "yaw": placed["yaw"], "size": asset.size,
             "color": "#888888", "locked": false, "solid": !asset.colliders.is_empty(), "parts": [],
             "model": {"asset": id, "source_sha256": asset.lods[0].sha256,
                 "visible": {"floor": true, "walls": true, "roof": true, "details": true},
                 "collision": {"floor": true, "walls": true, "roof": true}}
         })).unwrap();
         let model = item.model.as_ref().unwrap();
         model.validate().unwrap();
         model.spawn(&item, &mut bodies, &mut colliders, [0.; 3], InteractionGroups::all());
     }
     (bodies, colliders)
 }

 #[test]
 fn loft_catalog_cooks_and_preserves_entry_floor_and_mezzanine() {
     use rapier3d::parry::query::ShapeCastOptions;
     let source: ModelCatalog = serde_json::from_str(include_str!("../assets/models/loft-interior-13.json")).unwrap();
     for expected in source.assets {
         let asset = assets().iter().find(|asset| asset.id == expected.id).expect("registered loft catalog entry");
         assert_eq!(asset.lods[0].sha256, expected.lods[0].sha256);
         let shapes = prepared_shapes(asset, asset.size);
         assert_eq!(shapes.len(), asset.colliders.len());
         assert!(shapes.iter().all(|(_, shape)| shape.as_trimesh().is_some()));
     }
     let (bodies, colliders) = loft_fixture();
     let mut queries = QueryPipeline::new();
     queries.update(&colliders);
     let filter = QueryFilter::default().exclude_sensors();
     let walker = Capsule::new_y(0.52, 0.29);
     let entry = |x| queries.cast_shape(&bodies, &colliders,
         &Isometry::translation(x, 0.84, -13.2), &vector![0., 0., 1.], &walker,
         ShapeCastOptions { max_time_of_impact: 1.7, stop_at_penetration: true, ..Default::default() }, filter);
     assert!(entry(0.).is_none(), "the measured front doorway must clear the real walking capsule");
     assert!(entry(1.2).is_some(), "the wall beside the new doorway must remain solid");
     for (x, z, from_y, expected) in [(0., -10., 1., 0.), (-3.886, 2.6, 4.5, 1.6098), (-2.5, 6.25, 4.5, 3.29979)] {
         let (_, hit) = queries.cast_ray_and_get_normal(&bodies, &colliders,
             &Ray::new(point![x, from_y, z], -Vector::y()), 5., true, filter).expect("loft floor support");
         assert!((from_y - hit.time_of_impact - expected).abs() < 0.015,
             "wrong floor or stair support at {x},{z}");
         assert!(hit.normal.y > 0.8, "support must face upward");
     }
 }

 #[test]
 fn loft_native_walker_reaches_mezzanine_and_returns_without_autostep() {
     use rapier3d::control::KinematicCharacterController;
     let (bodies, colliders) = loft_fixture();
     let mut queries = QueryPipeline::new();
     queries.update(&colliders);
     let controller = KinematicCharacterController::default();
     assert!(controller.autostep.is_none());
     let shape = Capsule::new_y(0.52, 0.29);
     let dt = crate::physics::SIMULATION_DT;
     let step = |feet: &mut Vector<f32>, vertical: &mut f32, x: f32, z: f32| {
         *vertical = (*vertical - 14.5 * dt).max(-24.0);
         let movement = controller.move_shape(dt, &bodies, &colliders, &queries, &shape,
             &Isometry::translation(feet.x, feet.y + 0.81, feet.z), vector![x, *vertical * dt, z],
             QueryFilter::default().exclude_sensors(), |_| {});
         *feet += movement.translation;
         if movement.grounded && *vertical < 0.0 { *vertical = 0.0; }
         movement.grounded
     };
     let mut feet = vector![0., 0.04, -12.];
     let mut vertical = 0.0;
     for _ in 0..24 { step(&mut feet, &mut vertical, 0., 0.); }
     // A continuous furnished-room route, ascent, landing turn and return. The
     // world has all exported wall/rail/roof/furniture shapes and no extra floor.
     for target in [vector![0., 0., -7.], vector![-3.886, 0., -7.], vector![-3.886, 0., 0.1],
         vector![-3.886, 3.29979, 6.25], vector![-2.5, 3.29979, 6.25],
         vector![-3.886, 3.29979, 6.25], vector![-3.886, 0., -0.1]] {
         let span = (target.x - feet.x).hypot(target.z - feet.z);
         let frames = ((span / 2.45 + 2.) / dt * 2.).ceil() as usize;
         let mut reached = false;
         for _ in 0..frames {
             let delta = vector![target.x - feet.x, 0., target.z - feet.z];
             let distance = delta.norm();
             if distance < 0.035 { reached = true; break; }
             let travel = delta / distance * (2.45 * dt).min(distance);
             step(&mut feet, &mut vertical, travel.x, travel.z);
             assert!(feet.y > -0.05 && feet.y < 3.4, "walker lost the authored floor at {feet:?}");
         }
         assert!(reached, "native walker stopped at {feet:?} before {target:?}");
         let mut grounded = false;
         for _ in 0..12 { grounded = step(&mut feet, &mut vertical, 0., 0.); }
         assert!(grounded, "native walker lost support at {feet:?}");
         assert!((feet.y - target.y).abs() < 0.06, "native walker reached the wrong floor at {feet:?}");
     }
 }
}
