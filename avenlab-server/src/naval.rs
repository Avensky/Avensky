//! Server-authoritative displacement hulls. The water surface is an
//! authored volume, not a hidden collision floor. Cars still sink; ships do
//! not inherit the four tire rays, ABS, grip, or tank pivot-turn solver.
use rapier3d::prelude::*;
use avenlab_physics::watercraft::{displacement_forces, Helm, HullConfig, HullForces, HullGeometry, WaterSample};
use crate::physics::PhysicsWorld;
use crate::powertrain::Demand;
use crate::vehicle_state::{BoatPropulsion, VehicleConfig, VehicleStateFlags};
pub(crate) mod small_craft;

pub(crate) const ORIGIN_ABOVE_WATER: f32 = 2.0;
pub(crate) const REGIONAL_RIB: &str = "stage-harbor-rib";
pub(crate) const REGIONAL_BERTH: &str = "regional-public-marina-berth";
pub const RESCUE_SHIP_ID:&str = "hawaii-rescue";
pub const BATTLESHIP_ID:&str = "louisiana";
pub fn is_ship(id:&str)->bool {matches!(id,RESCUE_SHIP_ID|BATTLESHIP_ID)}

/// Evaluate the shared displacement model at the physical keel center. Some
/// source frames include stowed paddles in their bounding box. Translating
/// the water query and point velocity gives the same six physical columns
/// without moving the networked body, its rider sockets, or its model.
fn hull_displacement(body: &RigidBody, cfg: VehicleConfig, drag: f32, helm: Helm,
    gravity: f32, mut sample: impl FnMut(f32, f32) -> Option<WaterSample>) -> HullForces {
    let [half_beam, half_height, half_length] = cfg.chassis_half_extents;
    let hull = HullGeometry { half_beam, half_length,
        draft: half_height - cfg.chassis_com_offset[1] - cfg.waterline_offset,
        local_waterline: -cfg.waterline_offset };
    let calibration = HullConfig { mass_kg: cfg.mass, thrust_n: drag, top_speed_m_s: cfg.max_speed };
    let lateral = cfg.chassis_com_offset[0];
    if lateral == 0.0 { return displacement_forces(body, calibration, hull, helm, gravity, sample); }
    let offset = body.rotation() * (Vector::x() * lateral);
    let point_velocity_offset = body.angvel().cross(&offset);
    let mut loads = displacement_forces(body, calibration, hull, helm, gravity, |x,z| {
        let mut water = sample(x + offset.x, z + offset.z)?;
        water.height -= offset.y;
        water.velocity -= point_velocity_offset;
        Some(water)
    });
    // The shared solver returned moments at its unshifted application points.
    loads.torque += offset.cross(&loads.force);
    loads
}

impl PhysicsWorld {
    pub(crate) fn validate_vessel_for_region(&self, vehicle_id: &str) -> Result<(), String> {
        if self.active_map_id() == Some("binational_practice") && vehicle_id != REGIONAL_RIB {
            return Err("Choose the Harbor RIB for the Shelter Island marina.".into());
        }
        Ok(())
    }

    /// Select an existing supported vessel's berth before creating any body.
    /// Authored Loop and district markers have no silent fallback. Legacy Canal maps retain
    /// their center berth when clear, with one checked seaward alternative when
    /// later static map edits obstruct it (not a bypass for an occupied berth).
    pub(crate) fn naval_spawn_pose(&mut self, config: crate::vehicle_state::VehicleConfig, team: &str)
        -> Result<(f32, f32, f32, f32), String>
    {
        self.checked_berth(config, team, None)
    }

    /// A live swap or reset reuses the player's rigid body. Exclude it from
    /// both occupancy checks while keeping every other player in the query.
    pub(crate) fn district_berth_pose(&mut self, config: crate::vehicle_state::VehicleConfig,
        team: &str, handle: RigidBodyHandle) -> Result<(Isometry<Real>, f32), String>
    {
        let (x, z, yaw, water) = self.checked_berth(config, team, Some(handle))?;
        Ok((Isometry::new(vector![x, config.spawn_height(water), z], vector![0., yaw, 0.]), water))
    }

    fn checked_berth(&mut self, config: crate::vehicle_state::VehicleConfig, team: &str,
        exclude: Option<RigidBodyHandle>) -> Result<(f32, f32, f32, f32), String>
    {
        if !matches!(team, "red" | "blue") { return Err("Unknown boat team".into()); }
        let candidates = {
            let map = self.active_map_definition().ok_or("No map selected")?;
            if matches!(map.map_id.as_str(), "harbor_loop" | "coastal_district" | "binational_practice") {
                let id = if map.map_id == "binational_practice" {
                    REGIONAL_BERTH.to_owned()
                } else { format!("naval-berth-{team}") };
                let berth = map.authored_layout.as_ref().filter(|layout| !layout.repeat)
                    .and_then(|layout| layout.objects.iter().find(|o| o.id == id && o.piece == "naval-berth" && !o.solid))
                    .ok_or("This map needs an authored naval launch berth for this team")?;
                let [gx, gz] = map.authored_anchor();
                vec![(berth.position[0] + gx as f32 * map.cell[0], berth.position[2] + gz as f32 * map.cell[1],
                    berth.yaw.to_radians(), Some(berth.position[1]))]
            } else if map.map_id.starts_with("harbor_canal_") {
                let z = if team == "red" { -235.0 } else { 235.0 };
                let yaw = if team == "red" { 0.0 } else { std::f32::consts::PI };
                vec![(0.0, z, yaw, None), (if team == "red" { -320.0 } else { 320.0 }, z, yaw, None)]
            } else {
                return Err("This watercraft needs Harbor Canal, Harbor Loop or a coastal district with launch berths".into());
            }
        };
        self.bodies.propagate_modified_body_positions_to_colliders(&mut self.colliders);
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
                let across = cx + side * hx;
                let along = (station as f32 / 4.0 - 1.0) * hz;
                coast.water_surface_at(x + cos * across + sin * along, z - sin * across + cos * along)
                    .is_some_and(|level| (level - water).abs() <= 0.1)
            }));
            if !wet { failure = "The full naval hull needs level navigable water"; continue; }
            let mean_pose = Isometry::new(vector![x, config.spawn_height(water), z], vector![0.0, yaw, 0.0])
                * Isometry::translation(cx, cy, cz);
            // A trough can exceed the whole kayak draft. Float its keel at the live
            // surface while retaining the authored mean-level berth and clearances.
            let launch_water = if config.propulsion == BoatPropulsion::Paddle {
                let keel = mean_pose.translation.vector;
                let Some(sample) = coast.sample_water(keel.x, keel.z, self.simulation_time_s) else { continue };
                sample.height
            } else { water };
            let mut pose = mean_pose;
            pose.translation.y += launch_water - water;
            let obstruction = |filter: QueryFilter<'_>| {
                let intersects = |candidate: &Isometry<Real>| self.query_pipeline.intersection_with_shape(
                    &self.bodies, &self.colliders, candidate, &*shape, filter).is_some();
                intersects(&pose) || (launch_water != water && intersects(&mean_pose))
            };
            if obstruction(QueryFilter::only_fixed().groups(groups)) {
                failure = "The naval launch berth is obstructed. Move it clear of shore and static hulls";
                continue;
            }
            let mut filter = QueryFilter::default().groups(groups);
            if let Some(handle) = exclude { filter = filter.exclude_rigid_body(handle); }
            if self.vehicles.values().any(|v| Some(v.body) != exclude && self.bodies.get(v.body).is_some_and(|body| {
                let p = body.translation(); (p.x - x).powi(2) + (p.z - z).powi(2) < 170.0_f32.powi(2)
            })) || obstruction(filter) {
                return Err("The naval berth is occupied. Wait for the ship to depart".into());
            }
            return Ok((x, z, yaw, launch_water));
        }
        Err(failure.into())
    }

    pub(crate) fn apply_watercraft_forces(&mut self, dt: Real) {
        for (id, vehicle) in self.vehicles.iter_mut() {
            let cfg = vehicle.config;
            if !cfg.is_vessel() {
                continue;
            }
            let Some(body) = self.bodies.get_mut(vehicle.body) else {
                continue;
            };
            let longitudinal = body.linvel().dot(&(body.rotation() * Vector::z()));
            let disabled = self.vehicle_health.get(id).is_some_and(|health| health.defeated);
            let motor = cfg.propulsion == BoatPropulsion::Motor;
            let (helm, drag_at_rated_speed) = if motor {
                let (throttle, brake) = if disabled {
                    (0.0, 1.0)
                } else {
                    vehicle.cockpit.advance(
                        dt,
                        longitudinal,
                        vehicle.throttle,
                        vehicle.brake,
                        vehicle.handbrake,
                        vehicle.powertrain.running,
                    )
                };
                vehicle.powertrain.manual_gear = vehicle.cockpit.manual_gear();
                vehicle.powertrain.boost_requested = false;
                if !disabled {
                    vehicle.powertrain.advance(
                        cfg.resources,
                        Demand {
                            throttle,
                            longitudinal_speed: longitudinal,
                            wheel_radius: cfg.wheel_radius,
                            engine_force: cfg.engine_force,
                            top_speed: cfg.max_speed,
                        },
                        dt,
                    );
                }
                vehicle.powertrain.boost_active = false;
                vehicle
                    .vehicle_flags
                    .set(VehicleStateFlags::ENGINE_ON, vehicle.powertrain.running);
                vehicle.vehicle_flags.remove(VehicleStateFlags::BOOST);
                let running = vehicle.powertrain.running && !disabled;
                (Helm {
                    throttle: if running { vehicle.powertrain.drive_throttle * vehicle.powertrain.power_multiplier } else { 0.0 },
                    brake: brake.max(vehicle.powertrain.direction_brake),
                    steer: if disabled { 0.0 } else { vehicle.steer },
                }, cfg.engine_force)
            } else {
                vehicle.vehicle_flags.remove(VehicleStateFlags::ENGINE_ON | VehicleStateFlags::BOOST);
                // Displacement uses this calibration for surge drag as well as propeller thrust.
                // Neutral throttle makes it a passive hull. Only sails have a rudder.
                let rudder = if !disabled && cfg.propulsion == BoatPropulsion::Sail { vehicle.steer } else { 0.0 };
                (Helm { steer: rudder, ..Helm::default() }, cfg.mass * 0.48)
            };
            let [_, half_height, half_length] = cfg.chassis_half_extents;
            let mut forces = hull_displacement(body, cfg, drag_at_rated_speed, helm, -self.gravity.y,
                |x, z| self.coast.as_ref()?.sample_water(x, z, self.simulation_time_s));
            let position = body.translation() + body.rotation() * (Vector::x() * cfg.chassis_com_offset[0]);
            let water = self.coast.as_ref().and_then(|coast| coast.sample_water(position.x, position.z, self.simulation_time_s));
            if !disabled && water.is_some() {
                let wind = self.relief.air(position, crate::weather::wind(self.simulation_time_s, position.x, position.z));
                if !motor {
                    small_craft::apply(&mut vehicle.small_craft, body, cfg, vehicle.throttle, vehicle.steer,
                        wind, water, dt, &mut forces);
                } else {
                    let freeboard = half_height + cfg.chassis_com_offset[1] + cfg.waterline_offset;
                    let force = crate::weather::side_force(body, wind, 2. * half_length * freeboard, true);
                    let center = body.center_of_mass() + Vector::y() * (freeboard * 0.5);
                    body.apply_impulse_at_point(force * dt, center, true);
                }
            } else if !motor {
                vehicle.small_craft.rest();
            }
            body.apply_impulse(forces.force * dt, true);
            body.apply_torque_impulse(forces.torque * dt, true);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn kayak_hulls_float_about_the_bare_hull_center_and_clear_stowed_paddles() {
        for (id, expected) in [("stage-marina-solo-wood-kayak", [-0.5118, 0.1671]),
                              ("stage-marina-tandem-wood-kayak", [-0.5707, 0.1368])] {
            let cfg = crate::vehicle_setup::staging_fleet_config(id).unwrap();
            let [cx, _, _] = cfg.chassis_com_offset;
            let beam = cfg.chassis_half_extents[0];
            assert!((cx - beam - expected[0]).abs() < 1e-4 && (cx + beam - expected[1]).abs() < 1e-4, "{id}");
            let mut world = PhysicsWorld::for_harbor_room(2, "harbor_canal_fleet").unwrap();
            let handle = world.spawn_vehicle_with_config("kayaker".into(), id, "red", cfg).unwrap();
            let body = &world.bodies[handle];
            let mut stations = Vec::new();
            let level = body.translation().y - cfg.waterline_offset;
            let loads = hull_displacement(body, cfg, cfg.mass * 0.48, Helm::default(), 9.81, |x,z| {
                stations.push(body.position().inverse_transform_point(&point![x, level, z]).x);
                Some(WaterSample { height: level, velocity: Vector::zeros() })
            });
            assert_eq!(stations.len(), 6);
            assert!(stations.iter().all(|x| ((*x - cx).abs() - 0.7 * beam).abs() < 1e-4));
            let com = body.position().inverse_transform_point(body.center_of_mass());
            assert!((com.x - cx).abs() < 1e-4, "{id} COM {com:?}");
            assert!((loads.force.y - cfg.mass * 9.81).abs() < 0.05, "{id} force {:?}", loads.force);
            assert!(loads.torque.norm() < 0.05, "{id} flat water torque {:?}", loads.torque);
        }
    }

    #[test]
    fn staging_kayaks_launch_at_the_live_swell_and_recheck_berth_clearance() {
        let mut map = loop_map();
        map.authored_layout.as_mut().unwrap().objects.iter_mut()
            .find(|o| o.id == "naval-berth-red").unwrap().yaw = 90.0;
        let mut world = PhysicsWorld::from_editor_document(map).unwrap();
        let solo = "stage-marina-solo-wood-kayak";
        let tandem = "stage-marina-tandem-wood-kayak";
        let solo_cfg = crate::vehicle_setup::staging_fleet_config(solo).unwrap();
        let tandem_cfg = crate::vehicle_setup::staging_fleet_config(tandem).unwrap();
        let handle = world.spawn_vehicle_with_config("skipper".into(), solo, "red", solo_cfg).unwrap();
        let check_waterline = |world: &PhysicsWorld, cfg: crate::vehicle_state::VehicleConfig| {
            let body = &world.bodies[handle];
            let [x, _, z] = cfg.chassis_com_offset;
            let keel = body.position() * point![x, -cfg.waterline_offset, z];
            let coast = world.coast.as_ref().unwrap();
            let surface = coast.sample_water(keel.x, keel.z, world.simulation_time_s).unwrap().height;
            assert!((keel.y - surface).abs() < 1e-4, "waterline {} vs wave {surface}", keel.y);
            surface - coast.water_surface_at(keel.x, keel.z).unwrap()
        };
        assert!(check_waterline(&world, solo_cfg) < -0.35, "fresh solo launch must follow the trough");
        world.simulation_time_s = 5.0;
        assert_eq!(world.launch_staging_craft("skipper", tandem, "red", tandem_cfg, None).unwrap(), handle);
        assert!(check_waterline(&world, tandem_cfg) > 0.3, "the Fleet swap must follow the crest");
        let crest_pose = *world.bodies[handle].position();
        world.simulation_time_s = 0.0;
        let collider_center = crest_pose * Point::from(tandem_cfg.chassis_com_offset);
        let coast = world.coast.as_ref().unwrap();
        let mean = coast.water_surface_at(collider_center.x, collider_center.z).unwrap();
        let trough = coast.sample_water(collider_center.x, collider_center.z, world.simulation_time_s).unwrap().height;
        for level in [trough, mean] {
            let obstruction = world.colliders.insert(ColliderBuilder::cuboid(0.06,0.025,0.06)
                .translation(vector![collider_center.x, level, collider_center.z]).build());
            assert!(world.recover_vehicle_for_player("skipper").is_err(), "check obstacles at both levels");
            assert_eq!(*world.bodies[handle].position(), crest_pose, "a blocked recovery must not move the hull");
            world.colliders.remove(obstruction, &mut world.island_manager, &mut world.bodies, true);
        }
        world.recover_vehicle_for_player("skipper").unwrap();
        assert!(check_waterline(&world, tandem_cfg) < -0.35, "recovery resamples the current swell");
    }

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

    fn coastal_district() -> crate::world::block_colliders::BlockColliderFile {
        let mut map = loop_map();
        map.map_id = "coastal_district".into();
        map.authored_layout.as_mut().unwrap().map_id = map.map_id.clone();
        map.team_spawns.red.truncate(1);
        map
    }

    #[test]
    fn coastal_district_switches_domains_and_resets_on_the_correct_surface() {
        let mut world = PhysicsWorld::from_editor_document(coastal_district()).unwrap();
        let body = world.spawn_vehicle_for_player("driver".into(), [0.; 3], "brz", "red").unwrap();
        let road = *world.bodies[body].position();
        // A previous car near its own berth must not block its replacement.
        world.bodies[body].set_translation(vector![420., 0., -420.], true);
        world.change_vehicle_for_player("driver", RESCUE_SHIP_ID).unwrap();
        let berth = *world.bodies[body].position();
        assert_eq!(world.vehicles["driver"].body, body);
        assert_eq!(berth.translation.vector, vector![420., -6., -420.]);
        assert!(world.wheels[&body].is_empty());
        assert_eq!(world.colliders[world.bodies[body].colliders()[0]].friction(), 0.45);
        world.bodies[body].set_translation(vector![420., -6., -290.], true);
        world.place_vehicle_after_recovery("driver").unwrap();
        assert_eq!(world.bodies[body].position(), &berth);

        world.change_vehicle_for_player("driver", "brz").unwrap();
        assert_eq!(world.vehicles["driver"].body, body);
        assert_eq!(world.bodies[body].position(), &road);
        assert_eq!(world.wheels[&body].len(), 4);
        assert_eq!(world.colliders[world.bodies[body].colliders()[0]].friction(), 0.0);
        world.bodies[body].set_translation(vector![0., 20., 0.], true);
        world.recover_vehicle_for_player("driver").unwrap();
        assert_eq!(world.bodies[body].position(), &road);
    }

    #[test]
    fn coastal_district_rejects_occupied_transfers_without_moving_either_player() {
        let mut world = PhysicsWorld::from_editor_document(coastal_district()).unwrap();
        let boat = world.spawn_vehicle_for_player("captain".into(), [0.; 3], RESCUE_SHIP_ID, "red").unwrap();
        let car = world.spawn_vehicle_for_player("driver".into(), [0.; 3], "brz", "red").unwrap();
        let initial = [*world.bodies[boat].position(), *world.bodies[car].position()];
        assert!(world.change_vehicle_for_player("driver", RESCUE_SHIP_ID).is_err());
        assert!(world.change_vehicle_for_player("captain", "brz").is_err());
        assert_eq!(world.bodies[boat].position(), &initial[0]);
        assert_eq!(world.bodies[car].position(), &initial[1]);
        assert_eq!(world.vehicles["captain"].config.wheels, 0);
        assert_eq!(world.vehicles["driver"].config.wheels, 4);
        world.bodies[boat].set_translation(vector![420., -6., -200.], true);
        world.bodies[car].set_position(initial[0], true);
        assert!(world.recover_vehicle_for_player("captain").is_err());
        assert_eq!(world.bodies[boat].translation().z, -200.);
    }

    #[test]
    fn coastal_district_uses_only_explicit_team_berths() {
        let mut map = coastal_district();
        map.authored_layout.as_mut().unwrap().objects.retain(|o| o.id != "naval-berth-blue");
        let mut world = PhysicsWorld::from_editor_document(map).unwrap();
        assert!(world.naval_spawn_pose(crate::vehicle_setup::HAWAII_RESCUE, "red").is_ok());
        assert!(world.naval_spawn_pose(crate::vehicle_setup::HAWAII_RESCUE, "blue").is_err());
    }

    #[test]
    fn harbor_loop_authored_berths_float_and_move_both_existing_watercraft() {
        for (ship, yaw) in [(RESCUE_SHIP_ID, 0.0), (BATTLESHIP_ID, 90.0)] {
            let mut map = loop_map();
            map.authored_layout.as_mut().unwrap().objects.iter_mut()
                .find(|o| o.id == "naval-berth-red").unwrap().yaw = yaw;
            let mut world = PhysicsWorld::from_editor_document(map).unwrap();
            let body = world.spawn_vehicle_for_player("captain".into(), [0.;3], ship, "red").unwrap();
            assert!(world.wheels[&body].is_empty());
            assert_eq!(world.bodies[body].translation().x, 420.0);
            assert_eq!(world.bodies[body].translation().z, -420.0);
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
    fn open_water_moves_the_hull_without_helm_or_throttle() {
        check_idle_swell(0.);
        check_idle_swell(140.);
    }

    fn check_idle_swell(seconds: f64) {
        let mut world = PhysicsWorld::from_editor_document(loop_map()).unwrap();
        world.simulation_time_s = seconds;
        let h = world
            .spawn_vehicle_for_player("skipper".into(), [0.; 3], RESCUE_SHIP_ID, "red")
            .unwrap();
        let mut low = f32::INFINITY;
        let mut high = f32::NEG_INFINITY;
        let mut heel = 0.0_f32;
        for frame in 0..900 {
            world.step(crate::physics::SIMULATION_DT);
            if frame < 180 {
                continue;
            }
            let body = &world.bodies[h];
            low = low.min(body.translation().y);
            high = high.max(body.translation().y);
            heel = heel.max((body.rotation() * Vector::y()).x.abs());
        }
        println!("Hawaii at berth t={seconds}: y={low:.3}..{high:.3} m, peak roll indicator={heel:.5}");
        assert!((0.08..1.2).contains(&(high - low)));
        assert!((0.001..0.08).contains(&heel));
        assert!(!world.vehicle_health["skipper"].defeated);
    }

    #[test]
    fn harbor_helm_requires_flow_and_both_ships_turn_underway() {
        let dt = crate::physics::SIMULATION_DT;
        for ship in [RESCUE_SHIP_ID, BATTLESHIP_ID] {
            let mut world = PhysicsWorld::from_editor_document(loop_map()).unwrap();
            let h = world
                .spawn_vehicle_for_player("helm".into(), [0.; 3], ship, "red")
                .unwrap();
            world.vehicles.get_mut("helm").unwrap().steer = 1.0;
            for _ in 0..240 {
                world.step(dt);
            }
            let forward = |w: &PhysicsWorld| w.bodies[h].rotation() * Vector::z();
            let idle = forward(&world).x.atan2(forward(&world).z);
            let vessel = world.vehicles.get_mut("helm").unwrap();
            vessel.steer = 0.0;
            vessel.throttle = 1.0;
            for _ in 0..600 {
                world.step(dt);
            }
            let speed = world.bodies[h].linvel().dot(&forward(&world));
            let start = forward(&world);
            world.vehicles.get_mut("helm").unwrap().steer = 1.0;
            for _ in 0..600 {
                world.step(dt);
            }
            let end = forward(&world);
            let turn = start.cross(&end).y.atan2(start.dot(&end));
            let height = world.bodies[h].translation().y;
            println!("{ship}: idle helm={:.3} deg, speed at 10 s={speed:.2} m/s, next 10 s turn={:.2} deg, origin y={height:.2}", idle.to_degrees(), turn.to_degrees());
            assert!(!world.vehicle_health["helm"].defeated);
            assert!(
                idle.abs() < 0.002
                    && speed > 3.0
                    && (-0.85..-0.12).contains(&turn)
                    && (height + 6.0).abs() < 0.5,
                "{ship}: idle={idle}, speed={speed}, turn={turn}, height={height}"
            );
        }
    }

    #[test]
    fn neutral_reverse_and_unpowered_helm_reach_the_authoritative_hull() {
        let mut world = PhysicsWorld::from_editor_document(loop_map()).unwrap();
        let h = world
            .spawn_vehicle_for_player("helm".into(), [0.; 3], RESCUE_SHIP_ID, "red")
            .unwrap();
        let vessel = world.vehicles.get_mut("helm").unwrap();
        vessel.cockpit.enabled = true;
        vessel.cockpit.gear = 0;
        vessel.throttle = 1.0;
        let dt = 1.0 / 120.0;
        world.apply_watercraft_forces(dt);
        assert!(world.bodies[h].linvel().z.abs() < 0.0001);
        world.vehicles.get_mut("helm").unwrap().cockpit.gear = 7;
        world.apply_watercraft_forces(dt);
        assert!(world.bodies[h].linvel().z < -0.0001);
        let vessel = world.vehicles.get_mut("helm").unwrap();
        vessel.throttle = 0.0;
        vessel.powertrain.engine_requested = false;
        vessel.steer = 1.0;
        for speed in [4.0, -4.0] {
            world.bodies[h].set_linvel(Vector::z() * speed, true);
            world.bodies[h].set_angvel(Vector::zeros(), true);
            world.apply_watercraft_forces(dt);
            assert!(!world.vehicles["helm"].powertrain.running);
            assert!(world.bodies[h].angvel().y * speed < 0.0);
        }
    }

    #[test]
    fn fuel_and_cooling_support_a_sustained_harbor_run() {
        for cfg in [
            crate::vehicle_setup::HAWAII_RESCUE,
            crate::vehicle_setup::LOUISIANA,
        ] {
            let mut engine = crate::powertrain::Powertrain::new(cfg.resources);
            for _ in 0..(120 * 900) {
                engine.advance(
                    cfg.resources,
                    Demand {
                        throttle: 1.0,
                        longitudinal_speed: 0.9 * cfg.max_speed,
                        wheel_radius: cfg.wheel_radius,
                        engine_force: cfg.engine_force,
                        top_speed: cfg.max_speed,
                    },
                    1.0 / 120.0,
                );
            }
            println!(
                "fifteen-minute run: {:.0}/{:.0} L, {:.1} C",
                engine.fuel_liters, cfg.resources.fuel_capacity_liters, engine.temperature_c
            );
            assert!(
                engine.running
                    && !engine.thermal_recovery
                    && engine.temperature_c < cfg.resources.overheat_c
            );
            assert!(engine.fuel_liters > cfg.resources.fuel_capacity_liters * 0.15);
            assert!(engine.fuel_liters < cfg.resources.fuel_capacity_liters * 0.99);
        }
    }

    #[test]
    fn grounded_keel_settles_on_a_shoal_and_slow_docking_respects_the_quay() {
        for shallow in [true, false] {
            let mut world = PhysicsWorld::from_editor_document(loop_map()).unwrap();
            let h = world
                .spawn_vehicle_for_player("skipper".into(), [0.; 3], RESCUE_SHIP_ID, "red")
                .unwrap();
            let p = *world.bodies[h].translation();
            let [_, hy, hz] = world.vehicles["skipper"].config.chassis_half_extents;
            let shelf_top = p.y - ORIGIN_ABOVE_WATER - 1.5;
            let quay_face = p.z + hz + 3.0;
            let obstacle = if shallow {
                world.bodies[h].set_translation(p + Vector::y() * 4.0, true);
                ColliderBuilder::cuboid(55.0, 1.0, 135.0).translation(vector![p.x, shelf_top - 1.0, p.z])
            } else {
                world.bodies[h].set_linvel(Vector::z() * 1.5, true);
                ColliderBuilder::cuboid(55.0, 10.0, 1.0).translation(vector![p.x, p.y, quay_face + 1.0])
            };
            let obstacle = world.colliders.insert(obstacle.build());
            let hull = world.bodies[h].colliders()[0];
            let mut touched = false;
            for _ in 0..360 {
                world.step(crate::physics::SIMULATION_DT);
                touched |= world
                    .narrow_phase
                    .contact_pair(hull, obstacle)
                    .is_some_and(|pair| pair.has_any_active_contact);
                if !shallow {
                    assert!(world.colliders[hull].compute_aabb().maxs.z < quay_face + 0.15);
                }
            }
            let body = &world.bodies[h];
            assert!(
                touched,
                "missing hull contact, shallow={shallow}, pos={:?}, speed={:?}",
                body.translation(),
                body.linvel()
            );
            assert!(!world.vehicle_health["skipper"].defeated);
            if shallow {
                assert!(
                    (body.translation().y - hy - shelf_top).abs() < 0.12 && body.linvel().y.abs() < 0.12
                );
            } else {
                assert!(body.translation().z + hz < quay_face + 0.15 && body.linvel().z.abs() < 0.15);
            }
        }
    }

    #[test]
    fn deck_assist_needs_wheel_support_and_matches_rotation_at_the_contact() {
        let mut world = PhysicsWorld::from_editor_document(loop_map()).unwrap();
        let ship = world
            .spawn_vehicle_for_player("captain".into(), [0.; 3], RESCUE_SHIP_ID, "red")
            .unwrap();
        let car = world
            .spawn_vehicle_for_player("driver".into(), [0.; 3], "frs", "blue")
            .unwrap();
        let position = *world.bodies[ship].translation();
        let deck_y = position.y + world.vehicles["captain"].config.chassis_half_extents[1];
        let parked_y = world.vehicles["driver"].config.nominal_chassis_y(deck_y);
        world.bodies[ship].set_angvel(Vector::y() * 0.10, true);
        for (height, supported) in [(2.0, false), (0.0, true), (2.0, false)] {
            world.bodies[car].set_position(
                Isometry::translation(position.x, parked_y + height, position.z + 35.0),
                true,
            );
            world.bodies[car].set_linvel(Vector::zeros(), true);
            world.bodies[car].set_angvel(Vector::zeros(), true);
            world
                .bodies
                .propagate_modified_body_positions_to_colliders(&mut world.colliders);
            world.query_pipeline.update(&world.colliders);
            world.apply_vehicle_forces(1.0 / 120.0);
            assert_eq!(world.wheels[&car].iter().any(|wheel| wheel.grounded), supported);
            assert_eq!(
                world.vehicles["driver"].vehicle_flags.contains(VehicleStateFlags::DECK_HOLD),
                supported
            );
            let x = world.bodies[car].linvel().x;
            if supported {
                assert!(x > 0.05, "deck motion failed to reach supported car: {x}");
            } else {
                assert!(x.abs() < 0.001, "airborne car was pulled by deck: {x}");
            }
            assert_eq!(world.bodies[car].user_force(), Vector::zeros());
        }
    }

    #[test]
    fn harbor_loop_launch_rejects_missing_dry_blocked_or_undersized_berths() {
        for case in ["missing", "land", "carrier", "high", "narrow"] {
            let mut map = loop_map();
            let layout = map.authored_layout.as_mut().unwrap();
            if case == "missing" {
                layout.objects.retain(|o| o.id != "naval-berth-red");
            } else if case == "narrow" {
                layout.objects.retain(|o| o.piece != "coastal-water-visual" || o.id == "sea-0-0");
                let water = layout.objects.iter_mut().find(|o| o.id == "sea-0-0").unwrap();
                water.position = [420.0, -8.04, -420.0]; water.size = [30.0, 0.04, 240.0];
            } else {
                let berth = layout.objects.iter_mut().find(|o| o.id == "naval-berth-red").unwrap();
                berth.position = match case {
                    "land" => [-450.0, -8.0, -200.0],
                    "carrier" => [650.0, -8.0, 0.0],
                    "high" => [420.0, -2.0, -420.0],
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
