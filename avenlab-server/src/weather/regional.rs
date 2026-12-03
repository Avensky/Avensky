//! Finite storm tracks shared with browser rain, sky and water. Sample the
//! current world position directly so joining or teleporting needs no replay.
use super::{ramp, CYCLE};

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Region {
    peak_seconds: f64,
    half_seconds: f64,
    fade_seconds: f64,
    x: f64,
    z: f64,
    vx: f64,
    vz: f64,
    radius_x: f64,
    radius_z: f64,
    satellite: Option<Satellite>,
    pub(super) rain: f32,
    pub(super) swell: f32,
    pub(super) wind_x: f32,
    pub(super) wind_z: f32,
}

#[derive(serde::Deserialize)]
struct Satellite {
    x: f64,
    z: f64,
    scale: f64,
}

pub(super) struct Sample {
    pub(super) track: &'static Region,
    pub(super) influence: f32,
    pub(super) rate: f32,
}

pub(super) fn sample(seconds: f64, x: f32, z: f32) -> Option<Sample> {
    let period = CYCLE.phase_seconds * CYCLE.phases.len() as f64 * CYCLE.cyclone.cycles as f64;
    let now = seconds.rem_euclid(period);
    let track = CYCLE
        .regions
        .iter()
        .find(|r| (now - r.peak_seconds).abs() < r.half_seconds)?;
    let age = now - track.peak_seconds;
    let u = (x as f64 - track.x - age * track.vx) / track.radius_x;
    let v = (z as f64 - track.z - age * track.vz) / track.radius_z;
    // Differentiate the squared elliptical distance at a fixed point.
    // The satellite drifts with the parent and has a smaller footprint.
    let distance = |a: f64, b: f64, scale: f64| {
        let r2 = (a * a + b * b) / (scale * scale);
        let rate =
            -2. * (a * track.vx / track.radius_x + b * track.vz / track.radius_z) / (scale * scale);
        (r2, rate)
    };
    let mut nearest = distance(u, v, 1.);
    if let Some(spot) = &track.satellite {
        let child = distance(u - spot.x, v - spot.z, spot.scale);
        if child.0 < nearest.0 {
            nearest = child;
        }
    }
    if nearest.0 >= 1. {
        return None;
    }
    let (rim, rim_rate) = ramp(0.25, 1., nearest.0, nearest.1);
    let (fade, fade_rate) = ramp(
        track.half_seconds - track.fade_seconds,
        track.half_seconds,
        age.abs(),
        age.signum(),
    );
    Some(Sample {
        track,
        influence: (1. - rim) * (1. - fade),
        rate: -rim_rate * (1. - fade) - fade_rate * (1. - rim),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::weather::{at, road_wetness, wind};

    #[test]
    fn regional_weather_matches_browser_centers_falloffs_and_drying_roads() {
        // Same replay coordinates as weather-regional.test.mjs. Include the
        // clear side of the squall and the separate inland satellite.
        for (t, x, z, rain, swell, east, south, wet) in [
            (270., -631., -8., 1., 1.55, 15., 5., 0.666665),
            (
                270., -406., -8., 0.623843, 1.343113, 9.056579, 3.596419, 0.207948,
            ),
            (270., -331., -8., 0., 1., -1.081401, 1.039506, 0.),
            (772., -240., -230., 0.84, 1.32, -5., 4., 0.84),
            (
                772., 150., -230., 0.564451, 1.213569, -2.74421, 3.131543, 0.660179,
            ),
            (1080., 420., 245., 1., 1.4, -4., -13., 0.909566),
            (
                1080., 656.25, 245., 0.842014, 1.324769, -1.799249, -9.443867, 0.834427,
            ),
            (1080., -99.75, 417., 1., 1.4, -4., -13., 0.840369),
        ] {
            for seconds in [t - 1200., t, t + 1200.] {
                let w = at(seconds, x, z);
                let air = wind(seconds, x, z);
                assert!((w.rain - rain).abs() < 0.00001 && (w.swell - swell).abs() < 0.00001);
                assert!((air.x - east).abs() < 0.0001 && (air.z - south).abs() < 0.0001);
                assert!((road_wetness(seconds, x, z) - wet).abs() < 0.00001);
            }
        }
    }

    #[test]
    fn moving_patches_and_fading_cells_preserve_wave_velocity() {
        for track in &CYCLE.regions {
            let mut sites = vec![
                (track.x, track.z),
                (track.x + 0.75 * track.radius_x, track.z),
            ];
            if let Some(spot) = &track.satellite {
                sites.push((
                    track.x + spot.x * track.radius_x,
                    track.z + spot.z * track.radius_z,
                ));
            }
            for (x, z) in sites {
                let (x, z) = (x as f32, z as f32);
                for step in -210..=210 {
                    let t = track.peak_seconds + step as f64 * 0.25;
                    let w = at(t, x, z);
                    let slope = (at(t + 0.005, x, z).swell - at(t - 0.005, x, z).swell) / 0.01;
                    assert!((slope - w.swell_rate).abs() < 0.0004, "t={t}, x={x}, z={z}");
                    assert!((0.0..=1.0).contains(&w.rain));
                    assert!((1.0..=1.65).contains(&w.swell));
                    assert!(wind(t, x, z).norm() <= 20.00001);
                }
            }
        }
    }
}
