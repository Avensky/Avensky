// Shared root modules for the production and public-fixture entrypoints.
// Ordinary declarations preserve the existing nested-module directories.
mod ctf;
mod vehicle_health;
mod vehicle_life;
#[cfg(test)]
mod vehicle_life_tests;
mod ballistics;
mod ram;
mod guard_boost;
mod mechanic;
mod harbor;
mod weather;
mod naval;
mod editor_flight;
mod team_barrier;
mod tank_barrage;
mod forward_assist;
mod support_spray;
mod support;
use avenlab_physics::tire as aven_tire;
mod cockpit;
mod net;
mod outbox;
mod packed_input;
mod snapshot_wire;
mod snapshot_delta;
mod tire_thermals;
mod physics;
mod road_hulls;
mod road_damage;
mod rollover;
mod roadside;
mod powertrain;
mod spawn;
mod state;
use avenlab_physics::suspension as suspension_contact;
mod vehicle_debug;
mod trail_drive;
mod hydraulics;
mod windup;
mod brake_heat;
mod parking_tire;
mod drafting;
mod vehicle_forces;
mod loose_surface;
mod soft_ground;
mod rescue;
mod rescue_routes;
mod tow_yard;
mod trailer;
use avenlab_physics::tracked_drive;
mod vehicle_setup;
#[cfg(test)]
mod silverado_handling_test;
mod emergency_vehicle;
mod vehicle_state;
mod vehicle_tuning;
mod world;

mod alpha;
mod capacity_bench;
mod deployment_env;
mod server;
mod social;
mod world_sessions;
mod hub;
mod harbor_delivery;
mod hauling;
mod career_jobs;
mod career_course;
mod career_team_race;
mod rookie_cup;
mod uri;
mod world_scheduler;

mod server_runtime;

#[cfg(test)]
mod tank_tests;
