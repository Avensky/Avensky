use super::*;
use crate::social::{
    residence::{BayPlacement, Residence, ResidenceTitle},
    world_resume::{ResumeKind, WorldResume},
};

impl Bay<'_> {
    fn placement(&self) -> BayPlacement {
        BayPlacement {
            position: self.position,
            yaw: self.yaw,
            size: self.size,
        }
    }
}

impl WorldRuntime {
    pub(super) fn regular_parking_available(&self, data: &SocialData, world: usize, actor: &str) -> bool {
        // A reservation from before titles existed remains usable until released.
        data.parking.get(&world).is_some_and(|leases| leases.contains_key(actor))
            || self.parking_bays().any(|bay| !Residence::ALL.iter().any(|home| home.marker() == bay.id))
    }

    pub(super) fn residence_bay(&self, home: Residence, document: Option<&Value>) -> Option<Bay<'_>> {
        let mut candidates = self.parking_bays().filter(|bay| bay.id == home.marker());
        let bay = candidates.next()?;
        (candidates.next().is_none()
            && document.is_none_or(|saved| saved_marker_matches(saved, &bay)))
        .then_some(bay)
    }

    /// Resolve only the active career's installed garage. A checkpoint can identify
    /// an eligible reserved bay, but its saved transform never places a new car.
    pub(in crate::server) fn garage_departure_site(
        &self,
        data: &SocialData,
        actor: &str,
    ) -> Option<([f32; 4], &'static str)> {
        let world = self.game.room_id;
        let info = data.worlds.get(&world)?;
        if data.authored.main_world != Some(world) || info.mode.is_some()
            || self.physics.active_map_id() != Some(info.map.as_str())
        {
            return None;
        }
        let driver = data.profile(actor).ok()?;
        let career = driver.career_id();
        let moved_in = data.active_residence(actor, career);
        let saved = || {
            let checkpoint = driver.world_resumes.get(career)?;
            if checkpoint.kind != ResumeKind::Garage || !checkpoint.for_world(world, &info.map) {
                return None;
            }
            data.owned_residences(actor, career).find_map(|(home, title)| {
                (title.reserved && checkpoint.garage_id.as_deref() == Some(home.id())).then_some(home)
            })
        };
        let selected = moved_in.or_else(saved);
        let home = selected.unwrap_or(Residence::LoganHome);
        let bay = self.residence_bay(home, None)?;
        // The starter family garage grants no title or parking rights. Never
        // borrow a different career's home, stale placement or legacy lease.
        let title = data.authored.residences.get(&world).and_then(|sites| sites.get(&home));
        if title.is_some_and(|t| t.owner != actor || t.career != career || t.placement != bay.placement())
            || data.parking.get(&world).is_some_and(|leases| leases.values().any(|id| id == bay.id))
        {
            return None;
        }
        let [x, road, z] = bay.position;
        let origin = selected.map_or("family_garage", Residence::id);
        Some(([x, road, z, bay.yaw.to_radians()], origin))
    }

    pub(super) fn residence_list(
        &self,
        data: &SocialData,
        world: usize,
        actor: &str,
        career: &str,
    ) -> Vec<Value> {
        if data.authored.main_world != Some(world) {
            return vec![];
        }
        let document = data.world_document(world, &data.worlds[&world].map);
        data.authored.residences.get(&world).into_iter().flatten().filter_map(|(home, title)| {
            if title.owner != actor || title.career != career { return None; }
            let installed = self.residence_bay(*home, document).is_some_and(|b| b.placement() == title.placement);
            Some(json!({"id":home, "label":home.label(), "installed":installed, "reserved":title.reserved && installed}))
        }).collect()
    }

    pub(super) fn reconcile_residences(
        &self,
        data: &mut SocialData,
        world: usize,
        unsupported: &HashSet<String>,
    ) {
        for home in Residence::ALL {
            let Some(title) = data
                .authored
                .residences
                .get(&world)
                .and_then(|sites| sites.get(&home))
            else {
                continue;
            };
            if title.reserved
                && (unsupported.contains(home.marker())
                    || !self
                        .residence_bay(home, None)
                        .is_some_and(|b| b.placement() == title.placement))
            {
                data.clear_residence_checkpoint(world, home);
                data.authored
                    .residences
                    .get_mut(&world)
                    .unwrap()
                    .get_mut(&home)
                    .unwrap()
                    .reserved = false;
            }
        }
    }

    pub(super) fn change_residence_title(
        &mut self,
        data: &mut SocialData,
        world: usize,
        home: Residence,
        request: &Value,
        grant: bool,
    ) -> Result<bool, String> {
        let owner = request["owner_id"]
            .as_str()
            .ok_or("Choose a registered owner.")?;
        let career = request["career_id"]
            .as_str()
            .ok_or("Choose an existing career.")?;
        let existing = data
            .authored
            .residences
            .get(&world)
            .and_then(|titles| titles.get(&home));
        if existing.is_some_and(|title| title.owner != owner || title.career != career) {
            return Err("This residence belongs to another career.".into());
        }
        if !grant {
            if existing.is_none() {
                return Ok(false);
            }
            data.clear_residence_checkpoint(world, home);
            let titles = data.authored.residences.get_mut(&world).unwrap();
            titles.remove(&home);
            if titles.is_empty() {
                data.authored.residences.remove(&world);
            }
            return Ok(true);
        }
        let target = data.profile(owner)?;
        if !target.has_residential_career(career) {
            return Err("Choose the registered owner's existing career.".into());
        }
        if data
            .parking
            .get(&world)
            .is_some_and(|owners| owners.values().any(|id| id == home.marker()))
        {
            return Err(
                "A prior parking lease must be released before assigning this home.".into(),
            );
        }
        self.physics.query_pipeline.update(&self.physics.colliders);
        let document = data.world_document(world, &data.worlds[&world].map);
        let bay = self
            .residence_bay(home, document)
            .ok_or("This home has no installed residential bay in this world.")?;
        if !level_support(&self.physics, &bay.frame(), 0., 0.) {
            return Err("The residential bay has no level support.".into());
        }
        let placement = bay.placement();
        if let Some(title) = existing {
            return if title.placement == placement {
                Ok(false)
            } else {
                Err("Revoke the previous placement before granting the moved residence.".into())
            };
        }
        data.authored.residences.entry(world).or_default().insert(
            home,
            ResidenceTitle {
                owner: owner.into(),
                career: career.into(),
                placement,
                reserved: false,
                moved_in: false,
            },
        );
        Ok(true)
    }

    pub(super) fn residential_parking(
        &mut self,
        data: &mut SocialData,
        world: usize,
        actor: &str,
        player: &str,
        home: Residence,
        action: &str,
        revision: &str,
    ) -> Result<(Value, Option<SocialData>), String> {
        let career = data.profile(actor)?.career_id().to_owned();
        let title = data
            .authored
            .residences
            .get(&world)
            .and_then(|titles| titles.get(&home))
            .filter(|title| title.owner == actor && title.career == career)
            .ok_or("This career does not own that residence.")?;
        let map = data.worlds[&world].map.clone();
        let document = data.world_document(world, &map);
        let installed = self
            .residence_bay(home, document)
            .is_some_and(|b| b.placement() == title.placement);
        let mut previous = None;
        let mut readiness = None;
        match action {
            "parking_get" | "parking_return" => {
                let destination = if !installed {
                    Err("The residential bay has moved or is unavailable.".to_owned())
                } else if !title.reserved {
                    Err("Park in this home bay first.".into())
                } else if self.transport_loaded(player) {
                    Err("Unload the flatbed before returning to a reserved space.".into())
                } else {
                    self.checked_parking_pose(player, Some(home.marker()), document)
                };
                if action == "parking_return" {
                    self.physics.relocate_vehicle(player, destination?.1);
                    self.update_regional_land(Some(player));
                } else {
                    readiness = Some(destination.map(|_| ()));
                }
            }
            "parking_reserve" => {
                if !installed {
                    return Err("The residential bay has moved or is unavailable.".into());
                }
                let (id, pose) = self.checked_parking_pose(player, None, document)?;
                if id != home.marker() {
                    return Err("Stop inside the selected home's marked bay.".into());
                }
                let revision = data
                    .profile(actor)?
                    .world_resumes
                    .get(&career)
                    .map_or(Some(1), |p| p.revision.checked_add(1))
                    .ok_or("Checkpoint revision limit reached.")?;
                let p = pose.translation.vector;
                let forward = pose.rotation * Vector::z();
                let checkpoint = WorldResume {
                    trip: None,
                    world_id: world,
                    world_map: map,
                    district_id: home.district().into(),
                    position: [p.x, p.y, p.z],
                    yaw: forward.x.atan2(forward.z),
                    garage_id: Some(home.id().into()),
                    kind: ResumeKind::Garage,
                    revision,
                };
                if !checkpoint.valid() {
                    return Err("The residential position is invalid.".into());
                }
                previous = Some(data.clone());
                data.profiles
                    .get_mut(actor)
                    .unwrap()
                    .world_resumes
                    .insert(career.clone(), checkpoint);
                data.authored
                    .residences
                    .get_mut(&world)
                    .unwrap()
                    .get_mut(&home)
                    .unwrap()
                    .reserved = true;
            }
            "parking_release" => {
                if title.reserved {
                    previous = Some(data.clone());
                    data.clear_residence_checkpoint(world, home);
                    data.authored
                        .residences
                        .get_mut(&world)
                        .unwrap()
                        .get_mut(&home)
                        .unwrap()
                        .reserved = false;
                }
            }
            _ => return Err("Unknown residential parking action.".into()),
        }
        let reserved = data.authored.residences[&world][&home].reserved;
        let bay = (installed && reserved)
            .then(|| self.residence_bay(home, None))
            .flatten();
        let mut status = json!({"world_id":world,"revision":revision,"available":true,"residence_id":home,"bay":bay,
            "regular_available":self.regular_parking_available(data,world,actor),
            "active_residence_id":data.active_residence(actor,&career),
            "residences":self.residence_list(data,world,actor,&career)});
        if let Some(result) = readiness {
            status["return_ready"] = json!(result.is_ok());
            status["return_reason"] = json!(result.err());
        }
        Ok((json!({"parking":status}), previous))
    }
}
