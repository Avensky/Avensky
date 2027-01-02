//! Bounded garage choices, independent of the paint and wheel art payload.
#[derive(Clone, Copy, Debug, Default, PartialEq, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum Compound {
    #[default]
    Road,
    Rain,
    Track,
    #[serde(rename = "all-terrain")]
    AllTerrain,
    Mud,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, serde::Deserialize)]
#[serde(default, deny_unknown_fields)]
pub(crate) struct TireSetup {
    compound: Compound,
    front: i8,
    rear: i8,
    // Relative to each measured factory fit. Width and sidewall use 5%
    // steps, cold pressure uses 10%. Rim and sidewall share a fixed OD.
    width: i8,
    sidewall: i8,
    pressure: i8,
}

impl TireSetup {
    const ROAD_PSI: f32 = 35.;
    const TRAIL_PSI: f32 = 20.;

    pub(crate) const STOCK: Self = Self { compound: Compound::Road, front: 0, rear: 0, width: 0, sidewall: 0, pressure: 0 };

    pub(crate) const ALL_TERRAIN: Self = Self { compound: Compound::AllTerrain, ..Self::STOCK };

    // "road" is the original factory fit, including factory A/T trucks.
    // Changing the tread never changes the chassis or grants a transfer case.
    pub(crate) fn all_terrain(self, factory: bool) -> bool {
        match self.compound {
            Compound::Road => factory,
            Compound::AllTerrain | Compound::Mud => true,
            Compound::Rain | Compound::Track => false,
        }
    }

    // The roadside air-down override is temporary. Report the tire fitted
    // to this body even while the driver has the recovery preset engaged.
    pub(crate) fn rubber(self, factory_at: bool) -> Compound {
        if self.compound == Compound::Road && factory_at { Compound::AllTerrain } else { self.compound }
    }

    pub(crate) fn fitted_compound(self, factory_at: bool) -> &'static str {
        match self.rubber(factory_at) {
            Compound::Road => "road",
            Compound::AllTerrain => "all-terrain",
            Compound::Mud => "mud",
            Compound::Rain => "rain",
            Compound::Track => "track",
        }
    }

    pub(crate) fn cold_pressure_percent(self) -> i32 {
        100 + 10 * i32::from(self.pressure)
    }

    // The thermal solver uses a fixed 32 PSI reference for its grip curve.
    // For the gauge, apply its absolute-pressure law to the active fit at 25 °C.
    pub(crate) fn gauge_psi(self, temp_c: f32, aired: bool) -> f32 {
        let cold = if aired {
            Self::TRAIL_PSI
        } else {
            Self::ROAD_PSI * self.cold_pressure_percent() as f32 / 100.
        };
        (cold + 14.7) * (temp_c + 273.15) / 298.15 - 14.7
    }

    pub(crate) fn valid(self) -> bool {
        (-2..=0).contains(&self.front) && (-2..=0).contains(&self.rear)
            && [self.width, self.sidewall, self.pressure].iter().all(|v| (-2..=2).contains(v))
    }

    pub(crate) fn has_camber(self) -> bool {
        self.front != 0 || self.rear != 0
    }

    // Magnitude of negative camber, in degrees.
    pub(crate) fn tilt(self, front: bool) -> f32 {
        -f32::from(if front { self.front } else { self.rear })
    }

    // Relative gameplay tune on firm roads. Existing tread temperature,
    // load sensitivity, water film and hydroplaning remain independent.
    pub(crate) fn grip(self, front: bool, rain: f32, load: f32) -> (f32, f32) {
        self.contact_grip(front, rain, 0., load, false)
    }

    pub(crate) fn contact_grip(self, front: bool, rain: f32, depth: f32, load: f32, aired: bool) -> (f32, f32) {
        // A spring can cross a dry road. Use the wetter reading without
        // counting the same rain twice. Water loss and lift stay in the solver.
        let wet = rain.max(depth).clamp(0., 1.);
        let rubber = match self.compound {
            Compound::Road | Compound::AllTerrain => 1.,
            Compound::Mud => 0.945 - 0.045 * wet,
            Compound::Rain => 0.96 + 0.115 * wet,
            Compound::Track => 1.055 - 0.20 * wet,
        };
        // The more heavily loaded outside tire benefits in a bend. Static
        // tilt costs a little straight-line traction on both sides.
        let angle = self.tilt(front);
        let loaded = ((load - 1.) * 2.).clamp(0., 1.);
        let longitudinal = rubber * (1. - 0.012 * angle);
        let lateral = rubber * (1. + angle * (0.028 * loaded - 0.002 * angle));
        // A wider patch helps a loaded tire on dry pavement. Water and
        // sidewall flex temper that advantage. Pressure errors cost grip
        // at either extreme, particularly on the loaded outside wheel.
        let (width, wall, pressure) = self.offsets(aired);
        let contact = width * (0.16 - 0.26 * wet) * (0.5 + loaded)
            - pressure * pressure * (0.36 + 0.18 * loaded);
        (longitudinal * (1. + contact),
            lateral * (1. + contact - 0.16 * wall * loaded))
    }

    fn offsets(self, aired: bool) -> (f32, f32, f32) {
        // Trail overrides the cold pressure on every surface. Keep the
        // validated garage setting intact for the return to road mode.
        let pressure = if aired { Self::TRAIL_PSI / Self::ROAD_PSI - 1. } else { 0.10 * f32::from(self.pressure) };
        (0.05 * f32::from(self.width), 0.05 * f32::from(self.sidewall), pressure)
    }

    // Additional hysteresis only. Never apply a propulsive rolling impulse.
    pub(crate) fn pavement_drag(self) -> f32 {
        self.rolling_drag(false)
    }

    pub(crate) fn rolling_drag(self, aired: bool) -> f32 {
        let (width, wall, pressure) = self.offsets(aired);
        let blocks = if self.compound == Compound::Mud { 0.004 } else { 0. };
        // The existing trail penalty already includes low-pressure hysteresis.
        let flex = if aired { 0.018 } else { -0.012 * pressure };
        blocks + (0.008 * width + 0.006 * wall + flex).max(0.)
    }

    // On loose ground a compliant, wider tire spreads contact pressure.
    // Bound the pressure contribution so the patch cannot keep growing
    // below 75% inflation. Preserve room for width and sidewall effects.
    pub(crate) fn flotation(self, aired: bool) -> f32 {
        let (width, wall, pressure) = self.offsets(aired);
        (width * 0.45 + wall * 0.35 - pressure.max(-0.25) * 0.55).clamp(-0.16, 0.16)
    }

    // Rut resistance and digging already model Trail pressure explicitly.
    // Keep only the fitted geometry contribution there during air-down.
    pub(crate) fn rut_footprint(self, aired: bool) -> f32 {
        if aired { Self { pressure: 0, ..self }.flotation(false) } else { self.flotation(false) }
    }

    pub(crate) fn loose_response(self, surface: crate::loose_surface::Surface, aired: bool) -> (f32, f32, f32) {
        use crate::loose_surface::Surface;
        let soft = crate::soft_ground::soft(surface);
        let spread = self.flotation(aired) * if soft { 1. } else { 0.35 };
        // Open blocks clear mud but dig into sand. A/T remains the generalist.
        let tread = match (self.compound, surface) {
            (Compound::Mud, Surface::Mud) => 0.12,
            (Compound::Mud, Surface::Sand) => -0.06,
            (Compound::Mud, _) => -0.025,
            (Compound::Track, _) => -0.08,
            (Compound::Rain, Surface::Mud | Surface::Grass) => 0.035,
            _ => 0.,
        };
        (1. + tread + 0.5 * spread, 1. + 0.8 * tread + 0.35 * spread,
            1. - tread - 0.75 * spread)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::loose_surface::Surface;

    #[test]
    fn tire_gauge_uses_fitted_or_trail_pressure_at_the_same_temperature() {
        for (pressure, cold) in [(-2, 28.), (-1, 31.5), (0, 35.), (1, 38.5), (2, 42.)] {
            let tire = TireSetup { pressure, ..TireSetup::STOCK };
            assert!((tire.gauge_psi(25., false) - cold).abs() < 0.001);
            assert!((tire.gauge_psi(25., true) - 20.).abs() < 0.001);
            assert!((tire.gauge_psi(80., true) - 26.401).abs() < 0.001);
            assert!(tire.gauge_psi(80., false) > cold && tire.gauge_psi(0., false) < cold);
        }
    }

    #[test]
    fn trail_replaces_every_cold_pressure_and_releases_without_changing_the_fit() {
        for compound in [Compound::Road, Compound::Rain, Compound::Track, Compound::AllTerrain, Compound::Mud] {
            for width in -2..=2 {
                for sidewall in -2..=2 {
                    let base = TireSetup { compound, width, sidewall, ..TireSetup::STOCK };
                    for pressure in -2..=2 {
                        let tire = TireSetup { pressure, ..base };
                        let road = tire.grip(true, 0., 1.);
                        assert_eq!(tire.rut_footprint(true), base.flotation(false));
                        assert_eq!(tire.rut_footprint(false), tire.flotation(false));
                        assert_eq!(tire.rolling_drag(true), base.rolling_drag(true));
                        assert!(tire.rolling_drag(true) > tire.pavement_drag());
                        assert_eq!(tire.contact_grip(true, 0., 0., 1., true),
                            base.contact_grip(true, 0., 0., 1., true));
                        assert!(tire.contact_grip(true, 0., 0., 1., true).0 < road.0);
                        for surface in [Surface::Sand, Surface::Mud, Surface::Dirt, Surface::Grass] {
                            let before = tire.loose_response(surface, false);
                            let trail = tire.loose_response(surface, true);
                            assert_eq!(trail, base.loose_response(surface, true));
                            assert!(trail.0 >= before.0 && trail.1 >= before.1 && trail.2 <= before.2);
                            if width == 0 && sidewall == 0 {
                                assert!(trail.0 > before.0 && trail.1 > before.1 && trail.2 < before.2);
                            }
                        }
                        assert_eq!(tire.contact_grip(true, 0., 0., 1., false), road);
                        assert_eq!(tire.cold_pressure_percent(), 100 + 10 * i32::from(pressure));
                    }
                }
            }
        }
    }

    #[test]
    fn clear_weather_runoff_changes_only_the_wet_contact() {
        let grip = |compound, width, rain, depth| {
            TireSetup { compound, width, ..TireSetup::STOCK }.contact_grip(true, rain, depth, 1.4, false)
        };
        for (depth, best, worst) in [
            (0., Compound::Track, Compound::Rain),
            (1., Compound::Rain, Compound::Track),
            (0., Compound::Track, Compound::Rain),
        ] {
            let high = grip(best, 0, 0., depth);
            let low = grip(worst, 0, 0., depth);
            assert!(high.0 > 1. && high.1 > 1. && low.0 < 1. && low.1 < 1.);
        }
        assert!(grip(Compound::Road, 2, 0., 0.).0 > 1.);
        assert!(grip(Compound::Road, 2, 0., 1.).0 < 1.);
        assert_eq!(grip(Compound::Rain, 1, 0.6, 0.4), grip(Compound::Rain, 1, 0., 0.6));
    }
}
