//! All floor faces, structural boxes and door openings use the client plan.
use super::{Catalog, Deserialize, PhysicsWorld, Result};
use rapier3d::prelude::*;

#[derive(Deserialize)]
struct Part { center:[f32;3], size:[f32;3], solid:bool }
#[derive(Deserialize)]
struct Site {
    x:f32, y:f32, z:f32,
    boxes:Vec<Part>,
    faces:Vec<[[f32;3];3]>,
    #[cfg(test)] doors: Vec<[f32;2]>,
    #[cfg(test)] dx:f32,
    #[cfg(test)] dz:f32,
    #[cfg(test)] h:f32,
    #[cfg(test)] d:f32,
    #[cfg(test)] run:f32,
}
fn sites()->Result<Vec<Site>> {
    serde_json::from_str(include_str!("../ibWorkshops.json")).map_err(|_|"invalid IB workshops".into())
}
pub(super) fn floors(catalog:&mut Catalog,groups:InteractionGroups)->Result<()> {
    let faces:Vec<_>=sites()?.into_iter().flat_map(|s|s.faces).collect();
    catalog.add_ib_shore(&faces,groups,crate::weather::pavement::PAVEMENT_TAG).map_err(str::to_owned)
}
pub(super) fn structures(w:&mut PhysicsWorld,groups:InteractionGroups)->Result<()> {
    for site in sites()? {
        let mut solids=Vec::new();
        for p in site.boxes.iter().filter(|p|p.solid) {
            let [x,y,z]=p.center;
            let [a,b,c]=p.size;
            if !p.size.iter().all(|v|*v>0. && *v<=32.) {return Err("invalid workshop dimensions".into());}
            solids.push((Isometry::translation(x-site.x,y-site.y,z-site.z),
                SharedShape::cuboid(a*0.5,b*0.5,c*0.5)));
        }
        if solids.is_empty() {return Err("empty workshop".into());}
        let body=w.bodies.insert(RigidBodyBuilder::fixed().translation(vector![site.x,site.y,site.z]).build());
        w.colliders.insert_with_parent(ColliderBuilder::compound(solids).collision_groups(groups).build(),body,&mut w.bodies);
    }
    Ok(())
}

#[test]
fn regional_ib_workshop_support_and_openings(){
    use super::{native_pavement,race_pages,tests::palm_fixture};
    let (mut w,mut room)=palm_fixture();
    let mut count=0;
    for s in sites().unwrap() {
        let mut keys=super::Keys::new();
        for &[u,_] in &s.doors {
            for step in 0..=((s.run+s.d).ceil() as i32) {
                let v=step as f32-s.run;
                keys.extend(race_pages(s.x+s.dz*u+s.dx*v,s.z-s.dx*u+s.dz*v,0.,0.).unwrap());
            }
        }
        room.swap(&mut w,&keys).unwrap();
        let hit=|u:f32,v:f32,height:f32,dir:Vector<f32>|{
            let ray=Ray::new(point![s.x+s.dz*u+s.dx*v,s.y+height,s.z-s.dx*u+s.dz*v],dir);
            w.query_pipeline.cast_ray(&w.bodies,&w.colliders,&ray,35.,true,QueryFilter::only_fixed().exclude_sensors())
        };
        for &[center,width] in &s.doors {
            count+=1;
            assert!(width>4. && s.h>=4.);
            for u in [center-1.35,center,center+1.35] {
                let mut prev=None::<f32>;
                for step in 0..=((s.run+s.d-2.)*4.) as i32 {
                    let v=step as f32*0.25-s.run+0.10;
                    let (handle,dist)=hit(u,v,2.,-Vector::y()).unwrap_or_else(||panic!("missing bay floor at {} {u} {v}",s.x));
                    assert!(native_pavement(&w.colliders[handle]),"missing pavement at {} {u} {v}",s.x);
                    if let Some(last)=prev.replace(dist){assert!((last-dist).abs()<0.065,"step at {} {u} {v}",s.x);}
                }
                let (_,stop)=hit(u,-1.,s.h-0.15,vector![s.dx,0.,s.dz]).expect("missing back wall");
                assert!(stop>s.d-1. && stop<s.d+1.1,"blocked door at {}",s.x);
            }
        }
        let (_,roof)=hit(0.,s.d/2.,s.h+5.,-Vector::y()).expect("missing roof");
        assert!((roof-4.10).abs()<0.01);
    }
    assert_eq!(count,5);
}

#[test]
fn regional_ib_powered_shop_entries(){
    use super::{race_pages,tests::palm_fixture,wheel_support,SIMULATION_DT};
    for s in sites().unwrap(){
        for &[u,_] in &s.doors {
            let (mut w,mut room)=palm_fixture();
            // Begin on Evergreen, Second or Seventh before crossing the driveway.
            let v=if s.dz>0. {-26.0} else if s.dx<0. {-18.2} else {-17.365};
            let x=s.x+s.dz*u+s.dx*v;
            let z=s.z-s.dx*u+s.dz*v;
            room.swap(&mut w,&race_pages(x,z,0.,0.).unwrap()).unwrap();
            let ray=Ray::new(point![x,25.,z],-Vector::y());
            let (_,dist)=w.query_pipeline.cast_ray(&w.bodies,&w.colliders,&ray,26.,true,
                QueryFilter::only_fixed().exclude_sensors()).unwrap();
            let fit=crate::vehicle_setup::config_for_vehicle("brz").unwrap();
            let h=room.street_departure(&mut w,"shop","brz","red",
                [x,25.-dist,z,s.dx.atan2(s.dz)],fit).unwrap_or_else(||panic!("blocked approach at {x} {z} dist {dist}"));
            let mut inside=false;
            for tick in 0..900 {
                if tick>=90 {
                    let speed=w.bodies[h].linvel().norm();
                    w.vehicles.get_mut("shop").unwrap().throttle=((5.-speed)*0.4).clamp(0.,0.45);
                }
                assert!(room.before_step(&mut w));
                w.step(SIMULATION_DT);
                let moved=*w.bodies[h].position();
                room.after_step(&mut w);
                if tick<90 {continue;}
                let body=&w.bodies[h];
                assert_eq!(*body.position(),moved,"forced recovery at {x},{z}");
                assert_eq!(wheel_support(&w,fit,moved).fixed,4,"lost support from {x},{z} at {tick} {moved:?}");
                let p=body.translation();
                if (p.x-s.x)*s.dx+(p.z-s.z)*s.dz>=5. {
                    assert!(((p.x-s.x)*s.dz-(p.z-s.z)*s.dx-u).abs()<1.6);
                    inside=true;
                    break;
                }
            }
            assert!(inside,"bay entry failed from {x},{z}");
        }
    }
}
