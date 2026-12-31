//! Stable, private Free Drive reservations. Requests never supply a bay or pose.
mod residences;
use super::*;
use crate::social::residence::Residence;
use crate::world::authored_layout::LayoutObject;
use crate::world::block_colliders::{BlockColliderFile, load_block_collider_file};
use crate::world_sessions::parking_support::{self, ParkingSupport};
use rapier3d::prelude::*;
use std::collections::{HashMap, HashSet};

const CHASSIS_PADDING_M: f32 = 0.08;

#[derive(serde::Serialize)]
struct Bay<'a> {
    id: &'a str,
    name: &'a str,
    position: [f32; 3],
    yaw: f32,
    #[serde(skip)]
    size: [f32; 3],
}

impl<'a> Bay<'a> {
    fn from_marker(o: &'a LayoutObject, [x, z]: [i32; 2], cell: [f32; 2]) -> Self {
        Self {
            id: &o.id,
            name: &o.name,
            yaw: o.yaw,
            size: o.size,
            // passParking draws its marker 3 mm above the driving surface.
            position: [
                o.position[0] + x as f32 * cell[0],
                o.position[1] - 0.003,
                o.position[2] + z as f32 * cell[1],
            ],
        }
    }

    fn same_destination(&self, other: &Bay<'_>) -> bool {
        self.position == other.position && self.yaw == other.yaw && self.size == other.size
    }

    fn frame(&self) -> Isometry<f32> {
        Isometry::new(
            Vector::from(self.position),
            Vector::y() * self.yaw.to_radians(),
        )
    }
}

pub(super) fn eligible_marker(o: &LayoutObject) -> bool {
    o.piece == "parking-bay"
        && !o.solid
        && (2.0..=4.0).contains(&o.size[0])
        && (4.0..=8.0).contains(&o.size[2])
}

// A reconnect lease can outlive a saved edit. Compare the physical
// destination, including the grid anchor, without rejecting a rename.
fn saved_marker_matches(document: &Value, bay: &Bay<'_>) -> bool {
    use crate::world::block_colliders::MapLayout;
    let layout = &document["authored_layout"];
    if layout["repeat"] != false { return false; }
    let Some(marker) = layout["objects"].as_array()
        .and_then(|objects| objects.iter().find(|o| o["id"] == bay.id))
        .and_then(|o| serde_json::from_value::<LayoutObject>(o.clone()).ok())
        .filter(eligible_marker)
    else { return false; };
    let anchor = match serde_json::from_value::<MapLayout>(document["layout"].clone()) {
        Ok(MapLayout::FixedGrid { origin, .. }) => origin,
        Ok(MapLayout::Streamed { .. }) => [0, 0],
        Err(_) => return false,
    };
    let Ok(cell) = serde_json::from_value(document["cell"].clone()) else { return false; };
    let saved = Bay::from_marker(&marker, anchor, cell);
    saved.same_destination(bay)
}

fn map_bays(map: &BlockColliderFile) -> impl Iterator<Item = Bay<'_>> {
    let anchor = map.authored_anchor();
    map.authored_layout.iter().filter(|l| !l.repeat)
        .flat_map(|l| &l.objects).filter(|o| eligible_marker(o))
        .map(move |o| Bay::from_marker(o, anchor, map.cell))
}

// Both checkpoint reconciliation and a live return require fixed, level
// support at the marker height. Only the live car supplies axle locations.
fn level_support(physics: &crate::physics::PhysicsWorld, frame: &Isometry<f32>, x: f32, z: f32) -> bool {
    parking_support::level_support(&physics.query_pipeline, &physics.bodies, &physics.colliders, frame, x, z)
}

impl Server {
    // The save path has already validated the map ID and edit permission.
    // Read the original definition off the async executor, without holding
    // the account lock. A preview or subsequent edit needs no disk read.
    pub(super) async fn stock_parking_source(&self, target: Option<usize>, map: &str)
        -> Result<Option<BlockColliderFile>, String>
    {
        let Some(id) = target else { return Ok(None); };
        {
            let data = self.data.lock().await;
            if !data.parking.contains_key(&id) || data.world_document(id, map).is_some() {
                return Ok(None);
            }
        }
        let path = format!("{}/{map}_colliders.json", crate::social::model::MAP_DIRECTORY);
        let file = tokio::task::spawn_blocking(move || load_block_collider_file(path))
            .await.ok().and_then(Result::ok)
            .filter(|file| file.schema_version == 2 && file.map_id == map)
            .ok_or("Cannot verify the original parking layout. Retry the save.")?;
        Ok(Some(file))
    }
}

impl WorldRuntime {
    fn parking_bays(&self) -> impl Iterator<Item = Bay<'_>> {
        self.physics.active_map_definition().into_iter().flat_map(map_bays)
    }

    /// Query the edited collision world once, including unclaimed bays
    /// that a disconnected driver could try to reserve after reconnect.
    pub(super) fn unsupported_parking_bays(&mut self) -> Result<HashSet<String>, String> {
        if self.parking_bays().next().is_none() { return Ok(HashSet::new()); }
        let map = self.physics.active_map_definition().ok_or("Parking map unavailable.")?;
        if !map.initial_chunks().iter().all(|key| self.physics.block_world.loaded.contains_key(key)) {
            return Err("Cannot verify parking support until the edited map has loaded.".into());
        }
        self.physics.query_pipeline.update(&self.physics.colliders);
        Ok(self.parking_bays().filter(|b| !level_support(&self.physics, &b.frame(), 0., 0.))
            .map(|b| b.id.to_owned()).collect())
    }

    pub(super) fn saved_parking_surfaces(&self) -> ParkingSupport {
        ParkingSupport::capture(&self.physics, self.parking_bays().map(|bay| {
            // The returning vehicle can differ from the one that reserved
            // the bay. Keep fixed geometry above the whole padded footprint;
            // the actual vehicle hull determines which shapes obstruct it.
            let mut column = Cuboid::new(vector![
                bay.size[0] * 0.5 + CHASSIS_PADDING_M, 0.6,
                bay.size[2] * 0.5 + CHASSIS_PADDING_M,
            ]).compute_aabb(&bay.frame());
            column.maxs.y = f32::MAX;
            column
        }))
    }

    /// Apply only on a saved edit, in the same transaction as the document.
    /// Removing a bay ends its reservation even if the ID is reused later.
    pub(super) fn reconcile_parking(&self, data: &mut SocialData, world: usize,
        stock: Option<&BlockColliderFile>, unsupported: &HashSet<String>) -> Result<(), String> {
        let Some(owners) = data.parking.get(&world) else {
            self.reconcile_residences(data, world, unsupported);
            return Ok(());
        };
        let bays: HashMap<_, _> = self.parking_bays().map(|b| (b.id, b)).collect();
        // Resolve the same legacy fallback as admission before installing
        // the first room-specific document. Never edit the shared source.
        let previous = data.worlds.get(&world).and_then(|w| data.world_document(world, &w.map));
        // Recheck precedence in the save transaction. If the first claim
        // arrived during preparation, retry instead of guessing its deck.
        let original: HashMap<_, _> = if previous.is_none() {
            let file = stock.filter(|file| data.worlds.get(&world).is_some_and(|w| w.map == file.map_id))
                .ok_or("Parking changed. Retry the save.")?;
            map_bays(file).map(|b| (b.id, b)).collect()
        } else { HashMap::new() };
        let stale: Vec<_> = owners.iter().filter_map(|(actor, id)| {
            let bay = bays.get(id.as_str());
            let unchanged = bay.is_some_and(|b| !unsupported.contains(b.id) && match previous {
                Some(doc) => saved_marker_matches(doc, b),
                None => original.get(b.id).is_some_and(|old| old.same_destination(b)),
            });
            (!unchanged).then(|| actor.clone())
        }).collect();
        // A moved marker retains the account claim. Retire coordinates
        // until the driver confirms a new supported pose.
        self.reconcile_residences(data, world, unsupported);
        for actor in stale {
            if let Some(profile) = data.profiles.get_mut(&actor) {
                profile.forget_parking_in(world);
            }
        }
        let owners = data.parking.get_mut(&world).unwrap();
        owners.retain(|_, id| bays.contains_key(id.as_str()));
        if owners.is_empty() {
            data.parking.remove(&world);
        }
        Ok(())
    }

    /// Welcomes both forward and reverse parking. A car directly above the
    /// marker on another deck must never claim the lower level.
    fn checked_parking_pose(
        &mut self,
        player: &str,
        saved: Option<&str>,
        document: Option<&Value>,
    ) -> Result<(String, Isometry<f32>), String> {
        if self.hub_walking(player)
            || self.physics.is_defeated(player)
            || !self
                .game
                .entities
                .get(player)
                .and_then(|e| e.vehicle_id.as_deref())
                .is_some_and(crate::hub::supports_vehicle)
        {
            return Err("Get in a supported road car first.".into());
        }
        let physics = &mut self.physics;
        let vehicle = physics.vehicles.get(player).ok_or("Spawn a car first.")?;
        let handle = vehicle.body;
        let config = vehicle.config;
        let body = physics.bodies.get(handle).ok_or("Car unavailable.")?;
        if config.wheels != 4
            || config.tracked
            || body.linvel().norm() >= 0.5
            || body.angvel().norm() >= 0.5
            || (body.rotation() * Vector::y()).y < 0.9
            || !physics
                .wheels
                .get(&handle)
                .is_some_and(|w| w.iter().filter(|w| w.grounded).count() == 4)
        {
            return Err("Stop on level ground with all four wheels down first.".into());
        }
        let current = *body.position();
        physics
            .bodies
            .propagate_modified_body_positions_to_colliders(&mut physics.colliders);
        physics.query_pipeline.update(&physics.colliders);
        let ([hx, hy, hz], [cx, cy, cz]) = config.clearance_box();
        let chassis = Cuboid::new(vector![hx, hy, hz]);
        let offset = Isometry::translation(cx, cy, cz);
        let bay = if let Some(id) = saved {
            self.parking_bays()
                .find(|b| b.id == id)
                .ok_or("Your reserved space is no longer on this map.")?
        } else {
            self.parking_bays()
                .filter_map(|b| {
                    let local = b.frame().inverse() * current;
                    let p = local.translation;
                    if (p.y - config.spawn_height(0.)).abs() >= 0.35
                        || (local.rotation * Vector::z()).z.abs() < 0.9
                        || p.x.abs() > b.size[0] * 0.5
                        || p.z.abs() > b.size[2] * 0.5
                    {
                        return None;
                    }
                    // Project the entire offset, rotated chassis onto both bay
                    // axes. Allow 5 cm for the painted line and suspension sway.
                    let bounds = chassis.compute_aabb(&(local * offset));
                    let width = b.size[0] * 0.5 + 0.05;
                    let depth = b.size[2] * 0.5 + 0.05;
                    (bounds.mins.x >= -width
                        && bounds.maxs.x <= width
                        && bounds.mins.z >= -depth
                        && bounds.maxs.z <= depth)
                        .then_some((p.vector.norm_squared(), b))
                })
                .min_by(|a, b| a.0.total_cmp(&b.0))
                .ok_or("Park inside a marked space, facing in or out.")?
                .1
        };
        if document.is_some_and(|doc| !saved_marker_matches(doc, &bay)) {
            return Err("The space was removed or changed. Rejoin the updated world.".into());
        }
        if hx + cx.abs() > bay.size[0] * 0.5 || hz + cz.abs() > bay.size[2] * 0.5 {
            return Err("This car is too large for that space.".into());
        }
        let physics = &self.physics;
        let frame = bay.frame();
        let pose = frame * Isometry::translation(0., config.spawn_height(0.), 0.);
        let (half, center) = config.clearance_with_margin(CHASSIS_PADDING_M);
        let hull = pose * Isometry::translation(center[0], center[1], center[2]);
        // A missing deck must never resolve to the street or a different deck.
        for (x, z) in [
            (0., 0.),
            (config.front_track_width * 0.5, config.front_axle_z),
            (-config.front_track_width * 0.5, config.front_axle_z),
            (config.rear_track_width * 0.5, config.rear_axle_z),
            (-config.rear_track_width * 0.5, config.rear_axle_z),
        ] {
            if self.saved_parking_support.as_ref().is_some_and(|saved| !saved.supports(&frame, x, z)) {
                return Err("The updated world has no parking surface here.".into());
            }
            if !level_support(physics, &frame, x, z)
            {
                return Err("This space needs a clear, level parking surface.".into());
            }
        }
        let clearance = Cuboid::new(Vector::from(half));
        if self.saved_parking_support.as_ref().is_some_and(|saved| saved.obstructs(&hull, &clearance)) {
            return Err("The parking space is blocked in the updated world.".into());
        }
        if physics.coast.as_ref().is_some_and(|coast| {
            coast
                .hazard(&pose.translation.vector, hull.translation.y - hy)
                .is_some()
        }) || physics
            .query_pipeline
            .intersection_with_shape(
                &physics.bodies,
                &physics.colliders,
                &hull,
                &clearance,
                QueryFilter::default()
                    .exclude_sensors()
                    .exclude_rigid_body(handle),
            )
            .is_some()
            || self
                .game
                .clients
                .keys()
                .filter_map(|p| self.hub_feet(p))
                .any(|feet| {
                    let p = frame.inverse_transform_point(&Point::from(feet));
                    p.x.abs() < hx + 0.4 && p.z.abs() < hz + 0.4 && (-1.7..2.5).contains(&p.y)
                })
        {
            return Err("The parking space is blocked. Wait for it to clear.".into());
        }
        Ok((bay.id.to_owned(), pose))
    }
}

impl Server {
    /// Server::handle serializes ownership changes. Hold the room lock through
    /// clearance and movement, but release it before any disk access.
    pub(super) async fn handle_parking(
        &self,
        player: &str,
        action: &str,
        request: &Value,
    ) -> Result<Value, String> {
        let client = self
            .connections
            .lock()
            .await
            .get(player)
            .cloned()
            .ok_or("Connection closed.")?;
        let actor = client.profile_id.ok_or("Choose a player profile first.")?;
        let world = client.world_id.ok_or("Join a Free Drive world first.")?;
        let runtime = self.runtime(player).await?;
        let mut room = runtime.lock().await;
        let mut data = self.data.lock().await;
        data.profile(&actor)?;
        if request["world_id"].as_u64() != Some(world as u64)
            || room.game.room_id != world
            || !room.game.clients.contains_key(player)
            || room.round.is_some()
            || !data
                .worlds
                .get(&world)
                .is_some_and(|w| w.mode.is_none() && room.physics.active_map_id() == Some(&w.map))
        {
            return Err("Parking requires the current Free Drive world.".into());
        }
        let revision = room
            .physics
            .map_revision()
            .ok_or("Map unavailable.")?
            .to_owned();
        if action != "parking_get" && request["revision"].as_str() != Some(&revision) {
            return Err("The map changed. Refresh parking and try again.".into());
        }
        let is_title_change = matches!(action, "residence_grant" | "residence_revoke");
        if request.get("residence_id").is_some() || is_title_change {
            let home: Residence = serde_json::from_value(request["residence_id"].clone())
                .map_err(|_| "Choose an existing residence.")?;
            if data.authored.main_world != Some(world) {
                return Err("Residential parking requires the configured main world.".into());
            }
            let (reply, previous) = if is_title_change {
                if !self.staff.permissions(data.profile(&actor)?).game_master {
                    return Err("Only the registered game master can assign a residence.".into());
                }
                let before = data.clone();
                let grant = action == "residence_grant";
                let changed = room.change_residence_title(&mut data, world, home, request, grant)?;
                (json!({"residence_id":home,"world_id":world,"granted":grant}), changed.then_some(before))
            } else {
                room.residential_parking(&mut data, world, &actor, player, home, action, &revision)?
            };
            drop(data);
            drop(room);
            if let Some(previous) = previous { self.commit(previous).await?; }
            return Ok(reply);
        }
        let document = data.world_document(world, &data.worlds[&world].map);
        let owners = data.parking.get(&world);
        let saved = owners.and_then(|owners| owners.get(&actor));
        let mut previous = None;
        match action {
            "parking_get" => {}
            "parking_reserve" => {
                let (id, parked_pose) = room.checked_parking_pose(player, None, document)?;
                let changed = saved != Some(&id);
                if changed && Residence::ALL.iter().any(|home| home.marker() == id) {
                    return Err("Select your owned residence to reserve its marked bay.".into());
                }
                if changed && owners.is_some_and(|owners| owners.values().any(|b| b == &id)) {
                    return Err("Another player reserved this space.".into());
                }
                // A valid parking reservation is a safe, server-confirmed
                // checkpoint. Store it only for the configured main world.
                // Coordinates remain read-only until the resume spawn path has
                // a collision-checked restore implementation.
                let mut checkpoint = None;
                if data.authored.main_world == Some(world) {
                    let map_id = data.worlds.get(&world).map(|w| w.map.clone());
                    if let Some(map_id) = map_id {
                        let career = data.profile(&actor)?.career_id().to_owned();
                        let pos = parked_pose.translation.vector;
                        let forward = parked_pose.rotation * Vector::z();
                        let yaw = forward.x.atan2(forward.z);
                        let profile = data.profiles.get(&actor).ok_or("Profile unavailable.")?;
                        let revision = profile.world_resumes.get(&career)
                            .map_or(Some(1), |v| v.revision.checked_add(1));
                        if let Some(revision) = revision {
                            let next = crate::social::world_resume::WorldResume {
                                world_id: world, world_map: map_id,
                                // District boundaries are not yet georeferenced.
                                district_id: "world".into(),
                                position: [pos.x, pos.y, pos.z],
                                yaw, garage_id: None,
                                kind: crate::social::world_resume::ResumeKind::Parking,
                                revision,
                            };
                            if next.valid() {
                                checkpoint = Some((career, next));
                            }
                        }
                    }
                }
                if changed || checkpoint.is_some() {
                    previous = Some(data.clone());
                    let profile = data.profiles.get_mut(&actor).unwrap();
                    // Compute the next revision before retiring the old account
                    // claim. Reconfirming the same bay keeps other careers valid.
                    if changed {
                        profile.forget_parking_in(world);
                    }
                    if let Some((career, next)) = checkpoint {
                        profile.world_resumes.insert(career, next);
                    }
                }
                if changed {
                    data.parking
                        .entry(world)
                        .or_default()
                        .insert(actor.clone(), id);
                }
            }
            "parking_return" => {
                if room.transport_loaded(player) { return Err("Unload the flatbed before returning to a reserved space.".into()); }
                let id = saved.ok_or("Reserve a space in this world first.")?;
                let (_, pose) = room.checked_parking_pose(player, Some(id), document)?;
                room.physics.relocate_vehicle(player, pose);
                // Queue the destination window before replying, even between streaming ticks.
                room.update_regional_land(Some(player));
            }
            "parking_release" => {
                if saved.is_some() {
                    previous = Some(data.clone());
                    let owners = data.parking.get_mut(&world).unwrap();
                    owners.remove(&actor);
                    if owners.is_empty() {
                        data.parking.remove(&world);
                    }
                    data.profiles.get_mut(&actor).unwrap().forget_parking_in(world);
                }
            }
            _ => return Err("Unknown parking action.".into()),
        }
        let bay = data
            .parking
            .get(&world)
            .and_then(|owners| owners.get(&actor))
            .and_then(|id| room.parking_bays().find(|b| b.id == id));
        let career = data.profile(&actor)?.career_id();
        let residences = room.residence_list(&data, world, &actor, career);
        let regular = room.regular_parking_available(&data, world, &actor);
        let mut reply = json!({"parking":{"world_id":world,"revision":revision,"bay":bay,
            "regular_available":regular, "available":regular || !residences.is_empty()}});
        if !residences.is_empty() {
            reply["parking"]["residences"] = json!(residences);
            reply["parking"]["active_residence_id"] = json!(data.active_residence(&actor, career));
        }
        drop(data);
        drop(room);
        if let Some(previous) = previous {
            self.commit(previous).await?;
        }
        Ok(reply)
    }
}
