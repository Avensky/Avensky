use std::sync::{OnceLock, atomic::{AtomicU32, Ordering}};
use rapier3d::math::Rotation;
use rapier3d::prelude::*;
use crate::physics::PhysicsWorld;
use crate::loose_surface::Surface;
use crate::suspension_contact::{
    build_suspension_contact_with_collider, cast_wheel_ground, planar_wheel_basis,
    SuspensionContact,
};
use crate::aven_tire::{solve::solve_axle_with_drag, ContactPatch, ControlInput, SolveContext, WheelId};
use crate::aven_tire::brush_lite::{solve_brush_lite, BrushLiteConfig};
use crate::aven_tire::solve::assess_drive;
use crate::aven_tire::differential::Differential;
use crate::aven_tire::steering::{approach_steer_angle, solve_steering, SteeringConfig};
use crate::aven_tire::kinematics;
use crate::vehicle_setup::physical_axles::MAX_WHEELS;
#[path = "axle_forces.rs"]
mod axle_forces;
#[cfg(test)]
#[path = "physical_axle_test.rs"]
mod physical_axle_test;
use crate::vehicle_debug::{DebugChassis, DebugFlags, DebugRay, DebugSlipRay, DebugWheel};
use crate::vehicle_state::{Vehicle, VehicleStateFlags};
use crate::powertrain::Demand;
#[cfg(test)]
use crate::powertrain::Powertrain;

#[path = "pavement_seam.rs"]
mod pavement_seam;

#[path = "terrain_suspension.rs"]
pub(crate) mod terrain_suspension;

#[path = "wheel_spin.rs"]
mod wheel_spin;
#[cfg(test)]
#[path = "wheel_landing_tests.rs"]
mod wheel_landing_tests;

#[path = "pickup_suspension.rs"]
mod pickup_suspension;
pub(crate) use pickup_suspension::Landing;

static CONTACT_TRACE_ENABLED: OnceLock<bool> = OnceLock::new();
static CONTACT_TRACE_TICK: AtomicU32 = AtomicU32::new(0);

pub(crate) fn contact_trace_enabled() -> bool {
    *CONTACT_TRACE_ENABLED.get_or_init(|| {
        std::env::var("AVENLAB_CONTACT_TRACE")
            .map(|value| value == "1" || value.eq_ignore_ascii_case("true"))
            .unwrap_or(false)
    })
}

#[inline]
fn v3(v: Vector<Real>) -> [f32; 3] { [v.x, v.y, v.z] }

#[inline]
fn p3(p: Point<Real>) -> [f32; 3] { [p.x, p.y, p.z] }

// The BRZ low-speed rebound correction is validated in the 3 m/s crawl
// envelope. Blend back to the stock damper before regular road speeds;
// do not alter highway/drift rebound or the user-selected compression tune.
fn brz_crawl_rebound_scale(planar_speed: f32, free_driving: bool) -> f32 {
    if !free_driving || !planar_speed.is_finite() { return 1.0; }
    let t = ((planar_speed.abs() - 3.2) / (6.0 - 3.2)).clamp(0.0, 1.0);
    0.65 + 0.35 * (t * t * (3.0 - 2.0 * t))
}

#[cfg(test)]
#[test]
fn brz_crawl_rebound_is_bounded_and_restores_factory_at_road_speed() {
    assert_eq!(brz_crawl_rebound_scale(0.0, true), 0.65);
    assert_eq!(brz_crawl_rebound_scale(3.0, true), 0.65);
    assert_eq!(brz_crawl_rebound_scale(-3.2, true), 0.65);
    assert_eq!(brz_crawl_rebound_scale(6.0, true), 1.0);
    assert_eq!(brz_crawl_rebound_scale(7.34, true), 1.0);
    assert_eq!(brz_crawl_rebound_scale(19.0, true), 1.0);
    assert_eq!(brz_crawl_rebound_scale(f32::NAN, true), 1.0);
    let mut previous = 0.65;
    for i in 0..=1000 {
        let speed = i as f32 * 0.01;
        let value = brz_crawl_rebound_scale(speed, true);
        assert!((0.65..=1.0).contains(&value) && value >= previous,
            "invalid rebound scale at {speed}: {value}");
        assert_eq!(value, brz_crawl_rebound_scale(-speed, true));
        assert_eq!(brz_crawl_rebound_scale(speed, false), 1.0);
        assert_eq!(brz_crawl_rebound_scale(-speed, false), 1.0);
        previous = value;
    }
}

// A diagonal step twists the axles in opposite directions. Let the rear
// articulate at crawl speed without softening the bar in a flat corner.
fn articulation_scale(compression: [Option<f32>; 4], speed: f32) -> f32 {
    let [Some(fl), Some(fr), Some(rl), Some(rr)] = compression else { return 1. };
    let (front, rear) = (fl - fr, rl - rr);
    if front * rear >= 0. { return 1.; }
    let twist = (front.abs().min(rear.abs()) / 0.06).min(1.);
    let crawl = ((9. - speed.abs()) / 5.).clamp(0., 1.);
    1. - 0.8 * twist * crawl
}

fn steering_config(vehicle: &Vehicle) -> SteeringConfig {
    SteeringConfig {
        wheelbase: vehicle.config.kingpin().map_or_else(|| vehicle.config.wheelbase(),
            |pin| vehicle.config.front_axle_z - pin.z),
        track_width: vehicle.config.front_track_width,
        max_steer_angle: vehicle.config.max_steer_angle,
        ackermann: vehicle.config.ackermann,
    }
}

/// Reduce engine demand at the driven axle as cornering consumes its grip.
fn cornering_throttle(ctx: &SolveContext, input: &ControlInput, patches: &[ContactPatch]) -> f32 {
    if !ctx.tcs_enabled || input.throttle.abs() <= 0.01 || ctx.engine_force <= 0.0 {
        return input.throttle;
    }
    let brush = BrushLiteConfig::default();
    let mut remaining_force = 0.0;
    let mut loaded = 0;
    for patch in patches.iter().filter(|p| p.drive && p.grounded && p.normal_force >= 50.0) {
        let lateral = solve_brush_lite(&brush, ctx, input, patch);
        let capacity = patch.mu_lat * patch.normal_force * ctx.dt;
        if capacity <= 0.0 { continue; }
        let usage = (crate::aven_tire::v_mag(lateral) / capacity).clamp(0.0, 1.0);
        remaining_force += patch.mu_long * patch.normal_force * (1.0 - usage * usage).sqrt();
        loaded += 1;
    }
    if loaded == 0 { return input.throttle; }
    // Compare equal per-wheel demand with the mean available at the loaded
    // driven contacts. The tire solver still enforces each wheel's own limit.
    let limit = remaining_force / loaded as f32 * ctx.driven_wheels / ctx.engine_force;
    input.throttle.clamp(-limit, limit)
}

fn wheel_pose_rotation(
    rotation: Rotation<Real>, forward: Vector<Real>, ground_normal: Option<Vector<Real>>,
    steer_angle: f32,
) -> [f32; 4] {
    // The base orientation precedes the static axle tilt. Tracks and independent Baja hubs use the
    // contact frame instead of inheriting the body's entire roll/pitch. Their
    // centers, orientation and diagnostics now agree about the support plane.
    // Airborne wheels retain chassis orientation and steering; never pin them.
    let q = if let Some(normal) = ground_normal {
        let (forward, side) = planar_wheel_basis(forward, normal);
        let basis = rapier3d::na::Matrix3::from_columns(&[side, normal, forward]);
        Rotation::from_rotation_matrix(&rapier3d::na::Rotation3::from_matrix_unchecked(basis))
    } else {
        rotation * Rotation::from_axis_angle(&Vector::y_axis(), steer_angle)
    };
    [q.i, q.j, q.k, q.w]
}

struct ImpulseAccumulator {
    linear: Vec<Vector<Real>>,
    at_points: Vec<(Vector<Real>, Point<Real>)>,
}

impl ImpulseAccumulator {
    fn new() -> Self { Self { linear: Vec::with_capacity(8), at_points: Vec::with_capacity(8) } }
    fn apply(&mut self, body: &mut RigidBody) {
        // This is the only custom impulse application point for a vehicle in
        // this substep. Each queued impulse is consumed exactly once.
        for j in self.linear.drain(..) { body.apply_impulse(j, true); }
        for (j, p) in self.at_points.drain(..) { body.apply_impulse_at_point(j, p, true); }
    }
}

// The regional road network uses real distances. Keep the stock tank and
// shaft-work calculation, without the accelerated fuel clock of short matches.
fn road_trip_resources(
    config: &crate::vehicle_state::VehicleConfig,
    regional_free_drive: bool,
) -> crate::powertrain::ResourceConfig {
    let mut resources = config.resources;
    if !regional_free_drive || !config.wheeled_ground() {
        return resources;
    }
    if resources.fuel_rate_multiplier > 1.0 {
        resources.fuel_rate_multiplier = 1.0;
        // At 120 Hz, 0.8 L/h rounds to zero per f32 subtraction on a
        // full 50 L tank. 1.8 L/h still registers on the 72 L cars.
        if resources.idle_liters_per_hour > 0.0 {
            resources.idle_liters_per_hour = resources.idle_liters_per_hour.max(1.8);
        }
    }
    if config.road_hull == Some(crate::road_hulls::RoadHull::Brz) {
        // Sustained second and third gear used to trigger repeated thermal
        // recovery. Scale the fitted radiator, retaining upgrade differences
        // and the shared overheat, damage and reduced-power thresholds.
        resources.cooling_multiplier *= 2.0;
    }
    resources
}

impl PhysicsWorld {
    /// Sense and solve each substep. Snapshot geometry is refreshed separately
    /// after Rapier finishes integrating the outer step.
    pub(crate) fn apply_vehicle_forces(&mut self, dt: Real) {
        let multiplayer = self.vehicles.len() > 1;
        // The crawl rebound correction is reviewed for free driving only.
        // Competitive combat keeps the factory response used by damage/guard
        // mechanics; the room's existing server-owned mode is authoritative.
        let free_driving = !self.combat_allowed();
        let regional_free_drive = free_driving && self.active_map_id() == Some("binational_practice");
        // The final tire solve owns road eligibility for the next frame.
        self.drafting.paved.clear();
        self.drafting.drift_road.clear();
        // Reuse per-call buffers across vehicles; no data survives a substep.
        let decks: Vec<_> = self.vehicles.values().filter(|v| v.config.is_vessel())
            .map(|ship| ship.body).collect();
        let deck_response = -(-7.0 * dt).exp_m1();
        // One shared event position per substep. The ordinary exposure ray and
        // lateral force limit below still own the response at each car.
        let tornado = if self.land_tornado {
            crate::weather::tornado_at(self.simulation_time_s)
        } else {
            self.active_map_definition().and_then(|map| map.tornado_route)
                .and_then(|route| route.at(self.simulation_time_s))
        };
        let mut impulses = ImpulseAccumulator::new();
        let mut trailer_impulses = ImpulseAccumulator { linear: Vec::new(), at_points: Vec::new() };
        let mut contacts = Vec::with_capacity(MAX_WHEELS);
        let mut suspension_contacts: Vec<(usize, SuspensionContact)> = Vec::with_capacity(MAX_WHEELS);
        for (&handle, wheels) in self.wheels.iter_mut() {
            let Some(body_ro) = self.bodies.get(handle) else { continue };
            let Some(player_id) = self.body_to_player.get(&handle) else { continue };
            let Some(vehicle) = self.vehicles.get_mut(player_id) else { continue };
            let health = self.vehicle_health.get_mut(player_id);
            let disabled = health.as_ref().is_some_and(|h| h.defeated);
            let mut wear = health.map(|h| &mut h.road_wear);
            let thermal = self.tire_thermals && vehicle.config.wheeled_ground();
            let ambient_c = vehicle.config.resources.ambient_c;
            let stored = vehicle.yard_custody || vehicle.carried_by.is_some();
            if thermal && let Some(wear) = wear.as_deref_mut() {
                // A dropped semi keeps its tread history while the parked box cools.
                for tire in wear.tires.iter_mut().take(vehicle.config.wheels).skip(wheels.len()) {
                    tire.cool(dt, ambient_c, 0.);
                }
                if stored || disabled {
                    for (wheel, tire) in wheels.iter_mut().zip(&mut wear.tires) {
                        wheel.thermal = tire.cool(dt, ambient_c, 0.);
                    }
                }
            }
            if stored {
                vehicle.landing = Default::default();
                vehicle.hydraulics.recenter();
                continue;
            }
            vehicle.vehicle_flags.remove(VehicleStateFlags::DECK_HOLD);
            let road_vehicle = vehicle.config.wheeled_ground();
            if road_vehicle {
                let supported = wheels.iter().filter(|wheel| !wheel.grounded).count() <= 1;
                crate::roadside::update(vehicle, body_ro, supported, disabled, dt);
            }
            let rolling_wheels = road_vehicle && !disabled;
            let limping = road_vehicle && vehicle.powertrain.limping();
            let previous_skid = std::mem::take(&mut vehicle.cockpit.skid_seconds);
            let previous_lift = std::mem::take(&mut vehicle.water_lift);
            let previous_parking = std::mem::take(&mut vehicle.parking_tires);
            let in_park = !disabled && !vehicle.config.tracked && vehicle.cockpit.enabled && vehicle.cockpit.gear == 8;
            if disabled || wheels.is_empty() || vehicle.config.tracked { vehicle.rotors = Default::default(); }
            if wheels.is_empty() { continue; }
            if vehicle.config.hydraulic_preset.is_some() {
                vehicle.hydraulics.step(
                    dt, body_ro, wheels, &vehicle.config,
                    disabled || self.trailers.contains_key(&handle), vehicle.throttle,
                );
            }
            for wheel in wheels.iter_mut(){wheel.skid_intensity=0.0;wheel.tire_contact=None;}

            let local_velocity = body_ro.rotation().inverse() * body_ro.linvel();
            let longitudinal_speed = local_velocity.z;
            let (mut throttle, mut pedal) = if disabled { (0.0,0.0) } else { vehicle.cockpit.advance(dt, longitudinal_speed, vehicle.throttle, vehicle.brake, vehicle.handbrake, vehicle.powertrain.running) };
            let stunned=vehicle.ram.stun_remaining>0.0;
            let steer_input=if stunned {0.0}else{vehicle.steer};
            if stunned{throttle=0.0;pedal=0.0;}
            let guarding=self.guard_boosts.get(player_id).is_some_and(|g|g.mobility_active())&&!vehicle.config.tracked;
            let carrier_speed=if self.ctf_carriers.contains(player_id){crate::ctf::CARRIER_SPEED_FACTOR}else{1.0};
            let ram_speed=vehicle.ram.speed_multiplier()*carrier_speed*if guarding {crate::guard_boost::GUARD_SPEED_MULTIPLIER}else{1.0};
            let ram_force=vehicle.ram.force_multiplier()*if guarding {crate::guard_boost::GUARD_FORCE_MULTIPLIER}else{1.0};
            if vehicle.ram.charging()&&!stunned{throttle=1.0;}
            let parking = vehicle.cockpit.parking_force();
            let road_cable = road_vehicle && !vehicle.config.motorcycle && !in_park;
            let handbrake = if disabled || stunned || vehicle.config.tracked || (!road_cable && parking > 0.) {
                vehicle.cockpit.drift = Default::default();
                if disabled { 0. } else if stunned { parking } else { vehicle.handbrake.max(parking) }
            } else {
                // A latched lever is a pressure floor. A second device must
                // still wind up its own cable and cannot trigger a parked tap.
                let ready = parking == 0. && longitudinal_speed >= 7. && local_velocity.x.abs() < longitudinal_speed * 0.14
                    && vehicle.powertrain.running
                    && vehicle.powertrain.gear > 0 && vehicle.cockpit.manual_gear().is_none_or(|g| g > 0)
                    && !guarding && !vehicle.ram.active() && vehicle.brake < 0.1
                    && wheels.iter().all(|w| w.grounded);
                vehicle.cockpit.drift.advance(dt, vehicle.handbrake, steer_input.abs() >= 0.14, ready);
                vehicle.cockpit.drift.pressure.max(parking)
            };
            // Keep the same rear grip and drive torque across the handoff
            // from a momentary pull to the lever's retained pressure.
            let cable = if road_cable { handbrake } else { vehicle.cockpit.drift.pressure };
            let cable_hold = road_cable && cable >= 1. && (vehicle.handbrake >= 1. || parking >= 1.);
            let brake = pedal.max(vehicle.cockpit.drift.pitch);
            vehicle.powertrain.manual_gear = vehicle.cockpit.manual_gear();
            vehicle.vehicle_flags.set(VehicleStateFlags::TCS, vehicle.cockpit.tcs_enabled(vehicle.vehicle_flags.contains(VehicleStateFlags::TCS)));
            // A stationary skid turn loads the engine even with no travel pedal.
            // Keep this engine demand separate from the actual belt travel command.
            let pivot_demand=vehicle.config.tracked && throttle.abs()<0.01 && steer_input.abs()>0.01 && vehicle.cockpit.manual_gear()!=Some(0);
            // Park keeps the cable latched and the gearbox uncoupled. Only the
            // engine receives positive pedal input, never the drive actuators.
            let engine_throttle = if !disabled && !stunned && !vehicle.config.tracked
                && vehicle.cockpit.enabled && vehicle.cockpit.gear == 8 {
                vehicle.throttle.clamp(0., 1.)
            } else if pivot_demand { steer_input.abs() * 0.85 } else { throttle };
            let mut engine_resources = road_trip_resources(&vehicle.config, regional_free_drive);
            if vehicle.config.tracked||guarding||limping{vehicle.powertrain.boost_requested=false;}
            // Ram softens the extra stress with a bounded net heat budget; it must
            // not turn the unchanged radiator into an ability-powered cooler.
            if vehicle.ram.active(){
                engine_resources.min_running_heat_rise_c_s=crate::ram::MIN_HEAT_RISE_C_S;
                engine_resources.max_heat_rise_c_s=crate::ram::MAX_HEAT_RISE_C_S;
            }
            let base_top_speed = if vehicle.powertrain.thermal_recovery { (vehicle.config.max_speed * 0.35).min(8.0) } else { vehicle.config.max_speed * ram_speed / engine_resources.reduction };
            let base_top_speed = if limping { base_top_speed.min(crate::roadside::LIMP_SPEED) } else { base_top_speed };
            // A partial pedal is used to balance a powered slide. Keep the
            // existing shift schedule there and outside regional Free Drive.
            let coast_hold = regional_free_drive && (engine_throttle <= 0.05
                || (handbrake < 0.05 && local_velocity.x.abs() < 0.15 * longitudinal_speed.abs()));
            if !disabled { vehicle.powertrain.advance_with_shift_policy(engine_resources, Demand {
                throttle:engine_throttle, longitudinal_speed,
                wheel_radius: vehicle.config.wheel_radius, engine_force: vehicle.config.engine_force, top_speed:base_top_speed,
            }, dt, !vehicle.config.tracked && !wheels.is_empty(), coast_hold); }
            if vehicle.config.tracked{
                let consuming=vehicle.ram.active()&&vehicle.powertrain.running&&!vehicle.powertrain.thermal_recovery;
                if consuming{vehicle.powertrain.nos_remaining_s=(vehicle.powertrain.nos_remaining_s-dt).max(0.0);}
                vehicle.powertrain.boost_active=consuming;
            }
            if guarding {vehicle.powertrain.boost_active=vehicle.powertrain.running&&!vehicle.powertrain.thermal_recovery;}
            vehicle.vehicle_flags.set(VehicleStateFlags::ENGINE_ON, vehicle.powertrain.running);
            vehicle.vehicle_flags.set(VehicleStateFlags::BOOST, vehicle.powertrain.boost_active);
            if vehicle.cockpit.enabled || vehicle.cockpit.flashing() {
                vehicle.vehicle_flags.set(VehicleStateFlags::HEADLIGHTS, vehicle.cockpit.headlights(vehicle.powertrain.running));
            }

            let road_nos = vehicle.powertrain.boost_active && !vehicle.config.tracked && !guarding && !vehicle.ram.active() && !disabled && !stunned;
            let nos_speed = if road_nos { 1.0 + crate::powertrain::NOS_SPEED_BONUS } else { 1.0 };
            let drive_top_speed = base_top_speed * nos_speed;
            contacts.clear();
            suspension_contacts.clear();
            let trailer_body = self.semis.get(&handle).copied();
            let body_mass = body_ro.mass() + trailer_body.map_or(0., |h| self.bodies[h].mass());
            let solo = trailer_body.is_none() && vehicle.config.kingpin().is_some();
            let load = self.semi_loads.get(&handle).filter(|_| !solo);
            let (load_damping, mut brake_bias) = vehicle.config.work_response(body_mass);
            if solo {
                // Without the kingpin load the steer axle carries most of the tractor.
                brake_bias = 0.80;
            } else if load.is_some() && let Some(pickup) = vehicle.config.pickup {
                brake_bias = (pickup.empty_front * vehicle.config.mass / body_mass + 0.10).clamp(0.42, 0.69);
            }
            // Scale the original four reference loads across measured mounts.
            // Adding a rear axle must never reduce the front impact reserve.
            let reference = (if solo { vehicle.config.mass } else { body_mass }) * 9.81 / 4.;
            let mut compression = [None; MAX_WHEELS];
            let mut loads = [0.; MAX_WHEELS];
            let setup = vehicle.config.tire_setup;
            let rubber = setup.rubber(vehicle.config.all_terrain_tires);
            let mut moisture = [0.; MAX_WHEELS];
            let all_terrain = setup.all_terrain(vehicle.config.all_terrain_tires);
            let aired = vehicle.tires.aired_down;
            let flotation = setup.rut_footprint(aired);
            let rolling = setup.rolling_drag(aired);

            let cfg = steering_config(vehicle);
            let guard_steering=if guarding {(1.0/(1.0+longitudinal_speed.abs()/120.0)).max(0.75)}else{1.0};
            // Full lock for parking a long wheelbase, progressively less at speed.
            let lock = if vehicle.config.pickup.is_some() {
                1. - 0.30 * ((longitudinal_speed.abs() - 4.) / 17.).clamp(0., 1.)
            } else { 1. };
            let max_angle = if vehicle.config.motorcycle {
                crate::vehicle_setup::electra_glide::steer_limit(&vehicle.config, longitudinal_speed)
            } else { cfg.max_steer_angle };
            let target = if vehicle.config.tracked {0.0}else{steer_input * max_angle*guard_steering*lock};
            // One active steering strategy: a 0.10 s exponential response.
            // The legacy torque rack is not called. Ackermann below is geometry,
            // not another smoothing pass; positive input turns toward local -X.
            vehicle.steer_angle = approach_steer_angle(vehicle.steer_angle, target, dt);
            let (mut fl, mut fr) = solve_steering(&cfg, body_ro.rotation(), vehicle.steer_angle);
            if let Some(wear) = wear.as_deref() { wear.align_front(&mut fl, &mut fr); }
            vehicle.steering.fl = fl;
            vehicle.steering.fr = fr;

            let mut surfaces = [Surface::Firm; MAX_WHEELS];
            let mut parking_ground = [None; MAX_WHEELS];
            let mut resistance = [0.; MAX_WHEELS];
            vehicle.tires.depth = 0.;
            vehicle.tires.sink = Default::default();
            let mut radii = [0.; 4];
            let mut pavement_grade = [None; MAX_WHEELS];
            for (index, wheel) in wheels.iter_mut().enumerate() {
                let on_trailer = vehicle.config.trailer_mount(index);
                let (handle, body_ro) = if on_trailer {
                    let h = self.semis[&handle];
                    (h, &self.bodies[h])
                } else { (handle, body_ro) };
                let impulses = if on_trailer { &mut trailer_impulses } else { &mut impulses };
                let footprint = (vehicle.config.pickup.is_some() || self.native_mixed_ground)
                    .then_some(pickup_suspension::Footprint {
                        shoulder: self.native_mixed_ground && vehicle.config.pickup.is_none(),
                        body: body_ro, query: &self.query_pipeline, bodies: &self.bodies, colliders: &self.colliders,
                    });
                let share = vehicle.config.support_share(index);
                let fz_ref = reference * share;
                let wheel_mass = body_mass * 0.25 * share;
                let id = WheelId::from_debug(&wheel.debug_id);
                if !disabled { radii[id.index()] = wheel.radius; }
                wheel.normal_force = 0.0;
                if !rolling_wheels { vehicle.landing[index].spin = Default::default(); }
                let ray = pavement_seam::cast(wheel, handle, &self.query_pipeline, &self.bodies, &self.colliders,
                    |query| build_suspension_contact_with_collider(wheel, &vehicle.steering, body_ro, query,
                        &self.bodies, &self.colliders, handle, fz_ref, crate::physics::vehicle_collision_groups(false)));
                let measured = match &footprint {
                    Some(probe) => probe.contact(wheel, &vehicle.steering, fz_ref, ray),
                    None => ray,
                }.filter(|(_, hit)| hit.compression > 0.
                    || !vehicle.config.pickup.is_some_and(|p| p.independent_rear)
                    || pickup_suspension::baja_reaches(wheel, body_ro, hit.hit_point, hit.ground_normal));
                let Some((support, mut contact)) = measured else {
                    vehicle.landing[index].terrain.airborne(dt);
                    if vehicle.config.pickup.is_some_and(|p| p.landing_damper) {
                        vehicle.landing[index].airborne(dt);
                    }
                    if thermal && !disabled && let Some(wear) = wear.as_deref_mut() {
                        wheel.thermal = wear.tires[index].cool(dt, ambient_c, longitudinal_speed);
                    }
                    wheel.grounded = false;
                    wheel.compression = 0.0;
                    wheel.compression_ratio = 0.0;
                    // Road wheels use the resolved drivetrain and brake
                    // demand below. Keep the display path for other rigs.
                    if rolling_wheels { continue; }
                    let center = body_ro.position() * wheel.offset
                        + body_ro.rotation() * -Vector::y() * wheel.full_droop_length();
                    let velocity = kinematics::point_velocity(
                        *body_ro.linvel(), *body_ro.angvel(), *body_ro.center_of_mass(), center,
                    );
                    let (forward, _) = kinematics::wheel_basis_world(
                        &wheel.debug_id, body_ro.rotation(), &fl, &fr,
                    );
                    let rolling_speed = velocity.dot(&forward) / wheel.radius.max(0.001);
                    let powered_spin = if wheel.drive && vehicle.vehicle_flags
                        .contains(VehicleStateFlags::ENGINE_ON) {
                        vehicle.throttle * 18.0
                    } else { 0.0 };
                    wheel.wheel_speed += (rolling_speed + powered_spin - wheel.wheel_speed)
                        * (1.0 - (-8.0 * dt).exp());
                    wheel.wheel_speed *= (-16.0 * vehicle.brake * dt).exp();
                    continue;
                };

                if !vehicle.config.tracked {
                    let surface = Surface::from_collider_tag(self.colliders[support].user_data);
                    surfaces[index] = surface;
                    if crate::soft_ground::soft(surface) {
                        let depth = self.soil.read(contact.hit_point.coords.into(), surface, self.simulation_time_s);
                        let base = crate::soft_ground::resistance(depth, all_terrain, vehicle.tires.aired_down);
                        // Even a wide, deflated tire sinks fully in a bottomless rut.
                        let burden = (base * (1. - flotation * (1. - depth))).clamp(0., 1.);
                        resistance[index] = burden;
                        if contact.normal_force > 100. { vehicle.tires.depth = vehicle.tires.depth.max(depth); }
                        // Lower the effective spring support in an existing rut.
                        // Limit travel so the original terrain collider stays usable.
                        let sink = (burden * 0.05).min(contact.compression);
                        vehicle.tires.sink[index] = sink;
                        contact.compression -= sink;
                        contact.compression_ratio = contact.compression / vehicle.config.suspension_max_length;
                        contact.normal_force = (contact.normal_force - wheel.stiffness * sink).max(0.);
                    }
                }
                // BRZ/FR-S: retain compression damping and user tune; soften rebound
                // only in the validated crawl envelope. Above 6 m/s restore stock
                // rebound, including sideways motion during a drift.
                let rebound = contact.suspension_vel > 0.;
                let factory_rebound = if rebound && matches!(vehicle.config.road_hull, Some(crate::road_hulls::RoadHull::Brz)) {
                    let v = body_ro.linvel();
                    brz_crawl_rebound_scale(v.x.hypot(v.z), free_driving)
                } else {
                    1.0
                };
                let scale = vehicle.config.damper_scale[usize::from(rebound)] * factory_rebound
                    * wear.as_deref().map_or(1., |w| w.suspension[index].damping(rebound))
                    * load.map_or(load_damping[usize::from(!id.is_front())],
                        |cargo| cargo.damping(&vehicle.config, index));
                let terrain = &mut vehicle.landing[index].terrain;
                terrain.update(surfaces[index], all_terrain, aired, dt);
                let (spring, scale) = terrain.tune(&vehicle.config, &contact, scale);
                if scale != 1. || spring != contact.compression {
                    // Preserve the physical wheel position, road-normal velocity,
                    // bump stop and impact cap when the spring is preloaded.
                    let alignment = (body_ro.rotation() * Vector::y()).dot(&contact.ground_normal).max(0.35);
                    let support = |stroke, factor| crate::suspension_contact::compute_suspension_force(
                        stroke, contact.suspension_vel, wheel.stiffness, wheel.damping * factor,
                    ) / alignment;
                    let stop = (contact.normal_force - support(contact.compression, 1.)).max(0.);
                    contact.normal_force = (support(spring, scale) + stop).min(2.2 * fz_ref);
                }

                if let Some(pickup) = vehicle.config.pickup.filter(|_| !id.is_front()) {
                    // Rear helpers engage progressively past laden sag. Feed
                    // the result through ARB, contact grip and suspension once.
                    let sag = vehicle.config.suspension_sag;
                    let travel = (vehicle.config.suspension_max_length - sag).max(0.001);
                    let extra = (contact.compression - sag - travel * 0.15).max(0.);
                    let alignment = (body_ro.rotation() * Vector::y()).dot(&contact.ground_normal).max(0.35);
                    let helper = wheel.stiffness * pickup.helper_rate * extra * extra / (travel * alignment);
                    contact.normal_force = (contact.normal_force + helper).min(2.2 * fz_ref);
                }

                // Use a single resolved load for the strut, tire and telemetry.
                // Don't interpret a moving carrier's velocity as landing speed.
                if let Some(pickup) = vehicle.config.pickup.filter(|p| p.landing_damper) {
                    let landing = &mut vehicle.landing[index];
                    if self.colliders[support].parent().is_none_or(|h| self.bodies[h].is_fixed()) {
                        let fraction = if id.is_front() { pickup.empty_front } else { 1. - pickup.empty_front };
                        let alignment = (body_ro.rotation() * Vector::y()).dot(&contact.ground_normal);
                        let speed = -contact.suspension_vel * alignment;
                        let gain = landing.compression(speed);
                        if gain > 0. {
                            let target = pickup_suspension::landing_support(
                                contact.normal_force, fz_ref * 2. * fraction, alignment,
                                speed, wheel.max_length - contact.compression,
                            );
                            contact.normal_force += gain * (target - contact.normal_force);
                        }
                    } else {
                        landing.clear_impact();
                    }
                }

                // On a vessel deck, or when parked on another moving road,
                // measure tire speed relative to the support at the tire.
                if let Some(ground) = self.colliders[support].parent() {
                    let support_body = &self.bodies[ground];
                    let ship_deck = decks.contains(&ground)
                        && contact.ground_normal.dot(&(support_body.rotation() * Vector::y())) > 0.7;
                    if ship_deck || in_park || cable_hold {
                        contact.point_vel -= support_body.velocity_at_point(&contact.hit_point);
                        contact.v_long = contact.point_vel.dot(&contact.forward);
                        contact.v_lat = contact.point_vel.dot(&contact.side);
                    }
                    if ship_deck && !disabled && contact.normal_force > 0.0 {
                        vehicle.vehicle_flags.insert(VehicleStateFlags::DECK_HOLD);
                        if !in_park && !(cable_hold && !id.is_front()) {
                            let normal_speed = contact.point_vel.dot(&contact.ground_normal);
                            let tangent = contact.point_vel - contact.ground_normal * normal_speed;
                            impulses.at_points.push((-tangent * wheel_mass * deck_response, contact.hit_point));
                        }
                    }
                }

                if !vehicle.config.tracked {
                    let tag = self.colliders[support].user_data;
                    let n = contact.ground_normal;
                    if tag == crate::weather::pavement::PAVEMENT_TAG && n.y > 0.8 {
                        pavement_grade[index] = Some(n.x.hypot(n.z) / n.y);
                    }
                }
                parking_ground[index] = Some(support);
                compression[index] = Some(contact.compression);
                loads[index] = contact.normal_force;
                wheel.grounded = true;
                wheel.compression = contact.compression;
                wheel.compression_ratio = contact.compression_ratio;

                let friction = vehicle.config.mu_base * if road_nos { 1.14 } else { 1.0 };
                contacts.push(contact.tire_patch(wheel, body_ro, friction, vehicle.brake));
                suspension_contacts.push((index, contact));
            }

            axle_forces::redistribute(&vehicle.config, body_ro.linvel().norm(), reference, &compression, &mut loads);
            // One resolved load drives the strut, tire limits and telemetry.
            for &(index, ref contact) in &suspension_contacts {
                let force = loads[index];
                wheels[index].normal_force = force;
                let target = if vehicle.config.trailer_mount(index) { &mut trailer_impulses } else { &mut impulses };
                target.at_points.push((contact.ground_normal * force * dt, contact.apply_point));
            }
            // Share the overhead check between the rain and wind responses.
            // Parked cars stay parked, and tunnel ceilings shield every wheel.
            let position = *body_ro.translation();
            let wetness = crate::weather::road_wetness(self.simulation_time_s, position.x, position.z);
            let ambient = self.relief.air(position, crate::weather::wind(self.simulation_time_s, position.x, position.z));
            let wind = tornado.as_ref().map_or(ambient, |v| v.wind_at(ambient, position));
            let windy = wind.norm_squared() > 4. && body_ro.linvel().norm_squared() > 1.;
            let near_stream = self.runoff.is_some_and(|fall| fall.near(position.x, position.z))
                && pavement_grade.iter().any(Option::is_some);
            let updraft = tornado.as_ref().map_or(0., |v| v.updraft(position, body_ro.linvel().y, body_mass));
            let exposed = !vehicle.config.tracked && (wetness > 0. || windy || near_stream || updraft > 0.)
                && self.query_pipeline.cast_ray(
                    &self.bodies, &self.colliders,
                    &Ray::new(Point::from(position), Vector::y()),
                    120.0, false, QueryFilter::only_fixed().exclude_sensors(),
                ).is_none();
            if exposed && !disabled && updraft > 0. {
                impulses.linear.push(Vector::y() * (updraft * body_mass * dt));
            }
            if exposed && windy && !disabled {
                let [_, half_height, half_length] = vehicle.config.chassis_half_extents;
                let area = 2. * half_length * (2. * half_height).max(1.1);
                let center = body_ro.center_of_mass() + Vector::y() * (half_height * 0.45);
                let shelter = self.query_pipeline.cast_ray(
                    &self.bodies, &self.colliders, &Ray::new(center, -wind.normalize()),
                    35., false, QueryFilter::only_fixed().exclude_sensors(),
                ).map_or(1., |(_, distance)| (distance / 35.).clamp(0., 1.));
                let force = crate::weather::side_force(body_ro, wind, area, false);
                impulses.at_points.push((force * (shelter * dt), center));
            }
            for (contact, &(index, _)) in contacts.iter_mut().zip(&suspension_contacts) {
                let impulses = if vehicle.config.trailer_mount(index) { &mut trailer_impulses } else { &mut impulses };
                let share = vehicle.config.support_share(index);
                let fz_ref = reference * share;
                // Load sensitivity has one owner, after load redistribution.
                // Previously the contact builder computed this and we overwrote it.
                contact.set_resolved_load(
                    loads[index], fz_ref, vehicle.config.load_sensitivity,
                );
                let surface = surfaces[index];
                let mut road_rain = 0.;
                let mut depth = 0.;
                if exposed {
                    // Keep the same longitudinal and lateral budget for both
                    // axles. ABS and traction control see the reduced limits.
                    let grade = pavement_grade[index];
                    let [x,_,z] = contact.hit_point;
                    let rain = if grade.is_some() && wetness > 0. {
                        crate::weather::road_wetness(self.simulation_time_s,x,z)
                    } else { wetness };
                    road_rain = rain;
                    let loss = rain * match surface {
                        Surface::Firm => 0.10,
                        Surface::Sand => 0.04,
                        Surface::Mud => 0.14,
                        Surface::Grass => 0.22,
                        Surface::Dirt => 0.12,
                    };
                    depth = grade.map_or(0., |slope| crate::weather::pavement::depth(
                        self.runoff, contact.hit_point, slope, rain));
                    let water = crate::weather::pavement::loss(depth, contact.v_long);
                    let i = index;
                    vehicle.water_lift[i] = crate::weather::pavement::lift(
                        previous_lift[i], depth, contact.v_long, contact.normal_force / fz_ref.max(1.), dt);
                    contact.mu_long *= 1.0 - loss - water;
                    contact.mu_lat *= 1.0 - 0.75 * loss - water;
                }
                if !exposed && previous_lift[index] > 0. {
                    vehicle.water_lift[index] = crate::weather::pavement::lift(previous_lift[index],0.,0.,1.,dt);
                }
                if (aired || setup != crate::vehicle_tuning::TireSetup::STOCK) && matches!(surface, Surface::Firm) {
                    let (long, lat) = setup.contact_grip(contact.wheel.is_front(), road_rain, depth,
                        contact.normal_force / fz_ref.max(1.), aired);
                    contact.mu_long *= long;
                    contact.mu_lat *= lat;
                }
                // Use the preceding completed substep for a single friction budget
                // shared by braking, turn-in, drive torque, ABS and traction control.
                if thermal && let Some(wear) = wear.as_deref() {
                    moisture[index] = road_rain.max(depth);
                    let grip = wear.tires[index].grip(rubber, moisture[index]);
                    contact.mu_long *= grip;
                    contact.mu_lat *= grip;
                }
                let support = 1. - vehicle.water_lift[index];
                contact.mu_long *= support;
                contact.mu_lat *= support;
                if matches!(surface, Surface::Firm) && rolling > 0. {
                    let drag = -rolling * contact.normal_force * dt * (contact.v_long / 2.).clamp(-1., 1.);
                    impulses.at_points.push((Vector::from(contact.forward) * drag, Point::from(contact.hit_point)));
                }
                if !matches!(surface, Surface::Firm) {
                    let tire = surface.tire_response(all_terrain);
                    let (drive, lateral, drag_scale) = setup.loose_response(surface, aired);
                    contact.mu_long *= tire.drive_grip * drive;
                    contact.mu_lat *= tire.lateral_grip * lateral;
                    let rut = resistance[index];
                    let bog = ((rut - 0.06) / 0.94).clamp(0., 1.);
                    contact.mu_long *= 1. - 0.97 * bog;
                    contact.mu_lat *= 1. - 0.35 * bog;
                    let drag = drag_scale * tire.rolling_impulse(contact.v_long, contact.normal_force, dt)
                        - (contact.v_long / 0.45).clamp(-1., 1.) * contact.normal_force * bog * 0.52 * dt;
                    impulses.at_points.push((Vector::from(contact.forward) * drag, Point::from(contact.hit_point)));
                }
                // A locked rear tire slides along the direction of travel.
                // Fade out rolling cornering grip as the cable saturates this
                // wheel's loaded longitudinal capacity. Keep the front free.
                if !contact.wheel.is_front() && cable > 0.
                    && !guarding && contact.grounded && contact.normal_force > 100. {
                    let capacity = (contact.mu_long * contact.normal_force).max(1.);
                    let demand = vehicle.config.brake_force * cable * 0.5 * share;
                    let lock = ((demand / capacity - 0.72) / 0.28).clamp(0.,1.);
                    let rolling = ((contact.v_long.abs() - 3.) / 4.).clamp(0.,1.);
                    // A high-speed entry needs much less provocation. Leave
                    // reserve for countersteer and for the grip recovery.
                    let scrub = (0.72 - (longitudinal_speed.abs() - 11.) * 0.04).clamp(0.12, 0.72);
                    contact.mu_lat *= 1. - scrub * lock * rolling;
                }
                if guarding && handbrake>0.2 && longitudinal_speed.abs()>8.0
                    && matches!(contact.wheel,WheelId::RL|WheelId::RR) {contact.mu_lat*=0.75;}
            }

            // Sample the road under load, independent of pitch under power.
            let mut support = 0;
            let mut slope = 0.;
            for patch in &contacts {
                if patch.grounded && patch.normal_force > 100. {
                    slope += patch.forward[1];
                    support += 1;
                }
            }
            vehicle.powertrain.grade = if support >= 2 { slope / support as f32 } else { 0. };
            // Automatic transfer case. Use the same loaded contacts for drive
            // selection, traction control, wheel telemetry and torque division.
            let mut differential = vehicle.config.differential;
            if matches!(differential, Differential::AllWheel { .. }) {
                let trail = contacts.iter().zip(&suspension_contacts).any(|(p, &(i, _))| {
                    !vehicle.config.trailer_mount(i) && p.grounded && p.normal_force >= 100.
                        && !matches!(surfaces[i], Surface::Firm)
                });
                // Share climbing torque across both axles on steep pavement.
                // Keep the case engaged across small grade fluctuations.
                let engaged = wheels.iter().any(|w| w.drive && w.steer);
                let climbing = vehicle.config.pickup.is_some() && support >= 3
                    && vehicle.powertrain.grade >= if engaged { 0.05 } else { 0.08 };
                // An empty bed leaves little weight over the drive axle.
                // Share a hard launch until road speed builds or the driver lifts.
                let launch = vehicle.config.pickup.is_some() && support >= 3
                    && vehicle.powertrain.gear > 0 && handbrake < 0.05 && brake < 0.05
                    && longitudinal_speed >= -0.35
                    && if engaged { throttle >= 0.60 && longitudinal_speed < 10. }
                       else { throttle >= 0.80 && longitudinal_speed < 8. };
                let four_wheel = vehicle.trail.drives_front(trail || climbing || launch);
                for (i, wheel) in wheels.iter_mut().enumerate() {
                    wheel.drive = !vehicle.config.trailer_mount(i)
                        && (four_wheel || !WheelId::from_debug(&wheel.debug_id).is_front());
                }
                for (patch, &(i, _)) in contacts.iter_mut().zip(&suspension_contacts) {
                    patch.drive = wheels[i].drive;
                }
                if !four_wheel { differential = Differential::Open; }
            }

            // Account for the additional driven axle and transfer case under
            // load. Calibrated against the same vehicle launching on pavement.
            let efficiency = if matches!(differential, Differential::AllWheel { .. }) { 0.85 } else { 1. };
            // Low range limits powered road speed. Coasting and gravity remain free.
            let range_output = if limping || engine_resources.reduction > 1. {
                ((drive_top_speed - longitudinal_speed.abs()) / 1.5).clamp(0., 1.)
            } else { 1. };
            let ctx = SolveContext {
                dt, mass: body_mass,
                engine_force: vehicle.config.engine_force * range_output * efficiency * ram_force * vehicle.powertrain.power_multiplier * if vehicle.config.tracked && vehicle.powertrain.gear!=0 {vehicle.powertrain.drive_ratio_multiplier.max(steer_input.abs()*0.85)}else{vehicle.powertrain.drive_ratio_multiplier},
                brake_force: if solo { vehicle.config.brake_force * body_mass / vehicle.config.mass }
                    else { vehicle.config.brake_force },
                abs_enabled: vehicle.vehicle_flags.contains(VehicleStateFlags::ABS),
                tcs_enabled: vehicle.vehicle_flags.contains(VehicleStateFlags::TCS),
                abs_limit: vehicle.config.abs_nx_limit,
                tcs_limit: vehicle.config.tcs_nx_limit * if vehicle.cockpit.enabled && vehicle.cockpit.assist == 1 { 1.15 } else { 1.0 },
                driven_wheels: wheels.iter().take(4).filter(|wheel| wheel.drive).count().max(1) as f32,
                base_front_bias: brake_bias, bias_gain: 0.25,
                wheelbase: cfg.wheelbase, mu_base: vehicle.config.mu_base,
            };
            let power = &mut vehicle.powertrain;
            let eligible = !disabled && !vehicle.config.tracked && power.running && power.gear > 0;
            let forward_ready = !disabled && !vehicle.config.tracked && power.running
                && power.gear >= 0 && power.manual_gear != Some(0);
            if !forward_ready || power.grade < 0.04 || longitudinal_speed.abs() > 0.35
                || throttle.abs() > 0.001 || handbrake > 0. {
                power.hill_hold_s = 0.;
            } else if brake > 0.5 {
                power.hill_hold_s = 1.3;
            } else {
                power.hill_hold_s = (power.hill_hold_s - dt).max(0.);
            }
            let hold = if power.hill_hold_s > 0. { 1. } else { 0. };
            let drag = if eligible && longitudinal_speed > 1. {
                let rpm = ((power.rpm - engine_resources.idle_rpm) / engine_resources.redline_rpm).clamp(0., 1.);
                let gear = engine_resources.gear_ratios[(power.gear as usize - 1).min(5)];
                // Let an automatic coast freely near idle on level ground.
                let overrun = ((longitudinal_speed - 5.) / 12.).clamp(0., 1.);
                body_mass * rpm * gear * engine_resources.reduction * (0.65 * overrun + (-power.grade * 4.).clamp(0., 0.8))
            } else { 0. };
            let service = pedal.max(hold).max(vehicle.powertrain.direction_brake);
            let pickup = vehicle.config.pickup.is_some();
            let pressure = if pickup {
                if let Some(trailer) = self.trailers.get_mut(&handle) {
                    // The trailer reads the physical pedal directly. Forward only
                    // stronger cruise, direction-change or hill-hold pressure.
                    trailer.service_assist = if service > vehicle.brake { service } else { 0. };
                }
                service * vehicle.brake_heat.effectiveness()
            } else { service };
            let control = ControlInput {
                throttle: if pivot_demand {0.0}else{
                    vehicle.powertrain.drive_throttle * (1. - cable)
                },
                brake: pressure.max(vehicle.cockpit.drift.pitch), handbrake, steer: steer_input,
            };
            let mut assisted = control;
            let mut demand = [0.; MAX_WHEELS / 2];
            let (traction, mut tire_impulses, work) = if vehicle.config.axles.is_some() && !solo {
                let solved = axle_forces::solve(&vehicle.config, &ctx, &control, pressure,
                    &mut contacts, suspension_contacts.iter().map(|(i, _)| *i), radii,
                    &mut vehicle.rotors, differential, vehicle.trail.lock, drag);
                vehicle.powertrain.axle_slip = solved.axle_slip;
                demand = solved.demand;
                (solved.traction, solved.impulses, solved.brake_work)
            } else {
                let traction = assess_drive(&ctx, &control, &contacts);
                if !vehicle.config.tracked {
                    assisted.throttle = cornering_throttle(&ctx, &control, &contacts);
                }
                demand.fill(assisted.throttle * ctx.engine_force / ctx.driven_wheels);
                let rotors = vehicle.rotors.first_chunk_mut::<4>().unwrap();
                let locked = vehicle.trail.lock != crate::trail_drive::Lock::Off;
                let solved = if vehicle.config.tracked {
                    crate::tracked_drive::solve(&ctx,control.throttle,steer_input,control.brake.max(control.handbrake),drive_top_speed,&contacts)
                } else if locked {
                    crate::trail_drive::solve_locked(vehicle.trail.lock, &ctx, &assisted, &mut contacts,
                        radii, rotors, differential, drag)
                } else {
                    solve_axle_with_drag(&ctx, &assisted, &mut contacts, radii, rotors,
                        differential, drag).impulses
                };
                let work = if pickup {
                    crate::brake_heat::pickup_work(&ctx, &assisted, pressure, locked, &contacts, &solved)
                } else { 0. };
                vehicle.powertrain.axle_slip = contacts.iter().filter(|p| p.drive && p.grounded)
                    .map(|p| rotors[p.wheel.index()].slip_speed(radii[p.wheel.index()]))
                    .sum::<f32>() / ctx.driven_wheels;
                (traction, solved, work)
            };
            vehicle.cockpit.traction_active = traction.control_active
                || assisted.throttle.abs() + 1.0e-5 < control.throttle.abs();
            if pickup {
                vehicle.brake_heat.advance(crate::brake_heat::BrakeSet::Pickup, work, longitudinal_speed, dt);
            }
            if matches!(vehicle.trail.range, crate::trail_drive::Range::High | crate::trail_drive::Range::Low)
                && matches!(differential, Differential::AllWheel { .. }) && !disabled && !stunned {
                // The transfer case couples the steering axle to the first
                // powered rear pair once. A missing mount must not silently
                // enlist a different axle or a passive trailer wheel.
                let complete = suspension_contacts.iter().take(4).map(|(i, _)| *i).eq(0..4)
                    && contacts.iter().take(4).all(|p| p.grounded && p.normal_force >= 50.);
                let count = if complete && tire_impulses.len() >= 4 { 4 } else { 0 };
                vehicle.windup.couple(&ctx, &assisted, &contacts[..count],
                    surfaces.first_chunk::<4>().unwrap(), &mut tire_impulses[..count]);
            } else {
                vehicle.windup = Default::default();
            }
            // A sustained full pull can hold the rear contact patches on a
            // grade. Only transmission P also locks driven front wheels.
            // A drift pulse never parks the car. Anchor checks wheel speed,
            // load and available grip before replacing a rolling impulse.
            if in_park || cable_hold {
                let loaded = contacts.iter().zip(&suspension_contacts)
                    .filter(|(p, _)| p.grounded && p.normal_force >= 50.);
                for ((patch, &(i, _)), impulse) in loaded.zip(&mut tire_impulses) {
                    if patch.wheel.is_front() && !(in_park && patch.drive) { continue; }
                    let Some(ground) = parking_ground[i] else { continue };
                    let support = &self.colliders[ground];
                    let point = Point::from(patch.hit_point);
                    let axes = [Vector::from(patch.forward), Vector::from(patch.side)];
                    let relative_velocity = axes[0] * patch.v_long + axes[1] * patch.v_lat;
                    let limits = [(patch.mu_long * patch.normal_force).min(vehicle.config.brake_force * 0.5 * vehicle.config.support_share(i)),
                        patch.mu_lat * patch.normal_force];
                    if let Some((anchor, j)) = crate::parking_tire::Anchor::impulse(
                        previous_parking[i], ground, support.position(), point,
                        relative_velocity, axes, patch.normal_force, limits, dt,
                    ) {
                        vehicle.parking_tires[i] = Some(anchor);
                        impulse.impulse = j.into();
                    }
                }
            }
            if rolling_wheels {
                // Each missing mount keeps its own spin. The ordinary axle
                // solve already redistributed torque to loaded axles and
                // locked partners, so those shares cannot be spent twice.
                if wheels.iter().any(|w| !w.grounded) {
                    let powered = wheels.iter().filter(|w| w.drive).count().max(1) as f32;
                    let lifted = !contacts.iter().any(|p| p.drive && p.grounded && p.normal_force >= 50.);
                    for (i, wheel) in wheels.iter_mut().enumerate().filter(|(_, w)| !w.grounded) {
                        let front = WheelId::from_debug(&wheel.debug_id).is_front();
                        let locked = match vehicle.trail.lock {
                            crate::trail_drive::Lock::Both => true,
                            crate::trail_drive::Lock::Rear => !front,
                            crate::trail_drive::Lock::Off => false,
                        };
                        let drive = if !wheel.drive || vehicle.config.trailer_mount(i) || in_park {
                            0.
                        } else if lifted {
                            ctx.engine_force * control.throttle / powered
                        } else if locked && loads[i ^ 1] >= 50. {
                            0.
                        } else {
                            demand[i / 2]
                        };
                        let bias = if front { ctx.base_front_bias } else { 1. - ctx.base_front_bias };
                        let cable = if front { 0. } else { control.handbrake };
                        let brake = ctx.brake_force * 0.5 * vehicle.config.support_share(i)
                            * (bias * control.brake).max(cable);
                        let speed = vehicle.landing[i].spin.fly(
                            longitudinal_speed, drive, brake, ctx.tcs_enabled, dt,
                        );
                        wheel.wheel_speed = speed / wheel.radius.max(0.001);
                    }
                }
                let loaded = contacts.iter().zip(&suspension_contacts)
                    .filter(|(p, _)| p.grounded && p.normal_force >= 50.);
                for ((patch, &(i, _)), impulse) in loaded.zip(&mut tire_impulses) {
                    let spin = &mut vehicle.landing[i].spin;
                    if in_park || vehicle.parking_tires[i].is_some() {
                        *spin = Default::default();
                        continue;
                    }
                    let rotor = vehicle.rotors[i].slip_speed(wheels[i].radius);
                    spin.contact(patch, impulse, rotor, &ctx, &control);
                }
            }
            let slipping_drive = traction.saturated || contacts.iter().any(|patch| patch.drive && patch.grounded
                && patch.tire_state == crate::aven_tire::state::TireState::Slide);
            vehicle.cockpit.observe_traction(dt, traction.grounded, slipping_drive, vehicle.powertrain.running);
            vehicle.vehicle_flags.set(VehicleStateFlags::TCS, vehicle.cockpit.tcs_enabled(ctx.tcs_enabled));
            // Normal cars turn through tire contact forces. Active Guard Boost
            // adds bounded ground-only stability/drift assistance; tracked
            // vehicles use their own pivot assist. No airborne steering.
            for (patch, &(index, _)) in contacts.iter().zip(&suspension_contacts) {
                let wheel = &mut wheels[index];
                wheel.tire_state = patch.tire_state;
                if !disabled && !vehicle.config.tracked {
                    let share = vehicle.config.support_share(index);
                    let slip = vehicle.rotors[index].slip_speed(wheel.radius)
                        + vehicle.landing[index].spin.slip;
                    // A cable position is a request, not a locked rotor. Compare the
                    // braking force left after drive with the loaded grip budget.
                    let axle_share = if patch.wheel.is_front() { ctx.base_front_bias * 0.5 }
                        else { (1. - ctx.base_front_bias) * 0.5 };
                    let cable = if patch.wheel.is_front() { 0. } else { control.handbrake };
                    let service = if ctx.abs_enabled { 0. } else { control.brake * axle_share };
                    let drive = if patch.drive {
                        (demand[index / 2] * patch.v_long.signum()).max(0.)
                    } else { 0. };
                    let locked = brake_breaks_grip(ctx.brake_force * share, cable, service, drive,
                        patch.mu_long * patch.normal_force);
                    if thermal && let Some(wear) = wear.as_deref_mut() {
                        // The solver owns slip, lock and load. Read each physical
                        // patch once, including passive axles and touchdown slip.
                        let loaded = patch.grounded && patch.normal_force >= 50.;
                        let sample = crate::tire_thermals::Contact {
                            load: if loaded { patch.normal_force / (reference * share).max(1.) } else { 0. },
                            long: patch.v_long, lateral: patch.v_lat, spin: slip, locked,
                            brake: control.brake, pavement: matches!(surfaces[index], Surface::Firm),
                            water: moisture[index],
                        };
                        wheel.thermal = wear.tires[index].advance(dt, ambient_c, rubber, sample);
                    }
                    let (age, intensity) = skid_sample(previous_skid[index], dt,
                        patch.grounded, patch.normal_force, patch.v_long, patch.v_lat, locked,
                        slip);
                    vehicle.cockpit.skid_seconds[index] = age;
                    if crate::soft_ground::soft(surfaces[index]) {
                        let force = demand[index / 2].abs();
                        let excess = if patch.drive && control.brake < 0.05 && control.handbrake < 0.05 {
                            let demand = force / (patch.mu_long * patch.normal_force).max(1.);
                            (slip.abs() / 4.).max((demand - 1.).max(0.) * if ctx.tcs_enabled { 0.35 } else { 1. })
                        } else { 0. };
                        let rate = crate::soft_ground::digging(surfaces[index], patch.v_long,
                            assisted.throttle, excess, patch.normal_force, vehicle.tires.aired_down,
                            all_terrain);
                        self.soil.cut(patch.hit_point, surfaces[index], self.simulation_time_s, rate * (1. - flotation) * dt);
                    }
                    // Loose ground can trigger the slip lamp, but cannot take a rubber decal.
                    wheel.skid_intensity = if matches!(surfaces[index], Surface::Firm) { intensity } else { 0. };
                }
            }
            // Solvers return one impulse per loaded patch in registration
            // order. A dropped ray must never move the next impulse to the cab.
            let mut loaded_mounts = contacts.iter().zip(&suspension_contacts)
                .filter(|(p, _)| p.grounded && p.normal_force >= 50.)
                .map(|(_, (i, _))| *i);
            for impulse in tire_impulses {
                let impulses = if trailer_body.is_some()
                    && loaded_mounts.next().is_some_and(|i| vehicle.config.trailer_mount(i)) {
                    &mut trailer_impulses
                } else { &mut impulses };
                let j: Vector<Real> = impulse.impulse.into();
                match impulse.at_point {
                    Some(point) => impulses.at_points.push((j, Point::from(point))),
                    None => impulses.linear.push(j),
                }
            }
            let body = self.bodies.get_mut(handle).unwrap();
            if vehicle.config.tracked && vehicle.config.engine_force>0.0 && vehicle.powertrain.running && vehicle.powertrain.gear != 0
                && contacts.iter().filter(|p|p.grounded && p.normal_force>0.0).count()>=2 {
                crate::tracked_drive::apply_pivot(
                    body, body_mass, vehicle.config.chassis_half_extents,
                    steer_input, control.brake.max(control.handbrake), dt,
                );
            }
            if road_nos && contacts.iter().filter(|p| p.grounded && p.normal_force > 0.0).count() >= 2 {
                let axis = body.rotation() * Vector::z();
                let roll_rate = body.angvel().dot(&axis);
                let [x, y, _] = vehicle.config.chassis_half_extents;
                let inertia = body_mass * (x*x + y*y) / 3.0;
                body.apply_torque_impulse(axis * (-roll_rate * 1.8).clamp(-3.0, 3.0) * inertia * dt, true);
            }
            if guarding && contacts.iter().filter(|p|p.grounded&&p.normal_force>0.0).count()>=2 {
                // Bounded angular impulses resist rollover without snapping the
                // pose or zeroing yaw. Ebrake retains a steerable, controlled arc.
                let up=body.rotation()*Vector::y();
                let angular=*body.angvel();
                let extent=vehicle.config.chassis_half_extents;
                let inertia=body_mass*(extent[0].powi(2)+extent[2].powi(2))/3.0;
                let correction=up.cross(&Vector::y())*2.5-vector![angular.x,0.0,angular.z]*1.4;
                let correction=correction.cap_magnitude(5.0)*inertia*dt;
                body.apply_torque_impulse(correction,true);
                if handbrake>0.2 && longitudinal_speed.abs()>8.0 {
                    let desired=-steer_input*(0.45+longitudinal_speed.abs()*0.01).min(1.4);
                    let torque=((desired-angular.y)*inertia/0.35).clamp(-inertia*3.0,inertia*3.0);
                    body.apply_torque_impulse(Vector::y()*torque*dt,true);
                }
            }
            let velocity = *body.linvel();
            let planar_speed=(velocity.x*velocity.x+velocity.z*velocity.z).sqrt();
            if planar_speed>0.001 {
                let force=vehicle.config.resources.road_resistance(vehicle.config.engine_force,body_mass,vehicle.config.linear_damping,vehicle.config.max_speed*ram_speed*nos_speed,planar_speed,contacts.iter().any(|p|p.grounded));
                let aero=vehicle.config.resources.road_resistance(vehicle.config.engine_force,body_mass,vehicle.config.linear_damping,vehicle.config.max_speed*ram_speed*nos_speed,planar_speed,false);
                // Scoring only. Require all physical contacts on pavement, even in
                // solo driving. Keep the multiplayer drag calculation separate.
                if road_vehicle && !disabled && !stunned && !in_park && parking == 0.
                    && longitudinal_speed >= crate::drafting::DRIFT_MIN_SPEED
                    && pavement_grade[..wheels.len()].iter().all(Option::is_some)
                {
                    self.drafting.drift_road.insert(handle);
                }
                let paved = !disabled && longitudinal_speed >= crate::drafting::MIN_SPEED
                    && pavement_grade.iter().flatten().count() >= 2;
                let reduction = if paved && multiplayer {
                    self.drafting.paved.insert(handle);
                    self.drafting.relief(handle)
                } else { 0. };
                let force=(force-aero*reduction).max(0.0);
                let impulse=(force*dt).min(body_mass*planar_speed);
                impulses.linear.push(vector![-velocity.x/planar_speed*impulse,0.0,-velocity.z/planar_speed*impulse]);
            }
            let speed = (velocity.x * velocity.x + velocity.z * velocity.z).sqrt();
            let brake_hold = !in_park && !cable_hold && service.max(vehicle.cockpit.drift.pitch).max(control.handbrake) > 0.8
                && control.throttle.abs() < 0.001 && speed < 0.08;
            if brake_hold {
                // A near-rest brake hold only removes planar drift/yaw. It does
                // not freeze suspension motion, pitch or roll, or affect launch.
                body.set_linvel(vector![0.0, velocity.y, 0.0], true);
                let angular = *body.angvel();
                body.set_angvel(vector![angular.x, 0.0, angular.z], true);
            }
            let supported_bike = vehicle.config.motorcycle && loads[..2].iter().sum::<f32>() >= 100.
                && loads[2..].iter().sum::<f32>() >= 100.;
            if vehicle.config.motorcycle {
                vehicle.balance.assist(body, &vehicle.config, supported_bike, dt);
            }
            impulses.apply(body);
            if brake_hold && supported_bike {
                let v = *body.linvel();
                if v.x.hypot(v.z) < 0.08 {
                    let a = *body.angvel();
                    body.set_linvel(vector![0., v.y, 0.], true);
                    body.set_angvel(vector![a.x, 0., a.z], true);
                }
            }
            if let Some(deck) = trailer_body {
                trailer_impulses.apply(&mut self.bodies[deck]);
            }
        }
    }

    /// Publish wheels, chassis and debug geometry from the same final body pose.
    /// Ground casts measure contact only; they never apply a second force.
    pub(crate) fn refresh_vehicle_wheel_snapshots(&mut self) -> bool {
        let chassis_debug = self.debug_flags.contains(DebugFlags::CHASSIS);
        let wheel_debug = self.debug_flags.contains(DebugFlags::WHEELS);
        let ray_debug = self.debug_flags.contains(DebugFlags::RAYS);
        let slip_debug = self.debug_flags.contains(DebugFlags::SLIP);
        let load_debug = self.debug_flags.contains(DebugFlags::LOAD_BARS);
        let trace_enabled = contact_trace_enabled();
        let trace_now = trace_enabled
            && CONTACT_TRACE_TICK.fetch_add(1, Ordering::Relaxed) % 60 == 0;

        for (&handle, wheels) in self.wheels.iter_mut() {
            let Some(body) = self.bodies.get(handle) else { continue };
            let Some(player_id) = self.body_to_player.get(&handle) else { continue };
            let Some(vehicle) = self.vehicles.get(player_id) else { continue };
            let pos = body.position();
            let (mut fl, mut fr) = solve_steering(&steering_config(vehicle), &pos.rotation, vehicle.steer_angle);
            if let Some(health) = self.vehicle_health.get(player_id) {
                health.road_wear.align_front(&mut fl, &mut fr);
            }
            if chassis_debug {
                self.debug_overlay.chassis.push(DebugChassis {
                    // Debug box center must match the translated collider, not
                    // the body/model origin (different for Supra and Tank).
                    player_id: player_id.clone(), position: p3(pos * Point::from(vehicle.config.chassis_com_offset)),
                    rotation: [pos.rotation.i, pos.rotation.j, pos.rotation.k, pos.rotation.w],
                    half_extents: vehicle.config.chassis_half_extents,
                });
            }
            let mut grounded_count = 0;
            let mut driven_contacts = 0;
            let mut support = 0.0;
            let mut trace_wheels = String::new();
            for (mount, wheel) in wheels.iter_mut().enumerate() {
                let on_trailer = vehicle.config.trailer_mount(mount);
                let (handle, body) = if on_trailer {
                    let h = self.semis[&handle];
                    (h, &self.bodies[h])
                } else { (handle, body) };
                let pos = body.position();
                let footprint = (vehicle.config.pickup.is_some() || self.native_mixed_ground)
                    .then_some(pickup_suspension::Footprint {
                        shoulder: self.native_mixed_ground && vehicle.config.pickup.is_none(),
                        body, query: &self.query_pipeline, bodies: &self.bodies, colliders: &self.colliders,
                    });
                let origin = pos * wheel.offset;
                if vehicle.carried_by.is_some() {
                    // Straps fix the real chassis to the deck. A road cast or a
                    // world-speed-driven wheel RPM would make the cargo roll.
                    wheel.world_center = p3(pos * point![wheel.offset.x, vehicle.config.nominal_wheel_center_y(), wheel.offset.z]);
                    wheel.world_rotation = [pos.rotation.i, pos.rotation.j, pos.rotation.k, pos.rotation.w];
                    wheel.grounded = true;
                    wheel.normal_force = 0.;
                    wheel.compression = vehicle.config.suspension_sag;
                    wheel.compression_ratio = wheel.compression / vehicle.config.suspension_max_length;
                    wheel.steer_angle = 0.;
                    wheel.wheel_speed = 0.;
                    wheel.skid_intensity = 0.;
                    wheel.tire_contact = None;
                    continue;
                }
                let reach = wheel.ground_ray_length();
                let ground = pavement_seam::cast(wheel, handle, &self.query_pipeline, &self.bodies, &self.colliders,
                    |query| cast_wheel_ground(wheel, body, query, &self.bodies, &self.colliders, handle,
                        crate::physics::vehicle_collision_groups(false)));
                let ground = footprint.as_ref()
                    .and_then(|probe| probe.edge(wheel, ground.as_ref().map(|h| h.compression)))
                    .map(|(_, hit)| hit).or(ground)
                    .filter(|hit| hit.compression > 0.
                        || !vehicle.config.pickup.is_some_and(|p| p.independent_rear)
                        || pickup_suspension::baja_reaches(wheel, body, hit.hit_point, hit.ground_normal));
                let hit_point = ground.as_ref().map(|hit| hit.hit_point);
                let strut = pos.rotation * -Vector::y();
                let center = if let Some(hit) = &ground {
                    wheel.grounded = true;
                    let sink = vehicle.tires.sink[mount];
                    wheel.compression = (hit.compression - sink).max(0.);
                    wheel.compression_ratio = if sink > 0. {
                        wheel.compression / vehicle.config.suspension_max_length
                    } else { hit.compression_ratio };
                    origin + strut * (wheel.full_droop_length() - wheel.compression)
                } else {
                    wheel.grounded = false;
                    wheel.normal_force = 0.0;
                    wheel.compression = 0.0;
                    wheel.compression_ratio = 0.0;
                    origin + strut * wheel.full_droop_length()
                };
                wheel.world_center = p3(center);
                wheel.tire_contact = ground.as_ref().filter(|hit| wheel.skid_intensity>0.01 &&
                    self.coast.as_ref().is_none_or(|coast| coast.dry_contact(hit.hit_point.x, hit.hit_point.y, hit.hit_point.z)))
                    .map(|hit|[hit.hit_point.x,hit.hit_point.y,hit.hit_point.z,
                        hit.surface_normal.x,hit.surface_normal.y,hit.surface_normal.z,wheel.skid_intensity]);
                // Use the same bounded spring travel for forces and wheel presentation.
                // This refresh runs once after integration, with no extra lift,
                // force, smoothing or frontend suspension compensation.
                let (raw_forward, _) = kinematics::wheel_basis_world(
                    &wheel.debug_id, &pos.rotation, &fl, &fr,
                );
                let local_forward = pos.rotation.inverse() * raw_forward;
                wheel.steer_angle = if wheel.steer {
                    local_forward.x.atan2(local_forward.z)
                } else { 0.0 };
                wheel.world_rotation = wheel_pose_rotation(
                    pos.rotation, raw_forward, ground.as_ref().filter(|_| {
                        vehicle.config.tracked || vehicle.config.axles.is_some() || vehicle.config.pickup.is_some_and(|p| p.independent_rear)
                    }).map(|hit| hit.ground_normal),
                    wheel.steer_angle,
                );
                // Apply local roll after steering. Opposite signs keep both tops
                // inboard without moving the centers or rotating the contact ray.
                let tilt = vehicle.config.tire_setup.tilt(wheel.steer);
                if tilt > 0. {
                    let [x,y,z,w] = wheel.world_rotation;
                    let (s,c) = (0.5 * tilt.to_radians() * wheel.offset.x.signum()).sin_cos();
                    wheel.world_rotation = [x*c+y*s, y*c-x*s, z*c+w*s, w*c-z*s];
                }
                let normal = ground.as_ref().map_or_else(Vector::y, |hit| hit.ground_normal);
                let (forward, side) = planar_wheel_basis(raw_forward, normal);
                let velocity = kinematics::point_velocity(
                    *body.linvel(), *body.angvel(), *body.center_of_mass(),
                    hit_point.unwrap_or(center),
                );
                let (v_long, v_lat) = kinematics::slip_components(velocity, forward, side);
                // A snapshot ray can hit before the first loaded solve.
                // Preserve the actual free speed until that contact acts.
                let spin = vehicle.landing[mount].spin;
                if wheel.grounded && !spin.airborne() {
                    let slip = vehicle.rotors[mount].slip_speed(wheel.radius) + spin.slip;
                    wheel.wheel_speed = (v_long + slip) / wheel.radius.max(0.001);
                }
                let slip_angle = v_lat.atan2(v_long.abs().max(0.1));
                let slip_ratio = (wheel.wheel_speed * wheel.radius - v_long) / v_long.abs().max(1.0);

                if ray_debug {
                    self.debug_overlay.suspension_rays.push(DebugRay {
                        player_id: player_id.clone(), origin: p3(origin), direction: [strut.x, strut.y, strut.z],
                        length: reach, hit: hit_point.map(p3),
                        color: if wheel.grounded { [0.0, 1.0, 0.0] } else { [1.0, 0.0, 0.0] },
                    });
                }
                if wheel_debug {
                    self.debug_overlay.wheels.push(DebugWheel {
                        player_id: player_id.clone(), id: if mount < 4 { wheel.debug_id.clone() } else { format!("{}{}", wheel.debug_id, mount / 2) },
                        center: wheel.world_center,
                        radius: wheel.radius, grounded: wheel.grounded,
                        compression: wheel.compression, compression_ratio: wheel.compression_ratio,
                        normal_force: wheel.normal_force, steer: vehicle.steer,
                        steering: wheel.steer, drive: wheel.drive, rotation: wheel.world_rotation,
                        wheel_speed: wheel.wheel_speed, steer_angle: wheel.steer_angle,
                        v_long, v_lat, slip_angle, slip_ratio,
                        tire: (self.tire_thermals && vehicle.config.wheeled_ground()).then(|| {
                            let temp = wheel.thermal.temp_c;
                            [temp, vehicle.config.tire_setup.gauge_psi(temp, vehicle.tires.aired_down)]
                        }),
                    });
                }
                if wheel.grounded {
                    grounded_count += 1;
                    driven_contacts += if wheel.drive { 1 } else { 0 };
                    support += wheel.normal_force;
                    if load_debug {
                        let origin = center + normal * 0.03;
                        let length = wheel.load().bar_fraction(12000.0) * 1.25;
                        self.debug_overlay.load_bars.push(DebugRay {
                            player_id: player_id.clone(), origin: p3(origin), direction: v3(normal), length,
                            hit: Some(p3(origin + normal * length)),
                            color: if WheelId::from_debug(&wheel.debug_id).is_left() {
                                [0.2, 0.6, 1.0]
                            } else { [1.0, 0.4, 0.2] },
                        });
                    }
                    if slip_debug && v_lat.abs() > 0.01 {
                        let direction = if v_lat >= 0.0 { side } else { -side };
                        self.debug_overlay.slip_vectors.push(DebugSlipRay {
                            player_id: player_id.clone(),
                            origin: p3(hit_point.unwrap() + normal * wheel.radius * 0.25),
                            direction: v3(direction), slip_angle,
                            magnitude: (v_lat.abs() * 0.25).clamp(0.02, 0.6),
                            color: if WheelId::from_debug(&wheel.debug_id).is_left() {
                                [0.2, 0.6, 1.0]
                            } else { [1.0, 0.4, 0.2] },
                        });
                    }
                }
                if trace_now {
                    use std::fmt::Write;
                    let _ = write!(trace_wheels, " {}:{} Fz={:.0} comp={:.3} bottom={:.3} ground={:.3} gap={:.4} v={:.2}",
                        wheel.debug_id, if wheel.grounded { "G" } else { "A" },
                        wheel.normal_force, wheel.compression, center.y - wheel.radius,
                        hit_point.map(|p| p.y).unwrap_or(f32::NAN),
                        hit_point.map(|p| center.y - wheel.radius - p.y).unwrap_or(f32::NAN), v_long);
                }
            }
            if vehicle.config.pickup.is_some_and(|p| !p.independent_rear) && wheels.len() == 4 {
                pickup_suspension::orient_rear(wheels, pos.rotation, vehicle.config.rear_track_width);
                if wheel_debug {
                    for (debug, wheel) in self.debug_overlay.wheels.iter_mut().rev().zip(wheels.iter().rev()).take(2) {
                        debug.rotation = wheel.world_rotation;
                    }
                }
            }
            if trace_now {
                let forward = pos.rotation * vector![0.0, 0.0, 1.0];
                println!("[contact] player={} engine={} throttle={:.2} brake={:.2} steer={:.2} speed={:.2} vertical_speed={:.3} yaw={:.2} grounded={}/{} drive_contacts={} Fz={:.0}/weight={:.0}{}",
                    player_id, vehicle.vehicle_flags.contains(VehicleStateFlags::ENGINE_ON),
                    vehicle.throttle, vehicle.brake, vehicle.steer,
                    body.linvel().dot(&forward), body.linvel().y, body.angvel().y,
                    grounded_count, wheels.len(), driven_contacts,
                    support, body.mass() * 9.81, trace_wheels);
            }
        }
        trace_now
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::aven_tire::steering::SteeringState;
    use crate::vehicle_setup::BRZ;

    #[test]
    fn regional_brz_can_hold_freeway_load_without_exhausting_fuel_or_overheating() {
        let car = crate::vehicle_setup::config_for_vehicle("brz").unwrap();
        let resources = road_trip_resources(&car, true);
        // Fixed-speed bench loads, six minutes each. Even 20 m/s represents
        // 7.2 km, just over one 4.42 mi Point Loma lap.
        for speed in [20.0, 25.0, 30.0, 45.0, car.max_speed] {
            let mut engine = Powertrain::new(car.resources);
            let demand = Demand {
                throttle: 1.0,
                longitudinal_speed: speed,
                wheel_radius: car.wheel_radius,
                engine_force: car.engine_force,
                top_speed: car.max_speed,
            };
            assert_eq!(engine.fuel_liters, 50.0);
            for _ in 0..360 * 120 {
                engine.advance_drive(resources, demand, 1.0 / 120.0, true);
                assert!(!engine.thermal_recovery, "heat intervention at {speed} m/s");
            }
            let used = 50.0 - engine.fuel_liters;
            assert!((1.0..8.0).contains(&used), "used {used} L at {speed} m/s");
            assert!(engine.running);
            engine.temperature_c = car.resources.overheat_c + 1.0;
            engine.advance_drive(resources, demand, 1.0 / 120.0, true);
            assert!(engine.thermal_recovery);
            engine.fuel_liters = 0.0;
            engine.advance_drive(resources, demand, 1.0 / 120.0, true);
            assert!(!engine.running);
            assert_eq!(engine.fuel_liters, 0.0);
        }
    }

    #[test]
    fn regional_free_drive_keeps_idle_burn_and_match_fuel_rules_separate() {
        let mut world = PhysicsWorld::new();
        world.select_map("binational_practice").unwrap();
        world.set_combat_allowed(false);
        world.spawn_vehicle_for_player("driver".into(), [0.; 3], "brz", "red").unwrap();
        let full = world.vehicles["driver"].powertrain.fuel_liters;
        world.apply_vehicle_forces(1.0 / 120.0);
        let remaining = world.vehicles["driver"].powertrain.fuel_liters;
        assert!(remaining < full, "idling should use fuel on a full tank");
        world.set_combat_allowed(true);
        world.apply_vehicle_forces(1.0 / 120.0);
        let match_use = remaining - world.vehicles["driver"].powertrain.fuel_liters;
        assert!(match_use > full - remaining);
        let car = &world.vehicles["driver"].config;
        let original = road_trip_resources(car, false);
        assert_eq!(original.fuel_rate_multiplier, BRZ.resources.fuel_rate_multiplier);
        assert_eq!(original.cooling_multiplier, 1.13);
        let tank = crate::vehicle_setup::config_for_vehicle("tank").unwrap();
        assert_eq!(road_trip_resources(&tank, true).fuel_rate_multiplier,
                   tank.resources.fuel_rate_multiplier);
        let camaro = crate::vehicle_setup::config_for_vehicle("camaro").unwrap();
        assert_eq!(road_trip_resources(&camaro, true).cooling_multiplier,
                   camaro.resources.cooling_multiplier);
    }

    #[test]
    fn grounded_wheels_follow_the_contact_plane_instead_of_chassis_roll() {
        for roll in [-0.15, 0.15] {
            for steer in [-0.25, 0.25] {
                let chassis = Rotation::from_euler_angles(0.08, 0.7, roll);
                let wheel_forward = chassis * Rotation::from_axis_angle(&Vector::y_axis(), steer) * Vector::z();
                let normal = Vector::y();
                let q = wheel_pose_rotation(chassis, wheel_forward, Some(normal), steer);
                let q = Rotation::from_quaternion(rapier3d::na::Quaternion::new(q[3], q[0], q[1], q[2]));
                assert!((q * Vector::y() - normal).norm() < 1.0e-5);
                let (expected, _) = planar_wheel_basis(wheel_forward, normal);
                assert!((q * Vector::z() - expected).norm() < 1.0e-5);
            }
        }
    }

    #[test]
    fn airborne_wheels_keep_the_body_pose_and_steering() {
        let chassis = Rotation::from_euler_angles(0.2, 0.7, -0.3);
        let steer = -0.25;
        let expected = chassis * Rotation::from_axis_angle(&Vector::y_axis(), steer);
        let q = wheel_pose_rotation(chassis, expected * Vector::z(), None, steer);
        let q = Rotation::from_quaternion(rapier3d::na::Quaternion::new(q[3], q[0], q[1], q[2]));
        assert!((q.inverse() * expected).angle() < 1.0e-5);
    }

    #[test]
    fn wheel_debug_tracks_each_tire_temperature_through_air_down_and_return() {
        let mut world = PhysicsWorld::new();
        world.select_map("road_precision").unwrap();
        let h = world.spawn_vehicle_for_player("driver".into(), [0.; 3], "brz", "red").unwrap();
        world.debug_flags = DebugFlags::WHEELS;
        world.set_tire_thermals(true);
        world.vehicles.get_mut("driver").unwrap().config.tire_setup =
            serde_json::from_value(serde_json::json!({"pressure": 2})).unwrap();
        world.wheels.get_mut(&h).unwrap()[0].thermal.temp_c = 80.;
        for (aired, cold, hot) in [(false, 42., 52.460), (true, 20., 26.401), (false, 42., 52.460)] {
            world.vehicles.get_mut("driver").unwrap().tires.aired_down = aired;
            world.debug_overlay.clear();
            world.refresh_vehicle_wheel_snapshots();
            let wheels = &world.debug_overlay.wheels;
            assert_eq!(wheels.len(), 4);
            for (i, wheel) in wheels.iter().enumerate() {
                let [temp, psi] = wheel.tire.unwrap();
                assert_eq!(temp, if i == 0 { 80. } else { 25. });
                assert!((psi - if i == 0 { hot } else { cold }).abs() < 0.001);
            }
        }
        world.set_tire_thermals(false);
        world.debug_overlay.clear();
        world.refresh_vehicle_wheel_snapshots();
        assert!(world.debug_overlay.wheels.iter().all(|wheel| wheel.tire.is_none()));
    }

    #[test]
    fn wheel_snapshots_and_debug_use_the_final_chassis_pose() {
        let mut world = PhysicsWorld::new();
        world.debug_flags = DebugFlags::CHASSIS | DebugFlags::WHEELS | DebugFlags::RAYS;
        world.colliders.insert(ColliderBuilder::cuboid(2000.0, 0.05, 2000.0)
            .translation(vector![0.0, -0.05, 0.0]).build());
        let height = BRZ.nominal_chassis_y(0.0);
        let handle = world.bodies.insert(RigidBodyBuilder::dynamic()
            .translation(vector![0.0, height, 0.0]).build());
        world.register_vehicle(handle, BRZ);
        world.body_to_player.insert(handle, "test".into());
        world.vehicles.insert("test".into(), Vehicle {
            hydraulics: crate::hydraulics::Controller::new(BRZ.hydraulic_preset),
            trail: Default::default(),
            landing: Default::default(),
            brake_heat: Default::default(),
            parking_tires: Default::default(),
            windup: Default::default(),
            tires: Default::default(),
            yard_custody: false,
                carried_by: None,
            delivery_pallet: false,
            freight: None,
            rideshare: None,
                ram:crate::ram::RamState::default(),team:"red".into(),            body: handle, config: BRZ, throttle: 0.0, steer: 0.0, brake: 0.0, handbrake: 0.0,
            pitch: 0.0, yaw: 0.0, roll: 0.0, ascend: 0.0,
            steer_angle: 0.0, steer_rate: 0.0, steering: SteeringState::default(),
            rack_torque: 0.0, rack_torque_filtered: 0.0,
            balance: Default::default(),
            vehicle_flags: VehicleStateFlags::ENGINE_ON, player_flags: 0,
            powertrain: Powertrain::new(BRZ.resources),
            cockpit: crate::cockpit::Cockpit::default(),
            rotors: Default::default(), water_lift: Default::default(), small_craft: Default::default(),
        });
        world.query_pipeline.update(&world.colliders);
        world.refresh_vehicle_wheel_snapshots();

        for wheel in world.wheels.get_mut(&handle).unwrap(){wheel.skid_intensity=0.8;}
        // Emulate a new integrated pose with body roll. Refresh must use it
        // with all hubs attached to the rolled chassis.
        world.bodies[handle].set_translation(vector![20.0, height, 405.0], true);
        let yaw = Rotation::from_axis_angle(&Vector::y_axis(), 0.7);
        let roll = Rotation::from_axis_angle(&Vector::z_axis(), 0.03);
        world.bodies[handle].set_rotation(yaw * roll, true);
        world.debug_overlay.clear();
        world.refresh_vehicle_wheel_snapshots();

        let body = &world.bodies[handle];
        let snapshots = world.wheel_snapshots_for_body(handle, 0.0);
        for (wheel, snapshot) in world.wheels[&handle].iter().zip(&snapshots) {
            let local = body.position().inverse_transform_point(&Point::from(snapshot.position));
            assert!((local.x - wheel.offset.x).abs() < 1.0e-4);
            assert!((local.z - wheel.offset.z).abs() < 1.0e-4);
            assert!((snapshot.position[1] - snapshot.radius).abs() < 1.0e-4);
            assert!(snapshot.grounded);
            let contact=snapshot.tire_contact.expect("loaded skid has a final ground contact");
            assert!(contact[1].abs()<1e-4);assert_eq!(&contact[3..6],&[0.,1.,0.]);assert_eq!(contact[6],0.8);
            let dot = snapshot.rotation[0] * body.rotation().i + snapshot.rotation[1] * body.rotation().j
                + snapshot.rotation[2] * body.rotation().k + snapshot.rotation[3] * body.rotation().w;
            assert!(dot.abs() > 1.0 - 1.0e-5);
            let debug = world.debug_overlay.wheels.iter().find(|debug| debug.id == wheel.debug_id).unwrap();
            assert_eq!(debug.center, snapshot.position);
            assert_eq!(debug.rotation, snapshot.rotation);
        }
        assert_eq!(world.debug_overlay.chassis[0].position, [20.0, height, 405.0]);
        assert_eq!(world.debug_overlay.suspension_rays.len(), 4);
        // Decals and wheel telemetry follow the measured road plane.
        for (_,collider) in world.colliders.iter_mut(){collider.set_rotation(Rotation::from_axis_angle(&Vector::x_axis(),0.03));}
        world.query_pipeline.update(&world.colliders);
        world.bodies[handle].set_translation(vector![0.,height,0.],true);
        world.bodies[handle].set_rotation(Rotation::identity(),true);
        world.refresh_vehicle_wheel_snapshots();
        let contacts:Vec<_>=world.wheel_snapshots_for_body(handle,0.).iter().filter_map(|w|w.tire_contact).collect();
        assert!(!contacts.is_empty());
        for contact in contacts{assert!((contact[5]-0.03_f32.sin()).abs()<0.001);assert!((contact[1]+contact[2]*0.03_f32.tan()).abs()<0.001);}

        for pitch in [1.2, 2.0, std::f32::consts::PI] {
            let body = &mut world.bodies[handle];
            body.set_translation(vector![20., 3., 405.], true);
            body.set_rotation(Rotation::from_axis_angle(&Vector::x_axis(), pitch), true);
            world.refresh_vehicle_wheel_snapshots();
            for wheel in &world.wheels[&handle] {
                assert!(!wheel.grounded);assert!(wheel.tire_contact.is_none());
                let expected = wheel.offset - Vector::y() * wheel.full_droop_length();
                let local = world.bodies[handle].position().inverse_transform_point(&Point::from(wheel.world_center));
                assert!((local - expected).norm() < 0.0001);
            }
        }
    }
}

fn brake_breaks_grip(force: f32, cable: f32, service_share: f32, drive: f32, grip: f32) -> bool {
    grip > 0. && force * (cable * 0.5).max(service_share) - drive >= grip * 0.98
}

// Require sustained contact evidence independent of torque requests and the assist lamp.
fn skid_sample(previous: f32, dt: f32, grounded: bool, load: f32,
    long: f32, lateral: f32, locked: bool, spin: f32) -> (f32, f32) {
    if !grounded || load < 100. || !dt.is_finite() || dt <= 0. || dt > 0.1
        || !long.is_finite() || !lateral.is_finite() || !spin.is_finite() || !load.is_finite() {
        return (0., 0.);
    }
    // Require both meaningful lateral speed and a slip angle above ~7 degrees.
    let scrub = (lateral.abs() - 1.4_f32.max(long.abs() * 0.12)) / 4.;
    let braking = if locked { (long.abs() - 2.) / 6. } else { 0. };
    let burnout = (spin.abs() - 3.5_f32.max(long.abs() * 0.20)) / 10.;
    let strength = scrub.max(braking).max(burnout).clamp(0., 1.);
    if strength < 0.1 { return (0., 0.); }
    let age = (previous + dt).min(crate::cockpit::SKID_CONFIRM_S);
    (age, if age >= crate::cockpit::SKID_CONFIRM_S { strength } else { 0. })
}

#[cfg(test)]
mod skid_effect_tests {
    use super::skid_sample;

    #[test]
    fn cable_and_pedal_demand_alone_cannot_paint_the_road() {
        use super::brake_breaks_grip;
        assert!(!brake_breaks_grip(8000., 0.7, 0., 0., 3400.));
        assert!(!brake_breaks_grip(8000., 1., 0., 2200., 3400.));
        assert!(brake_breaks_grip(8000., 1., 0., 0., 3400.));
        assert!(brake_breaks_grip(8000., 0., 0.33, 0., 1800.));
    }

    #[test]
    fn traction_intervention_does_not_imply_a_skid() {
        let mut cockpit = crate::cockpit::Cockpit::default();
        cockpit.traction_active = true;
        assert_eq!(cockpit.cluster_mask(0.), 1 << 10);
        cockpit.traction_active = false;
        cockpit.skid_seconds[2] = crate::cockpit::SKID_CONFIRM_S;
        assert_eq!(cockpit.cluster_mask(0.), 1 << 13);
    }

    #[test]
    fn scrub_must_persist_on_one_loaded_wheel_and_stops_immediately() {
        let sample = |age, long, side, lock| skid_sample(age, 0.01, true, 3000., long, side, lock, 0.);
        let mut age = 0.;
        for i in 1..=8 {
            let (next, mark) = sample(age, 15., 4., false);
            assert_eq!(mark > 0.5, i == 8);
            age = next;
        }
        for (speed, side) in [(0.,0.), (15.,0.5), (50.,3.)] {
            assert_eq!(sample(age,speed,side,false),(0.,0.));
        }
        assert_eq!(skid_sample(age,0.01,false,3000.,15.,4.,false,0.),(0.,0.));
        assert_eq!(skid_sample(age,0.01,true,20.,15.,4.,false,0.),(0.,0.));
        assert_eq!(sample(age,0.,0.,true),(0.,0.));
        assert_eq!(sample(age,-15.,0.,true).1,1.);
    }
}

#[cfg(test)]
#[path = "road_assists_test.rs"]
mod road_assists_test;

#[cfg(test)]
#[path = "drift_pad_test.rs"]
mod drift_pad_test;

#[cfg(test)]
#[path = "pickup_test.rs"]
mod pickup_test;
#[cfg(test)]
#[path = "windup_test.rs"]
mod windup_test;
