//! Harbor variants are selected once per new lobby. Discovery belongs to its runtime.
use crate::{physics::PhysicsWorld, state::SharedGameState, spawn::Team};
use std::{collections::HashMap, sync::LazyLock};

use crate::world::authored_layout::PartShape;
use crate::world::block_colliders::{BlockColliderFile, MapLayout};
use rapier3d::prelude::Vector;
use avenlab_physics::watercraft::WaterSample;

#[derive(serde::Deserialize)]
struct Swell {
    kx: f32,
    kz: f32,
    amplitude: f32,
    cycles: u32,
    phase: f32,
}

// Wave vectors are in radians/metre. Whole cycles per four minutes keep
// the shader and server phases continuous across the clock wrap.
static SWELLS: LazyLock<Vec<Swell>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("assets/harbor-waves.json"))
        .expect("invalid Harbor swell profile")
});

fn coastal_swell(x: f32, z: f32, seconds: f64) -> (f32, f32) {
    let t = seconds.rem_euclid(240.0) as f32;
    let mut height = 0.0;
    let mut vertical_speed = 0.0;
    for wave in SWELLS.iter() {
        let omega = std::f32::consts::TAU * wave.cycles as f32 / 240.0;
        let (sin, cos) = (x * wave.kx + z * wave.kz + wave.phase - t * omega).sin_cos();
        height += wave.amplitude * sin;
        vertical_speed -= wave.amplitude * omega * cos;
    }
    let weather = crate::weather::at(seconds, x, z);
    // The changing swell envelope also contributes to vertical water velocity.
    (
        height * weather.swell,
        vertical_speed * weather.swell + height * weather.swell_rate,
    )
}

struct Footprint {
    center: [f32; 2],
    half: [f32; 2],
    sin: f32,
    cos: f32,
}

impl Footprint {
    fn local_x(&self, x: f32, z: f32) -> Option<f32> {
        let dx = x - self.center[0];
        let dz = z - self.center[1];
        let local_x = self.cos * dx - self.sin * dz;
        let local_z = self.sin * dx + self.cos * dz;
        (local_x.abs() <= self.half[0] && local_z.abs() <= self.half[1]).then_some(local_x)
    }
}

struct WaterTile {
    footprint: Footprint,
    surface: f32,
    coastal: bool,
}

struct RoadSlab {
    sealed_shore_portal: bool,
    footprint: Footprint,
    level: f32,
    grade: f32,
}

impl RoadSlab {
    fn height(&self, x: f32, z: f32) -> Option<f32> {
        Some(self.level + self.grade * self.footprint.local_x(x, z)?)
    }
}

pub(crate) struct Coast {
    tiles: Vec<WaterTile>,
    roads: Vec<RoadSlab>,
    roofs: Vec<RoadSlab>,
    min: [f32; 2],
    max: [f32; 2],
    low_level: f32,
}

impl Coast {
    /// Return the actual painted-water level; an inland road or missing
    /// water tile must never magically support a naval hull.
    fn tile_at(&self, x: f32, z: f32) -> Option<&WaterTile> {
        self.tiles.iter().find(|tile| tile.footprint.local_x(x, z).is_some())
    }

    /// Authored mean level for placement, clearance and revival checks.
    pub fn water_surface_at(&self, x: f32, z: f32) -> Option<f32> {
        self.tile_at(x, z).map(|tile| tile.surface)
    }

    pub(crate) fn sample_water(&self, x: f32, z: f32, seconds: f64) -> Option<WaterSample> {
        let tile = self.tile_at(x, z)?;
        let (displacement, speed) = if tile.coastal {
            coastal_swell(x, z, seconds)
        } else {
            (0.0, 0.0)
        };
        Some(WaterSample {
            height: tile.surface + displacement,
            velocity: Vector::y() * speed,
        })
    }

    pub fn from_map(map: &BlockColliderFile) -> Option<Self> {
        let layout = map.authored_layout.as_ref().filter(|layout| !layout.repeat)?;
        let MapLayout::FixedGrid { origin, size } = map.layout else { return None };
        let mut coast = Self {
            tiles: Vec::new(), roads: Vec::new(), roofs: Vec::new(),
            min: [0.; 2], max: [0.; 2], low_level: f32::INFINITY,
        };
        for axis in 0..2 {
            coast.min[axis] = (origin[axis] as f32 - 0.5) * map.cell[axis];
            coast.max[axis] = (origin[axis] as f32 + size[axis] as f32 - 0.5) * map.cell[axis];
        }
        for object in &layout.objects {
            let x = origin[0] as f32 * map.cell[0] + object.position[0];
            let z = origin[1] as f32 * map.cell[1] + object.position[2];
            let (sin, cos) = object.yaw.to_radians().sin_cos();
            let hx = object.size[0] * 0.5;
            let hz = object.size[2] * 0.5;
            // Outboard docks and carriers can lie beyond the original city grid.
            let extent = [hx * cos.abs() + hz * sin.abs(), hx * sin.abs() + hz * cos.abs()];
            for (axis, center) in [x, z].into_iter().enumerate() {
                coast.min[axis] = coast.min[axis].min(center - extent[axis]);
                coast.max[axis] = coast.max[axis].max(center + extent[axis]);
            }
            if matches!(object.piece.as_str(), "coastal-water-visual" | "excavated-water") {
                let surface = object.position[1] + object.size[1];
                // A raised canal must not kill vehicles on lower dry roads.
                // Keep the old coastal fall plane only for sea-level tiles.
                if object.piece == "coastal-water-visual" {
                    coast.low_level = coast.low_level.min(surface);
                }
                coast.tiles.push(WaterTile {
                    footprint: Footprint { center: [x, z], half: [hx, hz], sin, cos },
                    surface,
                    coastal: object.piece == "coastal-water-visual",
                });
            }
            // The first box is the structural slab. Detail strips, paint and
            // breakable scenery must never carve a hole in the water hazard.
            let (slabs, face) = match object.piece.as_str() {
                "excavated-road" => (&mut coast.roads, 0.5),
                "excavated-tunnel-roof" => (&mut coast.roofs, -0.5),
                _ => continue,
            };
            if !object.solid || object.destruction.as_ref().is_some_and(|d| d.enabled) { continue; }
            let Some(part) = object.parts.first() else { continue };
            if !part.solid || !matches!(part.shape, PartShape::Box) { continue; }
            let dx = part.position[0] * object.size[0];
            let dz = part.position[2] * object.size[2];
            let width = part.size[0] * object.size[0];
            slabs.push(RoadSlab {
                // These built-in bores are closed by continuous solid walls
                // while their sloping roof passes through mean water level.
                sealed_shore_portal: object.id.starts_with("south-bay-tube-roof-")
                    || object.id.starts_with("south-bay-glass-run-roof-"),
                footprint: Footprint {
                    center: [x + cos * dx + sin * dz, z - sin * dx + cos * dz],
                    half: [width * 0.5, part.size[2] * object.size[2] * 0.5],
                    sin, cos,
                },
                level: object.position[1] + (part.position[1] + face * part.size[1]) * object.size[1],
                grade: part.rise.unwrap_or_default() * object.size[1] / width,
            });
        }
        if coast.low_level == f32::INFINITY {
            coast.low_level = layout.objects.iter().filter(|o| o.solid)
                .flat_map(|o| o.parts.iter().filter(|p| p.solid).map(move |p|
                    o.position[1] + (p.position[1] - p.size[1] * 0.5) * o.size[1]))
                .fold(0.0_f32, f32::min) - 20.0;
        }
        (!coast.tiles.is_empty()).then_some(coast)
    }

    // Match cameraWater. Allow minor tire penetration at a grade
    // transition and bound the vertical search to the editor's 24 m clearance.
    fn above_road(&self, x: f32, y: f32, z: f32) -> bool {
        self.roads.iter().any(|road| road.height(x, z)
            .is_some_and(|floor| (-0.35..=24.0).contains(&(y - floor))))
    }

    fn in_tunnel(&self, x: f32, y: f32, z: f32, surface: f32) -> bool {
        self.roofs.iter().any(|roof| roof.height(x, z)
            .is_some_and(|ceiling| y < ceiling && (ceiling < surface || roof.sealed_shore_portal)))
            && self.above_road(x, y, z)
    }

    pub(crate) fn dry_contact(&self, x: f32, y: f32, z: f32) -> bool {
        self.water_surface_at(x, z).is_none_or(|surface|
            y >= surface || self.in_tunnel(x, y, z, surface))
    }

    pub fn hazard(&self, position: &Vector<f32>, chassis_bottom: f32) -> Option<&'static str> {
        if position.x < self.min[0] || position.x > self.max[0]
            || position.z < self.min[1] || position.z > self.max[1] {
            return Some("out_of_bounds");
        }
        let (x, y, z) = (position.x, position.y, position.z);
        for water in &self.tiles {
            if chassis_bottom <= water.surface && water.footprint.local_x(x, z).is_some()
                && !self.in_tunnel(x, y, z, water.surface) {
                return Some("water");
            }
        }
        // Approaches on dry land can descend below the coastal fall plane.
        (y < self.low_level - 2. && !self.above_road(x, y, z)).then_some("out_of_bounds")
    }
}
pub const VARIANTS: [&str; 3] = ["harbor_canal_red","harbor_canal_blue","harbor_canal_fleet"];
/// Only explicitly installed, server-validated CTF environments enter the
/// Quickplay rotation. A deleted map disappears without editing this list.
pub fn quickplay_maps()->Vec<String> {
    crate::social::model::available_quickplay_maps()
}
pub fn queue_map(world:usize)->Option<String> {
    let choices=quickplay_maps();
    (!choices.is_empty()).then(||choices[world%choices.len()].clone())
}
/// Assign four reserved service lots per bank from the world seed. All peers,
/// including replacements, receive the same resulting authored map.
pub fn place_services(world:usize,file:&mut crate::world::block_colliders::BlockColliderFile){
    let Some(layout)=file.authored_layout.as_mut() else{return};
    let mut state=(world as u32).wrapping_mul(2654435761);
    for side in [-1.0_f32,1.0]{
        let mut lots=[-145.,-40.,40.,145.];
        for i in (1..lots.len()).rev(){
            state=state.wrapping_mul(1664525).wrapping_add(1013904223);
            lots.swap(i,((u64::from(state)*(i as u64+1))>>32) as usize);
        }
        for (site,z) in layout.objects.iter_mut().filter(|o|
            o.position[0].signum()==side && !o.id.starts_with("home-gas-") && matches!(o.piece.as_str(),"fuel-station"|"repair-shop")).zip(lots){
            site.position[2]=z;
        }
    }
}
// Raised leaves clear ship masts instead of hovering only 30 degrees above water.
pub const RAMP_ANGLE: f32 = 70.0 * std::f32::consts::PI / 180.0;
pub const TRAVEL_TICKS: u64 = 240; // four seconds at 60 Hz
pub const BRIDGE_HOLD_TICKS: u64 = 360; // six more seconds for ship passage

#[derive(Clone, Debug, Default, serde::Serialize)]
pub struct BridgeMotion {
    pub start_tick: u64,
    pub start_angle: f32,
    pub target_angle: f32,
    pub next_available_tick: u64,
    pub broken: Option<String>,
}
impl BridgeMotion {
    pub fn angle(&self,tick:u64)->f32 {
        let travel=tick.saturating_sub(self.start_tick) as f32 * RAMP_ANGLE / TRAVEL_TICKS as f32;
        self.start_angle + (self.target_angle-self.start_angle).clamp(-travel,travel)
    }
    pub fn select(&mut self,tick:u64,target:f32) {
        if self.target_angle==target {return;}
        self.start_angle=self.angle(tick);self.start_tick=tick;self.target_angle=target;
    }
    pub fn request(&mut self,tick:u64,target:f32)->Result<(),String>{
        if self.target_angle==target{return Ok(());}
        if tick<self.next_available_tick {
            return Err(format!("Bridge locked for {} more seconds while ships pass.",
                (self.next_available_tick-tick).div_ceil(60)));
        }
        self.select(tick,target);
        self.next_available_tick=tick+TRAVEL_TICKS+BRIDGE_HOLD_TICKS;
        Ok(())
    }
}
pub fn lift_angle(tick:u64)->f32 {
    (std::f32::consts::TAU * (tick%1200) as f32/1200.).sin().max(0.).powi(2)*RAMP_ANGLE
}
fn cell(x:f32,z:f32)->u64 {
    let col=((x+400.)/100.).floor() as i32;
    let row=((z+400.)/100.).floor() as i32;
    if (0..8).contains(&col) && (0..8).contains(&row) {1u64 << (row*8+col)} else {0}
}
fn team_index(team:Team)->usize { if team==Team::Red {0} else {1} }
#[derive(Default)]
pub struct HarborIntel { seen:[u64;2], delivered:HashMap<String,(usize,u64)> }
impl HarborIntel {
    pub fn forget_connection(&mut self,id:&str){self.delivered.remove(id);}
    pub fn tick(&mut self,game:&SharedGameState,physics:&PhysicsWorld) {
        let Some(map)=physics.active_map_id() else{return};
        if !VARIANTS.contains(&map) || game.tick%15!=0 { return; }
        for (id,vehicle) in &physics.vehicles {
            let Some(entity)=game.entities.get(id) else{continue};
            if !game.clients.contains_key(id) || physics.is_defeated(id){continue;}
            let p=physics.bodies[vehicle.body].translation();
            if p.y > -5. {self.seen[team_index(entity.team)]|=cell(p.x,p.z);}
        }
        self.delivered.retain(|id,_|game.clients.contains_key(id));
        for (id,tx) in &game.clients {
            let Some(entity)=game.entities.get(id) else{continue};
            let index=team_index(entity.team);let mask=self.seen[index];
            if self.delivered.get(id)==Some(&(index,mask)){continue;}
            let packet=serde_json::json!({"type":"sector_chart","world_id":game.room_id,"map":map,
                "team":entity.team.as_str(),"sectors":format!("{mask:016x}")});
            if tx.send(packet.to_string()).is_ok(){self.delivered.insert(id.clone(),(index,mask));}
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::world_sessions::WorldRuntime;
    use rapier3d::prelude::*;
    #[test]
    fn coastal_wave_phase_matches_rendering_and_wraps_without_a_jump() {
        let map: BlockColliderFile =
            serde_json::from_str(include_str!("assets/blocks/harbor_loop_colliders.json")).unwrap();
        let coast = Coast::from_map(&map).unwrap();
        let sample = |t| coast.sample_water(420., -420., t).unwrap();
        let now = sample(17.0);
        assert!((now.height + 8.124128).abs() < 0.0001);
        assert!((sample(257.0).height - now.height).abs() < 0.0001);
        let derivative = (sample(17.01).height - sample(16.99).height) / 0.02;
        assert!((derivative - now.velocity.y).abs() < 0.001);
        assert!((sample(239.999).height - sample(240.001).height).abs() < 0.002);
        for t in [55., 115., 140., 175.] {
            let dy = (sample(t + 0.01).height - sample(t - 0.01).height) / 0.02;
            assert!((dy - sample(t).velocity.y).abs() < 0.002);
        }
        assert!((sample(140.).height + 8.0).abs() < 1.29);
        let left = coast.sample_water(511.999, -420., 17.).unwrap();
        let right = coast.sample_water(512.001, -420., 17.).unwrap();
        assert!((left.height - right.height).abs() < 0.001);
        assert!(coast.sample_water(1600., 0., 17.).is_none());
    }

    #[test]
    fn harbor_exchange_water_is_local_and_does_not_flood_lower_dry_roads() {
        let mut map: BlockColliderFile = serde_json::from_str(include_str!("assets/blocks/harbor_exchange_colliders.json")).unwrap();
        let coast = Coast::from_map(&map).unwrap();
        assert_eq!(coast.water_surface_at(0., 60.), Some(-2.));
        let canal = coast.sample_water(0., 60., 17.0).unwrap();
        assert_eq!(canal.height, -2.0);
        assert_eq!(canal.velocity, Vector::zeros());
        assert_eq!(coast.water_surface_at(62., 60.), None);
        assert_eq!(coast.hazard(&vector![62., 0., 60.], -0.1), None);
        assert_eq!(coast.hazard(&vector![0., -3., 60.], -4.), Some("water"));
        for o in &mut map.authored_layout.as_mut().unwrap().objects {
            if o.piece == "excavated-water" { o.position[1] += 30.; }
        }
        let raised = Coast::from_map(&map).unwrap();
        assert_eq!(raised.water_surface_at(0., 60.), Some(28.));
        assert_eq!(raised.hazard(&vector![62., 0., 60.], -0.1), None);
    }
    #[test]
    fn south_bay_sealed_bores_keep_the_installed_car_dry_and_water_above() {
        let map: BlockColliderFile = serde_json::from_str(include_str!("assets/blocks/binational_practice_colliders.json")).unwrap();
        let coast = Coast::from_map(&map).unwrap();
        let objects = &map.authored_layout.as_ref().unwrap().objects;
        let mut submerged = 0;
        for road in objects.iter().filter(|o| o.id.starts_with("south-bay-tube-road-")
            || o.id.starts_with("south-bay-glass-run-road-")) {
            let [x, base, z] = road.position;
            let floor = base + (road.parts[0].position[1] + road.parts[0].size[1] / 2.) * road.size[1];
            assert!(coast.dry_contact(x, floor + 0.18, z), "wet wheels on {}", road.id);
            assert_eq!(coast.hazard(&vector![x, floor + 1., z], floor + 0.18), None);
            if floor < -7. && coast.water_surface_at(x, z).is_some() {
                submerged += 1;
                // The surface water and vessels above this deeply submerged roof still use sea level.
                assert!(!coast.dry_contact(x, -0.25, z), "missing water above {}", road.id);
            }
        }
        assert!(submerged > 14);
    }

    #[test]
    fn coastal_tunnel_is_dry_only_between_its_graded_floor_and_ceiling() {
        let mut map: BlockColliderFile = serde_json::from_str(
            include_str!("assets/blocks/harbor_exchange_colliders.json")
        ).unwrap();
        map.layout = MapLayout::FixedGrid { origin: [1, -1], size: [1, 1] };
        map.cell = [200., 200.];
        let objects = &mut map.authored_layout.as_mut().unwrap().objects;
        let mut slab = objects[0].clone();
        slab.solid = true;
        slab.destruction = None;
        slab.yaw = -90.;
        slab.size = [80., 2., 10.];
        slab.parts = serde_json::from_value(serde_json::json!([{
            "shape": "box", "position": [0, 0.125, 0], "size": [1, 0.25, 1], "rise": 4
        }])).unwrap();
        let mut sea = slab.clone();
        sea.piece = "coastal-water-visual".into();
        sea.position = [0., -12., 0.];
        sea.size = [120., 4., 48.];
        sea.yaw = 0.;
        sea.solid = false;
        let mut road = slab.clone();
        road.piece = "excavated-road".into();
        road.position = [0., -24.5, 0.];
        slab.piece = "excavated-tunnel-roof".into();
        slab.position = [0., -18., 0.];
        *objects = vec![sea, road, slab];

        let coast = Coast::from_map(&map).unwrap();
        // After grid translation and yaw the road rises along world Z.
        // At z=-180 the floor is -22, ceiling -16 and sea level -8.
        let hazard = |x, y, z| coast.hazard(&vector![x, y, z], y - 0.5);
        assert_eq!(hazard(200., -17., -180.), None);
        assert_eq!(hazard(200., -17., -220.), Some("water"));
        assert_eq!(hazard(206., -21., -180.), Some("water"));
        assert_eq!(hazard(200., -23., -180.), Some("water"));
        assert_eq!(hazard(200., -9., -180.), Some("water"));
        assert!(coast.dry_contact(200., -22., -180.));
        assert!(!coast.dry_contact(200., -12., -180.));
        assert_eq!(coast.water_surface_at(200., -180.), Some(-8.));
        assert!(coast.sample_water(200., -180., 12.).unwrap().height > -10.);
        // The open approach is below the ocean fall plane on dry land.
        assert_eq!(hazard(200., -20., -170.), None);
        assert_eq!(hazard(206., -20., -170.), Some("out_of_bounds"));
        assert_eq!(hazard(200., -24., -170.), Some("out_of_bounds"));

        for missing in [1, 2] {
            map.authored_layout.as_mut().unwrap().objects[missing].solid = false;
            let open = Coast::from_map(&map).unwrap();
            assert_eq!(open.hazard(&vector![200., -17., -180.], -17.5), Some("water"));
            map.authored_layout.as_mut().unwrap().objects[missing].solid = true;
        }
    }

    #[test]
    fn bridge_lever_requires_a_safe_ship_passage_window(){
        let mut bridge=BridgeMotion::default();
        bridge.request(0,RAMP_ANGLE).unwrap();
        assert_eq!(bridge.next_available_tick,600);
        assert!(bridge.request(500,0.).is_err());
        bridge.request(600,0.).unwrap();
        assert_eq!(bridge.next_available_tick,1200);
    }
    fn support(w:&PhysicsWorld,x:f32,z:f32)->Option<f32>{
        let ray=Ray::new(point![x,50.,z],-Vector::y());
        w.colliders.iter().filter(|(_,c)|c.is_enabled()).filter_map(|(_,c)|
            c.shape().cast_ray(c.position(),&ray,200.,true)).min_by(f32::total_cmp).map(|t|50.-t)
    }
    #[test]
    fn viaduct_deck_carries_load_above_the_open_canal(){
        let w=PhysicsWorld::for_harbor_room(2,VARIANTS[2]).unwrap();
        let map=w.map_snapshot().unwrap();
        let objects=&map.authored_layout.as_ref().unwrap().objects;
        let span=objects.iter().find(|o|o.id=="viaduct-span").unwrap();
        let [x,y,z]=span.position;
        // Probe both sides of the two GLB seams; the middle span retains its
        // measured collision surface and never inserts a box across the channel.
        for dx in [-0.18,0.18,30.,71.82,72.18] {
            let height=support(&w,x+dx,z).unwrap();
            assert!((height-y).abs()<0.18,"deck at {dx}: {height}");
        }
        let hull=Ray::new(point![-2.,0.,z-5.],Vector::z());
        assert!(!w.colliders.iter().any(|(_,c)|c.shape().cast_ray(c.position(),&hull,10.,true).is_some()));
    }

    #[test]
    fn drawbridge_rails_follow_each_leaf_through_the_lift() {
        let mut world = PhysicsWorld::for_harbor_room(2, VARIANTS[2]).unwrap();
        let map = world.map_snapshot().unwrap();
        let layout = map.authored_layout.as_ref().unwrap();
        let leaves: Vec<_> = layout.objects.iter().enumerate().filter(|(_, o)| o.piece == "canal-lift")
            .map(|(i, _)| world.bodies.iter().find(|(_, b)| b.user_data == (i+1) as u128).unwrap().0).collect();
        assert_eq!(leaves.len(), 2);
        world.bridge_motion.as_mut().unwrap().select(0, RAMP_ANGLE);
        for tick in [0, 120, 240] {
            world.move_drawbridges(tick);
            world.step(crate::physics::SIMULATION_DT);
            for &leaf in &leaves {
                let body = &world.bodies[leaf];
                assert_eq!(body.colliders().len(), 3);
                for x in [0.08, 16., 31.92] {
                    for side in [-1., 1.] {
                        let ray = Ray::new(body.position() * point![x, 0.5, 0.],
                            body.rotation() * vector![0., 0., side]);
                        let hit = body.colliders().iter().filter_map(|h| {
                            let c = &world.colliders[*h];
                            c.shape().cast_ray(c.position(), &ray, 10., true)
                        }).min_by(f32::total_cmp).expect("edge rail catches a lateral strike");
                        assert!((hit - 8.32).abs() < 0.01, "rail intrudes into the driving lane at {hit}");
                    }
                }
            }
        }
        assert!((support(&world, 0., 8.39).unwrap() + 60.).abs() < 0.02,
            "fully raised rails leave the navigation channel clear");
    }

    #[test]
    fn brz_stays_on_the_closed_drawbridge_after_striking_either_rail() {
        for side in [-1., 1.] {
            let mut world = PhysicsWorld::for_harbor_room(2, VARIANTS[2]).unwrap();
            let car = world.spawn_vehicle_for_player("driver".into(), [0.; 3], "brz", "blue").unwrap();
            let body = &mut world.bodies[car];
            body.set_position(Isometry::translation(side * 16., 1., side * 3.), true);
            body.set_angvel(Vector::zeros(), true);
            body.set_linvel(Vector::zeros(), true);
            world.bodies.propagate_modified_body_positions_to_colliders(&mut world.colliders);
            world.query_pipeline.update(&world.colliders);
            for _ in 0..90 { world.step(crate::physics::SIMULATION_DT); }
            world.bodies[car].set_linvel(vector![0., 0., side * 14.], true);
            let mut reached = 0_f32;
            for _ in 0..75 {
                world.step(crate::physics::SIMULATION_DT);
                let position = world.bodies[car].translation();
                reached = reached.max(side * position.z);
                assert!(position.y > 0. && reached < 8.39, "driver escaped the rail at {position:?}");
            }
            assert!(reached > 5.5, "driver never reached the rail: {reached}");
        }
    }

    #[test]
    fn bridge_lever_holds_repairs_and_never_removes_both_leaves(){
        let mut w=PhysicsWorld::for_harbor_room(2,VARIANTS[2]).unwrap();
        let car=w.spawn_vehicle_for_player("driver".into(),[0.;3],"brz","blue").unwrap();
        assert!(w.operate_bridge("driver","raise",0).is_err());
        w.bodies[car].set_translation(vector![33.,1.,10.],true);
        w.operate_bridge("driver","raise",0).unwrap();
        w.move_drawbridges(1000);w.step(crate::physics::SIMULATION_DT);
        assert!(support(&w,-26.,0.).unwrap()>8.);
        w.operate_bridge("driver","lower",1000).unwrap();
        w.move_drawbridges(1300);w.step(crate::physics::SIMULATION_DT);
        assert!(support(&w,-6.,0.).unwrap().abs()<0.02);
        let map=w.map_snapshot().unwrap();
        let leaves:Vec<_>=map.authored_layout.unwrap().objects.into_iter().enumerate()
            .filter(|(_,o)|o.piece=="canal-lift")
            .map(|(i,o)|(o.id,w.bodies.iter().find(|(_,b)|b.user_data==(i+1) as u128).unwrap().0)).collect();
        w.damage_authored_surface(leaves[0].1,true,500.);
        assert_eq!(w.bridge_motion.as_ref().unwrap().broken.as_ref(),Some(&leaves[0].0));
        let fixture=w.bridge_motion.as_ref().unwrap().clone();
        assert_eq!(fixture.angle(1600),RAMP_ANGLE);
        w.damage_authored_surface(leaves[1].1,true,500.);
        assert!(w.asset_health.get(&leaves[1].0).is_none());
        assert!(w.operate_bridge("driver","lower",1600).is_err());
        assert!(w.bodies[leaves[0].1].colliders().iter().all(|h|!w.colliders[*h].is_enabled()));
        w.operate_bridge("driver","repair",1600).unwrap();
        assert!(w.bodies[leaves[0].1].colliders().iter().all(|h|w.colliders[*h].is_enabled()));
        assert!(w.bridge_motion.as_ref().unwrap().broken.is_none());
        w.operate_bridge("driver","lower",1600).unwrap();w.move_drawbridges(1900);w.step(crate::physics::SIMULATION_DT);
        assert!(support(&w,0.,0.).unwrap().abs()<0.02);
    }

    #[test]
    fn deck_support_moving_jump_and_collapsed_bridge_agree_with_world_geometry(){
        let mut w=PhysicsWorld::for_harbor_room(2,VARIANTS[2]).unwrap();
        let m=w.map_snapshot().unwrap();let o=&m.authored_layout.unwrap().objects;
        for x in [-256.,256.]{
            for z in [-78.,-70.,-62.,-54.,-46.]{assert!((support(&w,x,z).unwrap()-6.).abs()<0.02);}
        }
        // The current fleet fixture docks the escort over the centreline here.
        // Probe the open water beside its hull when checking the seabed.
        assert!((support(&w,-20.,60.).unwrap()+60.).abs()<0.02);
        for x in [-14.,14.] {
            let ray=Ray::new(point![x,-4.,-218.],Vector::z());
            assert!(!w.colliders.iter().any(|(_,c)| c.shape().cast_ray(c.position(),&ray,48.,true).is_some()),
                    "the stone arch at {x} must leave a passage below the deck");
        }
        assert!((support(&w,0.,-194.).unwrap()-0.08).abs()<0.02);
        assert!((support(&w,0.,194.).unwrap()-0.08).abs()<0.02);
        w.bridge_motion.as_mut().unwrap().select(0,RAMP_ANGLE);
        w.move_drawbridges(300);w.step(crate::physics::SIMULATION_DT);
        assert!(support(&w,-26.,0.).unwrap()>8.);
        assert!((support(&w,0.,0.).unwrap()+60.).abs()<0.02);
        w.bridge_motion.as_mut().unwrap().select(300,0.0);
        w.move_drawbridges(900);w.step(crate::physics::SIMULATION_DT);
        assert!(support(&w,-6.,0.).unwrap().abs()<0.02);
        let index=o.iter().position(|o|o.piece=="canal-breakable").unwrap();
        let id=w.bodies.iter().find(|(_,b)|b.user_data==index as u128+1).unwrap().0;
        w.damage_authored_surface(id,true,300.);
        assert!((support(&w,0.,194.).unwrap()+60.).abs()<0.02);
        assert!(support(&w,0.,-194.).is_some());
    }
    #[test]
    fn car_crosses_both_highway_approaches_and_the_masonry_seam() {
        let mut world=PhysicsWorld::for_harbor_room(2,VARIANTS[2]).unwrap();
        let handle=world.spawn_vehicle_for_player("bridge-driver".into(),[0.;3],"brz","red").unwrap();
        let body=&mut world.bodies[handle];
        body.set_translation(vector![-135.,1.,-194.],true);
        body.set_rotation(Rotation::from_euler_angles(0.,std::f32::consts::FRAC_PI_2,0.),true);
        body.set_linvel(Vector::zeros(),true);
        world.bodies.propagate_modified_body_positions_to_colliders(&mut world.colliders);
        world.query_pipeline.update(&world.colliders);
        world.vehicles.get_mut("bridge-driver").unwrap().powertrain.engine_requested=true;
        for _ in 0..150 {world.step(crate::physics::SIMULATION_DT);}
        world.vehicles.get_mut("bridge-driver").unwrap().throttle=0.65;
        for _ in 0..3000 {
            world.step(crate::physics::SIMULATION_DT);
            let position=world.bodies[handle].translation();
            assert!(position.y > 0. && position.y < 2. && (position.z+194.).abs()<5.,
                    "vehicle lost the crossing at {position:?}");
            if position.x>135. {return;}
        }
        panic!("vehicle did not reach the far approach: {:?}",world.bodies[handle].translation());
    }

    #[test]
    fn coastal_water_and_map_edges_trigger_one_defeat_and_safe_respawn(){
        for map_id in ["harbor_canal_fleet","coastal_district","streaming_endless_city"] {
            let mut world=PhysicsWorld::new();world.select_map(map_id).unwrap();
            let map=world.map_snapshot().unwrap();
            let objects=&map.authored_layout.as_ref().unwrap().objects;
            let water=objects.iter().find(|o|o.piece=="coastal-water-visual").unwrap();
            let handle=world.spawn_vehicle_for_player("diver".into(),[0.;3],"brz","blue").unwrap();
            let x=if map_id.starts_with("harbor_canal") {0.} else {water.position[0]};
            let z=if map_id.starts_with("harbor_canal") {65.} else {water.position[2]};
            let top=water.position[1]+water.size[1];
            world.bodies[handle].set_translation(vector![x,top+3.,z],true);
            world.step(crate::physics::SIMULATION_DT);assert!(!world.is_defeated("diver"),"an airborne jump is safe");
            world.vehicle_health.get_mut("diver").unwrap().spawn_protection_s=3.;
            world.bodies[handle].set_translation(vector![x,top-0.2,z],true);
            for _ in 0..3 {world.step(crate::physics::SIMULATION_DT);}
            let health=&world.vehicle_health["diver"];
            assert!(health.defeated && health.hp==0.);
            assert_eq!(health.deaths,1);assert_eq!(health.last_damage_kind,"water");
            assert!(health.respawn_remaining_s>0.);
            world.vehicle_health.get_mut("diver").unwrap().respawn_remaining_s=0.;
            world.advance_vehicle_lives(crate::physics::SIMULATION_DT);
            assert!(!world.is_defeated("diver"));
            let recovered = world.bodies[handle].translation();
            assert!(recovered.y > top, "{map_id} must recover on dry ground or deck");
            world.step(crate::physics::SIMULATION_DT);
            assert_eq!(world.vehicle_health["diver"].deaths,1);
            world.bodies[handle].set_translation(vector![20000.,45.,0.],true);
            world.step(crate::physics::SIMULATION_DT);
            assert_eq!(world.vehicle_health["diver"].deaths,2);
            assert_eq!(world.vehicle_health["diver"].last_damage_kind,"out_of_bounds");
        }
    }

    #[test]
    fn dock_teams_spawn_and_recover_on_deck_but_capture_at_the_shore() {
        for id in ["streaming_endless_city", "harbor_canal_red", "harbor_canal_blue", "harbor_canal_fleet"] {
            let mut world = PhysicsWorld::new();
            world.select_map(id).unwrap();
            let map = world.map_snapshot().unwrap();
            let objects = &map.authored_layout.as_ref().unwrap().objects;
            let bases = world.ctf_bases().unwrap();
            let mut homes = 0;
            for (index, team) in ["red", "blue"].iter().enumerate() {
                let Some(flag) = objects.iter().find(|o| o.id == format!("home-flag-{team}")) else { continue };
                homes += 1;
                assert_eq!(bases[index], [flag.position[0], flag.position[1]+1., flag.position[2]]);
                let bay = objects.iter().find(|o| o.id == if index == 0 {"home-gas-west"} else {"home-gas-east"}).unwrap();
                assert_eq!(bay.piece, "service-center");
                let car = world.spawn_vehicle_for_player(team.to_string(), [0.;3], "brz", team).unwrap();
                let spawn = *world.bodies[car].translation();
                assert!(spawn.y > flag.position[1]+2.);
                world.bodies[car].set_translation(vector![flag.position[0],2.,flag.position[2]],true);
                world.place_vehicle_after_recovery(team).unwrap();
                let recovered = world.bodies[car].translation();
                assert!(recovered.y > flag.position[1]+2. && (recovered.x-spawn.x).abs()<1.);
                world.bodies[car].set_translation(vector![bay.position[0],bay.position[1]+1.,bay.position[2]],true);
                world.change_vehicle_for_player(team, "ae86").unwrap();
                assert!((world.bodies[car].translation().z-bay.position[2]-bay.size[2]*0.24).abs()<0.05);
            }
            assert!(homes >= 1);
            assert_eq!(homes, objects.iter().filter(|o| o.piece == "big-e-docked").count());
        }
    }

    #[test]
    fn discovery_is_team_private_persistent_and_idle_silent(){
        let mut room=WorldRuntime::new(11,VARIANTS[2]).unwrap();
        let mut receivers=Vec::new();
        for(id,team,x)in [("scout",Team::Red,-75.),("ally",Team::Red,-75.),("rival",Team::Blue,150.)]{
            let(tx,rx)=crate::outbox::channel();let(frame,_)=tokio::sync::watch::channel(None);
            let(_,inputs)=tokio::sync::watch::channel(None);
            room.join(id,tx,frame,inputs,Some(team),10);room.spawn(id,"brz").unwrap();
            crate::support::tests::place(&mut room.physics,id,x,45.);
            receivers.push(rx);
        }
        let mut intel=HarborIntel::default();
        let read=|rx:&mut crate::outbox::Receiver|{
            let mut result=None;while let Ok(text)=rx.try_recv(){let value:serde_json::Value=serde_json::from_str(&text).unwrap();
                if value["type"]=="sector_chart"{result=Some(u64::from_str_radix(value["sectors"].as_str().unwrap(),16).unwrap());}}
            result
        };
        intel.tick(&room.game,&room.physics);
        assert_eq!(read(&mut receivers[0]),Some(cell(-75.,45.)));
        assert_eq!(read(&mut receivers[1]),Some(cell(-75.,45.)));
        assert_eq!(read(&mut receivers[2]),Some(cell(150.,45.)));
        intel.tick(&room.game,&room.physics);assert!(receivers.iter_mut().all(|r|read(r).is_none()));
        crate::support::tests::place(&mut room.physics,"scout",30.,45.);
        intel.tick(&room.game,&room.physics);
        assert_eq!(read(&mut receivers[1]),Some(cell(-75.,45.)|cell(30.,45.)));
        assert!(read(&mut receivers[2]).is_none());
        intel.forget_connection("ally");intel.tick(&room.game,&room.physics);
        assert_eq!(read(&mut receivers[1]),Some(cell(-75.,45.)|cell(30.,45.)));
    }
}
