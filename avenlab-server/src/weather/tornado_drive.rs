//! Rehearse against the real regional colliders without editing the shipped district.
use super::escape::{CENTER, Escape, STRIP, point};
use crate::physics::{PhysicsWorld, SIMULATION_DT};
use crate::world::{authored_layout::TornadoAnchor, block_colliders::BlockColliderFile};
use rapier3d::prelude::*;

// The in-memory trial adds seven fixtures to the embedded installed world.
// Use the regional budget for these tests only. Editor uploads remain bounded.
pub(crate) fn candidate() -> BlockColliderFile {
    let mut file: BlockColliderFile = serde_json::from_slice(
        include_bytes!("../assets/blocks/binational_practice_colliders.json")).unwrap();
    let layout = file.authored_layout.as_mut().unwrap();
    assert!(layout.tornado_route.is_none());
    let pieces: Vec<crate::world::authored_layout::LayoutObject> =
        serde_json::from_str(include_str!("../assets/university-tornado-trial.json")).unwrap();
    layout.objects.extend(pieces);
    layout.tornado_route = Some(TornadoAnchor { object_id: STRIP.into(), reverse: false });
    file
}

#[test]
fn tornado_rehearsal_requires_both_open_lanes_and_correct_level() {
    for reverse in [false, true] {
        let mut file = candidate();
        file.authored_layout.as_mut().unwrap().tornado_route.as_mut().unwrap().reverse = reverse;
        let mut w = PhysicsWorld::from_world_document(file, true).unwrap();
        w.query_pipeline.update(&w.colliders);
        let escape = Escape::admit(&w).expect("University strip, banks, seam and both decks");
        assert_eq!(escape.to[0] < escape.from[0], reverse);
        let mut clock = super::episode::Clock {
            world_id: 1, map_revision: "test".into(), epoch: "test".into(), offset_s: 0.,
            hurricane: true, refuge: true, escape: Some(escape),
        };
        assert!(clock.at(981.99).is_none());
        for (t, phase) in [(982., "warning"), (994., "crossing"), (1034., "lifting"), (1042., "all_clear")] {
            let event = clock.at(t).unwrap();
            assert_eq!((event.kind, event.phase), ("tornado", phase));
            assert!(event.refuge.is_none());
            assert_ne!(event.event_id, clock.at(t + 1200.).unwrap().event_id);
        }
        assert!(clock.at(1050.).is_none());
        assert!(clock.at(625.).unwrap().refuge.is_some());
        clock.escape = None;
        assert!(clock.at(1014.).is_none());

        for (i, [x, y, z]) in escape.gates.into_iter().enumerate() {
            let speed = if i == 0 { -7. } else { 7. };
            let mut car = RigidBodyBuilder::dynamic().translation(vector![x,y+0.8,z]).build();
            assert!(!escape.may_start(car.translation()));
            assert!(!escape.through_gate(&car));
            car.set_linvel(Vector::x() * -speed, true);
            assert!(!escape.through_gate(&car));
            car.set_linvel(Vector::x() * speed, true);
            assert!(escape.through_gate(&car));
            car.set_translation(vector![x,y+6.,z], true);
            assert!(!escape.through_gate(&car));
        }
        let [x, z] = point(0., 10.75);
        let barrier = w.colliders.insert(ColliderBuilder::cuboid(3., 0.5, 0.08)
            .translation(vector![x, CENTER[1]+0.5, z])
            .rotation(vector![0., 1.288214_f32.to_radians(), 0.]).build());
        w.query_pipeline.update(&w.colliders);
        assert!(Escape::admit(&w).is_none(), "blocked center seam");
        w.colliders[barrier].set_translation(vector![x, CENTER[1]+8., z]);
        w.query_pipeline.update(&w.colliders);
        assert!(Escape::admit(&w).is_some(), "overhead obstacle has ample clearance");
        let [x, y, z] = escape.gates[reverse as usize];
        w.colliders.insert(ColliderBuilder::cuboid(0.5, 1., 0.5)
            .translation(vector![x, y+1., z]).build());
        w.query_pipeline.update(&w.colliders);
        assert!(Escape::admit(&w).is_none());
    }
}

fn park(w: &mut PhysicsWorld, id: &str, model: &str, team: &str,
        [x, z]: [f32; 2], y: f32, yaw: f32) -> RigidBodyHandle {
    let h = w.spawn_vehicle_for_player(id.into(), [0.;3], model, team).unwrap();
    let vehicle = w.vehicles.get_mut(id).unwrap();
    vehicle.brake = 1.;
    let height = vehicle.config.nominal_chassis_y(y);
    w.bodies[h].set_position(Isometry::new(vector![x,height,z], vector![0.,yaw,0.]), true);
    w.bodies[h].set_linvel(Vector::zeros(), true);
    w.bodies[h].set_angvel(Vector::zeros(), true);
    h
}

#[test]
fn university_tornado_lift_and_four_wheel_recovery() {
    use std::io::Write;
    let [x, y, z] = CENTER;
    for (model, case) in [("frs","parked"), ("frs","moving"), ("frs","roof"),
                          ("frs","upper"), ("landcruiser","parked")] {
        let mut w = PhysicsWorld::from_world_document(candidate(), true).unwrap();
        if matches!(case, "roof" | "upper") {
            w.colliders.insert(ColliderBuilder::cuboid(20.,0.25,10.)
                .translation(vector![x, y+7.75, z]).build());
        }
        let moving = case == "moving";
        let h = park(&mut w, "driver", model, "red", point(0., if moving { -3. } else { 0. }),
            if case == "upper" { y+8. } else { y }, 1.288214_f32.to_radians());
        for _ in 0..120 { w.step(SIMULATION_DT); }
        let start = *w.bodies[h].translation();
        assert!((start.y - y - if case == "upper" { 8. } else { 0. }).abs() < 1.9);
        w.simulation_time_s = if moving { 1013. } else { 1010. };
        if moving {
            w.vehicles.get_mut("driver").unwrap().brake = 0.;
            w.bodies[h].set_linvel(Vector::z() * 3.5, true);
        }
        let mut peak = 0_f32;
        let mut airborne = 0;
        for i in 0..540 {
            if moving && i == 100 { w.vehicles.get_mut("driver").unwrap().brake = 1.; }
            w.step(SIMULATION_DT);
            peak = peak.max(w.bodies[h].translation().y - start.y);
            if w.wheels[&h].iter().all(|q| !q.grounded) { airborne += 1; }
        }
        let dz = w.bodies[h].translation().z - start.z;
        let wheels = w.wheels[&h].iter().filter(|q| q.grounded).count();
        if std::env::var_os("CI").is_some() {
            writeln!(std::io::stdout().lock(),
                "S3 {model} {case} rise_m={peak:.3} airborne_ticks={airborne} dz_m={dz:.2} grounded={wheels}").unwrap();
        }
        assert_eq!(wheels, 4, "{model} {case}");
        assert_eq!(w.vehicles["driver"].body, h);
        match (model, case) {
            ("frs", "parked") => assert!((0.45..3.5).contains(&peak) && airborne > 0),
            ("frs", "moving") => assert!(dz > 1. && peak > 0.05 && peak < 3.5 && airborne > 0),
            ("frs", _) => assert!(peak < 0.1),
            _ => assert!(peak < 0.25),
        }
    }
}

#[test]
fn university_tornado_keeps_the_original_frs_strapped_to_its_flatbed() {
    let mut w = PhysicsWorld::from_world_document(candidate(), true).unwrap();
    let route = w.active_map_definition().unwrap().tornado_route.unwrap();
    let [cx, road, cz] = CENTER;
    let [tx, tz] = point(7.34, 0.);
    let yaw = (tx - cx).atan2(tz - cz);
    let truck = park(&mut w, "driver", "sierra", "red", [tx, tz], road, yaw);
    let car = park(&mut w, "owner", "frs", "blue", point(0., 4.), road, yaw);
    for _ in 0..120 { w.step(SIMULATION_DT); }
    let kg = w.bodies[car].mass();
    w.attach_friend_vehicle(truck, car, &[]).expect("level, unobstructed pickup");
    let deck = w.trailers[&truck].body;
    let mount_y = w.vehicles["owner"].config.nominal_chassis_y(0.10);
    for _ in 0..120 { w.step(SIMULATION_DT); }
    let start = w.bodies[car].translation().y;
    let mut free_lift = 0_f32;
    let mut rise = 0_f32;
    w.simulation_time_s = 1007.;
    for _ in 0..840 {
        let vortex = route.at(w.simulation_time_s).unwrap();
        let b = &w.bodies[car];
        free_lift = free_lift.max(vortex.updraft(*b.translation(), b.linvel().y, kg));
        w.step(SIMULATION_DT);
        let rel = w.bodies[deck].position().inverse() * w.bodies[car].position();
        assert!((rel.translation.vector - vector![0.,mount_y,0.]).norm() < 0.04);
        assert!(rel.rotation.angle() < 0.02);
        rise = rise.max(w.bodies[car].translation().y - start);
    }
    assert!(free_lift > 9.81, "the core must cross the loaded car: {free_lift}");
    assert!(rise < 0.10, "secured car rose {rise} m");
    assert_eq!(w.friend_cargo(truck), Some(car));
    assert_eq!(w.friend_carrier(car), Some(truck));
    assert_eq!(w.vehicles["owner"].body, car);
    assert_eq!(w.bodies[car].mass(), kg);
    assert!(w.trailer_grounded(truck));
    assert!(w.wheels[&car].iter().all(|q| q.tire_contact.is_none() && q.normal_force == 0.));
}

#[test]
fn university_tornado_seam_and_paved_detour_are_drivable_both_ways() {
    use std::io::Write;
    let mut w = PhysicsWorld::from_world_document(candidate(), true).unwrap();
    w.query_pipeline.update(&w.colliders);
    let escape = Escape::admit(&w).unwrap();
    let yaw = 1.288214_f32.to_radians();
    let (s, c) = yaw.sin_cos();
    let road = vector![c, 0., -s];
    let across = vector![s, 0., c];
    for sign in [-1_f32, 1.] {
        for seam in [true, false] {
            // Coast from a measured approach speed. Only the initial velocity
            // is prescribed. All subsequent poses come from tire forces.
            let (start, direction, mph, ticks) = if seam {
                (point(0., 11. - sign * 4.), across * sign, 11., 108)
            } else {
                (point(0., 15.8 + sign * 2.), road * sign, 25., 270)
            };
            let h = park(&mut w, "driver", "frs", "red", start, CENTER[1],
                direction.x.atan2(direction.z));
            w.simulation_time_s = 1011.;
            for _ in 0..120 { w.step(SIMULATION_DT); }
            let origin = *w.bodies[h].translation();
            w.vehicles.get_mut("driver").unwrap().brake = 0.;
            w.bodies[h].set_linvel(direction * (mph * 0.44704), true);
            let mut passed = false;
            let mut peak = 0_f32;
            for _ in 0..ticks {
                w.step(SIMULATION_DT);
                let car = &w.bodies[h];
                assert!((car.rotation() * Vector::y()).y > 0.95);
                let contact = w.wheels[&h].iter().filter(|q| q.grounded).count();
                assert!(contact > 0, "lost the road at {:?}", car.translation());
                passed |= contact == 4 && escape.through_gate(car);
                peak = peak.max((car.translation().y - origin.y).abs());
            }
            let progress = (*w.bodies[h].translation() - origin).dot(&direction);
            if std::env::var_os("CI").is_some() {
                writeln!(std::io::stdout().lock(),
                    "S3 drive seam={seam} sign={sign} mph={mph} travel_m={progress:.2} max_dy_m={peak:.3} gate={passed}").unwrap();
            }
            if seam {
                assert!(progress > 6.5 && peak < 0.15, "transition {sign}: {progress}, {peak}");
            } else {
                assert!(passed && progress > 40., "exit {sign}: {progress}");
            }
            assert!(w.wheels[&h].iter().all(|q| q.grounded));
            w.despawn_vehicle_for_player("driver");
        }
    }
}
