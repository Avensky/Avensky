interface Suspension {
  compressionMm?: number[] | null;
  normalForceN?: number[] | null;
}

export interface LapReport {
  identity?: { manifest: string; collision: string; mapRevision: string; worldId: number } | null;
  startedAt: string;
  routeKind?: "clockwise" | "palm" | "point-loma";
  lapDistanceM: number;
  status: string;
  phase: string;
  elapsedSeconds: number;
  distanceM: number;
  speedMph: number;
  issues: string[];
  error?: string;
  checkpoints: {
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
  routeBytes: ArrayBuffer | Uint8Array;
  signal: AbortSignal;
  onProgress(report: LapReport): void;
  onJournal(report: LapReport): void;
}): Promise<LapReport>;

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
}): Promise<StagingRoomStatus>;
