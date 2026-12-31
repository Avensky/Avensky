//! Permanent fifth-wheel rigs. Both bodies share model coordinates in the
//! straight pose, but own their collisions, inertia and wheel forces.
use super::{PhysicsWorld, vehicle_collision_groups};
use crate::vehicle_state::VehicleConfig;
use rapier3d::prelude::*;

type Section = (SharedShape, Vector<f32>, MassProperties);

// The van overhangs the rear wheels. Keep the underframe on the tractor
// and the box on the trailer, with the underside above the strut origins.
// A full-height trailer cuboid would intercept the tractor's own rays.
fn section(c: VehicleConfig, lower: (f32, f32), upper: (f32, f32), z: f32, mass: f32) -> Section {
    let [x, y, _] = c.chassis_half_extents;
    let cy = c.chassis_com_offset[1];
    let split_y = c.kingpin().unwrap().y;
    let shell = |(lo, hi): (f32, f32), bottom: f32, top: f32| {
        let offset = Isometry::translation(0., (top + bottom) * 0.5, (hi + lo) * 0.5);
        (offset, SharedShape::cuboid(x, (top - bottom) * 0.5, (hi - lo) * 0.5))
    };
    let shape = SharedShape::compound(vec![
        shell(lower, cy - y, split_y), shell(upper, split_y, cy + y)
    ]);
    let center = point![0., c.center_of_mass_height - c.nominal_chassis_y(0.), z];
    let half = (upper.1.max(lower.1) - upper.0.min(lower.0)) * 0.5;
    let inertia = vector![y*y + half*half, x*x + half*half, x*x + y*y] * (mass / 3.);
    (shape, Vector::zeros(), MassProperties::new(center, mass, inertia))
}

// Preserve the registered static axle loads and pitch moment. The kingpin carries
// half the tractor rear reaction and acts directly over that axle. At equilibrium
// each body's COM is the weighted center of its reactions, including the pin.
fn sections(c: VehicleConfig, pin: Point<f32>) -> [Section; 2] {
    let rows = c.axles.unwrap();
    let front = c.pickup.map_or(0.5, |p| p.empty_front);
    let pin_fraction = (1. - front) * rows[1].share * 0.5;
    let tractor = front + pin_fraction;
    let cab_z = (front * rows[0].z + pin_fraction * pin.z) / tractor;
    let trailer_moment: f32 = rows[2..].iter().map(|r| (1. - front) * r.share * r.z).sum();
    let trailer_z = (trailer_moment + pin_fraction * pin.z) / (1. - tractor);
    let half = c.chassis_half_extents[2];
    let frame = pin.z - 1.25;
    let nose = pin.z + 2.05;
    [
        section(c, (frame, half), (nose, half), cab_z, c.mass * tractor),
        section(c, (-half, frame), (-half, nose), trailer_z, c.mass * (1. - tractor)),
    ]
}

impl PhysicsWorld {
    pub(super) fn mount_semi(&mut self, truck: RigidBodyHandle, c: VehicleConfig, loaded: bool) {
        let Some(pin) = c.kingpin() else { return };
        let [(cab, offset, tractor_mass), (box_shape, center, mut mass)] = sections(c, pin);
        let tractor = &mut self.bodies[truck];
        let shell = &mut self.colliders[tractor.colliders()[0]];
        shell.set_shape(cab);
        shell.set_translation_wrt_parent(offset);
        tractor.set_additional_mass_properties(tractor_mass, true);
        tractor.recompute_mass_properties_from_colliders(&self.colliders);
        if loaded && let Some(cargo) = c.work_payload(crate::harbor_delivery::PALLET_KG) {
            mass += cargo;
        }
        let trailer = RigidBodyBuilder::dynamic()
            .position(*tractor.position())
            .additional_mass_properties(mass)
            .linear_damping(c.linear_damping)
            .angular_damping(c.angular_damping)
            // One extra iteration holds the pin tight without introducing
            // excessive sag bias in the 120 Hz impulse-based struts.
            .additional_solver_iterations(1)
            .ccd_enabled(true)
            .build();
        let h = self.bodies.insert(trailer);
        self.colliders.insert_with_parent(
            ColliderBuilder::new(box_shape).translation(center)
                .density(0.).friction(0.).friction_combine_rule(CoefficientCombineRule::Min)
                .active_hooks(crate::rollover::hooks(&c))
                .collision_groups(vehicle_collision_groups(false)).build(), h, &mut self.bodies
        );
        self.bodies[h].recompute_mass_properties_from_colliders(&self.colliders);
        let limits = |deg: f32| [-deg.to_radians(), deg.to_radians()];
        let fifth_wheel = SphericalJointBuilder::new()
            .local_anchor1(pin).local_anchor2(pin).contacts_enabled(false)
            .limits(JointAxis::AngY, limits(65.))
            .limits(JointAxis::AngX, limits(18.))
            .limits(JointAxis::AngZ, limits(8.));
        self.joints.insert(truck, h, fifth_wheel, true);
        self.semis.insert(truck, h);
    }

    pub(crate) fn set_semi_load(&mut self, truck: RigidBodyHandle, c: VehicleConfig, kg: f32) -> bool {
        let Some(&h) = self.semis.get(&truck) else { return false };
        let [_, (_, _, mut mass)] = sections(c, c.kingpin().unwrap());
        if let Some(cargo) = c.work_payload(kg) { mass += cargo; }
        self.bodies[h].set_additional_mass_properties(mass, true);
        self.bodies[h].recompute_mass_properties_from_colliders(&self.colliders);
        true
    }

    pub(super) fn damp_hitches(&mut self, dt: f32) {
        for (&truck, &deck) in &self.semis {
            let cab = &self.bodies[truck];
            let yaw = cab.rotation() * Vector::y();
            let relative = self.bodies[deck].angvel() - cab.angvel();
            let swivel = yaw * relative.dot(&yaw);
            let speed = cab.linvel().norm().min(28.);
            // Equal and opposite viscous torques. No centering spring: a parked
            // rig can stay bent, and reversing still requires countersteering.
            let j = (swivel * (1200. + speed*235.) + (relative - swivel)*8500.) * dt;
            self.bodies[truck].apply_torque_impulse(j, true);
            self.bodies[deck].apply_torque_impulse(-j, true);
        }
    }

    pub(crate) fn align_semi(&mut self, truck: RigidBodyHandle, pose: Isometry<f32>) {
        if let Some(&h) = self.semis.get(&truck) {
            let deck = &mut self.bodies[h];
            deck.set_position(pose, true);
            deck.set_linvel(Vector::zeros(), true);
            deck.set_angvel(Vector::zeros(), true);
            deck.reset_forces(true);
            deck.reset_torques(true);
        }
    }

    pub(super) fn remove_semi(&mut self, truck: RigidBodyHandle) {
        if let Some(h) = self.semis.remove(&truck) {
            self.bodies.remove(h, &mut self.island_manager, &mut self.colliders, &mut self.joints,
                &mut self.multibody_joints, true);
        }
    }
}
