// Shared root modules for the production and public-fixture entrypoints.
// Explicit paths keep both roots bound to these same source files.
#[path = "ctf.rs"] mod ctf;
#[path = "vehicle_health.rs"] mod vehicle_health;
#[path = "vehicle_life.rs"] mod vehicle_life;
#[cfg(test)]
#[path = "vehicle_life_tests.rs"] mod vehicle_life_tests;
#[path = "ballistics.rs"] mod ballistics;
#[path = "ram.rs"] mod ram;
#[path = "guard_boost.rs"] mod guard_boost;
#[path = "mechanic.rs"] mod mechanic;
#[path = "harbor.rs"] mod harbor;
#[path = "weather.rs"] mod weather;
#[path = "naval.rs"] mod naval;
#[path = "editor_flight.rs"] mod editor_flight;
#[path = "team_barrier.rs"] mod team_barrier;
#[path = "tank_barrage.rs"] mod tank_barrage;
#[path = "forward_assist.rs"] mod forward_assist;
#[path = "support_spray.rs"] mod support_spray;
#[path = "support.rs"] mod support;
use avenlab_physics::tire as aven_tire;
#[path = "cockpit.rs"] mod cockpit;
#[path = "net.rs"] mod net;
#[path = "outbox.rs"] mod outbox;
#[path = "packed_input.rs"] mod packed_input;
#[path = "snapshot_wire.rs"] mod snapshot_wire;
#[path = "snapshot_delta.rs"] mod snapshot_delta;
#[path = "tire_thermals.rs"] mod tire_thermals;
#[path = "physics.rs"] mod physics;
#[path = "powertrain.rs"] mod powertrain;
#[path = "spawn.rs"] mod spawn;
#[path = "state.rs"] mod state;
use avenlab_physics::suspension as suspension_contact;
#[path = "vehicle_debug.rs"] mod vehicle_debug;
#[path = "trail_drive.rs"] mod trail_drive;
#[path = "windup.rs"] mod windup;
#[path = "brake_heat.rs"] mod brake_heat;
#[path = "parking_tire.rs"] mod parking_tire;
#[path = "vehicle_forces.rs"] mod vehicle_forces;
#[path = "loose_surface.rs"] mod loose_surface;
#[path = "soft_ground.rs"] mod soft_ground;
#[path = "rescue.rs"] mod rescue;
#[path = "rescue_routes.rs"] mod rescue_routes;
#[path = "tow_yard.rs"] mod tow_yard;
#[path = "trailer.rs"] mod trailer;
use avenlab_physics::tracked_drive;
#[path = "vehicle_setup.rs"] mod vehicle_setup;
#[path = "vehicle_state.rs"] mod vehicle_state;
#[path = "vehicle_tuning.rs"] mod vehicle_tuning;
#[path = "world/mod.rs"] mod world;

#[path = "alpha/mod.rs"] mod alpha;
#[path = "capacity_bench.rs"] mod capacity_bench;
#[path = "deployment_env.rs"] mod deployment_env;
#[path = "server.rs"] mod server;
#[path = "social/mod.rs"] mod social;
#[path = "world_sessions.rs"] mod world_sessions;
#[path = "hub.rs"] mod hub;
#[path = "harbor_delivery.rs"] mod harbor_delivery;
#[path = "hauling.rs"] mod hauling;
#[path = "career_jobs.rs"] mod career_jobs;
#[path = "career_course.rs"] mod career_course;
#[path = "career_team_race.rs"] mod career_team_race;
#[path = "rookie_cup.rs"] mod rookie_cup;
#[path = "uri.rs"] mod uri;
#[path = "world_scheduler.rs"] mod world_scheduler;

#[path = "server_runtime.rs"] mod server_runtime;

#[cfg(test)]
#[path = "tank_tests.rs"] mod tank_tests;
