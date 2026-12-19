//! Short, independent stock BRZ checks. The named lanes and the next
//! edge must still identify the same joint before the car can start.
use super::*;
use serde_json::Value;
#[test]
fn drift_pad_brz_approach_joints() {
    let nav: Value =
        serde_json::from_str(include_str!("assets/navigation/binational_practice.json")).unwrap();
    for (gate, lanes, offset, owners) in [
        (
            "184-188",
            vec![176, 180, 184, 188, 192, 196, 200],
            0.,
            ["bi-internacional-deck-1", "bi-aeropuerto-deck-0"],
        ),
        (
            "3448-3518",
            vec![3448, 3518, 3514],
            51.0,
            ["bi-airport-otay-2", "bi-otay-port-0"],
        ),
    ] {
        let joint = if gate == "184-188" { 2 } else { 0 };
        let ids = [lanes[joint], lanes[joint + 1]];
        for i in 0..2 {
            assert_eq!(nav["lanes"][ids[i] as usize]["road"], owners[i]);
        }
        for edge in lanes.windows(2) {
            assert!(
                nav["lanes"][edge[0] as usize]["next"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .any(|v| v == edge[1])
            );
        }
        let mut route = Vec::new();
        for k in lanes {
            let lane = &nav["lanes"][k as usize];
            for which in ["start", "end"] {
                let p = &lane[which];
                route.push(Vector::new(
                    p["x"].as_f64().unwrap() as f32,
                    p["y"].as_f64().unwrap() as f32,
                    p["z"].as_f64().unwrap() as f32,
                ));
            }
        }
        let dir = (route[1] - route[0]).normalize();
        route[0] += dir * offset;
        let mut lengths = vec![0.0f32];
        for s in route.windows(2) {
            lengths.push(lengths.last().unwrap() + (s[1] - s[0]).norm());
        }
        for speed in [5., 8., 11.] {
            let mut w = PhysicsWorld::new();
            w.select_map("binational_practice").unwrap();
            let h = w
                .spawn_vehicle_for_player("driver".into(), [0.; 3], "brz", "red")
                .unwrap();
            let config = w.vehicles["driver"].config;
            let rot = Rotation::from_axis_angle(&Vector::y_axis(), dir.x.atan2(dir.z))
                * Rotation::from_axis_angle(&Vector::x_axis(), -dir.y.asin());
            w.simulation_time_s = 30. + (route[0].x as f64 * 0.8 + route[0].z as f64 * 0.6) / 24.;
            let origin = route[0] + rot * Vector::y() * config.nominal_chassis_y(0.);
            w.relocate_vehicle("driver", Isometry::from_parts(origin.into(), rot));
            let car = w.vehicles.get_mut("driver").unwrap();
            car.powertrain.engine_requested = true;
            car.brake = 1.;
            for _ in 0..100 {
                w.step(SIMULATION_DT);
            }
            w.bodies[h].set_linvel(dir * speed, true);
            let mut loss = [0usize; 4];
            let mut missing = 0;
            let mut min_clearance = 99f32;
            let mut max_offset = 0f32;
            let mut first = None;
            let mut hits = 0;
            let goal = if gate == "184-188" {
                lengths[10] + 2.
            } else {
                lengths[3] - 5.
            };
            let mut advanced = 0f32;
            let mut ticks = 0;
            for tick in 1..=1500 {
                let body = &w.bodies[h];
                let p = *body.translation();
                let axis = body.rotation() * Vector::z();
                let mut err = 1e4f32;
                let mut progress = 0f32;
                for (i, pair) in route.windows(2).enumerate() {
                    let a = pair[0];
                    let b = pair[1];
                    let line = b - a;
                    let u = ((p.x - a.x) * line.x + (p.z - a.z) * line.z)
                        / (line.x * line.x + line.z * line.z);
                    let nearest = a + line * u.clamp(0., 1.);
                    let e = (nearest.x - p.x).hypot(nearest.z - p.z);
                    if e < err {
                        err = e;
                        progress = lengths[i] + u.clamp(0., 1.) * line.norm();
                    }
                }
                max_offset = max_offset.max(err);
                advanced = progress;
                if progress >= goal || err > 3. {
                    break;
                }
                let look = progress + 5.5;
                let j = lengths
                    .iter()
                    .position(|v| *v >= look)
                    .unwrap_or(lengths.len() - 1);
                let point = route[j - 1]
                    + (route[j] - route[j - 1])
                        * ((look - lengths[j - 1]) / (lengths[j] - lengths[j - 1])).clamp(0., 1.);
                let dyaw = axis.x.atan2(axis.z) - (point.x - p.x).atan2(point.z - p.z);
                let v = body.linvel().dot(&axis);
                let c = w.vehicles.get_mut("driver").unwrap();
                c.steer = (1.75 * dyaw.sin().atan2(dyaw.cos())).clamp(-1., 1.);
                c.throttle = (0.16 + 0.30 * (speed - v)).clamp(0., 0.75);
                c.brake = ((v - speed) * 0.6).clamp(0., 1.);
                w.step(SIMULATION_DT);
                ticks = tick;
                let body = &w.bodies[h];
                let p = *body.translation();
                if body.colliders().iter().any(|co| {
                    w.narrow_phase
                        .contact_pairs_with(*co)
                        .any(|pair| pair.has_any_active_contact)
                }) {
                    hits += 1;
                }
                assert_eq!(w.wheels[&h].len(), 4);
                for (i, wheel) in w.wheels[&h].iter().enumerate() {
                    if !wheel.grounded {
                        loss[i] += 1;
                        first.get_or_insert((tick, wheel.debug_id.clone(), p));
                    }
                }
                // Sample a 3 by 3 pattern on the underside. Active contact
                // pairs above independently cover the complete chassis.
                let [hx, hy, hz] = config.chassis_half_extents;
                let [cx, cy, cz] = config.chassis_com_offset;
                for dx in [-hx, 0., hx] {
                    for dz in [-hz, 0., hz] {
                        let base = body.position() * point![cx + dx, cy - hy, cz + dz];
                        if let Some((_, t)) = w.query_pipeline.cast_ray(
                            &w.bodies,
                            &w.colliders,
                            &Ray::new(base + Vector::y() * 0.2, -Vector::y()),
                            2.,
                            true,
                            QueryFilter::only_fixed().exclude_sensors(),
                        ) {
                            min_clearance = min_clearance.min(t - 0.2);
                        } else {
                            missing += 1;
                        }
                    }
                }
            }
            let passed = advanced >= goal
                && max_offset < 2.
                && loss == [0; 4]
                && hits == 0
                && missing == 0
                && min_clearance > 0.;
            println!(
                "JOINT {gate} mph={:.2} passed={passed} missing={missing} progress={advanced:.2}/{goal:.2} ticks={ticks} lateral_m={max_offset:.3} misses={loss:?} first={first:?} chassis_contacts={hits} sampled_clearance_m={min_clearance:.3}",
                speed * MPH
            );
            assert!(passed, "stock BRZ lost support, clearance or the route at {gate}");
        }
    }
}
