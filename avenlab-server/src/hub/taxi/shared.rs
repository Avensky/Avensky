//! One rider owns one booking. Its city cab remains available when a player
//! driver cannot finish, including a disconnect during a trip.
use super::*;

pub(super) enum Provider {
    City,
    Seeking,
    Player {
        driver: String,
        seat: Option<&'static str>,
    },
}

impl Provider {
    pub(super) fn label(&self) -> &'static str {
        match self {
            Self::City => "city",
            Self::Seeking => "seeking",
            Self::Player { .. } => "player",
        }
    }
    pub(super) fn seat(&self) -> Option<&'static str> {
        match self {
            Self::Player { seat, .. } => *seat,
            _ => None,
        }
    }
}

impl Hub {
    pub(crate) fn open_player_rides(
        &self,
    ) -> impl Iterator<Item = (&str, String, [f32; 3], [f32; 3], &'static str)> {
        self.walkers.iter().filter_map(|(who, w)| {
            let r = w.taxi.as_ref()?;
            matches!(r.provider, Provider::Seeking).then(|| {
                (
                    who.as_str(),
                    r.id.to_string(),
                    r.cab.pickup,
                    r.cab.dropoff,
                    r.stop.label(),
                )
            })
        })
    }

    pub(crate) fn claim_player_rides(
        &mut self,
        driver: &str,
        bookings: &[String],
        tick: u64,
    ) -> Result<(), String> {
        if bookings.is_empty() {
            return Err("Choose a group that fits the car.".into());
        }
        let mut riders = Vec::with_capacity(bookings.len());
        for booking in bookings {
            let rider = self
                .walkers
                .iter()
                .find_map(|(id, w)| {
                    let r = w.taxi.as_ref()?;
                    (id != driver
                        && matches!(r.provider, Provider::Seeking)
                        && r.id.to_string() == *booking
                        && tick < r.cab.end_tick)
                        .then(|| id.clone())
                })
                .ok_or("A passenger has already found a ride.")?;
            if riders.contains(&rider) {
                return Err("This passenger is already in the group.".into());
            }
            riders.push(rider);
        }
        for rider in riders {
            let ride = self.walkers.get_mut(&rider).unwrap().taxi.as_mut().unwrap();
            ride.provider = Provider::Player {
                driver: driver.into(),
                seat: None,
            };
            ride.change_stage(Stage::Waiting, tick, 180 * SECOND);
        }
        Ok(())
    }

    pub(crate) fn refresh_shared_destinations(&mut self, overflow: impl Fn(&str) -> bool) {
        for (id, walker) in &mut self.walkers {
            let Some(ride) = walker.taxi.as_mut().filter(|r| r.cab.live) else {
                continue;
            };
            ride.stop = ride.destination.for_destination(overflow(id));
            ride.cab.dropoff = ride.stop.position();
        }
    }

    pub(crate) fn ride_destination(
        &self,
        driver: &str,
        booking: &str,
    ) -> Option<([f32; 3], &'static str)> {
        let r = self
            .walkers
            .get(self.ride_passenger(driver, booking)?)?
            .taxi
            .as_ref()?;
        Some((r.cab.dropoff, r.stop.label()))
    }

    pub(crate) fn ride_passenger(&self, driver: &str, booking: &str) -> Option<&str> {
        self.walkers.iter().find_map(|(who, w)| {
            let r = w.taxi.as_ref()?;
            (matches!(&r.provider, Provider::Player { driver: d, .. } if d == driver)
                && r.id.to_string() == booking)
                .then_some(who.as_str())
        })
    }

    pub(crate) fn driver_for_booking(&self, passenger: &str, booking: &str) -> Option<&str> {
        let r = self.walkers.get(passenger)?.taxi.as_ref()?;
        match &r.provider {
            Provider::Player { driver, .. } if r.id.to_string() == booking => Some(driver.as_str()),
            _ => None,
        }
    }

    pub(crate) fn live_boardable(&self, passenger: &str, physics: &PhysicsWorld) -> bool {
        let Some(w) = self.walkers.get(passenger) else {
            return false;
        };
        let Some(r) = &w.taxi else {
            return false;
        };
        let Provider::Player { driver, seat: None } = &r.provider else {
            return false;
        };
        if !w.grounded
            || w.transition.is_some()
            || (w.feet - Vector::from(r.cab.pickup)).norm() > 6.0
        {
            return false;
        }
        let Some(v) = physics.vehicles.get(driver) else {
            return false;
        };
        let Some(body) = physics.bodies.get(v.body) else {
            return false;
        };
        if body.linvel().norm() > 0.5
            || body.angvel().norm() > 0.5
            || (body.rotation() * Vector::y()).y < 0.85
        {
            return false;
        }
        // Check the approach to an actual door on either side. A nearby vehicle
        // above the walker or behind a wall cannot board the passenger.
        let half = v.config.chassis_half_extents;
        [-1., 1.].into_iter().any(|side| {
            let door = body
                .position()
                .transform_point(&point![side * (half[0] + 0.65), 0., 0.]);
            if (body.translation().y - w.feet.y).abs() > 2.0 {
                return false;
            }
            let spot = [door.x, w.feet.y, door.z];
            self.validate_reach(passenger, spot, physics, BOARD_REACH)
                .is_ok()
        })
    }

    pub(crate) fn seat_rider(&mut self, rider: &str, seat_id: &'static str, tick: u64) {
        let Some(w) = self.walkers.get_mut(rider) else {
            return;
        };
        let Some(r) = &mut w.taxi else {
            return;
        };
        let Provider::Player { seat, .. } = &mut r.provider else {
            return;
        };
        *seat = Some(seat_id);
        w.last_input = None;
        w.motion = Motion::default();
        w.jump = 0;
        w.speed = 0.;
        w.vertical = 0.;
        r.change_stage(Stage::Riding, tick, 12 * 60 * SECOND);
    }

    pub(crate) fn player_ride_landing_away(
        &self,
        driver: &str,
        ticket: &str,
        physics: &PhysicsWorld,
        reserved: &[[f32; 3]],
    ) -> Option<[f32; 3]> {
        let rider = self.ride_passenger(driver, ticket)?;
        let r = self.walkers.get(rider)?.taxi.as_ref()?;
        if !r.riding() {
            return None;
        }
        self.clear_dropoff_away(rider, physics, r.cab.dropoff, reserved)
            .map(Into::into)
    }

    pub(crate) fn finish_player_ride(
        &mut self,
        driver: &str,
        ticket: &str,
        landing: [f32; 3],
        tick: u64,
    ) {
        let Some(rider) = self.ride_passenger(driver, ticket).map(str::to_owned) else {
            return;
        };
        let w = self.walkers.get_mut(&rider).unwrap();
        let r = w.taxi.as_mut().unwrap();
        w.feet = landing.into();
        w.grounded_at = w.feet;
        w.grounded = true;
        r.cab.live = false;
        r.change_stage(Stage::Arrived, tick, 0);
        r.provider = Provider::City;
    }

    pub(crate) fn taxi_fallback(
        &mut self,
        rider: &str,
        ticket: &str,
        tick: u64,
    ) -> Result<&'static str, &'static str> {
        let r = self
            .walkers
            .get_mut(rider)
            .and_then(|w| w.taxi.as_mut())
            .filter(|r| r.id.to_string() == ticket && r.cab.live)
            .ok_or("This ride is no longer awaiting a driver.")?;
        let onboard = r.riding();
        r.cab.live = false;
        r.provider = Provider::City;
        r.change_stage(
            if onboard {
                Stage::Riding
            } else {
                Stage::Waiting
            },
            tick,
            5 * SECOND,
        );
        Ok(if onboard {
            "Harbor Taxi will finish your trip."
        } else {
            "Harbor Taxi is on its way."
        })
    }

    pub(crate) fn live_rides(
        &self,
    ) -> impl Iterator<Item = (&str, Option<&str>, String, bool, u64)> {
        self.walkers.iter().filter_map(|(who, w)| {
            let r = w.taxi.as_ref()?;
            let driver = match &r.provider {
                Provider::Seeking => None,
                Provider::Player { driver, .. } => Some(driver.as_str()),
                Provider::City => return None,
            };
            Some((
                who.as_str(),
                driver,
                r.id.to_string(),
                r.riding(),
                r.cab.end_tick,
            ))
        })
    }

    pub(crate) fn update_player_ride(&mut self, rider: &str, physics: &PhysicsWorld, tick: u64, model: &str) {
        let ready = self.live_boardable(rider, physics);
        let Some(w) = self.walkers.get_mut(rider) else {
            return;
        };
        let Some(r) = &mut w.taxi else {
            return;
        };
        let Provider::Player { driver, seat } = &r.provider else {
            return;
        };
        let Some(v) = physics.vehicles.get(driver) else {
            return;
        };
        let Some(body) = physics.bodies.get(v.body) else {
            return;
        };
        if let Some(seat) = seat {
            let [x,z] = crate::server::rideshare::occupant_xz(model,seat).unwrap_or([0.,0.]);
            let pos = body.position().transform_point(&point![x, 0., z]);
            w.feet = pos.coords;
            let front = body.rotation() * Vector::z();
            w.yaw = front.x.atan2(front.z);
        } else if ready && r.cab.stage == Stage::Waiting {
            r.change_stage(Stage::Ready, tick, 90 * SECOND);
        }
    }
}
