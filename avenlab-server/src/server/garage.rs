use super::*;
use crate::social::garage::{GarageLayout, SavedGarage};

impl Server {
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
