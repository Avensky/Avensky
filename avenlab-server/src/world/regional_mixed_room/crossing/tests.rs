use super::*;
use super::super::{POINT_LOMA_MANIFEST, native_pavement, open, paved_wheels, race_pages};

#[test]
fn regional_palm_separates_all_three_levels() {
    let p = plan();
    assert!(p.stations.windows(2).all(|w| w[1][0] > w[0][0]
        && (w[0][1]-w[1][1]).abs() < 0.05*(w[1][0]-w[0][0])));
    assert!(p.stations.iter().all(|[_,_,c,n,s,mn,ms,g]|
        n < mn && mn <= c && c <= ms && ms < s && (0.0..=0.02).contains(g)));
    assert!(p.flyover.windows(2).all(|w| (w[1][1]-w[0][1]).abs() < 0.095*(w[1][0]-w[0][0])));
    assert!(grade(7047., 13.6, 14651.5, true) - 11.8 - 1.2 > 5.);
    assert!(grade(7035., 15., 14659., true) - 11.8 - 1.2 > 5.);
    assert_eq!(grade(7055., 2.5, 14635., true), 2.5);
    assert!(grade(7050., 6.4, 14675., false) < 2.);
    assert_eq!(grade(6990., 4.1, 14510., true), 4.1);
    assert_eq!(grade(6927., 10.8, 14649., true), 10.8);
    assert!(!replace_road(6928., 10.8, 14645.38));
    assert!(replace_road(6928., 10.8, 14645.39));
    assert!(replace_road(7010., 10.9, 14659.));
    assert!(!replace_road(7035., 15., 14659.));
    for [x,z,r,top] in p.piers {
        assert!(r > 1. && top > 19.);
        let [_,_,_,_,_,n,s,_] = at(&p.stations, x).unwrap();
        assert!(z-r > n && z+r < s || z-r > s + 3.5);
    }
}

#[test]
fn regional_palm_fork_and_southbound_merge_share_their_edges() {
    let p = plan();
    let [x,y,z,h] = p.flyover[0];
    let [lx,ly,lz,lh] = p.low[0];
    let [_,crest,_,_,south,_,_,_] = at(&p.stations,x).unwrap();
    assert_eq!((x,y),(lx,ly));
    assert!((y-crest).abs() < 0.001);
    assert!((z+h-lz+lh).abs() < 0.002);
    assert!((lz+lh-south).abs() < 0.002);
    let [x,y,z,h] = *p.low.last().unwrap();
    assert_eq!(p.low_join[0], [x,y,z,0.,h]);
    for pair in p.low_join.windows(2) {
        let (a,b) = (pair[0],pair[1]);
        let distance = (b[0]-a[0]).hypot(b[2]-a[2]);
        assert!((b[1]-a[1]).abs() < 0.06*distance);
    }
    for &[x,y,z,dx,dz] in &p.low_join {
        let [_,sx,sy] = at(&p.south,z-dz).unwrap();
        let gap = sx-8.95-(x-dx);
        assert!(gap > -0.002);
        if z >= 14820. {
            assert!(gap.abs() < 0.002 && (sy-y).abs() < 0.002);
        }
    }
    assert!(decks(&p).iter().all(|[a,b,c]|
        ((b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2])).abs() > 0.001));
}

// Exercise the live page swap and actual BRZ tread locations. The companion
// regional_palm_exit_drive runs the handling and suspension test under power.
#[test]
#[ignore = "requires the pinned private mixed collision pack"]
fn regional_palm_avenue_wheel_support() {
    let dir = std::env::var("AVENLAB_PALM_TEST_DIR").unwrap();
    let (mut w, mut live) = open(std::path::Path::new(&dir), POINT_LOMA_MANIFEST).unwrap();
    let config = crate::vehicle_setup::config_for_vehicle("brz").unwrap();
    let p = plan();
    assert!(live.race && live.valid_structures(&w) && live.road_overview().is_some());
    let mut sample = |[x,hint,z]: Vertex, [dx,dz]: [f32; 2]| {
        let mut pages = live.pins.clone();
        pages.extend(race_pages(x,z,0.,0.).unwrap());
        live.swap(&mut w,&pages).unwrap();
        let ray = Ray::new(point![x,hint+0.55,z],-Vector::y());
        let (handle, hit) = w.query_pipeline.cast_ray_and_get_normal(
            &w.bodies,&w.colliders,&ray,1.1,true,QueryFilter::only_fixed().exclude_sensors(),
        ).unwrap_or_else(|| panic!("missing pavement at {x} {z}"));
        assert!(native_pavement(&w.colliders[handle]) && hit.normal.y > 0.9, "surface at {x} {z}");
        let forward = vector![dx,0.,dz];
        let tangent = forward-hit.normal*forward.dot(&hit.normal);
        let y = ray.origin.y-hit.time_of_impact + config.nominal_chassis_y(0.)/hit.normal.y;
        let pose = Isometry::from_parts(vector![x,y,z].into(), Rotation::face_towards(&tangent,&hit.normal));
        assert_eq!(paved_wheels(&w,config,pose),4,"tread at {x} {z}");
        assert!(w.vehicle_pose_clear(RigidBodyHandle::invalid(),config,pose),"hull at {x} {z}");
    };
    // Saturn receiving lanes, the five-lane approach and the four bridge lanes.
    for (x,west,east,width) in [(6524.,6,3,3.35),(6560.,6,3,3.35),(6660.,3,5,3.5),
        (6700.,3,5,3.5),(6750.,3,5,3.5),(6800.,3,2,3.5),(6888.,3,2,3.5),
        (7035.34,2,2,3.55),(7075.,2,2,3.55),(7105.,2,2,3.55)]
    {
        let [_,y,c,_,_,mn,ms,g] = at(&p.stations,x).unwrap();
        for (count,edge,dir) in [(west,mn,-1.),(east,ms,1.)] {
            for lane in 0..count {
                let z = edge + dir*width*(lane as f32+0.5);
                sample([x,y-(z-c).abs()*g,z],[dir,0.]);
            }
        }
    }
    // Both approved lanes through the narrow original-to-new deck seam.
    for offset in [-1.825_f32,1.825] {
        let r = 9.9 + offset;
        for i in -12..=0 {
            sample([6919.3+r,10.8,14646.5+i as f32*0.25],[0.,1.]);
        }
        for i in 0..=32 {
            let a = std::f32::consts::FRAC_PI_2*i as f32/32.;
            sample([6919.3+r*a.cos(),10.8+0.2*a.sin(),14646.5+r*a.sin()],[-a.sin(),a.cos()]);
        }
    }
    for branch in [&p.flyover, &p.low] {
        for pair in branch.windows(2) {
            let [x,y,z,h] = pair[0];
            let [u,v,w,k] = pair[1];
            let mid = [(x+u)*0.5,(y+v)*0.5,(z+w)*0.5];
            let offset = if h.min(k) >= 3.5 { 1.75 } else { 0. };
            for sign in [-1.,1.] {
                sample([mid[0],mid[1],mid[2]+sign*offset],[u-x,w-z]);
            }
        }
    }
    sample([6935.635,20.47,14692.32],[1.,0.]);
    let mut last = [6920.,13.12,14707.8];
    for &[x,y,z,_,_] in &p.low_join[1..] {
        let [_,sx,_] = at(&p.south,z).unwrap();
        // Ease over the shared edge and finish in the outer through lane.
        let k = ((z-14820.)/56.).clamp(0.,1.);
        let next = [x+(sx-7.1-x)*k,y,z];
        // Stop with the entire chassis on the installed mainline. Its
        // southern end is one metre beyond the final merge taper vertex.
        let samples = if z+2.5 > p.south.last().unwrap()[0] { 3 } else { 4 };
        for i in 1..=samples {
            let t = i as f32*0.25;
            sample(std::array::from_fn(|j| last[j]+(next[j]-last[j])*t),
                [next[0]-last[0],next[2]-last[2]]);
        }
        last = next;
    }
}

#[test]
fn regional_palm_bike_path_has_a_continuous_south_bank() {
    let p = plan();
    for x in [6955.635,6959.635,6968.635,6975.635] {
        let [_,_,z] = at(&p.bike,x).unwrap();
        let mut h = bank(&p,x,20.,z);
        for d in 1..=22 {
            let next = bank(&p,x,20.,z+d as f32);
            assert!(next <= h && h-next < 0.7);
            h = next;
        }
        assert!(h < 1.8);
    }
    assert!(bank(&p,6959.635,16.07,14685.39) < 8.);
    assert!(bank(&p,6968.635,17.22,14697.39) < 2.);
    assert_eq!(bank(&p,6968.635,1.2,14697.39),1.2);
    assert_eq!(bank(&p,6968.635,10.1,14720.),10.1);
}
