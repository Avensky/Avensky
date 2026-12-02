//! Server-authoritative first-pass naval handling. The water surface is an
//! authored volume, not a hidden collision floor. Cars still sink; ships do
//! not inherit the four tire rays, ABS, grip, or tank pivot-turn solver.
use rapier3d::prelude::*;
use avenlab_physics::watercraft::{HullConfig, apply_hull_forces};
use crate::physics::PhysicsWorld;
use crate::powertrain::Demand;
use crate::vehicle_state::VehicleStateFlags;

pub const RESCUE_SHIP_ID:&str = "hawaii-rescue";
pub const BATTLESHIP_ID:&str = "louisiana";
pub fn is_ship(id:&str)->bool {matches!(id,RESCUE_SHIP_ID|BATTLESHIP_ID)}

impl PhysicsWorld {
    /// Select an existing supported vessel's berth before creating any body.
    /// Authored Loop markers have no silent fallback. Legacy Canal maps retain
    /// their center berth when clear, with one checked seaward alternative when
    /// later static map edits obstruct it (not a bypass for an occupied berth).
    pub(crate) fn naval_spawn_pose(&mut self, config: crate::vehicle_state::VehicleConfig, team: &str)
        -> Result<(f32, f32, f32, f32), String>
    {
        if !matches!(team, "red" | "blue") { return Err("Unknown boat team".into()); }
        let candidates = {
            let map = self.active_map_definition().ok_or("No map selected")?;
            if map.map_id == "harbor_loop" {
                let id = format!("naval-berth-{team}");
                let berth = map.authored_layout.as_ref().filter(|layout| !layout.repeat)
                    .and_then(|layout| layout.objects.iter().find(|o| o.id == id && o.piece == "naval-berth" && !o.solid))
                    .ok_or("Harbor Loop needs an authored naval launch berth for this team")?;
                vec![(berth.position[0], berth.position[2], berth.yaw.to_radians(), Some(berth.position[1]))]
            } else if map.map_id.starts_with("harbor_canal_") {
                let z = if team == "red" { -235.0 } else { 235.0 };
                let yaw = if team == "red" { 0.0 } else { std::f32::consts::PI };
                vec![(0.0, z, yaw, None), (if team == "red" { -320.0 } else { 320.0 }, z, yaw, None)]
            } else {
                return Err("This watercraft needs an installed Harbor Canal or Harbor Loop environment".into());
            }
        };
        self.query_pipeline.update(&self.colliders);
        let coast = self.coast.as_ref().ok_or("This environment has no navigable water")?;
        let [hx, hy, hz] = config.chassis_half_extents;
        let [cx, cy, cz] = config.chassis_com_offset;
        let shape = SharedShape::cuboid(hx, hy, hz);
        let groups = crate::physics::vehicle_collision_groups(false);
        let mut failure = "Naval berth has no water";
        for (x, z, yaw, authored_water) in candidates {
            let Some(water) = coast.water_surface_at(x, z) else { continue };
            if authored_water.is_some_and(|level| (level - water).abs() > 0.1) {
                return Err("Place the naval launch berth at the actual water surface".into());
            }
            // Sample the yawed hull beam and length, including all corners.
            let (sin, cos) = yaw.sin_cos();
            let wet = [-1.0, 0.0, 1.0].into_iter().all(|side| (0..=8).all(|station| {
                let across = side * hx;
                let along = (station as f32 / 4.0 - 1.0) * hz;
                coast.water_surface_at(x + cos * across + sin * along, z - sin * across + cos * along)
                    .is_some_and(|level| (level - water).abs() <= 0.1)
            }));
            if !wet { failure = "The full naval hull needs level navigable water"; continue; }
            let pose = Isometry::new(vector![x, water + 2.0, z], vector![0.0, yaw, 0.0])
                * Isometry::translation(cx, cy, cz);
            if self.query_pipeline.intersection_with_shape(&self.bodies, &self.colliders, &pose,
                &*shape, QueryFilter::only_fixed().groups(groups)).is_some() {
                failure = "The naval launch berth is obstructed. Move it clear of shore and static hulls";
                continue;
            }
            if self.vehicles.values().any(|v| self.bodies.get(v.body).is_some_and(|body| {
                let p = body.translation(); (p.x - x).powi(2) + (p.z - z).powi(2) < 170.0_f32.powi(2)
            })) || self.query_pipeline.intersection_with_shape(&self.bodies, &self.colliders, &pose,
                &*shape, QueryFilter::default().groups(groups)).is_some() {
                return Err("The naval berth is occupied. Wait for the ship to depart".into());
            }
            return Ok((x, z, yaw, water));
        }
        Err(failure.into())
    }

    pub(crate) fn apply_watercraft_forces(&mut self, dt:Real) {
        for (id, vehicle) in self.vehicles.iter_mut() {
            let cfg=vehicle.config;
            if cfg.wheels!=0 {continue;}
            let Some(body)=self.bodies.get_mut(vehicle.body) else {continue};
            // Rapier retains forces between steps. Road vehicles now use
            // impulses, so the naval owner must replace its own per-step force
            // and torque totals instead of accumulating buoyancy indefinitely.
            body.reset_forces(true);
            body.reset_torques(true);
            let surface=self.coast.as_ref().and_then(|coast|
                coast.water_surface_at(body.translation().x,body.translation().z));
            let longitudinal = body.linvel().dot(&(body.rotation() * Vector::z()));
            let disabled=self.vehicle_health.get(id).is_some_and(|health|health.defeated);
            let (throttle,brake)=if disabled {(0.0,1.0)}else{
                vehicle.cockpit.advance(dt,longitudinal,vehicle.throttle,vehicle.brake,
                    vehicle.handbrake,vehicle.powertrain.running)
            };
            vehicle.powertrain.boost_requested=false;
            if !disabled {
                vehicle.powertrain.advance(cfg.resources,Demand{
                    throttle,longitudinal_speed:longitudinal,wheel_radius:cfg.wheel_radius,
                    engine_force:cfg.engine_force,top_speed:cfg.max_speed,
                },dt);
            }
            vehicle.powertrain.boost_active=false;
            vehicle.vehicle_flags.set(VehicleStateFlags::ENGINE_ON,vehicle.powertrain.running);
            vehicle.vehicle_flags.remove(VehicleStateFlags::BOOST);
            let Some(water_y)=surface else {continue};

            let running = vehicle.powertrain.running && !vehicle.powertrain.thermal_recovery && !disabled;
            apply_hull_forces(
                body,
                HullConfig { mass_kg: cfg.mass, thrust_n: cfg.engine_force, top_speed_m_s: cfg.max_speed },
                water_y,
                if running { throttle } else { 0.0 },
                brake,
                if running { vehicle.steer } else { 0.0 },
            );
        }
    }


    /// Short-range deck capture assist. A player who actually touches the
    /// floating deck loses relative horizontal velocity gradually. Nothing
    /// teleports or locks the body, so a deliberate jump can still clear it.
    pub(crate) fn apply_naval_deck_brake(&mut self) {
        let decks:Vec<_>=self.vehicles.values()
            .filter(|v|v.config.wheels==0)
            .filter_map(|v|self.bodies.get(v.body)
                .map(|b|(*b.translation(),*b.rotation(),*b.linvel(),v.config.chassis_half_extents)))
            .collect();
        if decks.is_empty(){return;}
        for (id,vehicle) in &self.vehicles {
            if vehicle.config.wheels==0 || self.vehicle_health.get(id).is_some_and(|h|h.defeated){continue;}
            let Some(body)=self.bodies.get_mut(vehicle.body) else {continue};
            let center=*body.translation();
            for (ship_pos,ship_rotation,ship_speed,hull) in &decks {
                let local=ship_rotation.inverse()*(center-*ship_pos);
                let deck=hull[1];
                let car_half=vehicle.config.chassis_half_extents;
                if local.x.abs()>hull[0]-car_half[0] || local.z.abs()>hull[2]-car_half[2]
                    || !(deck+car_half[1]-1.0..=deck+car_half[1]+2.0).contains(&local.y){continue;}
                let delta=*body.linvel()-*ship_speed;
                let match_velocity=vector![-delta.x*vehicle.config.mass*7.0,0.0,-delta.z*vehicle.config.mass*7.0];
                body.add_force(match_velocity,true);
                break;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn ship_buoyancy_keeps_a_floating_hull_near_the_authored_water_line(){
        let mut world=PhysicsWorld::for_harbor_room(2,"harbor_canal_fleet").unwrap();
        let body=world.spawn_vehicle_for_player("captain".into(),[0.0;3],RESCUE_SHIP_ID,"red").unwrap();
        assert!(world.wheels[&body].is_empty());
        for _ in 0..300 {world.step(crate::physics::SIMULATION_DT);}
        let y=world.bodies[body].translation().y;
        assert!((y-(-8.0+2.0)).abs()<3.0,"hull buoyancy drifted to {y}");
        assert!(!world.vehicle_health["captain"].defeated);
    }

    #[test]
    fn ships_need_a_navigable_harbor_and_a_free_berth(){
        let mut world=PhysicsWorld::for_harbor_room(2,"harbor_canal_fleet").unwrap();
        world.spawn_vehicle_for_player("first".into(),[0.;3],RESCUE_SHIP_ID,"red").unwrap();
        assert!(world.spawn_vehicle_for_player("second".into(),[0.;3],RESCUE_SHIP_ID,"red").is_err());
        assert!(world.spawn_vehicle_for_player("blue".into(),[0.;3],RESCUE_SHIP_ID,"blue").is_ok());
    }

    #[test]
    fn legacy_canal_berths_keep_a_clear_center_and_never_launch_inside_static_escorts() {
        let source: crate::world::block_colliders::BlockColliderFile = serde_json::from_str(
            include_str!("assets/blocks/harbor_canal_fleet_colliders.json")).unwrap();
        for vehicle in [RESCUE_SHIP_ID, BATTLESHIP_ID] {
            let mut world = PhysicsWorld::from_editor_document(source.clone()).unwrap();
            for (team, x) in [("red", -320.0), ("blue", 320.0)] {
                let body = world.spawn_vehicle_for_player(team.into(), [0.;3], vehicle, team).unwrap();
                assert_eq!(world.bodies[body].translation().x, x, "legacy center overlaps authored fleet scenery");
            }
        }
        let mut clear = source.clone();
        clear.authored_layout.as_mut().unwrap().objects.retain(|o|
            matches!(o.piece.as_str(), "coastal-water-visual" | "harbor-seabed"));
        let mut world = PhysicsWorld::from_editor_document(clear).unwrap();
        let body = world.spawn_vehicle_for_player("captain".into(), [0.;3], RESCUE_SHIP_ID, "red").unwrap();
        assert_eq!(world.bodies[body].translation().x, 0.0, "a safe legacy berth is preserved");
        assert!(world.spawn_vehicle_for_player("occupied".into(), [0.;3], RESCUE_SHIP_ID, "red").is_err(), "occupation must not trigger a second launch berth");
        let mut blocked = source;
        let bank = blocked.authored_layout.as_mut().unwrap().objects.iter_mut().find(|o| o.piece == "coastal-land").unwrap();
        bank.position = [-320.0, -60.0, -235.0]; bank.size = [70.0, 60.0, 220.0];
        let mut world = PhysicsWorld::from_editor_document(blocked).unwrap();
        assert!(world.spawn_vehicle_for_player("captain".into(), [0.;3], RESCUE_SHIP_ID, "red").is_err(), "the alternative also needs full static clearance");
    }

    fn loop_map() -> crate::world::block_colliders::BlockColliderFile {
        serde_json::from_str(include_str!("assets/blocks/harbor_loop_colliders.json")).unwrap()
    }

    #[test]
    fn harbor_loop_authored_berths_float_and_move_both_existing_watercraft() {
        for (ship, yaw) in [(RESCUE_SHIP_ID, 0.0), (BATTLESHIP_ID, 90.0)] {
            let mut map = loop_map();
            let berth = map.authored_layout.as_mut().unwrap().objects.iter_mut()
                .find(|o| o.id == "naval-berth-red").unwrap();
            berth.yaw = yaw;
            let position = berth.position;
            let mut world = PhysicsWorld::from_editor_document(map).unwrap();
            let body = world.spawn_vehicle_for_player("captain".into(), [0.;3], ship, "red").unwrap();
            assert!(world.wheels[&body].is_empty());
            assert_eq!(world.bodies[body].translation().x, position[0]);
            assert_eq!(world.bodies[body].translation().z, position[2]);
            for _ in 0..300 { world.step(crate::physics::SIMULATION_DT); }
            assert!((world.bodies[body].translation().y + 6.0).abs() < 3.0);
            assert!(!world.vehicle_health["captain"].defeated);
            let start = *world.bodies[body].translation();
            world.vehicles.get_mut("captain").unwrap().throttle = 1.0;
            for _ in 0..300 { world.step(crate::physics::SIMULATION_DT); }
            assert!((world.bodies[body].translation() - start).norm() > 2.0, "{ship} did not advance under its existing propulsion");
            assert!(!world.vehicle_health["captain"].defeated);
        }
    }

    #[test]
    fn harbor_loop_launch_rejects_missing_dry_blocked_or_undersized_berths() {
        for case in ["missing", "land", "carrier", "high", "narrow"] {
            let mut map = loop_map();
            let layout = map.authored_layout.as_mut().unwrap();
            let launch = layout.objects.iter().find(|o| o.id == "naval-berth-red").unwrap().position;
            let carrier = layout.objects.iter().find(|o| o.id == "harbor-loop-carrier-hull").unwrap().position;
            if case == "missing" {
                layout.objects.retain(|o| o.id != "naval-berth-red");
            } else if case == "narrow" {
                layout.objects.retain(|o| o.piece != "coastal-water-visual" || o.id == "sea-0-0");
                let water = layout.objects.iter_mut().find(|o| o.id == "sea-0-0").unwrap();
                water.position = [launch[0], -8.04, launch[2]]; water.size = [30.0, 0.04, 240.0];
            } else {
                let berth = layout.objects.iter_mut().find(|o| o.id == "naval-berth-red").unwrap();
                berth.position = match case {
                    "land" => [-900.0, -8.0, -1000.0],
                    "carrier" => [carrier[0], -8.0, carrier[2]],
                    "high" => [launch[0], -2.0, launch[2]],
                    _ => unreachable!(),
                };
            }
            let mut world = PhysicsWorld::from_editor_document(map).unwrap();
            assert!(world.spawn_vehicle_for_player("captain".into(), [0.;3], BATTLESHIP_ID, "red").is_err(), "accepted unsafe {case} berth");
            assert!(world.vehicles.is_empty(), "failed berth validation left a live ship");
        }
        let mut world = PhysicsWorld::from_editor_document(loop_map()).unwrap();
        world.spawn_vehicle_for_player("red".into(), [0.;3], BATTLESHIP_ID, "red").unwrap();
        assert!(world.spawn_vehicle_for_player("occupied".into(), [0.;3], RESCUE_SHIP_ID, "red").is_err());
        assert!(world.spawn_vehicle_for_player("blue".into(), [0.;3], RESCUE_SHIP_ID, "blue").is_ok());
    }
}
