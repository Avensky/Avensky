//! Intake gate for factory suspension. Exercise the resolved model and its
//! real physical mounts, including additional axles and paired bike contacts.
use super::*;
use std::collections::BTreeSet;

#[test]
fn every_ground_model_registers_its_factory_suspension() {
    let mut world = crate::support::tests::blank_world();
    let body = world.bodies.insert(RigidBodyBuilder::dynamic().build());
    let mut seen = BTreeSet::new();
    let mut check = |id: &'static str, config: Option<VehicleConfig>| {
        assert!(seen.insert(id), "{id}: duplicate ground model");
        let c = config.unwrap_or_else(|| panic!("{id}: assign a factory suspension before intake"));
        assert_eq!(c.motion, MotionClass::Ground, "{id}");
        assert!(
            c.wheels >= 4 && c.wheels % 2 == 0 && c.wheels <= physical_axles::MAX_WHEELS,
            "{id}"
        );
        assert!(
            c.wheelbase() > 0. && c.wheel_radius > 0. && c.suspension_rest_length > 0.,
            "{id}"
        );
        assert!(
            c.suspension_sag > 0. && c.suspension_max_length > c.suspension_sag,
            "{id}"
        );
        assert!(
            c.suspension_damping_ratio > 0. && c.damper_scale == [1.; 2],
            "{id}"
        );
        assert!(c.arb_front >= 0. && c.arb_rear >= 0., "{id}");

        // Reuse one handle so stale springs left behind by a chassis change
        // are also visible here. A trailer row is a real support, not a fifth
        // drivetrain output or an extra quarter of the vehicle's weight.
        world.register_vehicle(body, c);
        let wheels = &world.wheels[&body];
        assert_eq!(wheels.len(), c.wheels, "{id}");
        let mut kg = [0.; 2];
        for (i, (w, (x, z))) in wheels.iter().zip(c.support_mounts()).enumerate() {
            assert_eq!(w.offset, point![x, c.wheel_y, z], "{id} mount {i}");
            assert_eq!(w.radius, c.wheel_radius, "{id} mount {i}");
            assert_eq!(w.rest_length, c.suspension_rest_length, "{id} mount {i}");
            assert_eq!(w.max_length, c.suspension_max_length, "{id} mount {i}");
            let hub_y =
                c.nominal_chassis_y(0.) + w.offset.y - w.full_droop_length() + c.suspension_sag;
            assert!(
                (hub_y - w.radius).abs() < 1e-5,
                "{id} mount {i}: hub height"
            );
            let sprung = w.stiffness * c.suspension_sag / 9.81;
            assert!(
                sprung.is_finite() && sprung > 0.,
                "{id} mount {i}: spring support"
            );
            let ratio = w.damping / (2. * (w.stiffness * sprung).sqrt());
            assert!(
                (ratio - c.suspension_damping_ratio).abs() < 1e-5,
                "{id} mount {i}: damping"
            );
            kg[usize::from(i >= 2)] += sprung;
        }
        let front = c.pickup.map_or(0.5, |p| p.empty_front);
        assert!((kg[0] / c.mass - front).abs() < 1e-5, "{id}: front support");
        assert!(
            (kg[1] / c.mass - (1. - front)).abs() < 1e-5,
            "{id}: rear support"
        );
    };
    for id in crate::hub::WALKING_VEHICLES
        .into_iter()
        .chain(["frs", "gt86", "tank"])
    {
        check(id, config_for_vehicle(id));
    }
    for row in STAGING_TEST_VEHICLES.iter() {
        check(&row.id, staging_test_config(&row.id));
    }
    for id in workshop_truck_ids() {
        check(id, workshop_truck_config(id));
    }
    for id in electra_glide::ids() {
        check(id, electra_glide::config(id));
    }
}

#[test]
fn changing_mass_never_selects_a_different_suspension_or_admits_an_unknown_model() {
    let mut entries: Vec<StagingTestVehicle> =
        serde_json::from_str(include_str!("../assets/normalized-road.json")).unwrap();
    for row in &mut entries {
        let stock = staging_road_config(row).unwrap();
        // Exercise both sides of the former 2,000 kg donor cutoff.
        row.mass = if row.mass < 2000. { 2001. } else { 1999. };
        let revised = staging_road_config(row).unwrap();
        let settings = |c: VehicleConfig| {
            (
                c.pickup.map(|p| {
                    (
                        p.empty_front,
                        p.independent_rear,
                        p.helper_rate,
                        p.droop_limit,
                    )
                }),
                c.suspension_rest_length,
                c.suspension_max_length,
                c.suspension_sag,
                c.suspension_damping_ratio,
                c.arb_front,
                c.arb_rear,
            )
        };
        assert_eq!(settings(stock), settings(revised), "{}", row.id);
        row.id = "unassigned-suspension".into();
        assert!(staging_road_config(row).is_none());
    }
}

#[test]
fn regional_refits_preserve_manual_suspension_until_factory_reset() {
    use crate::vehicle_tuning::regional_ride;
    use serde_json::json;

    let mut world = crate::support::tests::blank_world();
    let body = world.bodies.insert(RigidBodyBuilder::dynamic().build());
    let mut mounted = |c: VehicleConfig| {
        world.register_vehicle(body, c);
        let mounts = world.wheels[&body]
            .iter()
            .map(|w| (w.offset, w.radius, w.rest_length, w.max_length, w.stiffness, w.damping))
            .collect::<Vec<_>>();
        (mounts, c.suspension_sag, c.damper_scale, c.arb_front, c.arb_rear,
            c.pickup.map(|p| (p.droop_offset, p.landing_damper, p.helper_rate)))
    };
    for id in road_test_fleet().chain(workshop_truck_ids()) {
        let factory = config_for_vehicle(id)
            .or_else(|| staging_test_config(id))
            .or_else(|| workshop_truck_config(id))
            .unwrap();
        let fit = |ride: Option<&serde_json::Value>| regional_ride(factory, ride).unwrap_or_else(|err| panic!("{id}: {err}"));
        let stock = mounted(factory);
        let mut ride = json!({"height":1, "spring":2, "compression":-1, "rebound":2,
            "front":-2, "rear":1, "stages":{"suspension":1}});
        let custom = fit(Some(&ride));
        assert!((custom.nominal_chassis_y(0.) - factory.nominal_chassis_y(0.) - 0.01).abs() < 1e-5, "{id}");
        assert_eq!(custom.damper_scale, [0.9, 1.2], "{id}");
        assert_eq!(custom.arb_front, factory.arb_front * 0.8, "{id}");
        assert_eq!(custom.arb_rear, factory.arb_rear * 1.1, "{id}");
        assert!((custom.suspension_damping_ratio / factory.suspension_damping_ratio - 1.08).abs() < 1e-5, "{id}");
        let tuned = mounted(custom);
        for (before, after) in stock.0.iter().zip(&tuned.0) {
            assert!((after.4 / before.4 - 1.2).abs() < 1e-5, "{id}: spring rate");
        }
        assert_eq!(mounted(fit(Some(&ride))), tuned, "{id}: reapply");
        ride["tire_setup"] = json!({"compound":"mud", "pressure":-1});
        let tire_change = fit(Some(&ride));
        assert_ne!(tire_change.tire_setup, custom.tire_setup, "{id}");
        assert_eq!(mounted(tire_change), tuned, "{id}: tire change");
        assert_eq!(mounted(fit(None)), stock, "{id}: factory reset");
        assert_eq!(mounted(fit(Some(&json!({"tire_setup":{"compound":"rain"}})))), stock,
            "{id}: stock suspension with new tires");
    }
}
