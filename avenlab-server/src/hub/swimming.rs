//! Open-water movement for the human character controller. Swimming depends on
//! the same authored Coast tiles as boats, never an invented sea-level plane.
//! It cannot alter player vehicle recovery, defeat or map geometry.
use super::*;
const FLOAT_DEPTH: f32 = 0.79; // feet below mean water; face stays out of the water
const WALKABLE_BANK: f32 = 0.68;
const MAX_SHORE_RISE: f32 = 1.05;
pub(super) const SWIM_SPEED: f32 = 1.70;
pub(super) const FAST_SWIM_SPEED: f32 = 2.30;

/// The walker must genuinely intersect the named open-water volume. A dry road
/// beneath a covered tunnel remains walkable even when an ocean tile is above.
pub(super) fn wet_surface(physics: &PhysicsWorld, feet: Vector<f32>) -> Option<f32> {
    let coast=physics.coast.as_ref()?;
    let surface=coast.water_surface_at(feet.x,feet.z)?;
    (feet.y <= surface + 0.08 &&
        !coast.dry_contact(feet.x, feet.y.min(surface-0.06), feet.z)).then_some(surface)
}

/// True before a high dive reaches the waves too: a bridge-jumper must not be
/// repeatedly restored to the bridge before entering the sea below.
pub(super) fn water_below(physics: &PhysicsWorld, feet: Vector<f32>) -> bool {
    let Some(coast)=physics.coast.as_ref() else {return false};
    coast.water_surface_at(feet.x,feet.z).is_some_and(|surface|
        !coast.dry_contact(feet.x,feet.y.min(surface-0.06),feet.z))
}

/// Swim at the surface rather than sinking to the seabed. Buoyancy is
/// deliberately non-teleporting: the same swept capsule respects barriers.
pub(super) fn paddle(
    physics: &PhysicsWorld, id: &str, controller: &KinematicCharacterController,
    shape: &Capsule, feet: Vector<f32>, surface: f32, direction: Vector<f32>,
    fast: bool, dt: f32,
) -> (Vector<f32>, f32) {
    let speed=if fast { FAST_SWIM_SPEED } else { SWIM_SPEED };
    let vertical=((surface-FLOAT_DEPTH-feet.y)*5.0).clamp(-1.8,2.4);
    let filter=QueryFilter::default().exclude_sensors();
    let filter=if let Some(car)=physics.vehicles.get(id) {
        filter.exclude_rigid_body(car.body)
    } else {filter};
    let movement=controller.move_shape(dt,&physics.bodies,&physics.colliders,&physics.query_pipeline,
        shape,&Isometry::translation(feet.x,feet.y+CENTER,feet.z),
        (direction*speed+Vector::y()*vertical)*dt,filter, |_| {});
    let reached=feet+movement.translation;
    let coast=physics.coast.as_ref().unwrap();
    // Without a confirmed dry landing, do not float beyond the water tile and
    // fall in empty space. Holding input lets players follow the shoreline.
    let covered=coast.water_surface_at(reached.x,reached.z).is_some();
    let next=if covered {reached} else {Vector::new(feet.x, reached.y, feet.z)};
    (next, movement.translation.x.hypot(movement.translation.z)/dt.max(0.0001))
}

/// A short shore-entry step succeeds only with an exposed walkable top, free
/// capsule clearance, a genuinely near surface and a clear upper-body path.
/// Never snap up a cliff, under a bridge, through a wall or into a yacht.
pub(super) fn shore_exit(
    physics: &PhysicsWorld, id: &str, current: Vector<f32>, direction: Vector<f32>,
    surface: f32, shape: &Capsule,
) -> Option<Vector<f32>> {
    if direction.norm_squared()<0.02 || (current.y-(surface-FLOAT_DEPTH)).abs()>1.1 {return None}
    let coast=physics.coast.as_ref()?;
    let filter=QueryFilter::default().exclude_sensors();
    let filter=if let Some(car)=physics.vehicles.get(id) {filter.exclude_rigid_body(car.body)} else {filter};
    for distance in [0.42,0.70,0.98] {
        let ahead=current+direction*distance;
        let origin=Point::new(ahead.x,surface+1.45,ahead.z);
        let Some((_,hit))=physics.query_pipeline.cast_ray_and_get_normal(&physics.bodies,
            &physics.colliders,&Ray::new(origin,-Vector::y()),2.3,false,filter) else {continue};
        if hit.normal.y<WALKABLE_BANK {continue}
        let floor=origin.y-hit.time_of_impact;
        if floor<surface-0.28 || floor>surface+MAX_SHORE_RISE {continue}
        // A submerged dock or road tunnel must not become a magic climb point.
        if coast.water_surface_at(ahead.x,ahead.z).is_some_and(|water|
            floor<water-0.08) {continue}
        let landing=Vector::new(ahead.x,floor+0.025,ahead.z);
        if physics.query_pipeline.intersection_with_shape(&physics.bodies,&physics.colliders,
            &Isometry::translation(landing.x,landing.y+CENTER,landing.z),shape,filter).is_some() {continue}
        let high=surface+1.34;
        let start=Point::new(current.x,high,current.z);
        let target=Point::new(landing.x,high,landing.z);
        let path=target-start;
        let length=path.norm();
        if length>0.01 && physics.query_pipeline.cast_ray(&physics.bodies,&physics.colliders,
            &Ray::new(start,path/length),length-0.02,true,filter).is_some() {continue}
        return Some(landing)
    }
    None
}

/// A swimmer can leave via safe grounded banks only. A false dry contact
/// such as a tunnel floor cannot change swim mode while under an open sea.
pub(super) fn shore_grounded(physics: &PhysicsWorld, feet: Vector<f32>, grounded: bool) -> bool {
    grounded && wet_surface(physics,feet).is_none()
}
