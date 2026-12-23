//! Isolate physical upgrades from wheel artwork. Each run starts from a fresh
//! car and the same entry velocity, independent of its acceleration tune.
use super::*;

fn start(id: &str, stages: Value, weather: f64, bump: bool) -> (PhysicsWorld, RigidBodyHandle) {
    let (mut world, h) = track(id, stages);
    let pavement = |z: f32, length: f32, height: f32| {
        ColliderBuilder::cuboid(100., 0.25, length / 2.)
            .translation(vector![0., 29.75 + height, z])
            .user_data(crate::weather::pavement::PAVEMENT_TAG)
            .collision_groups(InteractionGroups::new(Group::GROUP_1, Group::GROUP_2))
            .build()
    };
    world.colliders.insert(pavement(0., 300., 0.));
    if bump {
        // The leading axle reaches the first edge after about 0.43 s.
        world.colliders.insert(pavement(11., 2., 0.03));
    }
    let y = world.vehicles["p"].config.nominal_chassis_y(30.);
    world.bodies[h].set_position(Isometry::translation(0., y, 0.), true);
    world.bodies[h].set_linvel(Vector::zeros(), true);
    world.bodies[h].set_angvel(Vector::zeros(), true);
    for _ in 0..60 { world.step(DT); }
    world.simulation_time_s = weather;
    world.bodies[h].set_linvel(Vector::z() * (45. / MPH), true);
    (world,h)
}

fn stop(id: &str, stages: Value, side: f32, weather: f64) -> f32 {
    let (mut w,h) = start(id,stages.clone(),weather,false);
    let wet = crate::weather::road_wetness(weather,0.,0.);
    assert_eq!(wet > 0., weather > 12.);
    let mut distance = 0.;
    let mut slip = 0_f32;
    let mut contact_loss = 0;
    for tick in 0..360 {
        let car = w.vehicles.get_mut("p").unwrap();
        // Begin braking as the wheel reaches its turning input, then unwind.
        car.steer = side * 0.4 * (tick as f32 / 24.).min((114. - tick as f32) / 36.).clamp(0.,1.);
        car.brake = if tick >= 24 { 1. } else { 0. };
        let old = *w.bodies[h].translation();
        w.step(DT);
        let b = &w.bodies[h];
        let v = b.linvel();
        let speed = v.x.hypot(v.z);
        let forward = b.rotation() * Vector::z();
        let delta = b.translation() - old;
        if tick >= 24 { distance += delta.x.hypot(delta.z); }
        if speed > 5. {
            let lateral = v.dot(&(b.rotation() * Vector::x()));
            slip = slip.max(lateral.atan2(v.dot(&forward)).to_degrees().abs());
        }
        if w.wheels[&h].iter().any(|wheel| !wheel.grounded) { contact_loss += 1; }
        assert!((b.rotation() * Vector::y()).y > 0.9);
        if speed * MPH < 0.5 {
            let feet = distance / 0.3048;
            let turn = forward.x.atan2(forward.z).to_degrees();
            println!("BRAKE {id} {stages} {side} {weather} ft={feet:.3} turn={turn:.2} slip={slip:.2} lift={contact_loss}");
            assert!((20.0..300.0).contains(&feet));
            assert!(turn * side < -5. && slip < 30.);
            assert_eq!(contact_loss,0);
            return feet;
        }
    }
    panic!("{id} failed to stop in the turn: {stages} {side} {weather}");
}

#[test]
fn brake_in_both_directions_on_dry_and_wet_pavement() {
    for id in ["brz","camaro"] {
        let mut dry = 0.;
        for weather in [12.,90.,144.] {
            let mut stock = 0.;
            for stages in [json!({}),json!({"brakes":3}),json!({"tires":3}),
                           json!({"tires":3,"brakes":3})] {
                let a = stop(id,stages.clone(),1.,weather);
                let b = stop(id,stages.clone(),-1.,weather);
                let mean = (a+b)*0.5;
                if stages == json!({}) {
                    stock = mean;
                    if weather == 12. { dry = mean; } else { assert!(mean > dry); }
                }
                if stages["brakes"] == 3 && stages["tires"] == 3 {
                    assert!(mean < stock, "{id} {weather} {mean} vs {stock}");
                }
            }
        }
    }
}

#[test]
fn damping_response_over_a_raised_joint() {
    for id in ["brz","camaro"] {
        let mut stock = 0.;
        for stage in [0,1,2,3] {
            let (mut w,h) = start(id,json!({"suspension":stage}),12.,true);
            let damping = w.wheels[&h][0].damping;
            if stage == 0 { stock = damping; }
            assert!((damping / stock - (1. + stage as f32 * 0.08)).abs() < 0.001);
            let mut lift = 0;
            let mut peak = 0_f32;
            let mut residual = 0_f32;
            let mut travel = 0_f32;
            for tick in 0..150 {
                w.step(DT);
                let b = &w.bodies[h];
                let vz = b.linvel().y.abs();
                peak = peak.max(vz);
                if tick >= 75 { residual = residual.max(vz); }
                for wheel in &w.wheels[&h] { travel = travel.max(wheel.compression); }
                if w.wheels[&h].iter().any(|wheel| !wheel.grounded) { lift += 1; }
            }
            println!("JOINT {id} {stage} damping={damping:.1} vertical={peak:.4} residual={residual:.4} compression={travel:.4} lift={lift}");
            assert!(w.bodies[h].translation().z > 20.);
            assert!(peak > 0.02 && residual < 0.1);
            assert!(w.wheels[&h].iter().all(|wheel| wheel.grounded));
        }
    }
}

#[test]
fn unimplemented_alignment_and_compound_fields_cannot_change_grip() {
    for id in ["brz","camaro"] {
        let base = config_for_vehicle(id).unwrap();
        for request in [json!({"camber":-3}),json!({"compound":"slick"}),
                        json!({"tread":"rain"}),json!({"stages":{"compound":2}})] {
            assert!(practice_ride(id,base,&request).is_err());
        }
    }
}
