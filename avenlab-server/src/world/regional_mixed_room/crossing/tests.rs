use super::*;
use super::super::{POINT_LOMA_MANIFEST, native_pavement, open, paved_wheels, race_pages};

mod baja_drive;

#[test]
fn regional_palm_freeway_banks_match_client_samples_on_both_exits() {
    let (p, n) = (plan(), north_plan());
    for [x,z,expected] in [[7050_f32,14911.,7.475],[7120.,14800.,4.0828],[7140.,14800.,7.0125],
        [7160.,14800.,5.94],[7200.,14980.,8.2],[7250.,15090.,7.4625]]
    {
        let base = grade(x.into(),13.,z.into(),false) as f32;
        let ground = freeway_bank(&p,&n,x,base,z);
        assert!((ground-expected).abs()<0.002, "Palm at {x},{z}: {ground}");
        assert_eq!(freeway_bank(&p,&n,x,1.,z),1.);
    }
    let exit = exit4::load();
    let trim = exit.terrain();
    for (x,h) in [(7436.5,9.4039),(7446.5,12.2336),(7456.5,13.0),(7470.5,13.)] {
        assert!((trim(x,13.,15300.)-h).abs()<0.003, "Coronado at {x}");
        assert_eq!(trim(x,1.,15300.),1.);
    }
}

#[test]
fn regional_coronado_avenue_blends_high_ground_to_the_untouched_survey() {
    use super::super::{FRAME, MixedRing, Scene};
    use crate::{loose_surface::Surface, weather::pavement::PAVEMENT_TAG};
    use sha2::{Digest, Sha256};

    // Check the approach, the sloping verge beside the Hollister arm,
    // then the unmodified survey outside the 20 m blend. All three
    // samples remain in the grading search window.
    let mut bytes = b"AVMIX001".to_vec();
    for value in FRAME { bytes.extend(value.to_le_bytes()); }
    for n in [3u32, 0] { bytes.extend(n.to_le_bytes()); }
    for dz in [0u32, 30, 80] {
        for word in [492080, 3604350 - dz, 1, 3, 1] { bytes.extend(word.to_le_bytes()); }
        for [x, z] in [[7356f32, 15466.], [7356., 15475.], [7365., 15466.]] {
            for value in [x, 18., z + dz as f32] { bytes.extend(value.to_le_bytes()); }
        }
        for i in 0..3u32 { bytes.extend(i.to_le_bytes()); }
    }
    let groups = InteractionGroups::all();
    let dirt = Surface::Dirt as u128;
    let mut catalog = Catalog::decode_paged(
        &bytes, Sha256::digest(&bytes).into(), groups, dirt, PAVEMENT_TAG,
    ).unwrap();
    install(&mut catalog, groups).unwrap();
    let mut ring = MixedRing::new(catalog);
    let mut scene = Scene {
        colliders: &mut ColliderSet::new(), bodies: &mut RigidBodySet::new(),
        islands: &mut IslandManager::new(), query: &mut QueryPipeline::new(),
    };
    let [x, y, z] = streets::plan().routes["coronadoApproach"][0];
    // The client independently checks these three survey vertices in
    // regional-palm-exit4-terrain. Cast inside that same triangle here.
    let [[ax, az, a], [bx, bz, b], [cx, cz, c]]: [[f32; 3]; 3] = serde_json::from_str(
        include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/tests/fixtures/hollister-bank.json")),
    ).unwrap();
    assert_eq!([ax, az, bx, bz, cx, cz], [7356., 15496., 7365., 15496., 7356., 15505.]);
    let bank = a + (x - ax) / (bx - ax) * (b - a) + (z + 30. - az) / (cz - az) * (c - a);
    for (dz, height, tag) in [(0, y, PAVEMENT_TAG), (30, bank, dirt), (80, 18., dirt)] {
        ring.sync_room(&mut scene, &[(492080, 3604350 - dz)].into(), 4).unwrap();
        let ray = Ray::new(point![x, 20., z + dz as f32], -Vector::y());
        let (handle, depth) = scene.query.cast_ray(
            scene.bodies, scene.colliders, &ray, 20., true, QueryFilter::only_fixed(),
        ).unwrap();
        assert_eq!(scene.colliders[handle].user_data, tag);
        assert!((20. - depth - height).abs() < 0.003, "station {dz} expected {height}, hit {}", 20. - depth);
    }
}

#[test]
fn regional_palm_north_bank_clears_old_ground_across_tile_seam() {
    let (p,n) = (plan(),north_plan());
    for [x,z,height] in [[7095.635,14451.387,8.21095],[7095.635,14525.387,3.3352],
        [7115.635,14555.137,4.5036],[7115.635,14575.387,3.6605],[7105.635,14605.387,3.172]]
    {
        assert!((planted_height(&n.banks,x,z).unwrap()-height).abs()<0.002);
        // Under the corrected east shoulder the existing underpass cut
        // protects the approach as well as the lower paved lane.
        let expected = if z == 14555.137 { 2. } else { height - 0.35 };
        assert!((north_bank(&p,&n,x,10.,z)-expected).abs()<0.002);
        assert_eq!(north_bank(&p,&n,x,1.,z),1.);
    }
    for x in [7083.,7159.] {
        assert_eq!(north_bank(&p,&n,x,11.,14605.387),11.);
    }
}

#[test]
fn regional_palm_west_rebuilds_deck_only_pages_and_joins_saturn() {
    use sha2::{Digest, Sha256};

    let west = west::plan();
    assert_eq!(west.sections.last(), plan().stations.first());
    assert!(west.sections.windows(2).all(|w| {
        let [a,b] = [w[0],w[1]];
        b[0] > a[0] && (b[1]-a[1]).abs() < (b[0]-a[0])*0.05
    }));
    for &[x,h,c,n,s,mn,ms,g] in &west.sections {
        assert!(n < mn && mn <= c && c <= ms && ms < s);
        assert!((0.0..=0.02).contains(&g));
        assert!(west::bank(x,h,c) <= h-0.5);
    }
    for name in ["east", "west", "strand", "beach"] {
        let path = &west.routes[name];
        assert!(path.len() >= 2 && path.windows(2).all(|w| {
            let [a,b] = [w[0],w[1]];
            (a[1]-b[1]).abs() < 0.06*(a[0]-b[0]).hypot(a[2]-b[2])
        }));
    }
    assert!(avenue_guide(false).last().unwrap()[0] - avenue_guide(false)[0][0] > 2800.);
    assert!(avenue_guide(true)[0][0] - avenue_guide(true).last().unwrap()[0] > 2800.);
    assert!(!west::replace_road(4215.63,14592.));
    assert!(west::replace_road(4215.64,14592.));
    assert!(west::replace_road(4548.,14715.38));
    assert!(!west::replace_road(4548.,14715.39));
    assert!(west::replace_road(6518.,14619.));

    // One synthetic legacy road triangle with no surrounding ground.
    // Run the real clipper in public CI without opening the private pack.
    let mut bytes = b"AVMIX001".to_vec();
    for value in super::super::FRAME { bytes.extend(value.to_le_bytes()); }
    for word in [1u32,0,489270,3605170,2,3,1] { bytes.extend(word.to_le_bytes()); }
    for point in [[4546f32,9.,14646.],[4546.,9.,14654.],[4554.,9.,14646.]] {
        for value in point { bytes.extend(value.to_le_bytes()); }
    }
    for i in 0..3u32 { bytes.extend(i.to_le_bytes()); }
    let groups = InteractionGroups::all();
    let mut catalog = Catalog::decode_paged(&bytes,Sha256::digest(&bytes).into(),groups,2,1).unwrap();
    catalog.grade_crossing(|_,y,_,_| y, replace_road).unwrap();
    assert_eq!(catalog.tile_count(),0);
    west::install(&mut catalog,groups,2,1).unwrap();
    for &[x,_,z] in west.routes.values().flatten() {
        if x > 6511. { continue; }
        for key in race_pages(x,z,0.,0.).unwrap() {
            assert!(catalog.kind(key).is_some(), "missing approach page at {x} {z}");
        }
    }
    // Side streets have to contribute both the road and its braking
    // footprint even when the private pack has no terrain there.
    streets::install(&mut catalog,groups,2,1).unwrap();
    for &[x,_,z] in streets::plan().routes.values().flatten() {
        for key in race_pages(x,z,0.,0.).unwrap() {
            assert!(catalog.kind(key).is_some(), "missing street page at {x} {z}");
        }
    }
    main_street::install(&mut catalog,groups,2,1).unwrap();
    // Start two sections inside the synthetic region. The south seam
    // needs the adjoining flyover and return installed in the live test.
    for &[x,_,z] in &main_street::guide()[2..] {
        for key in race_pages(x,z,0.,0.).unwrap() {
            assert!(catalog.kind(key).is_some(), "missing northbound page at {x} {z}");
        }
    }
    assert!(super::super::MixedRing::new(catalog).road_overview().is_some());
}

#[test]
fn regional_palm_separates_all_three_levels() {
    let p = plan();
    for x in [7016.,7047.,7095.,7128.] {
        assert_eq!(bank(&p,x,9.,14646.),1.9);
        assert_eq!(bank(&p,x,1.7,14676.),1.7);
    }
    assert_eq!(bank(&p,7073.,9.,14659.),9.);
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
    assert!(replace_road(7035., 15., 14659.));
    assert!(!replace_road(7035., 11.6, 14659.));
    assert!(!replace_road(7070., 2.5, 14634.));
    for [x,z,r,top] in p.piers {
        let [_,pavement,_,_,_,n,s,_] = at(&p.stations, x).unwrap();
        assert!(r > 1. && top-pavement > 6.);
        assert!(z-r > n && z+r < s || z-r > s + 3.5);
    }
}

#[test]
fn regional_palm_curved_span_keeps_both_lanes_and_shoulders() {
    let p = plan();
    let n = north_plan();
    let [x,y,z,half] = *p.flyover.last().unwrap();
    assert_eq!(n.span[0], [x,y,z,0.,half]);
    let [x,y,z,dx,dz] = *n.span.last().unwrap();
    let [end,west,east,a,b] = *n.upper.last().unwrap();
    assert_eq!((z,dz),(end,0.));
    assert!((x-dx-west).abs()<0.002 && (x+dx-east).abs()<0.002);
    assert!((y-a).abs()<0.002 && (y-b).abs()<0.002);
    for &[_,_,_,dx,dz] in &n.span {
        assert!(dx.hypot(dz) >= 3.5+1.5);
    }
    for name in ["flyoverLeft", "flyoverRight"] {
        let guide = &n.routes[name];
        assert!(guide[0][0] < p.flyover[0][0]);
        assert!(guide.last().unwrap()[2] < n.upper[0][0]);
        for pair in guide.windows(2) {
            let [a,b] = [pair[0],pair[1]];
            assert!((a[1]-b[1]).abs() < 0.11*(a[0]-b[0]).hypot(a[2]-b[2]));
        }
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
    assert!(decks(&p, &north_plan()).iter().all(|[a,b,c]|
        ((b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2])).abs() > 0.001));
}

// Exercise the live page swap and actual BRZ tread locations. The companion
// regional_palm_exit_drive runs the handling and suspension test under power.
#[test]
#[ignore = "requires the pinned private mixed collision pack"]
fn regional_palm_avenue_wheel_support() {
    let dir = std::env::var("AVENLAB_PALM_TEST_DIR").unwrap();
    let installed = || open(std::path::Path::new(&dir), POINT_LOMA_MANIFEST).unwrap();
    // Exercise both fitted jumps and the sand return on this same verified
    // map. Keep the truck's tracks and weather clock out of the road survey.
    let (trail, trail_room) = installed();
    assert!(trail_room.race && !trail_room.halted);
    baja_drive::fitted_trail(trail, trail_room);

    let (mut w, mut live) = installed();
    let config = crate::vehicle_setup::config_for_vehicle("brz").unwrap();
    let p = plan();
    assert!(live.race && live.valid_structures(&w) && live.road_overview().is_some());
    assert_eq!(live.installation()["palm_rainbow"], 1);
    assert_eq!(live.installation()["palm_station"], 1);
    // Exercise the actual private pack and all approved stock rigs at the
    // work departure before the longer four-wheel BRZ survey.
    let models: Vec<String> = serde_json::from_str(include_str!("../../../assets/regional-work-fleet.json")).unwrap();
    for model in models.iter().map(String::as_str).chain([crate::world::regional_mixed_room::work_fleet::BAJA]) {
        let h = live.spawn_palm_vehicle(&mut w, "operator", model, "red").unwrap();
        for _ in 0..60 {
            assert!(live.before_step(&mut w));
            w.step(crate::physics::SIMULATION_DT);
            live.after_step(&mut w);
        }
        let rig = w.vehicles["operator"].config;
        assert_eq!(w.wheels[&h].len(), rig.wheels, "{model} registered mounts");
        assert_eq!(paved_wheels(&w, rig, *w.bodies[h].position()), rig.wheels,
            "{model} needs pavement under every physical hub at Palm departure");
        super::super::work_fleet::assert_drive_and_stop(&mut live, &mut w, "operator", model);
        w.despawn_vehicle_for_player("operator");
    }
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
        let surface_y = ray.origin.y-hit.time_of_impact;
        let y = surface_y + config.nominal_chassis_y(0.)/hit.normal.y;
        let pose = Isometry::from_parts(vector![x,y,z].into(), Rotation::face_towards(&tangent,&hit.normal));
        assert_eq!(paved_wheels(&w,config,pose),4,"tread at {x} {z}");
        assert!(w.vehicle_pose_clear(RigidBodyHandle::invalid(),config,pose),"hull at {x} {z}");
        surface_y
    };
    let north = north_plan();
    // A guide follows the selected lane, including its transitions across
    // adjacent paged ribbons. Probe all four actual contact patches, not
    // merely the centerline or a synthetic surface-height query.
    let west = west::plan();
    let mut auxiliary = vec![*north.routes["flyoverRight"].last().unwrap()];
    auxiliary.extend_from_slice(main_street::guide());
    let station_paths = [station_guide(false), station_guide(true)];
    for route in north.routes.values().chain(std::iter::once(&loop_plan().route))
        .chain(west.routes.values()).chain(streets::plan().routes.values())
        .chain(&station_paths)
        .chain(std::iter::once(&auxiliary))
    {
        for pair in route.windows(2) {
            let [a,b] = [pair[0],pair[1]];
            let (dx,dz) = (b[0]-a[0], b[2]-a[2]);
            let steps = (dx.hypot(dz)/2.).ceil() as usize;
            for i in 0..steps {
                let k = i as f32 / steps as f32;
                sample(std::array::from_fn(|j| a[j]+(b[j]-a[j])*k), [dx,dz]);
            }
        }
    }
    // Verify through traffic across the bridge and into the original
    // survey on the far side of the Main Street diverge.
    for &[z,center,h] in &main_street::through() {
        for offset in [-5.475,-1.825,1.825,5.475] {
            sample([center+offset,h,z],[-0.13,-1.]);
        }
    }
    // Continue past the fork onto the original Silver Strand pavement.
    // Cross the exact western seam in both directions.
    let [x,h,c,_,_,_,_,fall] = west.sections[0];
    for side in [-1.,1.] {
        for d in -5..=5 {
            let dx = d as f32;
            sample([x+dx,h-7.*fall,c+side*7.+0.4*dx],[side,0.4*side]);
        }
    }
    // Preserve the installed 9th Street between the two new junctions.
    // These test cases straddle the old/new tile plane in both directions.
    for [z,h] in [[14795.387,4.27], [14835.387,4.47], [15435.387,3.39]] {
        for direction in [-1.,1.] {
            let x = 4546.7-1.85*direction;
            for d in -4..=4 {
                sample([x,h,z+d as f32], [0.,direction]);
            }
        }
    }
    // Probe both lane centers on every authored side-street approach. Use
    // the previous ray height so an unexpected step cannot hide in the grade.
    for j in &west.junctions {
        // Delaware has separate right-in and right-out lanes around a splitter.
        // Trace both turns in travel order, including the merge onto SR-75.
        assert_eq!(j.approach_guides.is_some(), j.x == 4317.);
        if let Some(guides) = &j.approach_guides {
            assert_eq!(j.south, 0.);
            for (index, guide) in guides.iter().enumerate() {
                assert!(guide.len() >= 2);
                let (first, last) = (guide[0], *guide.last().unwrap());
                let (street, main) = if index == 0 { (last, first) } else { (first, last) };
                assert!((street[2] - (j.z - j.north)).abs() <= 4.);
                let offset = if index == 0 { 1.975 } else { -1.975 };
                assert!((street[0] - j.x - offset).abs() < 0.01);
                assert!(if index == 0 { main[0] > j.x + 10. } else { main[0] < j.x - 10. });
                let mut h = first[1];
                for (i, &[x, _, z]) in guide.iter().enumerate() {
                    let a = guide[i.saturating_sub(1)];
                    let b = guide[(i + 1).min(guide.len() - 1)];
                    if i > 0 { assert!((0.95..=1.01).contains(&(x - a[0]).hypot(z - a[2]))); }
                    let next = sample([x, h, z], [b[0] - a[0], b[2] - a[2]]);
                    assert!((next - h).abs() < 0.15, "turn grade at {x} {z}");
                    h = next;
                }
            }
            continue;
        }
        // At Thermal and 18th the south arm meets only the eastbound lanes.
        // Test the through lanes on both sides of the island instead of
        // steering a perpendicular BRZ across the planter.
        let start = if j.x == 6171. || j.x == 6372. {
            for side in [-1., 1.] {
                for lane in [5.075, 8.625, 12.175] {
                    sample([j.x, j.y, j.z + side * lane], [side, 0.]);
                }
            }
            6
        } else {
            0
        };
        for (dir,length) in [(-1.,j.north),(1.,j.south)] {
            for lane in [-1.75,1.75] {
                let mut h = j.y;
                for d in (start..(length as usize).saturating_sub(4)).step_by(2) {
                    let point = [j.x+lane,h,j.z+dir*d as f32];
                    let next = sample(point,[0.,dir]);
                    assert!((next-h).abs() < 0.15,"leg grade at {point:?}");
                    h = next;
                }
            }
        }
    }
    for z in (14100..=14120).step_by(2) {
        let z=z as f32;
        for d in [-5.475,-1.825,1.825,5.475] {
            sample([7044.84+0.0934*(z-14105.387)+d,5.8,z],[-0.0934,-1.]);
        }
    }
    // Also exercise the inner ramp returning from the upper crossing and
    // its own taper. Continue onto the through lane, clear of the seam.
    for z in (14120..=14575).step_by(3) {
        let z = z as f32;
        let [_, cx, h] = at(&p.north,z).unwrap();
        let [_,x1,x2,a,b] = at(&north.upper,z.max(14170.)).unwrap();
        let t = ease(((z as f64)-14170.)/60.) as f32;
        let x = cx+5.475 + t*((x1+x2)*0.5-cx-5.475);
        sample([x,h+t*((a+b)*0.5-h),z],[-0.16,-1.]);
    }
    // Saturn receiving lanes, four eastbound lanes, the fork and two bridge lanes each way.
    for (x,west,east,width) in [(6524.,6,3,3.35),(6560.,6,3,3.35),(6660.,3,4,3.5),
        (6700.,3,4,3.5),(6750.,3,5,3.5),(6800.,3,2,3.5),(6888.,3,2,3.5),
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
    let [seat_x, seat_y, seat_z, _] = *p.flyover.last().unwrap();
    sample([seat_x, seat_y, seat_z], [1., 0.]);
    let [x,y,z,_,_] = p.low_join[0];
    let mut last = [x,y,z];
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
        let [_,_,z] = at(&p.bank_profile,x).unwrap();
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
    // This point is under the lowered southbound entrance.
    let [_,road,..] = at(&p.low_join,6968.635).unwrap();
    assert_eq!(bank(&p,6968.635,15.,14720.),road-0.38);
    assert_eq!(bank(&p,6968.635,8.,14720.),8.);
}

#[test]
fn regional_palm_north_connections() {
    let p = plan();
    let n = north_plan();
    assert!(p.bike.windows(2).any(|w| [w[0][0],w[1][0]] == n.opening));
    for (r,z) in [(n.exit[0],14671.5), (*n.entry.last().unwrap(),14647.5)] {
        assert_eq!(r[0],z);
        assert!(r[1] > n.opening[0] && r[2] < n.opening[1]);
        for (x,h) in [(r[1],r[3]),(r[2],r[4])] {
            let [_,y,crest,_,_,_,_,fall] = at(&p.stations,x).unwrap();
            assert!((h-(y-(z-crest).abs()*fall)).abs() < 0.002);
        }
    }
    for rows in [&n.exit, &n.entry, &n.upper] {
        for w in rows.windows(2) {
            let (a,b) = (w[0],w[1]);
            assert!(a[0] < b[0] && a[1] < a[2] && b[1] < b[2]);
            for j in [3,4] {
                assert!((a[j]-b[j]).abs() < (b[0]-a[0])*0.06);
            }
        }
    }
    for &[z,w,e,a,b] in &n.upper {
        if z <= 14440. && z >= 14170. {
            let [_,west,_,h,_] = at(&n.entry,z).unwrap();
            assert!((e-west).abs() < 0.002 && (b-h).abs() < 0.002);
        }
        if z <= 14230. {
            let [_,main,h] = at(&p.north,z).unwrap();
            assert!((w-main-8.95).abs() < 0.002 && (a-h).abs() < 0.002);
        }
    }
    for &[z,x,_,y,_] in &n.exit {
        if z >= 14884. {
            let [_,main,h] = at(&p.north,z).unwrap();
            assert!((x-main-8.95).abs() < 0.002 && (y-h).abs() < 0.002);
        }
    }
    for name in ["left", "outsideLeft", "straight", "eastRight", "westRight", "diverge"] {
        let route = &n.routes[name];
        assert!(route.len() >= 2);
        for pair in route.windows(2) {
            let [a,b] = [pair[0],pair[1]];
            assert!((b[1]-a[1]).abs() <= 0.065*(b[0]-a[0]).hypot(b[2]-a[2]));
        }
    }
    for (name,offset) in [("straight",10.7),("westRight",10.7),
                          ("flyoverRight",10.7),("flyoverLeft",5.475)] {
        let [x,y,z] = *n.routes[name].last().unwrap();
        let [_,main,h] = at(&p.north,z).unwrap();
        assert!((x-main-offset).abs() < 0.002 && (y-h).abs() < 0.002);
    }
    for &[z,x,east,_,_] in &n.entry {
        if z < 14170. {
            let [_,main,_] = at(&p.north,z).unwrap();
            assert!((x-main-8.95).abs() < 0.002 && east-x >= 5.3);
        }
    }
    assert!(!replace_road(7035.9,4.26,14390.));
    assert!(replace_road(7099.,5.9,14576.));
    assert!(!replace_road(7099.,2.5,14576.));
    assert!(replace_road(7099.,5.9,14574.));
    assert!(north_bank(&p,&n,7106.,9.6,14520.) < 2.1);
    assert_eq!(north_earth(&n).len(), n.banks.len()+20*(n.grid.len()-1));
}
