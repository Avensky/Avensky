//! Free Drive practice freight. The yard's loose crates stay in the yard.
//! The pickup's latch is the only clock. Neither mass changes until it finishes.
use super::work_equipment::{DEPLOY, Equipment, GRIP, RESET, RETURN};
use crate::physics::construction::{FORK_X, FORK_Y, FORK_Z, fork_height};
use crate::physics::{PhysicsWorld, SIMULATION_DT};
use crate::server::freight::refresh_mass;
use crate::vehicle_state::Vehicle;
use rapier3d::prelude::*;

const ACCEPT: u16 = 1 << 9; // J, the existing stick-out command
const HEIGHT: f32 = 1.105;
const CARRY: f32 = 0.10;
const BED_Y: f32 = 1.175 - 1.499435;
const HANDOFF_Z: f32 = -3.54;

#[derive(Clone, Copy, Debug, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum Hint {
    Idle,
    Align,
    Approach,
    BackUp,
    Park,
    Open,
    Raise,
    Level,
    Blocked,
    Empty,
    Full,
    ToBed,
    ToForks,
    Moving,
    Release,
}

pub(crate) type ForkView = (u8, bool, Hint);

#[derive(Clone, Copy, Debug)]
pub(crate) struct Forks {
    lift: f32,
    pub(crate) loaded: bool,
    peer: Option<RigidBodyHandle>,
    armed: bool,
    hint: Hint,
}

impl Default for Forks {
    fn default() -> Self {
        Self {
            lift: CARRY,
            loaded: false,
            peer: None,
            armed: false,
            hint: Hint::Idle,
        }
    }
}

impl Forks {
    pub(super) fn interrupt(&mut self) {
        self.peer = None;
        self.armed = false;
        self.hint = Hint::Idle;
    }

    pub(crate) fn center(self, y: f32) -> [f32; 3] {
        [FORK_X, FORK_Y - 0.07 + self.lift + y, FORK_Z]
    }

    fn reading(self) -> ForkView {
        (
            (self.lift / HEIGHT * 255.).round() as u8,
            self.loaded,
            self.hint,
        )
    }
}

pub(crate) fn view(world: &PhysicsWorld, car: &Vehicle, pickup: bool) -> Option<ForkView> {
    if let Some(forks) = car.forks {
        return Some(forks.reading());
    }
    if !pickup {
        return None;
    }
    world
        .vehicles
        .values()
        .filter_map(|v| v.forks)
        .find(|f| f.peer == Some(car.body))
        .map(Forks::reading)
}

#[derive(Clone, Copy)]
pub(super) struct Driver<'a> {
    pub id: &'a str,
    pub mask: Option<u16>,
    pub parked: bool,
    pub supported: bool,
    pub ready: bool,
}

fn hold(car: &mut Vehicle) {
    car.throttle = 0.;
    car.brake = 1.;
}

pub(super) fn step_tool(
    world: &mut PhysicsWorld,
    driver: Driver,
    tool: &mut Equipment,
    pickup: bool,
) {
    let car = world.vehicles.get_mut(driver.id).unwrap();
    if car.bed_load.assisted {
        car.bed_load.cancel();
    }
    let changed = pickup
        && car
            .bed_load
            .advance(driver.mask, driver.ready && tool.pose() == 255);
    if car.bed_load.moving()
        || tool.advance(driver.mask, driver.parked, driver.supported, car.throttle)
    {
        hold(car);
    }
    if changed {
        refresh_mass(world, driver.id);
    }
}

fn dock(world: &PhysicsWorld, op: Driver, truck: Driver, tool: &Equipment, forks: &Forks) -> Hint {
    let lift = &world.vehicles[op.id];
    let car = &world.vehicles[truck.id];
    let (Some(a), Some(b)) = (world.bodies.get(lift.body), world.bodies.get(car.body)) else {
        return Hint::Idle;
    };
    let rel = b.position().inverse() * a.position();
    if rel.translation.z > -2. || rel.translation.vector.norm() > 9. {
        return Hint::Idle;
    }
    let socket = rel * point![FORK_X, FORK_Y + forks.lift, FORK_Z];
    if (rel.rotation * Vector::z()).z < 0.996
        || (rel.rotation * Vector::y()).y < 0.99
        || socket.x.abs() > 0.10
    {
        return Hint::Align;
    }
    if socket.z < HANDOFF_Z - 0.16 {
        return Hint::Approach;
    }
    if socket.z > HANDOFF_Z + 0.16 {
        return Hint::BackUp;
    }
    if !op.ready || !truck.ready || op.mask.is_none() || truck.mask.is_none() {
        return Hint::Park;
    }
    if tool.pose() != 255 {
        return Hint::Open;
    }
    if forks.lift < HEIGHT - 0.01 {
        return Hint::Raise;
    }
    if (socket.y - BED_Y).abs() > 0.12 {
        return Hint::Level;
    }
    if forks.loaded == car.bed_load.secured() {
        return if forks.loaded {
            Hint::Full
        } else {
            Hint::Empty
        };
    }
    // Sweep the pump skid from its fork socket across the open gate to the bed.
    let keep = |_: ColliderHandle, collider: &Collider| collider.parent() != Some(lift.body);
    let filter = QueryFilter::default()
        .exclude_rigid_body(car.body)
        .exclude_sensors()
        .predicate(&keep);
    let pose = b.position() * Isometry::translation(0., 0.045, -2.68);
    if world
        .query_pipeline
        .intersection_with_shape(
            &world.bodies,
            &world.colliders,
            &pose,
            &Cuboid::new(vector![0.61, 0.49, 1.40]),
            filter,
        )
        .is_some()
    {
        return Hint::Blocked;
    }
    if forks.loaded {
        Hint::ToBed
    } else {
        Hint::ToForks
    }
}

pub(super) fn step(
    world: &mut PhysicsWorld,
    operator: Option<Driver>,
    receiver: Option<(Driver, &mut Equipment)>,
) {
    let Some(op) = operator else {
        if let Some((mut truck, tool)) = receiver {
            if world
                .vehicles
                .values()
                .any(|c| c.forks.is_some_and(|f| f.loaded))
            {
                truck.mask = truck.mask.map(|m| m & !GRIP);
            }
            step_tool(world, truck, tool, true);
        }
        return;
    };
    let mut forks = world.vehicles[op.id].forks.unwrap();
    let old_height = forks.lift;
    if op.ready
        && let Some(mask) = op.mask
        && mask & (GRIP | RESET) == 0
    {
        forks.lift = fork_height(forks.lift, mask, SIMULATION_DT).clamp(CARRY, HEIGHT);
    }
    let mut moved = false;
    if let Some((mut truck, tool)) = receiver {
        let body = world.vehicles[truck.id].body;
        let bed = world.vehicles[truck.id].bed_load;
        let mut hint = dock(world, op, truck, tool, &forks);
        let same = forks.peer == Some(body);
        forks.peer = (hint != Hint::Idle || forks.loaded).then_some(body);
        let hands = op.mask.unwrap_or_default();
        let cab = truck.mask.unwrap_or_default();
        let ready = matches!(hint, Hint::ToBed | Hint::ToForks)
            && (!bed.moving() || bed.assisted)
            && (hands | cab) & (DEPLOY | RETURN | RESET) == 0
            && cab & GRIP == 0;
        let both = hands & GRIP != 0 && cab & ACCEPT != 0;
        if !same || !ready || (bed.assisted && !both) {
            forks.armed = false;
        }
        if ready && hands & GRIP == 0 && cab & ACCEPT == 0 {
            forks.armed = true;
        }
        if ready && forks.armed && both {
            let car = world.vehicles.get_mut(truck.id).unwrap();
            if !bed.assisted {
                car.bed_load.advance(Some(0), true);
            }
            moved = car.bed_load.advance(Some(GRIP), true);
            car.bed_load.assisted = !moved;
            hold(car);
            hold(world.vehicles.get_mut(op.id).unwrap());
            if moved {
                forks.loaded = !forks.loaded;
                forks.armed = false;
                hint = Hint::Release;
                refresh_mass(world, truck.id);
            } else {
                hint = Hint::Moving;
            }
        } else {
            if ready && !forks.armed {
                hint = Hint::Release;
            }
            // A held solo shortcut cannot mint another pump on the empty truck.
            if forks.loaded || cab & ACCEPT != 0 || bed.assisted
                || (!bed.moving() && matches!(hint, Hint::ToForks | Hint::ToBed)) {
                truck.mask = truck.mask.map(|m| m & !GRIP);
            }
            step_tool(world, truck, tool, true);
            if world.vehicles[truck.id].bed_load.moving() {
                hint = Hint::Idle;
            } else if matches!(hint, Hint::ToBed | Hint::ToForks) && tool.pose() != 255 {
                hint = Hint::Open;
            }
        }
        forks.hint = hint;
    } else {
        forks.interrupt();
    }
    world.vehicles.get_mut(op.id).unwrap().forks = Some(forks);
    if moved || (forks.loaded && forks.lift != old_height) {
        refresh_mass(world, op.id);
    }
}
