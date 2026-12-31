/** Reproducible input timing replay against the server's standalone brake state machine. */
import { execFileSync } from "node:child_process";
import { readFileSync, mkdtempSync, rmSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { clearAnalogSources, updateDeviceAnalog, handbrakeAtSend, releaseDeviceAnalog, E_BRAKE_MIN_TAP_MS } from "../../frontend/src/store/input/deviceAnalog.ts";

const brake = fileURLToPath(new URL("../../avenlab-server/src/drift_brake.rs", import.meta.url));
const physics = readFileSync(new URL("../../avenlab-server/src/physics.rs", import.meta.url), "utf8");
const simulationHz = Number(physics.match(/const SIMULATION_HZ: f64 = ([0-9.]+);/)?.[1]);
if (!(simulationHz > 0) || simulationHz % 60 !== 0) throw Error("Expected whole simulation ticks per send");
// One Rust assertion per distinct trace keeps compilation bounded.
const traces = new Set();
console.log("Server physics Hz:", simulationHz);
for (const hz of [30, 60]) {
  for (const [source, duration] of [["keyboard", 8], ["gamepad", 1000 / 120], ["ebrake-pull", E_BRAKE_MIN_TAP_MS]]) {
    let missed = 0;
    const touch = source === "ebrake-pull";
    const ticks = new Set();
    for (let phase = 0; phase < 100; phase++) {
      clearAnalogSources();
      // Model the moving lever's existing minimum independently of touch steering.
      const steer = source === "keyboard" ? 1 : .34;
      updateDeviceAnalog(touch ? "touch-steering" : source, { steer }, 0);
      const packet = updateDeviceAnalog(source, { handbrake: 1 }, 0);
      const first = (phase + .5) * 1000 / hz / 100;
      const raw = [], buffered = [];
      for (let n = 0; n < 10; n++) {
        const now = first + n * 1000 / hz;
        if (now >= duration) {
          if (touch) releaseDeviceAnalog(source);
          else updateDeviceAnalog(source, { handbrake: 0 }, duration);
        }
        if (packet.steer !== steer) throw Error("Cable pull changed steering");
        const sample = handbrakeAtSend(packet, { kind: "vehicle", vehicle_id: "brz", speed: 19 }, now);
        for (let j = 0; j < simulationHz / hz; j++) {
          raw.push(packet.handbrake);
          buffered.push(sample);
        }
      }
      if (!raw.includes(1)) missed++;
      ticks.add(buffered.filter(Boolean).length);
      traces.add(`assert_eq!(entered(&[${raw}]), ${raw.includes(1)}); assert!(entered(&[${buffered}]));`);
    }
    console.log(source, hz, "Hz, raw misses per 100 phases:", missed, "buffered ticks:", [...ticks].sort());
  }
}

// The harness models an already eligible turn with ideal delivery. It cannot
// test device polling misses, real transport loss, suspension or vehicle yaw.
const harness = `
#[path=${JSON.stringify(brake)}] mod drift;
fn entered(frames: &[u8]) -> bool {
    let mut state = drift::DriftBrake::default();
    let mut entry = false;
    for &sample in frames {
        state.advance(1.0 / ${simulationHz}.0, sample as f32, true, true);
        entry |= state.pitch > 0.;
    }
    entry
}
#[test]
fn phase_replay() {
    ${[...traces].join("\n    ")}
}`;
const dir = mkdtempSync(join(tmpdir(), "avensky-brake-"));
const exe = join(dir, process.platform === "win32" ? "replay.exe" : "replay");
try {
  execFileSync("rustc", ["--test", "-", "-o", exe], { input: harness, stdio: ["pipe","inherit","inherit"] });
  execFileSync(exe, [], { stdio: "inherit" });
} finally {
  rmSync(exe, { force: true });
  rmSync(join(dir, "replay.pdb"), { force: true });
  rmdirSync(dir);
}
