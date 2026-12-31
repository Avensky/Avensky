//! Garage furnishings belong to the account, across all its character slots.
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Clone, Copy, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct Placement {
    x: f64,
    z: f64,
    yaw: f64,
}

#[derive(Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct GarageLayout {
    lockers: Placement,
    desk: Placement,
    shelf: Placement,
    toolbox: Placement,
    jack: Placement,
    crane: Placement,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    extras: BTreeMap<String, Placement>,
}

// Only catalog codes and bounded copy numbers cross the account boundary.
const SHOP_CODES: &[u16] = &[
    37, 39, 40, 41, 45, 68, 69, 70, 71, 72, 73, 74, 75, 78, 79, 80, 81, 82, 83, 84, 85, 89, 91, 92,
    93, 94, 95, 99, 100, 101, 102, 103, 104, 105, 106, 107, 115, 121, 129, 131, 144, 145, 146, 147,
    159, 160, 164, 168, 169, 180, 181, 186, 188, 191, 193, 194, 196, 197, 198, 199, 200, 201, 202,
    207, 211, 212, 213, 214, 215, 217, 218, 219, 221, 222, 223, 224, 225, 226, 229, 232, 233, 237,
    238, 243, 246, 1001, 1002, 1003, 1004, 1005, 1006, 1101, 1102, 1103, 1104, 1105, 1106, 1107, 1111,
    1112, 1113, 1114, 1115, 1121, 1122, 1123, 1124, 1125, 1126, 1127, 1201, 1202,
    1301, 1302, 1303, 1304, 1311, 1312, 1313, 1314, 1315, 1316, 1317, 1318, 1319, 1320, 1321, 1322,
];
const MAX_EXTRAS: usize = 32;

fn valid_copy(id: &str) -> bool {
    let Some((code, copy)) = id.strip_prefix("shop-").and_then(|s| s.split_once('-')) else {
        return false;
    };
    let (Ok(code), Ok(copy)) = (code.parse::<u16>(), copy.parse::<usize>()) else {
        return false;
    };
    (1..=MAX_EXTRAS).contains(&copy)
        && SHOP_CODES.contains(&code)
        && id == format!("shop-{code}-{copy}")
}

impl GarageLayout {
    pub fn in_room(&self) -> bool {
        self.extras.len() <= MAX_EXTRAS
            && self.extras.keys().all(|id| valid_copy(id))
            && [self.lockers, self.desk, self.shelf, self.toolbox, self.jack, self.crane]
                .iter()
                .chain(self.extras.values())
                .all(|p| p.x.abs() <= 9.0 && p.z.abs() <= 9.0 && p.yaw.abs() <= std::f64::consts::TAU)
    }
}

#[derive(Clone, Serialize, Deserialize)]
pub struct SavedGarage {
    pub revision: u64,
    pub layout: GarageLayout,
}
