//! Small, authoritative cockpit state. Packed requests are sampled with normal
//! input; they never add another physics step, timer, or socket writer.
//! FR-S switch states; Sport relaxes traction limits but is not a VSC yaw model.
pub(crate) const SKID_CONFIRM_S: f32 = 0.075;

#[path = "drift_brake.rs"]
mod drift_brake;

#[derive(Clone, Debug)]
pub struct Cockpit {
    pub(crate) drift: drift_brake::DriftBrake,
    pub enabled: bool,
    pub automatic: bool,
    pub gear: u8, // 0=N, 1..6, 7=R, 8=P (automatic only)
    pub parking: bool,
    pub parking_strength: u8, // 0 / 1 / 2 / 3 cable detents
    pub parking_fraction: f32, // v7 continuous cable latch; independent of transmission P
    precise_parking: bool,
    pub lights: u8, // 0=off, 1=auto running lights, 2=low, 3=high
    pub wipers: u8, // off/low/mid/high, used by the vehicle renderer
    pub washer: bool,
    pub assist: u8, // normal / VSC Sport / manual TRAC off / latched TRAC + VSC off
    pub traction_active: bool,
    // Duration of continuous scrub per wheel. Never fed back to the controller.
    pub skid_seconds: [f32; crate::vehicle_setup::physical_axles::MAX_WHEELS],
    traction_requested: bool, // Sport supports TRAC on or off independently
    cruise_enabled: bool,
    cruise_target: Option<f32>,
    last_target: Option<f32>,
    rearmed: bool,
    traction_latched_off: bool,
    launch_slip_seen: bool,
    launch_clear_s: f32,
    revision: u8,
    rejected: u8,
    last_request: Option<u32>,
    rejected_gear: Option<(u8, bool)>,
    pub cabin_mask: u32,
    key_override: bool,
    key_position: u8,
    key_inserted: bool,
    last_cabin_request: Option<u32>,
    wipe_remaining_s: f32,
    forward_shift: Option<u8>,
}
impl Default for Cockpit {
    fn default() -> Self { Self { drift:Default::default(), enabled:false, automatic:true, gear:1, parking:false, parking_strength:0, parking_fraction:0.0, precise_parking:false,
        lights:1, wipers:0, washer:false, assist:0, traction_active:false, skid_seconds:Default::default(), traction_requested:true,
        cruise_enabled:false, cruise_target:None, last_target:None, rearmed:false, traction_latched_off:false, launch_slip_seen:false, launch_clear_s:0.0,
        revision:0, rejected:0, last_request:None, rejected_gear:None,
        cabin_mask:4, key_override:false, key_position:2, key_inserted:true,
        last_cabin_request:None, wipe_remaining_s:0.0, forward_shift:None } }
}
impl Cockpit {
    pub fn receive(&mut self, packed: Option<u32>, speed: f32, traction_requested: bool) {
        self.receive_with_parking(packed, None, speed, traction_requested);
    }
    /// Precise pressure is independent state in the existing input packet. It
    /// survives another command written before the next 60 Hz send; those
    /// commands must not quantize a partial latch to one-third detents.
    pub fn receive_with_parking(&mut self, packed: Option<u32>, parking_fraction: Option<f32>, speed: f32, traction_requested: bool) {
        self.receive_drive(packed, parking_fraction, speed, traction_requested, |_| true);
    }

    pub fn receive_drive(
        &mut self,
        packed: Option<u32>,
        parking_fraction: Option<f32>,
        speed: f32,
        traction_requested: bool,
        ratio_allowed: impl FnOnce(u8) -> bool,
    ) {
        let Some(packed) = packed else { return };
        let precise = parking_fraction.filter(|value| value.is_finite()).map(|value| value.clamp(0.0, 1.0));
        if let Some(fraction) = precise {
            self.precise_parking = true;
            self.parking_fraction = fraction;
            self.parking = fraction > 0.0;
            // Match the client's 0.1% rounding without promoting 0.667 to detent 3.
            self.parking_strength = if fraction > 0.0 { ((fraction * 3.0 - 0.0015).ceil() as u8).max(1) } else { 0 };
        }
        if self.last_request == Some(packed) { return; }
        let first = !self.enabled;
        self.last_request = Some(packed);
        self.enabled = true;
        self.revision = (packed >> 16) as u8;
        self.rejected = 0;
        let command = (packed >> 24) & 15;
        let assist = ((packed >> 4) & 3) as u8;
        if first || command == 1 {
            if assist == 3 && speed.abs() > 0.5 { self.rejected = 1; }
            else {
                if assist == 3 { self.traction_latched_off = true; }
                // Sport and persistent TRAC off are independent. An unrelated
                // selector or later tap cannot clear the engine-session latch.
                self.assist = if assist == 3 && self.assist == 1 { 1 } else { assist };
                self.rearmed = false;
                self.traction_requested = traction_requested;
                self.launch_slip_seen = false;
                self.launch_clear_s = 0.0;
            }
        }
        self.lights = (packed & 3) as u8;
        self.wipers = ((packed >> 2) & 3) as u8;
        self.washer = packed & (1 << 12) != 0;
        if command == 10 { self.wipe_remaining_s = 0.85; }
        if command == 5 && self.washer { self.wipe_remaining_s = 1.8; }
        let automatic = packed & (1 << 6) != 0;
        let gear = ((packed >> 7) & 15) as u8;
        let selection = (gear, automatic);
        if first || command == 2 || command == 11 || (selection != (self.gear, self.automatic) && self.rejected_gear != Some(selection)) {
            // Plain D asks the automatic to choose the ratio. An explicit
            // forward tap or manual selection instead has to clear redline.
            let forced_ratio = (1..=6).contains(&gear) && (!automatic || command == 11);
            if gear > 8 || (!automatic && gear == 8) || (forced_ratio && !ratio_allowed(gear)) {
                self.rejected = 1;
                self.rejected_gear = Some(selection);
            }
            else if (gear == 8 && speed.abs() > 0.5)
                || (gear == 7 && speed > 0.6)
                || (gear > 0 && gear < 7 && speed < -0.6) { self.rejected = 2; self.rejected_gear = Some(selection); }
            else { self.gear = gear; self.automatic = automatic; self.rejected_gear = None;
                if command==11 && automatic && (1..=6).contains(&gear) { self.forward_shift=Some(gear); }
            }
        }
        // A separate handbrake lever can latch at any speed; P itself is gated.
        if precise.is_none() && (command == 3 || (!self.precise_parking && self.rejected_gear != Some(selection) && self.rejected == 0)) {
            self.precise_parking = false;
            self.parking = packed & (1 << 11) != 0;
            // Old boolean clients imply full tension. New clients send detents
            // in the two high bits, shared with confirmed snapshots.
            self.parking_strength = if self.parking { ((packed >> 30) as u8).max(1) } else { 0 };
            if self.parking && packed >> 30 == 0 { self.parking_strength = 3; }
            self.parking_fraction = self.parking_strength as f32 / 3.0;
        }
        let cruise_enabled = packed & (1 << 13) != 0;
        if !cruise_enabled { self.cruise_target = None; self.last_target = None; }
        self.cruise_enabled = cruise_enabled;
        if command == 4 {
            match (packed >> 14) & 3 {
                1 if cruise_enabled && speed >= 40.0 / 3.6 && self.gear != 7 && self.gear != 8 => {
                    let target = speed.min(200.0 / 3.6); self.cruise_target = Some(target); self.last_target = Some(target);
                }
                2 if cruise_enabled && speed >= 32.0 / 3.6 && self.gear != 7 && self.gear != 8 => { self.cruise_target = self.last_target; }
                3 => { self.cruise_target = None; }
                1 | 2 => { self.rejected = 3; }
                _ => {}
            }
        }
        if command == 8 || command == 9 {
            if !cruise_enabled || self.gear == 7 || self.gear == 8 { self.rejected = 3; }
            else if let Some(target) = self.cruise_target {
                let change = if command == 8 { 1.6 / 3.6 } else { -1.6 / 3.6 };
                let target = (target + change).clamp(40.0 / 3.6, 200.0 / 3.6);
                self.cruise_target = Some(target); self.last_target = Some(target);
            } else if command == 9 && speed >= 40.0 / 3.6 {
                let target = speed.min(200.0 / 3.6); self.cruise_target = Some(target); self.last_target = Some(target);
            } else if command == 8 && speed >= 32.0 / 3.6 && self.last_target.is_some() {
                self.cruise_target = self.last_target;
            } else { self.rejected = 3; }
        }
    }

    pub fn receive_cabin(&mut self, packed: Option<u32>) {
        let Some(packed) = packed else {
            // A legacy packet cannot keep a momentary beam held by an earlier
            // producer. HVAC and the selected key position remain untouched.
            self.cabin_mask &= !(1 << 20);
            self.last_cabin_request = None;
            return;
        };
        if self.last_cabin_request == Some(packed) { return; }
        self.last_cabin_request = Some(packed);
        self.cabin_mask = (packed & 0x3f0) | (packed & 15).min(14) | (((packed>>16)&7).min(4)<<16) | (packed&((1<<19)|(1<<20)));
        // HVAC-only requests must never replay an old START or OFF command.
        if packed & (1 << 13) != 0 {
            self.key_override = true;
            self.key_position = ((packed >> 10) & 3) as u8;
            self.key_inserted = packed & (1 << 12) != 0;
            if !self.key_inserted { self.key_position = 0; }
        }
    }
    pub fn engine_request(&self, legacy: bool, running: bool) -> bool {
        if !self.key_override { return legacy; }
        self.key_inserted && match self.key_position { 3 => true, 2 => running, _ => false }
    }
    pub fn cabin_snapshot(&self, running: bool, requested: bool) -> u32 {
        let position = if self.key_override { self.key_position } else if running { 2 } else if requested { 3 } else { 0 };
        self.cabin_mask | ((position as u32) << 10) | ((self.key_inserted as u32) << 12)
            | ((self.key_override as u32) << 14) | (((self.wipe_remaining_s > 0.0) as u32) << 15)
    }
    pub fn cruise_target_kph(&self) -> Option<f32> { self.cruise_target.map(|speed|speed*3.6) }

    pub fn take_forward_shift(&mut self) -> Option<u8> { self.forward_shift.take() }

    pub fn parked(&self) -> bool { self.enabled && (self.parking || self.gear == 8) }
    pub fn parking_force(&self) -> f32 {
        if !self.enabled { 0.0 } else if self.gear == 8 { 1.0 } else { self.parking_fraction }
    }
    pub fn manual_gear(&self) -> Option<i32> {
        if !self.enabled || (self.automatic && self.gear > 0 && self.gear < 7) { None }
        else { Some(match self.gear { 7 => -1, 8 => 0, gear => gear as i32 }) }
    }
    pub fn tcs_enabled(&self, requested: bool) -> bool {
        if !self.enabled { return requested; }
        if self.traction_latched_off { return false; }
        match self.assist {
            1 => self.traction_requested,
            2 | 3 => false,
            _ => true,
        }
    }
    pub fn advance(&mut self, dt: f32, speed: f32, throttle: f32, brake: f32, handbrake: f32, running: bool) -> (f32, f32) {
        if dt.is_finite() && dt > 0.0 && dt <= 0.1 { self.wipe_remaining_s = (self.wipe_remaining_s - dt).max(0.0); }
        if self.key_override && self.key_position == 3 && running { self.key_position = 2; }
        if !self.enabled { return (throttle, brake); }
        if !running || brake > 0.01 || handbrake > 0.01 || self.parked() || throttle < -0.01 || speed < 32.0/3.6 {
            self.cruise_target = None;
        }
        if !running {
            self.last_target = None; self.assist = 0; self.traction_requested = true; self.rearmed = false;
            self.traction_latched_off = false; self.launch_slip_seen = false; self.launch_clear_s = 0.0;
        }
        if self.gear == 8 { return (0.0, brake); }
        if let Some(target) = self.cruise_target {
            if throttle > 0.1 { return (throttle, brake); }
            let error = target - speed;
            return ((0.04 + error * 0.18).clamp(0.0, 1.0), if error < -1.0 { (-error * 0.1).clamp(0.0, 0.45) } else { brake });
        }
        (throttle, brake)
    }
    pub fn launch_off(&self) -> bool {
        // Only Sport grants a single launch. In Normal the driver owns
        // the TRAC switch through any number of slip/recovery cycles.
        self.enabled && self.assist == 1 && !self.traction_latched_off && !self.traction_requested
    }
    /// Consume grounded drive saturation and the existing tire solver's slip state.
    /// Airborne frames cannot pretend that grip recovered; no speed timer,
    /// force, second physics step or client-authored wheelspin is introduced.
    pub fn observe_traction(&mut self, dt: f32, grounded: bool, slipping: bool, running: bool) {
        if !self.launch_off() || !running || !dt.is_finite() || dt <= 0.0 || dt > 0.1 { return; }
        if !grounded { self.launch_clear_s = 0.0; return; }
        if slipping { self.launch_slip_seen = true; self.launch_clear_s = 0.0; }
        else if self.launch_slip_seen {
            self.launch_clear_s += dt;
            if self.launch_clear_s >= 0.12 {
                self.rearmed = true; self.traction_requested = true;
                self.launch_slip_seen = false; self.launch_clear_s = 0.0;
            }
        }
    }
    pub fn flashing(&self) -> bool { self.cabin_mask & (1 << 20) != 0 }
    pub fn headlights(&self, running: bool) -> bool { self.flashing() || self.lights >= 2 || (self.lights == 1 && running) }
    pub fn cluster_mask(&self, handbrake: f32) -> u16 {
        (if self.flashing() || (self.enabled && self.lights == 3) { 1 << 3 } else { 0 })
            | (if self.cruise_enabled { 1 << 2 } else { 0 })
            | (if self.parked() || handbrake > 0.05 { 1 << 9 } else { 0 })
            | (if self.traction_active { 1 << 10 } else { 0 })
            | (if self.skid_seconds.iter().any(|&t| t >= SKID_CONFIRM_S) { 1 << 13 } else { 0 })
    }
    pub fn snapshot(&self) -> u32 {
        (self.lights as u32) | ((self.wipers as u32) << 2) | ((self.assist as u32) << 4)
            | ((self.automatic as u32) << 6) | ((self.gear as u32) << 7) | ((self.parking as u32) << 11)
            | ((self.washer as u32) << 12) | ((self.cruise_enabled as u32) << 13)
            | ((self.launch_off() as u32) << 14) | ((self.traction_latched_off as u32) << 15)
            | ((self.revision as u32) << 16)
            | ((self.cruise_target.is_some() as u32) << 24) | ((self.rearmed as u32) << 25)
            | ((self.parked() as u32) << 26) | ((self.rejected as u32) << 28)
            | ((self.enabled as u32) << 27)
            | ((self.parking_strength as u32) << 30)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn held_beam_restores_the_rotary_mode_and_does_not_replay_start() {
        let mut c = Cockpit::default();
        let key_on = 4 | 4096 | 8192 | (2 << 10);
        c.receive_cabin(Some(key_on));
        for mode in 0..=3 {
            c.receive(Some(packet(1, true, 0, 6, mode + 1) | mode), 0.0, true);
            c.receive_cabin(Some((key_on & !8192) | (1 << 20)));
            assert!(c.headlights(false));
            assert_ne!(c.cluster_mask(0.0) & 8, 0);
            assert_eq!(c.lights, mode as u8);
            assert_ne!(c.cabin_snapshot(false, false) & (1 << 20), 0);
            assert!(!c.engine_request(false, false));
            c.receive_cabin(Some(key_on & !8192));
            assert_eq!(c.headlights(false), mode >= 2);
            assert_eq!(c.headlights(true), mode >= 1);
            assert_eq!(c.cluster_mask(0.0) & 8 != 0, mode == 3);
        }
        c.receive_cabin(Some((key_on & !8192) | (1 << 20)));
        c.receive_cabin(None);
        assert!(!c.flashing(), "legacy packets release the temporary beam");
        c.receive_cabin(Some((key_on & !8192) | (1 << 20)));
        assert!(c.flashing(), "a new producer may hold the same word again");
    }
    #[test] fn extended_airflow_and_fan_roundtrip_without_replaying_start() {
        let mut c=Cockpit::default();let start=4|4096|8192|(3<<10);
        c.receive_cabin(Some(start));assert!(c.engine_request(false,false));
        c.advance(1.0/120.0,0.0,0.0,0.0,0.0,true);
        c.receive_cabin(Some((start & !8192)|(4<<16)|(1<<19)));
        let snapshot=c.cabin_snapshot(false,false);
        assert_eq!((snapshot>>16)&7,4);assert_ne!(snapshot&(1<<19),0);
        assert_eq!((snapshot>>10)&3,2);assert!(!c.engine_request(true,false));
        c.receive_cabin(Some(4|(7<<16)));assert_eq!((c.cabin_mask>>16)&7,4);
        assert_eq!(c.cabin_mask&(1<<19),0,"fan 4 clears when a lower mode is requested");
    }
    fn packet(gear:u32, automatic:bool, assist:u32, command:u32, revision:u32) -> u32 {
        (gear << 7) | ((automatic as u32) << 6) | (assist << 4) | (command << 24) | (revision << 16)
    }
    #[test]
    fn refused_downshift_acknowledges_the_packet_without_changing_the_ratio() {
        let mut c = Cockpit::default();
        c.receive(Some(packet(5, false, 0, 2, 1)), 30.0, true);
        let denied = packet(1, false, 0, 2, 2);
        c.receive_drive(Some(denied), Some(0.25), 30.0, true, |_| false);
        assert_eq!(c.manual_gear(), Some(5));
        assert_eq!((c.snapshot() >> 16) & 255, 2);
        assert_eq!((c.snapshot() >> 28) & 3, 1);
        assert_eq!(c.parking_force(), 0.25);
        c.receive_drive(Some(denied), None, 2.0, true, |_| true);
        assert_eq!(c.manual_gear(), Some(5), "no delayed shift on repeated input");
        c.receive(Some(packet(1, false, 0, 6, 3)), 2.0, true);
        assert_eq!(c.manual_gear(), Some(5), "lighting cannot replay a rejected selection");
        c.receive_drive(Some(packet(1, true, 0, 11, 4)), None, 30.0, true, |_| false);
        assert_eq!(c.take_forward_shift(), None);
        assert_eq!(c.manual_gear(), Some(5));
        c.receive_drive(Some(packet(1, true, 0, 2, 5)), None, 30.0, true, |_| false);
        assert_eq!(c.manual_gear(), None, "D leaves the ratio to the automatic");
        assert_eq!((c.snapshot() >> 28) & 3, 0);
    }

    #[test] fn precise_pressure_is_continuous_and_survives_other_commands_and_released_momentary_input() {
        let mut c=Cockpit::default();
        for (index, force) in [0.012, 0.137, 0.381, 0.678, 1.0].into_iter().enumerate() {
            c.receive_with_parking(Some(packet(1,true,0,3,index as u32+1)),Some(force),0.0,true);
            assert!((c.parking_force()-force).abs()<0.00001);
            assert_eq!(c.parking_strength,(force*3.0).ceil() as u8);
        }
        c.receive_with_parking(Some(packet(1,true,0,3,6)),Some(0.667),0.0,true);
        assert_eq!(c.snapshot()>>30,2,"rounded two-thirds must remain detent two");
        let gear=Some(packet(2,true,0,11,8));
        c.receive_with_parking(gear,Some(0.427),0.0,true);
        assert!((c.parking_force()-0.427).abs()<0.00001);
        c.receive_with_parking(gear,Some(0.431),0.0,true);
        assert!((c.parking_force()-0.431).abs()<0.00001,"precise state survives a reused packed word");
        c.advance(1.0/120.0,0.0,0.0,0.0,0.0,true);
        assert!((c.parking_force()-0.431).abs()<0.00001,"release keeps the cable latch");
        c.receive(Some(packet(2,true,0,6,9)),0.0,true);
        assert!((c.parking_force()-0.431).abs()<0.00001,"legacy light action cannot quantize pressure");
        c.receive_with_parking(Some(packet(2,true,0,3,10)),Some(0.0),0.0,true);
        assert_eq!(c.parking_force(),0.0);assert!(!c.parking);
    }
    #[test] fn precise_pressure_is_bounded_and_transmission_park_remains_independent() {
        let mut c=Cockpit::default();
        c.receive_with_parking(None,Some(0.9),0.0,true);assert!(!c.enabled);
        c.receive_with_parking(Some(packet(1,true,0,3,1)),Some(9.0),0.0,true);
        assert_eq!(c.parking_force(),1.0);
        c.receive_with_parking(Some(packet(1,true,0,3,2)),Some(-1.0),0.0,true);
        assert_eq!(c.parking_force(),0.0);
        c.receive_with_parking(Some(packet(1,true,0,3,3)|(1<<11)|(2<<30)),Some(f32::NAN),0.0,true);
        assert!((c.parking_force()-2.0/3.0).abs()<0.00001);
        c.receive_with_parking(Some(packet(8,true,0,2,4)),Some(0.0),0.0,true);
        assert_eq!(c.parking_fraction,0.0);assert_eq!(c.parking_force(),1.0);
    }
    #[test] fn assisted_forward_shift_is_consumed_once_and_does_not_lock_the_automatic() {
        let mut c=Cockpit::default();let p=packet(3,true,0,11,1);
        c.receive(Some(p),10.0,true);assert_eq!(c.take_forward_shift(),Some(3));assert_eq!(c.manual_gear(),None);
        c.receive(Some(p),10.0,true);assert_eq!(c.take_forward_shift(),None);
        c.receive(Some(packet(3,true,0,7,2)),10.0,true);assert_eq!(c.take_forward_shift(),None);
        c.receive(Some(packet(0,true,0,2,3)),10.0,true);assert_eq!(c.manual_gear(),Some(0));
        c.receive(Some(packet(2,true,0,11,4)),10.0,true);assert_eq!(c.take_forward_shift(),Some(2));assert_eq!(c.manual_gear(),None);
    }
    #[test] fn rejected_forward_override_cannot_replay_later_or_clear_the_cable_brake() {
        let mut c=Cockpit::default();let parking=(1<<11)|(2<<30);
        c.receive(Some(packet(1,true,0,3,1)|parking),0.0,true);assert_eq!(c.parking_strength,2);
        c.receive(Some(packet(4,true,0,11,2)|parking),-5.0,true);assert_eq!(c.take_forward_shift(),None);
        assert_eq!(c.gear,1);assert_eq!(c.parking_strength,2);
        c.receive(Some(packet(4,true,0,7,3)|parking),0.0,true);assert_eq!(c.take_forward_shift(),None);
        c.receive(Some(packet(4,true,0,11,4)|parking),0.0,true);assert_eq!(c.take_forward_shift(),Some(4));
        assert_eq!(c.parking_strength,2);
    }
    #[test] fn cabin_golden_word_and_hvac_do_not_replay_the_ignition() {
        let mut c=Cockpit::default();c.receive_cabin(Some(0x3ffe));
        assert_eq!(c.cabin_mask,1022);assert!(c.engine_request(false,false));
        assert_eq!(c.cabin_snapshot(false,true),1022|4096|16384|(3<<10));
        c.advance(1.0/120.0,0.0,0.0,0.0,0.0,true);
        assert_eq!((c.cabin_snapshot(true,true)>>10)&3,2);
        c.receive_cabin(Some(0x1ffd)); // same old START metadata, HVAC only
        assert_eq!((c.cabin_snapshot(false,false)>>10)&3,2);
        assert!(!c.engine_request(true,false),"ON cannot restart a stopped engine");
        assert_eq!(c.cabin_mask&15,13);
        c.receive_cabin(Some(0x3fff));assert_eq!(c.cabin_mask&15,14,"temperature is capped at 30 C");
    }
    #[test] fn key_positions_separate_accessory_power_from_a_momentary_starter() {
        let mut c=Cockpit::default();assert!(c.engine_request(true,false));
        for stage in 0..=2 {
            c.receive_cabin(Some(4|4096|8192|(stage<<10)));
            assert!(!c.engine_request(true,false),"OFF ACC ON must not crank");
            assert_eq!(c.engine_request(false,true),stage==2);
        }
        c.receive_cabin(Some(4|4096|8192|(3<<10)));assert!(c.engine_request(false,false));
        c.receive_cabin(Some(4|4096|8192|(2<<10)));assert!(!c.engine_request(true,false));
        c.receive_cabin(Some(4|8192|(3<<10)));assert!(!c.engine_request(true,true));
        assert_eq!((c.cabin_snapshot(false,false)>>10)&3,0,"no key means OFF");
        c.receive_cabin(None);assert!(!c.engine_request(true,true),"legacy requests cannot override a removed key");
    }
    #[test] fn single_wipe_is_timed_in_simulation_and_does_not_change_the_rotary_mode() {
        let mut c=Cockpit::default();let p=packet(1,true,0,10,1);
        c.receive(Some(p),0.0,true);assert_eq!(c.wipers,0);assert_ne!(c.cabin_snapshot(true,true)&32768,0);
        for _ in 0..60 { c.advance(1.0/120.0,0.0,0.0,0.0,0.0,true); }
        c.receive(Some(p),0.0,true); // repeated sender packets must not extend a wipe
        for _ in 0..60 { c.advance(1.0/120.0,0.0,0.0,0.0,0.0,true); }
        assert_eq!(c.cabin_snapshot(true,true)&32768,0);assert_eq!(c.wipers,0);
        c.receive(Some(packet(1,true,0,5,2)|(1<<12)),0.0,true);
        c.receive(Some(packet(1,true,0,5,3)),0.0,true);assert!(!c.washer);
        assert_ne!(c.cabin_snapshot(true,true)&32768,0,"washer release retains the drying wipe");
    }
    #[test] fn cruise_stalk_adjusts_once_per_revision_then_resumes_or_sets_with_speed_gates() {
        let mut c=Cockpit::default();let command=|action,rev| packet(1,true,0,action,rev)|(1<<13);
        c.receive(Some(command(9,1)),5.0,true);assert!(c.cruise_target.is_none());
        c.receive(Some(command(9,2)),20.0,true);assert_eq!(c.cruise_target_kph(),Some(72.0));
        let up=command(8,3);c.receive(Some(up),20.0,true);let target=c.cruise_target_kph().unwrap();
        assert!((target-73.6).abs()<0.001);c.receive(Some(up),20.0,true);assert_eq!(c.cruise_target_kph(),Some(target));
        c.receive(Some(command(9,4)),20.0,true);assert!((c.cruise_target_kph().unwrap()-72.0).abs()<0.001);
        c.advance(1.0/120.0,20.0,0.0,0.3,0.0,true);assert!(c.cruise_target.is_none());
        c.receive(Some(command(8,5)),8.0,true);assert!(c.cruise_target.is_none());
        c.receive(Some(command(8,6)),10.0,true);assert!((c.cruise_target_kph().unwrap()-72.0).abs()<0.001);
    }
    #[test] fn rejected_park_does_not_execute_when_an_unrelated_wiper_request_arrives_later() {
        let mut c=Cockpit::default();let p=packet(8,true,0,2,1)|(1<<11);
        c.receive(Some(p),15.0,true);assert!(!c.parked());
        let w=(p&0xffffff)|(7<<24)|(1<<2)|(1<<16);
        c.receive(Some(w),0.0,true);assert!(!c.parked());assert_eq!(c.wipers,1);
        c.receive(Some(packet(8,true,0,2,3)|(1<<11)),0.0,true);assert!(c.parked());
    }
    #[test] fn washer_release_and_fractional_parking_are_independent_of_gears_and_cruise() {
        let mut c=Cockpit::default();
        for level in 1..=3 {
            let p=packet(1,true,0,3,level)|(1<<12)|(1<<11)|(level<<30);
            c.receive(Some(p),0.0,true);assert!(c.washer);assert_eq!(c.parking_force(),level as f32/3.0);
            assert_eq!(c.snapshot()>>30,level);assert_eq!((c.snapshot()>>28)&3,0);
        }
        c.receive(Some(packet(1,true,0,4,5)|(3<<14)|(1<<11)|(2<<30)),0.0,true);
        assert!(!c.washer);assert_eq!(c.parking_force(),2.0/3.0);
        assert_eq!(c.advance(1.0/120.0,0.0,1.0,0.0,0.0,true).0,1.0);
        c.receive(Some(packet(1,true,0,3,6)),0.0,true);assert_eq!(c.parking_force(),0.0);
    }
    #[test] fn old_boolean_parking_packets_still_mean_full_cable_tension() {
        let mut c=Cockpit::default();c.receive(Some(packet(1,true,0,3,1)|(1<<11)),0.0,true);
        assert_eq!(c.parking_force(),1.0);assert_eq!(c.parking_strength,3);
    }
    #[test] fn legacy_controls_are_unchanged() {
        let mut c=Cockpit::default();c.receive(None,20.0,true);
        assert_eq!(c.advance(1.0/120.0,20.0,0.8,0.2,0.0,true),(0.8,0.2));
        assert!(c.tcs_enabled(true));assert!(!c.tcs_enabled(false));assert_eq!(c.manual_gear(),None);
    }
    #[test] fn park_and_reverse_are_rejected_at_speed_and_commands_are_deduplicated() {
        let mut c=Cockpit::default();let p=packet(8,true,0,2,1);c.receive(p.into(),15.0,true);
        assert_eq!(c.gear,1);assert!(!c.parked());assert_eq!((c.snapshot()>>28)&3,2);
        c.receive(p.into(),0.0,true);assert!(!c.parked());
        c.receive(packet(8,true,0,2,2).into(),0.0,true);assert!(c.parked());assert_eq!(c.parking_force(),1.0);
        c.receive(packet(7,false,0,2,3).into(),10.0,true);assert_eq!(c.gear,8);
        c.receive(packet(7,false,0,2,4).into(),0.0,true);assert_eq!(c.manual_gear(),Some(-1));
    }
    #[test]
    fn normal_trac_switch_survives_repeated_slips_and_can_be_toggled_back_on() {
        let mut c = Cockpit::default();
        let dt = 1.0 / 120.0;
        for (revision, selector, enabled) in [(1, 0, true), (2, 2, false), (3, 0, true)] {
            let request = packet(1, true, selector, 1, revision);
            for _ in 0..3 {
                for frame in 0..40 {
                    c.receive(Some(request), 10.0, enabled);
                    c.advance(dt, 10.0, 0.8, 0.0, 0.0, true);
                    c.observe_traction(dt, true, frame < 20, true);
                    assert_eq!(c.tcs_enabled(!enabled), enabled);
                    assert_eq!((c.snapshot() >> 4) & 3, selector);
                    assert_eq!(c.snapshot() & ((1 << 14) | (1 << 15) | (1 << 25)), 0);
                }
            }
        }
    }

    #[test]
    fn leaving_sport_cancels_launch_recovery_without_changing_the_chosen_trac_state() {
        let mut c = Cockpit::default();
        c.receive(Some(packet(1, true, 1, 1, 1)), 0.0, false);
        c.observe_traction(0.02, true, true, true);
        c.receive(Some(packet(1, true, 2, 1, 2)), 10.0, false);
        for _ in 0..10 { c.observe_traction(0.02, true, false, true); }
        assert!(!c.tcs_enabled(true));
        assert!(!c.launch_off());
        // An unrelated headlight command cannot move the selector.
        c.receive(Some(packet(1, true, 0, 6, 3)), 10.0, true);
        assert!(!c.tcs_enabled(true));
        c.advance(0.02, 0.0, 0.0, 0.0, 0.0, false);
        assert!(c.tcs_enabled(false));
        assert_eq!(c.assist, 0);
    }

    #[test] fn sport_launch_off_waits_for_a_grounded_slip_event_and_grip_recovery() {
        let mut c=Cockpit::default();c.receive(packet(1,true,1,1,1).into(),0.0,false);
        assert!(c.launch_off()); assert!(!c.tcs_enabled(true));
        for _ in 0..240 { c.advance(1.0/120.0,30.0,1.0,0.0,0.0,true);c.observe_traction(1.0/120.0,true,false,true); }
        assert!(!c.tcs_enabled(true), "speed and time alone cannot end launch mode");
        c.observe_traction(1.0/120.0,true,true,true);
        for _ in 0..40 { c.observe_traction(1.0/120.0,false,false,true); }
        assert!(!c.tcs_enabled(true), "airborne is not recovered traction");
        for _ in 0..10 { c.observe_traction(1.0/120.0,true,false,true); }
        assert!(!c.tcs_enabled(true), "one short grip sample cannot rearm");
        c.observe_traction(1.0/120.0,true,true,true);
        for _ in 0..15 { c.observe_traction(1.0/120.0,true,false,true); }
        assert!(c.tcs_enabled(false)); assert!(!c.launch_off()); assert_eq!(c.assist,1);
        assert_ne!(c.snapshot() & (1 << 25), 0);
        c.receive(packet(1,true,1,1,1).into(),0.0,false);
        assert!(c.tcs_enabled(false), "an identical held packet cannot replay a launch");
        c.receive(packet(1,true,1,1,2).into(),0.0,false);
        assert!(c.launch_off(), "a new explicit tap arms a new launch");
    }
    #[test] fn launch_recovery_preserves_sport_and_engine_off_resets_all_off_states() {
        let mut c=Cockpit::default();c.receive(packet(1,true,1,1,1).into(),0.0,false);
        assert!(!c.tcs_enabled(true));assert_eq!(c.assist,1);
        c.observe_traction(0.02,true,true,true);
        for _ in 0..10 {c.observe_traction(0.02,true,false,true);}
        assert!(c.tcs_enabled(false));assert_eq!(c.assist,1);
        c.receive(packet(1,true,3,1,2).into(),0.0,false);
        assert_eq!(c.assist,1);assert!(!c.tcs_enabled(true));assert_ne!(c.snapshot()&(1<<15),0);
        for _ in 0..20 {c.observe_traction(0.02,true,false,true);}
        c.receive(packet(1,true,0,1,3).into(),0.0,true);
        assert!(!c.tcs_enabled(true), "the engine-session latch survives taps and normal selector requests");
        c.advance(0.01,0.0,0.0,0.0,0.0,false);
        assert!(c.tcs_enabled(false));assert_eq!(c.snapshot()&((1<<14)|(1<<15)),0);
    }
    #[test] fn persistent_off_still_requires_a_stop_and_ignores_slip_and_speed_rearm() {
        let mut c=Cockpit::default();c.receive(packet(1,true,2,1,1).into(),0.0,false);
        c.receive(packet(1,true,3,1,2).into(),4.0,false);
        assert_eq!((c.snapshot()>>28)&3,1);assert_eq!(c.snapshot()&(1<<15),0);
        c.receive(packet(1,true,3,1,3).into(),0.0,false);
        for _ in 0..120 {c.advance(1.0/120.0,30.0,0.4,0.0,0.0,true);c.observe_traction(1.0/120.0,true,false,true);}
        assert!(!c.tcs_enabled(true));assert_ne!(c.snapshot()&(1<<15),0);assert!(!c.launch_off());
    }
    #[test] fn ignition_off_restores_normal_assists_and_unrelated_stale_requests_do_not_reenable_sport() {
        let mut c=Cockpit::default();c.receive(packet(1,true,3,1,1).into(),0.0,false);
        c.advance(1.0/120.0,0.0,0.0,0.0,0.0,false);assert_eq!(c.assist,0);assert!(c.tcs_enabled(false));
        c.receive(packet(1,true,3,7,2).into(),0.0,false);assert_eq!(c.assist,0);
        c.receive(packet(1,true,1,1,3).into(),0.0,true);assert_eq!(c.assist,1);
    }
    #[test] fn cruise_requires_speed_and_cancels_for_brakes_or_engine_off() {
        let mut c=Cockpit::default();let p=packet(1,true,0,4,1)|(1<<13)|(1<<14);
        c.receive(p.into(),0.0,true);assert!(c.cruise_target.is_none());assert_eq!((c.snapshot()>>28)&3,3);
        c.receive((p+(1<<16)).into(),15.0,true);assert_eq!(c.cruise_target,Some(15.0));
        assert!(c.advance(1.0/120.0,13.0,0.0,0.0,0.0,true).0>0.0);
        c.advance(1.0/120.0,15.0,0.0,0.2,0.0,true);assert!(c.cruise_target.is_none());
        c.receive((packet(1,true,0,4,3)|(1<<13)|(2<<14)).into(),15.0,true);assert!(c.cruise_target.is_some());
        c.advance(1.0/120.0,15.0,0.0,0.0,0.0,false);assert!(c.cruise_target.is_none());
    }
}
