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
    pub(crate) fn fitted_compound(self, factory_at: bool) -> &'static str {
        match self.compound {
            Compound::Road if factory_at => "all-terrain",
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
        let wet = rain.clamp(0., 1.);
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
        let (width, wall, pressure) = self.offsets();
        let contact = width * (0.16 - 0.26 * wet) * (0.5 + loaded)
            - pressure * pressure * (0.36 + 0.18 * loaded);
        (longitudinal * (1. + contact),
            lateral * (1. + contact - 0.16 * wall * loaded))
    }

    fn offsets(self) -> (f32, f32, f32) {
        (0.05 * f32::from(self.width), 0.05 * f32::from(self.sidewall),
            0.10 * f32::from(self.pressure))
    }

    // Additional hysteresis only. Never apply a propulsive rolling impulse.
    pub(crate) fn pavement_drag(self) -> f32 {
        let (width, wall, pressure) = self.offsets();
        let blocks = if self.compound == Compound::Mud { 0.004 } else { 0. };
        blocks + (0.008 * width + 0.006 * wall - 0.012 * pressure).max(0.)
    }

    // On loose ground a compliant, wider tire spreads contact pressure.
    // The existing recovery air-down already supplies a separate benefit.
    pub(crate) fn flotation(self, aired: bool) -> f32 {
        let (width, wall, pressure) = self.offsets();
        let pressure = if aired { pressure.max(0.) } else { pressure };
        (width * 0.45 + wall * 0.35 - pressure * 0.55).clamp(-0.16, 0.16)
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
