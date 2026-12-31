//! Socket transport only. Server owns social authorization/room admission;
//! WorldRuntime owns the room's physics. Inputs remain replaceable mailboxes.
mod ingress;
mod staging_gate;
pub use staging_gate::StagingGate;
pub(crate) use staging_gate::{PROOF_MAX_AGE_MS, staging_now_ms};
use staging_gate::Admission;
use crate::{
    outbox::CloseReason,
    server::{Connection, Server},
    spawn::Team,
    state::{InputPacket, PhysicsFrame},
};
use futures::{SinkExt, StreamExt};
use serde_json::{Value, json};
use std::{
    collections::VecDeque,
    sync::Arc,
    time::{Duration, Instant},
};
use tokio::{
    net::TcpListener,
    sync::{Semaphore, watch},
};
use tokio_tungstenite::{
    accept_hdr_async_with_config,
    tungstenite::{Message, handshake::server::{Request, Response}, protocol::WebSocketConfig},
};

#[derive(Default)]
struct HubFrameDelivery {
    motion: Option<Arc<str>>,
    characters: Option<Arc<str>>,
}
impl HubFrameDelivery {
    fn reset_for_control(&mut self, message: &str) -> bool {
        #[derive(serde::Deserialize)]
        struct Kind<'a> { #[serde(rename = "type", borrow)] kind: &'a str }
        if !serde_json::from_str::<Kind<'_>>(message).is_ok_and(|message| message.kind == "world_changed") { return false; }
        // A watcher can coalesce the temporary None between leave/rejoin. The
        // reliable reset is the boundary the client actually observes.
        *self = Self::default();
        true
    }
    fn append(&mut self, motion: Option<&Arc<str>>, characters: Option<&Arc<str>>, messages: &mut Vec<String>) {
        // Send identity before motion, including the first snapshot after a
        // connection/world reset. Reusing a cached Arc keeps outfits off ticks.
        for (incoming, sent) in [(characters, &mut self.characters), (motion, &mut self.motion)] {
            if let Some(incoming) = incoming {
                if sent.as_ref().is_none_or(|old| !Arc::ptr_eq(old, incoming)) {
                    messages.push(incoming.to_string());
                    *sent = Some(incoming.clone());
                }
            } else { *sent = None; }
        }
    }
}

#[cfg(test)]
mod hub_delivery_tests {
    use super::*;
    #[test]
    fn hub_characters_send_once_per_change_and_again_after_connection_reset() {
        let mut delivery = HubFrameDelivery::default();
        let characters: Arc<str> = "equipped-cosmetics".into();
        let mut packets = Vec::new();
        for tick in 0..100 {
            let motion: Arc<str> = format!("motion-{tick}").into();
            delivery.append(Some(&motion), Some(&characters), &mut packets);
        }
        assert_eq!(packets.first().unwrap(), "equipped-cosmetics", "identity precedes the first motion frame");
        assert_eq!(packets.iter().filter(|packet| *packet == "equipped-cosmetics").count(), 1);
        assert_eq!(packets.len(), 101);
        let changed: Arc<str> = "new-outfit".into();
        packets.clear();
        delivery.append(None, Some(&changed), &mut packets);
        delivery.append(None, Some(&changed), &mut packets);
        assert_eq!(packets, ["new-outfit"]);
        assert!(!delivery.reset_for_control(r#"{"type":"pong"}"#));
        assert!(delivery.reset_for_control(r#"{"type":"world_changed","world":{"id":7}}"#));
        delivery.append(None, Some(&changed), &mut packets);
        assert_eq!(packets, ["new-outfit", "new-outfit"]);
        delivery.append(None, None, &mut packets);
        delivery.append(None, Some(&characters), &mut packets);
        assert_eq!(packets.last().unwrap(), "equipped-cosmetics");
    }
}

struct RateLimit {
    received: VecDeque<Instant>,
    limit: usize,
    window: Duration,
}
impl RateLimit {
    fn new(limit: usize, seconds: u64) -> Self {
        Self {
            received: VecDeque::new(),
            limit,
            window: Duration::from_secs(seconds),
        }
    }
    fn allow(&mut self) -> bool {
        let now = Instant::now();
        while self
            .received
            .front()
            .is_some_and(|time| now.duration_since(*time) >= self.window)
        {
            self.received.pop_front();
        }
        if self.received.len() >= self.limit {
            return false;
        }
        self.received.push_back(now);
        true
    }
}

pub async fn start_websocket_server(server: Arc<Server>, gate: Option<Arc<StagingGate>>) {
    let address = std::env::var("AVENLAB_BIND").unwrap_or_else(|_| "0.0.0.0:9001".into());
    let listener = TcpListener::bind(&address)
        .await
        .expect("Failed to bind WebSocket listener");
    println!("WebSocket listening on {address}");
    if gate.is_some() {
        let server = server.clone();
        tokio::spawn(async move {
            loop {
                tokio::time::sleep(Duration::from_secs(15)).await;
                server.recheck_staging_sessions().await;
            }
        });
    }
    let handshakes = Arc::new(Semaphore::new(32));
    while let Ok((stream, _peer)) = listener.accept().await {
        // This limit applies before register() can enforce the live-client cap.
        let Ok(permit) = handshakes.clone().try_acquire_owned() else { continue; };
        let server = Arc::clone(&server);
        let gate = gate.clone();
        tokio::spawn(async move {
            let config = WebSocketConfig {
                max_message_size: Some(1024 * 1024),
                max_frame_size: Some(1024 * 1024),
                ..Default::default()
            };
            let mut admission = Admission::Legacy;
            let Ok(Ok(socket)) = tokio::time::timeout(Duration::from_secs(5),
                accept_hdr_async_with_config(stream, |request: &Request, mut response: Response| {
                    if let Some(gate) = &gate { admission = gate.admit(request); }
                    if matches!(&admission, Admission::Player { .. }) {
                        if let Some(protocol) = request.headers().get("sec-websocket-protocol")
                            .filter(|value| value.to_str().ok().and_then(staging_gate::selected_protocol).is_some()) {
                            response.headers_mut().insert("sec-websocket-protocol", protocol.clone());
                        }
                    }
                    Ok(response)
                }, Some(config))).await else {
                return;
            };
            let approved = match admission {
                Admission::Legacy => None,
                Admission::Denied => return, // The loopback deployment probe only checks the upgrade.
                Admission::Bridge => {
                    staging_gate::service_bridge(&server, socket).await;
                    return;
                }
                Admission::Player { profile_id, expires, issued, session, takeover } =>
                    Some((profile_id, expires, issued, session, takeover)),
            };
            drop(permit);
            let (write, mut read) = socket.split();
            let (tx, mut rx) = crate::outbox::channel();
            let mut overflow = tx.failure();
            let mut writer_close = overflow.clone();
            let (frame_tx, mut frame_rx) = watch::channel::<Option<Arc<PhysicsFrame>>>(None);
            let (social_tx, mut social_rx) = watch::channel::<Option<String>>(None);
            let (input_tx, input_rx) = watch::channel::<Option<InputPacket>>(None);
            let frame_tx = crate::snapshot_wire::SnapshotSender::from(frame_tx);
            let snapshot_format = frame_tx.format.clone();
            let regional_land = frame_tx.regional_land.clone();
            let snapshot_reset=frame_tx.revision.clone();
            let writer_reset=snapshot_reset.clone();
            // A stalled socket cannot hold any game lock. Five-second send
            // deadlines also terminate its reader and remove its world slot.
            let mut writer = tokio::spawn(async move {
                let mut write = write;
                let mut sent_base=None;
                let mut sent_driver:Option<crate::snapshot_wire::DriverLane>=None;
                let mut driver_window=0;
                let mut hub_delivery = HubFrameDelivery::default();
                let mut reset_seen=0;
                // Browsers answer protocol pings even when background JS timers are throttled.
                let mut heartbeat = tokio::time::interval(Duration::from_secs(8));
                heartbeat.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
                loop {
                    let close = *writer_close.borrow_and_update();
                    if let Some(reason) = close {
                        if let Some((code, text)) = reason.notice() {
                            let frame = tungstenite::protocol::CloseFrame { code: code.into(), reason: text.into() };
                            let _ = tokio::time::timeout(Duration::from_secs(2), write.send(Message::Close(Some(frame)))).await;
                        }
                        return;
                    }
                    let messages = tokio::select! {
                        biased;
                        changed = writer_close.changed() => { if changed.is_err() { return; } continue; }
                        _ = heartbeat.tick() => {
                            if !matches!(tokio::time::timeout(Duration::from_secs(5),
                                write.send(Message::Ping(Vec::new()))).await, Ok(Ok(()))) { return; }
                            continue;
                        }
                        message=rx.recv()=>{
                            let Some(message)=message else{break};
                            if hub_delivery.reset_for_control(&message) {sent_base=None;sent_driver=None;}
                            vec![message]
                        }
                        changed=social_rx.changed()=>{
                            if changed.is_err(){break;}social_rx.borrow_and_update().clone().into_iter().collect()
                        }
                        changed=frame_rx.changed()=>{
                            if changed.is_err(){break;}let frame=frame_rx.borrow_and_update().clone();
                            let Some(frame)=frame else{continue};
                            let reset=writer_reset.load(std::sync::atomic::Ordering::Relaxed);
                            if reset!=reset_seen {sent_base=None;sent_driver=None;hub_delivery=HubFrameDelivery::default();reset_seen=reset;}
                            let mut messages=Vec::with_capacity(3);
                            if let Some(driver)=frame.driver {
                                let window=frame.tick/crate::snapshot_wire::AUX_DIVISOR;
                                if sent_driver!=Some(driver) && (sent_driver.is_none_or(|old|driver.edge(old)) || window!=driver_window) {
                                    messages.push(driver.encode());sent_driver=Some(driver);driver_window=window;
                                }
                            } else {sent_driver=None;}
                            if let Some(base)=&frame.keyframe {
                                if sent_base!=Some(base.id) {
                                    messages.push(base.packet.clone());
                                    sent_base=Some(base.id);
                                    if frame.snapshot.as_ref()!=base.packet {messages.push(frame.snapshot.to_string());}
                                } else {messages.push(frame.snapshot.to_string());}
                            } else {sent_base=None;messages.push(frame.snapshot.to_string());}
                            if !frame.debug.is_empty(){messages.push(frame.debug.to_string());}
                            hub_delivery.append(frame.hub.as_ref(), frame.hub_characters.as_ref(), &mut messages);
                            messages
                        }
                    };
                    for message in messages {
                        if !matches!(
                            tokio::time::timeout(
                                Duration::from_secs(5),
                                write.send(Message::Text(message))
                            )
                            .await,
                            Ok(Ok(()))
                        ) {
                            return;
                        }
                    }
                }
            });
            let player = uuid::Uuid::new_v4().to_string();
            let connection = Connection {
                tx: tx.clone(),
                frame: frame_tx,
                social: social_tx,
                input: input_rx,
                input_tx: input_tx.clone(),
                profile_id: None, staging_session: None,
                world_id: None, garage_departure: None,
                team: Team::Blue,
            };
            if let Err(error) = server.register(player.clone(), connection).await {
                let _ = tx.send(json!({"type":"social_error","message":error}).to_string());
                writer.abort();
                return;
            }
            let server_id = server.data.lock().await.server_id.clone();
            let _=tx.send(json!({"type":"welcome","garage_specs":crate::vehicle_setup::garage_specs(),"player_id":player,"room_id":0,"team":"blue","spawned":false,"social_version":1,"packed_input_version":1,"compact_snapshot_version":crate::snapshot_wire::VERSION,"snapshot_hz":30,"server_id":server_id,"player_accounts":server.player_accounts_enabled(),"body_tattoos":true,"staging_sign_in":approved.is_some()}).to_string());
            if let Some((profile, expires, issued, session, takeover)) = &approved {
                if let Err(reason) = server.attach_staging_profile(
                    &player, profile, *issued, *expires, session.as_deref(), *takeover,
                ).await {
                    tx.close(reason);
                    finish_writer(&mut writer, Some(reason)).await;
                    server.disconnect(&player).await;
                    return;
                }
                server.publish().await;
            }
            let mut commands = RateLimit::new(12, 10);
            let mut passwords = RateLimit::new(4, 30);
            let mut pings = RateLimit::new(2, 1);
            let mut hub_motion = RateLimit::new(28, 1);
            let mut hub_actions = RateLimit::new(5, 2);
            let mut regional_updates = RateLimit::new(20, 2);
            let mut ingress = ingress::IngressBudget::new(Instant::now());
            // Protocol pongs keep idle menus alive, but must not reserve an
            // unidentified connection forever. No per-packet registry lookup.
            let identify_deadline = tokio::time::Instant::now() + Duration::from_secs(30);
            let mut identified = approved.is_some();
            let session_deadline = tokio::time::Instant::now() + Duration::from_secs(
                approved.as_ref().map(|(_, expires, ..)| expires.saturating_sub(crate::social::model::timestamp())).unwrap_or_default());
            loop {
                if overflow.borrow().is_some() { break; }
                let next = tokio::select! {
                    biased;
                    _=overflow.changed()=>break,
                    _=&mut writer=>break,
                    _=tokio::time::sleep_until(identify_deadline), if !identified=>break,
                    _=tokio::time::sleep_until(session_deadline), if approved.is_some()=>{ tx.close(CloseReason::SessionEnded); break; },
                    next=tokio::time::timeout(Duration::from_secs(20),read.next())=>match next{Ok(value)=>value,Err(_)=>break},
                };
                let Some(Ok(message)) = next else { break; };
                // Includes malformed input and control frames: rejected JSON
                // cannot bypass the byte/packet budget by failing to decode.
                if !ingress.allow(message.len(), Instant::now()) { break; }
                let text = match message {
                    Message::Text(text) => text,
                    Message::Binary(bytes) => {
                        if let Some(packet) = crate::packed_input::decode(&bytes) {
                            input_tx.send_replace(Some(packet));
                        }
                        continue;
                    }
                    Message::Close(_) => break,
                    _ => continue,
                };
                if text.trim() == "ping" {
                    if pings.allow() {
                        let _ = tx.send(json!({"type":"pong"}).to_string());
                    }
                    continue;
                }
                let Ok(value) = serde_json::from_str::<Value>(&text) else {
                    continue;
                };
                let message_type = value
                    .get("type")
                    .and_then(Value::as_str)
                    .unwrap_or_default();
                if message_type == "ping" {
                    if pings.allow() {
                        let _ = tx.send(json!({"type":"pong"}).to_string());
                    }
                    continue;
                }
                if text.len() > 16 * 1024
                    && !(message_type == "social_request"
                        && value.get("action").and_then(Value::as_str) == Some("editor_apply"))
                {
                    continue;
                }
                if message_type == "input" {
                    if let Ok(packet) = serde_json::from_value::<InputPacket>(value) {
                        input_tx.send_replace(Some(packet));
                    }
                    continue;
                }
                if message_type == "regional_ready" {
                    if let Ok(runtime) = server.runtime(&player).await {
                        runtime.lock().await.regional_ready(&player, &value, regional_updates.allow());
                    }
                    continue;
                }
                if matches!(message_type, "hub_motion" | "hub_interact") {
                    let allowed = if message_type == "hub_motion" { hub_motion.allow() } else { hub_actions.allow() };
                    if !allowed || text.len() > 512 { continue; }
                    let Some(world) = value.get("world_id").and_then(Value::as_u64).and_then(|id| usize::try_from(id).ok())
                        else { continue; };
                    let Ok(runtime) = server.runtime(&player).await else { continue; };
                    let mut room = runtime.lock().await;
                    if message_type == "hub_motion" {
                        if let Ok(input) = serde_json::from_value(value) { room.hub_input(&player, world, input); }
                    } else {
                        let target = value.get("target").and_then(Value::as_str);
                        let request = value.get("request").and_then(Value::as_u64);
                        let reply = match room.hub_interact(&player, world, target) {
                            Ok(walking) => json!({"type":"hub_result","world_id":world,"request":request,"walking":walking}),
                            Err(message) => json!({"type":"hub_result","world_id":world,"request":request,"message":message}),
                        };
                        let _ = tx.send(reply.to_string());
                    }
                    continue;
                }
                let request_id = value
                    .get("request_id")
                    .and_then(Value::as_str)
                    .unwrap_or_default()
                    .chars()
                    .take(64)
                    .collect::<String>();
                if !commands.allow() {
                    let _=tx.send(json!({"type":"social_result","request_id":request_id,"ok":false,"message":"Too many requests. Wait a few seconds and try again."}).to_string());
                    continue;
                }
                match message_type {
                    "snapshot_format" => {
                        // Version zero remains a supported fallback. Invalid
                        // negotiations never change the current wire format.
                        if let Some(version) = value.get("version").and_then(Value::as_u64) {
                            if version == 0 || version == u64::from(crate::snapshot_wire::VERSION) {
                                if let Some(v) = value.get("regional_land").and_then(Value::as_u64) {
                                    let was_enabled = regional_land.swap(v == 1, std::sync::atomic::Ordering::Relaxed);
                                    if v == 1 && !was_enabled && approved.is_some()
                                        && let Ok(room) = server.runtime(&player).await
                                    {
                                        room.lock().await.enable_retained_land(&player);
                                    }
                                }
                                snapshot_format.store(version as u8, std::sync::atomic::Ordering::Relaxed);
                                snapshot_reset.fetch_add(1,std::sync::atomic::Ordering::Relaxed);
                            }
                        }
                    }
                    "social_request" => {
                        let identifying = matches!(value.get("action").and_then(Value::as_str), Some("identify" | "account_login" | "account_register"));
                        let password_action = matches!(
                            value.get("action").and_then(Value::as_str),
                            Some("world_join" | "world_create")
                        );
                        let account_action = identifying || value.get("action").and_then(Value::as_str) == Some("account_logout");
                        let result = if approved.is_some() && account_action {
                            Err("Manage sign-in from the staging account page.".into())
                        } else if password_action && !passwords.allow() {
                            Err("Too many world access attempts. Wait 30 seconds.".into())
                        } else {
                            server.handle(&player, value).await
                        };
                        if identifying && result.is_ok() { identified = true; }
                        let response = match result {
                            Ok(data) => {
                                json!({"type":"social_result","request_id":request_id,"ok":true,"data":data})
                            }
                            Err(message) => {
                                json!({"type":"social_result","request_id":request_id,"ok":false,"message":message})
                            }
                        };
                        let _ = tx.send(response.to_string());
                    }
                    "emergency_mode" => {
                        // Infrequent controls share the existing command rate limiter.
                        // The sender cannot name another vehicle or supply an epoch.
                        if text.len() > 256 { continue; }
                        let Some(world) = value.get("world_id").and_then(Value::as_u64).and_then(|id| usize::try_from(id).ok()) else { continue; };
                        let Some(mode) = value.get("mode").and_then(|mode| serde_json::from_value::<crate::emergency_vehicle::Mode>(mode.clone()).ok()) else { continue; };
                        if let Ok(runtime) = server.runtime(&player).await {
                            let _ = runtime.lock().await.emergency_mode(&player, world, mode);
                        }
                    }
                    "spawn_request" => {
                        let map = value.get("map").and_then(Value::as_str).unwrap_or_default();
                        if let Err(message) = server.spawn_request(&player, &value).await {
                            let _ = tx.send(
                                json!({"type":"spawn_error","map":map,"message":message})
                                    .to_string(),
                            );
                        }
                    }
                    "change_vehicle_request" => {
                        let vehicle = value
                            .get("vehicle")
                            .and_then(Value::as_str)
                            .unwrap_or_default();
                        let appearance=server.saved_appearance(&player,vehicle).await;
                        let result = match server.runtime(&player).await {
                            Ok(runtime) => {
                                let mut room = runtime.lock().await;
                                let allowed = server.validate_alpha_vehicle(&player, vehicle).await;
                                match allowed.and_then(|_| {
                                    if room.hub_walking(&player) || room.game.bus_rides.contains_key(&player) {
                                        return Err("Get back into your car before changing vehicles.".into());
                                    }
                                    room.validate_hero_change_location(&player)?;
                                    room.physics.change_vehicle_for_player(&player, vehicle)
                                }) {
                                    Ok(()) => {
                                        room.release_bus_rides(&player);
                                        room.game.set_vehicle_id(&player, vehicle);
                                        if let Some(entity)=room.game.entities.get_mut(&player) { entity.appearance=appearance; }
                                        if let Some(entity) = room.game.entities.get_mut(&player) {
                                            entity.last_packet = None;
                                        }
                                        input_tx.send_replace(None);
                                        let config = room
                                            .physics
                                            .vehicles
                                            .get(&player)
                                            .map(|vehicle| vehicle.config);
                                        if let Some(config) = config {
                                            let payload=json!({"type":"vehicle_config","data":crate::state::VehicleConfigPayload::new(&player,config)});
                                            room.game.broadcast_vehicle_config_json(&player,payload);
                                        }
                                        Ok(())
                                    }
                                    Err(error) => Err(error.to_string()),
                                }
                            }
                            Err(error) => Err(error),
                        };
                        let response = match result {
                            Ok(()) => {
                                json!({"type":"vehicle_changed","request_id":request_id,"vehicle":vehicle,"player_id":player})
                            }
                            Err(message) => {
                                json!({"type":"vehicle_change_error","request_id":request_id,"message":message})
                            }
                        };
                        let _ = tx.send(response.to_string());
                    }
                    "service_vehicle_request" => {
                        let result = match server.runtime(&player).await {
                            Ok(runtime) => {
                                let mut room = runtime.lock().await;
                                if room.game.bus_rides.contains_key(&player) {
                                    Err("Return to your vehicle before servicing it.".into())
                                } else {
                                    room.physics.service_vehicle_for_player(&player)
                                }
                            }
                            Err(error) => Err(error),
                        };
                        let response = match result {
                            Ok(()) => json!({"type":"vehicle_serviced","request_id":request_id}),
                            Err(message) => {
                                json!({"type":"vehicle_service_error","request_id":request_id,"message":message})
                            }
                        };
                        let _ = tx.send(response.to_string());
                    }
                    _ => {}
                }
            }
            // Stop transport immediately, even if world cleanup is waiting
            // behind another control-plane operation.
            let close_reason = *overflow.borrow();
            finish_writer(&mut writer, close_reason).await;
            drop(read);
            server.disconnect(&player).await;
        });
    }
}

async fn finish_writer(writer: &mut tokio::task::JoinHandle<()>, reason: Option<CloseReason>) {
    if reason.and_then(CloseReason::notice).is_some() && !writer.is_finished() {
        // Give the protocol close frame a bounded opportunity to reach the browser.
        let _ = tokio::time::timeout(Duration::from_secs(2), &mut *writer).await;
    }
    writer.abort();
}
