//! Install the photographed northbound cross-sections on the normal frozen room.
use super::{Catalog, InteractionGroups, Result};
use serde::Deserialize;

type Point = [f64; 3];
type Face = [[f32; 3]; 3];

#[derive(Deserialize)]
struct Repair {
    version: u8,
    rows: Vec<[f64; 9]>,
}

#[derive(Clone)]
struct Panel {
    south: f64,
    north: f64,
    low: f64,
    high: f64,
    west: [f64; 2],
    east: [f64; 2],
}

impl Panel {
    fn distance(&self, side: usize, [x, y, z]: Point) -> f64 {
        let t = (self.south - z) / (self.south - self.north);
        match side {
            0 => self.south - z,
            1 => z - self.north,
            2 => x - (self.west[0] + t * (self.west[1] - self.west[0])),
            3 => (self.east[0] + t * (self.east[1] - self.east[0])) - x,
            4 => y - self.low,
            _ => self.high - y,
        }
    }

    // Keep the exterior pieces. On the old mesh both halves of a shared
    // edge must compute precisely the same intersection before f32 rounding.
    fn subtract(&self, polygon: &[Point]) -> Option<Vec<Vec<Point>>> {
        if (0..6).any(|s| polygon.iter().all(|&p| self.distance(s, p) <= 0.)) {
            return None;
        }
        let mut inside = polygon.to_vec();
        let mut outside = Vec::new();
        for side in 0..6 {
            let mut keep = Vec::new();
            let mut rest = Vec::new();
            let mut a = *inside.last()?;
            let mut da = self.distance(side, a);
            for &b in &inside {
                let db = self.distance(side, b);
                if (da < 0. && db > 0.) || (da > 0. && db < 0.) {
                    let (u, v, du, dv) = if da < db { (a,b,da,db) } else { (b,a,db,da) };
                    let t = -du / (dv - du);
                    let p = std::array::from_fn(|i| u[i] + t * (v[i] - u[i]));
                    keep.push(p);
                    rest.push(p);
                }
                if db >= 0. { keep.push(b); }
                if db <= 0. { rest.push(b); }
                (a, da) = (b, db);
            }
            if keep.len() < 3 { return None; }
            if rest.len() >= 3 { outside.push(rest); }
            inside = keep;
        }
        Some(outside)
    }
}

fn remainder(panels: &[Panel], face: Face) -> Option<Vec<Face>> {
    // Stations run north in decreasing Z. Only examine the short interval
    // overlapping this triangle, even when the full strip spans many pages.
    let north = face.iter().map(|p| f64::from(p[2])).fold(f64::INFINITY, f64::min);
    let south = face.iter().map(|p| f64::from(p[2])).fold(f64::NEG_INFINITY, f64::max);
    let begin = panels.partition_point(|p| p.north >= south);
    let end = panels.partition_point(|p| p.south > north);
    if begin >= end { return None; }
    let mut pieces = vec![face.map(|p| p.map(f64::from)).to_vec()];
    let mut changed = false;
    for panel in &panels[begin..end] {
        let mut next = Vec::new();
        for polygon in pieces {
            if let Some(mut outside) = panel.subtract(&polygon) {
                changed = true;
                next.append(&mut outside);
            } else { next.push(polygon); }
        }
        pieces = next;
    }
    changed.then(|| {
        let mut fragments = Vec::new();
        for p in pieces {
            for i in 2..p.len() {
                fragments.push([p[0], p[i-1], p[i]].map(|v| v.map(|n| n as f32)));
            }
        }
        fragments
    })
}

#[derive(Deserialize)]
struct VergeTile {
    key: [i32; 2],
    rows: [[f32; 3]; 3],
}

#[derive(Deserialize)]
struct Verge {
    version: u8,
    tiles: Vec<VergeTile>,
}

fn install_verge(catalog: &mut Catalog, groups: InteractionGroups) -> Result<()> {
    let mut verge: Verge = serde_json::from_str(include_str!("../caysBayGround.json"))
        .map_err(|e| format!("invalid Cays roadside terrain: {e}"))?;
    let approaches: Verge = serde_json::from_str(include_str!("../caysBayApproaches.json"))
        .map_err(|e| format!("invalid Cays approach terrain: {e}"))?;
    if approaches.version != 1 || approaches.tiles.is_empty() {
        return Err("invalid Cays approach survey".into());
    }
    verge.tiles.extend(approaches.tiles);
    let [ox, oz] = catalog.frame();
    if verge.version != 1 || verge.tiles.is_empty() || verge.tiles.len() > 64 {
        return Err("invalid Cays roadside tile count".into());
    }
    let mut quads = Vec::new();
    let mut seen = std::collections::BTreeSet::new();
    for tile in verge.tiles {
        let [east, north] = tile.key;
        let x = f64::from(east) - ox;
        let z = -f64::from(north) - oz;
        if east % 10 != 0 || north % 10 != 0 || !seen.insert(tile.key)
            || !(2020.0..=2560.0).contains(&x) || !(9170.0..=10810.0).contains(&z)
            || !tile.rows.iter().flatten().all(|v| v.is_finite() && (0.5..=15.).contains(v)) {
            return Err("invalid Cays roadside terrain cell".into());
        }
        let point = |r:usize, c:usize| [
            (x + 5. * c as f64) as f32, tile.rows[r][c], (z + 5. * r as f64) as f32,
        ];
        for r in 0..2 { for c in 0..2 {
            quads.push([point(r,c),point(r+1,c),point(r,c+1),point(r+1,c+1)]);
        }}
    }
    catalog.add_street_ground(quads.into_iter(),groups,crate::loose_surface::Surface::Dirt as u128)?;
    Ok(())
}

pub(super) fn install(catalog: &mut Catalog, groups: InteractionGroups) -> Result<()> {
    let data: Repair = serde_json::from_str(include_str!("../caysBayCrossings.json"))
        .map_err(|e| format!("invalid Cays road survey: {e}"))?;
    if data.version != 2 || data.rows.len() != 712
        || data.rows[0][0] != 10798. || data.rows.last().unwrap()[0] != 9376. {
        return Err("invalid Cays cross-section count".into());
    }
    let mut bounds = [f32::MAX,f32::MIN,f32::MAX,f32::MIN];
    for r in &data.rows {
        if !r.iter().all(|v| v.is_finite()) || !(9376.0..=10798.0).contains(&r[0])
            || !(2135.0..=2545.0).contains(&r[1]) || r[7] > 2545.
            || (r[3] - (2192. + 0.28*(r[0]-9502.))).abs() > 20.
            || !(6.5..=8.5).contains(&(r[5]-r[1]))
            || !(r[1] < r[3] && r[3] < r[5] && r[5] <= r[7])
            || [2,4,6,8].iter().any(|&i| !(-1.0..=10.0).contains(&r[i])) {
            return Err("Cays road outside measured window".into());
        }
        bounds[0] = bounds[0].min(r[1] as f32);
        bounds[1] = bounds[1].max(r[7] as f32);
        bounds[2] = bounds[2].min(r[0] as f32);
        bounds[3] = bounds[3].max(r[0] as f32);
    }
    let mut panels = Vec::new();
    let mut pavement = Vec::new();
    for pair in data.rows.windows(2) {
        let (a,b) = (&pair[0], &pair[1]);
        if a[0]-b[0] != 2. { return Err("Cays stations out of sequence".into()); }
        let heights = [a,b].into_iter().flat_map(|r| [r[2],r[4],r[6],r[8]]);
        panels.push(Panel {
            south:a[0], north:b[0], west:[a[1],b[1]], east:[a[7],b[7]],
            low:heights.clone().fold(f64::INFINITY,f64::min)-0.65,
            high:heights.fold(f64::NEG_INFINITY,f64::max)+0.65,
        });
        for col in [1,3,5] {
            let vertex = |r:&[f64;9], k:usize| [r[k] as f32,r[k+1] as f32,r[0] as f32];
            let (sw,se,nw,ne) = (vertex(a,col),vertex(a,col+2),vertex(b,col),vertex(b,col+2));
            if a[col] < a[col+2] { pavement.push([sw,se,nw]); }
            if b[col] < b[col+2] { pavement.push([se,ne,nw]); }
        }
    }
    install_verge(catalog, groups)?;
    catalog.trim_survey_window(bounds, |face| remainder(&panels,face))?;
    catalog.add_deck(&pavement,groups,crate::weather::pavement::PAVEMENT_TAG)?;
    Ok(())
}
