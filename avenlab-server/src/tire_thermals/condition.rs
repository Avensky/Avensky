//! Per-mount tire history on the active vehicle. Temperatures and pressure
//! use the shared physics library. Distances and friction curves are game tuning.
use super::TireThermal;
use crate::vehicle_tuning::Compound;

#[derive(Clone, Copy, Debug, Default)]
pub(crate) struct Condition {
    thermal: TireThermal,
    worn: f32,
}

#[derive(Clone, Copy)]
pub(crate) struct Contact {
    pub load: f32, // fraction of reference load after redistribution
    pub long: f32, // road-relative m/s
    pub lateral: f32,
    pub spin: f32, // rolling-frame excess tread speed, m/s
    pub locked: bool,
    pub brake: f32,
    pub pavement: bool,
    pub water: f32,
}

impl Condition {
    pub(crate) fn temperature(&self) -> f32 {
        self.thermal.temp_c
    }

    pub(crate) fn wear(&self) -> f32 {
        self.worn
    }

    #[cfg(test)]
    pub(crate) fn set_for_test(&mut self, temp_c: f32, worn: f32) {
        self.thermal.temp_c = temp_c;
        self.thermal.step(0., 25., 0., 0., 0., 0.);
        self.worn = worn;
    }

    pub(crate) fn cool(&mut self, dt: f32, ambient: f32, speed: f32) -> TireThermal {
        self.thermal.step(dt, ambient, speed, 0., 0., 0.);
        self.thermal
    }

    // Integrate every substep so a brief tap cannot disappear between dashboard
    // samples. A locked tire slides at road speed; a spinning tire wears even
    // when the body barely moves. Never count those two speeds twice.
    pub(crate) fn advance(
        &mut self,
        dt: f32,
        ambient: f32,
        rubber: Compound,
        p: Contact,
    ) -> TireThermal {
        let speed = p.long.abs().min(90.);
        let load = p.load.clamp(0., 2.5);
        if load < 0.025 {
            return self.cool(dt, ambient, speed);
        }
        let longitudinal = if p.locked { speed } else { p.spin.abs() };
        let slide =
            ((longitudinal * longitudinal + p.lateral * p.lateral).sqrt() - 0.35).clamp(0., 32.);
        let rolling = if speed > 0.35 && !p.locked { speed } else { 0. };
        let water = p.water.clamp(0., 1.);
        let abrasion = if p.pavement { 1. - 0.40 * water } else { 0.55 };
        let (heat, wear_rate) = match rubber {
            Compound::Road => (1., 1.),
            Compound::Track => (1.10, 1.18),
            Compound::Rain => (1.13, 1.22 - 0.42 * water),
            Compound::AllTerrain => (0.90, if p.pavement { 1.04 } else { 0.77 }),
            Compound::Mud => (0.92, if p.pavement { 1.18 } else { 0.72 }),
        };

        // At a reference load, 350 km of rolling or 3 km of dry sliding
        // consumes a fresh set. Heat accelerates abrasion above the window.
        let hot = ((self.temperature() - 85.) / 55.).clamp(0., 1.);
        let distance = rolling / 350_000. + slide * abrasion / 3_000.;
        self.worn = (self.worn + dt * distance * load * wear_rate * (1. + hot)).min(1.);
        let scrub = (0.072 * rolling + slide * abrasion) * heat;
        self.thermal
            .step(dt, ambient, speed, load, scrub, 0.25 * p.brake);
        self.thermal
    }

    // Normalize fresh road tires near the original handling at spawn. The
    // library accounts for temperature and hot pressure. Garage pressure and
    // surface modifiers remain independent. Worn tread sheds less water.
    pub(crate) fn grip(&self, rubber: Compound, water: f32) -> f32 {
        let limit = match rubber {
            Compound::Track => 96.,
            Compound::Rain => 68.,
            Compound::Road => 80.,
            Compound::AllTerrain | Compound::Mud => 76.,
        };
        let hot = ((self.temperature() - limit) / 55.).clamp(0., 1.);
        // A stationary first step recomputes pressure and changes the library's
        // rounded initial grip from 0.90 to 0.897 at the same 25 C. Anchor to
        // that equilibrium and ease the force response over the first 15 C.
        // Heat, pressure and tread wear still integrate from the first contact.
        const FRESH_GRIP: f32 = (1. - 0.075 * 35. / 40.) * (1. - 0.008 * 5.);
        let delta = ((self.temperature() - 25.).abs() / 15.).min(1.);
        let blend = delta * delta * (3. - 2. * delta);
        let temperature = 1. + 0.45 * blend * (self.thermal.grip - FRESH_GRIP) - 0.16 * hot;
        let w = self.wear();
        let tread = 1. - w * (0.07 + 0.13 * w + 0.14 * water.clamp(0., 1.));
        (temperature * tread).clamp(0.50, 1.045)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const ROLL: Contact = Contact {
        long: 22.,
        lateral: 0.,
        spin: 0.,
        load: 1.,
        locked: false,
        brake: 0.,
        pavement: true,
        water: 0.,
    };

    fn run(tire: &mut Condition, patch: Contact, secs: usize, hz: usize, rubber: Compound) {
        for _ in 0..secs * hz {
            tire.advance(1. / hz as f32, 25., rubber, patch);
        }
    }

    #[test]
    fn stationary_pressure_update_preserves_factory_grip_then_rolling_warms_the_tire() {
        let mut tire = Condition::default();
        let initial = tire.grip(Compound::Road, 0.);
        tire.cool(1. / 60., 25., 0.);
        assert_eq!(tire.grip(Compound::Road, 0.), initial);
        tire.advance(1. / 60., 25., Compound::Road, ROLL);
        assert!(tire.temperature() > 25. && tire.wear() > 0.);
        let at = |c| {
            let mut fresh = Condition::default();
            fresh.set_for_test(c, 0.);
            fresh.grip(Compound::Road, 0.)
        };
        assert!(at(10.) < initial && initial < at(30.) && at(30.) < at(40.));
    }

    #[test]
    fn a_cold_set_warms_then_fades_and_recovers_only_its_heat_loss() {
        let grip = |t: Condition| t.grip(Compound::Road, 0.);
        let cold = Condition::default();
        let mut warm = cold;
        run(&mut warm, ROLL, 100, 120, Compound::Road);
        assert!(warm.temperature() > 40. && grip(warm) > grip(cold));
        assert!(warm.wear() > 0. && warm.wear() < 0.01);
        let mut hot = warm;
        run(
            &mut hot,
            Contact {
                lateral: 16.,
                ..ROLL
            },
            40,
            120,
            Compound::Road,
        );
        assert!(hot.temperature() > 100. && grip(hot) < grip(cold));
        let mut recovered = hot;
        for _ in 0..12_000 {
            recovered.cool(1. / 120., 25., 20.);
        }
        assert_eq!(recovered.wear(), hot.wear());
        assert!(grip(recovered) > grip(hot) && grip(recovered) < grip(warm));
    }

    #[test]
    fn no_scrub_at_rest_or_in_flight_and_real_spin_is_rate_independent() {
        let mut parked = Condition::default();
        let hold = Contact {
            long: 0.,
            locked: true,
            brake: 1.,
            ..ROLL
        };
        run(&mut parked, hold, 30, 120, Compound::Road);
        run(
            &mut parked,
            Contact {
                load: 0.,
                spin: 32.,
                ..ROLL
            },
            20,
            120,
            Compound::Road,
        );
        assert_eq!(parked.wear(), 0.);
        assert_eq!(parked.temperature(), 25.);
        let burnout = Contact {
            long: 0.,
            spin: 15.,
            ..ROLL
        };
        let mut slow = parked;
        run(&mut slow, burnout, 25, 30, Compound::Road);
        let mut fast = parked;
        run(&mut fast, burnout, 25, 240, Compound::Road);
        assert!(slow.wear() > 0.1 && slow.temperature() > 70.);
        assert!((fast.wear() - slow.wear()).abs() < 0.001);
        assert!((fast.temperature() - slow.temperature()).abs() < 0.10);
    }

    #[test]
    fn compound_surface_and_load_affect_repeated_slides_without_losing_all_grip() {
        let drift = Contact {
            lateral: 11.,
            ..ROLL
        };
        let after = |patch, rubber| {
            let mut t = Condition::default();
            run(&mut t, patch, 30, 120, rubber);
            t
        };
        let dry = after(drift, Compound::Rain);
        let wet = after(Contact { water: 1., ..drift }, Compound::Rain);
        assert!(wet.wear() < dry.wear() && wet.temperature() < dry.temperature());
        let dirt = Contact {
            pavement: false,
            ..drift
        };
        assert!(after(dirt, Compound::AllTerrain).wear() < after(dirt, Compound::Road).wear());
        let mut hard = after(Contact { load: 1.8, ..drift }, Compound::Track);
        assert!(hard.wear() > after(drift, Compound::Track).wear());
        run(&mut hard, drift, 600, 60, Compound::Track);
        assert_eq!(hard.wear(), 1.);
        assert!(hard.grip(Compound::Track, 1.) >= 0.50);
        assert!(hard.grip(Compound::Track, 1.) < hard.grip(Compound::Track, 0.));
    }
}
