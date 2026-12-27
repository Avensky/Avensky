interface Suspension {
  compressionMm?: number[] | null;
  normalForceN?: number[] | null;
}

export interface LapReport {
  startedAt: string;
  routeKind?: "clockwise" | "palm";
  status: string;
  phase: string;
  elapsedSeconds: number;
  distanceM: number;
  speedMph: number;
  issues: string[];
  error?: string;
  checkpoints: {
    bridge: Suspension;
    palm: Suspension & {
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
