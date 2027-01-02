//! The I-5 carriageways, Palm overpass and existing northbound entrance
//! cross in plan only. The two through roads stay below the Palm slab.
use super::{Catalog, Result};
use rapier3d::prelude::*;
use serde::Deserialize;

mod baja;
pub(super) use baja::{in_area as in_baja_area, supported_jump};
mod exit4;
mod hardware;
mod main_street;
mod rainbow;
mod station;
#[cfg(test)]
pub(super) use station::{guide as station_guide, parking_guide};
mod streets;
mod west;

// Rightmost westbound through lane on Palm, east of the first service stop.
// Follow the same profile and crossfall used to cook the collision triangles.
pub(super) fn work_departure() -> Option<[f32; 4]> {
    let sections = &west::plan().sections;
    let [x, y, center, north, _, median, _, fall] = at(sections, 6400.)?;
    let next = at(sections, x - 1.)?;
    let offset = 12.175;
    let z = center - offset;
    (north + 1.8 < z && z < median - 1.8).then(||
        [x, y - offset * fall, z, (-1_f32).atan2(next[2] - center)])
}

pub(super) fn avenue_guide(westbound: bool) -> &'static [[f32; 3]] {
    &west::plan().routes[if westbound { "west" } else { "east" }]
}

#[cfg(test)]
pub(super) fn connector_guide(name: &str) -> Vec<Vertex> {
    if name == "coronadoToPalm" {
        let mut path = exit4::guide("coronadoLoopNorth").unwrap();
        path.extend(exit4::guide("northToPalm").unwrap());
        let north = north_plan();
        assert_eq!(north.routes["diverge"].last(), north.routes["left"].first());
        path.extend_from_slice(&north.routes["diverge"]);
        path.extend_from_slice(&north.routes["left"][1..]);
        return path;
    }
    if name == "southRamp" {
        // Begin west of Saturn on the actual Palm East guide. Move into
        // the new fourth lane, take its right branch and finish on I-5.
        let p = plan();
        let mut path: Vec<Vertex> = avenue_guide(false).iter().copied()
            .filter(|a| (6367.0..=6580.).contains(&a[0])).collect();
        for (x,z) in [(6600.,14671.55),(6620.,14674.96),(6640.,14676.25),
                      (6660.,14675.65),(6700.,14674.4),(6710.,14674.09),
                      (6720.,14674.62),(6735.,14676.43),(6750.,14676.98)] {
            let [_,y,..] = at(&p.stations,x).unwrap();
            path.push([x,y,z]);
        }
        path.extend(p.low.iter().map(|&[x,y,z,_]| [x,y,z]));
        for &[x,y,z,_,_] in &p.low_join[1..] {
            let [_,sx,_] = at(&p.south,z).unwrap();
            let k = ((z-14820.)/56.).clamp(0.,1.);
            path.push([x+(sx-7.1-x)*k,y,z]);
            if z >= 14876. { break; }
        }
        return path;
    }
    if let Some(route) = streets::plan().routes.get(name) {
        return route.clone();
    }
    if let Some(route) = exit4::guide(name) { return route; }
    let mut path = north_plan().routes.remove(name).expect("unknown Palm connector");
    if name == "flyoverRight" {
        // Test the auxiliary lane across the original north tile seam,
        // without a teleport or a restart when the two ramps converge.
        path.extend_from_slice(main_street::guide());
    }
    path
}

#[derive(Deserialize)]
struct Crossing {
    south: Vec<[f32; 3]>,
    north: Vec<[f32; 3]>,
    // x, crest Y, crest Z, north/south edges, median edges, crossfall.
    stations: Vec<[f32; 8]>,
    // x, road height, center Z, half-width in Z.
    flyover: Vec<[f32; 4]>,
    low: Vec<[f32; 4]>,
    // The southbound merge uses the signed transverse vector (dx, dz).
    #[serde(rename = "lowJoin")]
    low_join: Vec<[f32; 5]>,
    bike: Vec<[f32; 3]>,
    #[serde(rename = "bankProfile")]
    bank_profile: Vec<[f32; 3]>,
    #[serde(rename = "approachPiers")]
    approach_piers: Vec<[f32; 4]>,
    piers: Vec<[f32; 4]>,
    banks: Faces,
}

// The return from Palm and the existing flyover stay side by side before
// joining I-5. Rows are [z, west X, east X, west Y, east Y] in increasing z.
#[derive(Deserialize)]
struct North {
    // Lateral offset and fitted pavement height on the north tile edge.
    crown: Vec<[f32; 2]>,
    exit: Vec<[f32; 5]>,
    entry: Vec<[f32; 5]>,
    upper: Vec<[f32; 5]>,
    // Signed transverse vector (dx,dz) rotates with the curving upper span.
    span: Vec<[f32; 5]>,
    opening: [f32; 2],
    fillets: Faces,
    banks: Faces,
    grid: Vec<[Vertex; 11]>,
    piers: Vec<[f32; 4]>,
    #[cfg(test)]
    routes: std::collections::BTreeMap<String, Vec<Vertex>>,
}

#[derive(Deserialize)]
struct Loop {
    center: [f64; 2],
    rows: Vec<[f64; 5]>,
    count: usize,
    deck: Faces,
    soil: Faces,
    #[cfg(test)]
    route: Vec<Vertex>,
}

#[derive(Deserialize)]
struct Cycle {
    route: Vec<Vertex>,
    paving: Faces,
}

#[derive(Deserialize)]
struct PalmSeats {
    soil: Faces,
}

fn loop_plan() -> &'static Loop {
    static PROFILE: std::sync::OnceLock<Loop> = std::sync::OnceLock::new();
    PROFILE.get_or_init(|| serde_json::from_str(include_str!("../palmLoop.json")).expect("Palm loop"))
}

fn cycle() -> &'static Cycle {
    static PROFILE: std::sync::OnceLock<Cycle> = std::sync::OnceLock::new();
    PROFILE.get_or_init(|| serde_json::from_str(include_str!("../palmCycle.json")).expect("Palm cycleway"))
}

fn loop_cut(x: f64, y: f64, z: f64) -> f64 {
    if !(6947.0..=7068.).contains(&x) || !(14548.0..=14647.).contains(&z) { return y; }
    if x>=7037. && z>14555. { return y.min(1.85); }
    let profile=loop_plan();
    let [cx,cz]=profile.center;
    let arc=1.5*std::f64::consts::PI;
    let angle=(cx-x).atan2(z-cz).rem_euclid(std::f64::consts::TAU);
    if angle>arc || (x-cx).hypot(z-cz)>53. { return y; }
    let i=(angle*profile.count as f64/arc).ceil() as usize;
    y.min(profile.rows[i.min(profile.count)][1]-0.45)
}

fn north_plan() -> North {
    serde_json::from_str(include_str!("../palmNorth.json")).expect("Palm northbound profile")
}

fn plan() -> Crossing {
    serde_json::from_str(include_str!("../palmCrossing.json")).expect("Palm crossing profile")
}

fn ease(t: f64) -> f64 {
    let t = t.clamp(0., 1.);
    t * t * (3. - 2.*t)
}

// Retain the upper connector and the I-5 cut outside the new pavement.
pub(super) fn grade(x: f64, y: f64, z: f64, road: bool) -> f64 {
    let y=if !road { loop_cut(x,y,z) }
        else if y>12. && (6935.635..=7002.65).contains(&x) && (14672.0..=14695.).contains(&z) {
            y+0.45*ease((x-6935.635)/25.)*ease((7002.65-x)/42.015)
        } else { y };
    if !(6958.0..=7155.0).contains(&x) || !(14500.0..=14927.0).contains(&z) { return y; }
    if !road {
        // Ease the tight bridge cut out to full-width shoulders, retaining
        // clearance for the southbound slip backing through z=14895.
        let open = ease((z-14676.)/32.);
        let cut = ease(1.+(x-7043.)/(14.+18.*open)) * ease(1.+(7098.-x)/(12.+20.*open))
            * ease((z-14559.)/16.) * ease((14927.-z)/32.);
        return y - cut*(y-1.95).max(0.);
    }
    if x <= 7118. && z <= 14694.5 && y > 4. && (x > 7040. || y > 12.) {
        return y + 5.3*ease((x-6958.)/82.)*ease((z-14500.)/82.);
    }
    y
}

type Vertex = [f32; 3];
type Faces = Vec<[Vertex; 3]>;
fn quad(faces: &mut Faces, a: Vertex, b: Vertex, c: Vertex, d: Vertex) {
    faces.push([a,b,c]);
    faces.push([a,c,d]);
}

// Limits follow existing cell seams at Saturn and the off-ramp approach.
fn replace_road(x: f64, y: f64, z: f64) -> bool {
    let north = if x < 6915.635 { 14635.387 } else { 14645.387 };
    let south = if x < 6535.635 { 14685.387 } else { 14705.387 };
    // Hand off at the two surveyed cell boundaries. The western exit
    // and southbound carriageway are outside this northbound repair.
    let west = if z < 14200. { 7035.635 } else { 7045.635 };
    let loop_edge=if z<14575.387 { 6970. } else { 6955.635 };
    west::replace_road(x,z)
        || station::replace_road(x,z)
        || streets::replace_road(x,z)
        || main_street::replace_road(x,z)
        // Remove only the old flyover. At identical X/Z keep both the
        // Palm deck (below 12 m) and the low I-5 lanes (below 4 m).
        || ((6935.63..=7040.).contains(&x) && (14644.0..14698.).contains(&z) && y>12.)
        || ((7040.0..7118.).contains(&x) && (14575.38..14658.).contains(&z)
            && (y>12. || (z<14646. && y>4.)))
        || (y<9. && (loop_edge..=7068.).contains(&x) && (14555.387..14635.387).contains(&z))
        || ((west..=7115.635).contains(&x) && (14105.387..14575.387).contains(&z))
        || ((6515.635..6935.635).contains(&x) && (north..south).contains(&z))
        || ((6985.63..=7015.64).contains(&x) && (14655.38..=14667.15).contains(&z)
            && (10.0..=11.1).contains(&y))
}

fn at<const N: usize>(rows: &[[f32; N]], x: f32) -> Option<[f32; N]> {
    let i = rows.partition_point(|r| r[0] < x).max(1);
    let (a, b) = (rows.get(i-1)?, rows.get(i)?);
    if x < a[0] || x > b[0] { return None; }
    let t = (x-a[0]) / (b[0]-a[0]);
    Some(std::array::from_fn(|k| a[k]+(b[k]-a[k])*t))
}

// Native dirt can run up to the old retaining wall or the upper deck.
// Lower only affected vertices, including a margin around path shoulders.
fn bank(p: &Crossing, x: f32, mut y: f32, z: f32) -> f32 {
    y = streets::bank(x,west::bank(x,y,z),z);
    y = main_street::bank(x,y,z);
    // Excavate only the original terrain. The new abutments, upper
    // approach and return are added after this pass, at their own grades.
    if (14646.0..=14676.).contains(&z)
        && ((7016.0..=7047.).contains(&x) || (7095.0..=7128.).contains(&x))
    {
        y = y.min(1.9);
    }
    // Match the exposed gravel toes beyond the last fitted hill section.
    if ((7001.0..=7015.635).contains(&x) && (14685.0..=14702.).contains(&z))
        || ((7015.635..=7047.).contains(&x) && (14675.0..=14686.).contains(&z))
    {
        y = y.min(1.7);
    }
    if let Some([_,h,c])=at(&cycle().route,x) && (z-c).abs()<6. { y=y.min(h-0.38); }
    if !(6515.6..=7238.).contains(&x) || !(14630.0..=14894.).contains(&z)
        || (x >= 6915.635 && z < 14645.387)
    {
        return y;
    }
    if x <= 6935.635 && let Some([_, h, _, n, s, ..]) = at(&p.stations, x)
        && (n-1.5..=s+1.5).contains(&z)
    {
        y = y.min(h-0.38);
    }
    for branch in [&p.flyover, &p.low] {
        if let Some([_, h, center, half]) = at(branch, x) && (center-z).abs() <= half+4. {
            y = y.min(h-0.38);
        }
    }
    if let Some([_, h, center]) = at(&p.bank_profile, x).or_else(|| at(&p.bike, x)) {
        if (center-z).abs() <= 5.5 { y = y.min(h-0.38); }
        // Match palmEarth and the gravel slope under the upper connector.
        if x <= 7015.635 && z >= center && z <= (14701.+0.25*(x-6935.635)).min(14712.) {
            let fall = ((z-center-1.5)/16.5).clamp(0.,1.);
            y = y.min(h-0.38-(h-1.88)*fall);
        }
    }
    if let Some([_, h, center, ..]) = at(&p.low_join, x) && (center-z).abs() <= 7.15 {
        y = y.min(h-0.38);
    }
    y
}

// Reuse the same projected triangle test for hills and off-ramp cuts.
fn face_height(&[a,b,c]: &[Vertex; 3], x: f32, z: f32) -> Option<f32> {
    if x < a[0].min(b[0]).min(c[0])-0.001 || x > a[0].max(b[0]).max(c[0])+0.001
        || z < a[2].min(b[2]).min(c[2])-0.001 || z > a[2].max(b[2]).max(c[2])+0.001
    { return None; }
    let (u,v,s,t) = (b[0]-a[0], b[2]-a[2], c[0]-a[0], c[2]-a[2]);
    let det = u*t-v*s;
    if det.abs() < 1e-6 { return None; }
    let i = ((x-a[0])*t-(z-a[2])*s)/det;
    let j = ((z-a[2])*u-(x-a[0])*v)/det;
    (i >= -0.0001 && j >= -0.0001 && i+j <= 1.0001)
        .then(|| a[1]+i*(b[1]-a[1])+j*(c[1]-a[1]))
}

// Match the planted surface in palmNorthGarden.elevation. The uppermost
// face wins where the toe of the return overlaps the fluted pier bank.
fn planted_height(faces: &[[Vertex; 3]], x: f32, z: f32) -> Option<f32> {
    faces.iter().filter_map(|f| face_height(f,x,z)).reduce(f32::max).filter(|h| h.is_finite())
}

// Match palmSurface.freewayBank. Ease each verge against the same original
// height, with a 3 m shoulder and round ends where the next mesh takes over.
fn freeway_bank(p: &Crossing, n: &North, x: f32, y: f32, z: f32) -> f32 {
    const START: f32 = 14676.;
    const RUN: f32 = 32.;
    if z <= START || z >= p.north.last().unwrap()[0]+RUN || !(7000.0..=7284.).contains(&x) {
        return y;
    }
    let fade = ease(((z-START)/RUN).into()) as f32;
    let mut floor = y;
    let mut cut = |station: f32, west: f32, east: f32, height: f32| {
        let d = (west-x-3.).max(x-east-3.).max(0.).hypot(z-station)/RUN;
        if d < 1. {
            floor = floor.min(y-(y-height+0.40).max(0.)*fade*(1.-d*d*(3.-2.*d)));
        }
    };
    for rows in [&p.south,&p.north] {
        let [s,center,h] = at(rows,z.min(rows.last().unwrap()[0])).unwrap();
        cut(s,center-8.95,center+8.95,h);
    }
    let [s,west,east,l,r] = at(&n.exit,z.min(n.exit.last().unwrap()[0])).unwrap();
    cut(s,west,east,l.min(r));
    floor
}

fn north_bank(p: &Crossing, n: &North, x: f32, mut h: f32, z: f32) -> f32 {
    // Cut the old dirt between the shoulders, even past the tile seam.
    // The fitted bank itself is installed separately by north_earth.
    if (14440.0..=14647.5).contains(&z) && x >= 7082.
        && let Some([_, edge, ..]) = at(&n.entry,z) && x <= edge
        && let Some(soil) = planted_height(&n.banks,x,z)
    {
        h = h.min(soil-0.35);
    }
    if !(14105.387..=14575.387).contains(&z) { return h; }
    if let Some([_, center, y]) = at(&p.north, z) && (x-center).abs() <= 14. {
        h = h.min(y-0.35);
    }
    for (rows, elevated) in [(&n.upper, true), (&n.entry, false)] {
        if let Some([_, west, east, a, b]) = at(rows, z)
            && (west-5.0..=east+5.0).contains(&x)
        {
            h = h.min(a.min(b)-0.35);
            if elevated && z >= 14450. {
                let cut = ease((f64::from(z)-14450.)/36.) as f32;
                h = h.min(a-0.35-cut*(a-2.35));
            }
        }
    }
    h
}

// The toes stay flush with the embankments while the crest under the
// first two spans rounds off. Match the visual mesh's strip diagonals.
fn north_earth(n: &North) -> Faces {
    let mut out = n.banks.clone();
    for rows in n.grid.windows(2) {
        let [a,b]=[rows[0],rows[1]];
        for j in 0..10 {
            quad(&mut out,a[j],a[j+1],b[j+1],b[j]);
        }
    }
    out
}

fn ribbon<const N: usize>(
    faces: &mut Faces, rows: &[[f32; N]], edges: impl Fn([f32; N]) -> [Vertex; 2],
) {
    for pair in rows.windows(2) {
        let [a, b] = edges(pair[0]);
        let [d, c] = edges(pair[1]);
        quad(faces, a, b, c, d);
    }
}

// Both sides of Saturn use the same two panels and diagonals, so the
// crossfall and tire normals agree with the client even through a taper.
fn avenue(faces: &mut Faces, rows: &[[f32; 8]], split: Option<[f32; 4]>, north: &[Vertex]) {
    for w in rows.windows(2) {
        let [mut a, b] = [w[0], w[1]];
        // At the fork the outer three lanes continue on the two ramps.
        if let Some([x,_,z,half]) = split && a[0] == x { a[4] = z-half; }
        let point = |[x,y,center,_,_,_,_,fall]: [f32;8], z:f32| [x,y-(z-center).abs()*fall,z];
        // Keep the usual diagonal. At a public crossing, share the walk's
        // actual curb vertices so rounding cannot leave a gap for a tire ray.
        let center = point(b, b[2]);
        let mut curb = point(a, a[3]);
        faces.push([curb, point(a, a[2]), center]);
        for &p in north.iter().filter(|p| p[0] > a[0] && p[0] < b[0]) {
            faces.push([curb, center, p]);
            curb = p;
        }
        faces.push([curb, center, point(b, b[3])]);
        quad(faces, point(a, a[2]), point(a, a[4]), point(b, b[4]), center);
    }
}

fn decks(p: &Crossing, n: &North) -> Faces {
    let mut faces = loop_plan().deck.clone();
    faces.extend_from_slice(&cycle().paving);
    avenue(&mut faces, &p.stations, Some(p.flyover[0]), &[]);
    for branch in [&p.flyover, &p.low] {
        ribbon(&mut faces, branch, |[x,y,z,h]| [[x,y,z-h],[x,y,z+h]]);
    }
    for branch in [&p.low_join, &n.span] {
        ribbon(&mut faces, branch, |[x,y,z,dx,dz]| [[x-dx,y,z-dz],[x+dx,y,z+dz]]);
    }
    // The corner returns carry the bike crossing at the exit grade.
    // Remove the old raised path here or the front axle will hit a lip.
    for pair in p.bike.windows(2) {
        if [pair[0][0], pair[1][0]] != n.opening {
            ribbon(&mut faces, pair, |[x,y,z]| [[x,y,z-1.5],[x,y,z+1.5]]);
        }
    }
    for rows in [&n.exit, &n.entry, &n.upper] {
        ribbon(&mut faces, rows, |[z,west,east,a,b]| [[west,a,z],[east,b,z]]);
    }
    faces.extend_from_slice(&n.fillets);
    // Match the crowned road at the cut, then meet the flat end of the
    // ramp taper. Keep the same diagonal as the visible pavement.
    let [z,x,_] = p.north[0];
    let [end,cx,level] = p.north[1];
    for strip in n.crown.windows(2) {
        let [[l,a],[r,b]] = [strip[0],strip[1]];
        quad(&mut faces, [x+l,a,z], [cx+l,level,end], [cx+r,level,end], [x+r,b,z]);
    }
    for lane in [p.south.as_slice(), &p.north[1..]] {
        ribbon(&mut faces, lane, |[z,x,y]| [[x-8.95,y,z],[x+8.95,y,z]]);
    }
    faces
}

pub(super) fn install(catalog: &mut Catalog, groups: InteractionGroups) -> Result<()> {
    let mut layout = plan();
    let access = rainbow::Access::load()?;
    let exit = exit4::load();
    let lower_ground = exit.terrain();
    for [x,y,z] in layout.banks.iter_mut().flatten() {
        *y=loop_cut((*x).into(),(*y).into(),(*z).into()) as f32;
    }
    let north = north_plan();
    let mut earth=north_earth(&north);
    catalog.grade_crossing(|x,y,z,road| {
        let h = grade(x,y,z,road);
        if road { return h; }
        let (x,z) = (x as f32, z as f32);
        let base = freeway_bank(&layout, &north, x, h as f32, z);
        let mut floor = north_bank(&layout, &north, x, bank(&layout, x, base, z), z);
        // Between the former high slip and Palm, clip the old terrain
        // to the same fitted hill triangles used by the installed ground.
        if (6880.0..=7001.).contains(&x) && (14672.0..=14710.).contains(&z)
            && let Some(soil) = planted_height(&earth[north.banks.len()..],x,z)
        {
            floor = floor.min(soil-0.35);
        }
        let yard = station::bank(x.into(), access.bank(x, floor, z).into(), z.into());
        lower_ground(x, yard as f32, z).into()
    }, replace_road).map_err(str::to_owned)?;
    let dirt = crate::loose_surface::Surface::Dirt as u128;
    catalog.fill_crossing(&layout.banks, groups, dirt, false).map_err(str::to_owned)?;
    let seats: PalmSeats = serde_json::from_str(include_str!("../palmSeats.json")).expect("Palm abutments");
    earth.extend(seats.soil);
    earth.extend_from_slice(&loop_plan().soil);
    ribbon(&mut earth,&cycle().route,|[x,h,z]|[[x,h-0.23,z-2.4],[x,h-0.23,z+2.4]]);
    catalog.fill_crossing(&earth, groups, dirt, true).map_err(str::to_owned)?;
    let pavement = crate::weather::pavement::PAVEMENT_TAG;
    catalog.add_deck(&decks(&layout, &north), groups, pavement).map_err(str::to_owned)?;
    west::install(catalog, groups, dirt, pavement)?;
    streets::install(catalog, groups, dirt, pavement)?;
    exit.install(catalog, groups, dirt, pavement)?;
    catalog.add_walls(&hardware::rails(&layout,&north), groups, crate::loose_surface::Surface::Firm as u128)
        .map_err(str::to_owned)?;
    main_street::install(catalog, groups, dirt, pavement)?;
    station::install(catalog, groups, dirt, pavement)?;
    access.install(catalog, groups, pavement)?;
    baja::install(catalog, groups)
}

// Fixed hardware is registered before the normal structural inventory is
// captured. It never participates in the tagged pavement support rays.
pub(super) fn structures(w: &mut super::PhysicsWorld, groups: InteractionGroups) {
    let p = plan();
    let mut fixed = |center: Vector<f32>, angle: f32, shape: ColliderBuilder| {
        let body = w.bodies.insert(RigidBodyBuilder::fixed().translation(center)
            .rotation(vector![0.,0.,angle]).build());
        w.colliders.insert_with_parent(shape.collision_groups(groups).build(), body, &mut w.bodies);
    };
    for ([x,y,z],radius,height) in hardware::poles(&p) {
        fixed(vector![x,y+height*0.5,z],0.,ColliderBuilder::cylinder(height*0.5,radius));
    }
    for ([x,y,z],yaw,[width,height,depth]) in hardware::benches() {
        let bench = ColliderBuilder::cuboid(width*0.5,height*0.5,depth*0.5).rotation(vector![0.,yaw,0.]);
        fixed(vector![x,y+height*0.5,z],0.,bench);
    }
    for [x,z,radius,top] in p.piers.into_iter().chain(north_plan().piers) {
        let bottom = if (z-14659.5).abs() < 2.2 { 11.4 } else { 1.8 };
        fixed(vector![x,(top+bottom)*0.5,z], 0., ColliderBuilder::cylinder((top-bottom)*0.5, radius));
    }
    for [x,z,r,top] in p.approach_piers {
        fixed(vector![x,(top+1.2)*0.5,z], 0., ColliderBuilder::cylinder((top-1.2)*0.5,r));
    }
    // Bearing columns below Palm stand in the freeway median, away from
    // both the running lanes and the upper flyover crossing overhead.
    for z in [14651., 14661.4, 14671.8] {
        fixed(vector![7073.,5.49,z], 0., ColliderBuilder::cylinder(4.14, 0.76));
    }
    for rows in p.stations.windows(2) {
        let [a,b] = [rows[0],rows[1]];
        if a[0] < 7015.635 || b[0] > 7128. { continue; }
        let (x,y) = ((a[0]+b[0])*0.5, (a[1]+b[1])*0.5);
        let (dx,dy) = (b[0]-a[0], b[1]-a[1]);
        let half = dx.hypot(dy)*0.5;
        fixed(vector![x,y-0.58,a[2]], dy.atan2(dx), ColliderBuilder::cuboid(half,0.32,12.));
        fixed(vector![x,y-0.08,a[2]], dy.atan2(dx), ColliderBuilder::cuboid(half,0.20,2.04));
    }
    rainbow_fixtures(&mut fixed);
    // The painted lot is still pavement. Parked cars are fixed obstacles,
    // so their roofs cannot support a road spawn or vehicle recovery.
    for ([x,y,z], yaw) in station::parked_cars() {
        let car = ColliderBuilder::cuboid(0.95,0.725,2.2).rotation(vector![0.,yaw,0.]);
        fixed(vector![x,y+0.725,z], 0., car);
    }
}

#[cfg(test)]
mod tests;

// Station X, lamp foot XYZ and outreach direction XZ. The stop uses the
// sidewalk origin and outward normal. Keep contact independent of view LOD.
fn rainbow_fixtures(mut fixed: impl FnMut(Vector<f32>, f32, ColliderBuilder)) {
    #[derive(Deserialize)]
    struct Sites {
        lamps: Vec<[f32; 6]>,
        stop: [f32; 5],
    }
    let sites: Sites = serde_json::from_str(include_str!("../rainbowFixtures.json"))
        .expect("Rainbow lamp and transit positions");
    for [_, x, y, z, _, _] in sites.lamps {
        fixed(vector![x, y + 4.135, z], 0., ColliderBuilder::cylinder(4.135, 0.12));
    }
    let [x, y, z, dx, dz] = sites.stop;
    let local = |along: f32, out: f32, up: f32| {
        vector![x + dx*out + dz*along, y + up, z + dz*out - dx*along]
    };
    let panel = |w, h, d| ColliderBuilder::cuboid(w, h, d)
        .rotation(vector![0., dx.atan2(dz), 0.]);
    fixed(local(0., 0.72, 1.275), 0., ColliderBuilder::cylinder(1.375, 0.048));
    fixed(local(-0.06, 0.72, 2.32), 0., panel(0.025, 0.38, 0.46));
    for k in [-4.9, -3.3] {
        fixed(local(k, 1.15, 0.19), 0., ColliderBuilder::cylinder(0.29, 0.048));
    }
    fixed(local(-4.1, 1.154, 0.45), 0., panel(1.1, 0.03, 0.274));
    fixed(local(-4.1, 1.43, 0.82), 0., panel(1.1, 0.24, 0.025));
}

#[test]
fn regional_land_rainbow_supports_are_unique_and_follow_the_stop() {
    let mut centers = Vec::new();
    rainbow_fixtures(|p, _, _| {
        assert!(!centers.contains(&p));
        centers.push(p);
    });
    assert_eq!(centers.len(), 13);
    assert!((centers[7].y - 5.526).abs() < 0.002);
    assert!((centers[11].y - 4.701).abs() < 0.002);
    assert!(((centers[9].x - centers[10].x).hypot(centers[9].z - centers[10].z) - 1.6).abs() < 0.003);
}
