//! Repeatable, per-truck jobs on the installed Harbor Loop. The active cargo
//! travels with the physical vehicle, including its short reconnect lease.
//! Only a server-generated ticket can settle, in the same save as the wallet.
use super::*;
use crate::{tow_yard::PICKUP, vehicle_state::Vehicle};
use rapier3d::prelude::{MassProperties, Point, RigidBody, Vector};
use serde::{Deserialize, Serialize};

#[derive(Clone, Serialize, Deserialize)]
pub(crate) struct Receipt {
    pub id: String,
    pub offer: String,
    pub avb: u64,
}

#[derive(Clone, Copy, Serialize)]
struct Dock {
    width: f32,
    length: f32,
    reverse_m: f32,
    angle_deg: f32,
}

#[derive(Serialize)]
struct Alignment {
    lateral_m: f32,
    longitudinal_m: f32,
    angle_deg: f32,
    reverse_m: f32,
    aligned: bool,
    inside: bool,
}

#[derive(Clone, Copy, Serialize)]
pub(crate) struct Offer {
    pub id: &'static str,
    title: &'static str,
    destination: &'static str,
    pub kg: f32,
    avb: u64,
    pub drop: [f32; 3],
    dock: Dock,
    #[serde(skip)]
    pub center: [f32; 3],
    #[serde(skip)]
    size: [f32; 3],
}

const PUMP_PALLET: Offer = Offer {
    id: "pumps",
    title: "Drainage pumps",
    destination: "High Bridge approach",
    kg: 320.,
    avb: 65,
    drop: [108., 0., -289.],
    dock: Dock {
        width: 5.4,
        length: 10.,
        reverse_m: 3.,
        angle_deg: 18.,
    },
    center: [0., 0.50, -1.48],
    size: [1.14, 0.74, 0.94],
};

pub(crate) const OFFERS: [Offer; 3] = [
    PUMP_PALLET,
    Offer {
        id: "cable",
        title: "Power cable",
        destination: "Helipad access",
        kg: 760.,
        avb: 130,
        drop: [-455., 0.084375, 225.],
        dock: Dock {
            width: 4.2,
            length: 8.6,
            reverse_m: 5.,
            angle_deg: 10.,
        },
        center: [0., 0.57, -1.88],
        size: [1.30, 0.88, 1.18],
    },
    Offer {
        id: "flatbed",
        title: "Flatbed recovery",
        destination: "High Bridge approach",
        kg: 1770.,
        avb: 215,
        drop: [108., 0., -289.],
        dock: Dock {
            width: 3.8,
            length: 8.,
            reverse_m: 6.,
            angle_deg: 8.,
        },
        // Separate chassis. No extra bed mass is added to the Sierra.
        center: [0.; 3],
        size: [2.36, 0.2, 5.4],
    },
];

impl Offer {
    pub(crate) fn flatbed(self) -> bool {
        self.id == "flatbed"
    }

    pub(crate) fn mass(self) -> MassProperties {
        let [x, y, z] = self.size.map(|n| n * n);
        let inertia = Vector::new(y + z, x + z, x + y) * (self.kg / 12.);
        MassProperties::new(Point::from(self.center), self.kg, inertia)
    }
}

pub(crate) struct Job {
    pub offer: Offer,
    pub loaded: bool,
    id: String,
    career: String,
    last: [f32; 2],
    remaining: f32,
    reverse_m: f32,
}

impl Job {
    #[cfg(test)]
    pub(crate) fn finish_test_haul(&mut self) {
        self.remaining = 0.;
    }

    fn can_load(&self, room: &WorldRuntime, v: &Vehicle) -> bool {
        if self.loaded || !parked(room, v, PICKUP) {
            return false;
        }
        if !self.offer.flatbed() {
            return true;
        }
        let truck = &room.physics.bodies[v.body];
        let p = truck.translation();
        let dir = truck.rotation() * Vector::z();
        if (p.x - PICKUP[0]).abs() > 2.
            || (p.z - PICKUP[2]).abs() > 2.
            || dir.x.atan2(dir.z).abs() > 12_f32.to_radians()
        {
            return false;
        }
        // Walking drivers have no Rapier collider. Do not materialize a rig over them.
        let deck = crate::trailer::spawn_pose(truck);
        !room
            .game
            .entities
            .keys()
            .filter_map(|p| room.hub_feet(p))
            .any(|feet| {
                let q = deck.inverse_transform_point(&Point::from(feet));
                q.x.abs() < 1.7 && q.y.abs() < 2.5 && (-3.2..4.6).contains(&q.z)
            })
            && room.physics.can_attach_trailer(v.body)
    }

    fn can_cancel(&self, room: &WorldRuntime, v: &Vehicle) -> bool {
        if !self.loaded || !self.offer.flatbed() {
            return true;
        }
        let b = &room.physics.bodies[v.body];
        b.linvel().norm() < 0.5
            && b.angvel().norm() < 0.5
            && room
                .physics
                .trailer_body(v.body)
                .is_some_and(|t| t.linvel().norm() < 0.5 && t.angvel().norm() < 0.5)
    }

    fn dock_view(&self, room: &WorldRuntime, v: &Vehicle) -> Option<Value> {
        if !self.loaded {
            return None;
        }
        if !self.offer.flatbed() {
            return Some(json!(self.alignment(
                &room.physics.bodies[v.body],
                v.config.chassis_half_extents
            )));
        }
        let deck = room.physics.trailer_body(v.body)?;
        let mut result = json!(self.alignment(deck, self.offer.size.map(|d| d * 0.5)));
        result["hitch_deg"] = json!(room.physics.trailer_angle(v.body));
        result["trailer_x"] = json!(deck.translation().x);
        result["trailer_z"] = json!(deck.translation().z);
        Some(result)
    }

    /// Both marked docks open toward +Z. Project all four corners of the
    /// truck footprint so a center inside the paint alone cannot pass.
    fn alignment(&self, body: &RigidBody, half: [f32; 3]) -> Alignment {
        let dock = self.offer.dock;
        let p = body.translation();
        let lateral_m = p.x - self.offer.drop[0];
        let longitudinal_m = p.z - self.offer.drop[2];
        let front = body.rotation() * Vector::z();
        let angle = front.x.atan2(front.z);
        let (sin, cos) = angle.sin_cos();
        let width = half[0] * cos.abs() + half[2] * sin.abs();
        let length = half[2] * cos.abs() + half[0] * sin.abs();
        Alignment {
            lateral_m,
            longitudinal_m,
            angle_deg: angle.to_degrees(),
            reverse_m: self.reverse_m,
            aligned: angle.to_degrees().abs() <= dock.angle_deg,
            inside: lateral_m.abs() + width <= dock.width * 0.5
                && longitudinal_m.abs() + length <= dock.length * 0.5,
        }
    }

    /// Use net backward progress along the approach, not time in reverse.
    /// Pulling forward gives distance back. Leaving the lane, falling, or a
    /// discontinuous move clears the attempt without cancelling the contract.
    pub(crate) fn track(&mut self, body: &RigidBody, grounded: bool, dt: f32) {
        let p = body.translation();
        let dx = p.x - self.last[0];
        let dz = p.z - self.last[1];
        self.last = [p.x, p.z];
        let distance = dx.hypot(dz);
        if !grounded || !distance.is_finite() || distance > 70. * dt.min(0.1) {
            self.reverse_m = 0.;
            return;
        }
        self.remaining = (self.remaining - distance).max(0.);
        let dock = self.offer.dock;
        let z = p.z - self.offer.drop[2];
        let front = body.rotation() * Vector::z();
        if (p.x - self.offer.drop[0]).abs() > dock.width * 0.5
            || z < -dock.length * 0.5
            || z > dock.length * 0.5 + 6.
            || front.z < 0.85
            || (body.rotation() * Vector::y()).y < 0.9
        {
            self.reverse_m = 0.;
        } else if dz > 0. || dx * front.x + dz * front.z < 0. {
            // Keep a short buffer above the minimum so suspension settling
            // does not turn a completed manoeuvre into a failed one.
            self.reverse_m = (self.reverse_m - dz).clamp(0., dock.reverse_m + 1.);
        }
    }

    fn deliverable(&self, room: &WorldRuntime, v: &Vehicle) -> bool {
        if !self.loaded || self.remaining > 0. || self.reverse_m < self.offer.dock.reverse_m {
            return false;
        }
        if self.offer.flatbed() {
            let w = &room.physics;
            let Some(deck) = w.trailer_body(v.body) else {
                return false;
            };
            let a = self.alignment(deck, self.offer.size.map(|d| d * 0.5));
            let truck = w.bodies[v.body].translation();
            return a.inside
                && a.aligned
                && w.trailer_angle(v.body).abs() <= 12.
                && (deck.translation().y - self.offer.drop[1] - 0.65).abs() < 0.35
                && w.trailer_stopped(v.body)
                && parked(room, v, [truck.x, self.offer.drop[1], truck.z]);
        }
        if !parked(room, v, self.offer.drop) {
            return false;
        }
        let pose = self.alignment(&room.physics.bodies[v.body], v.config.chassis_half_extents);
        pose.aligned && pose.inside
    }
}

fn eligible(room: &WorldRuntime, player: &str) -> bool {
    room.round.is_none()
        && room.physics.land_tornado
        && room.physics.active_map_id() == Some("harbor_loop")
        && !room.rideshare_busy(player)
        && !room.transport_loaded(player)
        && !room.hub_walking(player)
        && !room.physics.is_defeated(player)
        && room
            .game
            .entities
            .get(player)
            .and_then(|e| e.vehicle_id.as_deref())
            == Some("sierra")
        && room
            .physics
            .vehicles
            .get(player)
            .is_some_and(|v| v.config.pickup.is_some() && !v.delivery_pallet)
}

const REACH: f32 = 5.;

fn parked(room: &WorldRuntime, v: &Vehicle, [x, y, z]: [f32; 3]) -> bool {
    let b = &room.physics.bodies[v.body];
    let p = b.translation();
    v.tires.request.is_none()
        && v.throttle.abs() < 0.05
        && b.linvel().norm() < 0.5
        && b.angvel().norm() < 0.5
        && (b.rotation() * Vector::y()).y >= 0.9
        && (p.x - x).hypot(p.z - z) <= REACH
        && (p.y - v.config.nominal_chassis_y(y)).abs() < 0.55
        && room
            .physics
            .wheels
            .get(&v.body)
            .is_some_and(|ws| ws.iter().filter(|w| w.grounded).count() == 4)
}

pub(crate) fn refresh_mass(world: &mut crate::physics::PhysicsWorld, player: &str) {
    let v = &world.vehicles[player];
    let mut mass = v.config.delivery_mass(v.delivery_pallet);
    if let Some(job) = v
        .freight
        .as_ref()
        .filter(|job| job.loaded && !job.offer.flatbed())
    {
        mass += job.offer.mass();
    } else if v.bed_load.secured() {
        // Low runners place the pump frame 1.105 m above ground on the
        // Centennial. Keep this local to the body as the suspension moves.
        let mut load = PUMP_PALLET;
        load.center[1] += 1.105 - 1.499435;
        load.center[2] = v.config.rear_axle_z;
        mass += load.mass();
    } else if let Some(forks) = v.forks.filter(|forks| forks.loaded) {
        let mut load = PUMP_PALLET;
        load.center = forks.center(load.center[1]);
        mass += load.mass();
    }
    let body = &mut world.bodies[v.body];
    body.set_additional_mass_properties(mass, true);
    body.recompute_mass_properties_from_colliders(&world.colliders);
}

pub(super) fn view(room: &WorldRuntime, player: &str, profile: Option<&Profile>) -> Value {
    let ready = profile.is_some() && eligible(room, player);
    let active = room.physics.vehicles.get(player).and_then(|v| {
        let job = v.freight.as_ref()?;
        if job.career != profile?.career_id() {
            return None;
        }
        Some(json!({
            "id":job.id, "offer":job.offer.id, "loaded":job.loaded,
            "remaining_m":job.remaining.ceil() as u32,
            "can_load":ready && job.can_load(room,v), "can_cancel":job.can_cancel(room,v),
            "dock":job.dock_view(room,v),
            "can_deliver":ready && job.deliverable(room,v),
        }))
    });
    json!({"offers":OFFERS, "pickup":PICKUP, "eligible":ready, "active":active,
        "receipt":profile.and_then(|p|p.progression.freight_receipt.as_ref())})
}

impl Server {
    /// Called under the existing serialized operations lock. Never hold the
    /// room across a database write. A rejected save keeps the cargo aboard.
    pub(super) async fn handle_freight(&self, player: &str, value: &Value) -> Result<(), String> {
        let client = self
            .connections
            .lock()
            .await
            .get(player)
            .cloned()
            .ok_or("The connection closed.")?;
        let world = client.world_id.ok_or("Enter Harbor Loop first.")?;
        let runtime = self.runtime(player).await?;
        let mut room = runtime.lock().await;
        if value["world"].as_u64() != Some(world as u64)
            || room.game.room_id != world
            || !room.game.clients.contains_key(player)
        {
            return Err("The active world changed.".into());
        }
        let mut data = self.data.lock().await;
        if data
            .worlds
            .get(&world)
            .is_none_or(|w| !matches!(w.mode, None | Some(crate::alpha::Mode::Sandbox)))
        {
            return Err("Freight requires Harbor Loop free drive.".into());
        }
        let profile = client
            .profile_id
            .as_ref()
            .and_then(|id| data.profiles.get(id));
        let command = value["command"].as_str().unwrap_or("status");
        let profile = profile.ok_or("Choose a profile first.")?;
        let ticket = value["id"]
            .as_str()
            .ok_or("Choose a freight ticket first.")?;
        let career = profile.career_id();
        let ready = eligible(&room, player);
        if command == "freight_deliver"
            && profile
                .progression
                .freight_receipt
                .as_ref()
                .is_some_and(|r| r.id == ticket)
        {
            return Ok(());
        }
        if !ready && command != "freight_cancel" {
            return Err("Use a Sierra in Harbor Loop free drive for this job.".into());
        }
        let v = room
            .physics
            .vehicles
            .get(player)
            .ok_or("Enter the truck first.")?;
        if command == "freight_accept" {
            let offer = OFFERS
                .into_iter()
                .find(|o| o.id == ticket)
                .ok_or("Unknown freight offer.")?;
            if let Some(job) = &v.freight {
                if job.offer.id == ticket && job.career == career {
                    return Ok(());
                }
                return Err("Finish or cancel the current job first.".into());
            }
            room.physics.vehicles.get_mut(player).unwrap().freight = Some(Job {
                offer,
                loaded: false,
                id: id(),
                career: career.into(),
                last: [0.; 2],
                remaining: 0.,
                reverse_m: 0.,
            });
            return Ok(());
        }
        let job = v
            .freight
            .as_ref()
            .filter(|j| j.id == ticket && j.career == career)
            .ok_or("That ticket is no longer active.")?;
        match command {
            "freight_load" => {
                if job.loaded {
                    return Ok(());
                }
                if !job.can_load(&room, v) {
                    if job.offer.flatbed() {
                        return Err("Center on LOAD facing the office. Leave 11 m clear behind you and lift off.".into());
                    }
                    return Err("Stop in the tow yard loading bay to collect freight.".into());
                }
                let h = v.body;
                let offer = job.offer;
                let drop = offer.drop;
                let p = if offer.flatbed() {
                    room.physics.attach_trailer(h)?;
                    room.physics
                        .trailer_body(h)
                        .expect("just attached")
                        .translation()
                } else {
                    room.physics.bodies[h].translation()
                };
                let last = [p.x, p.z];
                let job = room
                    .physics
                    .vehicles
                    .get_mut(player)
                    .unwrap()
                    .freight
                    .as_mut()
                    .unwrap();
                job.loaded = true;
                job.last = last;
                job.remaining = ((drop[0] - last[0]).hypot(drop[2] - last[1]) - REACH - 2.).max(0.);
                if !offer.flatbed() {
                    refresh_mass(&mut room.physics, player);
                }
            }
            "freight_cancel" => {
                if !job.can_cancel(&room, v) {
                    return Err("Stop the truck and flatbed before returning it.".into());
                }
                let handle = v.body;
                room.physics.detach_trailer(handle);
                room.physics.vehicles.get_mut(player).unwrap().freight = None;
                refresh_mass(&mut room.physics, player);
            }
            "freight_deliver" => {
                if !job.deliverable(&room, v) {
                    if job.offer.flatbed() {
                        return Err(
                            "Back the flatbed 6 m into the bay, straighten the hitch and stop."
                                .into(),
                        );
                    }
                    return Err("Reverse into the marked bay, straighten up and stop with all four wheels down.".into());
                }
                let offer = job.offer;
                let actor = profile.id.clone();
                let cash = profile
                    .progression
                    .cash
                    .checked_add(offer.avb)
                    .ok_or("The AvenBits balance is full.")?;
                let previous = data.clone();
                let progress = &mut data.profiles.get_mut(&actor).unwrap().progression;
                progress.cash = cash;
                progress.freight_jobs = progress.freight_jobs.max(u32::from(progress.freight_receipt.is_some())).saturating_add(1);
                progress.freight_receipt = Some(Receipt {
                    id: ticket.into(),
                    offer: offer.id.into(),
                    avb: offer.avb,
                });
                drop(data);
                drop(room);
                self.commit(previous).await?;
                {
                    let mut room = runtime.lock().await;
                    if let Some(v) = room.physics.vehicles.get_mut(player)
                        && v.freight.as_ref().is_some_and(|j| j.id == ticket)
                    {
                        v.freight = None;
                        let handle = v.body;
                        room.physics.detach_trailer(handle);
                        refresh_mass(&mut room.physics, player);
                    }
                }
                self.publish().await;
                return Ok(());
            }
            _ => return Err("Unknown freight command.".into()),
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{physics::SIMULATION_DT, vehicle_setup::SIERRA};
    use rapier3d::prelude::{Isometry, RigidBodyBuilder};

    fn shipment(offer: Offer) -> Job {
        Job {
            offer,
            loaded: true,
            id: id(),
            career: "driver".into(),
            last: [offer.drop[0], offer.drop[2] + 7.],
            remaining: 80.,
            reverse_m: 0.,
        }
    }

    #[test]
    fn reverse_is_net_grounded_progress_and_the_entire_chassis_must_fit() {
        for offer in OFFERS {
            let mut job = shipment(offer);
            let [x, _, z] = offer.drop;
            let pose = |dx, dz, yaw| {
                RigidBodyBuilder::dynamic()
                    .position(Isometry::new(
                        Vector::new(x + dx, 1., z + dz),
                        Vector::y() * yaw,
                    ))
                    .build()
            };
            let straight = |dz| pose(0., dz, 0.);
            for i in 1..=6 {
                job.track(&straight(7. - i as f32 * 0.5), true, SIMULATION_DT);
            }
            assert!((job.reverse_m - 3.).abs() < 0.01);
            job.track(&straight(4.5), true, SIMULATION_DT);
            assert!((job.reverse_m - 2.5).abs() < 0.01);
            let mileage = job.remaining;
            job.track(&straight(0.), true, SIMULATION_DT);
            assert_eq!((job.remaining, job.reverse_m), (mileage, 0.), "relocation");
            job.track(&straight(-0.5), false, SIMULATION_DT);
            assert_eq!((job.remaining, job.reverse_m), (mileage, 0.), "airborne");
            let check = |dx, yaw| job.alignment(&pose(dx, 0., yaw), SIERRA.chassis_half_extents);
            assert!(check(0., 0.).inside && check(0., 0.).aligned);
            assert!(!check(0., std::f32::consts::PI).aligned);
            assert!(!check(0., (offer.dock.angle_deg + 1.).to_radians()).aligned);
            let boundary = offer.dock.width * 0.5 - SIERRA.chassis_half_extents[0];
            assert!(check(boundary - 0.01, 0.).inside);
            assert!(!check(boundary + 0.01, 0.).inside);
            assert!(
                !check(boundary - 0.01, 0.1).inside,
                "rear corner crosses the line"
            );
        }
    }
}
