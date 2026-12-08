//! Human fall damage is separate from vehicle chassis damage. A character
//! survives small drops, can be injured by medium ones and dies on severe
//! impact with a solid walkable floor. Hitting actual water is not a landing.
use super::*;

pub(super) const HUMAN_MAX_HEALTH: u8 = 100;
pub(super) const HUMAN_DEATH_TICKS: u64 = 210;
pub(super) const SAFE_CHECKPOINT_TICKS: u16 = 65;

/// Impact energy grows quadratically above a safe landing velocity. A jump
/// and modest two-metre drop have no cost, while a long building fall can kill.
pub(super) fn fall_damage(speed: f32) -> u8 {
    if !speed.is_finite() || speed <= 9.0 {return 0}
    (((speed-9.0).powi(2)*1.2).round().clamp(0.0,100.0)) as u8
}

/// A high fall toward real solid ground must continue until impact and
/// receive damage; the old 18m fallback is only for an actual bottomless void.
pub(super) fn ground_below(physics:&PhysicsWorld,player:&str,feet:Vector<f32>) -> bool {
    let filter=QueryFilter::default().exclude_sensors();
    let filter=if let Some(car)=physics.vehicles.get(player) {
        filter.exclude_rigid_body(car.body)
    } else {filter};
    physics.query_pipeline.cast_ray_and_get_normal(&physics.bodies,&physics.colliders,
        &Ray::new(Point::from(feet+Vector::y()*0.20),-Vector::y()),140.0,true,filter)
        .is_some_and(|(_,hit)|hit.normal.y>0.68)
}

/// Require more than a single hairline/platform triangle as a checkpoint.
/// A grounded dry standing capsule should have support under each corner.
/// Does not set or change any persistent map spawn.
pub(super) fn checkpoint_safe(physics:&PhysicsWorld, player:&str, feet:Vector<f32>) -> bool {
    if swimming::wet_surface(physics,feet).is_some() {return false}
    let filter=QueryFilter::default().exclude_sensors();
    let filter=if let Some(car)=physics.vehicles.get(player) {
        filter.exclude_rigid_body(car.body)
    } else {filter};
    for (dx,dz) in [(0.0,0.0),(-0.33,0.0),(0.33,0.0),(0.0,-0.33),(0.0,0.33)] {
        let origin=Point::new(feet.x+dx,feet.y+0.40,feet.z+dz);
        let Some((_,hit))=physics.query_pipeline.cast_ray_and_get_normal(
            &physics.bodies,&physics.colliders,
            &Ray::new(origin,-Vector::y()),0.85,true,filter) else{return false};
        if hit.normal.y<0.68 || (hit.time_of_impact-0.40).abs()>0.20{return false}
    }
    true
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normal_jumps_are_free_but_big_building_falls_can_kill() {
        assert_eq!(fall_damage(0.0),0);
        assert_eq!(fall_damage(8.99),0);
        assert_eq!(fall_damage(9.0),0);
        assert!(fall_damage(12.0)>0 && fall_damage(12.0)<20);
        assert!(fall_damage(16.0)>50 && fall_damage(16.0)<100);
        assert_eq!(fall_damage(19.0),100);
        assert_eq!(fall_damage(24.0),100);
        assert_eq!(fall_damage(f32::NAN),0);
    }
    #[test]
    fn checkpoint_requires_a_real_contiguous_walkable_floor() {
        let mut physics=PhysicsWorld::new();
        assert!(!checkpoint_safe(&physics,"human",Vector::new(0.0,0.0,0.0)));
        physics.colliders.insert(ColliderBuilder::cuboid(4.0,0.2,4.0)
            .translation(Vector::new(0.0,-0.2,0.0)).build());
        physics.query_pipeline.update(&physics.colliders);
        assert!(checkpoint_safe(&physics,"human",Vector::new(0.0,0.025,0.0)));
        assert!(!checkpoint_safe(&physics,"human",Vector::new(3.9,0.025,0.0)));
    }
}
