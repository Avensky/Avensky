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

fn road_pilot(model: &str) -> bool {
    ROAD_PILOTS.iter().any(|id| id == model)
}

fn work_vehicle(model: &str) -> bool {
    MODELS.iter().any(|id| id == model)
}

// No. 27 shares pavement and admission checks with the work fleet, never its jobs.
pub(super) const BAJA: &str = "review-tacoma-baja";

pub(crate) fn palm_vehicle(model: &str) -> bool {
    model == BAJA || model == "stage-supra-1998" || model == crate::emergency_vehicle::AMBULANCE_ID
        || work_vehicle(model) || road_pilot(model) || electra_glide::ids().any(|id| id == model)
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
    f64::from(r).max(3.05)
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
        if w.vehicles.contains_key(id) || w.vehicles.len() >= 2 {
            return Err("Leave your current drive or wait for a free slot in Free Drive.".into());
        }
        Ok(())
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
        let result = if support.fixed == 4 && (!street || support.pavement == 4) {
            // Also tests the padded hull, occupancy and wheel support at spawn height.
            w.spawn_vehicle_at_site(id.into(), model, team, config, None, Some(grid))
        } else {
            Err("All four tires need support at departure.".into())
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
                assert_eq!(w.wheels[&body].len(), 4);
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
        if braking_at.is_some() && speed < 0.25 {
            break;
        }
    }
    let car = &w.bodies[body];
    let (distance, speed) = braking_at.unwrap_or_else(|| panic!("{id} failed to drive"));
    assert!(car.linvel().norm() < 0.25 && !room.halted, "{id}");
    if id == "stage-supra-1998" {
        let stop = start.x - car.translation().x - distance;
        eprintln!("A80 speed={speed:.3} m/s distance={distance:.3} m braking={stop:.3} m final={:.3} m/s", car.linvel().norm());
        assert!(speed > 0.5 && stop > 0.);
    }
    assert_eq!(paved_wheels(w, config, *car.position()), 4, "{id}");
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
            assert_eq!(w.wheels[&body].len(), 4, "{id}");
            assert!(room.before_step(&mut w), "{id}");
            w.despawn_vehicle_for_player("driver");
        }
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
    fn regional_a80_home_and_palm() {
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
        let model = "stage-supra-1998";
        let base = palm_vehicle_config(model).unwrap();
        let mud = json!({"height":2,"spring":0,"compression":1,"rebound":-1,"front":-1,"rear":-1,
            "tire_setup":{"compound":"mud","front":0,"rear":0,"width":1,"sidewall":2,"pressure":-1}});
        for setup in [None, Some(&mud)] {
            let config = crate::vehicle_tuning::regional_ride(base, setup).unwrap();
            assert_eq!(config.resources.nos_seconds, 0.);
            assert_eq!(config.max_speed, base.max_speed);
            assert_eq!(config.engine_force, base.engine_force);
            assert_eq!(config.wheel_radius, base.wheel_radius);
            for pass in 0..2 {
                let (h, origin) = room.spawn_fitted_garage_vehicle(&mut w, "driver", model, "red", Some(home), config).unwrap();
                assert_eq!(origin, "family_garage");
                let pos = *w.bodies[h].translation();
                assert!((pos.x - home.0[0]).hypot(pos.z - home.0[2]) < 0.02);
                for _ in 0..45 {
                    crate::hub::park(&mut w, "driver");
                    assert!(room.before_step(&mut w));
                    w.step(SIMULATION_DT);
                    room.after_step(&mut w);
                }
                assert_eq!(w.wheels[&h].len(), 4);
                assert!(w.wheels[&h].iter().all(|wheel| wheel.grounded));
                eprintln!("A80 fitted={} home pass={pass}, four grounded", setup.is_some());
                if pass == 0 {
                    let home_start = *w.bodies[h].translation();
                    let mut at_brake = None;
                    for tick in 0..800 {
                        let v = w.vehicles.get_mut("driver").unwrap();
                        v.powertrain.engine_requested = true;
                        v.handbrake = 0.;
                        v.steer = 0.;
                        let driving = tick > 75 && at_brake.is_none();
                        v.throttle = if driving { 0.45 } else { 0. };
                        v.brake = if driving { 0. } else { 1. };
                        assert!(room.before_step(&mut w));
                        w.step(SIMULATION_DT);
                        room.after_step(&mut w);
                        let rigid = &w.bodies[h];
                        let dz = rigid.translation().z - home_start.z;
                        let speed = rigid.linvel().norm();
                        assert!((rigid.translation().x-home_start.x).abs() < 0.4);
                        assert!(rigid.rotation().transform_vector(&Vector::y()).y > 0.95);
                        if dz >= 8.0 {
                            at_brake.get_or_insert((speed, dz));
                        }
                        if at_brake.is_some() && speed < 0.25 { break; }
                    }
                    let exit = *w.bodies[h].translation();
                    let (speed, dz) = at_brake.expect("did not clear bay");
                    let travel = exit.z - home_start.z;
                    let end_speed = w.bodies[h].linvel().norm();
                    eprintln!("A80 driveway fitted={} total={travel:.3} m speed={speed:.3} m/s braking={:.3} m final={end_speed:.3} m/s", setup.is_some(),travel-dz);
                    assert!(speed > 1. && travel > dz && travel < 14. && end_speed < 0.25);
                    assert!(w.wheels[&h].iter().all(|wheel| wheel.grounded));
                    let at = *w.bodies[h].translation();
                    let fuel = w.vehicles["driver"].powertrain.fuel_liters;
                    let target = room.palm_destination(&mut w, "driver", "palm-launch").unwrap();
                    assert_eq!(*w.bodies[h].translation(), at);
                    assert_eq!(w.vehicles["driver"].powertrain.fuel_liters, fuel);
                    w.relocate_vehicle("driver", target);
                    room.hold_palm_landing(h, target.translation.vector);
                    for _ in 0..45 {
                        assert!(room.before_step(&mut w));
                        w.step(SIMULATION_DT);
                        room.after_step(&mut w);
                    }
                    assert!(w.wheels[&h].iter().all(|wheel| wheel.grounded));
                    assert_drive_and_stop(&mut room, &mut w, "driver", model);
                    assert!(w.wheels[&h].iter().all(|wheel| wheel.grounded));
                }
                assert!(!room.halted);
                w.despawn_vehicle_for_player("driver");
            }
        }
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
            eprintln!("{model}: {origin} to Palm, four tires down");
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
        assert_eq!(MODELS.len(), 13);
        assert!(work_vehicle("review-cars3-ford-f-150-raptor"));
        assert!(work_vehicle("review-f450-platinum"));
        assert!(work_vehicle("review-cars3-2021-ram-1500-trx"));
        assert!(!work_vehicle(BAJA));
        let ems = crate::emergency_vehicle::AMBULANCE_ID;
        assert!(!work_vehicle(ems) && !road_pilot(ems));
        let ambulance = palm_vehicle_config(ems).expect("admitted EMS chassis");
        assert_eq!(ambulance.mass, 4200.);
        assert_eq!(ambulance.resources.nos_seconds, 0.);
        assert_eq!(ROAD_PILOTS.len(), 4);
        let model = "review-miata-mx5-mx5";
        assert!(road_pilot(model) && !work_vehicle(model));
        assert!(!crate::hub::travel::WALKING_MODELS.contains(&model));
        let miata = palm_vehicle_config(model).unwrap();
        assert_eq!(miata.mass, 1060.);
        assert!(!miata.motorcycle && miata.resources.nos_seconds == 0.);
        let base_id = "review-miata-mx5-base";
        assert!(road_pilot(base_id) && !work_vehicle(base_id));
        assert!(!crate::hub::travel::WALKING_MODELS.contains(&base_id));
        let base = palm_vehicle_config(base_id).unwrap();
        assert_eq!(base.mass, miata.mass);
        assert_eq!(base.chassis_half_extents, miata.chassis_half_extents);
        assert_eq!(base.max_speed, miata.max_speed);
        assert!(!base.motorcycle && base.resources.nos_seconds == 0.);
        let civic_id = "review-civic-ek9-spoon";
        assert!(road_pilot(civic_id) && !work_vehicle(civic_id));
        assert!(!crate::hub::travel::WALKING_MODELS.contains(&civic_id));
        let civic = palm_vehicle_config(civic_id).unwrap();
        assert_eq!(civic.mass, 1050.);
        assert_eq!(civic.max_speed, 49.);
        assert!(!civic.motorcycle && civic.resources.nos_seconds == 0.);
        let wrx_id = "review-wrx-sti-sti";
        assert!(road_pilot(wrx_id) && !work_vehicle(wrx_id));
        assert!(!crate::hub::travel::WALKING_MODELS.contains(&wrx_id));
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
