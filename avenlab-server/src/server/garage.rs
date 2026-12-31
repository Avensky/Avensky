use super::*;
#[path = "garage_gear.rs"]
mod gear;
use crate::social::garage::{GarageLayout, SavedGarage};

fn installed_build_chassis(id: &str) -> bool {
    crate::vehicle_setup::config_for_vehicle(id)
        .or_else(|| crate::vehicle_setup::staging_fleet_config(id))
        .or_else(|| crate::vehicle_setup::workshop_truck_config(id))
        .is_some_and(|config| config.wheeled_ground())
}

#[test]
fn garage_build_catalog_only_references_installed_ground_chassis() {
    let catalog: std::collections::BTreeMap<String, Vec<String>> =
        serde_json::from_str(include_str!("../assets/garage-builds.json")).unwrap();
    for (base, options) in catalog {
        assert!(installed_build_chassis(&base), "{base}");
        for id in options {
            assert!(installed_build_chassis(&id), "{id}");
        }
    }
}

impl Server {
    pub(super) fn full_garage(&self, player: &str, profile: &Profile) -> bool {
        self.staff.permissions(profile).game_master ||
            (self.private_staging && profile.account.is_some() &&
             self.accounts.as_ref().is_some_and(|access| access.garage_reviewer(player, &profile.id)))
    }

    /// Claim an included build, optionally fitting it to one active copy.
    /// Home, marina and regional driving keep their own admission checks.
    pub(super) async fn claim_garage_build(
        &self,
        player: &str,
        value: &Value,
    ) -> Result<Value, String> {
        let owner = self.actor(player).await?;
        if !self.private_staging || !self.connections.lock().await.get(player)
            .is_some_and(|client| client.staging_session.as_deref().is_some_and(|id| !id.is_empty()))
        {
            return Err("Sign in to the private staging garage first.".into());
        }
        let slot = value["character_slot_id"].as_str().ok_or("Choose a saved character.")?;
        let base = value["base"].as_str().ok_or("Choose a base vehicle.")?;
        let vehicle = value["vehicle"].as_str().ok_or("Choose a build.")?;
        let revision = value["garage_revision"].as_u64().ok_or("Refresh your garage first.")?;
        if value["confirm"].as_bool() != Some(true) || value.get("price").is_some() {
            return Err("Confirm this complimentary build first.".into());
        }
        if ![base, vehicle].into_iter().all(|id| self.staging_craft_available(id) && installed_build_chassis(id)) {
            return Err("Choose an installed road build.".into());
        }
        let mut data = self.data.lock().await;
        let profile = data.profile(&owner)?;
        if !self.player_accounts_enabled() || profile.account.is_none()
            || profile.active_character.as_deref() != Some(slot) || !profile.characters.contains_key(slot)
        {
            return Err("Select this character on your registered account first.".into());
        }
        if self.full_garage(player, profile) {
            return Err("Developer previews never grant builds.".into());
        }
        // Validate against a copy of this career before taking a snapshot of
        // every account. Rejected requests and retries never need one.
        let mut p = profile.progression.clone();
        let copy = match (value.get("equip"), value.get("garage_copy")) {
            (None, None) => None,
            (Some(Value::Bool(true)), Some(number)) => Some(number.as_u64()
                .and_then(|n| u32::try_from(n).ok()).ok_or("Choose the active car number.")?),
            _ => return Err("Choose a build and its active car number.".into()),
        };
        if copy.is_some() {
            p.update_garage_build(base, vehicle, revision, copy)?;
        } else {
            p.claim_garage_build(base, vehicle, revision)?;
        }
        let mut result = json!({
            "character_slot_id": slot, "base": base, "vehicle": vehicle,
            "charged": 0, "cash": p.cash, "garage_revision": p.garage_revision,
            "garage_vehicles": p.garage_vehicles(), "garage_suspension": p.garage_suspension,
        });
        if let Some(number) = copy {
            result["garage_copy"] = json!(number);
            result["garage_collection"] = p.collection_view();
        }
        if p.garage_revision != profile.progression.garage_revision {
            let previous = data.clone();
            data.profiles.get_mut(&owner).ok_or("Profile unavailable.")?.progression = p;
            drop(data);
            self.commit(previous).await?;
        }
        Ok(result)
    }

    /// Unlock a kit for one chassis on the selected career. Installation and
    /// previews never spend AVB. The operations lock also serializes job payouts.
    pub(super) async fn buy_garage_suspension(
        &self,
        player: &str,
        value: &Value,
    ) -> Result<Value, String> {
        let owner = self.actor(player).await?;
        let slot = value["character_slot_id"].as_str().ok_or("Choose a saved character.")?;
        let vehicle = value["vehicle"].as_str().ok_or("Choose a vehicle.")?;
        let kit = value["kit"].as_str().ok_or("Choose a suspension kit.")?;
        let revision = value["garage_revision"].as_u64().ok_or("Refresh your garage before buying.")?;
        let mut data = self.data.lock().await;
        let profile = data.profile(&owner)?;
        if !self.player_accounts_enabled() || profile.account.is_none()
            || profile.active_character.as_deref() != Some(slot) || !profile.characters.contains_key(slot)
        {
            return Err("Select this character on your registered account first.".into());
        }
        if self.full_garage(player, profile) {
            return Err("Developer previews never spend AVB.".into());
        }
        let p = &profile.progression;
        if !p.garage_vehicles().contains(vehicle) {
            return Err("Earn this vehicle before buying suspension.".into());
        }
        let fit = crate::vehicle_setup::config_for_vehicle(vehicle)
            .and_then(|config| config.suspension_fit)
            .ok_or("This vehicle does not support suspension kits.")?;
        let price = match kit {
            "springs" => 450,
            "air" => 2200,
            "hydraulic" if fit.hydraulics.is_some() => 3600,
            _ => return Err("Choose a supported suspension kit.".into()),
        };
        if value["confirm"].as_bool() != Some(true) || value["price"].as_u64() != Some(price) {
            return Err(format!("Confirm the {price} AVB suspension purchase."));
        }
        let receipt = |p: &crate::alpha::progression::Progression, charged: u64| json!({
            "character_slot_id": slot, "vehicle": vehicle, "kit": kit,
            "charged": charged, "cash": p.cash, "garage_revision": p.garage_revision,
            "garage_suspension": p.garage_suspension
        });
        // A retry after a dropped reply can recover ownership even if another
        // transaction has since changed the balance or the garage revision.
        if p.garage_suspension.get(vehicle).is_some_and(|kits| kits.contains(kit)) {
            return Ok(receipt(p, 0));
        }
        if revision != p.garage_revision {
            return Err("Your garage changed. Review this purchase again.".into());
        }
        let cash = p.cash.checked_sub(price).ok_or_else(|| format!("This kit costs {price} AVB."))?;
        let next = revision.checked_add(1).ok_or("Garage revision limit reached.")?;
        let previous = data.clone();
        let p = &mut data.profiles.get_mut(&owner).ok_or("Profile unavailable.")?.progression;
        p.garage_suspension.entry(vehicle.into()).or_default().insert(kit.into());
        p.cash = cash;
        p.garage_revision = next;
        let result = receipt(p, price);
        drop(data);
        self.commit(previous).await?;
        Ok(result)
    }

    /// Preview is private to the account. Only its active character may
    /// move. The selected title survives a cold start without a parked car.
    pub(super) async fn personal_residence(
        &self,
        player: &str,
        action: &str,
        value: &Value,
    ) -> Result<Value, String> {
        use crate::social::residence::Residence;

        let owner = self.actor(player).await?;
        let career = value["career_id"].as_str().ok_or("Choose a saved character.")?;
        let mut data = self.data.lock().await;
        let profile = data.profile(&owner)?;
        if !profile.has_residential_career(career) {
            return Err("Choose a character on your registered account.".into());
        }
        let owned: Vec<_> = data.owned_residences(&owner, career).map(|(home, _)| home).collect();
        let current = data.active_residence(&owner, career);
        let snapshot = |selected: Option<Residence>| {
            json!({"housing": {"career_id": career, "residence_id": selected, "owned": owned}})
        };
        if action == "residence_get" {
            return Ok(snapshot(current));
        }
        if profile.career_id() != career {
            return Err("Select this character before moving.".into());
        }
        // Missing and malformed requests must never act as a move-out.
        let choice = value.get("residence_id").ok_or("Choose your new home.")?;
        let selected: Option<Residence> = serde_json::from_value(choice.clone())
            .map_err(|_| "Choose your new home.")?;
        if selected.is_some_and(|home| !owned.contains(&home)) {
            return Err("This character does not own that home.".into());
        }
        if selected == current {
            return Ok(snapshot(current));
        }
        let world = data.authored.main_world.ok_or("Your home world is unavailable.")?;
        let previous = data.clone();
        let titles = data.authored.residences.get_mut(&world).ok_or("Your homes are unavailable.")?;
        for (home, title) in titles {
            if title.owner == owner && title.career == career {
                title.moved_in = Some(*home) == selected;
            }
        }
        drop(data);
        self.commit(previous).await?;
        Ok(snapshot(selected))
    }


    /// handle() has already serialized control-plane operations. The account key always
    /// comes from the authenticated socket. Personal furniture never enters social broadcasts.
    pub(super) async fn personal_garage(
        &self,
        player: &str,
        action: &str,
        value: &Value,
    ) -> Result<Value, String> {
        let owner = self.actor(player).await?;
        let mut data = self.data.lock().await;
        let saved = data.profile(&owner)?.garage.as_ref();
        let revision = saved.map_or(0, |s| s.revision);
        let snapshot = || json!({
            "owner": owner, "revision": revision, "layout": saved.map(|s| &s.layout)
        });
        if action == "garage_layout_get" {
            return Ok(snapshot());
        }
        let expected = value["revision"].as_u64().ok_or("Reload your garage before saving.")?;
        let layout: GarageLayout = serde_json::from_value(value["layout"].clone())
            .map_err(|_| "Choose a placement for each garage furnishing.")?;
        if !layout.in_room() {
            return Err("Keep each garage furnishing on the garage floor.".into());
        }
        // A retry after an acknowledgement was lost is already committed.
        if saved.is_some_and(|s| s.layout == layout) {
            return Ok(snapshot());
        }
        if expected != revision {
            let mut result = snapshot();
            result["conflict"] = Value::Bool(true);
            return Ok(result);
        }
        let revision = revision.checked_add(1).ok_or("Garage revision limit reached.")?;
        let previous = data.clone();
        let result = json!({ "owner": owner, "revision": revision, "layout": layout });
        data.profiles.get_mut(&owner).unwrap().garage = Some(SavedGarage { revision, layout });
        drop(data);
        self.commit(previous).await?;
        Ok(result)
    }
}

impl Server {
    /// Control-plane operations serialize this purchase with job payouts,
    /// appearance edits and character changes. All prices are checked here.
    pub(super) async fn place_garage_order(&self, player: &str, value: &Value) -> Result<Value,String> {
        use crate::alpha::collection::Order;
        let owner = self.actor(player).await?;
        if !self.private_staging || !self.player_accounts_enabled() ||
            !self.connections.lock().await.get(player)
                .is_some_and(|client| client.staging_session.as_deref().is_some_and(|id| !id.is_empty())) {
            return Err("Sign in to the staging garage first.".into());
        }
        let slot = value["character_slot_id"].as_str().ok_or("Select a character first.")?;
        let order: Order = serde_json::from_value(value["order"].clone()).map_err(|_|"Review this order again.")?;
        if value["confirm"].as_bool() != Some(true) || !self.staging_craft_available(&order.vehicle)
            || !installed_build_chassis(&order.vehicle) {
            return Err("Confirm an installed road car.".into());
        }
        let mut data = self.data.lock().await;
        let profile = data.profile(&owner)?;
        if profile.account.is_none() || profile.active_character.as_deref() != Some(slot)
            || !profile.characters.contains_key(slot) || self.full_garage(player, profile) {
            return Err("Orders require the selected character's own garage.".into());
        }
        let mut p = profile.progression.clone();
        let changed = p.garage_order(&order)?;
        let result = json!({"order":order, "character_slot_id":slot,
            "garage_revision":p.garage_revision, "garage_collection":p.collection_view(),
            "garage_vehicles":p.garage_vehicles(), "garage_suspension":p.garage_suspension,
            "cash":p.cash, "hero_loadouts":p.hero_loadouts, "cosmetics_revision":p.cosmetics_revision});
        if changed {
            let previous = data.clone();
            data.profiles.get_mut(&owner).ok_or("Profile unavailable.")?.progression = p;
            drop(data);
            self.commit(previous).await?;
        }
        Ok(result)
    }
}

#[test]
fn showroom_chassis_have_road_physics() {
    for (id, price) in crate::alpha::collection::MARKET.iter() {
        assert!(installed_build_chassis(id), "{id}");
        assert!([8000,16000,28000].contains(price));
    }
}
