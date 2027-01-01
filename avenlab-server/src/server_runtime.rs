// Outer tick owner: input -> physics substeps -> one completed network frame.
// Both binaries execute this same startup, authentication and simulation loop.
use crate::{capacity_bench, net, physics::SIMULATION_HZ, server::Server, vehicle_forces, world, world_scheduler};
use std::sync::Arc;
use tokio::time::{Duration, MissedTickBehavior, interval};

pub(crate) async fn run() -> anyhow::Result<()> {
    if std::env::args().any(|arg| arg == "--capacity-bench") {
        return capacity_bench::run();
    }
    world::shopping_mall::initialize()?;
    world::corner_hotel::initialize()?;
    let server = Arc::new(Server::load()?);
    server.ensure_staging_marina().await.map_err(anyhow::Error::msg)?;
    if let Err(error) = server.ensure_staging_regional_main().await {
        eprintln!("[maps] Regional main world initialization failed: {error}");
    }
    if let Err(error) = server.ensure_staging_regional_tires().await {
        eprintln!("[maps] Regional tire setting left unchanged: {error}");
    }
    println!(
        "AvenLab: {} active world(s), {} total players maximum",
        server.max_active_worlds, server.max_players
    );
    let staging_gate = net::StagingGate::load()?.map(Arc::new);
    tokio::spawn(net::start_websocket_server(Arc::clone(&server), staging_gate));
    let admission = Arc::clone(&server);
    tokio::spawn(async move {
        let mut timer = interval(Duration::from_millis(500));
        timer.set_missed_tick_behavior(MissedTickBehavior::Skip);
        loop {
            timer.tick().await;
            admission.maintain_matches().await;
            admission.maintain_alpha().await;
            admission.maintain_quests().await;
            admission.maintain_rescue_rewards().await;
            admission.maintain_marina_hauling().await;
            admission.maintain_career_trials().await;
            admission.maintain_team_race().await;
        }
    });
    let mut ticker = interval(Duration::from_secs_f64(1.0 / SIMULATION_HZ));
    ticker.set_missed_tick_behavior(MissedTickBehavior::Skip);
    let trace = vehicle_forces::contact_trace_enabled();
    let mut tick = 0u64;
    let mut scheduler = world_scheduler::WorldScheduler::default();
    loop {
        ticker.tick().await;
        let started = std::time::Instant::now();
        // Copy only Arc handles under the registry lock. Map loading, password
        // hashing, persistence and socket I/O never hold the physics tick lock.
        let worlds: Vec<_> = server.runtimes.lock().await.iter().map(|(&id,room)|(id,room.clone())).collect();
        let world_count=worlds.len();
        let bytes=scheduler.schedule(worlds).await?;
        tick += 1;
        if trace && tick % 60 == 0 {
            println!(
                "[server] worlds={} total_ms={:.2} frame_bytes={}",
                world_count,
                started.elapsed().as_secs_f64() * 1000.0,
                bytes
            );
        }
    }
}

