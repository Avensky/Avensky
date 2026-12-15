//! Native replay on two existing San Diego–Baja roads. Only the starting
//! pose and velocity are prescribed. No replacement terrain or car tuning.
use super::*;
use crate::world_sessions::WorldRuntime;
use serde_json::Value;
use tokio::sync::watch;

const MAP: &str = "binational_practice";
const ENTRY_MPH: f32 = 42.5;

struct Road(Vec<[Vector<Real>; 2]>);

impl Road {
    fn installed(world: &PhysicsWorld, id: &str) -> Self {
        let obj = world
            .active_map_definition()
            .unwrap()
            .authored_layout
            .as_ref()
            .unwrap()
            .objects
            .iter()
            .find(|o| o.id == id)
            .expect("missing regional road");
        assert_eq!(obj.yaw, 0.);
        let patch = obj.terrain.as_ref().unwrap();
        let surface = serde_json::to_value(patch).unwrap();
        assert_eq!(surface["columns"], 2);
        assert_eq!(surface["surface"], "firm");
        Self(
            patch
                .points
                .chunks_exact(2)
                .map(|row| {
                    [0, 1].map(|i| Vector::from_fn(|k, _| obj.position[k] + row[i][k] * obj.size[k]))
                })
                .collect(),
        )
    }

    fn center(&self, i: usize) -> Vector<Real> {
        (self.0[i][0] + self.0[i][1]) * 0.5
    }

    // Check each wheel against the actual four edges of one surveyed road
    // segment. A grounded wheel on adjoining terrain must not count.
    fn contains(&self, [x, _, z]: [f32; 3]) -> bool {
        self.0.windows(2).any(|pair| {
            let [a, b] = pair[0];
            let [d, c] = pair[1];
            let edges = [(a, b), (b, c), (c, d), (d, a)]
                .map(|(p, q)| (q.x - p.x) * (z - p.z) - (q.z - p.z) * (x - p.x));
            edges.iter().all(|&e| e <= 0.) || edges.iter().all(|&e| e >= 0.)
        })
    }

    // Station pair, metres along and across the approach, then heading correction in degrees.
    fn ready(
        &self,
        w: &mut PhysicsWorld,
        [a, b]: [usize; 2],
        along: f32,
        offset: f32,
        angle: f32,
        warmup_clock: f64,
    ) {
        let dir = (self.center(b) - self.center(a)).normalize();
        let rot = Rotation::from_axis_angle(&Vector::y_axis(), dir.x.atan2(dir.z) + angle.to_radians())
            * Rotation::from_axis_angle(&Vector::x_axis(), -dir.y.asin());
        let h = w.vehicles["driver"].body;
        let pos = self.center(a)
            + dir * along
            + Vector::new(dir.z, 0., -dir.x) * offset
            + rot * Vector::y() * w.vehicles["driver"].config.nominal_chassis_y(0.);
        w.simulation_time_s = warmup_clock;
        w.relocate_vehicle("driver", Isometry::from_parts(pos.into(), rot));
        let c = w.vehicles.get_mut("driver").unwrap();
        c.cockpit.enabled = true;
        c.powertrain.engine_requested = true;
        c.brake = 1.;
        for _ in 0..100 {
            w.step(SIMULATION_DT);
        }
        let c = w.vehicles.get_mut("driver").unwrap();
        c.brake = 0.;
        c.cockpit.assist = 3;
        c.vehicle_flags.set(VehicleStateFlags::TCS, false);
        w.bodies[h].set_linvel(rot * Vector::z() * (ENTRY_MPH / MPH), true);
        assert!((planar_motion(w).0 * MPH - ENTRY_MPH).abs() < 0.1);
    }

    fn check(&self, w: &PhysicsWorld, rain: f32) {
        let c = &w.vehicles["driver"];
        let h = c.body;
        let b = &w.bodies[h];
        let p = *b.translation();
        assert!(!c.vehicle_flags.contains(VehicleStateFlags::TCS));
        assert_eq!(w.wheels[&h].len(), 4);
        for wheel in &w.wheels[&h] {
            assert!(
                wheel.grounded && self.contains(wheel.world_center),
                "{} left the road at {:?}",
                wheel.debug_id,
                wheel.world_center
            );
        }
        assert!(
            !b.colliders().iter().any(|co| w
                .narrow_phase
                .contact_pairs_with(*co)
                .any(|pair| pair.has_any_active_contact)),
            "body contact at {p:?}"
        );
        assert!((crate::weather::road_wetness(w.simulation_time_s, p.x, p.z) - rain).abs() < 0.0001);
        assert!(
            w.query_pipeline
                .cast_ray(
                    &w.bodies,
                    &w.colliders,
                    &Ray::new(Point::from(p), Vector::y()),
                    120.,
                    false,
                    QueryFilter::only_fixed().exclude_sensors()
                )
                .is_none()
        );
    }
}

#[derive(Clone, Copy)]
struct InputsOnRoad {
    steer: f32,
    counter: f32,
    tap: usize,
    lift: usize,
    center: usize,
}

impl InputsOnRoad {
    fn apply(self, w: &mut PhysicsWorld, tick: usize) {
        let c = w.vehicles.get_mut("driver").unwrap();
        c.steer = if tick < 10 {
            0.
        } else if tick < CORRECT {
            -self.steer
        } else if tick < self.center {
            self.counter
        } else {
            0.
        };
        c.handbrake = if (15..15 + self.tap).contains(&tick) {
            1.
        } else {
            0.
        };
        c.throttle = if (CORRECT..self.lift).contains(&tick) {
            1.
        } else {
            0.32
        };
    }
}

fn measure_on_bend(model:&str,line:InputsOnRoad,offset:f32,angle:f32,phase:&str,clock:f64,rain:f32) -> Result<String,String> {
            let mut w = PhysicsWorld::new();
            w.select_map(MAP).unwrap();
            let h = w
                .spawn_vehicle_for_player("driver".into(), [0.; 3], model, "red")
                .unwrap();
            let road = Road::installed(&w, "bay-strand-2");
            road.ready(&mut w, [11, 12], 14.6, offset, angle, clock);
            let mut margin = (10f32,10f32);
            let mut last = *w.bodies[h].translation();
            let mut distance = 0.;
            let mut hold = 0;
            let mut best = 0;
            let mut driven = 0;
            let mut powered = 0;
            let mut straight = 0;
            let mut peak = 0f32;
            let mut settled = None;
            let mut exit = None;
            let mut entries = 0;
            let mut pulling = false;
            for tick in 0..330 {
                // Enter at turn-in. The SR-905 replay keeps its ten lead-in ticks.
                line.apply(&mut w, tick + 10);
                w.step(SIMULATION_DT);
                for wheel in &w.wheels[&h] {
                    if !wheel.grounded || !road.contains(wheel.world_center) {
                        return Err(format!("off {phase} {tick} {:?} {:?}", wheel.world_center,margin));
                    }
                    let [x,_,z] = wheel.world_center;
                    for i in 10..17 {
                        let a = road.center(i);
                        let b = road.center(i+1);
                        if z >= a.z && z <= b.z {
                            let dir = (b-a).normalize();
                            let d = (x-a.x)*dir.z - (z-a.z)*dir.x;
                            margin.0 = margin.0.min(6.+d);
                            margin.1 = margin.1.min(6.-d);
                        }
                    }
                }
                road.check(&w, rain);
                let c = &w.vehicles["driver"];
                let p = *w.bodies[h].translation();
                let (v, beta, yaw) = planar_motion(&w);
                if !(v > 8. && p.z > last.z && beta < 3. && beta >= -20.) {return Err(format!("speed or angle {phase} {beta}"));}
                peak = peak.max(-beta);
                distance += (p.x - last.x).hypot(p.z - last.z);
                last = p;
                let active = c.cockpit.drift.pitch > 0.;
                entries += (active && !pulling) as usize;
                pulling = active;
                let free = !active && c.cockpit.drift.pressure == 0.;
                let in_slide = free && (10.0..=20.0).contains(&(-beta));
                if in_slide && exit.is_some() {return Err(format!("second slide {phase}"));}
                hold = if in_slide { hold + 1 } else { 0 };
                best = best.max(hold);
                let under_power = c.steer_angle > 0.001
                    && c.powertrain.drive_throttle > 0.
                    && c.powertrain.axle_slip * MPH > 0.5;
                driven = if in_slide && under_power { driven + 1 } else { 0 };
                powered = powered.max(driven);
                if best >= 30 && beta > -10. {
                    exit.get_or_insert(distance);
                }
                straight = if exit.is_some() && free && beta.abs() <= 1. && yaw.abs() <= 0.1 {
                    straight + 1
                } else {
                    0
                };
                if straight == 30 {
                    settled = Some(distance);
                }

                if p.z >= 1405. {
                    if entries != 1 || best < 30 || powered < 20 || straight < 30 {
                        return Err(format!("hold {phase} {best} power {powered} straight {straight} {margin:?}"));
                    }
                    let recovery = settled.unwrap() - exit.unwrap();
                    if !(10.0..=36.0).contains(&recovery) {return Err(format!("recover {phase} {recovery}"));}
                    return Ok(format!("{phase} {best} {powered} {recovery:.2} {margin:?}"));
                }
            }
            Err("short drive".into())
}

#[test]
fn drift_pad_strand_alignment_measurements() {
    for model in ["brz","camaro","supra"] {
        let brz = model == "brz";
        let mut found = 0;
        for &(offset, delta) in &[(4.25, 0.8), (4.4,1.2), (4.55,1.6), (4.55,1.9), (4.45,1.5), (4.3,1.1), (4.20,0.4), (4.0,0.), (3.8,-0.4), (4.6,2.2)] {
            for variant in 0..3 {
                let line = if brz {InputsOnRoad{
                    steer:[0.34,0.28,0.31][variant],counter:0.20,tap:6,lift:78,center:145
                }} else {InputsOnRoad{
                    steer:[0.23,0.25,0.23][variant],counter:0.075,tap:11,lift:104,center:[185,185,178][variant]
                }};
                let angle = (if brz {-28.3} else if model=="camaro" {-26.3} else {-28.85}) - delta;
                let mut results = vec![];
                for (phase,clock,rain) in [("dry",60.,0.),("rain",120.,0.58),("storm",180.,1.)] {
                    let x = measure_on_bend(model,line,offset,angle,phase,clock,rain);
                    let pass = x.is_ok();
                    results.push(x);
                    if !pass {break;}
                }
                if results.len()==3 && results.iter().all(Result::is_ok) {found+=1;}
                println!("BEND_MEASURE {model} {offset} {angle} {variant} {results:?}");
                if found >= 3 {break;}
            }
            if found >= 3 {break;}
        }
    }
}

#[test]
fn drift_pad_silver_strand_weather() {
    for model in ["brz", "camaro", "supra"] {
        // The new Palm approach turns the opposite way. Use the southbound
        // Silver Strand bend before the long sweep to the east. Each model
        // takes one line in all three conditions, including the same turn-in,
        // throttle lift and countersteer. Distances are in metres.
        let (offset, angle, line) = match model {
            "brz" => (4.15, -28.3, InputsOnRoad {
                steer: 0.34,
                counter: 0.20,
                tap: 6,
                lift: 78,
                center: 145,
            }),
            "camaro" => (3.82, -26.3, InputsOnRoad {
                steer: 0.23,
                counter: 0.075,
                tap: 11,
                lift: 104,
                center: 185,
            }),
            "supra" => (3.80, -28.85, InputsOnRoad {
                steer: 0.23,
                counter: 0.075,
                tap: 11,
                lift: 104,
                center: 185,
            }),
            _ => unreachable!(),
        };
        // Account for the moving front and 20 s of water history at this bend.
        for (phase, clock, rain) in [("dry", 60., 0.), ("rain", 120., 0.58), ("storm", 180., 1.)] {
            let mut w = PhysicsWorld::new();
            w.select_map(MAP).unwrap();
            let h = w
                .spawn_vehicle_for_player("driver".into(), [0.; 3], model, "red")
                .unwrap();
            let road = Road::installed(&w, "bay-strand-2");
            road.ready(&mut w, [11, 12], 14.6, offset, angle, clock);
            const FINISH_Z: f32 = 1405.;
            let mut last = *w.bodies[h].translation();
            let mut distance = 0.;
            let mut hold = 0;
            let mut best = 0;
            let mut driven = 0;
            let mut powered = 0;
            let mut straight = 0;
            let mut peak = 0f32;
            let mut settled = None;
            let mut exit = None;
            let mut entries = 0;
            let mut pulling = false;
            for tick in 0..330 {
                // Enter at turn-in. The SR-905 replay keeps its ten lead-in ticks.
                line.apply(&mut w, tick + 10);
                w.step(SIMULATION_DT);
                if w.wheels[&h].iter().any(|wheel| !wheel.grounded || !road.contains(wheel.world_center)) {
                    eprintln!("STRAND {model} {phase} tick={tick} position={:?}", w.bodies[h].translation());
                }
                road.check(&w, rain);
                let c = &w.vehicles["driver"];
                let p = *w.bodies[h].translation();
                let (v, beta, yaw) = planar_motion(&w);
                assert!(
                    v > 8. && p.z > last.z && beta < 3. && beta >= -20.,
                    "{model} {phase} {tick} {beta}"
                );
                peak = peak.max(-beta);
                distance += (p.x - last.x).hypot(p.z - last.z);
                last = p;
                let active = c.cockpit.drift.pitch > 0.;
                entries += (active && !pulling) as usize;
                pulling = active;
                let free = !active && c.cockpit.drift.pressure == 0.;
                let in_slide = free && (10.0..=20.0).contains(&(-beta));
                assert!(!in_slide || exit.is_none(), "slide restarted after the exit");
                hold = if in_slide { hold + 1 } else { 0 };
                best = best.max(hold);
                let under_power = c.steer_angle > 0.001
                    && c.powertrain.drive_throttle > 0.
                    && c.powertrain.axle_slip * MPH > 0.5;
                driven = if in_slide && under_power { driven + 1 } else { 0 };
                powered = powered.max(driven);
                if best >= 30 && beta > -10. {
                    exit.get_or_insert(distance);
                }
                straight = if exit.is_some() && free && beta.abs() <= 1. && yaw.abs() <= 0.1 {
                    straight + 1
                } else {
                    0
                };
                if straight == 30 {
                    settled = Some(distance);
                }
                if p.z >= FINISH_Z {
                    break;
                }
            }
            assert_eq!(entries, 1);
            assert!(
                last.z >= FINISH_Z && best >= 30 && powered >= 20 && straight >= 30,
                "{model} {phase} hold={best} powered={powered} stable={straight} end={last:?}"
            );
            let recovery = settled.unwrap() - exit.unwrap();
            assert!(
                (10.0..=36.0).contains(&recovery),
                "{model} {phase} recovery {recovery} m"
            );
            println!(
                "STRAND {model} {phase} mph={ENTRY_MPH} ticks={best} driven={powered} peak={peak:.2} slide_end_m={:.2} recovery_m={recovery:.2} exit_mph={:.2} settled={straight}",
                exit.unwrap(),
                planar_motion(&w).0 * MPH
            );
        }
    }
}

#[test]
fn drift_pad_streamed_sr905() {
    // The Silver Strand bend stays in one sector. Use the western approach to
    // SR-905 for a separate crossing, well clear of the I-5 interchange.
    let mut room = WorldRuntime::new(42, MAP).unwrap();
    let mut connect = |id: &str| {
        let (tx, rx) = crate::outbox::channel();
        let (frames, view) = watch::channel(None);
        let (_, input) = watch::channel(None);
        let team = room.join(id, tx, frames, input, None, 8);
        room.admission_map(id, team, false);
        room.spawn(id, "brz").unwrap();
        (rx, view)
    };
    let (mut inbox, driver) = connect("driver");
    let (_peer, observer) = connect("observer");
    let road = Road::installed(&room.physics, "bi-sr905-west-0");
    road.ready(
        &mut room.physics,
        [0, 1],
        4.,
        3.,
        -20.,
        120. - 100. / SIMULATION_HZ,
    );
    room.game.tick = 120 * 60;
    while inbox.try_recv().is_ok() {}
    room.enable_retained_land("driver");
    let start: Value = serde_json::from_str(&inbox.try_recv().unwrap()).unwrap();
    assert_eq!(start["regional_land"]["sequence"], 0);
    let line = InputsOnRoad {
        steer: 0.34,
        counter: 0.13,
        tap: 11,
        lift: 104,
        center: 210,
    };
    let h = room.physics.vehicles["driver"].body;
    let mut last = *room.physics.bodies[h].translation();
    assert!(last.x < 1024.);
    let mut crossing = None;
    let mut delta = None;
    let mut settled = 0;
    for tick in 0..275 {
        line.apply(&mut room.physics, tick);
        room.tick(0.);
        let own = driver.borrow();
        let peer = observer.borrow();
        let own = own.as_ref().unwrap();
        let peer = peer.as_ref().unwrap();
        assert_eq!(own.tick, room.game.tick);
        assert_eq!(peer.tick, own.tick);
        assert_eq!(own.snapshot, peer.snapshot);
        let packet: Value = serde_json::from_str(&peer.snapshot).unwrap();
        let car = packet["data"]["entities"]
            .as_array()
            .unwrap()
            .iter()
            .find(|c| c["id"] == "driver")
            .unwrap();
        let coords = |field: &str, i: usize| car[field][i].as_f64().unwrap() as f32;
        let p = Vector::from_fn(|k, _| coords("position", k));
        let [i, j, k, r] = [0, 1, 2, 3].map(|n| coords("rotation", n));
        let heading = (2. * (i * k + j * r)).atan2(1. - 2. * (i * i + j * j));
        // Reconstruct slip from successive wire positions and the serialized
        // quaternion instead of using the server velocity for both observations.
        let d = p - last;
        let slip = (d.x.atan2(d.z) - heading).to_degrees();
        let (v, beta, yaw) = planar_motion(&room.physics);
        assert!(v > 8.);
        assert!((room.physics.bodies[h].translation() - p).norm() < 0.001);
        assert!(
            d.x > 0. && d.norm() < 0.5 && (slip - beta).abs() < 1.,
            "{tick} {d:?} {slip} {beta}"
        );
        road.check(&room.physics, 0.);
        if last.x < 1024. && p.x >= 1024. {
            assert!((-20.0..=-10.).contains(&slip), "{tick} {slip}");
            println!(
                "SR905 tick={tick} slip={slip:.2} degrees speed={:.2} mph",
                v * MPH
            );
            crossing = Some(tick);
        }
        last = p;
        while let Ok(msg) = inbox.try_recv() {
            let msg: Value = serde_json::from_str(&msg).unwrap();
            if msg["type"] != "regional_land" {
                continue;
            }
            assert_eq!(msg["world_id"], 42);
            assert_eq!(msg["map_revision"], start["data"]["map_revision"]);
            assert_eq!(msg["sequence"], 1);
            assert!(delta.replace(tick).is_none());
        }
        settled = if crossing.is_some() && slip.abs() <= 1. && beta.abs() <= 1. && yaw.abs() <= 0.1 {
            settled + 1
        } else {
            0
        };
    }
    let at = crossing.unwrap();
    let sent = delta.unwrap();
    assert!(
        (at..at + 6).contains(&sent) && settled >= 30,
        "{at} {sent} {settled}"
    );
    println!("DRIFT_SEAM crossing={at} streamed={sent} stable={settled} frames=275");
}
