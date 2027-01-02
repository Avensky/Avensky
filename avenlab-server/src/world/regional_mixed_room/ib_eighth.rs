//! The visible Elm circle, sidewalks and wheel surfaces share one triangle list.
use super::{Catalog, Deserialize, InteractionGroups, Result};

#[derive(Deserialize)]
struct Mesh {
    vertices: Vec<[f32; 3]>,
    faces: Vec<[usize; 4]>,
}

fn pavement() -> Result<Vec<[[f32; 3]; 3]>> {
    let mesh: Mesh = serde_json::from_str(include_str!("../ibEighth.json"))
        .map_err(|_| "invalid 8th Street mesh")?;
    let mut deck = Vec::new();
    for [layer, a, b, c] in mesh.faces {
        if layer == 4 || layer == 5 {
            continue; // striping and the visual soil blend
        }
        if !matches!(layer, 2 | 7) || a.max(b).max(c) >= mesh.vertices.len() {
            return Err("invalid 8th Street face".into());
        }
        deck.push([mesh.vertices[a], mesh.vertices[b], mesh.vertices[c]]);
    }
    Ok(deck)
}

pub(super) fn install(catalog: &mut Catalog, groups: InteractionGroups) -> Result<()> {
    catalog.add_deck(&pavement()?, groups, crate::weather::pavement::PAVEMENT_TAG)
        .map_err(str::to_owned)
}

#[test]
fn regional_ib_eighth_faces_survive_native_precision() {
    let faces = pavement().unwrap();
    assert!(faces.len() > 2000);
    for [a, b, c] in faces {
        let area = (b[2]-a[2])*(c[0]-a[0]) - (b[0]-a[0])*(c[2]-a[2]);
        assert!(area > 1e-7);
    }
}

// The same station index, model bounds and back-of-walk offset drive the
// client instances. Never use the camera's active LOD for physical contact.
#[derive(Deserialize)]
struct Furniture {
    models: Vec<Model>,
    pad: [f32; 3],
    sites: Vec<Site>,
    offset: f32,
    lift: f32,
}
#[derive(Deserialize)]
struct Model { size: [f32; 3] }
#[derive(Deserialize)]
struct Site { station: usize, side: f32, model: usize }
#[derive(Deserialize)]
struct Street {
    lamps: Vec<[f32; 5]>,
    guides: Vec<Vec<[f32; 3]>>,
}

fn placements() -> Result<(Street, Furniture)> {
    let road: Street = serde_json::from_str(include_str!("../ibEighth.json"))
        .map_err(|_| "invalid 8th Street guide")?;
    let plan: Furniture = serde_json::from_str(include_str!("../ibFurniture.json"))
        .map_err(|_| "invalid street furniture")?;
    let line = road.guides.get(2).ok_or("missing 8th Street")?;
    if plan.sites.iter().any(|s| s.station >= line.len() || s.model >= plan.models.len()
        || s.side.abs() != 1.) {
        return Err("invalid street furniture site".into());
    }
    Ok((road, plan))
}

pub(super) fn structures(w: &mut super::PhysicsWorld, groups: InteractionGroups) -> Result<()> {
    use rapier3d::prelude::*;
    let (road, plan) = placements()?;
    let mut fixed = |x: f32, y: f32, z: f32, shape: ColliderBuilder| {
        let body = w.bodies.insert(RigidBodyBuilder::fixed().translation(vector![x,y,z]).build());
        w.colliders.insert_with_parent(shape.collision_groups(groups).build(), body, &mut w.bodies);
    };
    for [x,y,z,_,_] in road.lamps {
        // Keep the wider pedestal out of the walking space above the foot.
        // Match the flange, tapered plinth and shaft in palmLampModel.
        fixed(x,y-0.0025,z,ColliderBuilder::cylinder(0.0875,0.23));
        fixed(x,y+0.2525,z,ColliderBuilder::cylinder(0.1675,0.198));
        fixed(x,y+4.3804,z,ColliderBuilder::cylinder(3.9604,0.12));
    }
    for s in plan.sites {
        let [cx,h,z] = road.guides[2][s.station];
        let x = cx + s.side * plan.offset;
        let y = h + plan.lift;
        let [a,b,c] = plan.pad;
        fixed(x,y-b*0.5,z,ColliderBuilder::cuboid(a*0.5,b*0.5,c*0.5));
        let [dx,dy,dz] = plan.models[s.model].size;
        fixed(x,y+dy*0.5,z,ColliderBuilder::cuboid(dx*0.5,dy*0.5,dz*0.5));
    }
    Ok(())
}

#[test]
fn regional_eighth_furniture_clears_the_walking_lane() {
    let (road, plan) = placements().unwrap();
    assert_eq!(road.lamps.len(),14);
    assert_eq!(plan.sites.len(),6);
    assert!(plan.offset - plan.pad[0]*0.5 > 3.85+0.18+1.5);
    for site in plan.sites {
        let [dx,_,dz] = plan.models[site.model].size;
        assert!(dx < plan.pad[0] && dz < plan.pad[2]);
    }
}

#[test]
fn regional_ib_eighth_solid_contacts_and_clearance() {
    use rapier3d::{parry::query::intersection_test, prelude::*};
    let mut world = super::PhysicsWorld::new();
    let groups = InteractionGroups::new(Group::GROUP_1, Group::GROUP_2);
    let chassis = InteractionGroups::new(Group::GROUP_2, Group::GROUP_1);
    let (road, plan) = placements().unwrap();
    let before = world.colliders.len();
    structures(&mut world, groups).unwrap();
    assert_eq!(world.colliders.len() - before, 3 * road.lamps.len() + 2 * plan.sites.len());
    for (_, c) in world.colliders.iter() {
        assert!(c.is_enabled() && !c.is_sensor());
        assert!(world.bodies[c.parent().unwrap()].is_fixed());
        assert!(c.collision_groups().test(chassis));
    }
    // Probe installed Rapier shapes at world scale, including the opposite
    // side of the curb. Counting contacts also catches duplicate ownership.
    let hits = |x:f32, y:f32, z:f32, probe:&dyn Shape| {
        let pose = Isometry::translation(x,y,z);
        world.colliders.iter().filter(|(_,c)| {
            intersection_test(c.position(),c.shape(),&pose,probe).unwrap()
        }).count()
    };
    let tip = Ball::new(0.005);
    for [x,y,z,_,_] in road.lamps {
        for (height, radius) in [(0.03,0.23),(0.25,0.198),(0.6,0.12),(8.30,0.12)] {
            assert_eq!(hits(x+radius-0.01,y+height,z,&tip),1);
            assert_eq!(hits(x+radius+0.01,y+height,z,&tip),0);
        }
        for joint in [0.085,0.42] {
            assert_eq!(hits(x,y+joint,z,&tip),2);
        }
    }
    let walker = Capsule::new_y(0.55,0.32);
    for site in plan.sites {
        let [cx,h,z] = road.guides[2][site.station];
        let x = cx + site.side * plan.offset;
        let y = h + plan.lift;
        let [dx,dy,dz] = plan.models[site.model].size;
        assert_eq!(hits(x,y-0.04,z,&tip),1);
        assert_eq!(hits(x,y,z,&tip),2);
        assert_eq!(hits(x,y+dy+0.02,z,&tip),0);
        for sign in [-1.,1.] {
            assert_eq!(hits(x+sign*dx*0.5,y+0.5,z,&tip),1);
            assert_eq!(hits(x,y+0.5,z+sign*dz*0.5,&tip),1);
            assert_eq!(hits(x+sign*(dx*0.5+0.02),y+0.5,z,&tip),0);
            assert_eq!(hits(x,y+0.5,z+sign*(dz*0.5+0.02),&tip),0);
        }
        assert_eq!(hits(x-site.side*(dx*0.5+0.30),y+0.88,z,&walker),1);
        assert_eq!(hits(cx+site.side*4.9,y+0.88,z,&walker),0);
    }
}
