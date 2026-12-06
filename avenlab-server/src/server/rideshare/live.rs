//! Match consenting player bookings at one pickup and one destination.
use super::*;
use sha2::{Digest, Sha256};

#[derive(Clone)]
pub(super) struct Passenger {
    pub(super) booking: String,
    pub(super) seat: Option<&'static str>,
}

impl Offer {
    fn resize_party(&mut self, size: usize) {
        // One mileage component per car. Each additional completed passenger
        // adds the published supplement. A canceled seat earns nothing.
        self.fare = self.fare - self.party_size as u64 * 5 + size as u64 * 5;
        self.party_size = size;
    }
}

impl WorldRuntime {
    pub(super) fn live_offers(&self, driver: &str) -> Vec<Offer> {
        let Some(hub) = &self.hub else {
            return Vec::new();
        };
        let capacity = seats::layout(model(self, driver)).len();
        if capacity == 0 {
            return Vec::new();
        }
        let mut waiting: Vec<_> = hub
            .open_player_rides()
            .filter(|(rider, ..)| *rider != driver && self.game.clients.contains_key(*rider))
            .collect();
        waiting.sort_by(|a, b| a.1.cmp(&b.1));
        let mut groups: Vec<Offer> = Vec::new();
        for (_, booking, pickup, dropoff, label) in waiting {
            let distance = (pickup[0] - dropoff[0]).hypot(pickup[2] - dropoff[2]);
            if distance < 25. {
                continue;
            }
            let member = Passenger { booking: booking.clone(), seat: None };
            let nearby = groups.iter_mut().find(|g| {
                let p = g.pickup.position;
                g.party_size < capacity
                    && g.dropoff.position == dropoff
                    && g.dropoff.label == label
                    && (pickup[0] - p[0]).hypot(pickup[2] - p[2]) <= 4.
                    && (pickup[1] - p[1]).abs() <= 0.75
            });
            if let Some(group) = nearby {
                group.members.push(member);
                group.resize_party(group.members.len());
            } else {
                groups.push(Offer {
                    id: booking,
                    party_size: 1,
                    fare: 17 + (distance / 25.).ceil() as u64,
                    pickup: Stop { label: "Player pickup".into(), position: pickup },
                    dropoff: Stop { label: label.into(), position: dropoff },
                    live: true,
                    party: None,
                    members: vec![member],
                });
            }
        }
        for group in groups.iter_mut().filter(|g| g.party_size > 1) {
            // A previously opened board must never reserve a different set of
            // callers if someone found a ride in the meantime.
            let mut digest = Sha256::new();
            for rider in &group.members {
                digest.update(rider.booking.as_bytes());
                digest.update([0u8]);
            }
            group.id = format!("pool-{:x}", digest.finalize());
        }
        groups
    }

    pub(super) fn live_claim(&mut self, driver: &str, offer: &Offer) -> Result<(), String> {
        let bookings: Vec<_> = offer.members.iter().map(|m| m.booking.clone()).collect();
        self.hub.as_mut().ok_or("Ride Share needs a walking-enabled Harbor room.")?.claim_player_rides(
            driver,
            &bookings,
            self.game.tick,
        )
    }

    pub(crate) fn at_claimed_pickup(&self, driver: &str, booking: &str) -> bool {
        let Some(car) = self.physics.vehicles.get(driver) else {
            return false;
        };
        let Some(trip) = car.rideshare.as_ref().and_then(|s| s.active.as_ref()) else {
            return false;
        };
        !trip.departed
            && self.game.clients.contains_key(driver)
            && eligible(self, driver)
            && trip.offer.members.iter().any(|m| m.booking == booking && m.seat.is_none())
            && at(self, car, trip.offer.pickup.position)
    }

    fn ride_member<'a>(&'a self, driver: &str, booking: &str) -> Option<&'a Passenger> {
        self.physics
            .vehicles
            .get(driver)?
            .rideshare
            .as_ref()?
            .active
            .as_ref()?
            .offer
            .members
            .iter()
            .find(|m| m.booking == booking)
    }

    pub(super) fn live_held(&self, driver: &str, offer: &Offer) -> bool {
        self.hub.as_ref().is_some_and(|hub| {
            offer.members.iter().any(|m| {
                hub.ride_passenger(driver, &m.booking).is_some_and(|r| self.game.clients.contains_key(r))
            })
        })
    }

    pub(super) fn live_landings(&self, driver: &str, offer: &Offer) -> Option<Vec<[f32; 3]>> {
        let hub = self.hub.as_ref()?;
        let mut reserved = Vec::with_capacity(offer.party_size);
        for m in &offer.members {
            let spot = hub.player_ride_landing_away(driver, &m.booking, &self.physics, &reserved)?;
            reserved.push(spot);
        }
        Some(reserved)
    }

    pub(super) fn live_dropoff(&mut self, driver: &str, offer: &Offer, reserved: &[[f32; 3]]) {
        if let Some(hub) = &mut self.hub {
            for (m, spot) in offer.members.iter().zip(reserved) {
                hub.finish_player_ride(driver, &m.booking, *spot, self.game.tick);
            }
        }
    }

    fn release_bookings(&mut self, driver: &str, bookings: impl IntoIterator<Item = String>) {
        let Some(hub) = &mut self.hub else {
            return;
        };
        for booking in bookings {
            if let Some(rider) = hub.ride_passenger(driver, &booking).map(str::to_owned) {
                let _ = hub.taxi_fallback(&rider, &booking, self.game.tick);
            }
        }
    }

    pub(super) fn live_cancel(&mut self, driver: &str, offer: &Offer) {
        self.release_bookings(driver, offer.members.iter().map(|m| m.booking.clone()));
    }

    // Reconcile only the driver opening the board or performing a command.
    // A disconnected or rerouted member need not cancel everyone else's ride.
    pub(super) fn refresh_live_party(&mut self, driver: &str) {
        let Some(shift) = self.physics.vehicles.get_mut(driver).and_then(|v| v.rideshare.as_mut()) else {
            return;
        };
        if !shift.active.as_ref().is_some_and(|trip| trip.offer.live) {
            return;
        }
        let mut trip = shift.active.take().unwrap();
        let destination = |booking: &str| {
            let hub = self.hub.as_ref()?;
            let rider = hub.ride_passenger(driver, booking)?;
            self.game.clients.get(rider)?;
            hub.ride_destination(driver, booking)
        };
        let old = trip.offer.dropoff.position;
        let preferred = trip
            .offer
            .members
            .iter()
            .filter_map(|m| destination(&m.booking))
            .find(|(p, _)| *p == old)
            .or_else(|| trip.offer.members.iter().find_map(|m| destination(&m.booking)));
        let mut released = Vec::new();
        trip.offer.members.retain(|m| {
            let keep = preferred.is_some() && destination(&m.booking) == preferred;
            if !keep {
                released.push(m.booking.clone());
            }
            keep
        });
        self.release_bookings(driver, released);
        let car = self.physics.vehicles.get_mut(driver).unwrap();
        if let Some((pos, label)) = preferred {
            if pos != old {
                trip.offer.dropoff = Stop { position: pos, label: label.into() };
                if !trip.seats.is_empty() {
                    let p = self.physics.bodies[car.body].translation();
                    trip.start_meter([p.x, p.z]);
                }
            }
            trip.offer.resize_party(trip.offer.members.len());
            trip.seats.retain(|seat| trip.offer.members.iter().any(|m| m.seat == Some(*seat)));
            trip.departed = trip.seats.len() == trip.offer.party_size;
            car.rideshare.as_mut().unwrap().active = Some(trip);
        } else {
            car.rideshare.as_mut().unwrap().finish();
        }
    }

    pub(super) fn depart_live_party(&mut self, driver: &str) -> Result<(), String> {
        let car = &self.physics.vehicles[driver];
        let trip = car.rideshare.as_ref().unwrap().active.as_ref().unwrap();
        if !trip.offer.live || trip.seats.is_empty() {
            return Err("Wait for a passenger to board first.".into());
        }
        if trip.departed {
            return Ok(());
        }
        if !stopped(self, car) {
            return Err("Stop safely to close your pickup.".into());
        }
        let waiting: Vec<_> =
            trip.offer.members.iter().filter(|m| m.seat.is_none()).map(|m| m.booking.clone()).collect();
        self.release_bookings(driver, waiting);
        self.refresh_live_party(driver);
        Ok(())
    }

    pub(crate) fn player_ride_driver(&self, passenger: &str, ticket: &str) -> Option<&str> {
        self.hub.as_ref()?.driver_for_booking(passenger, ticket)
    }

    pub(crate) fn board_player_ride(&mut self, rider: &str, ticket: &str) -> Result<&'static str, String> {
        let driver =
            self.player_ride_driver(rider, ticket).ok_or("That driver is no longer assigned.")?.to_owned();
        self.refresh_live_party(&driver);
        if !self.game.clients.contains_key(&driver)
            || !self.hub.as_ref().is_some_and(|hub| hub.live_boardable(rider, &self.physics))
        {
            return Err("Stand beside your stopped driver's car to board.".into());
        }
        board(self, &driver, ticket, true)?;
        let seat = self
            .ride_member(&driver, ticket)
            .and_then(|m| m.seat)
            .ok_or("No passenger seat is available.")?;
        self.hub.as_mut().unwrap().seat_rider(rider, seat, self.game.tick);
        Ok("You are on board with your ride-share driver.")
    }

    pub(crate) fn service_player_rides(&mut self) {
        if self.game.tick % 4 != 0 {
            return;
        }
        let Some(hub) = &self.hub else {
            return;
        };
        let entities = &self.game.entities;
        let updates: Vec<_> = hub
            .live_rides()
            .map(|(rider, driver, ticket, boarded, deadline)| {
                let lost = driver.is_some_and(|driver| {
                    !self.game.clients.contains_key(driver)
                        || self.hub_walking(driver)
                        || self.physics.is_defeated(driver)
                        || self.ride_member(driver, &ticket).is_none_or(|m| m.seat.is_some() != boarded)
                });
                let expired = self.game.tick >= deadline || !self.game.clients.contains_key(rider);
                (
                    rider.to_owned(),
                    ticket,
                    lost || expired,
                    driver.and_then(|d| entities.get(d)?.vehicle_id.as_deref()),
                )
            })
            .collect();
        let hub = self.hub.as_mut().unwrap();
        for (rider, ticket, fallback, assigned) in updates {
            if fallback {
                let _ = hub.taxi_fallback(&rider, &ticket, self.game.tick);
            } else if let Some(model) = assigned {
                hub.update_player_ride(&rider, &self.physics, self.game.tick, model);
            }
        }
    }
}
