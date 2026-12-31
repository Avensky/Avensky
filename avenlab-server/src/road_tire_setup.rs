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
}

#[derive(Clone, Copy, Debug, Default, PartialEq, serde::Deserialize)]
#[serde(default, deny_unknown_fields)]
pub(crate) struct TireSetup {
    compound: Compound,
    front: i8,
    rear: i8,
}

impl TireSetup {
    pub(crate) const STOCK: Self = Self { compound: Compound::Road, front: 0, rear: 0 };

    pub(crate) const ALL_TERRAIN: Self = Self { compound: Compound::AllTerrain, ..Self::STOCK };

    // "road" is the original factory fit, including factory A/T trucks.
    // Changing the tread never changes the chassis or grants a transfer case.
    pub(crate) fn all_terrain(self, factory: bool) -> bool {
        match self.compound {
            Compound::Road => factory,
            Compound::AllTerrain => true,
            Compound::Rain | Compound::Track => false,
        }
    }

    pub(crate) fn valid(self) -> bool {
        (-2..=0).contains(&self.front) && (-2..=0).contains(&self.rear)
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
            Compound::Rain => 0.96 + 0.115 * wet,
            Compound::Track => 1.055 - 0.20 * wet,
        };
        // The more heavily loaded outside tire benefits in a bend. Static
        // tilt costs a little straight-line traction on both sides.
        let angle = self.tilt(front);
        let loaded = ((load - 1.) * 2.).clamp(0., 1.);
        let longitudinal = rubber * (1. - 0.012 * angle);
        let lateral = rubber * (1. + angle * (0.028 * loaded - 0.002 * angle));
        (longitudinal, lateral)
    }
}
