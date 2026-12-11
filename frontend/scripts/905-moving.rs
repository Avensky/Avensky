// Offline moving approach to the first duplicate-collider contact loss.
// Fixture coordinates are in the generated game world, not a GIS survey.
use crate::{physics::{PhysicsWorld, SIMULATION_DT}, state::InputPacket};
use rapier3d::prelude::*;
use serde_json::{json, Value};

type Pose = [f32; 4];
pub(super) type Controls = [f32; 3];

fn distance(a: &Pose, x: f32, z: f32) -> f32 { (a[0]-x).hypot(a[2]-z) }

pub(super) fn drive(world: &mut PhysicsWorld, car: &str, path: &[Pose], playback: Option<&[Controls]>) -> (Value, Vec<Controls>) {
    let anchor = path.iter().enumerate().min_by(|(_,a),(_,b)|
        distance(a,1072.973,2079.129).total_cmp(&distance(b,1072.973,2079.129))).unwrap().0;
    assert!(distance(&path[anchor],1072.973,2079.129) < 0.5);
    let mut s = vec![0.];
    for ab in path.windows(2) { s.push(s.last().unwrap() + distance(&ab[0], ab[1][0], ab[1][2])); }
    let start = s.partition_point(|d| *d < s[anchor] - 17.);
    let end = s.partition_point(|d| *d < s[anchor] + 8.);
    assert!(start < anchor && end < path.len());
    let [x,y,z,yaw] = path[start];
    let h = world.spawn_vehicle_for_player(car.into(), [0.;3], car, "red").unwrap();
    let cfg = world.vehicles[car].config;
    let wheelbase = cfg.front_axle_z - cfg.rear_axle_z;
    let dt = SIMULATION_DT;
    let input = |seq,[steer,throttle,brake]: Controls| InputPacket {
        r#type:"input".into(),seq,dt,steer,throttle,brake,handbrake:0.,vehicleMask:1,playerMask:0,
        cockpit_mask:None, parking_brake:None, cabin_mask:None, debug_mask:None, combat:None,
    };
    world.relocate_vehicle(car, Isometry::new(vector![x,cfg.nominal_chassis_y(y),z],Vector::y()*yaw));
    world.apply_player_input_packet(car,input(0,[0.,0.,1.]));
    for _ in 0..120 { world.step(dt); }
    let settled = *world.bodies[h].translation();
    assert!(world.wheels[&h].iter().all(|w| w.grounded && w.normal_force > 0.));
    assert!((settled.x-x).hypot(settled.z-z) < 0.3);
    // Identical launch protocol. No subsequent pose or velocity corrections.
    let forward = world.bodies[h].rotation() * Vector::z();
    world.bodies[h].set_linvel(forward * 4., true);
    let mut cmds = Vec::new();
    let mut last_input = 0_f32;
    let mut last_angle = world.vehicles[car].steer_angle;
    let mut peak_rate = 0_f32;
    let mut max_error = 0_f32;
    let mut near = f32::INFINITY;
    let mut min_load = [f32::INFINITY;4];
    let mut counts = [0usize;5];
    let mut first_loss = None;
    let mut station = start;
    for step in 0..playback.map_or(600, |cmd| cmd.len()) {
        let body = &world.bodies[h];
        let f = body.rotation() * Vector::z();
        let p = body.translation();
        let control = playback.map_or_else(|| {
            let t = s.partition_point(|d| *d < s[station] + 3.).min(path.len()-1);
            let [tx,_,tz,tyaw] = path[t];
            let dx = tx + cfg.rear_axle_z*tyaw.sin() - (p.x + cfg.rear_axle_z*f.x);
            let dz = tz + cfg.rear_axle_z*tyaw.cos() - (p.z + cfg.rear_axle_z*f.z);
            let demand = (2.*wheelbase*(f.x*dz-f.z*dx)/(dx*dx+dz*dz).max(0.01)).atan() / cfg.max_steer_angle;
            // Synthetic input slew bound in normalized units per second.
            let steer = demand.clamp(-1.,1.).clamp(last_input-1.5*dt,last_input+1.5*dt);
            let error = 4. - body.linvel().dot(&f);
            [steer,(0.12+0.32*error).clamp(0.,0.65),(-0.22*error).clamp(0.,0.4)]
        }, |cmd| cmd[step]);
        last_input = control[0];
        cmds.push(control);
        world.apply_player_input_packet(car,input(step as u32+1,control));
        world.step(dt);
        let p = world.bodies[h].translation();
        // Local closest station avoids jumping to another leg at a crossing.
        let search = station.saturating_sub(4).max(start)..(station+20).min(path.len());
        station = search.min_by(|&a,&b| distance(&path[a],p.x,p.z).total_cmp(&distance(&path[b],p.x,p.z))).unwrap();
        max_error = max_error.max(distance(&path[station],p.x,p.z));
        near = near.min(distance(&path[anchor],p.x,p.z));
        let wheels = &world.wheels[&h];
        assert_eq!(wheels.len(),4);
        let n = wheels.iter().filter(|w| w.grounded).count();
        counts[n] += 1;
        if n < 4 && first_loss.is_none() { first_loss = Some(json!({"tick":step+1,"xyz":[p.x,p.y,p.z],
            "wheels":wheels.iter().filter(|w| !w.grounded).map(|w| &w.debug_id).collect::<Vec<_>>()})); }
        for (min,w) in min_load.iter_mut().zip(wheels) {
            assert!(w.normal_force.is_finite() && w.normal_force >= 0.);
            *min = min.min(w.normal_force);
        }
        let angle = world.vehicles[car].steer_angle;
        peak_rate = peak_rate.max(((angle-last_angle)/dt).abs());
        last_angle = angle;
        if playback.is_none() && station >= end {break;}
    }
    let report = json!({"car":car,"settleTicks":120,"launchMps":4,"ticks":cmds.len(),"counts":counts,
        "firstLoss":first_loss,"stationM":s[station]-s[start],"targetM":s[end]-s[start],
        "nearestAnchorM":near,"maxPathErrorM":max_error,"peakRackDegPerS":peak_rate.to_degrees(),
        "minimumWheelLoadN":min_load,"wheelOrder":world.wheels[&h].iter().map(|w| &w.debug_id).collect::<Vec<_>>()});
    world.despawn_vehicle_for_player(car);
    (report,cmds)
}
