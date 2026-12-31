//! Short-lived, reciprocal contact. Movement, collision and identity come
//! from the room. A request can name a peer but never supply a contact point.
use super::*;

const OFFER_TICKS: u64 = 240;
const HANDSHAKE_TICKS: u64 = 126;
const FIVE_TICKS: u64 = 90;
const BUMP_TICKS: u64 = 96;

#[derive(Copy, Clone, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum Kind {
    Handshake,
    HighFive,
    FistBump,
    Cancel,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Request {
    peer: String,
    kind: Kind,
}

struct Offer {
    request: Request,
    since: u64,
    start: Option<u64>,
}

#[derive(Default)]
pub(super) struct Greetings(HashMap<String, Offer>);

#[derive(Serialize)]
pub(super) struct Frame<'a> {
    pub(super) peer: &'a str,
    kind: Kind,
    #[serde(skip_serializing_if = "Option::is_none")]
    progress: Option<f32>,
}

fn duration(kind: Kind) -> u64 {
    match kind {
        Kind::HighFive => FIVE_TICKS,
        Kind::FistBump => BUMP_TICKS,
        Kind::Handshake => HANDSHAKE_TICKS,
        Kind::Cancel => 0,
    }
}

fn ready(w: &Walker, tick: u64) -> bool {
    w.grounded
        && !w.swimming
        && w.grip.is_none()
        && w.vault.is_none()
        && w.parkour.is_none()
        && w.dead_until.is_none()
        && w.transition.is_none()
        && w.taxi.is_none()
        && w.bench.is_none()
        && w.speed.abs() < 0.035
        && !w.motion.climb
        && w.motion.x.hypot(w.motion.z) < 0.01
        && w.last_input
            .is_some_and(|t| tick.saturating_sub(t) <= INPUT_TICKS)
}

fn reachable(a: &Walker, b: &Walker, world: &PhysicsWorld, tick: u64) -> bool {
    if !ready(a, tick) || !ready(b, tick) {
        return false;
    }
    let delta = b.feet - a.feet;
    let d = delta.x.hypot(delta.z);
    if !(0.70..=0.90).contains(&d) || delta.y.abs() > 0.08 {
        return false;
    }
    let facing = |yaw: f32| (yaw.sin() * delta.x + yaw.cos() * delta.z) / d;
    if facing(a.yaw) < 0.94 || facing(b.yaw) > -0.94 {
        return false;
    }
    // Sweep the full contact band, including the rising forearm. A railing
    // or a vehicle between the players should stop a gesture in either direction.
    let shape = Capsule::new_y(0.28, 0.075);
    let from = Isometry::translation(a.feet.x, a.feet.y + 1.38, a.feet.z);
    world
        .query_pipeline
        .cast_shape(
            &world.bodies,
            &world.colliders,
            &from,
            &delta,
            &shape,
            ShapeCastOptions::with_max_time_of_impact(1.0),
            QueryFilter::default().exclude_sensors(),
        )
        .is_none()
}

impl Greetings {
    pub(super) fn clear_actor(&mut self, id: &str) {
        if !self.0.is_empty() {
            self.0
                .retain(|actor, offer| actor != id && offer.request.peer != id);
        }
    }

    pub(super) fn request(
        &mut self,
        id: &str,
        request: Request,
        tick: u64,
        walkers: &HashMap<String, Walker>,
    ) {
        if request.kind == Kind::Cancel {
            if self
                .0
                .get(id)
                .is_some_and(|o| o.request.peer == request.peer)
            {
                let paired = self.0.remove(id).is_some_and(|o| o.start.is_some());
                if paired {
                    self.0.remove(&request.peer);
                }
            }
            return;
        }
        if request.peer == id
            || walkers.get(&request.peer).is_none_or(|peer| peer.bench.is_some())
            || self.0.contains_key(id)
        {
            return;
        }
        // A third party may neither steal a contact nor queue a second one.
        if self
            .0
            .get(&request.peer)
            .is_some_and(|o| o.request.peer != id || o.request.kind != request.kind)
        {
            return;
        }
        self.0.insert(
            id.into(),
            Offer {
                request,
                since: tick,
                start: None,
            },
        );
    }

    pub(super) fn advance(
        &mut self,
        walkers: &HashMap<String, Walker>,
        world: &PhysicsWorld,
        tick: u64,
    ) {
        if self.0.is_empty() {
            return;
        }
        self.0.retain(|id, o| {
            let within = match o.start {
                Some(start) => tick.saturating_sub(start) < duration(o.request.kind),
                None => tick.saturating_sub(o.since) < OFFER_TICKS,
            };
            within
                && walkers
                    .get(id)
                    .zip(walkers.get(&o.request.peer))
                    .is_some_and(|(a, b)| reachable(a, b, world, tick))
        });
        // Match once after both players have moved. Keep the two clocks
        // identical, independent of map iteration order and packet order.
        let mut paired = Vec::new();
        let mut remove = Vec::new();
        for (id, o) in &self.0 {
            let other = self.0.get(&o.request.peer);
            let mutual = other.is_some_and(|b| {
                b.request.peer == *id && b.request.kind == o.request.kind && b.start == o.start
            });
            if !mutual && (o.start.is_some() || other.is_some()) {
                remove.push(id.clone());
            } else if mutual && o.start.is_none() {
                paired.push(id.clone());
            }
        }
        for id in remove {
            self.0.remove(&id);
        }
        for id in paired {
            if let Some(o) = self.0.get_mut(&id) {
                o.start = Some(tick);
            }
        }
    }

    pub(super) fn frame(&self, id: &str, tick: u64) -> Option<Frame<'_>> {
        let o = self.0.get(id)?;
        Some(Frame {
            peer: &o.request.peer,
            kind: o.request.kind,
            progress: o.start.map(|start| {
                (tick.saturating_sub(start) as f32 / duration(o.request.kind) as f32).min(1.0)
            }),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pair() -> (Hub, PhysicsWorld) {
        let mut h = Hub::default();
        let mut w = PhysicsWorld::new();
        w.colliders.insert(
            ColliderBuilder::cuboid(4., 0.2, 4.)
                .translation(Vector::new(0., -0.2, 0.))
                .build(),
        );
        w.query_pipeline.update(&w.colliders);
        h.place_test_walker("a", [0., 0.016, 0.], true);
        h.place_test_walker("b", [0., 0.016, 0.82], true);
        h.walkers.get_mut("b").unwrap().yaw = std::f32::consts::PI;
        (h, w)
    }
    fn send(h: &mut Hub, id: &str, peer: &str, kind: Kind, tick: u64) {
        h.input(
            id,
            Motion {
                greeting: Some(Request {
                    peer: peer.into(),
                    kind,
                }),
                ..Motion::default()
            },
            tick,
        );
    }
    fn step(h: &mut Hub, w: &PhysicsWorld, t: u64) {
        for id in ["a", "b"] {
            h.input(id, Motion::default(), t);
        }
        h.step(w, t);
    }
    #[test]
    fn reciprocal_request_runs_once_and_never_moves_players() {
        for kind in [Kind::Handshake, Kind::HighFive, Kind::FistBump] {
            let (mut h, w) = pair();
            send(&mut h, "a", "b", kind, 1);
            step(&mut h, &w, 1);
            assert!(h.greetings.frame("a", 1).unwrap().progress.is_none());
            assert!(h.greetings.frame("b", 1).is_none());
            send(
                &mut h,
                "b",
                "a",
                if kind == Kind::Handshake {
                    Kind::HighFive
                } else {
                    Kind::Handshake
                },
                2,
            );
            step(&mut h, &w, 2);
            assert!(h.greetings.frame("a", 2).unwrap().progress.is_none());
            send(&mut h, "b", "a", kind, 3);
            for t in 3..3 + duration(kind) {
                step(&mut h, &w, t);
                let a = h.greetings.frame("a", t).unwrap();
                let b = h.greetings.frame("b", t).unwrap();
                assert_eq!(a.progress, b.progress);
                assert_eq!(a.progress, Some((t - 3) as f32 / duration(kind) as f32));
                assert!((h.walkers["b"].feet.z - 0.82).abs() < 0.001);
                assert!(h.walkers["a"].feet.z.abs() < 0.001);
            }
            step(&mut h, &w, 3 + duration(kind));
            assert!(h.greetings.0.is_empty());
        }
    }
    #[test]
    fn separation_walls_turns_and_cancellation_stop_both_sides() {
        for kind in [Kind::HighFive, Kind::FistBump] {
            for case in 0..8 {
                let (mut h, mut w) = pair();
                send(&mut h, "a", "b", kind, 1);
                send(&mut h, "b", "a", kind, 1);
                step(&mut h, &w, 1);
                assert_eq!(h.greetings.0.len(), 2);
                match case {
                    0 => h.walkers.get_mut("b").unwrap().feet.z = 1.25,
                    1 => h.walkers.get_mut("a").unwrap().yaw = 1.6,
                    2 => h.suspend("b"),
                    3 => send(&mut h, "a", "b", Kind::Cancel, 2),
                    4 => {
                        w.colliders.insert(
                            ColliderBuilder::cuboid(1., 0.05, 0.01)
                                .translation(Vector::new(0., 1.2, 0.41))
                                .build(),
                        );
                        w.query_pipeline.update(&w.colliders);
                    }
                    5 => h.input(
                        "a",
                        Motion {
                            x: 1.,
                            ..Motion::default()
                        },
                        2,
                    ),
                    6 => h.walkers.get_mut("b").unwrap().feet.y = 0.8,
                    _ => h.remove("b"),
                }
                h.step(&w, 2);
                assert!(h.greetings.0.is_empty(), "case {case}");
            }
        }
    }
    #[test]
    fn stale_and_unanswered_requests_expire_and_cannot_name_contact_points() {
        let (mut h, w) = pair();
        assert!(serde_json::from_str::<Motion>(
            r#"{"x":0,"z":0,"greeting":{"peer":"b","kind":"handshake","feet":[1,2,3]}}"#
        )
        .is_err());
        send(&mut h, "a", "a", Kind::Handshake, 1);
        assert!(h.greetings.0.is_empty());
        send(&mut h, "a", "b", Kind::Handshake, 1);
        for t in 1..=OFFER_TICKS + 1 {
            step(&mut h, &w, t);
        }
        assert!(h.greetings.0.is_empty());
        send(&mut h, "a", "b", Kind::Handshake, 300);
        step(&mut h, &w, 300);
        h.step(&w, 300 + INPUT_TICKS + 1);
        assert!(h.greetings.0.is_empty());
    }
}
