//! Western IB uses the same millimetre vertices and topology as the client.
use super::{Catalog, Deserialize, InteractionGroups, Result};

#[derive(Deserialize)]
struct Mesh {
    #[serde(rename="boundaryMM")]
    boundary_mm: i32,
    vertices: Vec<[i32; 3]>,
    faces: Vec<[usize; 3]>,
}

pub(super) fn install(catalog: &mut Catalog, groups: InteractionGroups) -> Result<()> {
    for data in [include_str!("../ibShoreRoads.json"), include_str!("../ibShoreWalks.json")] {
        // Each material has its own bounded west and east decks.
        let mut sections = [Vec::new(), Vec::new()];
        let mesh: Mesh = serde_json::from_str(data).map_err(|_| "invalid IB shore pavement")?;
        if mesh.boundary_mm != 3_415_635 { return Err("invalid IB page split".into()); }
        for face in mesh.faces {
            if face.iter().any(|&index| index >= mesh.vertices.len()) {
                return Err("invalid IB shore road index".into());
            }
            let tri = face.map(|index| mesh.vertices[index].map(|mm| (f64::from(mm)/1000.) as f32));
            let [a,b,c] = tri;
            let area = (b[2]-a[2])*(c[0]-a[0]) - (b[0]-a[0])*(c[2]-a[2]);
            if area <= 1e-7 {
                return Err("collapsed IB shore pavement".into());
            }
            let xs = face.map(|index| mesh.vertices[index][0]);
            let east = xs.iter().any(|&x| x > mesh.boundary_mm);
            if east && xs.iter().any(|&x| x < mesh.boundary_mm) {
                return Err("IB face crosses section boundary".into());
            }
            sections[east as usize].push(tri);
        }
        if sections.iter().any(|section| section.is_empty() || section.len() > super::super::circuit_mixed::LIMIT) {
            return Err("invalid IB section size".into());
        }
        for section in sections {
            catalog.add_ib_shore(&section, groups, crate::weather::pavement::PAVEMENT_TAG)
                .map_err(str::to_owned)?;
        }
    }
    Ok(())
}

#[test]
fn regional_ib_shore_pavement_and_cross_block_braking() {
    use super::{native_pavement, race_pages, tests::palm_fixture};
    use crate::vehicle_setup::BRZ;
    use rapier3d::prelude::*;
    let (mut w, mut room) = palm_fixture();
    // Along the boulevard, up Seacoast and through Elm. The last two
    // runs leave pavement and re-enter it across undeveloped dry blocks.
    for (x0,z0,x1,z1,street) in [
        (4513.,15462.2,4338.,15462.94,true),
        (4134.,15462.61,3861.,15459.97,true),
        (3314.,15456.55,2914.,15454.95,true),
        (2913.31,15454.,2913.44,15048.44,true),
        (2913.44,15048.44,2914.51,14652.,true),
        (2914.,15048.44,3519.,15050.51,true),
        (2914.5,14728.52,3317.59,14730.23,true), // Dahlia
        (2914.11,14887.93,3317.49,14890.2,true), // Daisy
        (2914.1,14968.96,3316.27,14970.34,true), // Date
        (2913.72,15128.26,3316.55,15130.86,true), // Evergreen
        (2913.05,15209.29,3316.83,15211.34,true), // Elder
        (2913.05,15288.89,3315.88,15291.71,true), // Elkwood
        (2913.04,15369.59,3315.51,15371.86,true), // Ebony
        (3517.78,14729.03,3317.59,14730.23,true), // Dahlia westbound
        (3522.,14891.44,3317.49,14890.2,true), // Daisy westbound
        (3521.62,14971.59,3316.27,14970.34,true), // Date westbound
        (3534.95,15132.01,3316.55,15130.86,true), // Evergreen westbound
        (3534.38,15212.16,3316.83,15211.34,true), // Elder westbound
        (3534.29,15291.97,3315.88,15291.71,true), // Elkwood westbound
        (3533.35,15372.45,3315.51,15371.86,true), // Ebony westbound
        // Follow Fifth to Elm, the jog on Seventh and both east arms.
        (3792.,14666.,3790.99,15052.83,true),
        (3536.26,15051.86,3790.99,15052.83,true),
        (3790.99,15052.83,4204.,15055.9,true),
        (4200.4,14791.12,4200.72,15002.3,true),
        (4200.72,15002.3,4204.,15055.9,true),
        (4204.,15055.9,4205.7,15085.45,true),
        (4205.7,15085.45,4203.4,15463.24,true),
        (4200.36,14826.26,4491.3,14827.47,true),
        (4200.72,15002.3,4292.,15002.74,true),
        (4204.,15055.9,4237.92,15059.65,true),
        (4237.92,15059.65,4325.3,15060.2,true),
        (3090.,14940.,3390.,14940.,false),
        (3730.,15190.,3730.,15462.,false),
    ] {
        let length = f32::hypot(x1-x0,z1-z0);
        let (dx,dz) = ((x1-x0)/length,(z1-z0)/length);
        let mut previous = [None::<f32>;4];
        let mut tags = [false;2];
        for d in (0..=length as usize).step_by(2) {
            let (x,z) = (x0+dx*d as f32,z0+dz*d as f32);
            let keys = race_pages(x,z,dx*12.,dz*12.).unwrap();
            room.swap(&mut w,&keys).unwrap_or_else(|e| panic!("IB braking gap at {x},{z}: {e}"));
            for (wheel,(side,axle)) in BRZ.support_mounts().enumerate() {
                let u=x+dx*axle+dz*side;
                let v=z+dz*axle-dx*side;
                let ray=Ray::new(point![u,25.,v],-Vector::y());
                let (handle,hit)=w.query_pipeline.cast_ray_and_get_normal(
                    &w.bodies,&w.colliders,&ray,26.,true,QueryFilter::only_fixed().exclude_sensors(),
                ).unwrap_or_else(|| panic!("no IB support at {u},{v}"));
                let paved=native_pavement(&w.colliders[handle]);
                tags[paved as usize]=true;
                assert!(!street || paved,"lost IB asphalt at {u},{v}");
                assert!(hit.normal.y>0.95,"IB wheel normal at {u},{v}");
                if let Some(last)=previous[wheel].replace(hit.time_of_impact) {
                    assert!((last-hit.time_of_impact).abs()<0.30,"IB step at {u},{v}");
                }
            }
        }
        assert!(tags[1] && (street || tags[0]));
    }
}

#[test]
fn regional_ib_shore_side_streets_meet_palm_and_elm_without_a_curb_step() {
    use super::{native_pavement, race_pages, tests::palm_fixture};
    use rapier3d::prelude::*;
    let (mut w,mut room)=palm_fixture();
    // Paired wheel tracks along each side of the entrance. Probe every
    // quarter metre in both travel directions with a 12 m/s stopping window.
    for (cx,cz,dx,dz) in [
        (3117.41,14650.7,0.,1.), (3317.6,14647.85,0.,1.),
        (3517.5,14652.4,0.,1.), (3792.02,14654.5,0.,1.),
        (4183.635,14734.8,0.,1.), (4202.0,15055.8,1.,0.),
        (4338.81,15060.43,1.,0.),
        (3010.,14808.6,0.,1.), (3200.,14809.24,0.,1.), (3420.,14809.39,0.,1.), // Donax
        (3010.,14728.69,0.,1.), (3200.,14729.44,0.,1.), (3420.,14729.62,0.,1.), // Dahlia
        (3010.,14888.52,0.,1.), (3200.,14889.6,0.,1.), (3420.,14890.82,0.,1.), // Daisy
        (3010.,14969.29,0.,1.), (3200.,14969.95,0.,1.), (3420.,14970.97,0.,1.), // Date
        (3010.,15129.02,0.,1.), (3200.,15130.27,0.,1.), (3420.,15131.4,0.,1.), // Evergreen
        (3010.,15209.63,0.,1.), (3200.,15210.56,0.,1.), (3420.,15211.73,0.,1.), // Elder
        (3010.,15289.8,0.,1.), (3200.,15291.18,0.,1.), (3420.,15291.83,0.,1.), // Elkwood
        (3010.,15370.51,0.,1.), (3200.,15371.65,0.,1.), (3420.,15372.14,0.,1.), // Ebony
        (3010.,15048.52,0.,1.), (3200.,15048.97,0.,1.),
        (3420.,15050.23,0.,1.), (3650.,15052.52,0.,1.),
        (3930.,15054.29,0.,1.), (4170.,15055.24,0.,1.),
    ] {
        for direction in [-1_f32,1.] {
            let mut last=[None::<f32>;4];
            for tick in -36..=36 {
                let along=tick as f32*0.25*direction;
                if dz>0. && cz<14700. && along < -4. { continue; }
                let (x,z)=(cx+dx*along,cz+dz*along);
                let keys=race_pages(x,z,dx*direction*12.,dz*direction*12.).unwrap();
                room.swap(&mut w,&keys).unwrap();
                for (i,lateral) in [-2.45,-0.85,0.85,2.45].into_iter().enumerate() {
                    let (u,v)=(x+dz*lateral,z-dx*lateral);
                    let ray=Ray::new(point![u,25.,v],-Vector::y());
                    let (handle,hit)=w.query_pipeline.cast_ray_and_get_normal(
                        &w.bodies,&w.colliders,&ray,26.,true,QueryFilter::only_fixed().exclude_sensors(),
                    ).unwrap_or_else(|| panic!("no support at {u},{v}"));
                    assert!(native_pavement(&w.colliders[handle]),"lost pavement at {u},{v}");
                    if let Some(y)=last[i].replace(hit.time_of_impact) {
                        assert!((hit.time_of_impact-y).abs()<0.05,"step at {u},{v}");
                    }
                }
            }
        }
    }
}

#[test]
fn regional_ib_powered_brz_crosses_blocks_and_turnoffs() {
    use super::{race_pages, tests::palm_fixture, wheel_support, SIMULATION_DT};
    use rapier3d::prelude::*;
    // Travel south on engine power only. Start on Palm at the four lowered
    // walk openings, then drive across the residential roads from the adjoining dirt.
    for (label,x,z,crossing) in [
        ("second",3117.41,14646.,false),
        ("third",3317.6,14644.,false),
        ("fourth",3517.5,14646.,false),
        ("fifth",3792.02,14648.,false),
        ("Donax",3010.,14795.60,true),
        ("Donax east of Second",3200.,14796.,true),
        ("Dahlia",3200.,14716.44,true),
        ("Daisy",3420.,14877.82,true),
        ("Date",3010.,14956.29,true),
        ("Evergreen",3200.,15117.27,true),
        ("Elder",3420.,15198.73,true),
        ("Elkwood",3010.,15276.80,true),
        ("Ebony",3200.,15358.65,true),
        // Begin and finish three metres beyond the ten metre apron limits.
        ("Elm near Seacoast",3010.,15035.52,true),
        ("Elm east of Second",3200.,15035.97,true),
        ("Elm east of Third",3420.,15037.23,true),
        ("Elm east of Fourth",3650.,15039.52,true),
        ("Elm east of Fifth",3930.,15041.29,true),
        ("Elm near Seventh",4170.,15042.24,true),
    ] {
        let (mut w,mut room)=palm_fixture();
        room.swap(&mut w,&race_pages(x,z,0.,0.).unwrap()).unwrap();
        let ray=Ray::new(point![x,25.,z],-Vector::y());
        let (_,distance)=w.query_pipeline.cast_ray(&w.bodies,&w.colliders,&ray,26.,true,
            QueryFilter::only_fixed().exclude_sensors()).expect("missing IB departure surface");
        let fit=crate::vehicle_setup::config_for_vehicle("brz").unwrap();
        let h=room.street_departure(&mut w,"ib","brz","red",[x,25.-distance,z,0.],fit)
            .unwrap_or_else(||panic!("blocked departure at {label}"));
        let mut sequence=Vec::new();
        let mut reached=false;
        for tick in 0..540 {
            if tick>=90 { w.vehicles.get_mut("ib").unwrap().throttle=0.55; }
            assert!(room.before_step(&mut w),"{label} failed streaming at {tick}");
            w.step(SIMULATION_DT);
            let moved=*w.bodies[h].position();
            room.after_step(&mut w);
            if tick<90 { continue; }
            let body=&w.bodies[h];
            assert_eq!(*body.position(),moved,"forced recovery at {label} tick {tick}");
            assert_eq!(w.vehicles["ib"].handbrake,0.,"auto-park at {label} tick {tick}");
            let support=wheel_support(&w,fit,moved);
            assert_eq!(support.fixed,4,"missing surface at {label} tick {tick}");
            let contacts=w.wheels[&h].iter().filter(|wheel|wheel.grounded).count();
            assert!(contacts>=3,"only {contacts} grounded wheels at {label} tick {tick}, position {:?}, velocity {:?}",body.translation(),body.linvel());
            if contacts==4 && support.nearby==4 && matches!(support.pavement,0|4)
                && sequence.last()!=Some(&support.pavement) {
                sequence.push(support.pavement);
            }
            if body.translation().z>=z+26. {
                assert!(body.linvel().z>1.,"lost forward drive at {label}");
                reached=true;
                break;
            }
        }
        assert!(reached,"BRZ stalled at {label} {:?}",w.bodies[h].translation());
        let expected=if crossing {vec![0,4,0]} else {vec![4]};
        assert_eq!(sequence,expected,"unexpected surface sequence at {label}");
    }
}

#[test]
fn regional_ib_brz_continuous_residential_crossings() {
    use super::{race_pages, tests::palm_fixture, wheel_support, SIMULATION_DT};
    use rapier3d::prelude::*;
    // Check every crossed street in order during a powered run. The two directions exercise
    // different 320 m client blocks and many 10 m native page changes.
    for (label,x,z,dx,dz,stations) in [
        ("Donax through Elm",3200.,14775.,0_f32,1_f32,&[34_f32,115.,195.,275.][..]),
        ("Third to Fourth blocks",3420.,14775.,0.,1.,&[34.,116.,196.,275.][..]),
        ("Fifth north of Elm",3650.,14940.,1.,0.,&[141.][..]),
        ("Connecticut, Seventh and Delaware",4020.,15265.,1.,0.,&[115.,185.,250.][..]),
        ("Second and Third",3080.,14940.,1.,0.,&[36.,236.][..]),
    ] {
        let (mut w,mut room)=palm_fixture();
        room.swap(&mut w,&race_pages(x,z,0.,0.).unwrap()).unwrap();
        let ray=Ray::new(point![x,25.,z],-Vector::y());
        let (_,distance)=w.query_pipeline.cast_ray(&w.bodies,&w.colliders,&ray,26.,true,
            QueryFilter::only_fixed().exclude_sensors()).unwrap();
        let fit=crate::vehicle_setup::config_for_vehicle("brz").unwrap();
        let h=room.street_departure(&mut w,"ib","brz","red",
            [x,25.-distance,z,dx.atan2(dz)],fit).unwrap();
        let mut sequence=Vec::new();
        let mut progress=0.;
        for tick in 0..4200 {
            if tick>=90 {
                let speed=w.bodies[h].linvel().norm();
                let car=w.vehicles.get_mut("ib").unwrap();
                car.throttle=((10.-speed)*0.30).clamp(0.,0.55);
                car.brake=((speed-11.)*0.15).clamp(0.,0.35);
            }
            assert!(room.before_step(&mut w),"{label} failed residency at {progress}");
            w.step(SIMULATION_DT);
            let moved=*w.bodies[h].position();
            room.after_step(&mut w);
            if tick<90 {continue;}
            let body=&w.bodies[h];
            let p=body.translation();
            progress=(p.x-x)*dx+(p.z-z)*dz;
            let drift=(p.x-x)*dz-(p.z-z)*dx;
            assert!(drift.abs()<50.,"{label} left its block at {progress}, drift {drift}");
            assert_eq!(*body.position(),moved,"{label} recovery at {progress}");
            assert_eq!(w.vehicles["ib"].handbrake,0.,"{label} auto-park at {progress}");
            let support=wheel_support(&w,fit,moved);
            let loaded=w.wheels[&h].iter().filter(|wheel|wheel.grounded).count();
            assert_eq!(support.fixed,4,"{label} missing support at {progress}");
            assert!(loaded>=3,"{label} only {loaded} contacts at {progress}");
            if loaded==4 && support.nearby==4 && matches!(support.pavement,0|4)
                && sequence.last()!=Some(&support.pavement) {
                if support.pavement==4 {
                    let expected=stations[sequence.len()/2];
                    assert!((progress-expected).abs()<10.,"{label} unexpected crossing at {progress}");
                }
                sequence.push(support.pavement);
            }
            if progress>=300. {break;}
        }
        assert!(progress>=300.,"{label} stopped after {progress} metres");
        let expected: Vec<usize>=std::iter::once(0).chain(stations.iter().flat_map(|_|[4,0])).collect();
        assert_eq!(sequence,expected,"{label} surface order");
    }
}

#[test]
fn regional_ib_brz_residential_corner_returns() {
    use super::{native_pavement, race_pages, tests::palm_fixture};
    use crate::vehicle_setup::BRZ;
    use rapier3d::prelude::*;
    let (mut w,mut room)=palm_fixture();
    // Independent junction centres. On each axis zero permits both
    // directions. A signed value restricts the turn to the mapped arm.
    let mut turns=0;
    for (x,z,arm,vertical) in [
        (2914.5,14728.52,1,0),
        (3117.13,14728.88,0,0),
        (3317.59,14730.23,0,0),
        (3517.78,14729.03,-1,0),
        (2914.11,14887.93,1,0),
        (3116.18,14889.17,0,0),
        (3317.49,14890.2,0,0),
        (3522.,14891.44,-1,0),
        (2914.1,14968.96,1,0),
        (3115.8,14969.66,0,0),
        (3316.27,14970.34,0,0),
        (3521.62,14971.59,-1,0),
        (2913.72,15128.26,1,0),
        (3115.13,15129.84,0,0),
        (3316.55,15130.86,0,0),
        (3534.95,15132.01,-1,0),
        (2913.05,15209.29,1,0),
        (3114.47,15209.99,0,0),
        (3316.83,15211.34,0,0),
        (3534.38,15212.16,-1,0),
        (2913.05,15288.89,1,0),
        (3115.69,15290.8,0,0),
        (3315.88,15291.71,0,0),
        (3534.29,15291.97,-1,0),
        (2913.04,15369.59,1,0),
        (3113.8,15371.5,0,0),
        (3315.51,15371.86,0,0),
        (3533.35,15372.45,-1,0),
        (3116.75,14809.03,0,0),
        (3317.59,14809.38,0,0),
        (3115.8,15048.25,0,0),
        (3316.27,15049.83,0,0),
        (3790.99,15052.83,0,-1), // Fifth
        (4141.07,15054.89,0,1), // Connecticut
        (4271.14,15059.14,0,1), // Delaware
        (4200.36,14826.26,1,0), // Donax
        (4200.72,15002.3,1,0), // east Elm
        (4204.,15055.9,0,0), // west Elm and Encina
    ] {
        for east in [-1,1] {
            if arm!=0 && arm!=east {continue;}
            for south in [-1,1] {
                if vertical!=0 && vertical!=south {continue;}
                turns+=1;
                let (sx,sz)=(east as f32,south as f32);
                let mut previous=[None::<f32>;4];
                for step in 0..=48 {
                    let (s,c)=(step as f32*std::f32::consts::FRAC_PI_2/48.).sin_cos();
                    let (u,v)=(x+sx*(9.15-7.35*c),z+sz*(9.15-7.35*s));
                    let (dx,dz)=(sx*s,-sz*c);
                    let pages=race_pages(u,v,dx*5.,dz*5.).unwrap();
                    room.swap(&mut w,&pages).unwrap();
                    for (wheel,(side,axle)) in BRZ.support_mounts().enumerate() {
                        let a=u+dx*axle+dz*side;
                        let b=v+dz*axle-dx*side;
                        let ray=Ray::new(point![a,25.,b],-Vector::y());
                        let (handle,hit)=w.query_pipeline.cast_ray_and_get_normal(
                            &w.bodies,&w.colliders,&ray,26.,true,QueryFilter::only_fixed().exclude_sensors(),
                        ).unwrap_or_else(||panic!("no corner support at {a},{b}"));
                        assert!(native_pavement(&w.colliders[handle]),"dirt at {a},{b}");
                        assert!(hit.normal.y>0.95,"corner normal at {a},{b}");
                        if let Some(last)=previous[wheel].replace(hit.time_of_impact) {
                            assert!((last-hit.time_of_impact).abs()<0.07,"corner step at {a},{b}");
                        }
                    }
                }
            }
        }
    }
    assert_eq!(turns,114);
}
