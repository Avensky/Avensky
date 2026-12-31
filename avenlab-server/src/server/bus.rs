//! Free Drive passengers travel in the bus driver's frame of reference. The
//! original vehicle stays in the same physics world with its brakes applied.
use super::*;
use crate::state::BusRide;
use rapier3d::prelude::{Collider, ColliderHandle, Point, QueryFilter, Ray, RigidBody, Vector};

const BUS: &str = "stage-city-bus";
const SLOTS: u8 = 6;
const PASSENGER_KG: f32 = 75.0;
const REACH: f32 = 7.5;

fn stopped(body: &RigidBody) -> bool {
    body.is_enabled() && body.linvel().norm() < 0.5 && body.angvel().norm() < 0.5
}

impl Server {
    pub(super) async fn staging_bus_ride(&self, guest: &str, request: &Value) -> Result<Value, String> {
        if request.as_object().is_none_or(|fields| {
            fields.keys().any(|key| {
                !matches!(
                    key.as_str(),
                    "type" | "action" | "request_id" | "world_id" | "driver" | "pose"
                )
            })
        }) {
            return Err("Invalid bus request.".into());
        }
        let driver = request["driver"].as_str().ok_or("Choose a nearby city bus.")?;
        let standing = match request["pose"].as_str() {
            Some("standing") => Some(true),
            Some("seated") => Some(false),
            Some("leave") => None,
            _ => return Err("Choose Sit, Stand or Leave.".into()),
        };

        // Verify the signed-in caller and current native installation under
        // Server's operation lock. Only the caller can change their own ride.
        let receipt = self.regional_installation(guest, request).await?;
        if receipt["world_id"] != receipt["main_world_id"]
            || receipt["native"]["source"] != "regional_mixed"
            || receipt["native"]["halted"] != false
        {
            return Err("Join San Diego–Baja Free Drive to ride a city bus.".into());
        }
        let runtime = self.runtime(guest).await?;
        let mut room = runtime.lock().await;
        let slot = room.change_bus_ride(guest, driver, standing)?;
        Ok(json!({"world_id":room.game.room_id,"driver":driver,"pose":request["pose"],"slot":slot}))
    }
}

impl WorldRuntime {
    fn available_bus_actor(&self, id: &str) -> bool {
        self.game.clients.contains_key(id)
            && self.physics.vehicles.get(id).is_some_and(|car| {
                self.physics.bodies.contains(car.body)
                    && car.config.wheeled_ground()
                    && self
                        .game
                        .entities
                        .get(id)
                        .is_some_and(|e| e.body_handle == car.body)
                    && car.tires.request.is_none()
                    && car.carried_by.is_none()
                    && !car.yard_custody
                    && self.physics.trailer_body(car.body).is_none()
            })
            && !self.physics.is_defeated(id)
            && !self.hub_walking(id)
            && !self.transport_busy(id)
            && !self.rideshare_busy(id)
            && self.driver_job(id).is_none()
            && !self.club.trials.contains_key(id)
            && !self
                .club
                .team_race
                .as_ref()
                .is_some_and(|race| race.driving(id) || race.holds_grid(id))
    }

    fn check_boarding(&self, guest: &str, driver: &str) -> Result<(), String> {
        let bus_handle = self.physics.vehicles[driver].body;
        let from_handle = self.physics.vehicles[guest].body;
        let bus = &self.physics.bodies[bus_handle];
        let from = &self.physics.bodies[from_handle];
        for (handle, body) in [(bus_handle, bus), (from_handle, from)] {
            if !stopped(body)
                || (body.rotation() * Vector::y()).y < 0.8
                || !self
                    .physics
                    .wheels
                    .get(&handle)
                    .is_some_and(|w| w.iter().any(|t| t.grounded))
            {
                return Err("Both vehicles must stop on the ground before boarding.".into());
            }
        }
        let delta = bus.translation() - from.translation();
        let distance = delta.norm();
        if !(0.1..=REACH).contains(&delta.x.hypot(delta.z)) || delta.y.abs() > 2.5 {
            return Err("Pull up beside the city bus before boarding.".into());
        }
        let obstacle = |_: ColliderHandle, collider: &Collider| {
            collider.parent() != Some(bus_handle) && collider.parent() != Some(from_handle)
        };
        let ray = Ray::new(Point::from(*from.translation()), delta / distance);
        if self
            .physics
            .query_pipeline
            .cast_ray(
                &self.physics.bodies,
                &self.physics.colliders,
                &ray,
                distance,
                true,
                QueryFilter::default().exclude_sensors().predicate(&obstacle),
            )
            .is_some()
        {
            return Err("Find a clear path to the bus.".into());
        }
        Ok(())
    }

    fn change_bus_ride(
        &mut self,
        guest: &str,
        driver: &str,
        standing: Option<bool>,
    ) -> Result<Option<u8>, String> {
        if guest == driver
            || self.round.is_some()
            || self.physics.combat_allowed()
            || self
                .game
                .entities
                .get(driver)
                .and_then(|e| e.vehicle_id.as_deref())
                != Some(BUS)
            || !self.available_bus_actor(guest)
            || !self.available_bus_actor(driver)
            || self.game.bus_rides.contains_key(driver)
            || self.game.bus_rides.values().any(|r| r.driver == guest)
        {
            return Err("Choose another driver's available city bus.".into());
        }

        if let Some(ride) = self.game.bus_rides.get_mut(guest) {
            if ride.driver != driver {
                return Err("Leave your current bus before changing buses.".into());
            }
            if let Some(standing) = standing {
                ride.standing = standing;
                return Ok(Some(ride.slot));
            }
            if !stopped(&self.physics.bodies[self.physics.vehicles[driver].body]) {
                return Err("Wait until the bus stops before leaving.".into());
            }
            self.release_bus_rides(guest);
            return Ok(None);
        }
        let standing = standing.ok_or("You are not riding this bus.")?;
        self.check_boarding(guest, driver)?;
        let slot = (0..SLOTS)
            .find(|&slot| {
                !self
                    .game
                    .bus_rides
                    .values()
                    .any(|r| r.driver == driver && r.slot == slot)
            })
            .ok_or("This bus is full.")?;

        // Successful recoveries also mark resets outside matches. Discard only
        // pre-boarding marks so a later driver reset releases the whole bus.
        self.physics.ctf_reset_players.remove(guest);
        self.physics.ctf_reset_players.remove(driver);
        self.game.collect_input_packets();
        let entity = self.game.entities.get_mut(guest).unwrap();
        entity.last_packet = None;
        entity.awaiting_control_release = false;
        crate::hub::park(&mut self.physics, guest);
        self.game.bus_rides.insert(
            guest.into(),
            BusRide {
                driver: driver.into(),
                slot,
                standing,
            },
        );
        self.sync_bus_load(driver);
        Ok(Some(slot))
    }

    // Rebuild from curb mass on membership changes only. A pose change keeps
    // the same slot, and local practice passengers never enter this manifest.
    fn sync_bus_load(&mut self, driver: &str) {
        let Some(car) = self.physics.vehicles.get(driver) else {
            return;
        };
        // Cleanup can follow a chassis swap that reused the same body handle.
        if car.delivery_pallet
            || car.freight.is_some()
            || !self.game.entities.get(driver).is_some_and(|entity| {
                entity.vehicle_id.as_deref() == Some(BUS) && entity.body_handle == car.body
            })
        {
            return;
        }
        let passengers = self
            .game
            .bus_rides
            .values()
            .filter(|ride| ride.driver == driver)
            .count();
        if let Some(body) = self.physics.bodies.get_mut(car.body) {
            let mass = car.config.work_load_mass(passengers as f32 * PASSENGER_KG);
            body.set_additional_mass_properties(mass, true);
            body.recompute_mass_properties_from_colliders(&self.physics.colliders);
        }
    }

    pub(crate) fn release_bus_rides(&mut self, player: &str) {
        if self.game.bus_rides.is_empty() {
            return;
        }
        self.game.collect_input_packets();
        // Drivers cannot ride another bus, so one release touches at most one bus.
        let mut driver = None;
        self.game.bus_rides.retain(|guest, ride| {
            if guest != player && ride.driver != player {
                return true;
            }
            driver.get_or_insert_with(|| ride.driver.clone());
            if let Some(entity) = self.game.entities.get_mut(guest) {
                entity.last_packet = None;
                entity.awaiting_control_release = true;
            }
            false
        });
        if let Some(driver) = driver {
            self.sync_bus_load(&driver);
        }
    }

    pub(crate) fn service_bus_rides(&mut self) {
        if self.game.bus_rides.is_empty() {
            return;
        }
        let mut invalid = Vec::new();
        for (guest, ride) in &self.game.bus_rides {
            if self
                .game
                .entities
                .get(&ride.driver)
                .and_then(|e| e.vehicle_id.as_deref())
                != Some(BUS)
                || [guest, &ride.driver]
                    .into_iter()
                    .any(|id| self.physics.ctf_reset_players.contains(id) || !self.available_bus_actor(id))
            {
                invalid.push(guest.clone());
            }
        }
        for guest in invalid {
            self.release_bus_rides(&guest);
        }
    }
}
