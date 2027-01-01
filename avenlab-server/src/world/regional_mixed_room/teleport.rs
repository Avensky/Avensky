//! Named Palm Avenue review points on the signed staging collision release.
use super::*;

fn sites() -> [(&'static str, &'static str, [f32; 4]); 11] {
    [
        ("exit-5a-inside", "Exit 5A · Inside lane", palm::grid(true)),
        ("exit-5a-outside", "Exit 5A · Outside lane", palm::grid(false)),
        ("palm-signal", "Palm Avenue · Signal approach", palm::signal()),
        // Keep the complete stationary window north of the southern tile seam.
        ("palm-east", "Palm Avenue · Looking east", [6888., 10.9, 14661.65, std::f32::consts::FRAC_PI_2]),
        ("palm-north-left", "I-5 N · Left to Palm West", palm::north_grid(true)),
        ("palm-north-straight", "I-5 N · Return to freeway", palm::north_grid(false)),
        ("palm-underpass", "I-5 N · Under Palm", [7101.425, 3.2539, 14726., std::f32::consts::PI + 0.17]),
        ("palm-west", "Palm Avenue · Looking west", [7220., 8.56, 14652., -std::f32::consts::FRAC_PI_2]),
        // Pinned to the southbound wheel guide before the sharper Donax bend.
        ("saturn-south", "Saturn Blvd · South to Donax", [6502.5074, 1.6329, 14738.7401, 0.3083]),
        ("palm-flyover", "Palm Avenue · I-5 N flyover", [6740., 6.45, 14673.15, 1.60141]),
        ("palm-merge", "I-5 N · Merge to Main Street", palm::merge_grid()),
    ]
}

pub(super) fn points() -> Value {
    Value::Array(sites().into_iter().map(|(id, label, [x, _, z, _])|
        json!({"id":id, "label":label, "x":x, "z":z})).collect())
}

// Keep the original eleven road pins stable for older clients. The
// staging receipt advertises the paired bend separately from that list.
fn bend_sites() -> [(&'static str, &'static str, [f32; 4]); 2] {
    [
        ("i5-bend-south", "I-5 S · Toward Coronado Ave", [7097.675, 4.9429, 14844., 0.300]),
        ("i5-bend-north", "I-5 N · Toward Palm Ave", [7420.39, 8.6486, 15325.924, std::f32::consts::PI + 0.716]),
    ]
}

pub(super) fn bend_points() -> Value {
    Value::Array(bend_sites().into_iter().map(|(id, label, [x, _, z, _])|
        json!({"id":id, "label":label, "x":x, "z":z})).collect())
}

const LAUNCH: &str = "palm-launch";
const STATION: &str = "palm-station";
// Face north on the driveway so the first on-foot landing probe finds
// the garden's west sidewalk. Leave the eleven numbered road pins intact.
const STATION_GRID: [f32; 4] = [7454.5, 12.4, 14639.6, std::f32::consts::PI];

pub(super) fn station_point() -> Value {
    let [x, _, z, _] = STATION_GRID;
    json!({"id":STATION, "label":"Palm Station · Garden court", "x":x, "z":z})
}

pub(super) fn launch_point() -> Option<Value> {
    let [x, _, z, _] = crossing::work_departure()?;
    Some(json!({"id":LAUNCH, "label":"Palm Avenue · Fleet start", "x":x, "z":z}))
}

impl MixedRoom {
    pub(crate) fn hold_palm_landing(&mut self, body: RigidBodyHandle, point: Vector<f32>) {
        self.palm_hold = Some((body, point));
    }

    // Input snapshots replace both pedals every tick, even while looking
    // at the map. Use the normal service brake so the suspension can settle.
    // Never change the player's parking brake, gear or original reset point.
    pub(super) fn hold_palm_brake(&mut self, w: &mut PhysicsWorld) {
        let Some((handle, start)) = self.palm_hold.take() else { return };
        let Some(car) = w.vehicles.values_mut().find(|v| v.body == handle) else { return };
        let Some(body) = w.bodies.get(handle) else { return };
        if car.throttle.abs() > 0.05 || car.carried_by.is_some() || car.yard_custody
            || (*body.translation() - start).norm() > 1.
        {
            return;
        }
        car.throttle = 0.;
        car.brake = 1.;
        self.palm_hold = Some((handle, start));
    }

    pub(crate) fn palm_destination(
        &mut self, w: &mut PhysicsWorld, id: &str, point: &str,
    ) -> Result<Isometry<f32>> {
        if !self.race || self.halted || self.manifest != POINT_LOMA_MANIFEST
            || !w.native_mixed_ground || w.active_map_id() != Some("binational_practice")
            || w.vehicles.len() != 1 || !w.vehicles.contains_key(id) || !self.valid_structures(w)
        {
            return Err("Palm Avenue needs the current staging road installation.".into());
        }
        let grid = if point == LAUNCH {
            crossing::work_departure()
        } else if point == STATION {
            Some(STATION_GRID)
        } else {
            sites().into_iter().chain(bend_sites()).find(|s| s.0 == point).map(|s| s.2)
        }.ok_or("Unknown Palm Avenue point.")?;
        let pose = self.load_destination(w, id, grid)?;
        self.previous.remove(id);
        self.supported.remove(id);
        Ok(pose)
    }

    fn load_destination(
        &mut self, w: &mut PhysicsWorld, id: &str, grid: [f32; 4],
    ) -> Result<Isometry<f32>> {
        // Keep the occupied pages live until all target checks pass. The
        // normal before_step retires the old window after a successful move.
        let previous = self.active.clone();
        let mut wanted = previous.clone();
        let config = w.vehicles.get(id).ok_or("Get into your vehicle first.")?.config;
        wanted.extend(race_window(grid[0], grid[2], 0., 0., true, footprint(&config))
            .ok_or("Invalid road point.")?);
        self.swap(w, &wanted).map_err(|_| "Road tiles are unavailable at this point.")?;
        let Some(pose) = supported_pose(w, id, grid) else {
            if self.swap(w, &previous).is_err() {
                self.halted = true;
            }
            return Err("No clear landing with all wheels supported at this point.".into());
        };
        Ok(pose)
    }

    // A longbed uses more space than the car. Check the road along the
    // whole approach, the cab and bed height, and the two tire tracks.
    pub(crate) fn delivery_lane(&mut self, w:&mut PhysicsWorld, drop:[f32;3], yaw:f32) -> Result<f32> {
        let (sin, cos) = yaw.sin_cos();
        let [x, ground, z] = drop;
        let mut wanted = self.active.clone();
        for offset in [-9., -4., 1., 6., 11., 16.] {
            wanted.extend(pages(x+offset*sin, z+offset*cos, 0., 0.).ok_or("No delivery lane here.")?);
        }
        self.swap(w, &wanted).map_err(|_| "This road is too short for a longbed.")?;
        let clear = "No clear longbed route at this stop. Try another point.";
        let height = |along:f32, side:f32, y:f32| {
            let ray = Ray::new(point![x+along*sin+side*cos,y+1.,z+along*cos-side*sin],-Vector::y());
            let (handle, hit) = w.query_pipeline.cast_ray_and_get_normal(
                &w.bodies, &w.colliders, &ray, 2., true, QueryFilter::only_fixed().exclude_sensors())?;
            (native_pavement(&w.colliders[handle]) && hit.normal.y >= 0.94 && hit.time_of_impact > 0.01)
                .then_some(ray.origin.y - hit.time_of_impact)
        };
        let grade = (height(8.,0.,ground).ok_or(clear)? - ground)/8.;
        for i in -9..=17 {
            let along = i as f32;
            let y = ground + along * grade;
            for side in [0.,-1.1,1.1] {
                if (height(along,side,y).ok_or(clear)?-y).abs() > 0.27 { return Err(clear.into()); }
            }
            let at = Isometry::new(vector![x+along*sin,y+2.16,z+along*cos],Vector::y()*yaw);
            if w.query_pipeline.intersection_with_shape(
                &w.bodies,&w.colliders,&at,&Cuboid::new(vector![2.,1.8,0.55]),
                QueryFilter::default().exclude_sensors(),
            ).is_some() {
                return Err(clear.into());
            }
        }
        Ok(grade)
    }
}

pub(crate) fn drop_pose(w:&PhysicsWorld, id:&str, pose:Isometry<f32>) -> ([f32;3],f32) {
    let config = w.vehicles[id].config;
    let clearance = config.nominal_chassis_y(0.).max(0.05 - config.chassis_floor_y());
    let p = pose.translation.vector;
    let forward = pose.rotation * Vector::z();
    let ground = p.y - clearance / (pose.rotation * Vector::y()).y;
    ([p.x,ground,p.z],forward.x.atan2(forward.z))
}

fn supported_pose(w: &PhysicsWorld, id: &str, [x, hint, z, yaw]: [f32; 4]) -> Option<Isometry<f32>> {
    let car = w.vehicles.get(id)?;
    let config = car.config;
    // Probe just the named elevation, never the highest surface of a stack.
    let ray = Ray::new(point![x, hint + 0.5, z], -Vector::y());
    let (handle, hit) = w.query_pipeline.cast_ray_and_get_normal(
        &w.bodies, &w.colliders, &ray, 1., true, QueryFilter::only_fixed().exclude_sensors(),
    )?;
    if !native_pavement(&w.colliders[handle]) || hit.normal.y < 0.9 || hit.time_of_impact <= 0.01 {
        return None;
    }
    let road = ray.origin.y - hit.time_of_impact;
    let forward = vector![yaw.sin(), 0., yaw.cos()];
    let tangent = forward - hit.normal * forward.dot(&hit.normal);
    let clearance = config.nominal_chassis_y(0.).max(0.05 - config.chassis_floor_y());
    let pose = Isometry::from_parts(
        vector![x, road + clearance / hit.normal.y, z].into(),
        Rotation::face_towards(&tangent, &hit.normal),
    );
    (paved_wheels(w, config, pose) == config.wheels
        && w.vehicle_recovery_support(config, pose, road)
        && w.vehicle_pose_clear(car.body, config, pose)
        && !w.coast.as_ref().is_some_and(|c| c.hazard(&pose.translation.vector, road).is_some()))
        .then_some(pose)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn palm_teleports_match_the_two_grids_and_the_eastbound_sightline() {
        let [inside, outside, signal, east, left, straight, under, west, saturn, flyover, merge] = sites();
        assert!(saturn.2[3].cos() > 0.93 && flyover.2[3].sin() > 0.99 && merge.2[3].cos() < -0.99);
        assert!(left.2[0] < straight.2[0] && (left.2[2] - straight.2[2]).abs() < 0.01);
        assert!(left.2[3].cos() < -0.99 && straight.2[3].cos() < -0.99);
        assert!(under.2[3].cos() < -0.98);
        assert!(west.2[3].sin() < -0.99);
        assert_eq!(inside.2, palm::grid(true));
        assert_eq!(outside.2, palm::grid(false));
        assert!(inside.2[0] < outside.2[0]);
        assert!((signal.2[0] - 6930.).abs() < 0.1 && signal.2[3] < 0.);
        assert!(east.2[3].sin() > 0.99);
        let receipt = points();
        for (id, label, [x, _, z, _]) in sites() {
            let rows = receipt.as_array().unwrap();
            assert_eq!(rows.iter().filter(|r| r["id"] == id).count(), 1);
            assert!(rows.contains(&json!({"id":id, "label":label, "x":x, "z":z})));
        }
    }

    #[test]
    fn palm_underpass_and_merge_pins_hit_the_regraded_northbound_pavement() {
        let (mut w, mut live) = crate::world::regional_mixed_room::tests::palm_fixture();
        w.spawn_vehicle_for_player("a".into(), [0.; 3], "brz", "red").unwrap();
        for id in ["palm-underpass", "palm-merge", "saturn-south"] {
            let (_, _, grid) = sites().into_iter().find(|s| s.0 == id).unwrap();
            let pose = live.load_destination(&mut w, "a", grid).unwrap();
            let (drop, _) = drop_pose(&w, "a", pose);
            assert!((drop[1] - grid[1]).abs() < 0.005, "{id}");
            assert_eq!(paved_wheels(&w, w.vehicles["a"].config, pose), 4);
        }
    }

    #[test]
    fn palm_bend_pins_support_four_wheels_in_opposite_directions() {
        let [south,north] = bend_sites();
        assert!(south.2[3].cos()>0.9 && north.2[3].cos() < -0.7);
        for (_, _, grid) in [south,north] {
            let (mut w, mut live) = crate::world::regional_mixed_room::tests::palm_fixture();
            w.spawn_vehicle_for_player("a".into(), [0.; 3], "brz", "red").unwrap();
            let pose = live.load_destination(&mut w, "a", grid).unwrap();
            let (drop, _) = drop_pose(&w, "a", pose);
            assert!((drop[1] - grid[1]).abs() < 0.01);
            assert_eq!(paved_wheels(&w, w.vehicles["a"].config, pose), 4);
        }
    }

    #[test]
    fn palm_station_point_supports_the_car_west_walk_and_longbed() {
        use crate::{hub::travel, world::regional_mixed_room::tests::palm_fixture};
        let (mut w, mut live) = palm_fixture();
        // The public fixture has the station triangles but no private
        // installation receipt. Exercise placement without advertising a pin.
        assert!(live.installation().get("palm_station_point").is_none());
        assert_eq!(points().as_array().unwrap().len(), 11);
        assert_eq!(station_point()["id"], "palm-station");
        assert_eq!(station_point()["label"], "Palm Station · Garden court");
        crossing::structures(&mut w, InteractionGroups::new(Group::GROUP_1, Group::GROUP_2));
        live.swap(&mut w, &live.pins.clone()).unwrap();
        let body = w.spawn_vehicle_for_player("a".into(), [0.; 3], "brz", "red").unwrap();
        let original = *w.bodies[body].position();
        assert!(live.palm_destination(&mut w, "a", STATION).is_err());
        let pose = live.load_destination(&mut w, "a", STATION_GRID).unwrap();
        assert_eq!(paved_wheels(&w, w.vehicles["a"].config, pose), 4);
        let (drop, yaw) = drop_pose(&w, "a", pose);
        assert!(yaw.cos() < -0.999 && (drop[1] - 12.4).abs() < 0.005);
        let feet = travel::landing(&w, "a", drop, yaw).expect("garden sidewalk landing");
        assert!((feet - vector![7451.3, 12.565, 14639.6]).norm() < 0.005, "{feet:?}");
        assert!(walker_pages(feet.x, feet.z).unwrap().is_subset(&live.active));
        let grade = live.delivery_lane(&mut w, drop, yaw).expect("longbed clearance");
        let stop = travel::Stop {
            driver: "a".into(), vehicle: "brz".into(), body, point: STATION.into(),
            drop, yaw, grade, started: None,
        };
        assert!(stop.nearby(feet.into()) && stop.clear(feet.into()));
        assert_eq!(*w.bodies[body].position(), original);
    }

    #[test]
    fn palm_teleport_holds_only_the_arriving_body_until_either_drive_direction() {
        let (mut w, mut live) = recovery_fixture();
        let h = w.spawn_vehicle_for_player("a".into(), [0.; 3], "brz", "red").unwrap();
        let start = *w.bodies[h].translation();
        for direction in [1., -1.] {
            live.hold_palm_landing(h, start);
            for throttle in [0., 0.02, -0.02, 0.] {
                let car = w.vehicles.get_mut("a").unwrap();
                car.throttle = throttle;
                car.brake = 0.;
                live.hold_palm_brake(&mut w);
                assert_eq!(w.vehicles["a"].brake, 1.);
                assert_eq!(w.vehicles["a"].throttle, 0.);
            }
            let car = w.vehicles.get_mut("a").unwrap();
            car.throttle = direction;
            car.brake = 0.;
            live.hold_palm_brake(&mut w);
            assert_eq!(w.vehicles["a"].brake, 0.);
            assert_eq!(w.vehicles["a"].throttle, direction);
            w.vehicles.get_mut("a").unwrap().throttle = 0.;
            live.hold_palm_brake(&mut w);
            assert_eq!(w.vehicles["a"].brake, 0.);
        }
        live.hold_palm_landing(h, start);
        w.bodies[h].set_translation(start + 4.0_f32 * Vector::<f32>::z(), true);
        live.hold_palm_brake(&mut w);
        assert!(live.palm_hold.is_none());
        assert_eq!(w.vehicles["a"].brake, 0.);
    }

    #[test]
    fn palm_teleport_restores_pages_on_wrong_deck_and_checks_real_support() {
        let (mut w, mut live) = recovery_fixture();
        let h = w.spawn_vehicle_for_player("a".into(), [0.; 3], "brz", "red").unwrap();
        let start = *w.bodies[h].position();
        let old = live.active.clone();
        assert!(live.installation().get("palm_teleports").is_none());
        assert!(live.palm_destination(&mut w, "a", "palm-east").is_err());
        assert!(live.load_destination(&mut w, "a", [4., 11., 250., 0.]).is_err());
        assert_eq!(live.active, old);
        assert_eq!(*w.bodies[h].position(), start);
        assert!(!live.halted);
        let pose = live.load_destination(&mut w, "a", [4., 1., 250., std::f32::consts::FRAC_PI_2]).unwrap();
        assert!(live.recovery_ready(pose.translation.vector));
        assert_eq!(paved_wheels(&w, w.vehicles["a"].config, pose), 4);
        assert!((pose.rotation * Vector::z()).x > 0.99);
        assert_eq!(*w.bodies[h].position(), start);
        w.relocate_vehicle("a", pose);
        assert!(live.before_step(&mut w));
        w.step(SIMULATION_DT);
        live.after_step(&mut w);
        assert!((w.bodies[h].translation().z - 250.).abs() < 0.1);
    }
}
