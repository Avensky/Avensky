//! Dry ground between approved at-grade test streets. Both consumers use
//! centimetres relative to sea level, east-positive X and south-positive Z.
use super::{Catalog, Deserialize, InteractionGroups, Result};

#[derive(Deserialize)]
struct Ground {
    patches: [Patch; 2],
}

#[derive(Deserialize)]
struct Patch {
    x: f64,
    z: f64,
    step: usize,
    rows: Vec<Vec<i16>>,
}

impl Patch {
    fn quads(&self) -> impl Iterator<Item = [[f32; 3]; 4]> + '_ {
        self.rows.windows(2).enumerate().flat_map(move |(j, pair)| {
            let point = move |i: usize, r: usize, h: i16| {
                [
                    (self.x + (i * self.step) as f64) as f32,
                    f32::from(h) / 100.,
                    (self.z + (r * self.step) as f64) as f32,
                ]
            };
            pair[0].windows(2).zip(pair[1].windows(2)).enumerate()
                .filter_map(move |(i, (north, south))| {
                    if north.contains(&i16::MIN) || south.contains(&i16::MIN) {
                        return None;
                    }
                    Some([
                        point(i, j, north[0]),
                        point(i, j+1, south[0]),
                        point(i+1, j, north[1]),
                        point(i+1, j+1, south[1]),
                    ])
                })
        })
    }
}

fn plan() -> Result<Ground> {
    let ground: Ground = serde_json::from_str(include_str!("../streetGround.json"))
        .map_err(|_| "invalid street ground")?;
    for (p, (x,z,step,w,d)) in ground.patches.iter().zip([
        (2756,1555,5,71,41), (4236,14195,10,285,139),
    ]) {
        if (p.x - (f64::from(x) - 0.3651178514)).abs() > 0.00001
            || (p.z - (f64::from(z) + 0.3866035114)).abs() > 0.00001
            || p.step != step || p.rows.len() != d || p.rows.iter().any(|r| r.len() != w)
        {
            return Err("street ground bounds".into());
        }
    }
    Ok(ground)
}

pub(super) fn install(catalog: &mut Catalog, groups: InteractionGroups) -> Result<()> {
    let ground = plan()?;
    let quads = ground.patches.iter().flat_map(Patch::quads);
    catalog.add_street_ground(quads, groups, crate::loose_surface::Surface::Dirt as u128)
        .map_err(str::to_owned)
}

#[test]
fn regional_street_ground_follows_dry_blocks_and_excludes_overpasses() {
    let [logan, ib] = plan().unwrap().patches;
    assert_eq!(logan.quads().count(), 2800);
    assert_eq!(ib.quads().count(), 25575);
    let covered = |patch: &Patch, x: f32, z: f32| {
        patch.quads().any(|[a,_,_,b]| a[0]<=x && x<b[0] && a[2]<=z && z<b[2])
    };
    for z in 1635..=1690 {
        assert!(covered(&logan,2980.31,z as f32));
    }
    for x in (4546..=6566).step_by(5) {
        for z in [14660.,14750.,14824.,15050.,15460.] {
            assert!(covered(&ib,x as f32,z));
        }
    }
    for (x,z) in [(3980.,14654.),(4900.,14380.),(7000.,14670.),(7450.,15470.),(6000.,13416.)] {
        assert!(!covered(&ib,x,z));
    }
}
