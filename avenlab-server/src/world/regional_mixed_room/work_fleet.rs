//! Stock vehicles enter from the Garage at a fixed, supported point on
//! Palm. This admission is separate from the BRZ-only development grids.
use super::*;
use crate::vehicle_state::VehicleConfig;
use std::sync::LazyLock;

static MODELS: LazyLock<Vec<String>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../../assets/regional-work-fleet.json")).expect("work fleet")
});

fn work_vehicle(model: &str) -> bool {
    MODELS.iter().any(|id| id == model)
}

// No. 27 shares pavement and admission checks with the work fleet, never its jobs.
pub(super) const BAJA: &str = "review-tacoma-baja";

pub(crate) fn palm_vehicle(model: &str) -> bool {
    model == BAJA || work_vehicle(model)
}

pub(crate) fn palm_vehicle_config(model: &str) -> Option<VehicleConfig> {
    if !palm_vehicle(model) {
        return None;
    }
    crate::vehicle_setup::workshop_truck_config(model)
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
    pub(crate) fn spawn_palm_vehicle(
        &mut self,
        w: &mut PhysicsWorld,
        id: &str,
        model: &str,
        team: &str,
    ) -> Result<RigidBodyHandle> {
        if !self.race
            || self.manifest != POINT_LOMA_MANIFEST
            || self.halted
            || !w.native_mixed_ground
            || w.active_map_id() != Some("binational_practice")
            || !palm_vehicle(model)
            || !self.valid_structures(w)
        {
            return Err("This vehicle requires the current Palm Avenue installation.".into());
        }
        if w.vehicles.contains_key(id) || w.vehicles.len() >= 2 {
            return Err("Leave your current drive or wait for a free slot on Palm Avenue.".into());
        }
        let grid = crossing::work_departure().ok_or("Palm Avenue departure is unavailable.")?;
        self.spawn_palm_at(w, id, model, team, grid)
    }

    fn spawn_palm_at(
        &mut self,
        w: &mut PhysicsWorld,
        id: &str,
        model: &str,
        team: &str,
        grid: [f32; 4],
    ) -> Result<RigidBodyHandle> {
        let config = palm_vehicle_config(model).ok_or("Choose a stock Palm Avenue vehicle.")?;
        let [x, road, z, yaw] = grid;
        let radius = footprint(&config);
        for other in w.vehicles.values() {
            let body = w.bodies.get(other.body).ok_or("Vehicle unavailable.")?;
            let p = body.translation();
            let speed = body.linvel().norm();
            let gap = (radius + footprint(&other.config)) as f32;
            if (p.x - x).hypot(p.z - z) <= gap + 2. + speed * 2. + speed * speed / 12. {
                return Err("Wait for the Palm Avenue launch lane to clear.".into());
            }
        }
        let pad =
            race_window(x, z, 0., 0., true, radius).ok_or("Invalid vehicle footprint.")?;
        let previous = self.active.clone();
        let mut wanted = previous.clone();
        wanted.extend(&pad);
        self.swap(w, &wanted)?;
        let pose = Isometry::new(
            vector![x, config.nominal_chassis_y(road), z],
            vector![0., yaw, 0.],
        );
        let result = if paved_wheels(w, config, pose) == 4 {
            // Also tests the padded hull, occupancy and wheel support at spawn height.
            w.spawn_vehicle_at_site(id.into(), model, team, config, None, Some(grid))
        } else {
            Err("All four tire contacts need pavement on Palm Avenue.".into())
        };
        match result {
            Ok(body) => {
                // This one fixed departure doubles as the server's reset point.
                self.pins.extend(pad);
                self.hold_palm_landing(body, *w.bodies[body].translation());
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
        for id in MODELS.iter().map(String::as_str).chain([BAJA]) {
            // The ordinary endpoint must reject an unpinned source.
            assert!(room.spawn_palm_vehicle(&mut w, "driver", id, "red").is_err());
            room.spawn_palm_at(&mut w, "driver", id, "red", pad)
                .unwrap();
            assert!(
                room.spawn_palm_at(&mut w, "blocked", id, "blue", pad)
                    .is_err()
            );
            assert_eq!(w.vehicles.len(), 1);
            assert_drive_and_stop(&mut room, &mut w, "driver", id);
            w.despawn_vehicle_for_player("driver");
        }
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
            "brz",
            "",
        ] {
            assert!(!palm_vehicle(rejected));
            assert!(palm_vehicle_config(rejected).is_none());
        }
        assert_eq!(MODELS.len(), 10);
        assert!(!work_vehicle(BAJA));
        let [x, _, z, yaw] = crossing::work_departure().unwrap();
        assert!(yaw.sin() < -0.99);
        for id in MODELS.iter().map(String::as_str).chain([BAJA]) {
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
