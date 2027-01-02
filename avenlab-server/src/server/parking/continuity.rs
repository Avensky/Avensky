//! One private checkpoint per career in the installed Free Drive world.
use super::*;
use crate::social::world_resume::{ResumeKind, Trip, WorldResume};
use crate::world_sessions::GarageArrival;

impl Server {
    pub(in crate::server) async fn save_location(&self, actor: &str, mut point: WorldResume) -> Result<(), String> {
        let mut data = self.data.lock().await;
        let world = Some(point.world_id);
        if data.authored.main_world != world || data.regional_entry() != world ||
            !data.worlds.get(&point.world_id).is_some_and(|w| w.mode.is_none() && point.for_world(w.id, &w.map)) {
            return Ok(());
        }
        let profile = data.profile(actor)?;
        let Some(career) = profile.active_character.clone().filter(|id| profile.characters.contains_key(id)) else { return Ok(()); };
        let old = profile.world_resumes.get(&career);
        point.revision = old.map_or(0, |v| v.revision);
        if old == Some(&point) { return Ok(()); }
        point.revision = point.revision.saturating_add(1);
        let previous = data.clone();
        data.profiles.get_mut(actor).unwrap().world_resumes.insert(career, point);
        drop(data);
        self.commit(previous).await
    }
}

impl WorldRuntime {
    pub(in crate::server) fn last_location(&self, id: &str) -> Option<WorldResume> {
        if self.round.is_some() || !self.game.clients.contains_key(id) || self.game.bus_rides.contains_key(id)
            || self.in_taxi(id) || self.club.team_race.is_some() || self.club.trials.contains_key(id) { return None; }
        let vehicle = self.game.entities.get(id)?.vehicle_id.clone()?;
        let copy = self.physics.vehicles.get(id)?.tires.garage_copy?;
        let car = self.mixed_live.as_ref().filter(|live| live.walkable())?.parked_pose(&self.physics, id)?;
        let hub = self.hub.as_ref()?;
        let walking = hub.walking(id);
        let [x,y,z,yaw] = if walking { hub.standing_checkpoint(id, &self.physics)? } else { car };
        let point = WorldResume {
            world_id: self.game.room_id, world_map: self.physics.active_map_id()?.to_owned(),
            kind: ResumeKind::Street, district_id: "world".into(), garage_id: None,
            position: [x,y,z], yaw, revision: 0,
            trip: Some(Trip { vehicle, copy, parked: walking.then_some(car) }),
        };
        point.valid().then_some(point)
    }

    /// A single routing decision for stock, customized and fleet vehicles.
    pub(in crate::server) fn garage_site(&self, data: &SocialData, owner: &str, vehicle: &str,
        resume: bool) -> SpawnSite {
        let home = self.garage_departure_site(data, owner);
        if self.hub.is_none() || !self.mixed_live.as_ref().is_some_and(|live| live.walkable())
            || data.regional_entry() != Some(self.game.room_id) || data.authored.main_world != Some(self.game.room_id)
            || !data.profile(owner).is_ok_and(|p| p.active_character.as_ref().is_some_and(|id| p.characters.contains_key(id))) {
            return SpawnSite::Home(home);
        }
        let resume = resume.then(|| self.resume_trip(data, owner, vehicle, home)).flatten();
        SpawnSite::Physical(GarageArrival { home, resume })
    }

    fn resume_trip(&self, data: &SocialData, owner: &str, vehicle: &str,
        home: Option<([f32; 4], &'static str)>) -> Option<WorldResume> {
        let world = self.game.room_id;
        let profile = data.profile(owner).ok()?;
        let map = self.physics.active_map_id()?;
        data.world_resume_for(profile).filter(|p| {
            if !p.for_world(world, map) { return false; }
            let Some(trip) = &p.trip else { return false; };
            if trip.vehicle != vehicle || trip.copy != profile.progression.running_gear_copy(vehicle) { return false; }
            // A sale or a move can withdraw the bay since logout. Revalidate
            // both recorded poses against the current residential assignment.
            for residence in Residence::ALL {
                let Some(bay) = self.residence_bay(residence, None) else { continue; };
                let near = |x: f32, z: f32| (x-bay.position[0]).hypot(z-bay.position[2]) < 8.;
                if (near(p.position[0], p.position[2]) || trip.parked.is_some_and(|v| near(v[0],v[2])))
                    && home.is_none_or(|(grid, _)| !near(grid[0], grid[2])) { return false; }
            }
            true
        }).cloned()
    }

    pub(crate) fn arrive_in_garage(&mut self, id: &str, model: &str, team: &str,
        config: crate::vehicle_state::VehicleConfig, arrival: &GarageArrival)
        -> Result<(RigidBodyHandle, &'static str), String> {
        let live = self.mixed_live.as_mut().ok_or("Free Drive is unavailable.")?;
        let hub = self.hub.as_mut().ok_or("Walking is unavailable.")?;
        let w = &mut self.physics;
        // Walkers are kinematic capsules outside the vehicle broad phase.
        // Apply this clearance to checkpoints, home bays and overflow pavement.
        let free = |[x, y, z, _]: [f32; 4]| {
            let radius = config.chassis_half_extents[0].hypot(config.chassis_half_extents[2]) + 0.5;
            !hub.walker_positions().any(|p| (p[0]-x).hypot(p[2]-z) < radius && (p[1]-y).abs() < 2.5)
        };
        let saved = arrival.resume.as_ref().and_then(|p| {
            let [x,y,z] = p.position;
            let pose = [x,y,z,p.yaw];
            let parked = p.trip.as_ref()?.parked;
            let car = parked.unwrap_or(pose);
            if !free(car) { return None; }
            let handle = live.restore_vehicle(w, id, model, team, car, config).ok()?;
            Some((handle, parked.map(|_| pose)))
        });
        let (body, label, walking, feet) = match saved {
            Some((body, feet)) => (body, "last_location", feet.is_some(), feet),
            None => {
                let home = arrival.home.filter(|(bay, _)| free(*bay));
                if home.is_none() && matches!(arrival.home, Some((_, "imperial_beach"))) {
                    return Err("Wait for the home bay to clear.".into());
                }
                let (body, origin) = live.spawn_fitted_garage_vehicle(w, id, model, team, home, config)?;
                let p = *w.bodies[body].translation();
                if !free([p.x, p.y, p.z, 0.]) {
                    w.despawn_vehicle_for_player(id);
                    return Err("Wait for the departure area to clear.".into());
                }
                (body, origin, true, None)
            }
        };
        hub.physical_garage = true;
        if walking {
            let feet = feet.filter(|p| live.prepare_walker(w, *p));
            if let Err(reason) = hub.arrive(id, w, feet, |p| live.walker_ready(p)) {
                w.despawn_vehicle_for_player(id);
                return Err(reason);
            }
        }
        Ok((body, label))
    }
}
