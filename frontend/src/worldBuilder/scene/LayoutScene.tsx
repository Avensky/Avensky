import { usesCityDetail } from "../../world/cityWorlds";
import {withHighwayLamps} from "../generation/highwayLamps";
import {railObjects,railParent} from "../fences/railRuns";
import { useFrame, useThree } from "@react-three/fiber";
import {
  OrbitControls,
  Line,
  PerspectiveCamera,
  TransformControls,
} from "@react-three/drei";
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Group, MOUSE, TOUCH, Vector3, type PerspectiveCamera as ThreeCamera } from "three";
import type { OrbitControls as OrbitControlsImpl, TransformControls as TransformControlsImpl } from "three-stdlib";
import {
  footprint,
  pieceById,
  snap,
  type LayoutObject,
  type V3,
} from "../document/layoutDocument";
import type { LayoutSpawn } from "../document/spawnDocument";
import {
  localBounds,
  snapLayoutPosition,
  type LayoutSnapLock,
} from "../roads/layoutSnapping";
import { useBuilderStore } from "../state/builderStore";
import { useEditorScenePalette } from "./useEditorScenePalette";
import { layoutAction, useLayoutStore } from "../state/layoutStore";
import { CARRIER,DESTROYER,HAWAII_DOCKED,LOUISIANA_DOCKED,deckPanorama } from "../generation/harborPieces";
import {recordedNavalRoute} from '../generation/navalRoutes';
import { ChunkGuide } from "./ChunkGuide";
import { LayoutInstances, PieceModel } from "./LayoutMeshes";
import { EditorOverviewLayer } from "./EditorOverviewLayer";
import { nextEditorOverview } from "./editorOverview";
import { riverFlowField, type RiverFlow } from "../generation/riverFlow";
import { SpawnMarkers } from "./SpawnMarkers";
import { WorldReference } from "./WorldReference";
import { useExcavationPreview, useValleyPreview } from '../state/excavationPreview';
import { scopeBounds, scopeObjects } from "../document/layoutScopes";
import { useWorldEditorNavigation } from "../state/worldEditorNavigation";
import { useWorldProjectStore } from "../state/worldProjectStore";
import { editorFrameSubjects, editorProjectionFraming } from "./editorViewport";
import { useEditorCameraViewport } from "./useEditorCameraViewport";
import { createWorldViewPublisher, dollyWorldCamera, readWorldCameraCommand, WORLD_CAMERA_EVENT,
  worldCameraViewSpan, worldViewSnapshot } from "./worldViewCamera";

import { useYachtArrivalPreview } from "../state/yachtArrivalPreview";

const YachtArrivalPlayback = lazy(() => import("./YachtArrivalPlayback").then(m => ({default:m.YachtArrivalPlayback})));

function layoutFrame(
  objects: LayoutObject[],
  tight = false,
  cell?: [number, number],
  spawns: LayoutSpawn[] = [],
) {
  const points = [
      ...objects.flatMap(footprint),
      ...spawns.map((p) => [p.position[0], p.position[2]]),
    ],
    xs = points.map((p) => p[0]),
    zs = points.map((p) => p[1]);
  const minX =
      tight && points.length
        ? Math.min(...xs)
        : Math.min(cell ? -cell[0] / 2 : -20, ...xs),
    maxX =
      tight && points.length
        ? Math.max(...xs)
        : Math.max(cell ? cell[0] / 2 : 20, ...xs);
  const minZ =
      tight && points.length
        ? Math.min(...zs)
        : Math.min(cell ? -cell[1] / 2 : -20, ...zs),
    maxZ =
      tight && points.length
        ? Math.max(...zs)
        : Math.max(cell ? cell[1] / 2 : 20, ...zs);
  const lows = [
      ...objects.map((o) => o.position[1] + localBounds(o).min[1]),
      ...spawns.map((p) => p.position[1]),
    ],
    highs = [
      ...objects.map((o) => o.position[1] + localBounds(o).max[1]),
      ...spawns.map((p) => p.position[1]),
    ];
  const minY =
      tight && (objects.length || spawns.length)
        ? Math.min(...lows)
        : Math.min(0, ...lows),
    maxY =
      tight && (objects.length || spawns.length)
        ? Math.max(...highs)
        : Math.max(0, ...highs);
  return {
    bounds: { min: [minX, minY, minZ] as V3, max: [maxX, maxY, maxZ] as V3 },
    center: [
      (minX + maxX) / 2,
      (minY + maxY) * (tight ? 0.5 : 0.25),
      (minZ + maxZ) / 2,
    ] as V3,
    span:
      Math.max(tight ? 10 : 65, maxX - minX, maxZ - minZ, (maxY - minY) * 1.5) *
      (tight ? 2.4 : 1.65),
  };
}
function SelectedObject({ item, riverFlow }: { item: LayoutObject; riverFlow?:RiverFlow }) {
  const mode = useLayoutStore((s) => s.tool),
    grid = useLayoutStore((s) => s.snap),
    angle = useLayoutStore((s) => s.angleSnap),
    wireframe = useLayoutStore((s) => s.wireframe);
  const navigation = useLayoutStore(s=>s.navigation);
  const target = useRef<Group>(null),
    controls = useRef<TransformControlsImpl>(null);
  const magnetLock = useRef<LayoutSnapLock | null>(null);
  const held = useRef<{ doc: unknown; id: string } | null>(null),
    enabled = !item.locked && mode !== "select" && navigation !== "pan";
  const cancel = useCallback(() => {
    if (!held.current) return false;
    held.current = null;
    magnetLock.current = null;
    controls.current?.reset();
    const s = useLayoutStore.getState(),
      object = s.doc?.objects.find((o) => o.id === s.selected);
    if (object && target.current) {
      target.current.position.fromArray(object.position);
      target.current.scale.fromArray(object.size);
      target.current.rotation.set(0, (object.yaw * Math.PI) / 180, 0);
    }
    return true;
  }, []);
  useEffect(() => {
    const escape = (e: Event) => {
      if (cancel()) e.preventDefault();
    };
    const hidden = () => {
      if (document.visibilityState === "hidden") cancel();
    };
    window.addEventListener("avenlab:cancel-authoring", escape);
    window.addEventListener("blur", cancel);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("lostpointercapture", cancel);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("avenlab:cancel-authoring", escape);
      window.removeEventListener("blur", cancel);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("lostpointercapture", cancel);
      document.removeEventListener("visibilitychange", hidden);
      cancel();
    };
  }, [cancel]);
  return (
    <TransformControls
      ref={controls}
      mode={mode === "select" ? "translate" : mode}
      enabled={enabled}
      showX={enabled && mode !== "rotate"}
      showY={enabled}
      showZ={enabled && mode !== "rotate"}
      translationSnap={grid}
      rotationSnap={(angle * Math.PI) / 180}
      scaleSnap={0.05}
      size={0.8}
      onMouseDown={() => {
        magnetLock.current = null;
        held.current = { doc: useLayoutStore.getState().doc, id: item.id };
      }}
      onObjectChange={() => {
        const state = useLayoutStore.getState(),
          object = target.current;
        if (!held.current || !object || mode !== "translate" || !state.magnet)
          return;
        const result = snapLayoutPosition(
          item,
          object.position.toArray() as V3,
          state.doc?.objects ?? [],
          state.snapBasis,
          state.magnetRadius,
          magnetLock.current,
        );
        object.position.fromArray(result.position);
        object.rotation.y=result.yaw*Math.PI/180;
        magnetLock.current = result.lock;
      }}
      onMouseUp={() => {
        const drag = held.current,
          s = useLayoutStore.getState(),
          object = target.current;
        held.current = null;
        magnetLock.current = null;
        if (!drag || !object || drag.doc !== s.doc || drag.id !== s.selected)
          return;
        layoutAction(() =>
          s.update({
            position: object.position.toArray() as V3,
            size: object.scale.toArray() as V3,
            yaw: (object.rotation.y * 180) / Math.PI,
          }),
        );
        // Invalid transforms restore the committed geometry immediately.
        const current = useLayoutStore
          .getState()
          .doc?.objects.find((o) => o.id === drag.id);
        if (current) {
          object.position.fromArray(current.position);
          object.scale.fromArray(current.size);
          object.rotation.set(0, (current.yaw * Math.PI) / 180, 0);
        }
      }}
    >
      <group
        ref={target}
        name={`road-${item.id}`}
        position={item.position}
        rotation={[0, (item.yaw * Math.PI) / 180, 0]}
        scale={item.size}
        onClick={(e) => {
          if (e.delta < 5) e.stopPropagation();
        }}
      >
        <PieceModel
          item={item}
          riverFlow={riverFlow}
          selected
          wireframe={wireframe}
          collisionOnly={wireframe}
        />
      </group>
    </TransformControls>
  );
}
export default function LayoutScene() {
  const invalidate = useThree((s) => s.invalidate);
  const palette = useEditorScenePalette();
  const navigation = useLayoutStore(s=>s.navigation);
  const doc = useLayoutStore((s) => s.doc),
    selected = useLayoutStore((s) => s.selected),
    placing = useLayoutStore((s) => s.placing),
    cursor = useLayoutStore((s) => s.cursor),
    yaw = useLayoutStore((s) => s.placementYaw),
    grid = useLayoutStore((s) => s.snap),
    camera = useLayoutStore((s) => s.camera),
    reference = useLayoutStore((s) => s.reference),
    wireframe = useLayoutStore((s) => s.wireframe);
  const focus = useLayoutStore((s) => s.focus),
    selectedSpawn = useLayoutStore((s) => s.selectedSpawn);
  const source = useBuilderStore((s) => s.doc),
    ghost = useRef<Group>(null);
  const navalRoute=useMemo(()=>recordedNavalRoute(doc?.objects??[]),[doc]);
  const orbit=useRef<OrbitControlsImpl>(null);
  const ownCamera = useRef<ThreeCamera>(null);
  const viewPublisher = useRef<ReturnType<typeof createWorldViewPublisher> | null>(null);
  // Authoring already renders on demand. This catches viewport-lens changes on
  // those rendered frames without starting another frame clock or idle loop.
  useFrame(() => viewPublisher.current?.change());
  const scopeId = useWorldEditorNavigation(s => s.scopeId);
  const projectId = useWorldProjectStore(s => s.activeProjectId);
  const scope = doc?.groups?.some(group => group.id === scopeId) ? scopeId : null;
  const cameraKey = (projectId ?? doc?.map_id ?? "world") + ":" + (scope ?? "world");
  const [restoredPose] = useState(() => {
    const nav = useWorldEditorNavigation.getState();
    return nav.restoreCamera ? nav.cameraBookmarks[cameraKey] : undefined;
  });
  const floorLevel = cursor[1];
  const previousFloor=useRef(floorLevel);
  useEffect(()=>{
    // Like a Sims story switch: shift the orbit rig with its working plane.
    // Otherwise a high-floor grid can be hundreds of metres above the view.
    const delta=floorLevel-previousFloor.current;
    previousFloor.current=floorLevel;
    const activeCamera = ownCamera.current;
    if(!delta || !activeCamera)return;
    activeCamera.position.y+=delta;
    if(orbit.current){orbit.current.target.y+=delta;orbit.current.update();}
    invalidate();
  },[floorLevel,invalidate]);
  const place = useLayoutStore(s => s.focus === "place" ? s.focusedPlace : null);
  const [frame] = useState(() => {
    if (place) {
      const { center, radius } = place, [x,y,z] = center;
      return { center, span: radius * 3.3, bounds: {
        min: [x-radius,y-2,z-radius] as V3, max: [x+radius,y+8,z+radius] as V3,
      } };
    }
    if (doc && scope && focus !== "selected") {
      const bounds = scopeBounds(doc, scope);
      if (bounds) return {
        bounds,
        center: bounds.min.map((n, i) => (n + bounds.max[i]) / 2) as V3,
        span: Math.max(18, bounds.max[0] - bounds.min[0], bounds.max[2] - bounds.min[2], bounds.max[1] - bounds.min[1]) * 1.75,
      };
    }
    const tight = focus === "selected";
    const subjects = editorFrameSubjects(doc, tight, selected, selectedSpawn);
    return layoutFrame(
      subjects.objects, tight,
      (reference || doc?.base === "overlay") && source && focus !== "selected"
        ? source.cell
        : undefined,
      subjects.spawns,
    );
  });
  const defaultPosition = useMemo<V3>(() => camera === "top"
    ? [frame.center[0], frame.center[1] + frame.span * 1.25, frame.center[2] + .001]
    : [frame.center[0] + frame.span * .65, frame.center[1] + frame.span * .65, frame.center[2] + frame.span * .7], [camera, frame]);
  const framing = useMemo(() => restoredPose?.framing ?? editorProjectionFraming(frame.bounds, defaultPosition, frame.center),
    [restoredPose, frame, defaultPosition]);
  useEditorCameraViewport(ownCamera, framing, focus === "deck");
  useLayoutEffect(() => {
    const camera = ownCamera.current, controls = orbit.current;
    return () => {
      if (!camera || !controls) return;
      useWorldEditorNavigation.setState(state => ({ cameraBookmarks: { ...state.cameraBookmarks,
        [cameraKey]: { position: camera.position.toArray() as V3, target: controls.target.toArray() as V3, framing },
      } }));
    };
  }, [cameraKey, framing]);
  useEffect(() => {
    const controls = orbit.current;
    if (!controls || !ownCamera.current) return;
    const maximum = Math.max(1800, frame.span * 4);
    const publisher = createWorldViewPublisher(() => {
      const active = ownCamera.current;
      if (!active) return null;
      const eye = active.position.toArray() as V3, target = controls.target.toArray() as V3;
      const distance = active.position.distanceTo(controls.target);
      return worldViewSnapshot("3d", distance, 3, maximum, target, eye, worldCameraViewSpan(active, distance));
    });
    viewPublisher.current = publisher;
    const changed = () => publisher.change(), settled = () => publisher.change(true);
    controls.addEventListener("change", changed);
    controls.addEventListener("end", settled);
    settled();
    const move = (event: Event) => {
      const controls = orbit.current, camera = ownCamera.current;
      if (!controls || !camera) return;
      const command = readWorldCameraCommand((event as CustomEvent<unknown>).detail);
      if (command === "left" || command === "right") {
        const offset = camera.position.clone().sub(controls.target);
        offset.applyAxisAngle(new Vector3(0, 1, 0), command === "left" ? -.2 : .2);
        camera.position.copy(controls.target).add(offset);
      } else {
        const next = dollyWorldCamera(camera.position.toArray() as V3, controls.target.toArray() as V3,
          command, 3, maximum);
        if (!next) return;
        camera.position.fromArray(next);
      }
      controls.update(); changed(); invalidate();
    };
    window.addEventListener(WORLD_CAMERA_EVENT, move);
    return () => {
      window.removeEventListener(WORLD_CAMERA_EVENT, move);
      controls.removeEventListener("change", changed);
      controls.removeEventListener("end", settled);
      publisher.dispose();
      if (viewPublisher.current === publisher) viewPublisher.current = null;
    };
  }, [frame.span, invalidate]);
  const excavation = useExcavationPreview(s => s.preview);
  const valley = useValleyPreview(s => s.preview);
  const preview = excavation?.base === doc ? excavation : valley?.base === doc ? valley : null;
  const arrivalSession = useYachtArrivalPreview(s => s.session);
  const arrivals = arrivalSession && arrivalSession.doc === doc && !preview && !placing && !wireframe ? arrivalSession.site : null;
  // Begin with source geometry, so a distant cold view cannot trigger detailed
  // asset requests before its viewport lens has been measured. Precision
  // previews keep their existing renderer. This state never reaches physics.
  const [overviewTier, setOverviewTier] = useState(true);
  const preciseView = wireframe || Boolean(preview || arrivals) || focus === "deck";
  const overview = overviewTier && !preciseView;
  useFrame(() => {
    const active = ownCamera.current, controls = orbit.current;
    if (!active || !controls) return;
    const next = nextEditorOverview(overviewTier,
      worldCameraViewSpan(active, active.position.distanceTo(controls.target)));
    if (next !== overviewTier) setOverviewTier(next);
  });
  useEffect(() => {
    if (arrivalSession && !arrivals && useYachtArrivalPreview.getState().session === arrivalSession)
      useYachtArrivalPreview.getState().stop();
  }, [arrivals, arrivalSession]);
  const selectedObject = preview || arrivals ? undefined : doc?.objects.find((o) => o.id === selected),
    piece = placing ? pieceById(placing) : undefined;
  const [panorama]=useState(()=>focus==="deck" && doc && selectedObject && [CARRIER,DESTROYER,HAWAII_DOCKED,LOUISIANA_DOCKED].includes(selectedObject.piece) ?
    deckPanorama(selectedObject,doc.objects):null);
  const phantom = useMemo<LayoutObject | null>(
    () =>
      piece
        ? {
            id: "preview",
            name: piece.label,
            piece: piece.id,
            position: cursor,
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
        : null,
    [piece, cursor, yaw],
  );
  const hoverLock = useRef<LayoutSnapLock | null>(null);
  const previewPosition = (position: V3) => {
    const state = useLayoutStore.getState();
    if (!phantom || !state.magnet) return {position,yaw};
    const result = snapLayoutPosition(
      phantom,
      position,
      state.doc?.objects ?? [],
      state.snapBasis,
      state.magnetRadius,
      hoverLock.current,
    );
    hoverLock.current = result.lock;
    return result;
  };
  const select = useCallback(
    (id: string | null) => {
      if(id)id=railParent(id);
      const state = useLayoutStore.getState(), currentScope = useWorldEditorNavigation.getState().scopeId;
      if (id && currentScope && state.doc?.groups?.some(group => group.id === currentScope) &&
          !scopeObjects(state.doc, currentScope, { recursive: true }).some(object => object.id === id)) return;
      state.select(id);
    },
    [],
  );
  const sources=preview?.doc.objects ?? doc?.objects;
  const riverFlows=useMemo(()=>!overview && sources ? riverFlowField(sources) : undefined,[sources,overview]);
  const fitted=useMemo(()=>overview ? sources ?? [] : withHighwayLamps(railObjects(sources??[])),[sources,overview]);
  const display=useMemo(()=>selectedObject?.piece==="highway-guardrail" && !placing && !preview
    ? fitted.filter(o=>railParent(o.id)!==selectedObject.id) : fitted,[fitted,placing,preview,selectedObject]);
  const stationary = useMemo(() => arrivals ? display.filter(o => !arrivals.boats.some(b => b.id === o.id)) : display,
    [display, arrivals]);
  const floor = source?.surface.road_y ?? 0;
  const activePlane = cursor[1];
  // Slightly above the water/road skin, so the active floor remains visible
  // and clickable even at sea level or across an existing bridge deck.
  const activeGuide = activePlane + .11;
  const gridSize = Math.min(1000, Math.max(20, frame.span * .65));
  const gridStep = Math.max(grid, 10 ** Math.ceil(Math.log10(gridSize / 50)));
  const gridDivisions = Math.ceil(gridSize / gridStep);
  return (
    <group name="layout-authoring-scene">
      <hemisphereLight args={["#dde7ee", palette.floor, 0.9]} />
      <directionalLight
        position={[-60, 100, 40]}
        intensity={1.5}
        color="#fff3e4"
      />
      <PerspectiveCamera
        ref={ownCamera}
        makeDefault
        position={
          restoredPose ? restoredPose.position : panorama ? panorama.eye : defaultPosition
        }
        fov={42}
        near={1}
        far={Math.max(3000, frame.span * 10)}
      />
      <OrbitControls
        ref={orbit}
        makeDefault
        target={restoredPose?.target ?? panorama?.target ?? frame.center}
        enableRotate={camera !== "top" && navigation !== "pan"}
        enablePan
        screenSpacePanning
        mouseButtons={{LEFT:camera === "top" || navigation === "pan" ? MOUSE.PAN : MOUSE.ROTATE,MIDDLE:MOUSE.DOLLY,RIGHT:MOUSE.PAN}}
        touches={{ONE:camera === "top" || navigation === "pan" ? TOUCH.PAN : TOUCH.ROTATE,TWO:TOUCH.DOLLY_PAN}}
        maxPolarAngle={Math.PI / 2 - 0.015}
        minDistance={3}
        maxDistance={Math.max(1800, frame.span * 4)}
      />
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, activeGuide, 0]}
        onPointerMove={(e) => {
          if (ghost.current && placing) {
            ghost.current.visible = true;
            const pose = previewPosition([snap(e.point.x, grid), cursor[1], snap(e.point.z, grid)]);
            ghost.current.position.fromArray(pose.position);
            ghost.current.rotation.y=pose.yaw*Math.PI/180;
            invalidate();
          }
        }}
        onClick={(e) => {
          if (e.delta >= 5 || e.button !== 0 || navigation === "pan" || preview) return;
          if (placing) {
            e.stopPropagation();
            layoutAction(() =>
              useLayoutStore
                .getState()
                .place(
                  [snap(e.point.x, grid), cursor[1], snap(e.point.z, grid)],
                ),
            );
          } else {
            // Low authored pieces can sit beneath the construction guide.
            // Let their pick handlers receive the same click.
            select(null);
          }
        }}
      >
        <planeGeometry args={[10000, 10000]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      {doc?.ground !== false && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, floor - 0.15, 0]}>
          <planeGeometry args={source ? source.cell : [200, 200]} />
          <meshStandardMaterial color={palette.floor} roughness={1} />
        </mesh>
      )}
      {!arrivals && (placing || selected) && <gridHelper
        args={[gridDivisions * gridStep, gridDivisions, palette.axis, palette.grid]}
        position={[snap(frame.center[0], gridStep), activeGuide + .015, snap(frame.center[2], gridStep)]}
      />}
      <ChunkGuide floor={floor} />
      {place && <group position={place.center}>
        <mesh rotation={[-Math.PI / 2,0,0]} position={[0,.2,0]} renderOrder={10}>
          <ringGeometry args={[1.7,2.3,32]}/><meshBasicMaterial color={palette.accent} depthTest={false} depthWrite={false}/>
        </mesh>
        <Line points={[[0,.3,0],[0,6,0]]} color={palette.accent} lineWidth={2} depthTest={false} renderOrder={10}/>
      </group>}
      {scope && doc && (() => {
        const bounds = scopeBounds(doc, scope);
        if (!bounds) return null;
        const [x, y, z] = bounds.min, [right, , far] = bounds.max;
        return <Line points={[[x,y+.4,z],[right,y+.4,z],[right,y+.4,far],[x,y+.4,far],[x,y+.4,z]]} color={palette.accent} lineWidth={2}/>;
      })()}
      {source && (reference || doc?.base === "overlay") && (
        <WorldReference source={source} full={reference && !overview} />
      )}
      {!preview || preview !== valley ? <SpawnMarkers /> : null}
      {navalRoute.length>1&&<Line points={navalRoute.map(mark=>[mark.position[0],mark.position[1]+1.3,mark.position[2]] as [number,number,number])}
        color="#45d9f3" lineWidth={2.5} dashed={false} />}
      {doc && (overview ? <EditorOverviewLayer objects={sources ?? []}
        exclude={placing || preview || arrivals ? null : selected}
        onSelect={placing || preview ? undefined : select} /> : (
        <LayoutInstances
          objects={stationary}
          flowObjects={sources}
          limitCityScenery={usesCityDetail(doc.map_id)}
          exclude={placing || preview || arrivals ? null : selected}
          onSelect={placing || preview ? undefined : select}
          wireframe={wireframe}
          collisionOnly={wireframe || Boolean(preview && preview === excavation)}
        />
      ))}
      {arrivals && <Suspense fallback={<LayoutInstances objects={arrivals.boats}/>}>
        <YachtArrivalPlayback site={arrivals}/>
      </Suspense>}
      {preview && preview === excavation && <LayoutInstances objects={excavation.clearance} wireframe />}
      {selectedObject && !placing && (
        <SelectedObject key={selectedObject.id} item={selectedObject} riverFlow={riverFlows?.get(selectedObject.id)} />
      )}
      {phantom && (
        <group
          ref={ghost}
          position={cursor}
          rotation={[0, (yaw * Math.PI) / 180, 0]}
          scale={phantom.size}
        >
          <PieceModel item={phantom} ghost />
        </group>
      )}
    </group>
  );
}
