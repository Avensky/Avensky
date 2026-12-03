//! A traveling front on the simulation clock, shared by vehicles, hulls and the browser.
use rapier3d::prelude::*;
use std::sync::LazyLock;

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct Cycle {
    phase_seconds: f64,
    transition_seconds: f64,
    front: Front,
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

pub(crate) fn at(seconds: f64, x: f32, z: f32) -> Weather {
    conditions(local_time(seconds, x, z))
}

// Sample rain history at the road, even if the vehicle has just arrived.
pub(crate) fn road_wetness(seconds: f64, x: f32, z: f32) -> f32 {
    let t = local_time(seconds, x, z);
    (conditions(t).rain + conditions(t - 10.).rain + conditions(t - 20.).rain) / 3.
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
    vector![cos as f32 * speed, 0., sin as f32 * speed]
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
    }
}
