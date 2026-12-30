interface Suspension {
  compressionMm?: number[] | null;
  normalForceN?: number[] | null;
}

interface MovementReport {
  frames: number;
  minGrounded: number;
  maxLaneErrorM: number;
  peakMph: number;
  travelM: number;
  lengthM: number;
  wheels: Record<string, Suspension>;
}

export type PalmMovement = "inside" | "outside" | "left" | "outsideLeft" | "straight" | "west" | "east" | "flyoverLeft" | "flyoverRight";

export interface LapReport {
  identity?: { manifest: string; collision: string; mapRevision: string; worldId: number } | null;
  startedAt: string;
  routeKind?: "clockwise" | "palm" | "point-loma" | "exit-5a-inside" | "exit-5a-outside" | "palm-north-left" | "palm-north-outside-left" | "palm-north-straight" | "palm-avenue-west" | "palm-avenue-east" | "palm-flyover-left" | "palm-flyover-right";
  lapDistanceM: number;
  status: string;
  phase: string;
  elapsedSeconds: number;
  distanceM: number;
  speedMph: number;
  issues: string[];
  error?: string;
  checkpoints: {
    palmAvenue?: MovementReport & {
      lane: "west" | "east";
      junctions: string[];
      junctionCount: number;
    };
    exit5a?: MovementReport & {
      lane: "inside" | "outside";
      bendFrames: number;
      westboundFrames: number;
    };
    palmFlyover?: MovementReport & {
      lane: "flyoverLeft" | "flyoverRight";
      returnFrames: number;
      mainlineFrames: number;
      runoutFrames: number;
    };
    palmNorth?: MovementReport & {
      lane: "left" | "outsideLeft" | "straight";
      signalFrames: number;
      outboundFrames: number;
    };
    pointLoma?: {
      wheels: Record<string,Suspension>;
      lapSeconds: number | null;
      peakMph: number;
      minGrounded: number;
      frames: number;
      underpasses: Record<string,number>;
    };
    bridge: Suspension;
    palm: Suspension & {
      status?: string;
      crestWheelForces?: {
        apexOffsetM: number;
        wheels: Record<string, { grounded: boolean; normalForceN: number; compressionMm: number }>;
      } | null;
    };
    turn: { onset?: { speedMph: number } | null; brakingDistanceM?: number | null };
  };
}

export function runStagingLap(options: {
  signal: AbortSignal;
  onReceipt?(receipt: Record<string,unknown>):void;
  onFrame?(frame: {position:number[]; rotation:number[]; wheels?:unknown[]}):void;
  onProgress(report: LapReport): void;
  onJournal(report: LapReport): void;
} & (
  | { routeBytes: ArrayBuffer | Uint8Array; exitLane?: never }
  | { exitLane: PalmMovement; routeBytes?: never }
)): Promise<LapReport>;

export interface StagingRoomStatus {
  regionalWorldId: number | null;
  mainWorldId: number | null;
  garageWorldId: number | null;
  currentWorldId: number | null;
  activeCharacterName: string | null;
  gameMaster: boolean;
  worldName: string | null;
  listed: boolean | null;
  locked: boolean | null;
  map: string | null;
  mode: string | null;
  eligible: boolean;
  selected: boolean;
  pavement?: {
    step: number;
    total: number;
    covered: number;
    joined: number;
    missing: string[];
    gaps: string[];
    widths: string[];
    identity: { manifest: string; collision: string; mapRevision: string; worldId: number };
  };
}

export function inspectStagingWorld(options: {
  signal: AbortSignal;
  expectedWorldId?: number;
  checkPavement?: boolean;
  onView?(receipt: Record<string,unknown>):void;
}): Promise<StagingRoomStatus>;
