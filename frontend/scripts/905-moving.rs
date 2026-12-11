// Offline moving approach to the first duplicate-collider contact loss.
// Fixture coordinates are in the generated game world, not a GIS survey.
use crate::{physics::{PhysicsWorld, SIMULATION_DT}, state::InputPacket};
use rapier3d::prelude::*;
use serde_json::{json, Value};

type Pose = [f32; 4];
pub(super) type Controls = [f32; 3];

fn distance(a: &Pose, x: f32, z: f32) -> f32 { (a[0]-x).hypot(a[2]-z) }

// A vertical section at the final wheel center, after integration. This
// identifies nearby authored faces. It does not identify which pre-step
// spring or tire contact produced the reported load.
fn surfaces(world: &PhysicsWorld, layout: &crate::world::authored_layout::AuthoredLayout, [x, y, z]: [f32; 3]) -> Vec<Value> {
    let ray = Ray::new(point![x, y + 2., z], -Vector::y());
    let mut hits = Vec::new();
    world.query_pipeline.intersections_with_ray(
        &world.bodies, &world.colliders, &ray, 4., false,
        QueryFilter::only_fixed().exclude_sensors().groups(crate::physics::vehicle_collision_groups(false)),
        |handle, hit| {
            if hit.normal.y <= 0. { return true; }
            let owner = world.colliders[handle].parent()
                .and_then(|h| usize::try_from(world.bodies[h].user_data).ok())
                .and_then(|tag| tag.checked_sub(1)).and_then(|i| layout.objects.get(i))
                .map(|obj| obj.id.as_str());
            hits.push((ray.origin.y - hit.time_of_impact, owner));
            true
        },
    );
    hits.sort_by(|a,b| b.0.total_cmp(&a.0).then_with(|| a.1.cmp(&b.1)));
    hits.into_iter().map(|(height,owner)| json!({"y":height,"owner":owner})).collect()
}

pub(super) fn drive(world: &mut PhysicsWorld, car: &str, path: &[Pose], westbound: bool, playback: Option<&[Controls]>) -> (Value, Vec<Controls>) {
    // Both westbound exits approach the same overlap, then separate on
    // their own 8 m turns. Continue far enough to test the separate exits.
    let (ax,az,exit_m) = if westbound { (1074.93,2072.41,39.) } else { (1072.973,2079.129,8.) };
    let anchor = path.iter().enumerate().min_by(|(_,a),(_,b)|
        distance(a,ax,az).total_cmp(&distance(b,ax,az))).unwrap().0;
    assert!(distance(&path[anchor],ax,az) < 0.5);
    let mut s = vec![0.];
    for ab in path.windows(2) { s.push(s.last().unwrap() + distance(&ab[0], ab[1][0], ab[1][2])); }
    let start = s.partition_point(|d| *d < s[anchor] - 17.);
    let end = s.partition_point(|d| *d < s[anchor] + exit_m);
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
    let mut first_zero_load = None;
    let mut zero_load_ticks = [0usize;4];
    let record_rails = std::env::var_os("JUNCTION_RAIL_TRACE").is_some();
    let mut collider_poses = Vec::new();
    // Native body tags index the expanded layout, while the public map snapshot stays compact.
    let mut layout = world.active_map_definition().unwrap().authored_layout.as_ref().unwrap().clone();
    if crate::world::rails::needs_expansion(&layout) { crate::world::rails::expand(&mut layout); }
    let objects = &layout.objects;
    let mut side = std::collections::HashSet::new();
    let mut panel_count = 0;
    let mut cap_count = 0;
    let mut side_ticks = 0;
    let mut first_side_id = None;
    let mut median = std::collections::HashSet::new();
    for (_, body) in world.bodies.iter().filter(|(_, b)| b.is_fixed()) {
        let object = body.user_data.checked_sub(1).and_then(|tag| objects.get(tag as usize));
        if let Some(o) = object {
            let panel = o.piece == "highway-guardrail" && o.id.starts_with('@');
            let cap = o.piece == "rail-cap";
            if panel || cap {
                for &handle in body.colliders().iter().filter(|h| world.colliders[**h].is_enabled()) {
                    side.insert(handle);
                    panel_count += usize::from(panel);
                    cap_count += usize::from(cap);
                }
            }
        }
        if object.is_some_and(|o| o.piece == "concrete-divider") {
            median.extend(body.colliders().iter().copied());
        }
    }
    let mut median_ticks = 0;
    let mut first_median_tick = None;
    let mut station = start;
    for step in 0..playback.map_or(if westbound {1200} else {600}, |cmd| cmd.len()) {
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
        if !side.is_empty() {
            let hit = world.bodies[h].colliders().iter().find_map(|&chassis| {
                world.narrow_phase.contact_pairs_with(chassis).find_map(|pair| {
                    let other = if chassis == pair.collider1 { pair.collider2 } else { pair.collider1 };
                    (pair.has_any_active_contact && side.contains(&other)).then_some(other)
                })
            });
            if let Some(handle) = hit {
                side_ticks += 1;
                first_side_id.get_or_insert_with(|| {
                    let body = world.colliders[handle].parent().unwrap();
                    &objects[world.bodies[body].user_data as usize - 1].id
                });
            }
        }
        if !median.is_empty() && world.bodies[h].colliders().iter().any(|&chassis| {
            world.narrow_phase.contact_pairs_with(chassis).any(|pair| pair.has_any_active_contact &&
                (median.contains(&pair.collider1) || median.contains(&pair.collider2)))
        }) {
            median_ticks += 1;
            first_median_tick.get_or_insert(step + 1);
        }
        if record_rails {
            let handles = world.bodies[h].colliders();
            assert_eq!(handles.len(), 1, "extend the trace before measuring a compound chassis");
            let c = &world.colliders[handles[0]];
            let p = c.translation();
            let q = c.rotation().quaternion();
            collider_poses.push([p.x,p.y,p.z,q.i,q.j,q.k,q.w]);
        }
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
        if first_zero_load.is_none() && wheels.iter().any(|w| w.normal_force == 0.) {
            first_zero_load = Some(json!({"tick":step+1,"chassis":[p.x,p.y,p.z],"stationM":s[station]-s[start],
                "wheels":wheels.iter().map(|w| json!({"id":w.debug_id,"grounded":w.grounded,
                    "loadN":w.normal_force,"center":w.world_center,"verticalFaces":surfaces(world,&layout,w.world_center)
                })).collect::<Vec<_>>() }));
        }
        for (k,(min,w)) in min_load.iter_mut().zip(wheels).enumerate() {
            zero_load_ticks[k] += usize::from(w.normal_force == 0.);
            assert!(w.normal_force.is_finite() && w.normal_force >= 0.);
            *min = min.min(w.normal_force);
        }
        let angle = world.vehicles[car].steer_angle;
        peak_rate = peak_rate.max(((angle-last_angle)/dt).abs());
        last_angle = angle;
        if playback.is_none() && station >= end {break;}
    }
    let mut report = json!({"car":car,"settleTicks":120,"launchMps":4,"ticks":cmds.len(),"counts":counts,
        "firstLoss":first_loss,"firstZeroLoad":first_zero_load,"zeroLoadTicks":zero_load_ticks,"stationM":s[station]-s[start],"targetM":s[end]-s[start],
        "nearestAnchorM":near,"maxPathErrorM":max_error,"peakRackDegPerS":peak_rate.to_degrees(),
        "minimumWheelLoadN":min_load,"wheelOrder":world.wheels[&h].iter().map(|w| &w.debug_id).collect::<Vec<_>>()});
    report["sideCollision"] = json!({"panelColliders":panel_count,"capColliders":cap_count,"contactTicks":side_ticks,"firstId":first_side_id});
    if !median.is_empty() {
        report["medianCollision"] = json!({"colliderCount":median.len(),"contactTicks":median_ticks,
            "firstContactTick":first_median_tick});
    }
    if record_rails {
        let c = &world.colliders[world.bodies[h].colliders()[0]];
        let half = c.shape().as_cuboid().expect("expected the stock chassis box").half_extents;
        report["railTrace"] = json!({"half":[half.x,half.y,half.z],"poses":collider_poses});
    }
    world.despawn_vehicle_for_player(car);
    (report,cmds)
}
