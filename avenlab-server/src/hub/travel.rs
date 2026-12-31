//! Temporary solo staging state. The walker and parked body remain independent
//! until the driver explicitly calls for delivery and the truck unloads.
use super::*;

pub(crate) const VEHICLES: [&str; 5] = [
    "brz",
    "review-tacoma-baja",
    "review-tacoma-single-cab",
    "review-tacoma-baja-sprint",
    "review-strand-rescue-08",
];
// Solo transport retains its own five-vehicle allowlist. Walking also permits
// mounted riders to step off and reboard the two stock regional motorcycles.
pub(crate) static WALKING_MODELS: std::sync::LazyLock<Vec<&'static str>> =
    std::sync::LazyLock::new(|| VEHICLES.into_iter().chain(crate::vehicle_setup::electra_glide::ids()).collect());

const DURATION: u64 = crate::physics::SIMULATION_HZ as u64 * 10;

pub(crate) struct Stop {
    pub driver: String,
    pub vehicle: String,
    pub body: RigidBodyHandle,
    pub point: String,
    pub drop: [f32; 3],
    pub yaw: f32,
    pub grade: f32,
    pub started: Option<u64>,
}

#[derive(Serialize)]
pub(super) struct Delivery<'a> {
    vehicle: &'a str,
    drop: [f32; 3],
    yaw: f32,
    grade: f32,
    elapsed_ms: u64,
    duration_ms: u64,
}

impl Stop {
    pub(crate) fn nearby(&self, feet: [f32; 3]) -> bool {
        let [x, y, z] = feet;
        (x - self.drop[0]).hypot(z - self.drop[2]) <= 25. && (y - self.drop[1]).abs() < 3.
    }

    // Include the cab's final approach and full tilt-bed sweep, with a
    // standing capsule's clearance beyond both sides of the vehicle.
    pub(crate) fn clear(&self, feet: [f32; 3]) -> bool {
        let dx = feet[0] - self.drop[0];
        let dz = feet[2] - self.drop[2];
        let (s, c) = self.yaw.sin_cos();
        (dx * c - dz * s).abs() > 2.45 || !(-9.45..=17.45).contains(&(dx * s + dz * c))
    }

    pub(crate) fn due(&self, tick: u64) -> bool {
        self.started
            .is_some_and(|t| tick.saturating_sub(t) >= DURATION)
    }

    pub(super) fn frame(&self, tick: u64) -> Option<Delivery<'_>> {
        let elapsed = tick.saturating_sub(self.started?).min(DURATION);
        Some(Delivery {
            vehicle: &self.vehicle,
            drop: self.drop,
            yaw: self.yaw,
            grade: self.grade,
            elapsed_ms: elapsed * 10000 / DURATION,
            duration_ms: 10000,
        })
    }
}

impl Hub {
    pub(crate) fn walker_positions(&self) -> impl Iterator<Item = [f32; 3]> + '_ {
        self.walkers.values().map(|actor| actor.feet.into())
    }

    pub(crate) fn can_travel(&self, id: &str) -> bool {
        self.standing_still(id)
            && self.ready_for_kayak(id)
            && self
                .walkers
                .get(id)
                .is_some_and(|a| a.parkour.is_none() && a.health > 0)
    }

    pub(crate) fn begin_visit(&mut self, stop: Stop, feet: Vector<f32>) {
        self.greetings.clear_actor(&stop.driver);
        let walker = self
            .walkers
            .get_mut(&stop.driver)
            .expect("checked standing walker");
        walker.feet = feet;
        walker.grounded_at = feet;
        walker.checkpoint = feet;
        walker.safe_stand_ticks = 0;
        walker.yaw = (stop.drop[0] - feet.x).atan2(stop.drop[2] - feet.z);
        walker.vertical = 0.;
        walker.fall_ticks = 0;
        walker.speed = 0.;
        walker.motion = Motion::default();
        walker.last_input = None;
        self.visit = Some(stop);
    }
}

pub(crate) fn landing(
    physics: &PhysicsWorld,
    id: &str,
    drop: [f32; 3],
    yaw: f32,
) -> Option<Vector<f32>> {
    let shape = Capsule::new_y(HALF_SEGMENT, RADIUS);
    let (s, c) = yaw.sin_cos();
    for side in [3.2, -3.2, 4.4, -4.4] {
        let top = Point::new(drop[0] + side * c, drop[1] + 0.7, drop[2] - side * s);
        let Some((_, hit)) = physics.query_pipeline.cast_ray_and_get_normal(
            &physics.bodies,
            &physics.colliders,
            &Ray::new(top, -Vector::y()),
            1.4,
            true,
            QueryFilter::only_fixed().exclude_sensors(),
        ) else {
            continue;
        };
        if hit.normal.y < 0.9 || hit.time_of_impact < 0.05 {
            continue;
        }
        let feet = top.coords - Vector::y() * (hit.time_of_impact - 0.035);
        let pose = Isometry::translation(feet.x, feet.y + CENTER, feet.z);
        if fall_damage::checkpoint_safe(physics, id, feet)
            && physics
                .query_pipeline
                .intersection_with_shape(
                    &physics.bodies,
                    &physics.colliders,
                    &pose,
                    &shape,
                    QueryFilter::default().exclude_sensors(),
                )
                .is_none()
        {
            return Some(feet);
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn regional_teleport_foot_stop_is_one_lane_bound_and_expires_on_disconnect() {
        let mut hub = Hub::default();
        hub.place_test_walker("driver", [0., 1., 0.], true);
        let stop = Stop {
            driver: "driver".into(),
            vehicle: "brz".into(),
            body: RigidBodyHandle::invalid(),
            point: "palm-launch".into(),
            drop: [6400., 2., 14650.86],
            yaw: -std::f32::consts::FRAC_PI_2,
            grade: 0.01,
            started: None,
        };
        let feet = [6400., 2., 14654.06];
        assert!(stop.clear(feet) && stop.nearby(feet));
        assert!(!stop.clear([6383., 2., 14651.]));
        assert!(!stop.clear([6409., 2., 14649.]));
        assert!(!stop.nearby([6400., 8., 14654.]));
        assert!(!stop.nearby([6425., 2., 14654.]));
        hub.begin_visit(stop, feet.into());
        assert_eq!(hub.feet("driver"), Some(feet));
        let frame = |hub: &mut Hub, tick| -> serde_json::Value {
            let text = hub.frame(1, tick, |_| true).unwrap();
            serde_json::from_str::<serde_json::Value>(&text).unwrap()["actors"][0].clone()
        };
        assert_eq!(frame(&mut hub, 0)["summon"], true);
        hub.visit.as_mut().unwrap().started = Some(100);
        let active = frame(&mut hub, 400);
        assert!(active.get("summon").is_none());
        assert_eq!(active["delivery"]["elapsed_ms"], 5000);
        assert_eq!(active["delivery"]["duration_ms"], 10000);
        assert!(!hub.visit.as_ref().unwrap().due(699));
        assert!(hub.visit.as_ref().unwrap().due(700));
        hub.suspend("driver");
        assert!(hub.visit.is_none());
        assert!(frame(&mut hub, 701).get("delivery").is_none());
    }
}
