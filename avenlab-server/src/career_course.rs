use crate::career_jobs::Activity;
use crate::physics::{PhysicsWorld, SIMULATION_HZ};
use crate::world::authored_layout::LayoutObject;
use rapier3d::prelude::*;
use serde::Deserialize;
use serde_json::{Value, json};
use std::collections::HashMap;
use std::sync::LazyLock;

#[derive(Deserialize)]
struct Layout {
    revision: u32,
    apron: LayoutObject,
    grid: [[f32; 2]; 2],
    checkpoints: Vec<[f32; 2]>,
    return_anchor: String,
    return_slots: [[f32; 2]; 2],
}

static LAYOUT: LazyLock<Layout> = LazyLock::new(|| {
    serde_json::from_str(include_str!("assets/staging-career-course.json"))
        .expect("valid club course")
});
const GATE_RADIUS: f32 = 6.5;
const LAYOUT_KEY: &str = "staging_career_course_revision";

pub(crate) fn needs_install(document: &Value) -> bool {
    document[LAYOUT_KEY].as_u64().unwrap_or(0) < u64::from(LAYOUT.revision)
}

pub(crate) fn install(document: &mut Value) -> Result<(), String> {
    let objects = document
        .pointer_mut("/authored_layout/objects")
        .and_then(Value::as_array_mut)
        .ok_or("The marina world has no authored layout.")?;
    if !objects
        .iter()
        .any(|row| row["id"].as_str() == Some(&LAYOUT.apron.id))
    {
        objects.push(json!(LAYOUT.apron));
    }
    document[LAYOUT_KEY] = json!(LAYOUT.revision);
    Ok(())
}

#[derive(Clone)]
pub(crate) struct Course {
    frame: Isometry<Real>,
    half: [f32; 2],
    pub gates: Vec<[f32; 3]>,
    pub grid: [[f32; 3]; 2],
    pub yaw: f32,
}

impl Course {
    pub fn resolve(physics: &PhysicsWorld) -> Option<Self> {
        let layout = physics.active_map_definition()?.authored_layout.as_ref()?;
        let anchor = layout
            .objects
            .iter()
            .find(|object| object.id == LAYOUT.apron.id && object.solid)?;
        let yaw = anchor.yaw.to_radians();
        let surface = anchor.position[1] + anchor.size[1];
        let frame = Isometry::new(
            vector![anchor.position[0], surface, anchor.position[2]],
            Vector::y() * yaw,
        );
        let half = [anchor.size[0] / 2., anchor.size[2] / 2.];
        let inside =
            |[x, z]: [f32; 2]| x.abs() + GATE_RADIUS < half[0] && z.abs() + GATE_RADIUS < half[1];
        if LAYOUT.checkpoints.len() < 4
            || !LAYOUT
                .checkpoints
                .iter()
                .chain(&LAYOUT.grid)
                .copied()
                .all(inside)
        {
            return None;
        }
        let transform = |[x, z]: [f32; 2]| {
            let p = frame * point![x, 0., z];
            [p.x, p.y, p.z]
        };
        Some(Self {
            frame,
            half,
            gates: LAYOUT.checkpoints.iter().copied().map(transform).collect(),
            grid: LAYOUT.grid.map(transform),
            yaw: yaw + std::f32::consts::FRAC_PI_2,
        })
    }

    pub fn contains(&self, point: Point<Real>) -> bool {
        let p = self.frame.inverse_transform_point(&point);
        p.x.abs() < self.half[0] && p.z.abs() < self.half[1] && (0.1..3.).contains(&p.y)
    }

    pub fn return_slots(physics: &PhysicsWorld) -> Option<([[f32; 3]; 2], f32)> {
        let layout = physics.active_map_definition()?.authored_layout.as_ref()?;
        let anchor = layout
            .objects
            .iter()
            .find(|object| object.id == LAYOUT.return_anchor)?;
        // Offsets bind the return slots to the existing road placement so map
        // revisions can move both the test site and the exit independently.
        let [x, y, z] = anchor.position;
        let yaw = anchor.yaw.to_radians();
        let frame = Isometry::new(vector![x, y + anchor.size[1], z], Vector::y() * yaw);
        let slots = LAYOUT.return_slots.map(|[x, z]| {
            let p = frame * point![x, 0., z];
            [p.x, p.y, p.z]
        });
        Some((slots, yaw + std::f32::consts::PI))
    }
}

#[derive(Clone)]
pub(crate) struct Owner {
    pub profile: String,
    pub career: String,
}

#[derive(Clone)]
pub(crate) struct Finish {
    pub id: String,
    pub owner: Owner,
    pub activity: Activity,
    pub lap_ms: Option<u32>,
    pub day: u64,
}

pub(crate) struct Trial {
    pub id: String,
    pub owner: Owner,
    pub activity: Activity,
    pub course: Course,
    pub body: RigidBodyHandle,
    pub vehicle: String,
    gate: usize,
    started: Option<u64>,
    phase: Phase,
    sample_kph: Option<u32>,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Phase {
    Driving,
    Diagnose,
    Verify,
    Invalid,
    Settling,
}

pub(crate) enum Event {
    NoChange,
    Update,
    Finish(Finish),
}

impl Trial {
    pub fn new(
        id: String,
        owner: Owner,
        activity: Activity,
        course: Course,
        body: RigidBodyHandle,
        vehicle: String,
    ) -> Self {
        Self {
            id,
            owner,
            activity,
            course,
            body,
            vehicle,
            gate: 0,
            started: None,
            phase: Phase::Driving,
            sample_kph: None,
        }
    }

    pub fn check_fix(&self, choice: &str) -> Result<(), &'static str> {
        if self.phase != Phase::Diagnose {
            return Err("Complete the first diagnostic lap.");
        }
        if choice != "filter-spikes" {
            return Err("Recheck the log. Only the rough section showed a brief spike.");
        }
        Ok(())
    }

    pub fn verify_fix(&mut self) {
        self.phase = Phase::Verify;
        self.gate = 0;
        self.started = None;
    }

    pub fn settling(&self) -> bool {
        self.phase == Phase::Settling
    }

    pub fn view(&self, world: usize) -> Value {
        let (phase, target) = match self.phase {
            Phase::Driving => ("driving", self.course.gates.get(self.gate)),
            Phase::Verify => ("verify", self.course.gates.get(self.gate)),
            Phase::Diagnose => ("diagnose", None),
            Phase::Invalid => ("retry", None),
            Phase::Settling => ("settling", None),
        };
        json!({"world_id":world, "id":self.id, "activity":self.activity, "phase":phase,
            "checkpoint": self.gate, "checkpoints": self.course.gates.len(), "target":target,
            "sample_kph":self.sample_kph, "gates":self.course.gates})
    }

    pub fn tick(&mut self, point: Point<Real>, speed: f32, grounded: bool, tick: u64) -> Event {
        if !matches!(self.phase, Phase::Driving | Phase::Verify) {
            return Event::NoChange;
        }
        if !self.course.contains(point) && self.started.is_some() {
            self.phase = Phase::Invalid;
            return Event::Update;
        }
        if !grounded || speed < 1. || !self.course.contains(point) {
            return Event::NoChange;
        }
        let target = self.course.gates[self.gate];
        if (target[0] - point.x).hypot(target[2] - point.z) > GATE_RADIUS {
            return Event::NoChange;
        }
        let start = *self.started.get_or_insert(tick);
        if self.activity == Activity::Diagnostic && self.gate == 2 && self.phase == Phase::Driving {
            self.sample_kph = Some((speed * 3.6).round() as u32);
        }
        self.gate += 1;
        if self.gate < self.course.gates.len() {
            return Event::Update;
        }
        let elapsed = (tick.saturating_sub(start) as f64 * 1000. / SIMULATION_HZ).round() as u32;
        if elapsed < 7_000 {
            self.phase = Phase::Invalid;
            return Event::Update;
        }
        if self.activity == Activity::Diagnostic && self.phase == Phase::Driving {
            self.phase = Phase::Diagnose;
            return Event::Update;
        }
        self.phase = Phase::Settling;
        Event::Finish(Finish {
            id: self.id.clone(),
            owner: self.owner.clone(),
            activity: self.activity,
            lap_ms: (self.activity != Activity::Diagnostic).then_some(elapsed),
            day: crate::social::model::timestamp() / crate::career_jobs::DAY_SECONDS,
        })
    }

    pub fn invalidate(&mut self) -> bool {
        if matches!(self.phase, Phase::Invalid | Phase::Settling) {
            return false;
        }
        self.phase = Phase::Invalid;
        true
    }
}

#[derive(Default)]
pub(crate) struct Club {
    pub trials: HashMap<String, Trial>,
    pub pending: Vec<Finish>,
}

impl Club {
    pub fn packet(&self, player: &str, world: usize) -> String {
        json!({"type":"career_trial", "world_id":world,
            "trial":self.trials.get(player).map(|trial| trial.view(world))})
        .to_string()
    }
}
