//! Keep vertical collision geometry separate from wheel support surfaces.
//! Match palmStructure.ts at both ends of each span, including banked turns.
use super::{at, quad, Crossing, Faces, North, Vertex};
use serde::Deserialize;

fn rail(out: &mut Faces, a: Vertex, b: Vertex, height: f32) {
    let top = |[x,y,z]: Vertex| [x,y+height,z];
    quad(out, a, b, top(b), top(a));
}

pub(super) fn rails(p: &Crossing, north: &North) -> Faces {
    let mut out = Faces::new();
    let outline: Vec<_> = p.flyover.iter().map(|&[x,y,z,w]| [x,y,z,0.,w])
        .chain(north.span.iter().skip(1).copied()).collect();
    for pair in outline.windows(2) {
        for (d,start) in [(-1.,6820.),(1.,6810.)] {
            if pair[0][0] < start { continue; }
            let edge = |[x,y,z,u,v]: [f32;5]| [x+d*u,y,z+d*v];
            rail(&mut out,edge(pair[0]),edge(pair[1]),0.949);
        }
    }
    for pair in north.upper.windows(2) {
        if pair[0][0] < 14460. { continue; }
        for i in [1,2] {
            let edge = |row: [f32;5]| [row[i],row[i+2],row[0]];
            rail(&mut out,edge(pair[0]),edge(pair[1]),0.949);
        }
    }
    for pair in p.north.windows(2) {
        if pair[0][0] >= 14460. { break; }
        let edge = |[z,x,y]: Vertex| [x-8.95,y,z];
        rail(&mut out,edge(pair[0]),edge(pair[1]),0.92);
    }
    // The paired median starts after the single northbound guard bends away.
    let lead: Vec<Vertex> = serde_json::from_str(include_str!("../../palmDividerLead.json"))
        .expect("Palm divider transition");
    for pair in lead.windows(2) {
        rail(&mut out,pair[0],pair[1],0.98);
    }
    for pair in p.stations.windows(2) {
        let a = pair[0][0].max(7015.635);
        let b = pair[1][0].min(7128.);
        if a >= b { continue; }
        for (z,offset,h) in [(14645.35,-0.05,1.34),(14671.5,-0.18,0.84),(14675.3,-0.17,1.34)] {
            let edge = |x| [x,at(&p.stations,x).unwrap()[1]+offset,z];
            rail(&mut out,edge(a),edge(b),h);
        }
    }
    out
}

#[derive(Deserialize)]
struct Fixtures { lamps: Vec<[f32;5]> }
#[derive(Deserialize)]
struct Bench { id: String, feet: Vertex, yaw: f32 }
#[derive(Deserialize)]
struct Junction { x: f32, half: f32 }
#[derive(Deserialize)]
struct Rail { x: f32 }
#[derive(Deserialize)]
struct Station { lanes: Vec<[f32;8]>, junctions: Vec<Junction>, rail: Rail }

pub(super) fn poles(p: &Crossing) -> Vec<(Vertex,f32,f32)> {
    let fixtures: Fixtures = serde_json::from_str(include_str!("../../palmExit4Paint.json")).expect("Exit 4 lamps");
    let mut result: Vec<_> = fixtures.lamps.into_iter().map(|[x,y,z,..]| ([x,y,z],0.13,8.)).collect();
    let station: Station = serde_json::from_str(include_str!("../../palmStation.json")).expect("Station lamps");
    let start = station.lanes[0][0];
    let mut x = start+18.;
    while x < station.lanes.last().unwrap()[0]-6. {
        if (x-station.rail.x).abs() >= 15. && station.junctions.iter().all(|j| (x-j.x).abs() >= j.half+8.) {
            let [_,y,c,fall,..] = at(&station.lanes,x).unwrap();
            for d in [-1.,1.] {
                let bay = if d > 0. { 3.5*(1.-(x-start)/66.).max(0.) } else { 0. };
                result.push(([x,y-12.*fall+0.08,c+d*(12.65+bay)],0.13,8.));
            }
        }
        x += 31.;
    }
    let ground = |x,z: f32| {
        let [_,y,c,_,_,_,_,slope] = at(&p.stations,x).unwrap();
        y-(z-c).abs()*slope
    };
    for x in (6534..7238).step_by(39) {
        if (6900..7181).contains(&x) { continue; }
        let x = x as f32;
        let [_,_,_,n,s,..] = at(&p.stations,x).unwrap();
        for d in [-1.,1.] {
            if (d>0. && (x==6534. || (x>6730. && x<7181.))) || (d<0. && (6570.0..=6615.0).contains(&x)) { continue; }
            let z = if d>0. {s+0.68} else {n-0.68};
            result.push(([x,ground(x,z)-0.42,z],0.13,8.));
        }
    }
    for x in [6969.,7006.,7078.,7121.] {
        let [_,_,_,_,_,n,s,_] = at(&p.stations,x).unwrap();
        let z = (n+s)*0.5;
        result.push(([x,ground(x,z)+0.1,z],0.13,8.));
    }
    for [x,y,z] in [[6939.5,10.9,14645.1],[6915.4,10.88,14646.],
        [7137.,ground(7137.,14644.8),14644.8],[7183.,ground(7183.,14644.8),14644.8]] {
        result.push(([x,y,z],0.15,7.87));
    }
    let [_,_,_,_,edge,n,s,_] = at(&p.stations,6704.).unwrap();
    let z = (n+s)*0.5;
    for v in [z,edge+1.05] {
        result.push(([6704.,ground(6704.,z)-2.,v],0.18,10.64));
    }
    result
}

// One hull per bench, never at the standing point of a seated player.
pub(super) fn benches() -> impl Iterator<Item=(Vertex,f32,Vertex)> {
    let mut mounts = std::collections::BTreeMap::new();
    for seat in serde_json::from_str::<Vec<Bench>>(include_str!("../../palmBenches.json")).expect("Palm benches") {
        let key = seat.id.rsplit_once('-').unwrap().0.to_owned();
        let entry = mounts.entry(key).or_insert((seat.feet,seat.feet,seat.yaw));
        entry.1 = seat.feet;
    }
    mounts.into_iter().map(|(key,(a,b,yaw))| {
        let (size,hip) = if key.contains("-park-") { ([1.8964,0.9555,0.5654],0.053) }
            else if key.contains("-b01-") { ([2.3264,1.0151,0.671],0.080) }
            else if key.contains("-b02-") { ([1.5,0.921,0.6779],0.1522) }
            else if key.contains("-rail-") { ([3.36,0.92,0.60],0.) }
            else { ([2.6,0.90,0.60],0.) };
        let d = 0.78+hip;
        ([(a[0]+b[0])*0.5-yaw.sin()*d,a[1],(a[2]+b[2])*0.5-yaw.cos()*d],yaw,size)
    })
}

#[test]
fn regional_palm_hardware_uses_real_sites_and_vertical_faces() {
    let p = super::plan();
    let faces = rails(&p,&super::north_plan());
    assert!(!faces.is_empty());
    for face in faces {
        assert!(face.iter().flatten().all(|v| v.is_finite()));
        assert!(super::face_height(&face,face[0][0],face[0][2]).is_none());
    }
    assert!(poles(&p).iter().any(|([x,_,z],_,_)| *x==6939.5 && *z==14645.1));
    assert_eq!(benches().count(),30);
}
