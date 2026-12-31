//! Gameplay tuning for a tire on an authored loose surface. Tags live on the
//! collider; the parent rigid body's user data belongs to the layout object.
#[derive(Clone, Copy)]
#[repr(u128)]
pub(crate) enum Surface {
    Firm = 0,
    Sand = 1,
    Mud = 2,
    // 3 belongs to weather::pavement::PAVEMENT_TAG.
    Grass = 4,
    Dirt = 5,
}

impl Surface {
    pub(crate) fn for_piece(piece: &str) -> Self {
        match piece {
            "terrain-grass" => Self::Grass,
            "terrain-dirt" => Self::Dirt,
            "terrain-sand" => Self::Sand,
            "terrain-mud" => Self::Mud,
            _ => Self::Firm,
        }
    }

    pub(crate) fn from_collider_tag(tag: u128) -> Self {
        match tag {
            1 => Self::Sand,
            2 => Self::Mud,
            4 => Self::Grass,
            5 => Self::Dirt,
            _ => Self::Firm,
        }
    }

    pub(crate) fn tire_response(self, all_terrain: bool) -> TireResponse {
        // Longitudinal/lateral grip scale the tire's existing loaded friction.
        // Loose sand costs momentum; mud gives up lateral grip sooner.
        let (drive_grip, lateral_grip, rolling_resistance) = match (self, all_terrain) {
            (Self::Firm, _) => (1.0, 1.0, 0.0),
            (Self::Grass, false) => (0.62, 0.56, 0.092),
            (Self::Grass, true)  => (0.80, 0.74, 0.066),
            (Self::Dirt, false)  => (0.75, 0.70, 0.060),
            // AT tread bites into compact dirt under power. Keep some
            // lateral give and rolling loss relative to firm ground.
            (Self::Dirt, true)   => (0.91, 0.86, 0.036),
            (Self::Sand, false) => (0.57, 0.61, 0.115),
            (Self::Sand, true)  => (0.83, 0.81, 0.065),
            (Self::Mud, false)  => (0.39, 0.32, 0.085),
            (Self::Mud, true)   => (0.69, 0.58, 0.050),
        };
        TireResponse { drive_grip, lateral_grip, rolling_resistance }
    }
}

pub(crate) struct TireResponse {
    pub drive_grip: f32,
    pub lateral_grip: f32,
    rolling_resistance: f32,
}

impl TireResponse {
    /// Signed impulse along the wheel's tangent. Fades continuously to zero
    /// at rest and only acts on load actually supported by this tire.
    pub(crate) fn rolling_impulse(&self, speed: f32, load: f32, dt: f32) -> f32 {
        -self.rolling_resistance * load * dt * speed / (0.75 + speed.abs())
    }
}

#[test]
fn terrain_tags_keep_pavement_firm_and_rolling_drag_opposes_motion() {
    let pavement = Surface::from_collider_tag(crate::weather::pavement::PAVEMENT_TAG);
    assert!(matches!(pavement, Surface::Firm));
    for piece in ["terrain-grass", "terrain-dirt"] {
        let tag = Surface::for_piece(piece) as u128;
        let surface = Surface::from_collider_tag(tag);
        for fitted in [false, true] {
            let tire = surface.tire_response(fitted);
            assert!(tire.drive_grip < 1. && tire.lateral_grip < 1.);
            assert_eq!(tire.rolling_impulse(0., 3000., 0.016), 0.);
            assert!(tire.rolling_impulse(-10., 3000., 0.016) > 0.);
            assert!(tire.rolling_impulse(10., 3000., 0.016) < 0.);
        }
    }
}
