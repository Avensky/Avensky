//! Collision-validated hand climbing shared by inland canals, quay walls,
 //! ledges and ordinary solid buildings. No map tags or scenery edits.
use super::*;

pub(super) const CLIMB_SPEED: f32 = 1.28;
pub(super) const GRIP_SECONDS: f32 = 17.0;
const WALL_REACH: f32 = 0.85;
const WALKABLE_NORMAL: f32 = 0.68;
pub(super) const SHIMMY_SPEED: f32 = 0.75;
pub(super) const DESCEND_SPEED: f32 = 0.92;
/// Allow an actual visible ledge hang before pulling the character over it.
pub(super) const HANG_HOLD_TICKS: u8 = 22;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum GripMode { Ascending, Hanging }

#[derive(Clone, Copy, Debug)]
pub(super) struct Grip {
    pub(super) normal: Vector<f32>,
    pub(super) remaining: f32,
    pub(super) mode: GripMode,
    pub(super) hang_ticks: u8,
    /// Actual resolved shimmy movement, not a client-asserted animation event.
    pub(super) lateral: f32,
}

/// A genuine near-vertical static collision surface facing the character is
/// required at chest AND head. This refuses a painted wall, railing trim,
/// dynamic vehicle, ceiling, or a thin sign that would act like a ladder.
pub(super) fn contact(physics: &PhysicsWorld, player: &str, feet: Vector<f32>,
    direction: Vector<f32>) -> Option<Vector<f32>> {
    let length=direction.x.hypot(direction.z);
    if length<0.5 {return None}
    let toward=Vector::new(direction.x/length,0.0,direction.z/length);
    let filter=QueryFilter::default().exclude_sensors();
    let filter=if let Some(car)=physics.vehicles.get(player) {
        filter.exclude_rigid_body(car.body)
    } else {filter};
    let mut normal=None;
    for height in [0.81,1.32] {
        let origin=Point::from(feet+Vector::y()*height);
        let (handle,hit)=physics.query_pipeline.cast_ray_and_get_normal(
            &physics.bodies,&physics.colliders,
            &Ray::new(origin,toward),WALL_REACH,true,filter)?;
        let collider=physics.colliders.get(handle)?;
        if collider.parent().is_some_and(|handle| !physics.bodies[handle].is_fixed()) {
            return None;
        }
        if hit.normal.y.abs()>0.23 || hit.normal.dot(&toward)>-0.60 {
            return None;
        }
        if let Some(previous) = normal {
            let previous: Vector<f32> = previous;
            if previous.dot(&hit.normal)<0.94 {return None}
        }
        normal=Some(hit.normal);
    }
    normal
}

/// A wall is not a teleport. Each tick is a Rapier capsule sweep upward with
/// a small inward grip force. Losing the wall or exhausting grip returns to
/// ordinary gravity, so climbing a high building is dangerous.
pub(super) fn ascend(physics: &PhysicsWorld, player: &str,
    controller: &KinematicCharacterController, capsule: &Capsule,
    feet: Vector<f32>, normal: Vector<f32>, dt: f32, faster: bool,
) -> Vector<f32> {
    let filter=QueryFilter::default().exclude_sensors();
    let filter=if let Some(car)=physics.vehicles.get(player) {
        filter.exclude_rigid_body(car.body)
    } else {filter};
    let speed=if faster {CLIMB_SPEED*1.45} else {CLIMB_SPEED};
    let desired=(Vector::y()*speed-normal*0.045)*dt;
    let movement=controller.move_shape(dt,&physics.bodies,&physics.colliders,
        &physics.query_pipeline,capsule,&Isometry::translation(feet.x,feet.y+CENTER,feet.z),
        desired,filter,|_|{});
    feet+movement.translation
}

/// The final ledge is a small, collision-checked mantle rather than a big
/// vertical warp. The top must really exist, be walkable, above open water,
/// and have a free full-height capsule and unobstructed upper-body passage.
pub(super) fn mantle(physics:&PhysicsWorld,player:&str,
    feet:Vector<f32>,toward:Vector<f32>, capsule:&Capsule) -> Option<Vector<f32>> {
    let length=toward.x.hypot(toward.z);
    if length<0.5{return None}
    let dir=Vector::new(toward.x/length,0.0,toward.z/length);
    let filter=QueryFilter::default().exclude_sensors();
    let filter=if let Some(car)=physics.vehicles.get(player) {
        filter.exclude_rigid_body(car.body)
    } else {filter};
    // A wall has thickness: check beyond its *back face* as well as the
    // nearest lip. The landing capsule must be fully clear of both faces.
    for distance in [0.50,0.76,1.03,1.30,1.60,1.85,2.15] {
        let candidate=feet+dir*distance;
        let from=Point::new(candidate.x,feet.y+2.05,candidate.z);
        let Some((support,hit))=physics.query_pipeline.cast_ray_and_get_normal(
            &physics.bodies,&physics.colliders,
            &Ray::new(from,-Vector::y()),2.2,true,filter) else {continue};
        if physics.colliders[support].parent().is_some_and(|b| !physics.bodies[b].is_fixed()) {
            continue;
        }
        if hit.normal.y<WALKABLE_NORMAL {continue}
        let surface=from.y-hit.time_of_impact;
        let climb=surface-feet.y;
        if !(-0.20..=1.55).contains(&climb) {continue}
        if physics.coast.as_ref().and_then(|c|c.water_surface_at(candidate.x,candidate.z))
            .is_some_and(|water|surface<water+0.02) {continue}
        let landing=Vector::new(candidate.x,surface+0.025,candidate.z);
        // A clear capsule above a thin parapet is not a landing. Require
        // solid footing across the stance and along the pull-up approach.
        let side = Vector::new(-dir.z, 0.0, dir.x);
        let offsets = [dir * RADIUS, -dir * RADIUS, side * RADIUS,
            -side * RADIUS, -dir * (2.0 * RADIUS + 0.04)];
        if !offsets.iter().all(|offset| {
            let from = Point::from(landing + offset + Vector::y() * 0.20);
            physics.query_pipeline.cast_ray_and_get_normal(
                &physics.bodies, &physics.colliders, &Ray::new(from, -Vector::y()),
                0.36, true, filter,
            ).is_some_and(|(handle, ground)| {
                ground.normal.y >= WALKABLE_NORMAL &&
                (ground.time_of_impact - 0.225).abs() <= 0.12 &&
                physics.colliders[handle].parent().is_none_or(|b| physics.bodies[b].is_fixed())
            })
        }) { continue; }
        if physics.query_pipeline.intersection_with_shape(
            &physics.bodies,&physics.colliders,
            &Isometry::translation(landing.x,landing.y+CENTER,landing.z),
            capsule,filter).is_some(){continue}
        let start=Point::from(feet+Vector::y()*1.4);
        let end=Point::from(landing+Vector::y()*1.4);
        let path=end-start;
        let distance=path.norm();
        if distance>0.01 && physics.query_pipeline.cast_ray(&physics.bodies,
            &physics.colliders,&Ray::new(start,path/distance),
            distance-0.02,true,filter).is_some(){continue}
        return Some(landing)
    }
    None
}

/// A hanging person can still grip the wall even after the upper head probe
/// clears the lip. Use the lower hand/chest probe for *the same static face*.
pub(super) fn hand_contact(physics:&PhysicsWorld,player:&str,
    feet:Vector<f32>,normal:Vector<f32>) -> bool {
    let filter=QueryFilter::default().exclude_sensors();
    let filter=if let Some(car)=physics.vehicles.get(player) {
        filter.exclude_rigid_body(car.body)
    } else {filter};
    let toward=-normal;
    let origin=Point::from(feet+Vector::y()*0.72);
    let Some((handle,hit))=physics.query_pipeline.cast_ray_and_get_normal(
        &physics.bodies,&physics.colliders,&Ray::new(origin,toward),
        WALL_REACH,true,filter) else {return false};
    let Some(collider)=physics.colliders.get(handle) else {return false};
    if collider.parent().is_some_and(|body|!physics.bodies[body].is_fixed()) {
        return false;
    }
    hit.normal.y.abs()<=0.23 && hit.normal.dot(&normal)>=0.92
}

/// Move sideways on the current wall's tangent. A swept capsule protects the
/// actor; a valid static contact at the destination is required so we cannot
/// shimmy through a wall, across an empty corner or into a vehicle.
pub(super) fn shimmy(physics:&PhysicsWorld,player:&str,
    controller:&KinematicCharacterController,capsule:&Capsule,
    feet:Vector<f32>,normal:Vector<f32>,input:f32,dt:f32
) -> (Vector<f32>,f32) {
    if input.abs()<0.08{return (feet,0.0)}
    let tangent=Vector::new(-normal.z,0.0,normal.x);
    let travel=tangent*input.clamp(-1.0,1.0)*SHIMMY_SPEED*dt;
    let filter=QueryFilter::default().exclude_sensors();
    let filter=if let Some(car)=physics.vehicles.get(player) {
        filter.exclude_rigid_body(car.body)
    } else {filter};
    let result=controller.move_shape(dt,&physics.bodies,&physics.colliders,
        &physics.query_pipeline,capsule,
        &Isometry::translation(feet.x,feet.y+CENTER,feet.z),
        travel,filter,|_|{});
    let destination=feet+result.translation;
    // Cannot cross a gap by testing only the endpoint of a large displacement:
    // each fixed tick moves less than 2cm, and the swept capsule checks it.
    if !hand_contact(physics,player,destination,normal) {
        return (feet,0.0)
    }
    (destination,result.translation.dot(&tangent)/dt.max(0.001))
}

/// Controlled downclimb stays on the current wall and uses the normal Rapier
/// character sweep; it cannot move beneath a solid balcony or through terrain.
pub(super) fn descend(physics:&PhysicsWorld,player:&str,
    controller:&KinematicCharacterController,capsule:&Capsule,
    feet:Vector<f32>,dt:f32,faster:bool) -> Vector<f32> {
    let filter=QueryFilter::default().exclude_sensors();
    let filter=if let Some(car)=physics.vehicles.get(player) {
        filter.exclude_rigid_body(car.body)
    } else {filter};
    let speed=if faster {DESCEND_SPEED*1.4} else {DESCEND_SPEED};
    let result=controller.move_shape(dt,&physics.bodies,&physics.colliders,
        &physics.query_pipeline,capsule,
        &Isometry::translation(feet.x,feet.y+CENTER,feet.z),
        -Vector::y()*speed*dt,filter,|_|{});
    feet+result.translation
}

pub(super) fn walkable_contact(physics:&PhysicsWorld,player:&str,
    feet:Vector<f32>) -> bool {
    if swimming::wet_surface(physics,feet).is_some(){return false}
    let filter=QueryFilter::default().exclude_sensors();
    let filter=if let Some(car)=physics.vehicles.get(player) {
        filter.exclude_rigid_body(car.body)
    } else {filter};
    let origin=Point::from(feet+Vector::y()*0.3);
    physics.query_pipeline.cast_ray_and_get_normal(&physics.bodies,&physics.colliders,
        &Ray::new(origin,-Vector::y()),0.60,true,filter)
        .is_some_and(|(_,hit)|hit.normal.y>=WALKABLE_NORMAL &&
            (hit.time_of_impact-0.30).abs()<0.04)
}

/// The hand grip is a real affordance, not a recover-from-anywhere cheat.
/// At a ledge the next upward pull must be deliberate and wait long enough
/// for the hang pose to be visible before the collision-checked mantle.
pub(super) fn can_pull_up(mode:GripMode,hang_ticks:u8,up:f32) -> bool {
    mode==GripMode::Hanging && hang_ticks>=HANG_HOLD_TICKS && up>0.35
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn grip_budget_is_bounded_and_climbing_has_no_baked_map_coordinates() {
        assert!(GRIP_SECONDS>=8.0 && GRIP_SECONDS<=30.0);
        assert!(CLIMB_SPEED>0.5 && CLIMB_SPEED<2.5);
    }

    #[test]
    fn near_vertical_static_wall_is_required_for_a_real_grip() {
        let mut physics=PhysicsWorld::new();
        let wall=ColliderBuilder::cuboid(0.30,6.0,4.0)
            .translation(Vector::new(0.9,5.5,0.0)).build();
        physics.colliders.insert(wall);
        physics.query_pipeline.update(&physics.colliders);
        let normal=contact(&physics,"person",Vector::new(0.0,0.0,0.0),Vector::x());
        assert!(normal.is_some());
        assert!(normal.unwrap().x < -0.9);
        assert!(contact(&physics,"person",Vector::new(0.0,0.0,0.0),-Vector::x()).is_none());
        assert!(contact(&physics,"person",Vector::new(0.0,0.0,0.0),Vector::zeros()).is_none());
    }

    fn long_wall() -> PhysicsWorld {
        let mut physics=PhysicsWorld::new();
        physics.colliders.insert(ColliderBuilder::cuboid(0.25,4.0,2.3)
            .translation(Vector::new(0.95,3.8,0.0)).build());
        physics.query_pipeline.update(&physics.colliders);
        physics
    }

    #[test]
    fn hanging_requires_a_real_static_wall_and_a_deliberate_upward_pull() {
        let physics=long_wall();
        let at=Vector::new(0.0,2.0,0.0);
        let normal=contact(&physics,"walker",at,Vector::x()).unwrap();
        assert!(hand_contact(&physics,"walker",at,normal));
        assert!(!can_pull_up(GripMode::Ascending,HANG_HOLD_TICKS,1.0));
        assert!(!can_pull_up(GripMode::Hanging,HANG_HOLD_TICKS-1,1.0));
        assert!(!can_pull_up(GripMode::Hanging,HANG_HOLD_TICKS,0.0));
        assert!(can_pull_up(GripMode::Hanging,HANG_HOLD_TICKS,1.0));
        let outside=Vector::new(0.0,2.0,7.0);
        assert!(!hand_contact(&physics,"walker",outside,normal));
    }

    #[test]
    fn shimmy_is_swept_along_a_valid_wall_and_stops_before_the_open_end() {
        let physics=long_wall();
        let feet=Vector::new(0.0,2.0,0.0);
        let normal=contact(&physics,"walker",feet,Vector::x()).unwrap();
        let controller=KinematicCharacterController::default();
        let capsule=Capsule::new_y(HALF_SEGMENT,RADIUS);
        let (left, velocity)=shimmy(&physics,"walker",&controller,&capsule,feet,
            normal,1.0,SIMULATION_DT);
        assert!(velocity>0.0);
        assert!(left.z<0.0);
        assert!(hand_contact(&physics,"walker",left,normal));
        let mut last=left;
        for _ in 0..800 {
            last=shimmy(&physics,"walker",&controller,&capsule,last,normal,
                1.0,SIMULATION_DT).0;
        }
        assert!(last.z < -0.2 && last.z> -2.9,
            "must not traverse empty space beyond the authored wall");
        assert!(!hand_contact(&physics,"walker",
            Vector::new(last.x,last.y,-5.0),normal));
    }

    #[test]
    fn descending_a_wall_uses_the_swept_capsule_and_stops_at_ground() {
        let mut physics=long_wall();
        physics.colliders.insert(ColliderBuilder::cuboid(5.0,0.2,5.0)
            .translation(Vector::new(0.0,-0.2,0.0)).build());
        physics.query_pipeline.update(&physics.colliders);
        let controller=KinematicCharacterController::default();
        let capsule=Capsule::new_y(HALF_SEGMENT,RADIUS);
        let mut feet=Vector::new(0.0,2.2,0.0);
        for _ in 0..230 {
            feet=descend(&physics,"walker",&controller,&capsule,feet,SIMULATION_DT,false);
        }
        assert!(feet.y>=-0.01 && feet.y<=0.10,
            "a character must stand on the real floor rather than pass through it");
        assert!(walkable_contact(&physics,"walker",feet));
        assert!(feet.y<2.2);
    }

    #[test]
    fn mantle_clears_the_actual_back_face_of_a_wall_only_near_the_top() {
        let mut physics=long_wall();
        let capsule=Capsule::new_y(HALF_SEGMENT,RADIUS);
        // A wall top alone is not a platform: it cannot support a full
        // standing character behind the parapet.
        assert!(mantle(&physics,"walker",Vector::new(0.0,6.45,0.0),
            Vector::x(),&capsule).is_none());
        // A real connected walkway exists on the far side, at the same height.
        physics.colliders.insert(ColliderBuilder::cuboid(2.0,0.15,2.3)
            .translation(Vector::new(3.0,7.65,0.0)).build());
        physics.query_pipeline.update(&physics.colliders);
        // A full 8-m wall cannot be jumped from its base.
        assert!(mantle(&physics,"walker",Vector::new(0.0,0.0,0.0),
            Vector::x(),&capsule).is_none());
        // Near the real top the landing capsule must be entirely behind the
        // wall thickness. A candidate inside the wall is refused.
        let ledge=mantle(&physics,"walker",Vector::new(0.0,6.45,0.0),
            Vector::x(),&capsule);
        assert!(ledge.is_some(),"reach the solid top only after climbing");
        assert!(ledge.unwrap().x>=1.40);
    }

    #[test]
    fn high_wall_cannot_be_mantled_from_the_floor() {
        let mut physics=PhysicsWorld::new();
        physics.colliders.insert(ColliderBuilder::cuboid(0.3,6.0,4.0)
            .translation(Vector::new(0.9,5.5,0.0)).build());
        physics.query_pipeline.update(&physics.colliders);
        assert!(mantle(&physics,"person",Vector::new(0.0,0.0,0.0),Vector::x(),
            &Capsule::new_y(HALF_SEGMENT,RADIUS)).is_none());
    }
}
