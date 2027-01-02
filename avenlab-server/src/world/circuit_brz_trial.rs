//! Actual stock BRZ physics on sealed mixed collider fixtures. Test-only.
//! Not a normal-room authorization, network ACK, or visual revision proof.
use super::circuit_mixed::{Catalog, Key, MixedRing, Needs, Revision, Scene};
use crate::physics::{PhysicsWorld, SIMULATION_DT};
use rapier3d::prelude::*;
use sha2::{Digest, Sha256};
use std::collections::BTreeSet;
use std::io::Read;

// Catalog tags are real gameplay surfaces, not arbitrary fixture IDs.
// 1 is sand, 2 is mud; using them on asphalt changes traction, rolling
// resistance, soil sink, weather, and pavement seam suspension handling.
const GROUND: u128 = crate::loose_surface::Surface::Dirt as u128;
const ROAD: u128 = crate::weather::pavement::PAVEMENT_TAG;
const MAX_LOAD_FLOOR: f32 = 50.0;
const RESERVE: usize = 16;
const DRIVER: &str = "private-brz";

#[derive(Clone)]
struct Sample {
    p: Vector<f32>,
    keys: BTreeSet<Key>,
}
fn scene(w: &mut PhysicsWorld) -> Scene<'_> {
    Scene { colliders: &mut w.colliders, bodies: &mut w.bodies, islands: &mut w.island_manager, query: &mut w.query_pipeline }
}
fn install(w: &mut PhysicsWorld, ring: &mut MixedRing, revision: Revision, keys: &BTreeSet<Key>) -> usize {
    let need = Needs::from([(1,keys.clone())]);
    let pins = BTreeSet::new();
    let mut plan = ring.prepare(&need,&pins,RESERVE).expect("trial capacity and key review");
    let ordered: Vec<_> = plan.keys().iter().copied().collect();
    // Simulated local fixture receipt, never a transport acknowledgement.
    assert!(plan.acknowledge(1,revision,plan.epoch(),&ordered));
    let peak = ring.commit(&mut scene(w),plan,&need,&pins,RESERVE).expect("mixed transaction");
    assert!(ring.covers(&w.colliders,&need,&pins));
    peak
}
fn catalog(bytes: &[u8], revision: Revision) -> Catalog {
    Catalog::decode(bytes,revision,InteractionGroups::new(Group::GROUP_1,Group::GROUP_2),GROUND,ROAD).expect("approved fixture")
}
fn metadata(p: Vector<f32>, yaw: f32) -> PhysicsWorld {
    // There is deliberately no static fallback road, terrain or floor. Metadata
    // only supplies stock spawn; all support must come from the mixed ring.
    let map = serde_json::from_value(serde_json::json!({
      "schema_version":2,"map_id":"mixed_brz_diagnostic",
      "coordinate_system":{"units":"meters","up_axis":"y","forward_axis":"-z"},
      "cell":[200.0,200.0],"surface":{"road_y":p.y},
      "layout":{"kind":"fixed_grid","origin":[0,0],"size":[1,1]},
      "team_spawns":{"red":[{"chunk":[0,0],"local":[p.x,p.z],"yaw":yaw,"surface_y":p.y}],"blue":[]},
      "visuals":[{"id":"diagnostic-only","asset":"unused.glb","position":[0.,0.,0.],"rotation":[0.,0.,0.,1.],"scale":[1.,1.,1.]}],
      "roads":[],"buildings":[]
    })).unwrap();
    let w=PhysicsWorld::from_editor_document(map).unwrap();
    assert!(w.colliders.is_empty(),"unexpected fallback geometry");
    w
}
fn planar(v: Vector<f32>) -> Vector<f32> { vector![v.x,0.,v.z] }
fn check(w: &PhysicsWorld, h: RigidBodyHandle, label: &str, tick: usize) -> f32 {
    let c=&w.vehicles[DRIVER];
    let b=&w.bodies[h];
    assert!(b.translation().iter().chain(b.linvel().iter()).all(|v|v.is_finite()) && !w.is_defeated(DRIVER),"{label} tick {tick}: body failure");
    assert_eq!(w.wheels[&h].len(),4);
    let mut min=f32::INFINITY;
    for wheel in &w.wheels[&h] {
        assert!(wheel.grounded && wheel.normal_force>=MAX_LOAD_FLOOR,
            "{label} tick {tick}: wheel {} grounded={} load={} position={:?}",wheel.debug_id,wheel.grounded,wheel.normal_force,b.translation());
        // The vertical probe used by the reference replay is not the tilted
        // suspension ray at the car's actual dynamic pose. Query exactly the
        // same measured collider and seam fallback as the force solver.
        let (hit,contact)=crate::vehicle_forces::pavement_seam::cast(
            wheel,h,&w.query_pipeline,&w.bodies,&w.colliders,
            |q|crate::suspension_contact::build_suspension_contact_with_collider(
                wheel,&c.steering,b,q,&w.bodies,&w.colliders,h,b.mass()*9.81/4.,
                crate::physics::vehicle_collision_groups(false)))
            .unwrap_or_else(||panic!("{label} tick {tick}: wheel {} actual suspension ray missing, body={:?}, center={:?}",wheel.debug_id,b.translation(),wheel.world_center));
        assert_eq!(w.colliders[hit].user_data,ROAD,
            "{label} tick {tick}: wheel {} actual suspension support not intended pavement; body={:?} center={:?} contact={:?}",
            wheel.debug_id,b.translation(),wheel.world_center,contact.hit_point);
        min=min.min(wheel.normal_force);
    }
    assert!(c.powertrain.running,"{label} engine not running");
    for &co in b.colliders() {
        assert!(!w.narrow_phase.contact_pairs_with(co).any(|q|q.has_any_active_contact),"{label} tick {tick}: chassis contact");
    }
    min
}
fn needed(s:&[Sample], i:usize)->BTreeSet<Key> {
    let lo=i.saturating_sub(3);let hi=(i+5).min(s.len()-1);
    s[lo..=hi].iter().flat_map(|x|x.keys.iter().copied()).collect()
}
fn drive(bytes:&[u8], rev:Revision, label:&str, s:&[Sample]) {
    assert!((20..=5000).contains(&s.len()));
    for pair in s.windows(2) { let d=(pair[1].p-pair[0].p).norm();assert!((0.2..=1.4).contains(&d),"{label}: disconnected station"); }
    let start=s[0].p;let dir=(s[1].p-start).normalize();
    let yaw=dir.x.atan2(dir.z);
    let mut w=metadata(start,yaw);
    let mut ring=MixedRing::new(catalog(bytes,rev));
    let mut active=needed(s,0);let mut peak=install(&mut w,&mut ring,rev,&active);
    let h=w.spawn_vehicle_for_player(DRIVER.into(),[0.;3],"brz","red").unwrap();
    let config=w.vehicles[DRIVER].config;
    let rot=Rotation::from_axis_angle(&Vector::y_axis(),yaw)*Rotation::from_axis_angle(&Vector::x_axis(),-dir.y.asin());
    let pose=Isometry::from_parts((start+rot*Vector::y()*config.nominal_chassis_y(0.)).into(),rot);
    w.relocate_vehicle(DRIVER,pose);
    {
       let c=w.vehicles.get_mut(DRIVER).unwrap();c.powertrain.engine_requested=true;c.brake=1.;
    }
    for _ in 0..180 { w.step(SIMULATION_DT); }
    let mut min_load=check(&w,h,label,0);
    let mut i=0usize;let mut swaps=1usize;let mut max_error=0f32;let mut distance=0f32;let mut last=*w.bodies[h].translation();
    let finish=s.len()-8;let mut complete=false;let mut ticks=0usize;
    let mut stopped_ticks=0usize;let mut braking_reported=false;let mut stop_position=None;
    let mut progress_tick=0usize;
    // Only controls drive the car after initial placement; no velocity/pose
    // assignment, artificial wheel force, reset, or fallback collision.
    for tick in 1..=s.len()*100 {
        ticks=tick;
        let p=*w.bodies[h].translation();let v=*w.bodies[h].linvel();
        let near=(i.saturating_sub(2)..=(i+8).min(s.len()-1)).min_by(|&a,&b|
            planar(s[a].p-p).norm_squared().total_cmp(&planar(s[b].p-p).norm_squared())).unwrap();
        assert!(near+2>=i,"{label} backwards");
        if near>i { i=near; progress_tick=tick; }
        let target=(i+4).min(s.len()-1);
        assert!(i>=finish || tick-progress_tick<600,"{label} tick {tick} stalled at station {i}, position={p:?} velocity={v:?} throttle={} gear={} grade={} RPM={}",w.vehicles[DRIVER].throttle,w.vehicles[DRIVER].powertrain.gear,w.vehicles[DRIVER].powertrain.grade,w.vehicles[DRIVER].powertrain.rpm);
        let cross=planar(s[i].p-p).norm();
        // Keep the existing sampled 0.80m envelope; continuous projection is
        // extra telemetry, not a relaxation of the admission threshold.
        let lateral=(i.saturating_sub(2)..(i+3).min(s.len()-1)).map(|j| {
            let a=planar(s[j].p);let d=planar(s[j+1].p)-a;
            let t=((planar(p)-a).dot(&d)/d.norm_squared().max(1e-8)).clamp(0.,1.);
            (planar(p)-(a+d*t)).norm()
        }).fold(f32::INFINITY,f32::min);
        if (cross>=0.70 && tick%30==0) || tick%600==0 {
            println!("{label} tick {tick}: sample_error={cross:.3} lateral={lateral:.3} position={p:?} velocity={v:?} steer={:.3} anchors={}",w.vehicles[DRIVER].steer,w.vehicles[DRIVER].parking_tires.iter().flatten().count());
        }
        max_error=max_error.max(cross);
        assert!(cross<0.80,"{label} tick {tick}: left reference envelope {cross} (segment lateral {lateral}, position {p:?}, velocity {v:?}, steer {})",w.vehicles[DRIVER].steer);
        let keys=needed(s,i);
        if keys!=active {peak=peak.max(install(&mut w,&mut ring,rev,&keys));active=keys;swaps+=1;}
        let local=w.bodies[h].rotation().inverse()*planar(s[target].p-p);
        // Runtime forward is local +Z, but positive steer turns toward -X.
        // Correct controller convention; production steering is unchanged.
        // Pursuit from the rear axle uses the actual BRZ wheelbase and steering lock.
        let rear=vector![local.x,0.,local.z-config.rear_axle_z];
        let steering=-(2.*config.wheelbase()*rear.x/rear.norm_squared().max(0.25)).atan()/config.max_steer_angle;
        // Signed velocity along the route (rollback is not forward progress).
        let forward=planar(s[(i+1).min(s.len()-1)].p-s[i.saturating_sub(1)].p).normalize();
        let want=(if i>=finish {0.} else {2.2})-planar(v).dot(&forward);
        assert!(planar(v).norm()<3.5,"{label} tick {tick}: diagnostic speed exceeded");
        {
            let c=w.vehicles.get_mut(DRIVER).unwrap();
            // Use full service brake on a grade. 0.7 never engaged the existing
            // engine's >0.8 near-rest brake hold. Apply the real rear cable only
            // at walking speed, not while cornering or accelerating.
            let stopping=i>=finish;
            c.steer=if stopping && planar(v).norm()<0.5 {0.} else {steering.clamp(-0.7,0.7)};
            c.throttle=if stopping {0.} else {(want*0.30).clamp(0.,0.70)};
            c.brake=if stopping {1.} else {(-want*0.35).clamp(0.,0.8)};
            c.handbrake=if stopping && planar(v).norm()<0.5 {1.} else {0.};
        }
        w.step(SIMULATION_DT);
        min_load=min_load.min(check(&w,h,label,tick));
        let p=*w.bodies[h].translation();
        let step=planar(p-last).norm();assert!(step<0.15,"{label} tick {tick}: unexpected teleport");
        distance+=step;last=p;
        if i>=finish {
            if !braking_reported {println!("{label}: braking at station {i} tick {tick}, speed {:.3}",planar(*w.bodies[h].linvel()).norm());braking_reported=true;}
            let speed=planar(*w.bodies[h].linvel()).norm();
            if speed<0.10 {
                let anchor=*stop_position.get_or_insert(p);
                assert!(planar(p-anchor).norm()<0.15,"{label}: parking drift exceeds 0.15m");
                stopped_ticks+=1;
                // Confirm a sustained two-second stop, not a transient zero-speed sample.
                if stopped_ticks>=120 {complete=true;break;}
            } else {stopped_ticks=0;stop_position=None;}
        }
    }
    println!("powered segment {label}: ticks={ticks} distance_m={distance:.3} completed={complete} station={i}/{finish} minimum_wheel_load_n={min_load:.2} max_reference_error_m={max_error:.3} swaps={swaps} peak={peak} held_stop_ticks={stopped_ticks}");
    assert!(complete && distance>8.,"{label}: did not complete powered segment");
}
fn mesh(b:&mut Vec<u8>,x:f32,y:f32,z:f32) { mesh_grade(b,x,y,z,0.); }
fn mesh_grade(b:&mut Vec<u8>,x:f32,y:f32,z:f32,grade:f32) {
    for a in [4u32,2] { b.extend(a.to_le_bytes()); }
    for p in [[x,y+grade*z,z],[x,y+grade*(z+10.),z+10.],[x+10.,y+grade*z,z],[x+10.,y+grade*(z+10.),z+10.]] { for a in p {b.extend(a.to_le_bytes());} }
    for a in [0u32,1,2,2,1,3] { b.extend(a.to_le_bytes());}
}
#[test]
fn circuit_brz_synthetic_powered_transition() {
    let mut b=b"AVMIX001".to_vec();
    for a in [0f64,0.] {b.extend(a.to_le_bytes());}
    for a in [4u32,0] {b.extend(a.to_le_bytes());}
    for z in [0i32,10,20,30] {
        let kind=if z==10||z==20 {2u32}else{3};
        b.extend(0i32.to_le_bytes());b.extend((-z).to_le_bytes());b.extend(kind.to_le_bytes());
        if kind==3 {mesh(&mut b,0.,-0.25,z as f32);}
        mesh(&mut b,0.,0.,z as f32);
    }
    let s=(5i32..36).map(|z|Sample{p:vector![5.,0.,z as f32],keys:[(0,0),(0,-10),(0,-20),(0,-30)].into_iter().filter(|&(_,n)| (z+n).abs()<=15).collect()}).collect::<Vec<_>>();
    drive(&b,Sha256::digest(&b).into(),"synthetic",&s);
    // Normal spawn is 30 m higher than the real lower road. The vehicle is
    // initially placed once on the validated road; sustained driving support
    // must prevent the old spawn-height recovery timer from relocating it.
    let lower=vector![5.,0.,5.];
    let mut w=metadata(vector![5.,30.,5.],0.);
    let revision:Revision=Sha256::digest(&b).into();
    let mut ring=MixedRing::new(catalog(&b,revision));
    install(&mut w,&mut ring,revision,&needed(&s,0));
    let h=w.spawn_vehicle_for_player(DRIVER.into(),[0.;3],"brz","red").unwrap();
    let cfg=w.vehicles[DRIVER].config;
    let pose=Isometry::translation(lower.x,lower.y+cfg.nominal_chassis_y(0.),lower.z);
    w.relocate_vehicle(DRIVER,pose);
    { let c=w.vehicles.get_mut(DRIVER).unwrap(); c.powertrain.engine_requested=true;c.brake=1.; }
    for tick in 0..240 {
        w.step(SIMULATION_DT);
        assert!(w.bodies[h].translation().y<2.,"lower supported road unexpectedly recovered at tick {tick}");
        if tick>=120 {check(&w,h,"synthetic lower road",tick);}
    }
    // Actual opposing left/right turns across the same land/deck boundary.
    // A straight-only test did not expose the inverted diagnostic input.
    let curved=(5i32..36).map(|z| {
        let x=5.+1.05*((z as f32-5.)*std::f32::consts::TAU/30.).sin();
        Sample { p:vector![x,0.,z as f32], keys:[(0,0),(0,-10),(0,-20),(0,-30)].into_iter().filter(|&(_,n)|(z+n).abs()<=15).collect() }
    }).collect::<Vec<_>>();
    drive(&b,Sha256::digest(&b).into(),"synthetic-curved",&curved);
    // Sustained brake hold and launch on actual firm pavement at 6% grade,
    // in both directions, with the same mixed land/deck transition.
    for grade in [0.06f32,-0.06] {
        let mut ramp=b"AVMIX001".to_vec();
        for a in [0f64,0.] {ramp.extend(a.to_le_bytes());}
        for a in [4u32,0] {ramp.extend(a.to_le_bytes());}
        for z in [0i32,10,20,30] {
            let kind=if z==10||z==20 {2u32}else{3};
            ramp.extend(0i32.to_le_bytes());ramp.extend((-z).to_le_bytes());ramp.extend(kind.to_le_bytes());
            if kind==3 {mesh_grade(&mut ramp,0.,-0.25,z as f32,grade);}
            mesh_grade(&mut ramp,0.,0.,z as f32,grade);
        }
        let graded=s.iter().map(|row| Sample{p:vector![row.p.x,row.p.z*grade,row.p.z],keys:row.keys.clone()}).collect::<Vec<_>>();
        drive(&ramp,Sha256::digest(&ramp).into(),if grade>0. {"synthetic-uphill"}else{"synthetic-downhill"},&graded);
    }
}
/// Public synthetic regression: long-coordinate world, mild crossfall and
/// both travel directions. It exercises ordinary launch and the same strict
/// 120-tick stop; no private route geometry or alternate assertion.
#[test]
fn circuit_brz_synthetic_high_world_brake_hold() {
    let x0 = 6500_i32;
    let z0 = 16000_i32;
    let grade = 0.045_f32;
    let camber = 0.025_f32;
    let height = |x: f32, z: f32| grade * (z - z0 as f32) + camber * (x - x0 as f32);
    let mut b = b"AVMIX001".to_vec();
    for v in [0f64, 0.] { b.extend(v.to_le_bytes()); }
    for v in [4u32, 0] { b.extend(v.to_le_bytes()); }
    for z in [z0, z0 + 10, z0 + 20, z0 + 30] {
        b.extend(x0.to_le_bytes());
        b.extend((-z).to_le_bytes());
        let kind: u32 = if z == z0 + 10 || z == z0 + 20 { 2 } else { 3 };
        b.extend(kind.to_le_bytes());
        for offset in if kind == 3 { &[-0.25f32, 0.] as &[f32] } else { &[0.] } {
            for v in [4u32, 2] { b.extend(v.to_le_bytes()); }
            let x = x0 as f32;
            let z = z as f32;
            for (xx, zz) in [(x, z), (x, z + 10.), (x + 10., z), (x + 10., z + 10.)] {
                for v in [xx, height(xx, zz) + *offset, zz] { b.extend(v.to_le_bytes()); }
            }
            for v in [0u32, 1, 2, 2, 1, 3] { b.extend(v.to_le_bytes()); }
        }
    }
    let route = (z0 + 5..=z0 + 35).map(|z| {
        let zz = z as f32;
        let x = x0 as f32 + 5. + 0.6 * ((zz - z0 as f32 - 5.) * std::f32::consts::TAU / 30.).sin();
        Sample { p: vector![x, height(x, zz), zz],
            keys: [z0, z0 + 10, z0 + 20, z0 + 30].into_iter().filter(|&k| (z-k).abs() <= 15).map(|k| (x0, -k)).collect() }
    }).collect::<Vec<_>>();
    drive(&b, Sha256::digest(&b).into(), "synthetic-high-world-uphill", &route);
    let reverse = route.into_iter().rev().collect::<Vec<_>>();
    drive(&b, Sha256::digest(&b).into(), "synthetic-high-world-downhill", &reverse);
}

fn read(path:&str, hash:&str, cap:u64)->(Vec<u8>,Revision) {
    let p=std::env::var(path).expect("private input path");let want=std::env::var(hash).expect("approved SHA256");
    let mut v=Vec::new();std::fs::File::open(p).unwrap().take(cap+1).read_to_end(&mut v).unwrap();
    assert!((v.len() as u64)<=cap);let d=Sha256::digest(&v);assert_eq!(format!("{d:x}"),want);(v,d.into())
}
#[test]
#[ignore="requires approved private mixed collision and contiguous route fixtures"]
fn circuit_brz_private_powered_segments() {
    let(b,rev)=read("AVENSKY_MIXED_PACK","AVENSKY_MIXED_SHA256",192*1024*1024);
    let(routes,_)=read("AVENSKY_BRZ_SEGMENTS","AVENSKY_BRZ_SEGMENTS_SHA256",16*1024*1024);
    let data:Vec<(String,Vec<([f32;3],Vec<Key>)>)>=serde_json::from_slice(&routes).unwrap();
    assert!((1..=20).contains(&data.len()));
    for (label,rows) in data {
        let s=rows.into_iter().map(|(p,keys)|Sample{p:vector![p[0],p[1],p[2]],keys:keys.into_iter().collect()}).collect::<Vec<_>>();
        drive(&b,rev,&label,&s);
    }
}
