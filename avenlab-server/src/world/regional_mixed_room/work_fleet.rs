//! Tuned road vehicles depart from the same installed residential sites as
//! the BRZ. Palm is a separate destination for solo development travel.
use super::*;
use crate::{vehicle_setup::electra_glide, vehicle_state::VehicleConfig};
use std::sync::LazyLock;

static MODELS: LazyLock<Vec<String>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../../assets/regional-work-fleet.json")).expect("work fleet")
});

// Explicit stock road admissions are separate from the work/job vehicle list.
static ROAD_PILOTS: LazyLock<Vec<String>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../../assets/regional-road-fleet.json")).expect("road fleet")
});

#[cfg(test)]
fn road_pilot(model: &str) -> bool {
    ROAD_PILOTS.iter().any(|id| id == model)
}

#[cfg(test)]
fn work_vehicle(model: &str) -> bool {
    MODELS.iter().any(|id| id == model)
}

// No. 27 shares pavement and admission checks with the work fleet, never its jobs.
pub(super) const BAJA: &str = "review-tacoma-baja";

/// Keep walking and vehicle admission on the same installed road catalog.
fn fleet_models() -> impl Iterator<Item = &'static str> {
    [BAJA, "stage-supra-1998", crate::emergency_vehicle::AMBULANCE_ID].into_iter()
        .chain(electra_glide::ids())
        .chain(MODELS.iter().chain(ROAD_PILOTS.iter()).map(String::as_str))
}

pub(crate) fn regional_models() -> impl Iterator<Item = &'static str> {
    crate::hub::WALKING_VEHICLES.into_iter().chain(fleet_models())
}

pub(crate) fn palm_vehicle(model: &str) -> bool {
    fleet_models().any(|id| id == model)
}

pub(crate) fn palm_vehicle_config(model: &str) -> Option<VehicleConfig> {
    if !palm_vehicle(model) {
        return None;
    }
    electra_glide::config(model)
        .or_else(|| crate::vehicle_setup::workshop_truck_config(model))
        .or_else(|| crate::vehicle_setup::staging_fleet_config(model))
        .filter(|c| c.wheeled_ground() && c.resources.nos_seconds == 0.)
}

pub(crate) fn work_fleet_configured() -> bool {
    matches!(configured(), Ok(Some((_, pin))) if pin == POINT_LOMA_MANIFEST
        && race_enabled(&pin, std::env::var("AVENLAB_STAGING_RACE_SHA256").ok().as_deref()))
}

// Include the complete padded hull even when the truck rolls. Never shrink the
// existing BRZ safety radius. Only the residency window changes, not handling.
pub(super) fn footprint(config: &VehicleConfig) -> f64 {
    let ([w, h, l], [x, y, z]) = config.clearance_box();
    let r = (w + x.abs() + 0.12)
        .hypot(h + y.abs())
        .hypot(l + z.abs() + 0.18);
    // A swept trailer corner can go farther from the vehicle origin than
    // the straight hull. Bound it by the two distances via the kingpin.
    let swept = config.kingpin().map_or(r, |pin| {
        pin.coords.norm() + (w + x.abs() + 0.12)
            .hypot(h + (y - pin.y).abs())
            .hypot(l + (z - pin.z).abs() + 0.18)
    });
    f64::from(swept).max(3.05)
}

impl MixedRoom {
    fn admit_road_vehicle(&self, w: &PhysicsWorld, id: &str, model: &str) -> Result<()> {
        if !self.race
            || self.manifest != POINT_LOMA_MANIFEST
            || self.halted
            || !w.native_mixed_ground
            || w.active_map_id() != Some("binational_practice")
            || !(palm_vehicle(model) || crate::hub::supports_vehicle(model))
            || !self.valid_structures(w)
        {
            return Err("This vehicle requires the current Free Drive installation.".into());
        }
        if w.vehicles.contains_key(id) {
            return Err("Leave your current drive or wait for a free slot in Free Drive.".into());
        }
        self.check_driver_slot(w.vehicles.len())
    }

    // The caller resolves the career's home from its installed marker. The only
    // alternate is the same public Logan street used by the BRZ. Never send a
    // blocked vehicle to Palm or move a retained car for a retry.
    pub(crate) fn spawn_fitted_garage_vehicle(
        &mut self,
        w: &mut PhysicsWorld,
        id: &str,
        model: &str,
        team: &str,
        home: Option<([f32; 4], &'static str)>,
        config: VehicleConfig,
    ) -> Result<(RigidBodyHandle, &'static str)> {
        self.admit_road_vehicle(w, id, model)?;
        if let Some((bay, label)) = home {
            match self.spawn_fitted_at(w, id, model, team, bay, false, config) {
                Ok(body) => return Ok((body, label)),
                Err(error) if self.halted || label == "imperial_beach" => return Err(error),
                Err(_) => {}
            }
        }
        // Do not introduce a new spawn point. Occupied bays and streets keep
        // their protection. A third player can join once a driver moves away.
        self.spawn_fitted_at(w, id, model, team, LOGAN_STREET, true, config)
            .map(|body| (body, "logan_street"))
    }

    #[cfg(test)]
    pub(crate) fn spawn_garage_vehicle(
        &mut self, w: &mut PhysicsWorld, id: &str, model: &str, team: &str,
        home: Option<([f32; 4], &'static str)>,
    ) -> Result<(RigidBodyHandle, &'static str)> {
        let config = palm_vehicle_config(model).ok_or("Choose a stock Free Drive vehicle.")?;
        self.spawn_fitted_garage_vehicle(w, id, model, team, home, config)
    }

    /// The caller supplies only a persisted simulation pose. Reuse the same
    /// collision window, occupancy and fitted chassis admission as a new car.
    /// A street does not become a permanent streaming pin when someone logs out.
    pub(crate) fn restore_vehicle(&mut self, w: &mut PhysicsWorld, id: &str, model: &str, team: &str,
        grid: [f32; 4], config: VehicleConfig) -> Result<RigidBodyHandle> {
        self.admit_road_vehicle(w, id, model)?;
        let pins = self.pins.clone();
        let result = self.spawn_fitted_at(w, id, model, team, grid, false, config);
        self.pins = pins;
        result
    }

    pub(crate) fn prepare_walker(&mut self, w: &mut PhysicsWorld, [x, _, z, _]: [f32; 4]) -> bool {
        let Some(pages) = walker_pages(x, z) else { return false; };
        if pages.is_subset(&self.active) { return true; }
        let mut wanted = self.active.clone();
        wanted.extend(pages);
        self.swap(w, &wanted).is_ok()
    }

    pub(crate) fn parked_pose(&self, w: &PhysicsWorld, id: &str) -> Option<[f32; 4]> {
        let car = w.vehicles.get(id)?;
        let body = w.bodies.get(car.body)?;
        if !body.is_enabled() || car.yard_custody || car.carried_by.is_some()
            || w.is_defeated(id) || (body.rotation() * Vector::y()).y < 0.9
            || wheel_support(w, car.config, *body.position()).fixed != car.config.wheels { return None; }
        let ([x, hint, z], yaw) = drop_pose(w, id, *body.position());
        let ray = Ray::new(point![x, hint + 0.5, z], -Vector::y());
        let (_, hit) = w.query_pipeline.cast_ray_and_get_normal(&w.bodies, &w.colliders,
            &ray, 1., true, QueryFilter::only_fixed().exclude_sensors())?;
        (hit.normal.y >= 0.9 && hit.time_of_impact > 0.01)
            .then_some([x, ray.origin.y - hit.time_of_impact, z, yaw])
    }

    // Preserve the fixed start for repeatable native course and braking tests.
    // Player travel uses the occupied vehicle's verified landing in teleport.rs.
    #[cfg(test)]
    pub(crate) fn spawn_palm_vehicle(
        &mut self,
        w: &mut PhysicsWorld,
        id: &str,
        model: &str,
        team: &str,
    ) -> Result<RigidBodyHandle> {
        self.admit_road_vehicle(w, id, model)?;
        let grid = crossing::work_departure().ok_or("Palm Avenue departure is unavailable.")?;
        self.spawn_fleet_at(w, id, model, team, grid, true)
    }

    #[cfg(test)]
    fn spawn_fleet_at(
        &mut self,
        w: &mut PhysicsWorld,
        id: &str,
        model: &str,
        team: &str,
        grid: [f32; 4],
        street: bool,
    ) -> Result<RigidBodyHandle> {
        let config = palm_vehicle_config(model).ok_or("Choose a stock Free Drive vehicle.")?;
        self.spawn_fitted_at(w, id, model, team, grid, street, config)
    }

    fn spawn_fitted_at(
        &mut self, w: &mut PhysicsWorld, id: &str, model: &str, team: &str,
        grid: [f32; 4], street: bool, config: VehicleConfig,
    ) -> Result<RigidBodyHandle> {
        let [x, road, z, yaw] = grid;
        let radius = footprint(&config);
        for other in w.vehicles.values() {
            let body = w.bodies.get(other.body).ok_or("Vehicle unavailable.")?;
            let p = body.translation();
            let speed = body.linvel().norm();
            let gap = (radius + footprint(&other.config)) as f32;
            if (p.x - x).hypot(p.z - z) <= gap + 2. + speed * 2. + speed * speed / 12. {
                return Err("Wait for the departure lane to clear.".into());
            }
        }
        let pad = race_window(x, z, 0., 0., true, radius).ok_or("Invalid vehicle footprint.")?;
        let previous = self.active.clone();
        let mut wanted = previous.clone();
        wanted.extend(&pad);
        self.swap(w, &wanted)?;
        let pose = Isometry::new(
            vector![x, config.nominal_chassis_y(road), z],
            vector![0., yaw, 0.],
        );
        // A residential floor may use a different material than road pavement.
        let support = wheel_support(w, config, pose);
        let result = if support.fixed == config.wheels && (!street || support.pavement == config.wheels) {
            // Also tests the padded hull, occupancy and wheel support at spawn height.
            w.spawn_vehicle_at_site(id.into(), model, team, config, None, Some(grid))
        } else {
            Err("All tires need support at departure.".into())
        };
        match result {
            Ok(body) => {
                // Keep the actual departure loaded as the original reset point.
                self.pins.extend(pad);
                if w.vehicles.len() == 1 || self.palm_hold.is_none() {
                    self.hold_palm_landing(body, *w.bodies[body].translation());
                }
                Ok(body)
            }
            Err(error) => {
                if self.swap(w, &previous).is_err() {
                    self.halted = true;
                }
                Err(error)
            }
        }
    }
}

// Run identical pedal inputs on the CI road fixture and the installed private pack.
#[cfg(test)]
pub(super) fn assert_drive_and_stop(
    room: &mut MixedRoom,
    w: &mut PhysicsWorld,
    player: &str,
    id: &str,
) {
    let body = w.vehicles[player].body;
    let config = w.vehicles[player].config;
    let deck = w.semis.get(&body).copied();
    assert_eq!(deck.is_some(), config.kingpin().is_some(), "{id}");
    let start = *w.bodies[body].translation();
    let pickup = id == BAJA || crate::vehicle_setup::workshop_truck_config(id).is_some();
    let mut braking_at = None;
    let mut peak_roll = 0_f32;
    for tick in 0..720 {
        let v = w.vehicles.get_mut(player).unwrap();
        v.powertrain.engine_requested = true;
        v.handbrake = 0.;
        let drive = tick > 90 && braking_at.is_none();
        v.throttle = if drive { 0.6 } else { 0. };
        v.brake = if drive { 0. } else { 1. };
        assert!(room.before_step(w));
        w.step(SIMULATION_DT);
        room.after_step(w);
        let car = &w.bodies[body];
        let distance = start.x - car.translation().x;
        let speed = car.linvel().norm();
        if pickup {
            let up = (car.rotation() * Vector::y()).y;
            let roll = (car.rotation() * Vector::x())
                .y
                .atan2(up)
                .abs()
                .to_degrees();
            assert!(up > 0.95 && roll < 6., "{id} roll {roll}");
            peak_roll = peak_roll.max(roll);
            if tick == 90 {
                assert!(distance.abs() < 0.1 && speed < 0.25, "{id} rolled at rest");
                assert_eq!(w.wheels[&body].len(), config.wheels);
                for wheel in &w.wheels[&body] {
                    assert!(wheel.grounded, "{id}");
                    assert!(
                        (wheel.compression - config.suspension_sag).abs() < 0.02,
                        "{id} loaded compression {}",
                        wheel.compression
                    );
                }
            }
        }
        if distance > (if pickup { 15. } else { 5. }) {
            braking_at.get_or_insert((distance, speed));
        }
        if braking_at.is_some() && speed < 0.25
            && deck.is_none_or(|h| w.bodies[h].linvel().norm() < 0.25)
        {
            break;
        }
    }
    let car = &w.bodies[body];
    let (distance, speed) = braking_at.unwrap_or_else(|| panic!("{id} failed to drive"));
    assert!(car.linvel().norm() < 0.25 && !room.halted, "{id}");
    if let Some(h) = deck {
        // Braking pitches the tractor independently. Projecting its pitch down
        // the length of the trailer puts the rear probes above the pavement.
        let trailer = &w.bodies[h];
        assert!(w.native_mixed_ground && trailer.linvel().norm() < 0.25, "{id}");
        for part in [car, trailer] {
            assert!((part.rotation() * Vector::y()).y >= 0.85, "{id}");
        }
        let support = mounted_support(w, config, *car.position(), Some(*trailer.position()));
        assert_eq!(support.pavement, config.wheels, "{id}");
        assert!(w.wheels[&body].iter().all(|wheel| wheel.grounded), "{id}");
        eprintln!("{id} Palm stop with {} paved mounts", support.pavement);
    } else {
        assert_eq!(paved_wheels(w, config, *car.position()), config.wheels, "{id}");
    }
    if pickup {
        let stop = start.x - car.translation().x - distance;
        eprintln!("{id} Palm speed {speed:.2} m/s, braking {stop:.2} m, roll {peak_roll:.2} deg");
        assert!(
            speed > 4. && stop > 0. && stop < speed * speed / 8. + 1.,
            "{id}"
        );
        assert!(w.wheels[&body].iter().all(|wheel| wheel.grounded), "{id}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn regional_work_fleet_tandem_gap_blocks_departure_and_recovery() {
        let (mut w, mut room) = super::super::tests::shoulder_room();
        let id = "stage-garbage-truck";
        // The cutout spans z=25.39..28.39 on one side of the road.
        // Only the last right tire crosses it. The old rear midpoint is clear.
        let gap = [5.5, 1.065, 29.7, 0.];
        assert!(room.spawn_fleet_at(&mut w, "driver", id, "red", gap, true).is_err());
        assert!(!w.vehicles.contains_key("driver"));
        let safe = [5.5, 1.065, 30.5, 0.];
        let h = room.spawn_fleet_at(&mut w, "driver", id, "red", safe, true).unwrap();
        let c = w.vehicles["driver"].config;
        let mut pose = *w.bodies[h].position();
        pose.translation.y = c.nominal_chassis_y(safe[1]);
        assert_eq!(paved_wheels(&w, c, pose), 6);
        pose.translation.z = gap[2];
        assert_eq!(paved_wheels(&w, c, pose), 5);
        assert!(!w.vehicle_recovery_support(c, pose, gap[1]));
        // Both tires of the trailing axle now hang over the void.
        pose.translation.x = 6.7;
        assert_eq!(paved_wheels(&w, c, pose), 4);
        assert!(!w.vehicle_recovery_support(c, pose, gap[1]));
    }

    #[test]
    fn regional_work_fleet_drives_and_stops_without_replacing_a_peer() {
        // Cook the installed Palm deck in public CI. The surrounding private
        // terrain and structures get a separate replay on the signed manifest.
        let (dir, pin, _) = super::super::tests::fixture(false);
        let (mut w, mut room) = open(&dir, &pin).unwrap();
        let bytes = std::fs::read(dir.join("collision.bin")).unwrap();
        std::fs::remove_dir_all(dir).unwrap();
        let groups = InteractionGroups::new(Group::GROUP_1, Group::GROUP_2);
        let mut catalog = Catalog::decode_paged(
            &bytes,
            Sha256::digest(&bytes).into(),
            groups,
            crate::loose_surface::Surface::Dirt as u128,
            crate::weather::pavement::PAVEMENT_TAG,
        )
        .unwrap();
        crossing::install(&mut catalog, groups).unwrap();
        room.swap(&mut w, &Keys::new()).unwrap();
        room.ring = MixedRing::new(catalog);
        room.ring.enable_free_drive();
        room.race = true;
        let pad = crossing::work_departure().unwrap();
        for id in MODELS.iter().map(String::as_str).chain([BAJA, "stage-supra-1998", crate::emergency_vehicle::AMBULANCE_ID]).chain(electra_glide::ids()).chain(ROAD_PILOTS.iter().map(String::as_str)) {
            // The ordinary endpoint must reject an unpinned source.
            assert!(
                room.spawn_palm_vehicle(&mut w, "driver", id, "red")
                    .is_err()
            );
            room.spawn_fleet_at(&mut w, "driver", id, "red", pad, true)
                .unwrap();
            assert!(
                room.spawn_fleet_at(&mut w, "blocked", id, "blue", pad, true)
                    .is_err()
            );
            assert_eq!(w.vehicles.len(), 1);
            assert_drive_and_stop(&mut room, &mut w, "driver", id);
            w.despawn_vehicle_for_player("driver");
        }
    }

    #[test]
    fn regional_work_fleet_tractor_drives_away_from_a_stationary_box() {
        let (mut w, mut room) = recovery_fixture();
        let id = "stage-heavy-truck-01";
        let h = room.spawn_fleet_at(&mut w, "driver", id, "red",
            [4., 1., 250., 0.], true).unwrap();
        let deck = w.semis[&h];
        let v = w.vehicles.get_mut("driver").unwrap();
        v.powertrain.engine_requested = true;
        v.brake = 1.;
        for _ in 0..120 {
            assert!(room.before_step(&mut w));
            w.step(SIMULATION_DT);
            room.after_step(&mut w);
        }
        let v = w.vehicles.get_mut("driver").unwrap();
        v.cockpit.enabled = true;
        v.cockpit.parking_fraction = 1.;
        w.semi_command("driver", "detach").unwrap();
        let parked = *w.bodies[deck].position();
        let start = *w.bodies[h].translation();
        let v = w.vehicles.get_mut("driver").unwrap();
        v.cockpit.enabled = false;
        v.cockpit.parking_fraction = 0.;
        v.brake = 0.;
        v.handbrake = 0.;
        v.throttle = 0.60;
        for _ in 0..300 {
            assert!(room.before_step(&mut w));
            w.step(SIMULATION_DT);
            room.after_step(&mut w);
            assert_eq!(*w.bodies[deck].position(), parked);
            if w.bodies[h].translation().z - start.z > 12. { break; }
        }
        let moved = w.bodies[h].translation().z - start.z;
        assert!(moved > 10. && !room.halted, "tractor moved {moved} m");
        assert_eq!(w.wheels[&h].len(), 4);
        assert!(w.wheels[&h].iter().all(|wheel| wheel.grounded));
        println!("Semi parked {id} tractor_m={moved:.2} box_m=0");
        w.despawn_vehicle_for_player("driver");
        assert!(room.before_step(&mut w));
    }

    #[test]
    fn regional_work_fleet_and_heroes_spawn_with_fitted_tires_and_custom_damping() {
        // Exercise placement on a public test road. Only the signed installation
        // can admit cars through the live player route.
        let (mut w, mut room) = recovery_fixture();
        let setup = json!({"height":2,"spring":-2,"compression":-1,"rebound":0,"front":-1,"rear":-1,
            "tire_setup":{"compound":"rain","front":0,"rear":0}});
        let fleet = MODELS.iter().chain(ROAD_PILOTS.iter()).map(String::as_str)
            .chain([BAJA, "stage-supra-1998", crate::emergency_vehicle::AMBULANCE_ID]);
        for id in crate::hub::WALKING_VEHICLES.into_iter().chain(fleet) {
            let base = crate::vehicle_setup::config_for_vehicle(id)
                .or_else(|| palm_vehicle_config(id)).unwrap_or_else(|| panic!("{id} missing"));
            let config = crate::vehicle_tuning::regional_ride(base, Some(&setup))
                .unwrap_or_else(|e| panic!("{id}: {e}"));
            let body = room.spawn_fitted_at(&mut w, "driver", id, "red", [4., 1., 250., 0.], true, config)
                .unwrap_or_else(|e| panic!("{id}: {e}"));
            let actual = w.vehicles["driver"].config;
            assert_eq!(actual.damper_scale, [0.9, 1.], "{id}");
            assert!(actual.tire_setup.grip(true, 1., 1.).0 > 1., "{id}");
            assert!((actual.nominal_chassis_y(0.) - base.nominal_chassis_y(0.) - 0.02).abs() < 1e-5, "{id}");
            assert_eq!((actual.engine_force, actual.max_speed, actual.wheel_radius),
                (base.engine_force, base.max_speed, base.wheel_radius), "{id}");
            assert_eq!(actual.resources.nos_seconds, 0., "{id}");
            assert_eq!(w.wheels[&body].len(), base.wheels, "{id}");
            assert!(room.before_step(&mut w), "{id}");
            w.despawn_vehicle_for_player("driver");
        }
    }

    #[test]
    fn physical_garage_motorcycle_keeps_rider_mass_off_until_entry_completes() {
        let (mut w, mut room) = recovery_fixture();
        let model = electra_glide::ids().next().unwrap();
        let body = room.spawn_fleet_at(&mut w, "rider", model, "red", [4.,1.,250.,0.], false).unwrap();
        let mut hub = crate::hub::Hub::default();
        w.bodies.propagate_modified_body_positions_to_colliders(&mut w.colliders);
        w.query_pipeline.update(&w.colliders);
        hub.physical_garage = true;
        // Dismount through the ordinary path so both attempts start at the same stance.
        hub.interact("rider", None, model, 1, &mut w).unwrap();
        let parked_mass = w.bodies[body].mass();
        hub.interact("rider", Some("rider"), model, 2, &mut w).unwrap();
        let frame: serde_json::Value = serde_json::from_str(&hub.frame(3, 2, |_| true).unwrap()).unwrap();
        let token = frame["actors"][0]["boarding"].as_u64().unwrap();
        hub.interact("rider", Some(&format!("cancel-entry:{token}")), model, 3, &mut w).unwrap();
        assert_eq!(parked_mass, w.bodies[body].mass());
        hub.interact("rider", Some("rider"), model, 4, &mut w).unwrap();
        let riders = hub.step_with_readiness(&w, 100, |_, _, _, _| true);
        assert_eq!(riders, ["rider"]);
        for id in riders { crate::hub::set_rider(&mut w, &id, true); }
        assert!((w.bodies[body].mass() - parked_mass - 80.).abs() < 0.01);
    }

    #[test]
    fn physical_garage_supports_a_driver_and_two_walkers_without_replacing_their_cars() {
        let (mut w, mut room) = recovery_fixture();
        let mut hub = crate::hub::Hub::default();
        let config = crate::vehicle_setup::config_for_vehicle("brz").unwrap();
        let players = ["driver", "left", "right"];
        assert_eq!(players.len(), crate::world::circuit_mixed::FREE_DRIVE_DRIVERS);
        let mut bodies = Vec::new();
        for (index, id) in players.into_iter().enumerate() {
            let at = [4., 1., 250. + 13. * index as f32, 0.];
            let body = room.spawn_fitted_at(&mut w, id, "brz", "red", at, false, config).unwrap();
            bodies.push((id, body, at));
            hub.arrive(id, &mut w, None, |_| true).unwrap();
            assert!(hub.walking(id));
            assert!(hub.interact(id, Some(id), "brz", 0, &mut w).is_err());
        }
        for _ in 0..60 {
            assert!(room.before_step_with_walkers(&mut w, hub.walker_positions()));
            w.step(SIMULATION_DT);
            room.after_step(&mut w);
        }
        for (id, handle, [x, y, z, _]) in bodies {
            assert_eq!(w.vehicles[id].body, handle);
            let [px, py, pz, _] = room.parked_pose(&w, id).unwrap();
            assert!((px-x).hypot(pz-z) < 0.5 && (py-y).abs() < 0.05);
            assert!(hub.standing_checkpoint(id, &w).is_some());
        }
        let saved = room.parked_pose(&w, "driver").unwrap();
        assert!(room.spawn_fitted_at(&mut w, "fourth", "brz", "red", saved, false, config).is_err());
        let standing = hub.standing_checkpoint("driver", &w).unwrap();
        hub.remove("driver");
        w.despawn_vehicle_for_player("driver");
        room.spawn_fitted_at(&mut w, "driver", "brz", "red", saved, false, config).unwrap();
        hub.arrive("driver", &mut w, Some(standing), |_| true).unwrap();
        assert_eq!(hub.standing_checkpoint("driver", &w), Some(standing));
    }

    #[test]
    fn regional_garage_fleet_checks_bay_and_keeps_a_peer_in_place() {
        let (mut w, mut live) = recovery_fixture();
        let site = [4., 1., 250., 0.];
        let other = [4., 1., 325., 0.];
        assert!(
            live.spawn_garage_vehicle(&mut w, "a", BAJA, "red", Some((site, "family_garage")))
                .is_err()
        );
        assert!(live.installation().get("palm_launch").is_none());
        let before = live.active.clone();
        assert!(
            live.spawn_fleet_at(&mut w, "a", BAJA, "red", [4., 30., 250., 0.], false)
                .is_err()
        );
        assert_eq!(live.active, before);
        assert!(w.vehicles.is_empty());
        let a = live
            .spawn_fleet_at(&mut w, "a", BAJA, "red", site, false)
            .unwrap();
        let start = *w.bodies[a].position();
        assert!(
            live.spawn_fleet_at(&mut w, "b", BAJA, "blue", site, false)
                .is_err()
        );
        let b = live
            .spawn_fleet_at(&mut w, "b", BAJA, "blue", other, true)
            .unwrap();
        assert_ne!(a, b);
        assert_eq!(*w.bodies[a].position(), start);
        assert!(live.before_step(&mut w));
        assert!(live.palm_destination(&mut w, "a", "palm-launch").is_err());
        assert!(w.vehicles.len() == 2 && !live.halted);
    }

    #[test]
    #[ignore = "requires the pinned private mixed collision pack"]
    fn regional_garage_fleet_installed_home_and_solo_brake() {
        let dir = std::env::var("AVENLAB_PALM_TEST_DIR").unwrap();
        let (mut w, mut room) = open(std::path::Path::new(&dir), POINT_LOMA_MANIFEST).unwrap();
        w.set_combat_allowed(false);
        let receipt = room.installation();
        assert_eq!(receipt["palm_launch"]["id"], "palm-launch");
        assert_eq!(receipt["palm_station_point"]["id"], "palm-station");
        assert_eq!(receipt["palm_fleet_teleport"], 1);
        assert_eq!(receipt["palm_foot_teleport"], 1);
        let bay = w
            .active_map_definition()
            .unwrap()
            .authored_layout
            .as_ref()
            .unwrap()
            .objects
            .iter()
            .find(|it| it.id == "residence-logan-home-bay")
            .unwrap();
        let [x, y, z] = bay.position;
        let home = ([x, y - 0.003, z, bay.yaw.to_radians()], "family_garage");
        for model in [BAJA, "stage-supra-1998"].into_iter().chain(MODELS.iter().map(String::as_str)).chain(electra_glide::ids()).chain(ROAD_PILOTS.iter().map(String::as_str)) {
            let (h, origin) = room
                .spawn_garage_vehicle(&mut w, "driver", model, "red", Some(home))
                .unwrap_or_else(|e| panic!("{model} garage: {e}"));
            let at = *w.bodies[h].translation();
            let [sx, _, sz, _] = if origin == "family_garage" {
                home.0
            } else {
                LOGAN_STREET
            };
            assert!((at.x - sx).hypot(at.z - sz) < 0.02);
            let fuel = w.vehicles["driver"].powertrain.fuel_liters;
            if model == BAJA {
                for site in receipt["palm_teleports"].as_array().unwrap().iter()
                    .chain(std::iter::once(&receipt["palm_station_point"])) {
                    let point = site["id"].as_str().unwrap();
                    let pose = room.palm_destination(&mut w, "driver", point).unwrap();
                    let (drop, yaw) = crate::world::regional_mixed_room::drop_pose(&w, "driver", pose);
                    let feet = crate::hub::travel::landing(&w, "driver", drop, yaw);
                    assert!(feet.is_some_and(|feet| room.walker_ready(feet.into())), "{point} landing");
                    room.delivery_lane(&mut w, drop, yaw).unwrap_or_else(|e| panic!("{point}: {e}"));
                    assert!(room.before_step(&mut w));
                }
            }
            let target = room
                .palm_destination(&mut w, "driver", "palm-launch")
                .unwrap_or_else(|e| panic!("{model} travel: {e}"));
            assert_eq!(*w.bodies[h].translation(), at);
            assert_eq!(w.vehicles["driver"].powertrain.fuel_liters, fuel);
            w.relocate_vehicle("driver", target);
            room.hold_palm_landing(h, target.translation.vector);
            for _ in 0..45 {
                assert!(room.before_step(&mut w));
                w.step(SIMULATION_DT);
                room.after_step(&mut w);
            }
            assert!(w.wheels[&h].iter().all(|wheel| wheel.grounded), "{model}");
            assert!((*w.bodies[h].translation() - target.translation.vector).norm() < 0.5);
            if crate::hub::travel::WALKING_MODELS.contains(&model) {
                let mut hub = crate::hub::Hub::default();
                hub.interact("driver", None, model, 45, &mut w).unwrap();
                assert!(hub.walking("driver"));
                hub.interact("driver", Some("driver"), model, 46, &mut w).unwrap();
                assert!(!hub.walking("driver"));
            }
            if road_pilot(model) {
                assert_drive_and_stop(&mut room, &mut w, "driver", model);
            }
            eprintln!("{model}: {origin} to Palm, {} contacts down", w.wheels[&h].len());
            w.despawn_vehicle_for_player("driver");
            if matches!(model, "review-miata-mx5-base" | "review-civic-ek9-spoon" | "review-wrx-sti-sti") {
                assert_eq!(origin, "family_garage");
                let (back, returned_origin) = room
                    .spawn_garage_vehicle(&mut w, "driver", model, "red", Some(home))
                    .unwrap_or_else(|e| panic!("{model} home re-entry: {e}"));
                assert_eq!(returned_origin, "family_garage");
                let pos = *w.bodies[back].translation();
                assert!((pos.x - home.0[0]).hypot(pos.z - home.0[2]) < 0.02);
                assert_eq!(w.wheels[&back].len(), 4);
                for _ in 0..45 {
                    crate::hub::park(&mut w, "driver");
                    assert!(room.before_step(&mut w));
                    w.step(SIMULATION_DT);
                    room.after_step(&mut w);
                }
                assert!(w.wheels[&back].iter().all(|wheel| wheel.grounded));
                assert!(!room.halted);
                eprintln!("{model}: home re-entry, four tires down");
                w.despawn_vehicle_for_player("driver");
            }
        }

        // The coupé has animated doors. Its walker keeps control until the
        // full entry sequence has finished on the installed road.
        let grid = crossing::work_departure().unwrap();
        room.spawn_staging_grid(&mut w, "driver", "brz", "red", grid).unwrap();
        for _ in 0..90 {
            crate::hub::park(&mut w, "driver");
            assert!(room.before_step(&mut w));
            w.step(SIMULATION_DT);
            room.after_step(&mut w);
        }
        let mut hub = crate::hub::Hub::default();
        hub.interact("driver", None, "brz", 90, &mut w).unwrap();
        for tick in 91..=450 { hub.step(&w, tick); }
        assert!(hub.can_travel("driver"));
        hub.interact("driver", Some("driver"), "brz", 450, &mut w).unwrap();
        assert!(hub.walking("driver"));
        hub.step(&w, 800);
        assert!(!hub.walking("driver"));
    }

    #[test]
    fn regional_work_fleet_protects_roll_and_braking_windows() {
        assert_eq!(
            footprint(&crate::vehicle_setup::config_for_vehicle("brz").unwrap()),
            3.05
        );
        for rejected in [
            "stage-forklift",
            "stage-tatra-815",
            "stage-zbl-excavator",
            "stage-semi-truck-white-trailer",
            "review-tacoma-trd-pro-2024",
            "review-w09-wrecker",
            "review-w09-trx-recovery",
            "review-wrx-sti-spec-c",
            "brz",
            "",
        ] {
            assert!(!palm_vehicle(rejected));
            assert!(palm_vehicle_config(rejected).is_none());
        }
        assert_eq!(MODELS.len(), 22);
        for van in ["review-vito-ambulance", "review-shvan-92"] {
            assert!(work_vehicle(van) && !road_pilot(van));
            assert!(crate::emergency_vehicle::has_signals(van));
            assert_eq!(palm_vehicle_config(van).unwrap().resources.nos_seconds, 0.);
        }
        assert!(work_vehicle("review-s730-2016"));
        assert!(!road_pilot("review-s730-2016"));
        assert!(work_vehicle("review-cars3-ford-f-150-raptor"));
        assert!(work_vehicle("review-f450-platinum"));
        assert!(work_vehicle("review-cars3-2021-ram-1500-trx"));
        assert!(work_vehicle("review-colorado-z71"));
        assert!(work_vehicle("review-silverado-centennial"));
        assert!(work_vehicle("review-f150-raptor-crew"));
        assert!(work_vehicle("review-lightbody-85"));
        assert!(work_vehicle("review-valley-32"));
        assert!(!road_pilot("review-valley-32"));
        assert!(work_vehicle("review-tactical-44"));
        assert!(!road_pilot("review-tactical-44"));
        assert!(!work_vehicle(BAJA));
        let ems = crate::emergency_vehicle::AMBULANCE_ID;
        assert!(!work_vehicle(ems) && !road_pilot(ems));
        let ambulance = palm_vehicle_config(ems).expect("admitted EMS chassis");
        assert_eq!(ambulance.mass, 4200.);
        assert_eq!(ambulance.resources.nos_seconds, 0.);
        assert_eq!(ROAD_PILOTS.len(), 4);
        for name in fleet_models() {
            assert!(crate::hub::travel::WALKING_MODELS.contains(&name), "{name} must support on-foot entry");
            if road_pilot(name) {
                assert!(!crate::hub::travel::VEHICLES.contains(&name), "{name} must not gain delivery privileges");
            }
        }
        let model = "review-miata-mx5-mx5";
        assert!(road_pilot(model) && !work_vehicle(model));
        let miata = palm_vehicle_config(model).unwrap();
        assert_eq!(miata.mass, 1060.);
        assert!(!miata.motorcycle && miata.resources.nos_seconds == 0.);
        let base_id = "review-miata-mx5-base";
        assert!(road_pilot(base_id) && !work_vehicle(base_id));
        let base = palm_vehicle_config(base_id).unwrap();
        assert_eq!(base.mass, miata.mass);
        assert_eq!(base.chassis_half_extents, miata.chassis_half_extents);
        assert_eq!(base.max_speed, miata.max_speed);
        assert!(!base.motorcycle && base.resources.nos_seconds == 0.);
        let civic_id = "review-civic-ek9-spoon";
        assert!(road_pilot(civic_id) && !work_vehicle(civic_id));
        let civic = palm_vehicle_config(civic_id).unwrap();
        assert_eq!(civic.mass, 1050.);
        assert_eq!(civic.max_speed, 49.);
        assert!(!civic.motorcycle && civic.resources.nos_seconds == 0.);
        let wrx_id = "review-wrx-sti-sti";
        assert!(road_pilot(wrx_id) && !work_vehicle(wrx_id));
        let wrx = palm_vehicle_config(wrx_id).unwrap();
        assert_eq!(wrx.mass, 1520.);
        assert_eq!(wrx.max_speed, 56.);
        assert!(!wrx.motorcycle && wrx.resources.nos_seconds == 0.);
        let [x, _, z, yaw] = crossing::work_departure().unwrap();
        assert!(yaw.sin() < -0.99);
        for id in MODELS.iter().map(String::as_str).chain([BAJA, ems]).chain(electra_glide::ids()).chain(ROAD_PILOTS.iter().map(String::as_str)) {
            assert!(palm_vehicle(id));
            let c = palm_vehicle_config(id).unwrap();
            assert!(c.wheeled_ground() && c.resources.nos_seconds == 0.);
            let r = footprint(&c);
            let [a, b, l] = c.chassis_half_extents;
            assert!(r > f64::from(a.hypot(b).hypot(l)));
            for angle in [yaw, 0., 0.78, 2.45] {
                let (s, cos) = angle.sin_cos();
                let (vx, vz) = (c.max_speed * s, c.max_speed * cos);
                let ahead = race_window(x, z, vx, vz, true, r).unwrap();
                assert!(body_pages(x, z, 0., 0., r).unwrap().is_subset(&ahead));
                assert!(
                    body_pages(x + vx * SIMULATION_DT, z + vz * SIMULATION_DT, 0., 0., r)
                        .unwrap()
                        .is_subset(&ahead)
                );
            }
        }
    }
}
