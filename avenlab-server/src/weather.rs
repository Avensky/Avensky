//! World conditions are a pure function of completed simulation time. Joining,
//! reconnecting or swapping maps needs no new client clock or random seed.
use std::sync::LazyLock;

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct Cycle {
    phase_seconds: f64,
    transition_seconds: f64,
    phases: [Phase; 4],
}

#[derive(serde::Deserialize)]
struct Phase {
    rain: f32,
    swell: f32,
}

static CYCLE: LazyLock<Cycle> = LazyLock::new(|| {
    serde_json::from_str(include_str!("assets/weather-cycle.json")).expect("invalid weather cycle")
});

#[derive(Clone, Copy)]
pub(crate) struct Weather {
    pub rain: f32,
    pub swell: f32,
    pub swell_rate: f32,
}

pub(crate) fn conditions(seconds: f64) -> Weather {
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
    }
}

// A short rain history gives roads time to soak and drain. A replay can seek
// directly to any tick without simulating the preceding weather.
pub(crate) fn road_wetness(seconds: f64) -> f32 {
    (conditions(seconds).rain + conditions(seconds - 10.).rain + conditions(seconds - 20.).rain)
        / 3.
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
        assert!(road_wetness(185.) > 0.4);
        assert_eq!(road_wetness(202.), 0.);
        assert_eq!(road_wetness(0.), 0.);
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
}
