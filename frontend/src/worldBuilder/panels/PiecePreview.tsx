import { Html } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { Suspense, useEffect, useRef, useState } from "react";
import { pieceById, type LayoutObject } from "../document/layoutDocument";
import { localBounds } from "../roads/layoutSnapping";
import { PieceModel } from "../scene/LayoutMeshes";
import { ModelPreviewStage } from "./ModelPreviewStage";

function PreviewScene({
  item,
  collision,
  cutaway,
}: {
  item: LayoutObject;
  collision: boolean;
  cutaway: boolean;
}) {
  const b = localBounds(item),
    center = b.min.map((n, i) => (n + b.max[i]) / 2) as [
      number,
      number,
      number,
    ],
    span = Math.max(...item.size),
    preview =
      item.model && cutaway
        ? {
            ...item,
            model: {
              ...item.model,
              visible: { ...item.model.visible, roof: false },
            },
          }
        : item;
  return (
    <>
      <ModelPreviewStage center={center} span={span} />
      <group scale={item.size}>
        <PieceModel
          item={preview}
          wireframe={collision}
          collisionOnly={collision}
          forceDetail
        />
      </group>
    </>
  );
}
export default function PiecePreview({
  pieceId,
  onClose,
  onPlace,
}: {
  pieceId: string;
  onClose: () => void;
  onPlace?: () => void;
}) {
  const piece = pieceById(pieceId)!,
    [collision, setCollision] = useState(true),
    [cutaway, setCutaway] = useState(false),
    dialog = useRef<HTMLElement>(null);
  const item: LayoutObject = {
    id: "piece-preview",
    name: piece.label,
    piece: piece.id,
    position: [0, 0, 0],
    size: piece.size,
    yaw: 0,
    color: piece.color,
    locked: false,
    solid: piece.solid !== false,
    parts: piece.parts,
    ...(piece.road ? { road: piece.road } : {}),
    ...(piece.model ? { model: piece.model } : {}),
    ...(piece.vehicle ? { vehicle: piece.vehicle } : {}),
  };
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.querySelector<HTMLButtonElement>("button")?.focus();
    return () => previous?.focus();
  }, []);
  return (
    <div className="le-modal-backdrop le-preview-backdrop">
      <section
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-label={`Preview ${piece.label}`}
        className="le-piece-preview"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            onClose();
          } else if (e.key === "Tab") {
            const buttons = [
                ...(dialog.current?.querySelectorAll<HTMLElement>(
                  "button,input",
                ) ?? []),
              ],
              first = buttons[0],
              last = buttons.at(-1);
            if (e.shiftKey && document.activeElement === first) {
              e.preventDefault();
              last?.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
              e.preventDefault();
              first?.focus();
            }
          }
        }}
      >
        <header>
          <div>
            <span className="le-small-label">PIECE PREVIEW</span>
            <h2>{piece.label}</h2>
          </div>
          <button aria-label="Close piece preview" onClick={onClose}>
            ×
          </button>
        </header>
        <div className="le-piece-view">
          <Canvas
            frameloop="demand"
            dpr={[1, 1.5]}
            gl={{ antialias: true }}
            fallback={
              <p>
                3D preview unavailable. Item metadata remains available.
              </p>
            }
          >
            <Suspense
              fallback={
                <Html center>
                  <span className="le-muted" style={{ whiteSpace: "nowrap" }}>
                    Loading preview…
                  </span>
                </Html>
              }
            >
              <PreviewScene
                item={item}
                collision={collision}
                cutaway={cutaway}
              />
            </Suspense>
          </Canvas>
          <span className="le-preview-hint">
            Drag to orbit · Scroll to zoom
          </span>
        </div>
        <div className="le-preview-controls">
          <label className="le-check">
            <input
              aria-label="Preview collisions"
              type="checkbox"
              checked={collision}
              onChange={(e) => setCollision(e.target.checked)}
            />
            <span>Collision surfaces</span>
          </label>
          {piece.model && (
            <label className="le-check">
              <input
                aria-label="Preview cutaway"
                type="checkbox"
                checked={cutaway}
                onChange={(e) => setCutaway(e.target.checked)}
              />
              <span>Roof cutaway</span>
            </label>
          )}
          <span>{piece.size.map((n) => n.toFixed(2)).join(" × ")} m</span>
        </div>
        <footer>
          <div className="le-preview-origin">
            <span><strong>PACK</strong> · {piece.collection ?? "AvenLab Core"}</span>
            {piece.source && <span><strong>SOURCE</strong> · {piece.source}</span>}
          </div>
          <p>{piece.description}</p>
          {onPlace && <button className="le-primary" onClick={onPlace}>
            Place this piece
          </button>}
        </footer>
      </section>
    </div>
  );
}
