// Feed the same editor controller the server car's actual pose every tick.
// The server owns the body and tires. Only controls travel back to it.
import { createInterface } from "node:readline";
import { driveLane, pilotCourse } from "../../src/navigation/lanes/lanePilot.ts";

const lines = createInterface({input:process.stdin});
let course, metres = 0;
for await (const line of lines) {
  if (!course) {
    const points = JSON.parse(line).map(([x,y,z])=>({x,y,z}));
    course = pilotCourse({points}, true);
    continue;
  }
  const [x,z,yaw,speed] = JSON.parse(line);
  const control = driveLane(course, {x,z,yaw,speed}, metres);
  metres = control.metres;
  const p = course.sample(metres);
  console.log(JSON.stringify([control.steering, control.throttle, control.brake, metres,
    Math.hypot(p.x-x, p.z-z), control.finished]));
  if (control.finished) break;
}
