//! Keep the westbound and eastbound walks separate at street openings.
//! Only the actual extension of the street belongs to the road map.
use super::{Catalog, Faces, InteractionGroups, Result, at, quad, ribbon};
use crate::loose_surface::Surface;
use serde::Deserialize;

#[derive(Deserialize)]
struct Walks {
    // X, surface elevation, north and south edges. One run per opening pair.
    rows: Vec<Vec<[f32; 4]>>,
    corners: Vec<Corner>,
    side: SideWalks,
    lots: Vec<LotExit>,
}

#[derive(Deserialize)]
struct LotExit {
    // Index of the walk lowered for a public street, absent for a parcel.
    crossing: Option<usize>,
    deck: Faces,
    cuts: Vec<[f32; 5]>,
}

#[derive(Deserialize)]
struct SideWalks {
    runs: Vec<Vec<[f32; 6]>>,
    caps: Vec<Vec<[f32; 6]>>,
    corners: Vec<Corner>,
}

#[derive(Deserialize)]
struct Corner {
    origin: [f32; 3],
    seam: Option<[f32; 3]>,
    // One pair of three-dimensional points per station, curb then back.
    arc: Vec<[f32; 6]>,
    cut: [f32; 5],
}

#[derive(Deserialize)]
struct Medians {
    // X, north elevation and Z, south elevation and Z. The rise is baked in.
    beds: Vec<Vec<[f32; 5]>>,
    // One material per pair of consecutive stations, shared with the renderer.
    concrete: Vec<Vec<bool>>,
}

#[derive(Deserialize)]
struct StreetOpenings {
    remove: Vec<usize>,
    walk: Faces,
}

#[derive(Deserialize)]
struct Rainbow {
    street: Faces,
    deck: Faces,
    soil: Faces,
    #[cfg(test)]
    #[serde(rename = "dirtStart")]
    dirt_start: usize,
}

pub(super) struct Access {
    walks: Walks,
    medians: Medians,
    rainbow: Rainbow,
}

impl Access {
    pub(super) fn load() -> Result<Self> {
        let walks: Walks = serde_json::from_str(include_str!("../../palmWalks.json"))
            .map_err(|e| format!("invalid Palm sidewalks: {e}"))?;
        let medians: Medians = serde_json::from_str(include_str!("../../palmMedians.json"))
            .map_err(|e| format!("invalid Palm medians: {e}"))?;
        let rainbow: Rainbow = serde_json::from_str(include_str!("../../palmRainbow.json"))
            .map_err(|e| format!("invalid Rainbow extension: {e}"))?;
        if rainbow.street.is_empty() || rainbow.deck.is_empty() || rainbow.soil.is_empty() {
            return Err("incomplete Rainbow extension".into());
        }
        if walks.rows.is_empty()
            || walks.corners.is_empty()
            || walks.lots.is_empty()
            || walks.lots.iter().any(|l| {
                l.deck.is_empty() || l.cuts.is_empty()
                    || l.crossing.is_some_and(|i| i >= walks.rows.len())
            })
            || walks.side.runs.is_empty()
            || walks.side.runs.iter().chain(&walks.side.caps).any(|run| run.len() < 2)
            || walks.side.corners.iter().any(|corner| corner.arc.len() < 2)
            || walks.corners.iter().any(|corner| corner.arc.len() < 2)
            || walks.rows.iter().any(|run| {
                run.len() < 2
                    || run.windows(2).any(|w| w[0][0] >= w[1][0])
                    || run.iter().any(|&[_, _, n, s]| n >= s)
            })
        {
            return Err("invalid Palm sidewalk edges".into());
        }
        if medians.beds.is_empty()
            || medians.beds.iter().any(|bed| {
                bed.len() < 2
                    || bed.windows(2).any(|w| w[0][0] >= w[1][0])
                    || bed.iter().any(|&[_, _, n, _, s]| n >= s)
            })
        {
            return Err("invalid Palm median edges".into());
        }
        if medians.beds.len() != medians.concrete.len()
            || medians
                .beds
                .iter()
                .zip(&medians.concrete)
                .any(|(bed, panels)| bed.len() - 1 != panels.len())
        {
            return Err("invalid Palm median materials".into());
        }
        Ok(Self {
            walks,
            medians,
            rainbow,
        })
    }

    // Match the client bank trim. Never cut the signed road layer, lower
    // the overpass, or carry the walk across an intersecting street.
    pub(super) fn bank(&self, x: f32, mut y: f32, z: f32) -> f32 {
        if !(4198.0..=7159.).contains(&x) || !(14520.0..=14765.).contains(&z) {
            return y;
        }
        for run in &self.walks.rows {
            if x >= run[0][0]
                && x <= run[run.len() - 1][0]
                && let Some([_, h, n, s]) = at(run, x)
                && (n - 0.2..=s + 0.2).contains(&z)
            {
                return y.min(h - 0.35);
            }
        }
        for lot in &self.walks.lots {
            for &[w, e, n, s, h] in &lot.cuts {
                if (w..=e).contains(&x) && (n..=s).contains(&z) {
                    y = y.min(h);
                }
            }
        }
        for corner in &self.walks.corners {
            let [w, e, n, s, h] = corner.cut;
            if (w..=e).contains(&x) && (n..=s).contains(&z) {
                y = y.min(h);
            }
        }
        y
    }

    pub(super) fn install(
        self,
        catalog: &mut Catalog,
        groups: InteractionGroups,
        pavement: u128,
    ) -> Result<()> {
        let Rainbow {
            street,
            mut deck,
            mut soil,
            ..
        } = self.rainbow;
        // Only remove the south walk inside the four new side streets.
        // The shore mesh owns the asphalt between the tapered ends.
        let cuts: StreetOpenings = serde_json::from_str(include_str!("../../ibPalmOpenings.json"))
            .map_err(|_| "invalid Palm openings")?;
        if cuts.remove.windows(2).any(|pair| pair[0] >= pair[1])
            || cuts.remove.last().is_none_or(|&i| i >= deck.len()) || cuts.walk.is_empty()
        {
            return Err("invalid Palm walk replacement".into());
        }
        for index in cuts.remove.into_iter().rev() {
            deck.remove(index);
        }
        deck.extend(cuts.walk);
        catalog.add_deck(&street, groups, pavement)?;
        // A turning apron fills only the wedge outside the old pavement.
        // Keep the finished turn out of the road-spawn and service index.
        let mut aprons = Faces::new();
        for corner in self.walks.corners {
            for (i, pair) in corner.arc.windows(2).enumerate() {
                let [x, y, z, u, h, v] = pair[0];
                let [a, b, c, d, e, f] = pair[1];
                let mut origin = corner.origin;
                if i == 0
                    && let Some(seam) = corner.seam
                {
                    aprons.push([origin, seam, [a, b, c]]);
                    origin = seam;
                }
                aprons.push([origin, [x, y, z], [a, b, c]]);
                quad(&mut deck, [x, y, z], [u, h, v], [d, e, f], [a, b, c]);
            }
        }
        // An offset side street includes its approach and the lowered
        // crossing. Keep the raised walk and parcel drives off pavement.
        // Use the actual run and both tangent stations, never the opposite
        // curb at the same X. Emit each panel exactly once.
        for (index, run) in self.walks.rows.iter().enumerate() {
            for panel in run.windows(2) {
                let paved = self.walks.lots.iter().any(|lot| {
                    lot.crossing == Some(index)
                        && panel[0][0] >= lot.cuts[0][0]
                        && panel[1][0] <= lot.cuts.last().unwrap()[1]
                });
                let faces = if paved { &mut aprons } else { &mut deck };
                ribbon(faces, panel, |[x, y, n, s]| [[x, y, n], [x, y, s]]);
            }
        }
        for lot in self.walks.lots {
            let faces = if lot.crossing.is_some() { &mut aprons } else { &mut deck };
            faces.extend(lot.deck);
        }
        // The connector walks and the two Donax driveway gaps use the
        // same diagonal and graded edge pairs as the active street mesh.
        for run in self.walks.side.runs.iter().chain(&self.walks.side.caps) {
            ribbon(&mut deck, run, |[x, y, z, a, b, c]| [[x, y, z], [a, b, c]]);
        }
        for corner in self.walks.side.corners {
            ribbon(&mut deck, &corner.arc, |[x, y, z, a, b, c]| {
                [[x, y, z], [a, b, c]]
            });
            for pair in corner.arc.windows(2) {
                let [x, y, z, ..] = pair[0];
                let [a, b, c, ..] = pair[1];
                aprons.push([corner.origin, [x, y, z], [a, b, c]]);
            }
        }
        catalog.add_trail_surface(&aprons, groups, pavement, false)?;
        // The narrow concrete dividers share their edge stations and
        // triangle diagonals with the planted sections on either side.
        for (bed, panels) in self.medians.beds.iter().zip(&self.medians.concrete) {
            for (pair, &concrete) in bed.windows(2).zip(panels) {
                let faces = if concrete { &mut deck } else { &mut soil };
                ribbon(faces, pair, |[x, a, n, b, s]| [[x, a, n], [x, b, s]]);
            }
        }
        // Keep wheels and pedestrians supported without granting a car a
        // road launch, a service stop or the Donax airtime allowance here.
        catalog.add_trail_surface(&deck, groups, Surface::Firm as u128, false)?;
        catalog.add_trail_surface(&soil, groups, Surface::Dirt as u128, false)?;
        Ok(())
    }
}

#[test]
fn regional_palm_walks_page_across_the_seam_without_granting_road_access() {
    use super::super::{FRAME, MixedRing, Scene};
    use crate::weather::pavement::PAVEMENT_TAG;
    use rapier3d::prelude::*;
    use sha2::{Digest, Sha256};

    // One unrelated deck-only cell. The walk, street and bed are installed
    // through the real ten-metre clipper without needing the private survey.
    let mut bytes = b"AVMIX001".to_vec();
    for v in FRAME {
        bytes.extend(v.to_le_bytes());
    }
    for n in [1u32, 0, 489270, 3605170, 2, 3, 1] {
        bytes.extend(n.to_le_bytes());
    }
    for v in [4546f32, 9., 14646., 4546., 9., 14654., 4554., 9., 14646.] {
        bytes.extend(v.to_le_bytes());
    }
    for n in 0..3u32 {
        bytes.extend(n.to_le_bytes());
    }
    let groups = InteractionGroups::all();
    let mut catalog = Catalog::decode_paged(
        &bytes,
        Sha256::digest(&bytes).into(),
        groups,
        Surface::Dirt as u128,
        PAVEMENT_TAG,
    )
    .unwrap();
    let access = Access::load().unwrap();
    let seam = (490760. - FRAME[0]) as f32;
    let mut probes = Vec::new();
    for x in [seam - 0.05, seam + 0.05] {
        for [_, y, n, s] in access.walks.rows.iter().filter_map(|run| at(run, x)) {
            let z = (n + s) * 0.5;
            assert_eq!(access.bank(x, 25., z), y - 0.35);
            assert_eq!(access.bank(x, y - 1., z), y - 1.);
            assert_eq!(access.bank(x, 25., s + 0.5), 25.);
            probes.push(([x, y, z], Surface::Firm as u128));
        }
    }
    assert_eq!(probes.len(), 4);
    // No walk spanning the Saturn junction, and no eastbound walk beyond it.
    assert!(access.walks.rows.iter().all(|run| at(run, 6506.).is_none()));
    let mut east = access.walks.rows.iter().filter_map(|run| at(run, 6700.));
    let [_, _, _, edge] = east.next().unwrap();
    let [_, _, center, ..] = at(&super::plan().stations, 6700.).unwrap();
    assert!(edge < center && east.next().is_none());
    // Probe one apron and landing per actual corner. Install and raycast
    // through the paged map with the same triangles the renderer consumes.
    assert_eq!(access.walks.corners.len(), 47);
    for corner in &access.walks.corners {
        let k = corner.arc.len() / 2;
        let [x, y, z, u, h, v] = corner.arc[k - 1];
        let [a, b, c, d, e, f] = corner.arc[k];
        for (q, r, tag) in [
            (corner.origin, [a, b, c], PAVEMENT_TAG),
            ([u, h, v], [d, e, f], Surface::Firm as u128),
        ] {
            let point = std::array::from_fn(|i| ([x, y, z][i] + q[i] + r[i]) / 3.);
            assert!(access.bank(point[0], 25., point[2]) < point[1] - 0.3);
            probes.push((point, tag));
        }
    }
    // Both sides of each new Coronado junction must tie into the walk.
    // Carol, Calla and Cypress add four corners each. The turn at
    // Alice and three T junctions on Doris add another seven.
    assert_eq!(access.walks.side.corners.len(), 68 + 4 + 4 + 12 + 7);
    assert_eq!(access.walks.lots.len(), 1 + 6);
    for center in [6972.97, 7253.54] {
        let corners = access.walks.side.corners.iter().filter(|corner| {
            let [x, _, z] = corner.origin;
            (x - center).abs() < 11. && (z - 15475.).abs() < 13.
        });
        assert_eq!(corners.clone().count(), 4);
        for corner in corners {
            let k = corner.arc.len() / 2;
            let a = corner.arc[k - 1];
            let b = corner.arc[k];
            let point = std::array::from_fn(|i| (corner.origin[i] + a[i] + b[i]) / 3.);
            probes.push((point, PAVEMENT_TAG));
        }
    }
    for run in access
        .walks
        .side
        .runs
        .iter()
        .chain(&access.walks.side.caps)
        .chain(access.walks.side.corners.iter().map(|c| &c.arc))
    {
        let k = run.len() / 2;
        let [x, y, z, u, h, v] = run[k - 1];
        let [_, _, _, a, b, c] = run[k];
        let point = [(x + u + a) / 3., (y + h + b) / 3., (z + v + c) / 3.];
        probes.push((point, Surface::Firm as u128));
    }
    // The beach and Strand strips must share both corners of their last
    // panel with the corresponding walk, including its curb elevation.
    for join in [4199., 4215.635] {
        let [x, y, n, s] = access
            .walks
            .rows
            .iter()
            .map(|run| run[0])
            .find(|row| row[0] == join)
            .unwrap();
        for z in [n, s] {
            assert!(
                access
                    .rainbow
                    .deck
                    .iter()
                    .flatten()
                    .any(|v| *v == [x, y, z])
            );
        }
    }
    let [x, a, n, b, s] = access.medians.beds.iter().find_map(|bed| at(bed, 5700.)).unwrap();
    probes.push(([x, (a + b) * 0.5, (n + s) * 0.5], Surface::Dirt as u128));
    // One raised strip between the 16th and Saturn crosswalks. Probe
    // every panel, both sides of material changes and every page seam.
    let (bed, panels) = access
        .medians
        .beds
        .iter()
        .zip(&access.medians.concrete)
        .find(|(rows, _)| rows[0][0] <= 5950.5 && rows.last().unwrap()[0] >= 6489.9)
        .expect("continuous Palm divider from 16th to Saturn");
    assert!(bed[0][0] >= 5950. && bed.last().unwrap()[0] <= 6490.6);
    assert!(panels[0] && *panels.last().unwrap() && panels.contains(&false));
    for (pair, &concrete) in bed.windows(2).zip(panels) {
        let west = pair[0][0];
        let east = pair[1][0];
        let tag = if concrete { Surface::Firm } else { Surface::Dirt };
        let mut probe = |x| {
            let [_, a, n, b, s] = at(pair, x).unwrap();
            let [_, crown, ..] = at(&super::west::plan().sections, x).unwrap();
            let y = (a + b) * 0.5;
            assert!(y > crown + 0.09, "divider drops to road grade at {x}");
            probes.push(([x, y, (n + s) * 0.5], tag as u128));
        };
        let inset = ((east - west) * 0.25).min(0.02);
        probe(west + inset);
        probe((west + east) * 0.5);
        probe(east - inset);
        let page = ((f64::from(west) + FRAME[0]) / 10.).ceil() * 10.;
        let seam = (page - FRAME[0]) as f32;
        if west + 0.02 < seam && seam < east - 0.02 {
            probe(seam - 0.02);
            probe(seam + 0.02);
        }
    }
    // Follow each flared landing through its own walk. Preserve the
    // car wash driveway as firm and probe the raised edge independently.
    assert_eq!(access.walks.lots.iter().filter(|l| l.crossing.is_some()).count(), 6);
    for lot in &access.walks.lots {
        let mut material = Surface::Firm as u128;
        if let Some(index) = lot.crossing {
            material = PAVEMENT_TAG;
            let run = &access.walks.rows[index];
            let left = lot.cuts[0][0];
            let right = lot.cuts.last().unwrap()[1];
            for (x, tag) in [((left + right) * 0.5, material), (left - 1., Surface::Firm as u128)] {
                let [_, h, n, s] = at(run, x).unwrap();
                probes.push(([x, h, (n + s) * 0.5], tag));
            }
        }
        for &[a, b, c] in &lot.deck {
            let p = std::array::from_fn(|i| (a[i] + b[i] + c[i]) / 3.);
            probes.push((p, material));
        }
    }
    // Use the actual crowned Palm deck beneath these islands. A missing
    // median alone cannot prove there is drivable pavement in the pocket.
    let sections = &super::west::plan().sections;
    // Westbound to 12th and 10th, eastbound to 11th. Probe the wide
    // end, midpoint and narrow end of each taper, then the queue.
    for (junction, dir, reach, taper) in [
        (5126., -1., 76., 32.),
        (4895., 1., 58.5, 26.),
        (4778., -1., 58.5, 26.),
    ] {
        for (distance, width) in [
            (reach - 0.5, 6.08),
            (reach - taper * 0.5, 3.415),
            (reach - taper, 0.75),
            (24., 0.75),
        ] {
            let x = junction - dir * distance;
            let [_, h, center, .., fall] = at(sections, x).unwrap();
            let [_, a, n, b, s] = access.medians.beds.iter().find_map(|bed| at(bed, x)).unwrap();
            assert!((s - n - width).abs() < 0.02, "divider width at {x}");
            let y = (a + b) * 0.5;
            assert!(y > h + 0.09, "missing raised curb at {x}");
            probes.push(([x, y, (n + s) * 0.5], Surface::Firm as u128));
            if width == 0.75 {
                // The full lane is 3.55 m wide inside the 3.30 m
                // through-lane boundary. Check both wheel tracks.
                for track in [-0.85, 0.85] {
                    let z = center + dir * (3.30 - 3.55 / 2. + track);
                    probes.push(([x, h - (z - center).abs() * fall, z], PAVEMENT_TAG));
                }
            }
        }
    }
    // The ordinary 11th westbound bay and planted returns stay intact.
    for (x, surface) in [
        (4919., Surface::Firm),
        (4955., Surface::Dirt),
        (5208., Surface::Dirt),
        (5420., Surface::Firm),
        (5918., Surface::Firm),
        (5790., Surface::Dirt),
    ] {
        let [_, a, n, b, s] = access
            .medians
            .beds
            .iter()
            .find_map(|bed| at(bed, x))
            .unwrap();
        probes.push(([x, (a + b) * 0.5, (n + s) * 0.5], surface as u128));
    }
    // Probe the beach road and sidewalk, bus turnout, dirt connector and
    // paved bay path. Check each independently of the material below it.
    let r = &access.rainbow;
    for (&[a, b, c], material) in [
        (&r.street[0], PAVEMENT_TAG),
        (r.street.last().unwrap(), PAVEMENT_TAG),
        (&r.deck[0], Surface::Firm as u128),
        (&r.soil[r.dirt_start], Surface::Dirt as u128),
        (r.deck.last().unwrap(), Surface::Firm as u128),
    ] {
        let point = std::array::from_fn(|i| (a[i] + b[i] + c[i]) / 3.);
        probes.push((point, material));
    }
    access.install(&mut catalog, groups, PAVEMENT_TAG).unwrap();
    for &(point, _) in &probes[..4] {
        assert!(catalog.street_stop(point).is_none(), "unexpected street stop near {point:?}");
    }
    // The sidewalk access check above requires an isolated street index.
    // Add the crowned wheel surface only for the contact queries below,
    // clipped as pavement without registering a second road or trail.
    let mut road = Faces::new();
    let block = sections.partition_point(|r| r[0] < 4778.)..sections.partition_point(|r| r[0] > 5220.);
    super::avenue(&mut road, &sections[block], None, &[]);
    catalog.add_trail_surface(&road, groups, PAVEMENT_TAG, false).unwrap();
    let mut ring = MixedRing::new(catalog);
    let mut scene = Scene {
        colliders: &mut ColliderSet::new(),
        bodies: &mut RigidBodySet::new(),
        islands: &mut IslandManager::new(),
        query: &mut QueryPipeline::new(),
    };
    for ([x, y, z], material) in probes {
        let key = (
            ((FRAME[0] + f64::from(x)) / 10.).floor() as i32 * 10,
            ((-FRAME[1] - f64::from(z)) / 10.).ceil() as i32 * 10,
        );
        ring.sync_room(&mut scene, &[key].into(), 4).unwrap();
        let ray = Ray::new(point![x, y + 0.5, z], -Vector::y());
        let (h, t) = scene
            .query
            .cast_ray(
                scene.bodies,
                scene.colliders,
                &ray,
                1.,
                true,
                QueryFilter::only_fixed(),
            )
            .unwrap();
        assert!((t - 0.5).abs() < 0.003, "height mismatch at {x} {z}");
        assert_eq!(scene.colliders[h].user_data, material, "wrong material at {x} {z}");
        assert!(!ring.trail_hit(h));
    }
}
