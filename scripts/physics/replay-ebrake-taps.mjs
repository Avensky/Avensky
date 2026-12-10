/** Reproducible input timing replay against the server's standalone brake state machine. */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { clearAnalogSources, updateDeviceAnalog, handbrakeAtSend } from "../../frontend/src/store/input/deviceAnalog.ts";

const brake = fileURLToPath(new URL("../../avenlab-server/src/drift_brake.rs", import.meta.url));
const traces = [];
for (const hz of [30, 60]) {
  for (const [source, duration] of [["keyboard", 8], ["gamepad", 1000 / 120]]) {
    let missed = 0;
    for (let phase = 0; phase < 100; phase++) {
      clearAnalogSources();
      const packet = updateDeviceAnalog(source, { handbrake: 1, steer: .34 }, 0);
      const first = (phase + .5) * 1000 / hz / 100;
      const raw = [], buffered = [];
      for (let n = 0; n < 10; n++) {
        const now = first + n * 1000 / hz;
        if (now >= duration) updateDeviceAnalog(source, { handbrake: 0 }, now);
        const sample = handbrakeAtSend(packet, { kind: "car", speed: 19 }, now);
        for (let j = 0; j < 120 / hz; j++) {
          raw.push(packet.handbrake);
          buffered.push(sample);
        }
      }
      if (!raw.includes(1)) missed++;
      traces.push(`assert_eq!(entered(&[${raw}]), ${raw.includes(1)}); assert!(entered(&[${buffered}]));`);
    }
    console.log(source, hz, "Hz, raw misses per 100 phases:", missed);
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
        state.advance(1.0 / 120., sample as f32, true, true);
        entry |= state.pitch > 0.;
    }
    entry
}
#[test]
fn phase_replay() {
    ${traces.join("\n    ")}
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
