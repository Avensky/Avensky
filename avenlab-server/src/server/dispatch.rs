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
        let harbor = room.round.is_none()
            && room.physics.land_tornado
            && room.physics.active_map_id() == Some("harbor_loop");
        let regional = rideshare::regional_available(&room);
        if value["world"].as_u64() != Some(world as u64)
            || !room.game.clients.contains_key(player)
            || (!harbor && !regional)
        {
            return Err("Dispatch requires Harbor Loop or a regional yacht-club Ride Share room.".into());
        }
        let command = value["command"]
            .as_str()
            .ok_or("Choose a dispatch action.")?;
        if regional && !harbor {
            // Separate, narrowed command surface: yacht-club rooms allow only
            // server-authorized NPC Ride Share. They cannot claim Harbor towing,
            // taxi fallback, city calls or freight through a copied map ID.
            if !matches!(command, "status" | "rideshare_start" | "rideshare_end"
                | "rideshare_accept" | "rideshare_pickup" | "rideshare_depart"
                | "rideshare_dropoff" | "rideshare_cancel") {
                return Err("Only Ride Share NPC fares are available in this regional world.".into());
            }
            if command != "status" {
                drop(room);
                self.handle_rideshare(player, value).await?;
                room = runtime.lock().await;
            }
            let data = self.data.lock().await;
            let clients = self.connections.lock().await;
            let profile = clients.get(player).filter(|client| client.world_id == Some(world))
                .and_then(|client| client.profile_id.as_deref())
                .and_then(|id| data.profiles.get(id));
            if let Some(profile) = profile {
                rideshare::reconcile(&mut room, player, profile.career_id());
            }
            let fares = rideshare::view(&room, player, profile, &data);
            let cars = rideshare::occupied_cars(&room);
            return Ok(json!({
                "calls":[],"loads":[],"calling":false,"attaching":false,
                "pulling":false,"can_call":false,"can_rescue":false,
                "dispatch":null,"helper":null,
                "yard":{"held":false,"bay":null,"x":0.,"z":0.,
                    "can_reclaim":false,"can_tow":false,"abandon_in":null},
                "freight":{"offers":[],"pickup":[0.,0.,0.],
                    "eligible":false,"active":null,"receipt":null},
                "transport":{"eligible":false,"candidates":[],"active":null},
                "taxi":{"available":false,"can_enter_home":false,"active":null},
                "rideshare":fares,"rideshare_cars":cars,
                "npc_parties":rideshare::npc_world_parties(&room)
            }));
        }
        room.service_transports();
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
        board["npc_parties"] = rideshare::npc_world_parties(&room);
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
