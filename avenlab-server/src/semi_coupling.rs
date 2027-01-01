//! Player-owned fifth wheels. A detached van keeps its real body, load and
//! six contact samples until its own tractor returns or leaves the session.
use super::{PhysicsWorld, VehicleConfig, sections, vehicle_collision_groups};
use crate::vehicle_state::Wheel;
use rapier3d::prelude::*;

pub(crate) struct Parked {
    pub(crate) body: RigidBodyHandle,
    pub(crate) wheels: Vec<Wheel>,
    pub(crate) radius: f64,
}

const KG: f32 = 2400.;

#[derive(Clone, Copy)]
pub(crate) enum Load { Front, Center, Rear }

impl Load {
    pub(crate) fn name(self) -> &'static str {
        match self { Self::Front => "front", Self::Center => "center", Self::Rear => "rear" }
    }

    // The bogie and fifth wheel are the supports of the loaded box. Use
    // their actual positions to set the lever arm of the secured freight.
    fn pin_share(self) -> f32 {
        match self { Self::Front => 0.44, Self::Center => 0.27, Self::Rear => 0.10 }
    }

    fn mass(self, c: VehicleConfig, pin: Point<f32>) -> MassProperties {
        let rows = &c.axles.unwrap()[2..];
        let bogie = rows.iter().map(|r| r.share * r.z).sum::<f32>()
            / rows.iter().map(|r| r.share).sum::<f32>();
        let z = bogie + (pin.z - bogie) * self.pin_share();
        // Centred crate stack, 1.8 m wide, 1 m tall and 2.4 m deep.
        let center = point![0., pin.y + 0.6, z];
        let dims = vector![1.8_f32, 1., 2.4];
        let inertia = Vector::repeat(dims.norm_squared()) - dims.component_mul(&dims);
        MassProperties::new(center, KG, inertia * (KG / 12.))
    }

    // Keep damping ratio near the fitted target. Accelerating, cornering and
    // braking still transfer load through Rapier, including the pin reaction.
    pub(crate) fn damping(self, c: &VehicleConfig, index: usize) -> f32 {
        if index < 2 { return 1.; }
        let drive = c.support_share(2);
        let (share, added) = if index < 4 {
            (drive, self.pin_share())
        } else {
            (1. - drive, 1. - self.pin_share())
        };
        let empty = c.mass * (1. - c.pickup.unwrap().empty_front) * share;
        (1. + added * KG / empty).sqrt()
    }
}

// Leave clearance for the fifth wheel to slide out and the unloaded springs
// to extend. The box and lower bogie still block other vehicles.
fn standing_shape(c: VehicleConfig, pin: Point<f32>) -> SharedShape {
    let [w, height, length] = c.chassis_half_extents;
    let y = c.chassis_com_offset[1];
    let part = |bottom: f32, top: f32, front: f32| {
        (Isometry::translation(0., (top + bottom) / 2., (front - length) / 2.),
            SharedShape::cuboid(w, (top - bottom) / 2., (front + length) / 2.))
    };
    SharedShape::compound(vec![
        part(y - height, pin.y + 0.24, pin.z - 1.62),
        part(pin.y + 0.24, y + height, pin.z + 1.68),
    ])
}

impl PhysicsWorld {
    pub(crate) fn semi_body(&self, truck: RigidBodyHandle) -> Option<RigidBodyHandle> {
        self.semis.get(&truck).copied().or_else(|| self.parked_semis.get(&truck).map(|p| p.body))
    }

    pub(crate) fn semi_command(&mut self, player: &str, cmd: &str) -> Result<&'static str, String> {
        let v = self.vehicles.get(player).ok_or("Get into your tractor first.")?;
        let (truck, c) = (v.body, v.config);
        let pin = c.kingpin().ok_or("This truck has no fifth wheel.")?;
        let deck = self.semi_body(truck).ok_or("Trailer unavailable.")?;
        let cab = &self.bodies[truck];
        let van = &self.bodies[deck];
        let attached = self.semis.contains_key(&truck);
        if v.yard_custody || v.carried_by.is_some() || v.delivery_pallet || v.freight.is_some()
            || v.tires.request.is_some() || self.is_defeated(player)
        {
            return Err("Finish the current job or recovery first.".into());
        }
        if v.cockpit.parking_force() < 0.8 || v.throttle.abs() >= 0.05
            || [cab, van].iter().any(|b| b.linvel().norm() >= 0.30 || b.angvel().norm() >= 0.12)
        {
            return Err("Stop, release the throttle and set the parking brake.".into());
        }
        if [cab, van].iter().any(|b| (b.rotation() * Vector::y()).y < 0.992)
            || !self.wheels.get(&truck).is_some_and(|wheels| {
                wheels.len() == if attached { 10 } else { 4 } && wheels.iter().all(|w| w.grounded)
            })
        {
            return Err("Find level ground with all tires supported.".into());
        }
        let relative = van.rotation().inverse() * cab.rotation();
        let fwd = relative * Vector::z();
        let yaw = fwd.x.atan2(fwd.z);
        match cmd {
            "detach" if attached => {
                if yaw.abs() > 6_f32.to_radians() {
                    return Err("Straighten the trailer to within 6°.".into());
                }
                let joint = self.joints.joints_between(truck, deck).next()
                    .map(|(handle, _)| handle).ok_or("Check the fifth-wheel coupling.")?;
                let shell = van.colliders()[0];
                self.joints.remove(joint, true);
                self.semis.remove(&truck);
                let trailer = &mut self.bodies[deck];
                trailer.set_linvel(Vector::zeros(), true);
                trailer.set_angvel(Vector::zeros(), true);
                trailer.reset_forces(true);
                trailer.reset_torques(true);
                trailer.set_body_type(RigidBodyType::KinematicPositionBased, true);
                self.colliders[shell].set_shape(standing_shape(c, pin));
                let mut wheels = self.wheels.get_mut(&truck).unwrap().split_off(4);
                for w in &mut wheels {
                    w.wheel_speed = 0.;
                    w.skid_intensity = 0.;
                    w.tire_contact = None;
                }
                let [x, y, z] = c.chassis_half_extents;
                let radius = f64::from(x.hypot(y).hypot(z) + 0.35);
                self.parked_semis.insert(truck, Parked { body: deck, wheels, radius });
                self.query_pipeline.update(&self.colliders);
                Ok("Trailer parked. Pull forward to clear the pin.")
            }
            "attach" if !attached => {
                let gap = cab.position() * pin - van.position() * pin;
                if gap.x.hypot(gap.z) > 0.45 || gap.y.abs() > 0.25 || yaw.abs() > 8_f32.to_radians() {
                    return Err("Line up within 8° and reverse to within 45 cm of the pin.".into());
                }
                // Seat the stationary tractor under the pin. Keep the trailer
                // exactly where it was parked and preserve the approach yaw.
                let rot = van.rotation() * Rotation::from_axis_angle(&Vector::y_axis(), yaw);
                let origin = (van.position() * pin).coords - rot * pin.coords;
                let target = Isometry::from_parts(Translation::from(origin), rot);
                let [_, (shape, _, _)] = sections(c, pin);
                let shell = van.colliders()[0];
                for (pose, hull) in [
                    (&target, self.colliders[cab.colliders()[0]].shape()),
                    (van.position(), &*shape),
                ] {
                    let bounds = hull.compute_aabb(pose);
                    let clear = |_: ColliderHandle, other: &Collider| {
                        other.parent() != Some(deck) && bounds.intersects(&other.compute_aabb())
                    };
                    let filter = QueryFilter::default().groups(vehicle_collision_groups(false))
                        .exclude_rigid_body(truck).exclude_sensors().predicate(&clear);
                    if self.query_pipeline.intersection_with_shape(
                        &self.bodies, &self.colliders, pose, hull, filter
                    ).is_some() {
                        return Err("Clear the space around the hitch first.".into());
                    }
                }
                let parked = self.parked_semis.remove(&truck).unwrap();
                self.wheels.get_mut(&truck).unwrap().extend(parked.wheels);
                let tractor = &mut self.bodies[truck];
                tractor.set_position(target, true);
                tractor.set_linvel(Vector::zeros(), true);
                tractor.set_angvel(Vector::zeros(), true);
                self.colliders[shell].set_shape(shape);
                self.bodies[deck].set_body_type(RigidBodyType::Dynamic, true);
                self.bodies[deck].recompute_mass_properties_from_colliders(&self.colliders);
                self.couple(truck, deck, pin);
                self.vehicles.get_mut(player).unwrap().parking_tires = Default::default();
                self.bodies.propagate_modified_body_positions_to_colliders(&mut self.colliders);
                self.query_pipeline.update(&self.colliders);
                Ok("Fifth wheel locked.")
            }
            "attach" | "detach" => Err("The coupling state changed. Check the hitch.".into()),
            _ if !attached => Err("Couple the trailer before changing its load.".into()),
            _ => {
                let (load, message) = match cmd {
                    "front" => (Some(Load::Front), "2,400 kg secured forward."),
                    "center" => (Some(Load::Center), "2,400 kg secured in the center."),
                    "rear" => (Some(Load::Rear), "2,400 kg secured over the rear axles."),
                    "empty" => (None, "Trailer unloaded."),
                    _ => return Err("Choose a listed cargo position.".into()),
                };
                let [_, (_, _, mut mass)] = sections(c, pin);
                if let Some(load) = load {
                    mass += load.mass(c, pin);
                    self.semi_loads.insert(truck, load);
                } else {
                    self.semi_loads.remove(&truck);
                }
                self.bodies[deck].set_additional_mass_properties(mass, true);
                self.bodies[deck].recompute_mass_properties_from_colliders(&self.colliders);
                Ok(message)
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::physics::SIMULATION_DT;

    const BOTH: [&str; 2] = ["stage-heavy-truck-01", "stage-semi-truck-white-trailer"];

    fn settle(w: &mut PhysicsWorld) {
        for _ in 0..150 { w.step(SIMULATION_DT); }
    }

    fn platform(id: &str) -> (PhysicsWorld, RigidBodyHandle) {
        let mut w = crate::support::tests::blank_world();
        let c = crate::vehicle_setup::staging_fleet_config(id).unwrap();
        let h = w.spawn_vehicle_with_config("driver".into(), id, "red", c).unwrap();
        w.colliders.insert(ColliderBuilder::cuboid(80., 0.25, 100.)
            .translation(vector![0., 29.75, 0.])
            .user_data(crate::weather::pavement::PAVEMENT_TAG)
            .collision_groups(InteractionGroups::new(Group::GROUP_1, Group::GROUP_2))
            .build());
        w.relocate_vehicle("driver", Isometry::translation(0., c.nominal_chassis_y(30.), 0.));
        let v = w.vehicles.get_mut("driver").unwrap();
        v.brake = 1.;
        v.cockpit.enabled = true;
        v.cockpit.parking = true;
        v.cockpit.parking_fraction = 1.;
        settle(&mut w);
        (w, h)
    }

    #[test]
    fn regional_work_fleet_placing_the_same_load_changes_pin_and_bogie_reactions() {
        for id in BOTH {
            let (mut w, h) = platform(id);
            let d = w.semis[&h];
            let curb = w.vehicles["driver"].config.mass;
            let mut loads = Vec::new();
            for cmd in ["front", "center", "rear", "empty"] {
                w.semi_command("driver", cmd).unwrap();
                settle(&mut w);
                let kg = if cmd == "empty" { 0. } else { KG };
                assert!((w.bodies[h].mass() + w.bodies[d].mass() - curb - kg).abs() < 0.05);
                let wheels = &w.wheels[&h];
                assert!(wheels.iter().all(|x| x.grounded), "{id} {cmd}");
                let drive = wheels[2].normal_force + wheels[3].normal_force;
                let bogie = wheels[4..].iter().map(|x| x.normal_force).sum::<f32>();
                loads.push((drive, bogie));
                println!("Semi load {id} {cmd} drive_n={drive:.0} bogie_n={bogie:.0}");
            }
            for pair in loads[..3].windows(2) {
                assert!(pair[0].0 > pair[1].0 + 1000., "{id} {loads:?}");
                assert!(pair[0].1 + 1000. < pair[1].1, "{id} {loads:?}");
            }
            assert!(!w.semi_loads.contains_key(&h));
        }
    }

    #[test]
    fn regional_work_fleet_owned_box_parks_recouples_and_leaves_no_orphan() {
        for id in BOTH {
            let (mut w, h) = platform(id);
            let d = w.semis[&h];
            let count = (w.bodies.len(), w.colliders.len(), w.joints.len());
            assert!(w.semi_command("other", "detach").is_err());
            assert!(w.semi_command("driver", "attach").is_err());
            assert!(w.semi_command("driver", "50000").is_err());
            w.vehicles.get_mut("driver").unwrap().cockpit.parking_fraction = 0.;
            assert!(w.semi_command("driver", "detach").is_err());
            w.vehicles.get_mut("driver").unwrap().cockpit.parking_fraction = 1.;
            w.bodies[h].set_linvel(Vector::z(), true);
            assert!(w.semi_command("driver", "detach").is_err());
            w.bodies[h].set_linvel(Vector::zeros(), true);
            w.semi_command("driver", "rear").unwrap();
            settle(&mut w);
            let start = *w.bodies[h].position();
            let parked = *w.bodies[d].position();
            w.semi_command("driver", "detach").unwrap();
            assert_eq!(w.wheels[&h].len(), 4);
            assert_eq!(w.joints.len() + 1, count.2);
            assert!(w.semi_command("driver", "empty").is_err());
            assert!(w.semi_command("driver", "detach").is_err());
            let mut away = start;
            away.translation.z += 20.;
            w.relocate_vehicle("driver", away);
            settle(&mut w);
            assert_eq!(*w.bodies[d].position(), parked);
            assert!(w.semi_command("driver", "attach").is_err());
            let samples = w.wheel_snapshots_for_body(h, 0.);
            assert_eq!(samples.len(), 10);
            assert!(samples[4..].iter().all(|w| w.position[2] < 0. && w.wheel_speed == 0.));
            let mut skewed = start;
            skewed.rotation *= Rotation::from_axis_angle(&Vector::y_axis(), 0.18);
            w.relocate_vehicle("driver", skewed);
            assert!(w.semi_command("driver", "attach").is_err());
            w.relocate_vehicle("driver", start);
            settle(&mut w);
            w.semi_command("driver", "attach").unwrap();
            assert_eq!(w.semis[&h], d);
            assert_eq!(w.semi_loads[&h].name(), "rear");
            assert_eq!(w.wheels[&h].len(), 10);
            assert_eq!((w.bodies.len(), w.colliders.len(), w.joints.len()), count);
            settle(&mut w);
            w.semi_command("driver", "detach").unwrap();
            w.despawn_vehicle_for_player("driver");
            assert!(!w.bodies.contains(d));
            assert!(w.parked_semis.is_empty() && w.semis.is_empty() && w.semi_loads.is_empty());
        }
    }
}
