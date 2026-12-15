//! Horizontal drag on detached municipal fixtures during their first flight.
use rapier3d::prelude::*;

// Only part of the free-stream pressure reaches the recessed service strip.
// These are gameplay limits for the small landing cells, not vehicle tuning.
const EXPOSURE: f32 = 0.09;
const MAX_ACCELERATION: f32 = 4.0;

pub(crate) fn acceleration(
    wind: Vector<f32>,
    velocity: Vector<f32>,
    rotation: &Rotation<f32>,
    [x, y, z]: [f32; 3],
    mass_kg: f32,
) -> Vector<f32> {
    let relative = vector![wind.x - velocity.x, 0., wind.z - velocity.z];
    // Project the tumbling box onto a plane normal to the relative wind.
    // Using the unnormalised vector includes one speed factor and handles calm air.
    let local = rotation.inverse_transform_vector(&relative);
    let area_times_speed = local.x.abs() * y * z + local.y.abs() * x * z + local.z.abs() * x * y;
    let scale = 0.5 * 1.225 * EXPOSURE * area_times_speed / mass_kg;
    (relative * scale).cap_magnitude(MAX_ACCELERATION)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn drag_tracks_relative_air_projected_area_and_mass() {
        let drag = |wind, velocity, yaw, mass| {
            acceleration(
                wind,
                velocity,
                &Rotation::from_axis_angle(&Vector::y_axis(), yaw),
                [2., 1., 0.5],
                mass,
            )
        };
        let z = Vector::z() * 10.;
        let still = Vector::zeros();
        let broad = drag(z, still, 0., 20.);
        assert!(broad.z > 0. && broad.x == 0. && broad.y == 0.);
        assert_eq!(drag(-z, still, 0., 20.), -broad);
        assert_eq!(drag(z, z + Vector::y() * 8., 0., 20.), still);
        assert_eq!(drag(z, z * 2., 0., 20.), -broad);
        assert_eq!(drag(z * 0.5, still, 0., 20.), broad * 0.25);
        assert_eq!(drag(z, still, 0., 40.), broad * 0.5);
        let edge = drag(z, still, std::f32::consts::FRAC_PI_2, 20.);
        assert!((edge.z - broad.z * 0.25).abs() < 1e-5);
        assert!((drag(z * 20., still, 0., 2.).norm() - MAX_ACCELERATION).abs() < 1e-5);
    }
}
