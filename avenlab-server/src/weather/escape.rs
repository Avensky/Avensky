//! An opt-in driving objective for one audited route. Generic tornado
//! admission still owns the entire exclusion sweep and both spawn checks.
use super::{CYCLE, episode::{Clock, Event}};
use crate::physics::PhysicsWorld;
use rapier3d::prelude::*;
use serde::Serialize;

pub(crate) const STRIP: &str = "university-storm-sand";
pub(crate) const CENTER: [f32; 3] = [644.79842, 31.05898, -477.08859];
const YAW: f32 = 1.288214;
const ROAD: f32 = 15.8;
const HALF: f32 = 35.;
const GATE: f32 = 39.;

#[derive(Clone, Copy, Debug, Serialize)]
pub struct Escape {
    pub from: [f32; 2],
    pub to: [f32; 2],
    pub gates: [[f32; 3]; 2],
    pub radius: f32,
}

pub(crate) fn point(u: f32, v: f32) -> [f32; 2] {
    let (s, c) = YAW.to_radians().sin_cos();
    [CENTER[0] + u*c + v*s, CENTER[2] - u*s + v*c]
}

fn local(p: &Vector<f32>) -> (f32, f32) {
    let (s, c) = YAW.to_radians().sin_cos();
    let (x, z) = (p.x - CENTER[0], p.z - CENTER[2]);
    (x*c - z*s, x*s + z*c)
}

fn road_height(u: f32) -> f32 {
    // Installed two-piece camber-free profile. Recheck the actual deck at
    // admission. The same grade is then used for the two gate checks.
    if u < 15.72 { CENTER[1] + u * 0.006959 }
    else { 31.257027 + (u - GATE) * 0.003805 }
}

fn clear(w: &PhysicsWorld, u: f32, v: f32, y: f32, half_width: f32, half_depth: f32) -> bool {
    let [x, z] = point(u, v);
    let pose = Isometry::from_parts(vector![x, y + 1.67, z].into(),
        Rotation::from_axis_angle(&Vector::y_axis(), YAW.to_radians()));
    w.query_pipeline.intersection_with_shape(&w.bodies, &w.colliders, &pose,
        &*SharedShape::cuboid(half_width, 1.60, half_depth),
        QueryFilter::only_fixed().exclude_sensors()).is_none()
}

fn supported(w: &PhysicsWorld, u: f32, v: f32, y: f32, names: &[&str]) -> bool {
    let [x, z] = point(u, v);
    let ray = Ray::new(point![x, y + 0.12, z], -Vector::y());
    let Some((hit, distance)) = w.query_pipeline.cast_ray(&w.bodies, &w.colliders, &ray, 0.24,
        true, QueryFilter::only_fixed().exclude_sensors()) else { return false };
    let Some(parent) = w.colliders[hit].parent() else { return false };
    let Some(index) = (w.bodies[parent].user_data as usize).checked_sub(1) else { return false };
    (distance - 0.12).abs() <= 0.045 && w.active_map_definition()
        .and_then(|m| m.authored_layout.as_ref()).and_then(|l| l.objects.get(index))
        .is_some_and(|o| names.contains(&o.id.as_str()))
}

impl Escape {
    pub(crate) fn admit(w: &PhysicsWorld) -> Option<Self> {
        let map = w.active_map_definition()?;
        let route = map.tornado_route?;
        let layout = map.authored_layout.as_ref()?;
        if map.map_id != "binational_practice" || layout.tornado_route.as_ref()?.object_id != STRIP
            || (route.y - CENTER[1]).abs() > 0.01 { return None; }
        let strip = layout.objects.iter().find(|o| o.id == STRIP)?;
        if strip.piece != "terrain-sand" || (strip.size[2] - 20.82).abs() > 0.01 { return None; }
        let west = if route.from[0] < route.to[0] { route.from } else { route.to };
        let east = if route.from[0] < route.to[0] { route.to } else { route.from };
        for (actual, u) in [(west, -HALF), (east, HALF)] {
            let [x,z] = point(u, 0.);
            if (actual[0] - x).hypot(actual[1] - z) > 0.01 { return None; }
        }
        // The solid strip has a raised perimeter. Only the flush middle seam
        // is an approach. Require positive deck evidence along both lanes.
        let roads = ["bin-mid-city-4", "bin-mid-city-5"];
        for id in roads {
            let road = layout.objects.iter().find(|o| o.id == id)?;
            if road.piece != "excavated-road" || !road.solid ||
                road.destruction.as_ref().is_some_and(|d| d.enabled) { return None; }
        }
        for i in -21..=21 {
            let u = (i * 2) as f32;
            let y = road_height(u);
            for v in [ROAD - 3.8, ROAD, ROAD + 3.8] {
                if !supported(w, u, v, y, &roads) { return None; }
            }
            if !clear(w, u, ROAD, y, 1.05, 4.9) { return None; }
        }
        // A narrow curb can sit between the swept strip and the lane even
        // when the two supporting surfaces pass the vertical ray checks.
        if !clear(w, 0., 10.45, CENTER[1], 3.1, 1.) { return None; }
        for u in [-3., 0., 3.] {
            if !supported(w, u, 10.3, CENTER[1], &[STRIP])
                || !supported(w, u, 10.5, CENTER[1], &roads) { return None; }
        }
        // Reject an isolated raised pad. The three graded shoulders must
        // support a wheel on the other side of the sand edge.
        for u in [-40., 0., 40.] {
            if !supported(w, u, -10.6, CENTER[1] - 0.033, &["university-bank-north"]) { return None; }
        }
        for (u, name) in [(-45.2, "university-bank-west"), (45.2, "university-bank-east")] {
            for v in [-9., 0., 9.] {
                if !supported(w, u, v, CENTER[1] - 0.034, &[name]) { return None; }
            }
        }
        let gates = [-GATE, GATE].map(|u| {
            let [x, z] = point(u, ROAD);
            [x, road_height(u), z]
        });
        Some(Self { from: route.from, to: route.to, gates, radius: CYCLE.tornado.radius })
    }

    pub(crate) fn event(self, clock: &Clock, seconds: f64, ordinal: f64, period: f64, clear: f64) -> Option<Event> {
        let t = &CYCLE.tornado;
        let starts_at = ordinal * period + t.start_seconds;
        let touch = starts_at + t.lead_seconds;
        let lift = touch + t.crossing_seconds;
        let gone = lift + t.lift_seconds;
        let ends_at = gone + clear;
        if seconds < starts_at || seconds >= ends_at { return None; }
        let (phase, phase_ends_at) = if seconds < touch { ("warning", touch) }
            else if seconds < lift { ("crossing", lift) }
            else if seconds < gone { ("lifting", gone) }
            else { ("all_clear", ends_at) };
        Some(Event {
            world_id: clock.world_id, map_revision: clock.map_revision.clone(),
            event_id: format!("tornado-{STRIP}-{}-{}", clock.epoch, ordinal as u64),
            route_id: STRIP, kind: "tornado", anchor: CENTER, phase,
            starts_at, registration_ends_at: touch, phase_ends_at, ends_at,
            refuge: None, escape: Some(self),
        })
    }

    pub(crate) fn may_start(self, p: &Vector<f32>) -> bool {
        let (u, v) = local(p);
        u.abs() <= 32. && (-9.5..=20.5).contains(&v)
            && (0.05..=1.9).contains(&(p.y - if v > 10.4 { road_height(u) } else { CENTER[1] }))
    }

    pub(crate) fn through_gate(self, body: &RigidBody) -> bool {
        let p = body.translation();
        let (u, v) = local(p);
        let (s, c) = YAW.to_radians().sin_cos();
        let speed = body.linvel().x * c - body.linvel().z * s;
        (u.abs() - GATE).abs() <= 3. && (v - ROAD).abs() < 4.6
            && (0.05..=1.9).contains(&(p.y - road_height(u)))
            && speed * u.signum() >= 1. && (body.rotation() * Vector::y()).y > 0.85
    }

    pub(crate) fn in_sweep(self, p: &Vector<f32>) -> bool {
        let (u, v) = local(p);
        (p.y - CENTER[1]).abs() < 4. && (u.abs() - HALF).max(0.).hypot(v) < self.radius
    }
}
