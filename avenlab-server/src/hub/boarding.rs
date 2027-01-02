//! Admission, interruptions and the final seat decision all use the live walker.
use super::*;

impl Walker {
    pub(super) fn standing(feet: Vector<f32>, yaw: f32, grounded: bool) -> Self {
        Self {
            feet, grounded_at: feet, yaw, vertical: 0., speed: 0., grounded,
            swimming: false, grip: None, vault: None, parkour: None,
            grip_reserve: climbing::GRIP_SECONDS, fall_ticks: 0, caught_this_fall: false,
            catch_grace_until: None, catch_lockout_until: 0, health: fall_damage::HUMAN_MAX_HEALTH,
            deaths: 0, dead_until: None, checkpoint: feet, safe_stand_ticks: 0,
            motion: Motion::default(), last_input: None, jump: 0, transition: None,
            taxi: None, bench: None,
        }
    }

    fn entry(&self) -> Option<&VehicleTransition> {
        self.transition.as_ref().filter(|t| t.kind == "enter")
    }

    // Health and remaining grip are simulated stats. Never take client
    // dialogue points, odds, team sizes or rolls as input.
    fn effort(&self) -> f32 {
        1. + f32::from(self.health) / f32::from(fall_damage::HUMAN_MAX_HEALTH)
            + (self.grip_reserve / climbing::GRIP_SECONDS).clamp(0., 1.)
    }
}

fn driver_chance(driver: f32, opposition: f32) -> f32 {
    driver / (driver + opposition)
}

impl Hub {
    pub(crate) fn standing_checkpoint(&self, id: &str, w: &PhysicsWorld) -> Option<[f32; 4]> {
        let actor = self.walkers.get(id)?;
        if actor.taxi.is_some() || actor.bench.is_some() || actor.dead_until.is_some()
            || actor.swimming || actor.grip.is_some() || actor.vault.is_some() { return None; }
        let p = if actor.grounded { actor.feet } else { actor.grounded_at };
        fall_damage::checkpoint_safe(w, id, p).then_some([p.x, p.y, p.z, actor.yaw])
    }

    /// No exit animation on arrival. The parked car has never been occupied.
    pub(crate) fn arrive(&mut self, id: &str, w: &mut PhysicsWorld, saved: Option<[f32; 4]>,
        ready: impl Fn([f32; 3]) -> bool) -> Result<(), String> {
        if self.walking(id) { return Err("This character is already on foot.".into()); }
        w.bodies.propagate_modified_body_positions_to_colliders(&mut w.colliders);
        w.query_pipeline.update(&w.colliders);
        let free = |p: Vector<f32>| ready(p.into()) &&
            self.walkers.values().all(|other| (other.feet - p).norm() > 0.75)
            && fall_damage::checkpoint_safe(w, id, p);
        let restored = saved.and_then(|[x,y,z,yaw]| {
            let feet = Vector::new(x,y,z);
            (free(feet) && w.query_pipeline.intersection_with_shape(&w.bodies, &w.colliders,
                &Isometry::translation(x, y + CENTER, z), &Capsule::new_y(HALF_SEGMENT, RADIUS),
                QueryFilter::default().exclude_sensors()).is_none()).then_some((feet, yaw))
        });
        let (feet, yaw) = restored.or_else(|| {
            // Start a few paces down the same side, facing the door. Tight
            // bays still need room to approach the door.
            [-2.35, 2.35, -1.9, 1.9].into_iter().find_map(|along| {
                [1., -1.].into_iter().find_map(|side| {
                    let (p, facing) = supported_stance(w, id, side, false, along)?;
                    free(p).then_some((p, facing + if along > 0. { std::f32::consts::PI } else { 0. }))
                })
            })
        }).ok_or("There is no clear standing space beside this car. Try another bay.")?;
        self.walkers.insert(id.into(), Walker::standing(feet, yaw, true));
        set_rider(w, id, false);
        park(w, id);
        Ok(())
    }

    fn can_block(&self, id: &str, entry: &VehicleTransition, world: &PhysicsWorld) -> bool {
        self.standing_still(id) && !self.in_taxi(id)
            && self.validate_reach(id, entry.stance, world, 1.8).is_ok()
    }

    pub(super) fn boarding_action(&mut self, id: &str, action: &str, world: &PhysicsWorld) -> Result<(), &'static str> {
        let stale = "That entry is no longer active.";
        let (verb, token) = action.split_once(':').ok_or(stale)?;
        let token = token.parse::<u64>().map_err(|_| stale)?;
        match verb {
            "cancel-entry" => {
                let actor = self.walkers.get_mut(id).ok_or(stale)?;
                if actor.entry().is_none_or(|t| t.id != token) { return Err(stale); }
                actor.transition = None;
                self.blocks.retain(|_, target| *target != token);
            }
            "block-entry" => {
                let entry = self.walkers.values().filter_map(Walker::entry).find(|t| t.id == token).ok_or(stale)?;
                if !self.can_block(id, entry, world) {
                    return Err("Stand close to the open door with a clear reach.");
                }
                self.blocks.insert(id.to_owned(), token);
            }
            _ => return Err(stale),
        }
        Ok(())
    }

    /// Evaluate once, at the same tick as the seat transfer. Losing reach,
    /// leaving, or a new attempt voids a block. A repeated press adds no weight.
    pub(super) fn resolve_boarding(&mut self, world: &PhysicsWorld, tick: u64) {
        if self.blocks.is_empty() { return; }
        let mut blocks = std::mem::take(&mut self.blocks);
        blocks.retain(|peer, token| self.walkers.values().filter_map(Walker::entry)
            .any(|entry| entry.id == *token && self.can_block(peer, entry, world)));
        let mut stopped = Vec::new();
        for (driver, actor) in &self.walkers {
            let Some(t) = actor.entry() else { continue; };
            if tick.saturating_sub(t.start_tick) < t.duration_ticks { continue; }
            let mut opponents = 0.;
            blocks.retain(|id, token| {
                if *token != t.id { return true; }
                opponents += self.walkers[id].effort();
                false
            });
            if opponents > 0. && rand::random::<f32>() >= driver_chance(actor.effort(), opponents) {
                stopped.push(driver.clone());
            }
        }
        self.blocks = blocks;
        for driver in stopped {
            self.walkers.get_mut(&driver).unwrap().transition = None;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn equal_stats_split_evenly_and_groups_combine_once_per_peer() {
        let mut a = Walker::standing(Vector::zeros(), 0., true);
        let full = a.effort();
        assert_eq!(driver_chance(full, full), 0.5);
        assert!((driver_chance(full, full * 2.) - 1. / 3.).abs() < 1e-6);
        a.grip_reserve = 0.;
        assert!(driver_chance(full, a.effort()) > 0.5);
        assert!(driver_chance(a.effort(), full) < 0.5);
    }
}
