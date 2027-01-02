//! Solid street furniture in the signed regional room. One fixed compound
//! per occupied 160 m cell. Camera movement and road LOD cannot unload it.
use super::*;

#[derive(Deserialize)]
struct Inventory {
    lamps: Vec<[f32; 6]>,
    palms: Vec<[f32; 5]>,
    piers: Vec<[f32; 6]>,
    rails: Vec<[f32; 7]>,
    signals: Signals,
    signs: Vec<[f32; 6]>,
    plants: Vec<Plant>,
    lights: Vec<Light>,
}
#[derive(Deserialize)]
struct Signals {
    posts: Vec<[f32; 6]>,
    boxes: Vec<[f32; 8]>,
    arms: Vec<[f32; 5]>,
}
#[derive(Deserialize)]
struct Plant {
    kind: String, x: f32, y: f32, z: f32, height: f32, radius: f32,
}
#[derive(Deserialize)]
struct Light {
    x: f32, y: f32, z: f32, dx: f32, dz: f32,
    #[serde(rename = "mastGround")]
    mast: Option<f32>,
}

type Parts = Vec<(Isometry<f32>, SharedShape)>;
fn pose(x: f32, y: f32, z: f32, yaw: f32, pitch: f32) -> Isometry<f32> {
    Isometry::translation(x,y,z) * Isometry::rotation(Vector::y()*yaw)
        * Isometry::rotation(Vector::z()*pitch)
}

// Rows are world XYZ, height and palm flag. Check against the renderer's
// grounded Exit 4 planting before accepting any change to the bank or seed.
fn freeway_trunks() -> Vec<[f32; 5]> {
    serde_json::from_str(include_str!("../i5Trunks.json")).expect("Exit 4 tree positions")
}

fn freeway_trunk_profile(palm: f32) -> (f32, f32) {
    if palm == 1. { (0.19, 0.75) } else { (0.26, 0.46) }
}

fn build() -> Parts {
    let data: Inventory = serde_json::from_str(include_str!("../strandFurniture.json"))
        .expect("Strand furniture");
    let mut parts = Vec::new();
    // A trunk, not a solid canopy. Keep the verge beside it traversable.
    let mut pole = |x,y:f32,z,r,h:f32| parts.push((
        Isometry::translation(x,y+h*0.5,z),SharedShape::cylinder(h*0.5,r)));
    for [x,y,z,height,palm] in freeway_trunks() {
        let (radius,scale) = freeway_trunk_profile(palm);
        pole(x,y-0.12,z,radius,height*scale);
    }
    for [x,y,z,height,_] in data.palms {
        pole(x,y-0.12,z,0.19,height*0.75);
    }
    for p in data.plants {
        let (r,h) = match p.kind.as_str() {
            "palm" => (0.19,p.height*0.75),
            "flower" | "bush" => (p.radius*0.42,p.height*0.68),
            _ => panic!("unknown Strand planting"),
        };
        pole(p.x,p.y-0.08,p.z,r,h);
    }
    // Each shaft, foot and socket appears once even on paired corners.
    for [x,y,z,r,h,_] in data.signals.posts { pole(x,y,z,r,h); }
    for p in &data.lights {
        if p.mast.is_none() { pole(p.x,p.y-0.09,p.z,0.12,8.36); }
    }
    for [x,y,z,dx,dz,coastal] in data.lamps {
        if coastal==1. {
            parts.push((Isometry::translation(x,y+2.765,z),SharedShape::cuboid(0.09,2.935,0.09)));
            parts.push((Isometry::translation(x,y+5.70,z),SharedShape::cuboid(0.275,0.095,0.275)));
        } else {
            parts.push((Isometry::translation(x,y+0.13,z),SharedShape::cuboid(0.19,0.35,0.19)));
            parts.push((Isometry::translation(x,y+3.95,z),SharedShape::cuboid(0.0675,3.5,0.0675)));
            parts.push((pose(x+dx*0.95,y+7.4,z+dz*0.95,-dz.atan2(dx),0.),
                SharedShape::cuboid(1.08,0.105,0.13)));
        }
    }
    // Only the signal extension is mounted on a shared post. The seven
    // approach poles and the boarding strip belong to rainbow_fixtures.
    #[derive(Deserialize)]
    struct Roadside { lamps:Vec<[f32;6]> }
    let roadside:Roadside=serde_json::from_str(include_str!("../rainbowFixtures.json")).expect("Rainbow lights");
    let extra=roadside.lamps.into_iter().map(|[_,x,y,z,dx,dz]| Light{x,y,z,dx,dz,mast:None});
    for p in data.lights.into_iter().chain(extra) {
        let (reach,height,rise) = if p.mast.is_some() { (4.57,1.,1.12) } else { (3.265,9.6008,1.57) };
        let at=|t:f32| {
            let d=(reach-0.33)*t;
            point![d*p.dx,height+0.12-rise*(1.-t).powi(2),d*p.dz]
        };
        for i in 0..4 {
            parts.push((Isometry::translation(p.x,p.y,p.z),
                SharedShape::capsule(at(i as f32/4.),at(i as f32/4.+0.25),0.063)));
        }
        parts.push((pose(p.x+(reach-0.09)*p.dx,p.y+height+0.122,p.z+(reach-0.09)*p.dz,
            -p.dz.atan2(p.dx),0.),SharedShape::cuboid(0.47,0.085,0.205)));
    }
    for [x,y,z,yaw,w,h,d,_] in data.signals.boxes {
        parts.push((pose(x,y,z,yaw,0.),SharedShape::cuboid(w*0.5,h*0.5,d*0.5)));
    }
    for [x,y,z,yaw,w,h] in data.signs {
        parts.push((pose(x,y,z,yaw,0.),SharedShape::cuboid(w*0.5,h*0.5,0.0225)));
    }
    for [x,y,z,yaw,span] in data.signals.arms {
        let at = |i:f32| {
            let t=i/8.;
            point![span*t,5.37+2.12*(1.-(1.-t).powi(2))-0.13*t.powi(4),0.]
        };
        for i in 0..8 {
            parts.push((pose(x,y,z,yaw,0.),SharedShape::capsule(at(i as f32),at(i as f32+1.),0.126-0.066*i as f32/8.)));
        }
    }
    for [x,y,z,h,d,_] in data.piers {
        parts.push((Isometry::translation(x,y+h*0.5,z),SharedShape::cuboid(1.4,h*0.5,1.4)));
        parts.push((Isometry::translation(x,y+h-0.2,z),SharedShape::cuboid(1.6,0.7,d*0.5)));
    }
    // Signed edge -> centre of the 18 cm parapet. No ribbons over deck gaps.
    for [x,y,z,u,v,w,side] in data.rails {
        let (dx,dy,dz)=(u-x,v-y,w-z);
        let flat=dx.hypot(dz);
        let shift=-side*0.09/flat;
        parts.push((pose((x+u)*0.5-dz*shift,(y+v)*0.5+0.345,(z+w)*0.5+dx*shift,
            -dz.atan2(dx),dy.atan2(flat)),SharedShape::cuboid(flat.hypot(dy)*0.5+0.015,0.695,0.09)));
    }
    parts
}

pub(super) fn install(world:&mut PhysicsWorld,groups:InteractionGroups) -> usize {
    let mut cells=BTreeMap::<(i32,i32),Parts>::new();
    for (pose,shape) in build() {
        let center=shape.compute_aabb(&pose).center();
        let id=((center.x/160.).floor() as i32,(center.z/160.).floor() as i32);
        cells.entry(id).or_default().push((pose,shape));
    }
    // The room already charges one slot per compound. Charge every
    // additional primitive too, preserving the existing physical budget.
    let mut additional=0;
    for (_,pieces) in cells {
        additional+=pieces.len()-1;
        let body=world.bodies.insert(RigidBodyBuilder::fixed().build());
        let solid=ColliderBuilder::compound(pieces).collision_groups(groups).build();
        world.colliders.insert_with_parent(solid,body,&mut world.bodies);
    }
    additional
}

#[cfg(test)]
mod tests {
    use super::*;
    use rapier3d::parry::query::intersection_test;

    // Gameplay tuning experiment only. Keep every installed collider fixed until
    // a server-owned fallen state can be replicated to all nearby players.
    fn yield_candidate(sapling: bool, diameter_m: f32, mass_kg: f32, closing_mps: f32) -> bool {
        // Positive pre-contact velocity along the inward normal. Ignore tangential speed.
        if !sapling || !(0.02..=0.12).contains(&diameter_m)
            || !mass_kg.is_finite() || mass_kg <= 0.
            || !closing_mps.is_finite() || closing_mps < 3. {
            return false;
        }
        let energy_j = 0.5 * mass_kg.min(6000.) * closing_mps.min(15.).powi(2);
        // Trial values for the game, pending paired car and truck drives.
        energy_j >= 80_000. * (diameter_m / 0.10).powi(2)
    }

    #[test]
    fn regional_sapling_impact_calibration() {
        for [_, _, _, _, palm] in freeway_trunks() {
            let diameter = 2. * freeway_trunk_profile(palm).0;
            assert!(!yield_candidate(true, diameter, 6000., 30.));
        }
        assert!(!yield_candidate(false, 0.08, 3500., 12.));
        assert!(!yield_candidate(true, 0.10, 1300., 8.));
        assert!(yield_candidate(true, 0.10, 3500., 8.));
        assert!(yield_candidate(true, 0.06, 1300., 8.));
        assert!(!yield_candidate(true, 0.10, 3500., 2.));
        assert!(!yield_candidate(true, 0.12, 3500., 8.));
        for invalid in [0., -1., f32::NAN, f32::INFINITY] {
            assert!(!yield_candidate(true, invalid, 3500., 8.));
            assert!(!yield_candidate(true, 0.08, invalid, 8.));
            assert!(!yield_candidate(true, 0.08, 3500., invalid));
        }
    }

    #[test]
    fn regional_strand_furniture_reaches_vehicles_and_walkers_and_keeps_the_verge_open() {
        let parts=build();
        let data:Inventory=serde_json::from_str(include_str!("../strandFurniture.json")).unwrap();
        assert_eq!(data.signals.arms.len(),10);
        let bounds:Vec<_>=parts.iter().map(|(p,s)|s.compute_aabb(p)).collect();
        let touch=|pos:Isometry<f32>,shape:SharedShape| {
            let q=shape.compute_aabb(&pos);
            parts.iter().zip(&bounds).any(|((pose,s),b)| {
                (0..3).all(|i|q.maxs[i]>=b.mins[i] && b.maxs[i]>=q.mins[i]) &&
                    intersection_test(&pos,shape.as_ref(),pose,s.as_ref()).unwrap()
            })
        };
        let trees = freeway_trunks();
        assert_eq!(trees.len(),34);
        for [x,y,z,_,_] in trees {
            for side in [-1.,1.] {
                assert!(touch(Isometry::translation(x+side*0.32,y+0.85,z),
                    SharedShape::capsule_y(0.56,0.29)));
                assert!(touch(Isometry::translation(x,y+0.6,z+side*2.),
                    SharedShape::cuboid(0.85,0.42,2.)));
                assert!(!touch(Isometry::translation(x+side*0.90,y+0.85,z),
                    SharedShape::capsule_y(0.56,0.29)));
            }
        }
        for [x,y,z,dx,dz,_] in data.lamps {
            // Approach from both sides of the post at walking and bumper height.
            for side in [-1.,1.] {
                assert!(touch(Isometry::translation(x+dx*0.32*side,y+0.9,z+dz*0.32*side),
                    SharedShape::capsule_y(0.56,0.29)));
                assert!(touch(pose(x+dx*2.*side,y+0.65,z+dz*2.*side,-dz.atan2(dx),0.),
                    SharedShape::cuboid(2.,0.46,0.85)));
            }
        }
        for [x,y,z,_,_] in data.palms {
            assert!(touch(Isometry::translation(x,y+0.8,z),SharedShape::ball(0.16)));
        }
        for [x,y,z,u,v,w,side] in data.rails {
            let (dx,dz)=(u-x,w-z);
            let at=|distance:f32| {
                let d=side*distance/dx.hypot(dz);
                Isometry::translation((x+u)*0.5+dz*d,(y+v)*0.5+0.62,(z+w)*0.5-dx*d)
            };
            assert!(touch(at(0.09),SharedShape::ball(0.05)));
            assert!(!touch(at(1.),SharedShape::ball(0.23)),"blocked deck at {x} {z}");
        }
    }
}
