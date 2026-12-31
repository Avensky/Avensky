//! Isolated native Rapier road-top diagnostic. No server room registration.
//! Private fixtures are opt-in, never downloaded or bundled by CI.
#[cfg(test)]
mod tests {
    use rapier3d::prelude::*;
    use sha2::{Digest, Sha256};
    use std::{fs::File, io::{Read, Cursor}};

    const MAGIC: &[u8;8] = b"AVCRAY01";
    const MAX_BYTES: u64 = 96 * 1024 * 1024;
    const MAX_TRIANGLES: usize = 2_000_000;
    const MAX_VERTICES: usize = 3_000_000;
    const MAX_PROBES: usize = 3_000_000;
    const MAX_GROUPS: usize = 10_000;

    struct Mesh {
        points: Vec<Point<f32>>,
        faces: Vec<[u32;3]>,
    }
    struct Fixture {
        meshes: Vec<Mesh>,
        probes: Vec<Point<f32>>,
    }
    fn u32le(c: &mut Cursor<&[u8]>) -> Result<u32, &'static str> {
        let mut buf=[0;4];
        c.read_exact(&mut buf).map_err(|_| "truncated")?;
        Ok(u32::from_le_bytes(buf))
    }
    fn coord(c: &mut Cursor<&[u8]>) -> Result<f32,&'static str> {
        let x=f32::from_bits(u32le(c)?);
        if !x.is_finite() || x.abs()>1.0e7 { return Err("invalid coordinate"); }
        Ok(x)
    }
    fn point3(c: &mut Cursor<&[u8]>) -> Result<Point<f32>,&'static str> {
        Ok(point![coord(c)?,coord(c)?,coord(c)?])
    }
    fn decode(bytes: &[u8]) -> Result<Fixture,&'static str> {
        if bytes.len() as u64 > MAX_BYTES { return Err("byte budget"); }
        let mut c=Cursor::new(bytes);
        let mut magic=[0;8]; c.read_exact(&mut magic).map_err(|_|"truncated")?;
        if &magic!=MAGIC { return Err("format"); }
        let n=u32le(&mut c)? as usize;
        let probes=u32le(&mut c)? as usize;
        if n==0 || n>MAX_GROUPS || probes==0 || probes>MAX_PROBES { return Err("count budget"); }
        let mut meshes=Vec::with_capacity(n);
        let (mut total_v,mut total_f)=(0usize,0usize);
        for _ in 0..n {
            let nv=u32le(&mut c)? as usize; let nf=u32le(&mut c)? as usize;
            total_v=total_v.checked_add(nv).ok_or("vertex overflow")?;
            total_f=total_f.checked_add(nf).ok_or("face overflow")?;
            if nv<3 || nf==0 || total_v>MAX_VERTICES || total_f>MAX_TRIANGLES { return Err("mesh budget"); }
            let need=(nv+nf).checked_mul(12).ok_or("mesh overflow")?;
            if need>bytes.len().saturating_sub(c.position() as usize) { return Err("truncated mesh"); }
            let mut points=Vec::with_capacity(nv);
            for _ in 0..nv { points.push(point3(&mut c)?); }
            let mut faces=Vec::with_capacity(nf);
            for _ in 0..nf {
                let f=[u32le(&mut c)?,u32le(&mut c)?,u32le(&mut c)?];
                if f.iter().any(|&i| i as usize >=nv) { return Err("bad index"); }
                let [a,b,d]=f.map(|i|points[i as usize]);
                // Use f64 to check the exported geometry without f32 cancellation.
                let (a,b,d)=(a.cast::<f64>(),b.cast::<f64>(),d.cast::<f64>());
                if (b-a).cross(&(d-a)).y<=1e-7 { return Err("downward or degenerate face"); }
                faces.push(f);
            }
            meshes.push(Mesh{points,faces});
        }
        if probes.checked_mul(12)!=Some(bytes.len().saturating_sub(c.position() as usize)) {
            return Err("probe length or trailing bytes");
        }
        let mut p=Vec::with_capacity(probes);
        for _ in 0..probes { p.push(point3(&mut c)?); }
        Ok(Fixture{meshes,probes:p})
    }
    struct Scene {
        bodies: RigidBodySet,
        colliders: ColliderSet,
        query: QueryPipeline,
    }
    impl Scene {
        fn new(meshes: Vec<Mesh>) -> Self {
            let n=meshes.len();
            Self::with_road_prefix(meshes,n)
        }
        fn with_road_prefix(meshes: Vec<Mesh>, road_count: usize) -> Self {
            assert!(road_count>0 && road_count<=meshes.len());
            let bodies=RigidBodySet::new();
            let mut colliders=ColliderSet::new();
            for (i,Mesh{points,faces}) in meshes.into_iter().enumerate() {
                // Same Rapier flag as the existing private Strand native ground loader.
                let shape=SharedShape::trimesh_with_flags(points,faces,TriMeshFlags::FIX_INTERNAL_EDGES);
                colliders.insert(ColliderBuilder::new(shape).friction(1.2).user_data(if i<road_count {1} else {2}).build());
            }
            let mut query=QueryPipeline::new();
            query.update(&colliders);
            Self{bodies,colliders,query}
        }
        fn check(&self, p: Point<f32>) -> (bool,bool,bool) {
            let start=p.y+1.5;
            let ray=Ray::new(point![p.x,start,p.z],vector![0.,-1.,0.]);
            let (mut high,mut low)=(f32::NEG_INFINITY,f32::INFINITY);
            let mut hits=0usize;
            self.query.intersections_with_ray(
                &self.bodies,&self.colliders,&ray,3.,true,QueryFilter::only_fixed(),
                |_, hit| {
                    let y=start-hit.time_of_impact;
                    high=high.max(y);low=low.min(y);hits+=1;true
                }
            );
            (hits==0,hits>0 && (high-p.y).abs()>0.35,hits>1 && high-low>0.10)
        }
        // Distinguish the intentional lower terrain from competing pavement.
        // This is an isolated fixed-shape query, not a wheel-load test.
        fn check_layers(&self, p: Point<f32>) -> (bool,bool,bool,bool,bool) {
            let start=p.y+1.5;
            let ray=Ray::new(point![p.x,start,p.z],vector![0.,-1.,0.]);
            let (mut high,mut low,mut ground)=(f32::NEG_INFINITY,f32::INFINITY,f32::NEG_INFINITY);
            let mut roads=0usize;
            self.query.intersections_with_ray(&self.bodies,&self.colliders,&ray,3.,true,QueryFilter::only_fixed(),
                |handle,hit| {
                    let y=start-hit.time_of_impact;
                    match self.colliders[handle].user_data {
                        1 => { high=high.max(y);low=low.min(y);roads+=1; },
                        2 => { ground=ground.max(y); },
                        _ => unreachable!("unclassified collider"),
                    }
                    true
                });
            (roads==0,roads>0 && (high-p.y).abs()>0.35,roads>1 && high-low>0.10,
                roads>0 && ground>high+0.01,ground.is_finite())
        }

    }
    fn plane(x0:f32,x1:f32,y:f32)->Mesh {
        Mesh{points:vec![point![x0,y,0.],point![x0,y,2.],point![x1,y,0.],point![x1,y,2.]],faces:vec![[0,1,2],[2,1,3]]}
    }
    #[test]
    fn native_seams_gaps_and_layers() {
        let s=Scene::new(vec![plane(0.,2.,0.),plane(2.,4.,0.),plane(5.,6.,0.),plane(5.,6.,0.5)]);
        for p in [point![1.,0.,1.],point![2.,0.,0.7],point![3.,0.,1.]] {
            assert_eq!(s.check(p),(false,false,false));
        }
        assert_eq!(s.check(point![4.5,0.,1.]),(true,false,false));
        assert_eq!(s.check(point![5.5,0.,1.]),(false,true,true));
        assert_eq!(s.check(point![1.,0.5,1.]),(false,true,false));
    }
    #[test]
    fn native_road_ground_layers() {
        let s=Scene::with_road_prefix(vec![plane(0.,2.,0.),plane(3.,5.,0.),plane(0.,2.,-0.15),plane(3.,5.,0.15)],2);
        assert_eq!(s.check_layers(point![1.,0.,1.]),(false,false,false,false,true));
        assert_eq!(s.check_layers(point![4.,0.,1.]),(false,false,false,true,true));
        assert_eq!(s.check_layers(point![2.5,0.,1.]),(true,false,false,false,false));
    }
    #[test]
    fn malformed_packets_fail_closed() {
        assert!(decode(b"").is_err());
        let mut b=MAGIC.to_vec();
        b.extend(1u32.to_le_bytes());b.extend(1u32.to_le_bytes());
        b.extend(u32::MAX.to_le_bytes());b.extend(1u32.to_le_bytes());
        assert!(decode(&b).is_err());
        let mut good=MAGIC.to_vec();
        for x in [1u32,1,3,1] { good.extend(x.to_le_bytes()); }
        for x in [0f32,0.,0.,0.,0.,2.,2.,0.,0.] { good.extend(x.to_le_bytes()); }
        for x in [0u32,1,2] { good.extend(x.to_le_bytes()); }
        for x in [0.5f32,0.,0.5] { good.extend(x.to_le_bytes()); }
        let f=decode(&good).expect("valid packet");
        assert_eq!(Scene::new(f.meshes).check(f.probes[0]),(false,false,false));
        good.push(0);assert!(decode(&good).is_err());
    }
    #[test]
    #[ignore = "Requires privately delivered exact fixture; never run in public CI"]
    fn private_circuit_native_rays() {
        let path=std::env::var("AVENSKY_CIRCUIT_FIXTURE").expect("private fixture path");
        let expected=std::env::var("AVENSKY_CIRCUIT_SHA256").expect("pinned fixture SHA256");
        let expected_probes:usize=std::env::var("AVENSKY_CIRCUIT_RAYS").expect("pinned count").parse().expect("integer count");
        let input=File::open(path).expect("private fixture");
        let mut bytes=Vec::new();input.take(MAX_BYTES+1).read_to_end(&mut bytes).expect("fixture read");
        assert!(bytes.len() as u64<=MAX_BYTES);
        assert_eq!(format!("{:x}",Sha256::digest(&bytes)),expected);
        let fixture=decode(&bytes).expect("fixture format");
        assert_eq!(fixture.probes.len(),expected_probes);
        let scene=Scene::new(fixture.meshes);
        let (mut misses,mut height,mut competing)=(0usize,0usize,0usize);
        for (i,p) in fixture.probes.into_iter().enumerate() {
            let (m,h,c)=scene.check(p);
            if (m||h||c) && misses+height+competing<30 {
                eprintln!("held probe {i}: miss={m} height={h} competing={c}");
            }
            misses+=m as usize;height+=h as usize;competing+=c as usize;
        }
        println!("native road-top rays={expected_probes} misses={misses} height={height} competing={competing}");
        assert_eq!((misses,height,competing),(0,0,0));
    }
    #[test]
    #[ignore = "Requires privately delivered road+ground fixture; never run in public CI"]
    fn private_circuit_native_road_ground() {
        let path=std::env::var("AVENSKY_CIRCUIT_FIXTURE").expect("private fixture path");
        let expected=std::env::var("AVENSKY_CIRCUIT_SHA256").expect("pinned fixture SHA256");
        let expected_probes:usize=std::env::var("AVENSKY_CIRCUIT_RAYS").expect("pinned count").parse().expect("integer count");
        let road_count:usize=std::env::var("AVENSKY_CIRCUIT_ROAD_GROUPS").expect("pinned road prefix count").parse().expect("integer count");
        let input=File::open(path).expect("private fixture");
        let mut bytes=Vec::new();input.take(MAX_BYTES+1).read_to_end(&mut bytes).expect("fixture read");
        assert!(bytes.len() as u64<=MAX_BYTES);
        assert_eq!(format!("{:x}",Sha256::digest(&bytes)),expected);
        let fixture=decode(&bytes).expect("fixture format");
        assert_eq!(fixture.probes.len(),expected_probes);
        assert!(road_count>0 && road_count<fixture.meshes.len());
        let scene=Scene::with_road_prefix(fixture.meshes,road_count);
        let (mut misses,mut height,mut competing,mut protrusion,mut ground_hits)=(0usize,0usize,0usize,0usize,0usize);
        for (i,p) in fixture.probes.into_iter().enumerate() {
            let (m,h,c,g,seen)=scene.check_layers(p);
            if (m||h||c||g) && misses+height+competing+protrusion<30 {
                eprintln!("held probe {i}: miss={m} height={h} competing={c} terrain_above_road={g}");
            }
            misses+=m as usize;height+=h as usize;competing+=c as usize;protrusion+=g as usize;ground_hits+=seen as usize;
        }
        println!("native layered rays={expected_probes} road_misses={misses} height={height} road_competing={competing} terrain_above_road={protrusion} terrain_seen={ground_hits}");
        assert_eq!((misses,height,competing,protrusion),(0,0,0,0));
    }

}

// Compile exactly the authoritative server implementation for the private replay.
#[cfg(test)]
#[path = "../../../avenlab-server/src/world/circuit_mixed.rs"]
mod circuit_mixed;
