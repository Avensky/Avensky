import { Component, lazy, Suspense, useState, type ReactNode } from "react";
import { worldEntryFailure } from "../alpha/worldEntryLoading";
import { failWorldEntry } from "./tools/FirstFrameReady";
import type { WorldEntryTarget } from "./tools/worldEntryReadiness";

class WorldEntryBoundary extends Component<{ target: WorldEntryTarget | null; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  private recovered = false;
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) {
    // A failed commit can report several child effects (or StrictMode's replay).
    // They belong to the same terminated attempt, whose menu is already back.
    if (this.recovered) return;
    const failure = worldEntryFailure(error);
    // Recovery belongs to the covered entry attempt. Errors after its first
    // ready frame retain the application's normal error handling.
    this.recovered = failWorldEntry(this.props.target, failure.error, failure.reloadRequired);
    if (!this.recovered) throw error;
  }
  render() { return this.state.failed ? null : this.props.children; }
}

/** A rejected lazy component caches its failure. Each new entry owns a fresh
 * lazy instance, so returning through the existing Retry path can load again. */
export function WorldEntryScene({ screen, editorOpen, target, children }: {
  screen: "sandbox" | "world_builder"; editorOpen: boolean;
  target: WorldEntryTarget | null; children?: ReactNode;
}) {
  const [Contents] = useState(() => lazy(() => import("./WorldContents")));
  return <WorldEntryBoundary target={target}>
    <Suspense fallback={null}>
      <Contents screen={screen} editorOpen={editorOpen} />
      {children}
    </Suspense>
  </WorldEntryBoundary>;
}
