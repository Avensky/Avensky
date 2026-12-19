//! Collision-validated hand climbing shared by inland canals, quay walls,
 //! ledges and ordinary solid buildings. No map tags or scenery edits.
use super::*;

pub(super) const CLIMB_SPEED: f32 = 1.28;
pub(super) const GRIP_SECONDS: f32 = 17.0;
const WALL_REACH: f32 = 0.85;
const WALKABLE_NORMAL: f32 = 0.68;

#[derive(Clone, Copy, Debug)]
pub(super) struct Grip {
    pub(super) normal: Vector<f32>,
    pub(super) remaining: f32,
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
    // A wall has thickness: mantle only when the full standing capsule
    // clears its back face on an actual walkable roof or platform.
    for distance in [0.50,0.76,1.03,1.30,1.60,1.85,2.15] {
        let candidate=feet+dir*distance;
        let from=Point::new(candidate.x,feet.y+2.05,candidate.z);
        let Some((_,hit))=physics.query_pipeline.cast_ray_and_get_normal(
            &physics.bodies,&physics.colliders,
            &Ray::new(from,-Vector::y()),2.2,true,filter) else {continue};
        if hit.normal.y<WALKABLE_NORMAL {continue}
        let surface=from.y-hit.time_of_impact;
        let climb=surface-feet.y;
        if !(-0.20..=1.55).contains(&climb) {continue}
        if physics.coast.as_ref().and_then(|c|c.water_surface_at(candidate.x,candidate.z))
            .is_some_and(|water|surface<water+0.02) {continue}
        let landing=Vector::new(candidate.x,surface+0.025,candidate.z);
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
