//! Test-only telemetry from the stock FR-S force solve. Samples start after
//! warmup. Two ordered samples make one server tick. No impulses are applied here.
use super::*;
use crate::aven_tire::{Impulse, v_dot};
use crate::physics::SIMULATION_DT;
use serde_json::json;
use std::cell::RefCell;

#[derive(Clone, Copy, serde::Serialize)]
struct Tire {
    xyz: [f32; 3],
    load_n: f32,
    longitudinal_mps: f32,
    lateral_mps: f32,
    excess_mps: f32,
    wetness: f32,
    depth: f32,
    water_loss: f32,
    mu: [f32; 2],
}

pub(super) struct Sample {
    clock: f64,
    tires: [Tire; 4],
    // Axle demand, cornering cap, road output and same-state unassisted output.
    kw: [f32; 4],
    tcs: bool,
    lamp: bool,
}

thread_local! {
    static TRACE: RefCell<Option<Vec<Sample>>> = const { RefCell::new(None) };
}

pub(super) fn start() {
    TRACE.with(|t| assert!(t.replace(Some(Vec::new())).is_none()));
}

pub(super) fn recording() -> bool {
    TRACE.with(|t| t.borrow().is_some())
}

pub(super) fn finish() -> Vec<Sample> {
    TRACE.with(|t| t.take().expect("missing drift trace"))
}

#[allow(clippy::too_many_arguments)]
pub(super) fn sample(
    clock: f64, ctx: &SolveContext, request: f32, capped: f32, lamp: bool,
    patches: &[ContactPatch], water: [[f32; 3]; 4], excess: [f32; 4],
    actual: &[Impulse], unassisted: &[Impulse],
) {
    // This fixture must stay on all four loaded tires. The solver emits one
    // impulse per loaded contact in contact order, not necessarily FL first.
    assert_eq!(patches.len(), 4);
    assert!(patches.iter().all(|p| p.grounded && p.normal_force >= 50.));
    let tires: [Tire; 4] = std::array::from_fn(|i| {
        let p = patches.iter().find(|p| p.wheel.index() == i).unwrap();
        let [wetness, depth, water_loss] = water[i];
        Tire {
            xyz: p.hit_point, load_n: p.normal_force, longitudinal_mps: p.v_long,
            lateral_mps: p.v_lat, excess_mps: excess[i], wetness, depth, water_loss,
            mu: [p.mu_long, p.mu_lat],
        }
    });
    // Longitudinal contact power in kW. Compare demand at the mean driven
    // road speed, not at engine RPM. Lateral scrub is excluded.
    let output = |impulses: &[Impulse]| {
        assert_eq!(impulses.len(), patches.len());
        patches.iter().zip(impulses).filter(|(p, _)| p.drive)
            .map(|(p, j)| v_dot(j.impulse, p.forward) * p.v_long)
            .sum::<f32>() / (1000. * ctx.dt)
    };
    let demand = ctx.engine_force * (tires[2].longitudinal_mps + tires[3].longitudinal_mps) / 2000.;
    let kw = [request * demand, capped * demand, output(actual), output(unassisted)];
    assert!(kw.iter().all(|x| x.is_finite()));
    TRACE.with(|t| t.borrow_mut().as_mut().unwrap().push(Sample {
        clock, tires, kw, tcs: ctx.tcs_enabled, lamp,
    }));
}

pub(super) fn compare(pull: usize, tagged: bool, plus: &[Sample], minus: &[Sample]) {
    let paired = plus.iter().zip(minus);
    assert!(paired.clone().all(|(a, b)| a.clock == b.clock && a.tcs && b.tcs));
    // The same path must sample the same tire positions before steering.
    // Comparing the opposite tires instead tests the surface across the car.
    assert!(paired.clone().take(20).all(|(a, b)| (0..4).all(|i| {
        let (p, q) = (a.tires[i], b.tires[i]);
        (p.depth - q.depth).abs() < 1.0e-4 && (p.wetness - q.wetness).abs() < 1.0e-4
    })));
    let split = |a: &Sample, b: &Sample| (0..4).any(|i| {
        let (p, q) = (a.tires[i], b.tires[i ^ 1]);
        (p.water_loss - q.water_loss).abs() > 1.0e-5
    });
    let first = paired.clone().position(|(a, b)| split(a, b));
    let after_steer = paired.clone().enumerate().skip(20)
        .find(|(_, (a, b))| split(a, b)).map(|(i, _)| i);
    if tagged {
        assert!(first.is_some(), "wet pad did not exercise asymmetric standing water");
    } else {
        assert!(plus.iter().chain(minus).all(|s| s.tires.iter().all(|p| p.depth == 0.)));
        assert!(first.is_none());
    }
    let receipt = |i: usize| json!({
        "tick": i / 2 + 1, "half": i % 2 + 1, "clock": plus[i].clock,
        "positive": plus[i].tires, "negative": minus[i].tires,
    });
    println!("WET_PAIR {}", json!({
        "pull": pull, "tagged": tagged, "order": ["FL","FR","RL","RR"],
        "confirmed": [plus.len()/2, minus.len()/2],
        "first": first.map(receipt), "afterSteer": after_steer.map(receipt),
    }));
    if std::env::var_os("AVENSKY_SKID_TRACE").is_some() {
        for (side, samples) in [(1, plus), (-1, minus)] {
            for (i, s) in samples.iter().enumerate() {
                println!("WET_CONTACT {}", json!([pull, tagged, side, i + 1, s.clock, s.tires]));
            }
        }
    }
}

#[test]
fn drift_pad_power_and_rear_spin() {
    // Same 42.5 mph entry and wide-open bend either way. The cockpit
    // selects its actual assist mode after ignition in stock_pad.
    for steer in [0.23, -0.23] {
        for tcs in [false, true] {
            let mut world = super::drift_pad_test::stock_pad(tcs);
            let car = world.vehicles.get_mut("driver").unwrap();
            car.steer = steer;
            car.throttle = 1.;
            start();
            for _ in 0..120 {
                world.step(SIMULATION_DT);
            }
            let samples = finish();
            assert_eq!(samples.len(), 240);
            assert!(samples.iter().all(|s| s.tcs == tcs));
            if !tcs {
                assert!(samples.iter().all(|s| s.kw[0] == s.kw[1] && !s.lamp));
            } else {
                assert!(samples.iter().any(|s| s.lamp));
            }
            // One row per 120 Hz solve. Rotor excess is a solver state.
            // The assisted solver disables wind-up, so zero is not proof
            // of adhesion. Report measured road power separately.
            let rows: Vec<_> = samples.iter().map(|s| {
                let [requested, capped, delivered, without] = s.kw;
                [requested, capped, delivered, without, s.tires[2].excess_mps,
                    s.tires[3].excess_mps, if s.lamp { 1. } else { 0. }]
            }).collect();
            for (i, chunk) in rows.chunks(20).enumerate() {
                println!("DRIFT_POWER {}", json!({
                    "steer": steer, "tcs": tcs, "hz": 120, "offset": i * 20, "rows": chunk,
                }));
            }
        }
    }
}
