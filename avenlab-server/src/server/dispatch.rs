//! One room-scoped board for roadside work, owner's yard and freight.
//! Called with Server::operations held. No caller-provided player or profile
//! identifiers are used for authorization or settlement.
use super::*;

impl Server {
    pub(super) async fn handle_dispatch(
        &self,
        player: &str,
        value: &Value,
    ) -> Result<Value, String> {
        let runtime = self.runtime(player).await?;
        let mut room = runtime.lock().await;
        let world = room.game.room_id;
        if value["world"].as_u64() != Some(world as u64)
            || !room.game.clients.contains_key(player)
            || room.round.is_some()
            || !room.physics.land_tornado
            || room.physics.active_map_id() != Some("harbor_loop")
        {
            return Err("Dispatch is available in Harbor Loop free drive.".into());
        }
        let command = value["command"]
            .as_str()
            .ok_or("Choose a dispatch action.")?;
        room.service_transports();
        room.service_curbside();
        let mut message = None;
        match command {
            "status" => {}
            "taxi_request" | "taxi_board" | "taxi_cancel" | "taxi_fallback" => {
                message = Some(room.taxi_command(player, command, value["id"].as_str().unwrap_or(""))?);
            }
            "yard_tow" | "yard_reclaim" => message = Some(room.yard_command(player, command)?),
            "rescue_call" | "rescue_cancel" | "rescue_accept" | "rescue_release"
            | "rescue_assist" => {
                room.rescue_command(player, command, value["id"].as_str().unwrap_or_default())?;
            }
            "rideshare_start" | "rideshare_end" | "rideshare_accept" | "rideshare_pickup"
            | "rideshare_depart" | "rideshare_dropoff" | "rideshare_cancel" => {
                drop(room);
                self.handle_rideshare(player, value).await?;
                room = runtime.lock().await;
            }
            "freight_accept" | "freight_load" | "freight_deliver" | "freight_cancel" => {
                drop(room);
                self.handle_freight(player, value).await?;
                room = runtime.lock().await;
            }
            "transport_offer" | "transport_accept" | "transport_decline" | "transport_cancel" | "transport_release" => {
                let data = self.data.lock().await;
                let clients = self.connections.lock().await;
                message = Some(room.transport_command(player, command, value["id"].as_str().unwrap_or(""), &clients, &data)?);
            }
            "parking_tow_claim" | "parking_tow_deliver" | "parking_tow_release" => {
                let data = self.data.lock().await;
                let clients = self.connections.lock().await;
                message = Some(room.city_command(player, command, value["id"].as_str().unwrap_or(""), &clients, &data)?);
            }
            _ => return Err("Unknown dispatch action.".into()),
        }

        let data = self.data.lock().await;
        let clients = self.connections.lock().await;
        let profile_for = |who: &str| {
            let c = clients.get(who).filter(|c| c.world_id == Some(world))?;
            data.profiles.get(c.profile_id.as_deref()?)
        };
        if friend_transport::free_drive(&room, &data) { room.curbside.open(); }
        let profile = profile_for(player);
        if let Some(profile) = profile { rideshare::reconcile(&mut room, player, profile.career_id()); }
        let mut board = room.rescue_board(player, |who| {
            let Some(other) = profile_for(who) else {
                return ("Driver".into(), false);
            };
            (
                other.display_name().to_owned(),
                profile.is_some_and(|p| p.friends.contains(&other.id)),
            )
        });
        board["transport"] = room.transport_board(player, &clients, &data);
        board["parking_tow"] = room.city_board(player, &clients, &data);
        board["yard"] = room.yard_view(player);
        let mut taxi = room.taxi_view(player);
        if let Some(driver) = taxi["active"]["id"].as_str().and_then(|id| room.player_ride_driver(player, id)) {
            taxi["active"]["driver_name"] = json!(profile_for(driver).map(|p| p.display_name()).unwrap_or("Harbor driver"));
            taxi["active"]["vehicle"] = json!(room.game.entities.get(driver).and_then(|e| e.vehicle_id.as_deref()));
        }
        board["taxi"] = taxi;
        board["freight"] = freight::view(&room, player, profile);
        board["rideshare"] = rideshare::view(&room, player, profile, &data);
        board["rideshare_cars"] = rideshare::occupied_cars(&room);
        board["rideshare_parties"] = room.curbside.scene(room.curbside_clock());
        board["curbside_revision"] = json!(room.curbside_revision());
        // Replicate the prop via the low-rate board, keeping private tickets,
        // receipt history and career IDs out of other drivers' responses.
        board["loads"] = Value::Array(
            room.physics
                .vehicles
                .iter()
                .filter_map(|(id, v)| {
                    let job = v.freight.as_ref().filter(|j| j.loaded && !j.offer.flatbed())?;
                    Some(json!({"player":id, "offer":job.offer.id}))
                })
                .take(32)
                .collect(),
        );
        if let Some(message) = message {
            board["message"] = json!(message);
        }
        Ok(board)
    }
}
