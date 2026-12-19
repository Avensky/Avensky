import { StormPath } from "./StormPath";
import { kitOutline, insideOutline } from "../mapKit/plan";
import { kitAsset } from "../mapKit/catalog";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import {
  footprint,
  partTransform,
  pieceById,
  snap,
  type LayoutObject,
  type V3,
  type WorldLayout,
} from "../document/layoutDocument";
import {
  editableBoxes,
  planPoint,
  type PlanBounds,
} from "../document/mapDocument";
import type { LayoutSpawn } from "../document/spawnDocument";
import { modelAsset, modelSolid } from "../models/modelCatalog";
import { SHOPPING_MALL_ID, shoppingMallAssets } from "../models/shoppingMallCatalog";
import { ShoppingMallPlan } from "../models/ShoppingMallPlan";
import {
  localBounds,
  snapLayoutPosition,
  type LayoutSnapLock,
} from "../roads/layoutSnapping";
import { roadAsset, roleSolid, roleVisible } from "../roads/roadCatalog";
import { useValleyPreview } from "../state/excavationPreview";
import { useBuilderStore } from "../state/builderStore";
import { scopeBounds, scopeObjects } from "../document/layoutScopes";
import { useWorldEditorNavigation } from "../state/worldEditorNavigation";
import {
  useEditorPalette,
  useEditorPreferences,
} from "../state/editorPreferences";
import { layoutAction, useLayoutStore } from "../state/layoutStore";
import { createWorldViewPublisher, pinchPlanView, WORLD_CAMERA_EVENT, worldCameraValue, worldViewSnapshot,
  zoomPlanView, type PlanPinch, type PlanTouchPoint } from "./worldViewCamera";

function planFrame(
  objects: LayoutObject[],
  cell?: [number, number],
  tight = false,
  spawns: LayoutSpawn[] = [],
): PlanBounds {
  const points = [
      ...objects.flatMap(footprint),
      ...spawns.map((p) => [p.position[0], p.position[2]]),
    ],
    xs = points.map((p) => p[0]),
    zs = points.map((p) => p[1]);
  const x =
      tight && points.length
        ? Math.min(...xs)
        : Math.min(cell ? -cell[0] / 2 : -35, ...xs),
    z =
      tight && points.length
        ? Math.min(...zs)
        : Math.min(cell ? -cell[1] / 2 : -35, ...zs);
  const width =
      (tight && points.length
        ? Math.max(...xs)
        : Math.max(cell ? cell[0] / 2 : 35, ...xs)) - x,
    depth =
      (tight && points.length
        ? Math.max(...zs)
        : Math.max(cell ? cell[1] / 2 : 35, ...zs)) - z;
  const pad = tight ? Math.max(3, Math.max(width, depth) * 0.15) : 10;
  return {
    x: x - pad,
    z: z - pad,
    width: width + pad * 2,
    depth: depth + pad * 2,
  };
}
const pointsFor = (o: LayoutObject) =>
  footprint(o)
    .map((p) => p.join(","))
    .join(" ");
function PieceFootprint({
  item,
  ghost = false,
  collisionOnly = false,
}: {
  item: LayoutObject;
  ghost?: boolean;
  collisionOnly?: boolean;
}) {
  const kit = kitAsset(item.piece);
  const outline = kitOutline(item);
  if (item.terrain) return collisionOnly && !item.solid ? null : <polygon points={pointsFor(item)}
    fill={collisionOnly ? "none" : item.color} fillOpacity={ghost ? .45 : .85}
    stroke={collisionOnly ? "#4ce2b0" : "none"} strokeWidth=".6" vectorEffect="non-scaling-stroke"/>;
  if (kit) return collisionOnly && !item.solid ? null : <polygon
    points={outline ? outline.map(p=>p.join(",")).join(" ") : pointsFor(item)}
    transform={outline ? `translate(${item.position[0]} ${item.position[2]}) rotate(${-item.yaw})` : undefined}
    fill={collisionOnly ? "none" : item.color} fillOpacity={ghost ? .45 : 1}
    stroke={collisionOnly ? "#4ce2b0" : "#0b1926"} strokeWidth=".6" vectorEffect="non-scaling-stroke"/>;
  if (item.vehicle) {
    return collisionOnly ? null : (
      <g
        transform={`translate(${item.position[0]} ${item.position[2]}) rotate(${-item.yaw}) scale(${item.size[0]} ${item.size[2]})`}
        opacity={ghost ? 0.5 : 1}
      >
        <rect
          x="-.48"
          y="-.48"
          width=".96"
          height=".96"
          rx=".12"
          fill={item.color}
        />
        <rect x="-.38" y="-.2" width=".76" height=".42" fill="#21384b" />
        <path
          d="m-.15 -.3 .15-.12 .15 .12"
          fill="none"
          stroke="#d4efff"
          strokeWidth=".05"
        />
      </g>
    );
  }
  if (item.model) {
    const a = modelAsset(item.model.asset)!;
    if (item.model.asset === SHOPPING_MALL_ID) {
      const mall = shoppingMallAssets[0];
      return mall ? <ShoppingMallPlan asset={mall} item={item} ghost={ghost} collisionOnly={collisionOnly}/> : null;
    }
    return (
      <g
        transform={`translate(${item.position[0]} ${item.position[2]}) rotate(${-item.yaw}) scale(${item.size[0] / a.size[0]} ${item.size[2] / a.size[2]})`}
        opacity={ghost ? 0.5 : 1}
      >
        {a.colliders
          .filter((c) =>
            collisionOnly
              ? item.solid && modelSolid(c.role, item.model!)
              : item.model!.visible[c.role],
          )
          .map((c) => (
            <path
              key={c.role}
              d={c.indices
                .map(
                  (tri) =>
                    tri
                      .map(
                        (index, k) =>
                          `${k ? "L" : "M"}${c.vertices[index][0]} ${c.vertices[index][2]}`,
                      )
                      .join("") + "Z",
                )
                .join("")}
              fill={
                collisionOnly
                  ? "none"
                  : c.role === "floor"
                    ? "#385674"
                    : c.role === "roof"
                      ? "#91a7b1"
                      : "#61899c"
              }
              fillOpacity={c.role === "roof" ? 0.25 : 1}
              stroke={collisionOnly ? "#4ce2b0" : "#0b1926"}
              strokeWidth=".6"
              vectorEffect="non-scaling-stroke"
            />
          ))}
      </g>
    );
  }
  if (item.road) {
    const asset = roadAsset(item.road.asset)!,
      r = -item.yaw;
    return (
      <g
        transform={`translate(${item.position[0]} ${item.position[2]}) rotate(${r}) scale(${item.size[0] / asset.size[0]} ${item.size[2] / asset.size[2]})`}
        opacity={ghost ? 0.5 : 1}
      >
        {asset.colliders
          .filter((c) =>
            collisionOnly
              ? item.solid && roleSolid(c.role, item.road!)
              : roleVisible(c.role, item.road!.variant),
          )
          .map((c) => (
            <path
              key={c.role}
              d={c.indices
                .map(
                  (tri) =>
                    tri
                      .map(
                        (index, k) =>
                          `${k ? "L" : "M"}${c.vertices[index][0]} ${c.vertices[index][2]}`,
                      )
                      .join("") + "Z",
                )
                .join("")}
              fill={
                collisionOnly
                  ? "none"
                  : c.role === "surface"
                    ? "#33475d"
                    : "#889ca5"
              }
              stroke={collisionOnly ? "#50e5b2" : "none"}
              strokeWidth=".5"
              vectorEffect="non-scaling-stroke"
            />
          ))}
      </g>
    );
  }
  return (
    <g opacity={ghost ? 0.5 : 1}>
      {item.parts
        .filter((p) => !collisionOnly || (item.solid && p.solid !== false))
        .map((part, i) => {
          const t = partTransform(item, part),
            local = {
              ...item,
              position: [t.position[0], 0, t.position[2]] as V3,
              size: t.size,
            };
          return (
            <polygon
              key={i}
              points={pointsFor(local)}
              fill={
                collisionOnly
                  ? "none"
                  : ghost
                    ? "#64e3bf"
                    : (part.color ?? item.color)
              }
              stroke={collisionOnly ? "#4ce2b0" : "#0b1926"}
              strokeWidth={collisionOnly ? "1" : ".5"}
              vectorEffect="non-scaling-stroke"
            />
          );
        })}
      {item.piece === "ramp" && (
        <path
          d={`M${item.position[0]} ${item.position[2] + item.size[2] * 0.3}v${-item.size[2] * 0.6}m-1 2 1-2 1 2`}
          transform={`rotate(${-item.yaw},${item.position[0]},${item.position[2]})`}
          fill="none"
          stroke="#f3edcf"
          strokeWidth="1.5"
          vectorEffect="non-scaling-stroke"
        />
      )}
    </g>
  );
}
export function LayoutPlan() {
  const source = useBuilderStore((s) => s.doc),
    reference = useMemo(() => (source ? editableBoxes(source) : []), [source]);
  const preferences = useEditorPreferences(),
    palette = useEditorPalette();
  const doc = useLayoutStore((s) => s.doc),
    selected = useLayoutStore((s) => s.selected),
    placing = useLayoutStore((s) => s.placing),
    yaw = useLayoutStore((s) => s.placementYaw),
    cursor = useLayoutStore((s) => s.cursor),
    tool = useLayoutStore((s) => s.tool),
    grid = useLayoutStore((s) => s.snap);
  const placementPreview = useValleyPreview(s => s.preview?.base === doc ? s.preview : null);
  const previewPieces = placementPreview?.addedPieces, driveway = placementPreview?.driveway;
  const stormStrip = doc?.tornadoRoute && doc.objects.find(o => o.id === doc.tornadoRoute?.objectId);
  const navigation = useLayoutStore(s=>s.navigation);
  const requestedScope = useWorldEditorNavigation(s => s.scopeId);
  const scope = doc?.groups?.some(group => group.id === requestedScope) ? requestedScope : null;
  const wireframe = useLayoutStore((s) => s.wireframe),
    focus = useLayoutStore((s) => s.focus),
    selectedSpawn = useLayoutStore((s) => s.selectedSpawn);
  const place = useLayoutStore(s => s.focus === "place" ? s.focusedPlace : null);
  const [view, setView] = useState(() => {
    if (place) {
      const { center, radius } = place;
      return { x: center[0]-radius, z: center[2]-radius, width: radius*2, depth: radius*2 };
    }
    if (doc && scope && focus !== "selected") {
      const bounds = scopeBounds(doc, scope);
      if (bounds) return { x: bounds.min[0] - 8, z: bounds.min[2] - 8,
        width: Math.max(10, bounds.max[0] - bounds.min[0]) + 16,
        depth: Math.max(10, bounds.max[2] - bounds.min[2]) + 16 };
    }
    return planFrame(
      focus === "selected" && selected
        ? (doc?.objects.filter((o) => o.id === selected) ?? [])
        : (doc?.objects ?? []),
      doc?.base === "overlay" && source && focus !== "selected"
        ? source.cell
        : undefined,
      focus === "selected",
      focus === "selected" && selectedSpawn
        ? doc?.spawns?.filter((p) => p.id === selectedSpawn)
        : doc?.spawns,
    );
  });
  const maximum = Math.max(2000, ...(source?.cell ?? [])) * 3;
  const viewRef = useRef(view);
  useLayoutEffect(() => { viewRef.current = view; }, [view]);
  const svg = useRef<SVGSVGElement>(null);
  const viewPublisher = useRef<ReturnType<typeof createWorldViewPublisher> | null>(null);
  useEffect(() => {
    const publisher = createWorldViewPublisher(() => {
      const current = viewRef.current;
      return worldViewSnapshot("plan", current.width, 10, maximum,
        [current.x + current.width / 2, useLayoutStore.getState().cursor[1], current.z + current.depth / 2],
        null, Math.max(current.width, current.depth));
    });
    viewPublisher.current = publisher; publisher.change(true);
    return () => {
      publisher.dispose();
      if (viewPublisher.current === publisher) viewPublisher.current = null;
    };
  }, [maximum]);
  useEffect(() => { viewPublisher.current?.change(); }, [view, cursor]);
  useEffect(() => {
    const zoom = (event: Event) => {
      setView(value => {
        const width = worldCameraValue((event as CustomEvent<unknown>).detail, value.width, 10, maximum);
        return width === null ? value : zoomPlanView(value, width, 10, maximum);
      });
    };
    window.addEventListener(WORLD_CAMERA_EVENT, zoom);
    return () => window.removeEventListener(WORLD_CAMERA_EVENT, zoom);
  }, [maximum]);
  const [framedPreview, setFramedPreview] = useState(previewPieces);
  if (framedPreview !== previewPieces) {
    setFramedPreview(previewPieces);
    if (previewPieces?.length) setView(planFrame(previewPieces, undefined, true));
  }
  const magnetLock = useRef<LayoutSnapLock | null>(null);
  const magnetic = (item: LayoutObject, position: V3) => {
    const state = useLayoutStore.getState();
    if (!state.magnet) return {position, yaw:item.yaw};
    const result = snapLayoutPosition(
      item,
      position,
      state.doc?.objects ?? [],
      state.snapBasis,
      state.magnetRadius,
      magnetLock.current,
    );
    magnetLock.current = result.lock;
    return result;
  };
  const selection = useRef<SVGGElement>(null),
    ghost = useRef<SVGGElement>(null);
  const drag = useRef<{
    pointer: number;
    doc: WorldLayout;
    item: LayoutObject;
    start: [number, number];
    next: V3;
    yaw: number;
  } | null>(null);
  const pan = useRef<{
    pointer: number;
    start: [number, number];
    view: PlanBounds;
  } | null>(null);
  const touches = useRef(new Map<number, PlanTouchPoint>());
  const pinch = useRef<{ sample: PlanPinch; ids: [number, number] } | null>(null);
  const pinched = useRef(false);
  const touchSelection = useRef<{ doc: WorldLayout; selected: string | null; spawn: string | null } | null>(null);
  const touchTap = useRef<{ pointer: number; doc: WorldLayout; placing: string | null; start: PlanTouchPoint; point: [number, number] } | null>(null);
  const cancelEdit = useCallback(() => {
    drag.current = null;
    pan.current = null;
    magnetLock.current = null;
    selection.current?.removeAttribute("transform");
  }, []);
  const cancel = useCallback(() => {
    cancelEdit(); touchTap.current = null; pinch.current = null; pinched.current = false; touchSelection.current = null;
    const captured = [...touches.current.keys()]; touches.current.clear();
    for (const id of captured) if (svg.current?.hasPointerCapture?.(id)) svg.current.releasePointerCapture(id);
    viewPublisher.current?.change(true);
  }, [cancelEdit]);
  useEffect(() => {
    const hidden = () => {
      if (document.visibilityState === "hidden") cancel();
    };
    const abort = (e: Event) => {
      if (drag.current || pan.current || touches.current.size) {
        cancel();
        e.preventDefault();
      }
    };
    window.addEventListener("avenlab:cancel-authoring", abort);
    window.addEventListener("blur", cancel);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("avenlab:cancel-authoring", abort);
      window.removeEventListener("blur", cancel);
      document.removeEventListener("visibilitychange", hidden);
      cancel();
    };
  }, [cancel]);
  const piece = placing ? pieceById(placing) : undefined;
  const phantom = piece
    ? {
        id: "ghost",
        name: "",
        piece: piece.id,
        position: [0, 0, 0] as V3,
        size: piece.size,
        yaw,
        color: piece.color,
        locked: false,
        solid: piece.solid !== false,
        parts: piece.parts,
        ...(piece.road ? { road: piece.road } : {}),
        ...(piece.model ? { model: piece.model } : {}),
        ...(piece.vehicle ? { vehicle: piece.vehicle } : {}),
      }
    : null;
  const items = useMemo(() => doc ? scope ? scopeObjects(doc, scope, { recursive: true }) : doc.objects : [], [doc, scope]);
  const point = (e: PointerEvent<SVGSVGElement>) =>
    planPoint(
      e.clientX,
      e.clientY,
      e.currentTarget.getBoundingClientRect(),
      view,
    );
  const hitAt = (p: [number, number]) => [...items].reverse().find(item => {
    const a = item.yaw * Math.PI / 180, x = p[0] - item.position[0], z = p[1] - item.position[2];
    const b = localBounds(item), lx = Math.cos(a) * x - Math.sin(a) * z, lz = Math.sin(a) * x + Math.cos(a) * z;
    const ring = kitOutline(item);
    return ring ? insideOutline(lx, lz, ring) : lx >= b.min[0] && lx <= b.max[0] && lz >= b.min[2] && lz <= b.max[2];
  });
  const activate = (p: [number, number]) => {
    if (previewPieces || !window.dispatchEvent(new CustomEvent("avenlab:pick-scene-site", {
      cancelable: true, detail: [snap(p[0], grid), snap(p[1], grid)],
    }))) return;
    const state = useLayoutStore.getState();
    if (state.placing) {
      layoutAction(() => state.place([snap(p[0], grid), state.cursor[1], snap(p[1], grid)]));
      return;
    }
    const hit = hitAt(p);
    state.select(hit?.id ?? null);
    return hit;
  };
  const finish = (e: PointerEvent<SVGSVGElement>, abort = false) => {
    const wasTouch = touches.current.has(e.pointerId), wasPinch = pinched.current;
    const held = drag.current, tap = touchTap.current;
    if (wasTouch && abort) { cancel(); return; }
    touches.current.delete(e.pointerId);
    cancelEdit(); touchTap.current = null; pinch.current = null;
    if (!touches.current.size) { pinched.current = false; touchSelection.current = null; }
    if (e.currentTarget.hasPointerCapture?.(e.pointerId))
      e.currentTarget.releasePointerCapture(e.pointerId);
    const moved = held && (held.next.some((v, i) => v !== held.item.position[i]) || held.yaw !== held.item.yaw);
    if (
      !abort && !wasPinch &&
      held &&
      held.pointer === e.pointerId &&
      useLayoutStore.getState().doc === held.doc &&
      moved
    )
      layoutAction(() =>
        useLayoutStore.getState().update({ position: held.next, yaw:held.yaw }),
      );
    else if (!abort && !wasPinch && !moved && tap?.pointer === e.pointerId &&
      useLayoutStore.getState().doc === tap.doc && useLayoutStore.getState().placing === tap.placing &&
      Math.hypot(e.clientX - tap.start.x, e.clientY - tap.start.y) < 5) activate(tap.point);
    viewPublisher.current?.change(true);
  };
  return (
    <svg
      ref={svg}
      className="layout-plan"
      aria-label="Map plan"
      role="img"
      viewBox={`${view.x} ${view.z} ${view.width} ${view.depth}`}
      onContextMenu={(e) => e.preventDefault()}
      onWheel={(e) => {
        if (pinched.current) return;
        const factor = e.deltaY > 0 ? 1.12 : 1 / 1.12;
        setView(v => zoomPlanView(v, v.width * factor, 10, maximum));
      }}
      onPointerDownCapture={(e) => {
        if (e.pointerType !== "touch" || !doc) return;
        if (!touches.current.size) {
          const state = useLayoutStore.getState();
          pinched.current = false;
          touchSelection.current = { doc, selected: state.selected, spawn: state.selectedSpawn };
        }
        touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        e.currentTarget.setPointerCapture?.(e.pointerId);
        if (touches.current.size < 2) return;
        // A second finger transfers ownership to navigation before any placement
        // or site-pick can commit. Cancel a selected-object drag's visual preview.
        e.preventDefault(); e.stopPropagation(); cancelEdit(); touchTap.current = null; pinched.current = true;
        const before = touchSelection.current;
        if (before && useLayoutStore.getState().doc === before.doc)
          useLayoutStore.setState({ selected: before.selected, selectedSpawn: before.spawn });
        const entries = [...touches.current.entries()].slice(0, 2);
        pinch.current = { ids: [entries[0][0], entries[1][0]], sample: {
          view: viewRef.current, points: [entries[0][1], entries[1][1]], rect: e.currentTarget.getBoundingClientRect(),
        } };
      }}
      onPointerDown={(e) => {
        if (pinched.current || drag.current || pan.current || !doc) return;
        const p = point(e);
        if (!p) return;
        if (e.button === 1 || e.button === 2 || navigation === "pan") {
          e.preventDefault();
          pan.current = { pointer: e.pointerId, start: p, view };
          e.currentTarget.setPointerCapture?.(e.pointerId);
          return;
        }
        if (e.button !== 0) return;
        e.preventDefault();
        const touch = e.pointerType === "touch";
        if (touch) touchTap.current = { pointer: e.pointerId, doc, placing, start: { x: e.clientX, y: e.clientY }, point: p };
        // Touch taps commit on release, so a later second finger can always turn
        // the gesture into a pinch. An already selected object can still be dragged.
        const hit = touch ? placing || previewPieces ? undefined : hitAt(p) : activate(p);
        if (touch && hit?.id !== selected) return;
        if (hit && !hit.locked && tool === "translate") {
          drag.current = {
            pointer: e.pointerId,
            doc,
            item: hit,
            start: p,
            next: [...hit.position],
            yaw: hit.yaw,
          };
          e.currentTarget.setPointerCapture?.(e.pointerId);
        }
      }}
      onPointerMove={(e) => {
        if (touches.current.has(e.pointerId)) touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const tap = touchTap.current;
        if (tap?.pointer === e.pointerId && Math.hypot(e.clientX - tap.start.x, e.clientY - tap.start.y) >= 5)
          touchTap.current = null;
        if (pinched.current) {
          const gesture = pinch.current;
          if (gesture) {
            const a = touches.current.get(gesture.ids[0]), b = touches.current.get(gesture.ids[1]);
            if (a && b) setView(pinchPlanView(gesture.sample, [a, b], 10, maximum));
          }
          return;
        }
        if (pan.current?.pointer === e.pointerId) {
          const held = pan.current,
            rect = e.currentTarget.getBoundingClientRect(),
            ratio = Math.min(
              rect.width / held.view.width,
              rect.height / held.view.depth,
            );
          const p = planPoint(e.clientX, e.clientY, rect, held.view);
          if (p && ratio > 0)
            setView({
              ...held.view,
              x: held.view.x - p[0] + held.start[0],
              z: held.view.z - p[1] + held.start[1],
            });
          return;
        }
        const p = point(e);
        if (!p) return;
        if (placing && ghost.current && phantom) {
          const next = magnetic(phantom, [
            snap(p[0], grid),
            cursor[1],
            snap(p[1], grid),
          ]);
          ghost.current.setAttribute(
            "transform",
            `translate(${next.position[0]} ${next.position[2]}) rotate(${yaw-next.yaw})`,
          );
        }
        const held = drag.current;
        if (held && held.pointer === e.pointerId) {
          if (
            useLayoutStore.getState().doc !== held.doc ||
            useLayoutStore.getState().selected !== held.item.id
          ) {
            cancel();
            return;
          }
          const pose = magnetic(held.item, [
            snap(held.item.position[0] + p[0] - held.start[0], grid),
            held.item.position[1],
            snap(held.item.position[2] + p[1] - held.start[1], grid),
          ]);
          held.next=pose.position; held.yaw=pose.yaw;
          selection.current?.setAttribute(
            "transform",
            `translate(${held.next[0]} ${held.next[2]}) rotate(${held.item.yaw-held.yaw}) translate(${-held.item.position[0]} ${-held.item.position[2]})`,
          );
        }
      }}
      onPointerUp={(e) => finish(e)}
      onPointerCancel={(e) => finish(e, true)}
      onLostPointerCapture={(e) => {
        if (touches.current.has(e.pointerId) || drag.current?.pointer === e.pointerId || pan.current?.pointer === e.pointerId)
          finish(e, true);
      }}
    >
      <defs>
        <pattern
          id="layout-grid"
          width="5"
          height="5"
          patternUnits="userSpaceOnUse"
        >
          <path
            d="M5 0H0V5"
            fill="none"
            stroke={palette.grid}
            strokeWidth=".12"
          />
        </pattern>
      </defs>
      <rect
        x={view.x}
        y={view.z}
        width={view.width}
        height={view.depth}
        fill={palette.background}
      />
      <rect
        x={view.x}
        y={view.z}
        width={view.width}
        height={view.depth}
        fill="url(#layout-grid)"
      />
      <path
        d={`M${view.x} 0h${view.width}M0 ${view.z}v${view.depth}`}
        stroke={palette.physical}
        opacity=".3"
        strokeWidth="1"
        vectorEffect="non-scaling-stroke"
      />
      {preferences.chunkGuide && (
        <g pointerEvents="none">
          <rect
            x="-100"
            y="-100"
            width="200"
            height="200"
            fill="none"
            stroke={palette.accent}
            strokeWidth="1.5"
            strokeDasharray="4 3"
            vectorEffect="non-scaling-stroke"
          />
          <path
            d="M-100 0H100M0 -100V100"
            fill="none"
            stroke={palette.accent}
            strokeWidth="1"
            vectorEffect="non-scaling-stroke"
          />
          {(
            [
              [-98, -96, "NW"],
              [2, -96, "NE"],
              [-98, 6, "SW"],
              [2, 6, "SE"],
            ] as const
          ).map(([x, z, label]) => (
            <text key={label} x={x} y={z} fontSize="3" fill={palette.accent}>
              {label} · 100 × 100 m
            </text>
          ))}
        </g>
      )}
      {doc?.base === "overlay" && (
        <g opacity=".45" pointerEvents="none">
          {reference.map((b) => (
            <rect
              key={b.id}
              x={b.center[0] - b.half[0]}
              y={b.center[2] - b.half[2]}
              width={b.half[0] * 2}
              height={b.half[2] * 2}
              fill={b.collection === "roads" ? palette.raised : palette.muted}
              stroke={palette.line}
              strokeWidth=".5"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </g>
      )}
      {items
        .filter((o) => o.id !== selected)
        .map((item) => (
          <PieceFootprint key={item.id} item={item} collisionOnly={wireframe} />
        ))}
      {previewPieces && <g aria-label="Scene placement preview" pointerEvents="none">
        {previewPieces.map(item => <g key={item.id}>
          <PieceFootprint item={item} ghost/>
          <polygon points={pointsFor(item)} fill="none" stroke={palette.accent}
            strokeWidth="1.5" vectorEffect="non-scaling-stroke"/>
        </g>)}
        {driveway && <line aria-label="Driveway opening" data-frontage-id={driveway.id}
          transform={`translate(${driveway.position[0]} ${driveway.position[2]}) rotate(${-driveway.yaw})`}
          x1={-driveway.width / 2} x2={driveway.width / 2} y1="0" y2="0"
          stroke={palette.physical} strokeWidth="4" vectorEffect="non-scaling-stroke"/>}
      </g>}
      <g ref={selection}>
        {items
          .filter((o) => o.id === selected)
          .map((item) => (
            <g key={item.id}>
              <PieceFootprint item={item} collisionOnly={wireframe} />
              <polygon
                points={pointsFor(item)}
                fill="none"
                stroke="#55caff"
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
              />
            </g>
          ))}
      </g>
      {stormStrip && doc?.tornadoRoute && <StormPath strip={stormStrip} reverse={doc.tornadoRoute.reverse}/>}
      {doc?.spawns?.map((point, i) => (
        <g
          key={point.id}
          role="button"
          aria-label={`${point.team} spawn ${i + 1}`}
          transform={`translate(${point.position[0]} ${point.position[2]}) rotate(${-point.yaw})`}
          onPointerDown={(e) => {
            e.stopPropagation();
            useLayoutStore.getState().selectSpawn(point.id);
          }}
        >
          <circle
            r="3"
            fill={point.team === "red" ? "#ff687d" : "#78b3ff"}
            fillOpacity={selectedSpawn === point.id ? 0.6 : 0.2}
            stroke={point.team === "red" ? "#ff687d" : "#78b3ff"}
            strokeWidth="1.5"
            vectorEffect="non-scaling-stroke"
          />
          <path
            d="M0 -2V3M-1 2l1 2 1-2"
            fill="none"
            stroke="white"
            strokeWidth="1.5"
            vectorEffect="non-scaling-stroke"
          />
        </g>
      ))}
      {place && <g transform={`translate(${place.center[0]} ${place.center[2]})`} pointerEvents="none"
        role="img" aria-label={place.name}>
        <title>{place.name}</title>
        <circle r="2.4" fill={palette.accent} stroke={palette.floor} strokeWidth="2" vectorEffect="non-scaling-stroke"/>
      </g>}
      {phantom && (
        <g
          ref={ghost}
          transform={`translate(${cursor[0]} ${cursor[2]})`}
          pointerEvents="none"
        >
          <PieceFootprint item={phantom} ghost />
        </g>
      )}
    </svg>
  );
}
