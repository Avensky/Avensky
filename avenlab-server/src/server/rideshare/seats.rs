use serde::Deserialize;
use std::{collections::HashMap, sync::LazyLock};

#[derive(Deserialize)]
struct Vehicle<'a> {
    layout: &'a str,
    #[serde(rename = "driverSeatXZ")]
    driver_seat_xz: [f32; 2],
    #[serde(rename = "rowDepth")]
    row_depth: Vec<f32>,
}

#[derive(Deserialize)]
struct Catalog<'a> {
    #[serde(borrow)]
    vehicles: HashMap<&'a str, Vehicle<'a>>,
    #[serde(borrow)]
    layouts: HashMap<&'a str, Vec<&'a str>>,
}

// The renderer uses this same manifest to place riders in these seats.
static SEATS: LazyLock<Catalog<'static>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../../assets/rideshare-seats.json"))
        .expect("valid ride-share seating catalog")
});

pub(super) fn layout(vehicle: &str) -> &'static [&'static str] {
    SEATS.vehicles.get(vehicle)
        .and_then(|car| SEATS.layouts.get(car.layout))
        .map(Vec::as_slice)
        .unwrap_or_default()
}

/// The server follows the same cabin row as the visible seated passenger.
pub(crate) fn occupant_xz(vehicle: &str, seat: &str) -> Option<[f32; 2]> {
    let profile = SEATS.vehicles.get(vehicle)?;
    let [driver_x, front_z] = profile.driver_seat_xz;
    if seat == "front_passenger" { return Some([-driver_x, front_z]); }
    let third = seat.starts_with("third_row_");
    let side = if seat.ends_with("_right") { -1. } else if seat.ends_with("_left") { 1. } else { 0. };
    let outer = if profile.layout == "coupe" || third { driver_x.abs() } else { driver_x.abs().max(0.445) };
    Some([side * outer, front_z - profile.row_depth.get(usize::from(third))?])
}

/// One party travels together. The catalog orders the cabin seats by preference.
pub(super) fn assign(vehicle: &str, party_size: usize) -> Option<&'static [&'static str]> {
    if party_size == 0 { return None; }
    layout(vehicle).get(..party_size)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    #[test]
    fn rideshare_capacity_reserves_the_driver_and_fills_the_rear_first() {
        for vehicle in crate::hub::WALKING_VEHICLES {
            let places = layout(vehicle);
            assert_eq!(places.last(), Some(&"front_passenger"), "{vehicle}");
            assert!(!places.contains(&"driver"));
            assert_eq!(places.iter().collect::<HashSet<_>>().len(), places.len());
            for size in 1..=places.len() {
                assert_eq!(assign(vehicle, size), Some(&places[..size]));
            }
            assert_eq!(assign(vehicle, 0), None);
            assert_eq!(assign(vehicle, places.len() + 1), None);
        }
        assert!(assign("tank", 1).is_none());
        assert!(assign("unknown", 1).is_none());
        assert_eq!(assign("supra", 1), Some(&["front_passenger"][..]));
        assert_eq!(assign("brz", 2), Some(&["rear_right", "rear_left"][..]));
        assert_eq!(layout("cx30").len(), 4);
        assert_eq!(assign("fortuner", 5).unwrap().last(), Some(&"third_row_left"));
        assert_eq!(layout("landcruiser").len(), 6);
    }
}
