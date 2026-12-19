//! Traveling fronts and a cyclone on the simulation clock, shared with the browser.
use rapier3d::prelude::*;
use std::sync::LazyLock;

pub(crate) mod debris;
pub(crate) mod episode;
pub(crate) mod escape;
#[cfg(test)]
pub(crate) mod tornado_drive;
#[cfg(test)]
mod hurricane_drive;
mod regional;
pub(crate) mod pavement;
pub(crate) mod terrain;
mod route;
pub(crate) use route::TornadoRoute;

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct Cycle {
    phase_seconds: f64,
    transition_seconds: f64,
    front: Front,
    cyclone: Cyclone,
    tornado: Tornado,
    regions: Vec<regional::Region>,
    phases: [Phase; 4],
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct Front {
    x: f64,
    z: f64,
    speed_mps: f64,
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct Cyclone {
    cycles: u32,
    pass_seconds: f64,
    before_seconds: f64,
    after_seconds: f64,
    fade_seconds: f64,
    x: f64,
    z: f64,
    vx: f64,
    vz: f64,
    eye_radius: f64,
    wall_radius: f64,
    outer_wall_radius: f64,
    outer_radius: f64,
    eye_wind_mps: f32,
    wall_wind_mps: f32,
    eye_swell: f32,
    wall_swell: f32,
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct Tornado {
    start_seconds: f64,
    lead_seconds: f64,
    crossing_seconds: f64,
    lift_seconds: f64,
    from_x: f32,
    to_x: f32,
    z: f32,
    radius: f32,
    wind_mps: f32,
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct Phase {
    rain: f32,
    swell: f32,
    wind_mps: f32,
}

static CYCLE: LazyLock<Cycle> = LazyLock::new(|| {
    serde_json::from_str(include_str!("assets/weather-cycle.json")).expect("invalid weather cycle")
});

#[derive(Clone, Copy)]
pub(crate) struct Weather {
    pub rain: f32,
    pub swell: f32,
    pub swell_rate: f32,
    storm: f32,
    wind_mps: f32,
}

fn local_time(seconds: f64, x: f32, z: f32) -> f64 {
    let f = &CYCLE.front;
    seconds - (x as f64 * f.x + z as f64 * f.z) / f.speed_mps
}

fn conditions(seconds: f64) -> Weather {
    let cycle = &*CYCLE;
    let duration = cycle.phase_seconds;
    let count = cycle.phases.len();
    let t = seconds.rem_euclid(duration * count as f64);
    let i = ((t / duration) as usize).min(count - 1);
    let a = &cycle.phases[i];
    let b = &cycle.phases[(i + 1) % count];
    let u = (1.0 - ((i + 1) as f64 * duration - t) / cycle.transition_seconds).clamp(0., 1.) as f32;
    let blend = u * u * (3. - 2. * u);
    Weather {
        rain: a.rain + (b.rain - a.rain) * blend,
        swell: a.swell + (b.swell - a.swell) * blend,
        swell_rate: (b.swell - a.swell) * 6. * u * (1. - u) / cycle.transition_seconds as f32,
        wind_mps: a.wind_mps + (b.wind_mps - a.wind_mps) * blend,
        storm: match i {
            1 => blend,
            2 => 1. - blend,
            _ => 0.,
        },
    }
}

struct CycloneSample {
    influence: f32,
    influence_rate: f32,
    wall: f32,
    wall_rate: f32,
    tangent: Vector<f32>,
}

// Smoothstep and its time derivative at a fixed world position. Hulls need
// the vertical velocity from both the moving eyewall and the storm fading.
fn ramp(start: f64, end: f64, value: f64, rate: f64) -> (f32, f32) {
    let u = ((value - start) / (end - start)).clamp(0., 1.);
    let slope = 6. * u * (1. - u) / (end - start);
    ((u * u * (3. - 2. * u)) as f32, (slope * rate) as f32)
}

/// Local pass direction at an exposed mount. The common warning and refuge
/// use the Barrio road, while the eyewall reaches inland blocks later.
pub(crate) fn approaching_eyewall(seconds: f64, x: f32, z: f32) -> Option<bool> {
    let c = &CYCLE.cyclone;
    let period = CYCLE.phase_seconds * CYCLE.phases.len() as f64 * c.cycles as f64;
    let t = seconds.rem_euclid(period) - c.pass_seconds;
    let dx = f64::from(x) - c.x - c.vx * t;
    let dz = f64::from(z) - c.z - c.vz * t;
    let r = dx.hypot(dz);
    if t <= -c.before_seconds || t >= c.after_seconds || r < c.eye_radius || r > c.outer_wall_radius {
        return None;
    }
    Some(dx*c.vx + dz*c.vz > 0.)
}

fn cyclone_at(seconds: f64, x: f32, z: f32) -> Option<CycloneSample> {
    let c = &CYCLE.cyclone;
    let period = CYCLE.phase_seconds * CYCLE.phases.len() as f64 * c.cycles as f64;
    let t = seconds.rem_euclid(period) - c.pass_seconds;
    if t <= -c.before_seconds || t >= c.after_seconds {
        return None;
    }
    let dx = x as f64 - (c.x + c.vx * t);
    let dz = z as f64 - (c.z + c.vz * t);
    let r = (dx * dx + dz * dz).sqrt();
    if r >= c.outer_radius {
        return None;
    }
    let (rise, rise_rate) = ramp(-c.before_seconds, c.fade_seconds - c.before_seconds, t, 1.);
    let (fade, fade_rate) = ramp(c.after_seconds - c.fade_seconds, c.after_seconds, t, 1.);
    let life = rise * (1. - fade);
    let life_rate = rise_rate * (1. - fade) - rise * fade_rate;
    // Both radial ramps are flat inside the eye, including at r = 0.
    let inv_r = 1. / r.max(1.);
    let radial_rate = -(dx * c.vx + dz * c.vz) * inv_r;
    let (edge, edge_rate) = ramp(c.outer_wall_radius, c.outer_radius, r, radial_rate);
    let (wall, wall_rate) = ramp(c.eye_radius, c.wall_radius, r, radial_rate);
    Some(CycloneSample {
        influence: life * (1. - edge),
        influence_rate: life_rate * (1. - edge) - life * edge_rate,
        wall,
        wall_rate,
        tangent: vector![(-dz * inv_r) as f32, 0., (dx * inv_r) as f32],
    })
}

pub(crate) fn at(seconds: f64, x: f32, z: f32) -> Weather {
    let mut w = conditions(local_time(seconds, x, z));
    if let Some(region) = regional::sample(seconds, x, z) {
        let delta = region.track.swell - w.swell;
        w.rain += (region.track.rain - w.rain) * region.influence;
        w.swell_rate = w.swell_rate * (1. - region.influence) + delta * region.rate;
        w.swell += delta * region.influence;
    } else if let Some(s) = cyclone_at(seconds, x, z) {
        let c = &CYCLE.cyclone;
        let span = c.wall_swell - c.eye_swell;
        let swell_delta = c.eye_swell + span * s.wall - w.swell;
        w.rain += (s.wall - w.rain) * s.influence;
        w.swell_rate +=
            (span * s.wall_rate - w.swell_rate) * s.influence + swell_delta * s.influence_rate;
        w.swell += swell_delta * s.influence;
    }
    w
}

// Sample rain history at the road, even if the vehicle has just arrived.
pub(crate) fn road_wetness(seconds: f64, x: f32, z: f32) -> f32 {
    (at(seconds, x, z).rain + at(seconds - 10., x, z).rain + at(seconds - 20., x, z).rain) / 3.
}

// Mirrors weather.ts. The slow change of heading takes five weather cycles.
pub(crate) fn wind(seconds: f64, x: f32, z: f32) -> Vector<f32> {
    let t = local_time(seconds, x, z);
    let w = conditions(t);
    let f = &CYCLE.front;
    let period = CYCLE.phases.len() as f64 * CYCLE.phase_seconds;
    let phase = t.rem_euclid(period) * std::f64::consts::TAU / period;
    let slow = t.rem_euclid(5. * period) * std::f64::consts::TAU / (5. * period);
    let across = (z as f64 * f.x - x as f64 * f.z) * 0.003;
    let gust = 0.5 + 0.3 * (phase * 31. + across).sin() + 0.2 * (phase * 17. - across).sin();
    let angle = f.z.atan2(f.x)
        + 1.18 * (phase * 2. + across * 0.25).sin()
        + 0.32 * (phase * 7. + across).sin()
        + 0.24 * w.storm as f64 * (phase * 23. + across).sin()
        + 0.55 * slow.sin();
    let speed = w.wind_mps * (1. + 0.55 * w.storm * gust as f32);
    let (sin, cos) = angle.sin_cos();
    let air = vector![cos as f32 * speed, 0., sin as f32 * speed];
    if let Some(region) = regional::sample(seconds, x, z) {
        let target = vector![region.track.wind_x, 0., region.track.wind_z];
        air + (target - air) * region.influence
    } else if let Some(s) = cyclone_at(seconds, x, z) {
        let c = &CYCLE.cyclone;
        let eye = Vector::x() * c.eye_wind_mps;
        let vortex = eye + (s.tangent * c.wall_wind_mps - eye) * s.wall;
        air + (vortex - air) * s.influence
    } else {
        air
    }
}

/// Check the installed course once when the map is selected. If a regeneration
/// moves either surface or puts a starting pad near the track, skip the event.
pub(crate) fn tornado_site(map: &crate::world::block_colliders::BlockColliderFile) -> bool {
    use crate::world::authored_layout::PartShape;
    use crate::world::block_colliders::MapLayout;
    if map.tornado_route.is_some()
        || map.map_id != "harbor_loop"
        || !matches!(
            map.layout,
            MapLayout::FixedGrid {
                origin: [0, 0],
                size: [1, 1]
            }
        )
    {
        return false;
    }
    let Some(layout) = map.authored_layout.as_ref().filter(|l| !l.repeat) else {
        return false;
    };
    let t = &CYCLE.tornado;
    let strip = |id: &str, piece: &str, x: f32| {
        let Some(o) = layout.objects.iter().find(|o| o.id == id) else {
            return false;
        };
        let [p] = o.parts.as_slice() else {
            return false;
        };
        o.piece == piece
            && o.solid
            && o.yaw == 0.
            && o.position == [x, -0.25, t.z]
            && o.size == [90., 0.25, 20.]
            && p.solid
            && matches!(p.shape, PartShape::Box)
            && p.rise.is_none()
            && p.position == [0., 0.5, 0.]
            && p.size == [1.; 3]
    };
    let pads = &map.team_spawns;
    t.radius > 0.
        && t.radius <= 10.
        && t.from_x >= -334. + t.radius
        && t.to_x <= -154. - t.radius
        && t.from_x < t.to_x
        && strip("south-terrain-sand", "terrain-sand", -289.)
        && strip("south-terrain-mud", "terrain-mud", -199.)
        && pads.red.iter().chain(&pads.blue).all(|pad| {
            let [x, z] = pad.world_xz(map.cell);
            (x - x.clamp(t.from_x, t.to_x)).hypot(z - t.z) > t.radius + 20.
        })
}

pub(crate) struct GroundVortex {
    x: f32,
    y: f32,
    z: f32,
    contact: f32,
}

pub(crate) fn tornado_at(seconds: f64) -> Option<GroundVortex> {
    let t = &CYCLE.tornado;
    TornadoRoute { from: [t.from_x, t.z], to: [t.to_x, t.z], y: 0. }.at(seconds)
}

impl TornadoRoute {
    pub(crate) fn at(&self, seconds: f64) -> Option<GroundVortex> {
        let t = &CYCLE.tornado;
        let period = CYCLE.phase_seconds * CYCLE.phases.len() as f64 * CYCLE.cyclone.cycles as f64;
        let age = seconds.rem_euclid(period) - t.start_seconds - t.lead_seconds;
        if age <= 0. || age >= t.crossing_seconds {
            return None;
        }
        let u = (age / t.crossing_seconds) as f32;
        let x = self.from[0] + (self.to[0] - self.from[0]) * u;
        let z = self.from[1] + (self.to[1] - self.from[1]) * u;
        let contact = ramp(0., 3., age.min(t.crossing_seconds - age), 0.).0;
        Some(GroundVortex { x, y: self.y, z, contact })
    }
}

impl GroundVortex {
    /// The middle of a verified crossing has a short, narrow lifting core.
    /// Fade below bridge height and limit upward speed without pinning a car.
    pub(crate) fn updraft(&self, p: Vector<f32>, vy: f32, mass: f32) -> f32 {
        let t = &CYCLE.tornado;
        let h = p.y - self.y;
        if !(-0.5..3.).contains(&h) || mass < 1. || self.contact < 0.95 { return 0.; }
        let r2 = (p.x - self.x).powi(2) + (p.z - self.z).powi(2);
        let core = (1. - r2 / (t.radius * 0.34).powi(2)).clamp(0., 1.);
        let altitude = ((3. - h) / 1.25).clamp(0., 1.);
        let speed = ((4. - vy) / 2.).clamp(0., 1.);
        (21000. / mass).min(17.) * core * altitude * speed * self.contact
    }

    /// A ground encounter cannot reach cars on another level.
    pub(crate) fn wind_at(&self, air: Vector<f32>, position: Vector<f32>) -> Vector<f32> {
        if (position.y - self.y).abs() > 3. {
            return air;
        }
        self.wind(air, position.x, position.z)
    }

    /// Blend the existing horizontal air velocity, including a quiet center.
    /// The 10 metre falloff ends at the strip boundary, before the paved lane.
    pub(crate) fn wind(&self, air: Vector<f32>, x: f32, z: f32) -> Vector<f32> {
        let t = &CYCLE.tornado;
        let (dx, dz) = (x - self.x, z - self.z);
        let r2 = dx * dx + dz * dz;
        if r2 >= t.radius * t.radius {
            return air;
        }
        let r = r2.sqrt();
        let radius = t.radius as f64;
        let swirl = self.contact * (1. - ramp(radius * 0.5, radius, r as f64, 0.).0);
        let tangent = vector![-dz, 0., dx] * (t.wind_mps / r.max(2.));
        air + (tangent - air) * swirl
    }
}

/// Lateral air load only. The drivetrain and hull already own longitudinal drag.
/// Blend out in light breezes and at parking speed on land. Never add vertical lift.
pub(crate) fn side_force(
    body: &RigidBody,
    wind: Vector<f32>,
    area: f32,
    afloat: bool,
) -> Vector<f32> {
    let axis = body.rotation() * Vector::x();
    let Some(side) = vector![axis.x, 0., axis.z].try_normalize(0.01) else {
        return Vector::zeros();
    };
    let v = body.linvel();
    let speed = v.x.hypot(v.z);
    let moving = if afloat {
        1.
    } else {
        ((speed - 1.) / 5.).clamp(0., 1.)
    };
    let breeze = ((wind.norm() - 2.) / 2.).clamp(0., 1.);
    let air_speed = (wind.x - v.x).hypot(wind.z - v.z);
    let force = 0.5 * 1.225 * area * wind.dot(&side) * air_speed * moving * breeze;
    let limit = body.mass() * if afloat { 0.06 } else { 0.65 };
    side * force.clamp(-limit, limit)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rotation_matches_browser_and_leaves_a_drying_tail() {
        assert_eq!(conditions(0.).rain, 0.);
        assert!((conditions(55.).rain - 0.29).abs() < 1e-5);
        assert!((conditions(115.).swell - 1.425).abs() < 1e-5);
        assert!((conditions(115.).swell_rate - 0.0675).abs() < 1e-5);
        assert_eq!(conditions(140.).rain, 1.);
        assert_eq!(conditions(185.).rain, 0.);
        assert!(road_wetness(185., 0., 0.) > 0.4);
        assert_eq!(road_wetness(202., 0., 0.), 0.);
        assert_eq!(road_wetness(0., 0., 0.), 0.);
        let mut wet = 0;
        for i in 0..2400 {
            let seconds = i as f64 / 10.;
            let w = conditions(seconds);
            wet += usize::from(w.rain > 0.);
            assert!((0.0..=1.0).contains(&w.rain));
            assert!((w.swell - conditions(seconds + 240.).swell).abs() < 1e-5);
            assert!((w.swell - conditions(seconds + 0.1).swell).abs() < 0.011);
        }
        assert!(wet >= 1200);
    }

    #[test]
    fn traveling_front_and_gusts_match_the_browser() {
        // 1,440 m downwind is one minute behind. Every site keeps its rain share.
        assert_eq!(at(140., 1152., 864.).rain, at(80., 0., 0.).rain);
        assert_eq!(at(140., 2304., 1728.).rain, 0.);
        assert_eq!(road_wetness(140., 2304., 1728.), 0.);
        let gust = wind(145., 420., -420.);
        assert!((gust.x + 2.23044).abs() < 0.0001);
        assert!((gust.z - 13.56794).abs() < 0.0001);
        assert!((wind(240.001, 0., 0.) - wind(239.999, 0., 0.)).norm() < 0.01);
        assert!((wind(145., 0., 0.) - wind(385., 0., 0.)).norm() > 0.5);
    }

    #[test]
    fn cyclone_eye_keeps_residual_swell_and_wet_roads_between_opposing_winds() {
        let eye = at(615., -631., -8.);
        assert_eq!(eye.rain, 0.);
        assert!((eye.swell - 1.3).abs() < 1e-5 && eye.swell_rate.abs() < 1e-5);
        assert!((wind(615., -631., -8.) - Vector::x() * 0.8).norm() < 1e-5);
        assert!((0.5..0.6).contains(&road_wetness(615., -631., -8.)));
        for side in [-1., 1.] {
            let x = -631. + side * 250.;
            let w = at(615., x, -8.);
            assert_eq!(w.rain, 1.);
            assert!((w.swell - 1.65).abs() < 1e-5);
            assert!((wind(615., x, -8.) - Vector::z() * (side * 20.)).norm() < 1e-5);
        }
        // Halfway up the wall and halfway back to the ordinary front.
        assert!((at(615., -461., -8.).rain - 0.5).abs() < 1e-5);
        assert!((wind(615., -461., -8.) - vector![0.4, 0., 10.]).norm() < 1e-5);
        let edge = vector![-2.14396, 0., 16.53242];
        for t in [-585., 615., 1815.] {
            assert!((wind(t, -161., -8.) - edge).norm() < 1e-4);
        }
        assert_eq!(at(630., -368.5, 29.5).rain, 0.);
        assert_eq!(at(630., -631., -8.).rain, 1.);
    }

    #[test]
    fn moving_wall_and_fades_match_the_swell_velocity_seen_by_boats() {
        // Include formation and dissipation, as well as an off-axis crossing.
        for (x, z) in [(-1506., -133.), (-631., -8.), (-631., 153.), (856.5, 204.5)] {
            for i in 0..=640 {
                let t = 552. + i as f64 * 0.25;
                let sample = at(t, x, z);
                let rate = (at(t + 0.005, x, z).swell - at(t - 0.005, x, z).swell) / 0.01;
                assert!(
                    (rate - sample.swell_rate).abs() < 0.0003,
                    "t={t}, x={x}, z={z}"
                );
                assert!((1.0..=1.65).contains(&sample.swell));
                assert!((0.0..=1.0).contains(&sample.rain));
                assert!(wind(t, x, z).norm() <= 20.00001);
            }
        }
    }

    #[test]
    fn tornado_has_opposite_ground_winds_and_leaves_the_detour_clear() {
        let z = CYCLE.tornado.z;
        let air = vector![1., 0., 2.];
        for seconds in [982., 994., 1034., 1042.] {
            assert!(tornado_at(seconds).is_none());
        }
        // Halfway through touchdown the two winds blend equally.
        let entry = tornado_at(995.5).unwrap();
        assert!((entry.contact - 0.5).abs() < 1e-6);
        assert_eq!(entry.wind(air, entry.x + 4., z), vector![0.5, 0., 10.]);
        for seconds in [-186., 1014., 2214.] {
            let funnel = tornado_at(seconds).unwrap();
            assert_eq!(funnel.x, -242.);
            assert_eq!(funnel.wind(air, -242., z), Vector::zeros());
            assert_eq!(funnel.wind(air, -246., z), -Vector::z() * 18.);
            assert_eq!(funnel.wind(air, -238., z), Vector::z() * 18.);
            assert_eq!(funnel.wind(air, -234.5, z), vector![0.5, 0., 10.]);
            assert_eq!(funnel.wind(air, -232., z), air);
        }
        for i in 1..400 {
            let funnel = tornado_at(994. + i as f64 / 10.).unwrap();
            // Nearest point of the entire parallel lane, garage and spawn pads.
            for (x, pz) in [(funnel.x, z - 10.), (-356., -307.), (-374., -266.)] {
                assert_eq!(funnel.wind(air, x, pz), air);
            }
        }
        let mut body = RigidBodyBuilder::dynamic().additional_mass(1200.).build();
        body.recompute_mass_properties_from_colliders(&ColliderSet::new());
        let gust = tornado_at(1014.).unwrap().wind(air, -242., z - 4.);
        assert_eq!(side_force(&body, gust, 6., false), Vector::zeros());
        body.set_linvel(Vector::z() * 30., true);
        let force = side_force(&body, gust, 6., false);
        assert_eq!(force, Vector::x() * (0.65 * body.mass()));
    }

    #[test]
    fn crosswind_is_lateral_bounded_and_does_not_slide_parked_cars() {
        let mut body = RigidBodyBuilder::dynamic().additional_mass(1200.).build();
        body.recompute_mass_properties_from_colliders(&ColliderSet::new());
        let gust = Vector::x() * 12.;
        assert_eq!(side_force(&body, gust, 6., false), Vector::zeros());
        assert!(side_force(&body, gust, 6., true).x > 0.);
        body.set_linvel(Vector::z() * 20., true);
        let load = side_force(&body, gust, 6., false);
        assert!(load.x > 50. && load.y == 0. && load.z == 0.);
        assert_eq!(load, -side_force(&body, -gust, 6., false));
        assert_eq!(
            side_force(&body, Vector::z() * 14., 6., false),
            Vector::zeros()
        );
        assert!(side_force(&body, gust * 20., 6., false).norm() <= body.mass() * 0.65);
        let wall = wind(615., -631., 242.);
        assert!(side_force(&body, wall, 300., true).norm() <= body.mass() * 0.06);
    }
}

// Dispatch only once the visible funnel has lifted. The Harbor strip borders
// the avenue. Editor routes only guarantee clear space on the strip itself.
pub(crate) fn recovery_site(seconds: f64, route: Option<TornadoRoute>) -> Option<(f64, [f32; 3], f32)> {
    let t = &CYCLE.tornado;
    let period = CYCLE.phase_seconds * CYCLE.phases.len() as f64 * CYCLE.cyclone.cycles as f64;
    let age = seconds.rem_euclid(period) - t.start_seconds - t.lead_seconds
        - t.crossing_seconds - t.lift_seconds;
    if !(0.0..150.).contains(&age) { return None; }
    let Some(r) = route else { return Some((age, [-244., 0., -262.6], 0.)); };
    let angle = (r.from[1] - r.to[1]).atan2(r.to[0] - r.from[0]);
    Some((age, [(r.from[0]+r.to[0])*0.5 + 5.*angle.sin(), r.y,
        (r.from[1]+r.to[1])*0.5 + 5.*angle.cos()], angle))
}
