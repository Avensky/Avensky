//! One temporary work zone per admitted crossing, independent of streamed road meshes.
use super::*;

#[derive(Default)]
pub(crate) struct Works {
    pub(crate) site: Option<Site>,
    barrier: Option<RigidBodyHandle>,
    clear_since: Option<f64>,
    finished: bool,
}

#[derive(serde::Serialize, Debug)]
pub(crate) struct Site {
    pub(crate) center: [f32; 3],
    yaw: f32,
    // None during advance warning or while waiting for traffic to clear.
    started: Option<f64>,
    paved: bool,
}

impl PhysicsWorld {
    pub(super) fn clear_storm_works(&mut self) {
        if let Some(handle) = self.works.barrier {
            self.bodies.remove(
                handle,
                &mut self.island_manager,
                &mut self.colliders,
                &mut self.joints,
                &mut self.multibody_joints,
                true,
            );
        }
        self.works = Works::default();
    }

    pub(super) fn service_storm_works(&mut self) {
        let route = self.active_map_definition().and_then(|m| m.tornado_route);
        if !self.land_tornado && route.is_none() {
            return;
        }
        let now = self.simulation_time_s;
        let Some((age, center, yaw)) = crate::weather::recovery_site(now, route) else {
            if self.works.site.is_some() || self.works.finished {
                self.clear_storm_works();
            }
            return;
        };
        if self.works.finished {
            return;
        }
        let site = self.works.site.get_or_insert(Site {
            center,
            yaw,
            started: None,
            paved: self.land_tornado,
        });
        if let Some(start) = site.started {
            if now - start >= 90. {
                self.clear_storm_works();
                self.works.finished = true;
            }
            return;
        }
        // Never rush a job near the end of the window or close around a parked car.
        if age >= 60. {
            self.works.site = None;
            self.works.finished = true;
            return;
        }
        if age < 7. {
            return;
        }
        let [x, y, z] = center;
        let pose = Isometry::new(vector![x, y + 0.6, z], Vector::y() * yaw);
        // Sweep the entire live collider bounds for the next 1.5 seconds.
        // Includes parked cars, new spawns and motion across the whole box.
        let local = pose.inverse();
        let busy = self.bodies.iter().any(|(_, body)| {
            if body.is_fixed() {
                return false;
            }
            let motion = local.rotation * body.linvel() * 1.5;
            body.colliders().iter().any(|h| {
                let c = &self.colliders[*h];
                if c.is_sensor() || !c.is_enabled() {
                    return false;
                }
                let transform = local * body.position() * c.position_wrt_parent().unwrap();
                let bounds = c.shape().compute_aabb(&transform);
                [16., 3., 4.4].into_iter().enumerate().all(|(axis, half)| {
                    bounds.mins[axis] + motion[axis].min(0.) <= half
                        && bounds.maxs[axis] + motion[axis].max(0.) >= -half
                })
            })
        });
        if busy {
            self.works.clear_since = None;
            return;
        }
        if now - *self.works.clear_since.get_or_insert(now) < 3. {
            return;
        }
        let handle = self.bodies.insert(RigidBodyBuilder::fixed().position(pose));
        self.colliders.insert_with_parent(
            ColliderBuilder::cuboid(13., 0.6, 3.2),
            handle,
            &mut self.bodies,
        );
        self.works.barrier = Some(handle);
        site.started = Some(now);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn at(w: &mut PhysicsWorld, t: f64) {
        w.simulation_time_s = t;
        w.service_storm_works();
    }

    #[test]
    fn storm_works_wait_for_traffic_reopen_and_reset() {
        let mut w = PhysicsWorld::new();
        w.select_map("harbor_loop").unwrap();
        at(&mut w, 1041.);
        assert!(w.works.site.is_none());
        at(&mut w, 1042.);
        assert!(w.works.site.as_ref().unwrap().started.is_none());
        let car = w
            .spawn_vehicle_for_player("driver".into(), [-244., 1., -262.6], "brz", "red")
            .unwrap();
        w.bodies[car].set_translation(vector![-244., 1., -262.6], true);
        at(&mut w, 1050.);
        at(&mut w, 1055.);
        assert!(w.works.barrier.is_none());
        w.bodies[car].set_translation(vector![-244., 1., -270.], true);
        // A fast approach must also delay deployment before it enters the box.
        let approach = w.bodies.insert(
            RigidBodyBuilder::dynamic()
                .translation(vector![-290., 1., -262.6])
                .linvel(vector![30., 0., 0.]),
        );
        w.colliders
            .insert_with_parent(ColliderBuilder::ball(1.), approach, &mut w.bodies);
        at(&mut w, 1055.5);
        assert!(w.works.clear_since.is_none());
        w.bodies[approach].set_linvel(Vector::zeros(), true);
        at(&mut w, 1056.);
        at(&mut w, 1059.);
        let h = w.works.barrier.unwrap();
        let aabb = w.colliders[w.bodies[h].colliders()[0]].compute_aabb();
        assert!(aabb.maxs.z < -258.6 && aabb.mins.z > -267.);
        let late = serde_json::to_value(&w.works.site).unwrap();
        assert_eq!(late["started"], 1059.);
        at(&mut w, 1149.);
        assert!(!w.bodies.contains(h));
        at(&mut w, 1150.);
        assert!(w.works.site.is_none());
        at(&mut w, 1201.);
        at(&mut w, 2250.);
        at(&mut w, 2254.);
        let next = w.works.barrier.unwrap();
        w.despawn_vehicle_for_player("driver");
        w.select_map("road_precision").unwrap();
        assert!(!w.bodies.contains(next) && w.works.site.is_none());
        at(&mut w, 2255.);
        assert!(w.works.site.is_none());
    }
}
