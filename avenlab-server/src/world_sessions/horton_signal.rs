//! Each set of installed stop bars defines an independent 10 Hz controller.
//! Keep the original Horton message and colors for older clients.
use super::WorldRuntime;
use crate::{physics::PhysicsWorld, world::authored_layout::LayoutObject};
use serde_json::json;
use std::collections::BTreeMap;
use std::time::{Duration, Instant};

pub(super) struct Signal {
    junctions: BTreeMap<String, Junction>,
    revision: String,
    last_sent: Option<Instant>,
}

struct Approach {
    line: [f32; 3],
    outward: [f32; 2],
    grade: f32,
    width: f32,
    group: usize,
}

impl Approach {
    fn from_bar(bar: &LayoutObject, group: usize) -> Option<Self> {
        let stripe = bar.parts.first()?;
        let (s, c) = bar.yaw.to_radians().sin_cos();
        Some(Self {
            line: bar.position,
            outward: [c, -s],
            grade: stripe.rise.unwrap_or(0.) * bar.size[1] / (stripe.size[0] * bar.size[0]),
            width: bar.size[2] * 0.5,
            group,
        })
    }

    fn detects(&self, [x, y, z]: [f32; 3], forward: [f32; 2]) -> bool {
        let [dx, dz] = self.outward;
        let (x, z) = (x - self.line[0], z - self.line[2]);
        let along = x * dx + z * dz;
        let lateral = x * dz - z * dx;
        // Queued vehicles count even at zero speed. Reject the departing
        // lane, traffic on a different deck and vehicles past the stop bar.
        (0.0..=21.0).contains(&along)
            && (0.15..self.width).contains(&lateral)
            && (y - self.line[1] - along * self.grade).abs() < 2.8
            && forward[0] * dx + forward[1] * dz < -0.72
    }
}

#[derive(PartialEq, Eq, Clone, Copy, Debug)]
enum Phase {
    Green,
    Amber,
    Clear,
    Walk,
    FinishCrossing,
    Hold,
}

struct Junction {
    arms: Vec<Approach>,
    groups: usize,
    active: usize,
    next: usize,
    elapsed: u16,
    phase: Phase,
    waiting: [bool; 3],
    vehicle_turns: usize,
}
impl Junction {
    fn new(arms: Vec<Approach>) -> Option<Self> {
        let groups = arms.iter().map(|a| a.group).max()?.checked_add(1)?;
        if !(3..=4).contains(&arms.len()) || !(2..=3).contains(&groups) {
            return None;
        }
        for group in 0..groups {
            let mut directions = arms.iter().filter(|a| a.group == group).map(|a| a.outward);
            let [x, z] = directions.next()?;
            if let Some([u, v]) = directions.next() {
                if x * u + z * v > -0.99 || directions.next().is_some() {
                    return None;
                }
            }
        }
        Some(Self {
            arms,
            groups,
            active: 0,
            next: 1,
            elapsed: 0,
            phase: Phase::Green,
            waiting: [false; 3],
            vehicle_turns: 0,
        })
    }

    fn advance(&mut self, demand: [bool; 3]) -> bool {
        // Latch calls even when a car enters the detector during clearance.
        for (call, present) in self.waiting.iter_mut().zip(demand) {
            *call |= present;
        }
        self.elapsed += 1;
        self.phase = match self.phase {
            Phase::Green => {
                self.waiting[self.active] = false;
                let requested = (1..self.groups)
                    .map(|n| (self.active + n) % self.groups)
                    .find(|&n| self.waiting[n]);
                if self.elapsed < 220
                    && (self.elapsed < 80 || demand[self.active] || requested.is_none())
                {
                    return false;
                }
                self.next = requested.unwrap_or((self.active + 1) % self.groups);
                Phase::Amber
            }
            Phase::Amber if self.elapsed >= 40 => Phase::Clear,
            // Count serviced turns instead of looking for a particular group.
            // A detector may skip a group, but must never starve pedestrians.
            Phase::Clear if self.elapsed >= 20 && self.vehicle_turns + 1 >= self.groups => {
                self.vehicle_turns = 0;
                Phase::Walk
            }
            Phase::Walk if self.elapsed >= 70 => Phase::FinishCrossing,
            Phase::FinishCrossing if self.elapsed >= 120 => Phase::Hold,
            Phase::FinishCrossing => return self.elapsed % 10 == 0,
            Phase::Clear | Phase::Hold if self.elapsed >= 20 => {
                if self.phase == Phase::Clear {
                    self.vehicle_turns += 1;
                }
                self.active = self.next;
                self.waiting[self.active] = false;
                Phase::Green
            }
            _ => return false,
        };
        self.elapsed = 0;
        true
    }

    // All 14 installed crossings are at most 10.8 game metres wide.
    // The countdown is simulation time, even when the server is running slowly.
    fn pedestrian(&self) -> serde_json::Value {
        match self.phase {
            Phase::Walk => json!("walk"),
            Phase::FinishCrossing => json!(12 - self.elapsed / 10),
            _ => json!("wait"),
        }
    }

    fn colors(&self) -> Vec<&'static str> {
        let mut colors = vec!["red"; self.groups];
        colors[self.active] = match self.phase {
            Phase::Green => "green",
            Phase::Amber => "amber",
            Phase::Clear | Phase::Walk | Phase::FinishCrossing | Phase::Hold => "red",
        };
        colors
    }
}

impl Signal {
    pub(super) fn installed(physics: &PhysicsWorld) -> Option<Self> {
        let map = physics.active_map_definition()?;
        if map.map_id != "binational_practice" {
            return None;
        }
        let objects = &map.authored_layout.as_ref()?.objects;
        let mut approaches = BTreeMap::<String, Vec<Approach>>::new();
        for bar in objects.iter().filter(|o| o.piece == "lane-paint") {
            let Some((id, suffix)) = bar
                .id
                .strip_prefix("bin-")
                .and_then(|s| s.split_once("-signal-line-"))
            else {
                continue;
            };
            let (slot, group) = suffix.split_once('-')?;
            let head = format!("bin-{id}-signal-head-{slot}");
            if !objects
                .iter()
                .any(|o| o.piece == "downtown-signal-head" && o.id == head)
            {
                return None;
            }
            let arm = Approach::from_bar(bar, group.parse().ok()?)?;
            approaches.entry(id.to_owned()).or_default().push(arm);
        }
        let mut junctions = BTreeMap::new();
        for (id, arms) in approaches {
            junctions.insert(id, Junction::new(arms)?);
        }
        junctions.get("horton")?;
        Some(Self {
            junctions,
            revision: physics.map_revision()?.into(),
            last_sent: None,
        })
    }
}

impl WorldRuntime {
    pub(super) fn update_horton(&mut self) {
        let Some(signal) = &mut self.horton else {
            return;
        };
        if self.physics.map_revision() != Some(signal.revision.as_str()) {
            return;
        }
        let mut changed = false;
        for junction in signal.junctions.values_mut() {
            let mut demand = [false; 3];
            for id in self.game.clients.keys() {
                let Some(body) = self
                    .physics
                    .vehicles
                    .get(id)
                    .and_then(|v| self.physics.bodies.get(v.body))
                else {
                    continue;
                };
                let p = body.translation();
                let dir = body.rotation() * rapier3d::na::Vector3::z();
                for arm in &junction.arms {
                    if arm.detects([p.x, p.y, p.z], [dir.x, dir.z]) {
                        demand[arm.group] = true;
                    }
                }
            }
            changed |= junction.advance(demand);
        }
        // Phase timing follows physics. Client freshness follows wall time.
        // Sixty ticks can take longer than the lens timeout on a busy server.
        let now = Instant::now();
        if !changed
            && signal
                .last_sent
                .is_some_and(|t| now.duration_since(t) < Duration::from_secs(1))
        {
            return;
        }
        signal.last_sent = Some(now);
        let states: BTreeMap<_, _> = signal
            .junctions
            .iter()
            .map(|(key, j)| (key.as_str(), j.colors()))
            .collect();
        let pedestrians: BTreeMap<_, _> = signal
            .junctions
            .iter()
            .map(|(key, j)| (key.as_str(), j.pedestrian()))
            .collect();
        let packet = json!({"type":"horton_signal","world_id":self.game.room_id,
            "map_revision":signal.revision,"colors":states["horton"],"junctions":states,"pedestrians":pedestrians})
        .to_string();
        for peer in self.game.clients.values() {
            let _ = peer.send(packet.clone());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::spawn::Team;
    use rapier3d::na::{UnitQuaternion, Vector3};
    use tokio::sync::watch;

    #[test]
    fn horton_signal_all_installed_lanes_face_inbound_and_clear_before_green() {
        let room = WorldRuntime::new(32, "binational_practice").unwrap();
        let editor = WorldRuntime::from_parts(room.game, room.physics);
        let mut sites = editor.horton.unwrap().junctions;
        assert_eq!(sites.len(), 4);
        for (id, site) in &mut sites {
            assert_eq!(
                site.arms.len(),
                if id == "horton" || id == "east" { 4 } else { 3 }
            );
            for arm in &site.arms {
                let [dx, dz] = arm.outward;
                let [x, y, z] = arm.line;
                let at = |along: f32, side: f32, height: f32| {
                    [
                        x + dx * along + dz * side,
                        y + height + arm.grade * along,
                        z + dz * along - dx * side,
                    ]
                };
                assert!(arm.detects(at(8., 2., 1.), [-dx, -dz]));
                assert!(!arm.detects(at(8., -2., 1.), [-dx, -dz]));
                assert!(!arm.detects(at(8., 2., 1.), [dx, dz]));
                assert!(!arm.detects(at(8., 2., 5.), [-dx, -dz]));
                assert!(!arm.detects(at(-1., 2., 1.), [-dx, -dz]));
            }
            for _ in 0..219 {
                assert!(!site.advance([true; 3]));
            }
            assert!(site.advance([true; 3]));
            assert_eq!(site.colors()[0], "amber");
            for _ in 0..39 {
                assert!(!site.advance([false; 3]));
            }
            assert!(site.advance([false; 3]));
            assert!(site.colors().iter().all(|c| *c == "red"));
            for _ in 0..19 {
                assert!(!site.advance([false; 3]));
            }
            assert!(site.advance([false; 3]));
            assert_eq!(site.colors()[1], "green");
        }
    }

    #[test]
    fn horton_signal_gives_each_site_a_protected_crossing_and_preserves_queued_calls() {
        let room = WorldRuntime::new(42, "binational_practice").unwrap();
        for (_, mut site) in room.horton.unwrap().junctions {
            assert!(site.arms.iter().all(|a| a.width * 2. <= 10.81));
            for _ in 0..(site.groups * 280 - 1) {
                site.advance([true; 3]);
                assert_eq!(site.pedestrian(), json!("wait"));
            }
            assert!(site.advance([false; 3]));
            let queued = (site.next + 1) % site.groups;
            site.waiting = [false; 3];
            for tick in 0..210 {
                assert!(site.colors().iter().all(|c| *c == "red"));
                let expected = match tick {
                    0..=69 => json!("walk"),
                    70..=189 => json!(12 - (tick - 70) / 10),
                    _ => json!("wait"),
                };
                assert_eq!(site.pedestrian(), expected);
                let mut demand = [false; 3];
                demand[queued] = tick == 75;
                let sent = site.advance(demand);
                assert_eq!(
                    sent,
                    tick == 209 || (69..=189).contains(&tick) && tick % 10 == 9
                );
            }
            assert_eq!(site.colors()[site.active], "green");
            assert!(site.waiting[queued]);
            for _ in 0..140 {
                site.advance([false; 3]);
            }
            assert_eq!(site.colors()[queued], "green");
        }
    }

    #[test]
    fn horton_signal_refreshes_during_slow_physics_without_skipping_phases() {
        let mut room = WorldRuntime::new(42, "binational_practice").unwrap();
        let (tx, mut rx) = crate::outbox::channel();
        let (frames, _) = watch::channel(None);
        let (_, inputs) = watch::channel(None);
        room.join("driver", tx, frames, inputs, Some(Team::Red), 8);
        while rx.try_recv().is_ok() {}
        room.game.tick = 6;
        room.update_horton();
        let first = rx.try_recv().unwrap();
        assert!(first.contains("horton_signal"));
        room.game.tick = 12;
        room.update_horton();
        assert!(rx.try_recv().is_err());
        room.horton.as_mut().unwrap().last_sent = Some(Instant::now() - Duration::from_secs(2));
        room.game.tick = 18;
        room.update_horton();
        assert_eq!(rx.try_recv().unwrap(), first);
        assert_eq!(room.horton.as_ref().unwrap().junctions["barrio"].elapsed, 3);
    }

    #[test]
    fn horton_signal_skewed_queue_changes_only_its_own_intersection() {
        let mut room = WorldRuntime::new(42, "binational_practice").unwrap();
        let (tx, _rx) = crate::outbox::channel();
        let (frames, _) = watch::channel(None);
        let (_, inputs) = watch::channel(None);
        room.join("driver", tx, frames, inputs, Some(Team::Red), 8);
        room.spawn("driver", "brz").unwrap();
        let arm = room.horton.as_ref().unwrap().junctions["barrio"]
            .arms
            .iter()
            .find(|a| a.group == 2)
            .unwrap();
        let [x, y, z] = arm.line;
        let [dx, dz] = arm.outward;
        let h = room.physics.vehicles["driver"].body;
        let car = &mut room.physics.bodies[h];
        car.set_translation(
            Vector3::new(x + dx * 4. + dz * 2., y + 1., z + dz * 4. - dx * 2.),
            true,
        );
        car.set_rotation(
            UnitQuaternion::from_axis_angle(&Vector3::y_axis(), (-dx).atan2(-dz)),
            true,
        );
        for tick in 1..=140 {
            room.game.tick = tick * 6;
            room.update_horton();
            let sites = &room.horton.as_ref().unwrap().junctions;
            let expected = match tick {
                1..=79 => ["green", "red", "red"],
                80..=119 => ["amber", "red", "red"],
                120..=139 => ["red"; 3],
                _ => ["red", "red", "green"],
            };
            assert_eq!(sites["barrio"].colors(), expected);
            for other in ["horton", "east", "park"] {
                assert_eq!(sites[other].colors(), ["green", "red"]);
            }
        }
    }
}
