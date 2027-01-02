//! Western IB uses the same millimetre vertices and topology as the client.
use super::{Catalog, Deserialize, InteractionGroups, Result};

#[derive(Deserialize)]
struct Mesh {
    vertices: Vec<[i32; 3]>,
    faces: Vec<[usize; 3]>,
}

pub(super) fn install(catalog: &mut Catalog, groups: InteractionGroups) -> Result<()> {
    let mesh: Mesh = serde_json::from_str(include_str!("../ibShoreRoads.json"))
        .map_err(|_| "invalid IB shore pavement")?;
    let mut triangles = Vec::with_capacity(mesh.faces.len());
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
        triangles.push(tri);
    }
    catalog.add_ib_shore(&triangles, groups, crate::weather::pavement::PAVEMENT_TAG)
        .map_err(str::to_owned)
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
