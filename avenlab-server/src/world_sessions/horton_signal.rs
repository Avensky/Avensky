//! Shared 10 Hz controller for the four approaches to Horton's central junction.
use super::WorldRuntime;
use crate::physics::PhysicsWorld;
use serde_json::json;

pub(super) struct Signal {
    center: [f32; 3],
    active: usize,
    elapsed: u16,
    phase: Phase,
    revision: String,
}
#[derive(PartialEq, Eq, Clone, Copy)]
enum Phase {
    Green,
    Amber,
    Clear,
}

impl Signal {
    pub(super) fn installed(physics: &PhysicsWorld) -> Option<Self> {
        let map = physics.active_map_definition()?;
        if map.map_id != "binational_practice" {
            return None;
        }
        let objects = &map.authored_layout.as_ref()?.objects;
        let mut center = [0.; 3];
        for i in 0..4 {
            let key = format!("bin-horton-signal-head-{i}");
            let head = objects
                .iter()
                .find(|o| o.id == key && o.piece == "downtown-signal-head")?;
            for (v, p) in center.iter_mut().zip(head.position) {
                *v += p * 0.25;
            }
        }
        center[1] -= 5.64;
        Some(Self {
            center,
            active: 0,
            elapsed: 0,
            phase: Phase::Green,
            revision: physics.map_revision()?.into(),
        })
    }

    fn detector(&self, [x, y, z]: [f32; 3], forward: [f32; 2]) -> Option<usize> {
        let [cx, cy, cz] = self.center;
        if (y - cy).abs() > 2.8 {
            return None;
        }
        let (x, z) = (x - cx, z - cz);
        // Inbound lanes only. A queued car still counts at zero speed.
        for (group, along, across, heading) in [(0, x, -z, forward[0]), (1, z, x, forward[1])] {
            let sign = along.signum();
            if (7.0..=30.0).contains(&along.abs())
                && (0.15..=4.9).contains(&(sign * across))
                && sign * heading < -0.72
            {
                return Some(group);
            }
        }
        None
    }

    fn advance(&mut self, demand: [bool; 2]) -> bool {
        self.elapsed += 1;
        self.phase = match self.phase {
            Phase::Green
                if self.elapsed >= 220
                    || (self.elapsed >= 80 && !demand[self.active] && demand[1 - self.active]) =>
            {
                Phase::Amber
            }
            Phase::Amber if self.elapsed >= 40 => Phase::Clear,
            Phase::Clear if self.elapsed >= 20 => {
                self.active = 1 - self.active;
                Phase::Green
            }
            _ => return false,
        };
        self.elapsed = 0;
        true
    }

    fn colors(&self) -> [&'static str; 2] {
        let mut colors = ["red"; 2];
        colors[self.active] = match self.phase {
            Phase::Green => "green",
            Phase::Amber => "amber",
            Phase::Clear => "red",
        };
        colors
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
        let mut demand = [false; 2];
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
            if let Some(axis) = signal.detector([p.x, p.y, p.z], [dir.x, dir.z]) {
                demand[axis] = true;
            }
        }
        if !signal.advance(demand) && self.game.tick % 60 != 0 {
            return;
        }
        let packet = json!({"type":"horton_signal","world_id":self.game.room_id,
            "map_revision":signal.revision,"colors":signal.colors()})
        .to_string();
        for peer in self.game.clients.values() {
            let _ = peer.send(packet.clone());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn horton_signal_filters_outbound_traffic_and_clears_the_box_before_switching() {
        let mut s = Signal {
            center: [0.; 3],
            active: 0,
            elapsed: 0,
            phase: Phase::Green,
            revision: String::new(),
        };
        assert_eq!(s.detector([2., 1., 15.], [0., -1.]), Some(1));
        assert_eq!(s.detector([2., 1., 15.], [0., 1.]), None);
        assert_eq!(s.detector([-2., 1., 15.], [0., -1.]), None);
        assert_eq!(s.detector([2., 6., 15.], [0., -1.]), None);
        assert_eq!(s.detector([-15., 1., 2.], [1., 0.]), Some(0));
        for _ in 0..79 {
            assert!(!s.advance([false, true]));
        }
        assert!(s.advance([false, true]));
        assert_eq!(s.colors(), ["amber", "red"]);
        for _ in 0..40 {
            s.advance([true, true]);
        }
        assert_eq!(s.colors(), ["red", "red"]);
        for _ in 0..20 {
            s.advance([true, true]);
        }
        assert_eq!(s.colors(), ["red", "green"]);
        for _ in 0..220 {
            s.advance([true, true]);
        }
        assert_eq!(s.colors(), ["red", "amber"]);
    }
}
