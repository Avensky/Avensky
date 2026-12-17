import { Euler, Matrix4, Quaternion, Vector3 } from "three";
import { trailerTire, trailerTrack } from "./recoveryTrailerModel.ts";

const radians = Math.PI/180;
const flipped = new Matrix4().makeRotationY(Math.PI);

// Build both transforms on the same interpolated timeline. Place the ball
// first, then rotate the tongue around it, including during pitch and roll.
export class RecoveryTrailerPose {
  readonly body = new Matrix4();
  readonly receiver = new Matrix4();
  private readonly local = new Matrix4();
  private readonly truck = new Quaternion();
  private readonly rotation = new Quaternion();
  private readonly angles = new Euler();
  private readonly pivot = new Vector3();
  private readonly position = new Vector3();
  private readonly travel = new Vector3();
  private readonly forward = new Vector3();
  private spin = 0;
  private initialized = false;

  update(xyz: readonly number[], xyzw: readonly number[], angles: readonly number[]) {
    this.truck.fromArray(xyzw);
    this.receiver.makeRotationFromQuaternion(this.truck).setPosition(xyz[0],xyz[1],xyz[2]);
    this.angles.set(angles[1]*radians, angles[0]*radians, angles[2]*radians, "YXZ");
    this.rotation.setFromEuler(this.angles).premultiply(this.truck);
    this.pivot.set(0,-.54,-3.14).applyQuaternion(this.truck);
    this.travel.copy(this.position);
    this.position.fromArray(xyz).add(this.pivot)
      .sub(this.pivot.set(0,-.10,4.20).applyQuaternion(this.rotation));
    this.body.makeRotationFromQuaternion(this.rotation).setPosition(this.position);
    this.travel.subVectors(this.position,this.travel);
    // A relocation must not play as hundreds of wheel revolutions.
    if (this.initialized && this.travel.lengthSq()<36) {
      this.forward.set(0,0,1).applyQuaternion(this.rotation);
      this.spin = (this.spin + this.travel.dot(this.forward)/trailerTire) % (Math.PI*2);
    }
    this.initialized = true;
    return this.body;
  }

  wheel(side: number, z: number) {
    // Rotate around the deck's lateral axis before mirroring the hub outwards.
    this.local.makeRotationX(this.spin);
    if (side<0) this.local.multiply(flipped);
    return this.local.setPosition(side*trailerTrack/2,-.33,z).premultiply(this.body);
  }
}
