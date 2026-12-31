//! Extra grip loss only on the same exposed top slabs as WetPavement.tsx.
//! Tag the child collider, leaving the layout ID on its parent intact.
use crate::world::block_colliders::BlockColliderFile;

pub(crate) const PAVEMENT_TAG: u128 = 3;

#[derive(Clone, Copy)]
pub(crate) struct Runoff {
    origin: [f32; 3],
    width: f32,
    sin: f32,
    cos: f32,
}

impl Runoff {
    pub(crate) fn from_map(map: &BlockColliderFile) -> Option<Self> {
        let layout = map.authored_layout.as_ref().filter(|l| !l.repeat)?;
        let fall = layout
            .objects
            .iter()
            .find(|o| o.piece == "excavated-waterfall" && o.id == "overlook-cascade")?;
        let [i, j] = map.authored_anchor();
        let [x, y, z] = fall.position;
        let (sin, cos) = fall.yaw.to_radians().sin_cos();
        Some(Self {
            origin: [x + i as f32 * map.cell[0], y, z + j as f32 * map.cell[1]],
            width: fall.size[0],
            sin,
            cos,
        })
    }

    pub(crate) fn near(&self, x: f32, z: f32) -> bool {
        (x - self.origin[0]).abs() < 40. && (z - self.origin[2]).abs() < 40.
    }

    fn depth(&self, [x, y, z]: [f32; 3]) -> f32 {
        let [ox, oy, oz] = self.origin;
        if !self.near(x, z) {
            return 0.;
        }
        let along = (x - ox) * self.sin + (z - oz) * self.cos;
        let across = (x - ox) * self.cos - (z - oz) * self.sin;
        let band = (across + 0.48 * (along * 0.45).sin()).abs() / (self.width * 0.5).max(0.1);
        smooth(-0.4, 0.6, along)
            * (1. - smooth(22., 32., along))
            * (1. - smooth(0.55, 1., band))
            * (1. - smooth(0.2, 0.8, (y - oy).abs()))
    }
}

fn smooth(a: f32, b: f32, x: f32) -> f32 {
    let t = ((x - a) / (b - a)).clamp(0., 1.);
    t * t * (3. - 2. * t)
}

// Keep the world-space depressions in phase with the road material. A steep
// grade sheds standing water. Flowing spring water also persists in clear air.
fn pool(x: f32, z: f32, wet: f32, grade: f32) -> f32 {
    if wet <= 0.01 || grade >= 0.085 {
        return 0.;
    }
    let u = x + 0.31 * (z * 1.74).sin() + 0.075 * (z * 5.6 + x * 0.68).sin();
    let v = z + 0.31 * (x * 1.74).sin() + 0.075 * (x * 5.6 + z * 0.68).sin();
    let hollow = 0.59 * (u * 1.83 + v * 0.51).sin() * (v * 1.31).cos()
        + 0.26 * (-u * 0.72 + v * 2.82).sin()
        + 0.22 * (u * 4.3 + v * 3.8).cos()
        + 0.105 * (x * 8.3 - z * 9.7).sin()
        + 0.064 * (v * 19. + u * 8.).cos();
    wet * smooth(0.81, 0.93, hollow + wet * 0.60) * (1. - smooth(0.012, 0.085, grade))
}

pub(crate) fn depth(runoff: Option<Runoff>, hit: [f32; 3], grade: f32, wet: f32) -> f32 {
    let stream = runoff.map_or(0., |fall| fall.depth(hit));
    pool(hit[0], hit[2], wet, grade).max(stream)
}

// Fraction of contact support lost to a water film. Fast buildup in deep
// water, slower drainage on exit. Keep the suspension load itself intact.
pub(crate) fn lift(previous: f32, depth: f32, speed: f32, load_ratio: f32, dt: f32) -> f32 {
    if previous == 0. && depth < 0.35 {
        return 0.;
    }
    let onset = 22. * load_ratio.clamp(0.65, 1.45).sqrt();
    let target = 0.38 * smooth(0.35, 0.95, depth) * smooth(onset, onset + 13., speed.abs());
    let tau = if target > previous { 0.055 } else { 0.12 };
    let value = previous + (target - previous) * (1. - (-dt / tau).exp());
    if value < 0.0001 { 0. } else { value }
}

pub(crate) fn loss(depth: f32, speed: f32) -> f32 {
    depth * (0.04 + 0.19 * smooth(5., 32., speed.abs()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn water_film_builds_with_speed_and_recovers_between_puddles() {
        let step = |v, load| lift(0., 1., v, load, 1. / 60.);
        assert_eq!(step(18., 1.), 0.);
        assert!(step(28., 0.8) > step(28., 1.2));
        assert_eq!(step(-32., 1.), step(32., 1.));
        let mut film = 0.;
        for _ in 0..12 {
            film = lift(film, 1., 38., 1., 1. / 60.);
        }
        assert!((0.36..=0.38).contains(&film));
        assert!(lift(film, 0., 38., 1., 1. / 60.) > 0.);
        for _ in 0..65 {
            film = lift(film, 0., 38., 1., 1. / 60.);
        }
        assert_eq!(film, 0.);
    }

    #[test]
    fn spring_crosses_the_overlook_but_not_the_tunnel_or_adjacent_lane() {
        let map: BlockColliderFile =
            serde_json::from_str(include_str!("../assets/blocks/harbor_loop_colliders.json"))
                .unwrap();
        let fall = Runoff::from_map(&map).unwrap();
        let crossing = [-610., 21., -7.];
        assert!(loss(depth(Some(fall), crossing, 0., 0.), 32.) > 0.22);
        assert!(loss(depth(Some(fall), crossing, 0., 0.), 3.) < 0.05);
        for point in [
            [-610., 0., -7.],
            [-610., 21., 0.],
            [-595., 21., -7.],
            [-640., 21., -7.],
        ] {
            assert_eq!(depth(Some(fall), point, 0., 0.), 0.);
        }
        assert_eq!(depth(None, crossing, 0., 0.), 0.);
    }

    #[test]
    fn rain_pools_on_flat_ground_then_drains_and_dries() {
        // Same depression and dry edge as the browser shader.
        assert!(pool(0., 0., 1., 0.) > 0.);
        assert_eq!(pool(0., 0., 0., 0.), 0.);
        assert_eq!(pool(0., 0., 1., 0.09), 0.);
        assert!(loss(depth(None, [0.; 3], 0., 1.), -35.) <= 0.23);
    }
}
