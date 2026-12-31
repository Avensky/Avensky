//! Harbor work shifts travel with the driver's existing physical vehicle. Each
//! pickup is identified by the server and a fare settles on the selected career.
use super::*;
use crate::vehicle_state::Vehicle;
use rapier3d::prelude::{RigidBody, Vector};
use serde::{Deserialize, Serialize};

mod live;
mod npc_passengers;
mod seats;
mod service_stops;
use npc_passengers::{NpcParty, Phase as NpcPhase, Advance as NpcAdvance};
mod yacht_clubs;
pub(crate) use seats::occupant_xz;

#[derive(Clone, Serialize)]
pub(crate) struct Stop {
    pub(crate) label: String,
    pub(crate) position: [f32; 3],
}

#[derive(Clone, Serialize)]
pub(crate) struct Offer {
    pub(crate) id: String,
    pub(crate) party_size: usize,
    pub(crate) pickup: Stop,
    pub(crate) dropoff: Stop,
    pub(crate) fare: u64,
    pub(crate) live: bool,
    #[serde(skip)]
    members: Vec<live::Passenger>,
}

#[derive(Clone, Serialize, Deserialize)]
pub(crate) struct Receipt {
    pub(crate) id: String,
    pub(crate) fare: u64,
}

struct Trip {
    id: String,
    // Never reuse the private dispatch ticket as a public actor identifier.
    public_id: String,
    offer: Offer,
    seats: Vec<&'static str>,
    departed: bool,
    last: [f32; 2],
    remaining: f32,
    npc: Option<NpcParty>,
    npc_seats: Vec<&'static str>,
}

pub(crate) struct Shift {
    id: String,
    career: String,
    round: u64,
    active: Option<Trip>,
}

// Stopping areas on the installed map, with elevations in metres. The two
// South Avenue stops sit on different blocks of the same drivable street.
const STOPS: [(&str, [f32; 3]); 4] = [
    ("West South Avenue", [-330., 0., -270.]),
    ("High Bridge approach", [108., 0., -270.]),
    ("Tow yard loading bay", crate::tow_yard::PICKUP),
    ("Helipad access", [-455., 0.084375, 225.]),
];
const REACH: f32 = 6.;

impl Shift {
    fn new(career: &str) -> Self {
        Self { id: id(), career: career.into(), round: 0, active: None }
    }

    fn npc_offers(&self, capacity: usize, stops: &[Stop]) -> Vec<Offer> {
        if stops.len() < 2 {
            return Vec::new();
        }
        (1..=capacity).filter_map(|party_size| {
            let rotation = (self.round % stops.len() as u64) as usize;
            let pickup = (rotation + party_size - 1) % stops.len();
            let dropoff = (pickup + 1 + (party_size - 1) % (stops.len() - 1)) % stops.len();
            let origin = &stops[pickup];
            let destination = &stops[dropoff];
            let [x, _, z] = origin.position;
            let [dx, _, dz] = destination.position;
            // One must drive an actual route; compact nearby or duplicate
            // curbs cannot be used to farm zero-distance fares.
            let distance = (dx - x).hypot(dz - z);
            if distance < 45. {
                return None;
            }
            Some(Offer {
                id: format!("{}-{}-{party_size}", self.id, self.round),
                party_size,
                pickup: origin.clone(),
                dropoff: destination.clone(),
                live: false,
                members: Vec::new(),
                fare: 12 + (distance / 25.).ceil() as u64 + 5 * party_size as u64,
            })
        }).collect()
    }

    pub(crate) fn track(&mut self, body: &RigidBody, grounded: bool, dt: f32,
        safely_stopped: bool, nominal_offset: f32) {
        let Some(trip) = self.active.as_mut() else { return };
        let p = body.translation();
        let transition = if let Some(npc) = &mut trip.npc {
            let [x, y, z] = trip.offer.pickup.position;
            let at_curb = (p.x-x).hypot(p.z-z) <= REACH &&
                (p.y - (y + nominal_offset)).abs() < 0.75;
            npc.advance(dt, safely_stopped && at_curb)
        } else {
            NpcAdvance::NoChange
        };
        match transition {
            NpcAdvance::ReadyToRide => {
                // Seats are server-owned and are filled only when the
                // entire group has completed its boarding transition.
                trip.seats.extend_from_slice(&trip.npc_seats);
                trip.departed = true;
                trip.start_meter([p.x, p.z]);
            }
            NpcAdvance::ExitComplete => {
                self.finish();
                return;
            }
            NpcAdvance::NoChange | NpcAdvance::ResetAtCurb => {}
        }
        let Some(trip) = self.active.as_mut().filter(|j| !j.seats.is_empty()) else { return };
        let p = body.translation();
        let distance = (p.x - trip.last[0]).hypot(p.z - trip.last[1]);
        trip.last = [p.x, p.z];
        // A recovery, an airborne shortcut, or a stalled simulation cannot
        // turn an instantaneous change of position into paid road mileage.
        if grounded && distance <= 70. * dt.min(0.1) {
            trip.remaining = (trip.remaining - distance).max(0.);
        }
    }

    fn finish(&mut self) {
        self.active = None;
        self.round = self.round.saturating_add(1);
    }
}

impl WorldRuntime {
    pub(crate) fn rideshare_busy(&self, player: &str) -> bool {
        self.physics
            .vehicles
            .get(player)
            .and_then(|v| v.rideshare.as_ref())
            .and_then(|s| s.active.as_ref())
            .is_some_and(|trip| held(self, player, trip))
    }
}

fn model<'a>(room: &'a WorldRuntime, player: &str) -> &'a str {
    room.game.entities.get(player).and_then(|e| e.vehicle_id.as_deref()).unwrap_or("")
}

fn eligible(room: &WorldRuntime, player: &str) -> bool {
    !seats::layout(model(room, player)).is_empty()
        && !room.hub_walking(player)
        && !room.physics.is_defeated(player)
        && !room.yard_held(player)
        && !room.transport_busy(player)
        && !room.parking_tow_loaded(player)
        && room.driver_job(player).is_none()
        && room.physics.vehicles.get(player).is_some_and(|v| {
            !v.delivery_pallet
                && v.freight.is_none()
                && v.tires.request.is_none()
                && room.physics.trailer_body(v.body).is_none()
        })
}

fn stopped(room: &WorldRuntime, v: &Vehicle) -> bool {
    let body = &room.physics.bodies[v.body];
    v.throttle.abs() < 0.05
        && body.linvel().norm() < 0.5
        && body.angvel().norm() < 0.5
        && (body.rotation() * Vector::y()).y >= 0.9
        && room.physics.wheels.get(&v.body).is_some_and(|w| w.iter().filter(|w| w.grounded).count() >= 4)
}

fn at(room: &WorldRuntime, v: &Vehicle, [x, y, z]: [f32; 3]) -> bool {
    let p = room.physics.bodies[v.body].translation();
    (p.x - x).hypot(p.z - z) <= REACH
        && (p.y - v.config.nominal_chassis_y(y)).abs() < 0.75
        && stopped(room, v)
}

fn visible_shift<'a>(room: &'a WorldRuntime, player: &str, career: &str) -> Option<&'a Shift> {
    room.physics.vehicles.get(player)?.rideshare.as_ref().filter(|s| s.career == career)
}

fn held(room: &WorldRuntime, player: &str, trip: &Trip) -> bool {
    !trip.offer.live || room.live_held(player, &trip.offer)
}

fn dropoff_landings(
    room: &WorldRuntime,
    player: &str,
    trip: &Trip,
    vehicle: &Vehicle,
) -> Option<Vec<[f32; 3]>> {
    if !trip.departed || trip.remaining > 0. || !at(room, vehicle, trip.offer.dropoff.position)
        || trip.npc.as_ref().is_some_and(|npc| npc.phase != NpcPhase::Onboard) {
        return None;
    }
    if trip.offer.live { room.live_landings(player, &trip.offer) } else { Some(Vec::new()) }
}

/// Keep the established Harbor taxi and live-player contract unchanged.
pub(super) fn regional_available(room: &WorldRuntime) -> bool {
    if !yacht_clubs::map_supported(room) {
        return false;
    }
    let stops = yacht_clubs::regional_stops(room);
    stops.iter().enumerate().any(|(i, a)| stops[i + 1..].iter().any(|b| {
        (a.position[0] - b.position[0]).hypot(a.position[2] - b.position[2]) >= 45.
    }))
}

fn service_ready(room: &WorldRuntime, data: &SocialData) -> bool {
    friend_transport::free_drive(room, data) || regional_available(room)
}

fn npc_stops(room: &WorldRuntime) -> Vec<Stop> {
    if room.physics.active_map_id() == Some("harbor_loop") {
        STOPS.iter().map(|&(label, position)| Stop { label: label.into(), position }).collect()
    } else {
        yacht_clubs::regional_stops(room)
    }
}

fn offers(room: &WorldRuntime, player: &str, shift: &Shift, capacity: usize) -> Vec<Offer> {
    let mut available = if room.physics.active_map_id() == Some("harbor_loop") {
        room.live_offers(player)
    } else {
        Vec::new()
    };
    available.retain(|offer| seats::assign(model(room, player), offer.party_size).is_some());
    available.extend(shift.npc_offers(capacity, &npc_stops(room)));
    available
}

pub(super) fn view(room: &WorldRuntime, player: &str, profile: Option<&Profile>, data: &SocialData) -> Value {
    let capacity = seats::layout(model(room, player)).len();
    let ready = profile.is_some() && service_ready(room, data) && eligible(room, player);
    let shift = profile.and_then(|p| visible_shift(room, player, p.career_id()));
    let active = shift.and_then(|s| s.active.as_ref()).filter(|t| held(room, player, t));
    let choices = shift
        .filter(|_| ready && active.is_none())
        .map(|s| offers(room, player, s, capacity))
        .unwrap_or_default();
    let current = active.map(|trip| {
        let vehicle = &room.physics.vehicles[player];
        let aboard = trip.departed;
        let exiting = trip.npc.as_ref().is_some_and(|npc| npc.phase == NpcPhase::Exiting);
        let at_pickup = !aboard && at(room, vehicle, trip.offer.pickup.position);
        let can_pickup = ready && at_pickup && !trip.offer.live
            && trip.npc.as_ref().is_some_and(|npc| npc.phase == NpcPhase::Waiting);
        json!({"id":trip.id,"offer":trip.offer,
            "phase":if exiting {"exiting"} else if aboard {"onboard"} else {"pickup"},
            "npc":trip.npc,
            "seats":trip.seats,"boarded":trip.seats.len(),
            "can_depart":trip.offer.live && !trip.departed && !trip.seats.is_empty() && stopped(room,vehicle),
            "at_pickup":at_pickup,"can_pickup":can_pickup,
            "can_cancel":!exiting && (trip.seats.is_empty() || stopped(room,vehicle)),
            "can_dropoff":!exiting && ready && dropoff_landings(room,player,trip,vehicle).is_some()})
    });
    json!({"eligible":ready,"capacity":capacity,"on_shift":shift.is_some(),"shift_id":shift.map(|s| &s.id),
        "offers":choices,"active":current,"receipt":profile.and_then(|p|p.progression.rideshare_receipt.as_ref())})
}

pub(super) fn occupied_cars(room: &WorldRuntime) -> Value {
    Value::Array(
        room.physics
            .vehicles
            .iter()
            .filter_map(|(player, car)| {
                let trip = car.rideshare.as_ref()?.active.as_ref()?;
                (!trip.offer.live && !trip.seats.is_empty())
                    .then(|| json!({"player":player, "seats":trip.seats}))
            })
            .collect(),
    )
}

/// Public, short-lived presentation only. Does not expose fares, profiles,
/// trip authority or client-supplied positions. Seated riders use the existing
/// instanced cabin renderer; walking groups are bounded and read-only.
pub(super) fn npc_world_parties(room: &WorldRuntime) -> Value {
    let mut parties: Vec<_> = room.physics.vehicles.iter().filter_map(|(driver, car)| {
        let trip = car.rideshare.as_ref()?.active.as_ref()?;
        let npc = trip.npc.as_ref()?;
        if npc.phase == NpcPhase::Onboard { return None; }
        Some((driver.as_str(), json!({
            "driver":driver, "trip":trip.public_id, "phase":npc.phase,
            "elapsed":npc.elapsed, "boarded":npc.boarded,
            "party_size":trip.offer.party_size,
            "pickup":trip.offer.pickup.position, "exit_origin":npc.exit_origin,
        })))
    }).collect();
    parties.sort_by(|a,b| a.0.cmp(b.0));
    Value::Array(parties.into_iter().take(24).map(|(_,p)| p).collect())
}

pub(crate) fn live_driver_available(room: &WorldRuntime, driver: &str) -> bool {
    room.round.is_none()
        && room.physics.land_tornado
        && room.physics.active_map_id() == Some("harbor_loop")
        && room.game.clients.contains_key(driver)
        && eligible(room, driver)
        && room
            .physics
            .vehicles
            .get(driver)
            .and_then(|v| v.rideshare.as_ref())
            .is_some_and(|shift| shift.active.as_ref().is_none_or(|trip| !held(room, driver, trip)))
}

impl Trip {
    fn start_meter(&mut self, at: [f32; 2]) {
        let [x, _, z] = self.offer.dropoff.position;
        self.last = at;
        self.remaining = ((x - at[0]).hypot(z - at[1]) - REACH - 1.).max(0.);
    }
}

// The command's caller and their assigned party must be present in the same
// stopped car at the server's pickup. NPCs enter together, each human opts in.
fn board(room: &mut WorldRuntime, driver: &str, booking: &str, live: bool) -> Result<(), String> {
    let vehicle = room.physics.vehicles.get(driver).ok_or("The driver left the car.")?;
    let trip = vehicle
        .rideshare
        .as_ref()
        .and_then(|s| s.active.as_ref())
        .filter(|t| t.offer.live == live)
        .ok_or("The pickup is no longer assigned.")?;
    let layout = seats::layout(model(room, driver));
    let available = seats::assign(model(room, driver), trip.offer.party_size)
        .ok_or("The entire group must fit in passenger seats.")?;
    if live {
        let member = trip
            .offer
            .members
            .iter()
            .find(|m| m.booking == booking)
            .ok_or("That ride is no longer assigned.")?;
        if member.seat.is_some() {
            return Ok(());
        }
    } else if trip.offer.id != booking {
        return Err("That group is no longer assigned.".into());
    } else if trip.departed {
        return Ok(());
    }
    if trip.departed || !held(room, driver, trip) || !eligible(room, driver) {
        return Err("The driver is unavailable.".into());
    }
    if !at(room, vehicle, trip.offer.pickup.position) {
        return Err("Stop at the pickup with all four wheels down and release the accelerator.".into());
    }
    let p = room.physics.bodies[vehicle.body].translation();
    let last = [p.x, p.z];
    let trip =
        room.physics.vehicles.get_mut(driver).unwrap().rideshare.as_mut().unwrap().active.as_mut().unwrap();
    if trip.seats.is_empty() {
        trip.start_meter(last);
    }
    if !live {
        // NPCs approach and board on authoritative physics ticks. Repeated
        // requests do not fill seats or skip the animation/stop requirement.
        let trip=room.physics.vehicles.get_mut(driver).unwrap()
            .rideshare.as_mut().unwrap().active.as_mut().unwrap();
        trip.npc.as_mut().ok_or("NPC party unavailable.")?
            .request_pickup().map_err(str::to_owned)?;
        return Ok(());
    }
    if live {
        // A rider can leave a non-leading seat free. Use the complete cabin
        // layout to keep every remaining rider in their original seat.
        let seat = layout
            .iter()
            .copied()
            .find(|seat| !trip.seats.contains(seat))
            .ok_or("Every passenger seat is occupied.")?;
        trip.offer.members.iter_mut().find(|m| m.booking == booking).unwrap().seat = Some(seat);
        trip.seats.push(seat);
    } else {
        trip.seats.extend_from_slice(available);
    }
    trip.departed = trip.seats.len() == trip.offer.party_size;
    Ok(())
}

// Releasing a claimed live rider (including after timeout) also frees the
// driver's slot. Older dispatch screens cannot accept a new round's NPC call.
pub(super) fn reconcile(room: &mut WorldRuntime, player: &str, career: &str) {
    let Some(shift) = room.physics.vehicles.get(player).and_then(|v| v.rideshare.as_ref()) else { return };
    if shift.career != career {
        let lost = shift.active.as_ref().filter(|t| t.offer.live).map(|t| t.offer.clone());
        if let Some(offer) = lost {
            room.live_cancel(player, &offer);
        }
        room.physics.vehicles.get_mut(player).unwrap().rideshare = None;
    } else {
        room.refresh_live_party(player);
    }
}

impl Server {
    // Serialized with other social actions. A rejected save keeps the passengers
    // on board and the same ticket available for retry.
    pub(super) async fn handle_rideshare(&self, player: &str, value: &Value) -> Result<(), String> {
        let runtime = self.runtime(player).await?;
        let mut room = runtime.lock().await;
        let world = room.game.room_id;
        if value["world"].as_u64() != Some(world as u64) || !room.game.clients.contains_key(player) {
            return Err("The active world changed.".into());
        }
        let client = self
            .connections
            .lock()
            .await
            .get(player)
            .filter(|c| c.world_id == Some(world))
            .cloned()
            .ok_or("The driver left this world.")?;
        let mut data = self.data.lock().await;
        if !service_ready(&room, &data) {
            return Err("Ride Share requires Harbor Loop or a regional world with two connected yacht-club pickup areas.".into());
        }
        let profile =
            client.profile_id.as_ref().and_then(|p| data.profiles.get(p)).ok_or("Choose a profile first.")?;
        let career = profile.career_id();
        let ticket = value["id"].as_str().unwrap_or("");
        let command = value["command"].as_str().unwrap_or("");
        if command == "rideshare_dropoff"
            && profile.progression.rideshare_receipt.as_ref().is_some_and(|r| r.id == ticket)
        {
            return Ok(());
        }
        reconcile(&mut room, player, career);
        if !eligible(&room, player) && !matches!(command, "rideshare_end" | "rideshare_cancel") {
            return Err("Drive an available Harbor road car to take a Ride Share fare.".into());
        }
        if command == "rideshare_start" {
            let v = room.physics.vehicles.get_mut(player).ok_or("Enter your car first.")?;
            v.rideshare.get_or_insert_with(|| Shift::new(career));
            return Ok(());
        }
        let shift = visible_shift(&room, player, career).ok_or("Start a shift first.")?;
        match command {
            "rideshare_end" => {
                if shift.id != ticket || shift.active.is_some() {
                    return Err("Finish or cancel your active fare first.".into());
                }
                room.physics.vehicles.get_mut(player).unwrap().rideshare = None;
            }
            "rideshare_accept" => {
                if let Some(trip) = &shift.active {
                    return if trip.offer.id == ticket {
                        Ok(())
                    } else {
                        Err("Finish or cancel the current fare first.".into())
                    };
                }
                let offer = offers(&room, player, shift, seats::layout(model(&room, player)).len())
                    .into_iter()
                    .find(|o| o.id == ticket)
                    .ok_or("This pickup is no longer available for your car.")?;
                if offer.live {
                    room.live_claim(player, &offer)?;
                }
                let npc_seats = if offer.live { Vec::new() } else {
                    seats::assign(model(&room, player), offer.party_size)
                        .ok_or("This vehicle cannot seat the NPC group.")?.to_vec()
                };
                let npc = if offer.live { None } else {
                    Some(NpcParty::new(offer.party_size)
                        .ok_or("Unsupported passenger group size.")?)
                };
                room.physics.vehicles.get_mut(player).unwrap().rideshare.as_mut().unwrap().active =
                    Some(Trip {
                        id: id(),
                        public_id: id(),
                        offer,
                        seats: Vec::new(),
                        departed: false,
                        last: [0.; 2],
                        remaining: 0.,
                        npc, npc_seats,
                    });
            }
            _ => {
                let trip = shift
                    .active
                    .as_ref()
                    .filter(|j| j.id == ticket)
                    .ok_or("That fare is no longer active.")?;
                let offer = trip.offer.clone();
                match command {
                    "rideshare_pickup" => {
                        if offer.live {
                            return Err("Wait for the passenger to board from their phone.".into());
                        }
                        board(&mut room, player, &offer.id, false)?;
                    }
                    "rideshare_depart" => {
                        room.depart_live_party(player)?;
                    }
                    "rideshare_cancel" => {
                        if trip.npc.as_ref().is_some_and(|npc| npc.phase==NpcPhase::Exiting) {
                            return Ok(());
                        }
                        if !trip.seats.is_empty() && !stopped(&room, &room.physics.vehicles[player]) {
                            return Err("Stop safely before letting passengers out.".into());
                        }
                        if offer.live {
                            room.live_cancel(player, &offer);
                        }
                        let location = {
                            let vehicle = &room.physics.vehicles[player];
                            let p = room.physics.bodies[vehicle.body].translation();
                            [p.x, p.y - vehicle.config.nominal_chassis_y(0.), p.z]
                        };
                        let trip = room.physics.vehicles.get_mut(player).unwrap()
                            .rideshare.as_mut().unwrap().active.as_mut().unwrap();
                        if trip.npc.as_ref().is_some_and(|npc| npc.phase==NpcPhase::Onboard) {
                            trip.npc.as_mut().unwrap().exit_at(location);
                            trip.seats.clear();
                        } else {
                            room.physics.vehicles.get_mut(player).unwrap().rideshare.as_mut().unwrap().finish();
                        }
                    }
                    "rideshare_dropoff" => {
                        let landings = dropoff_landings(&room, player, trip, &room.physics.vehicles[player])
                            .ok_or(
                                "Drive the passengers to their destination and stop safely at drop-off.",
                            )?;
                        let actor = profile.id.clone();
                        let cash = profile
                            .progression
                            .cash
                            .checked_add(offer.fare)
                            .ok_or("The AvenBits balance is full.")?;
                        let previous = data.clone();
                        let progress = &mut data.profiles.get_mut(&actor).unwrap().progression;
                        progress.cash = cash;
                        progress.rideshare_jobs = progress.rideshare_jobs.max(u32::from(progress.rideshare_receipt.is_some())).saturating_add(1);
                        progress.rideshare_receipt = Some(Receipt { id: ticket.into(), fare: offer.fare });
                        drop(data);
                        // Vehicle, walker and landing must stay on the same tick
                        // through the wallet transaction. commit only locks social data.
                        self.commit(previous).await?;
                        room.live_dropoff(player, &offer, &landings);
                        let trip = room.physics.vehicles.get_mut(player).unwrap()
                            .rideshare.as_mut().unwrap().active.as_mut().unwrap();
                        if let Some(npc) = trip.npc.as_mut() {
                            npc.exit_at(offer.dropoff.position);
                            trip.seats.clear();
                        } else {
                            room.physics.vehicles.get_mut(player).unwrap().rideshare.as_mut().unwrap().finish();
                        }
                        drop(room);
                        self.publish().await;
                    }
                    _ => return Err("Unknown Ride Share action.".into()),
                }
            }
        }
        Ok(())
    }
}


#[cfg(test)]
mod yacht_club_fare_tests {
    use super::*;

    #[test]
    fn regional_npc_offers_respect_capacity_road_distance_and_one_party_per_car() {
        let shift = Shift::new("driver-1");
        let stops = vec![
            Stop { label: "Club A".into(), position: [10., 1.11, 0.] },
            Stop { label: "Club B".into(), position: [210., 1.11, 0.] },
        ];
        let offers=shift.npc_offers(4,&stops);
        assert_eq!(offers.len(),4);
        for (i,offer) in offers.iter().enumerate() {
            assert_eq!(offer.party_size,i+1);
            assert!(!offer.live);
            assert_eq!(offer.members.len(),0);
            assert_ne!(offer.pickup.label,offer.dropoff.label);
            assert!(offer.fare>=25);
        }
        assert_eq!(shift.npc_offers(1,&stops)[0].id,offers[0].id);
        assert!(shift.npc_offers(0,&stops).is_empty());
        assert!(shift.npc_offers(6,&stops[..1]).is_empty());
    }

    #[test]
    fn adjacent_curbs_cannot_produce_zero_distance_fares() {
        let shift=Shift::new("driver-2");
        let stops=vec![
            Stop{label:"Club A".into(),position:[0.,0.,0.]},
            Stop{label:"Club B".into(),position:[44.99,0.,0.]},
        ];
        assert!(shift.npc_offers(6,&stops).is_empty());
    }

    #[test]
    fn legacy_harbor_npc_stops_still_offer_registered_mooring_routes() {
        let shift=Shift::new("driver-3");
        let stops=STOPS.iter().map(|&(label,position)| Stop {
            label:label.to_owned(),position,
        }).collect::<Vec<_>>();
        let offers=shift.npc_offers(2,&stops);
        assert_eq!(offers.len(),2);
        assert_eq!(offers[0].pickup.label,"West South Avenue");
        assert_eq!(offers[0].dropoff.label,"High Bridge approach");
    }
}


#[cfg(test)]
mod npc_ride_lifecycle_tests {
    use super::*;
    use rapier3d::prelude::RigidBodyBuilder;

    fn shift_with_npc(count: usize) -> Shift {
        let offer=Offer {
            id:"staged-npc-ticket".into(),
            party_size:count,
            pickup:Stop{label:"Museum".into(),position:[0.,0.,0.]},
            dropoff:Stop{label:"Station".into(),position:[150.,0.,0.]},
            fare:45,live:false,members:Vec::new(),
        };
        let seats=vec!["rear_right","rear_left","rear_center","front_passenger"];
        Shift {
            id:"shift".into(),career:"test".into(),round:0,
            active:Some(Trip {
                id:"assigned-trip".into(),public_id:"public-group".into(),offer,seats:Vec::new(),
                departed:false,last:[0.;2],remaining:0.,
                npc:NpcParty::new(count),
                npc_seats:seats[..count].to_vec(),
            }),
        }
    }

    #[test]
    fn boarding_is_authoritative_and_mileage_begins_only_after_last_npc_seat() {
        let body=RigidBodyBuilder::dynamic().translation(Vector::new(0.,1.,0.)).build();
        let mut shift=shift_with_npc(2);
        shift.active.as_mut().unwrap().npc.as_mut().unwrap().request_pickup().unwrap();
        for _ in 0..27 { shift.track(&body,true,0.1,true,1.); }
        let trip=shift.active.as_ref().unwrap();
        assert!(trip.seats.is_empty());
        assert!(!trip.departed);
        assert_eq!(trip.remaining,0.);
        for _ in 0..22 {shift.track(&body,true,0.1,true,1.);}
        let trip=shift.active.as_ref().unwrap();
        assert!(trip.departed);
        assert_eq!(trip.seats,vec!["rear_right","rear_left"]);
        assert!(trip.remaining>100.);
        assert_eq!(trip.npc.as_ref().unwrap().phase,NpcPhase::Onboard);
    }

    #[test]
    fn moving_during_handoff_never_assigns_a_seat_or_earns_mileage() {
        let body=RigidBodyBuilder::dynamic().translation(Vector::new(0.,1.,0.)).build();
        let mut shift=shift_with_npc(2);
        shift.active.as_mut().unwrap().npc.as_mut().unwrap().request_pickup().unwrap();
        for _ in 0..22 {shift.track(&body,true,0.1,true,1.);}
        shift.track(&body,true,0.1,false,1.);
        let trip=shift.active.as_ref().unwrap();
        assert_eq!(trip.npc.as_ref().unwrap().phase,NpcPhase::Waiting);
        assert!(trip.seats.is_empty());
        assert_eq!(trip.remaining,0.);
    }

    #[test]
    fn completed_or_cancelled_exit_releases_entire_party_without_mileage() {
        let body=RigidBodyBuilder::dynamic().translation(Vector::new(0.,1.,0.)).build();
        let mut shift=shift_with_npc(2);
        shift.active.as_mut().unwrap().npc.as_mut().unwrap().request_pickup().unwrap();
        for _ in 0..50 {shift.track(&body,true,0.1,true,1.);}
        let trip=shift.active.as_mut().unwrap();
        assert_eq!(trip.seats.len(),2);
        trip.npc.as_mut().unwrap().exit_at([0.,0.,0.]);
        trip.seats.clear();
        for _ in 0..26 {shift.track(&body,false,0.1,false,1.);}
        assert!(shift.active.is_none());
        assert_eq!(shift.round,1);
    }
}
