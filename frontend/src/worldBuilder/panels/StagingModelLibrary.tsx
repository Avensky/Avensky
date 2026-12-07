import { OrbitControls, PerspectiveCamera } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimationMixer, Box3, Vector3, type Object3D } from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { embeddedTextureImages } from "../../assets/embeddedTextureImages";
import { prepareHarborRib } from "../../vehicles/harborRibModel";
import { timesSquareModel } from "../props/timesSquareSource";
import { fittedCityBuildings, timesSquareFit } from "../models/timesSquareFit.mjs";
import { TimesSquarePickSurfaces } from "../props/TimesSquareSurfaces";
import { assetAvailable, assetUrl } from "../../assets/runtimeAssets";
import { disposeVehicleAsset } from "../../game/preview/disposeVehicleAsset";
import catalog from "../../../scripts/staging-world-models.json";
import { stagingCraftModels } from "../../vehicles/stagingCraftModels";
import { WorldButton } from "../components/WorldEditorChrome";
import { useEditorPalette } from "../state/editorPreferences";
import "./stagingModelLibrary.css";

type ModelCredit = { author: string; source: string; license: string; licenseUrl: string; changes: string };
type Model = { url: string; label: string; family: string; lod?: number; credit?: ModelCredit; placement?: { id: string } };
type LoadResult = { model: Model; gltf: GLTF | null; scene: Object3D | null };

function PreviewModel({ gltf, scene, animate, children }: { gltf: GLTF; scene: Object3D; animate: boolean; children?: ReactNode }) {
  const mixer = useMemo(() => new AnimationMixer(scene), [scene]);
  const framing = useMemo(() => {
    const bounds = new Box3().setFromObject(scene);
    if (bounds.isEmpty()) return { scale: 1, position: new Vector3() };
    const size = bounds.getSize(new Vector3());
    const scale = 3 / Math.max(size.x, size.y, size.z, 0.001);
    const position = bounds.getCenter(new Vector3()).multiplyScalar(-scale);
    return { scale, position };
  }, [scene]);
  useEffect(() => {
    const clip = gltf.animations[0];
    if (!clip) return;
    const action = mixer.clipAction(clip);
    action.play();
    return () => {
      action.stop();
      mixer.uncacheRoot(scene);
    };
  }, [gltf, mixer, scene]);
  useFrame((_, delta) => {
    if (animate) mixer.update(Math.min(delta, 0.1));
  });
  return <group position={framing.position} scale={framing.scale}><primitive object={scene}/>{children}</group>;
}

function ModelPreview({ model }: { model: Model }) {
  const [result, setResult] = useState<LoadResult | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [paused, setPaused] = useState(false);
  const [buildingId, setBuildingId] = useState("");
  const building = fittedCityBuildings.get(buildingId);
  const palette = useEditorPalette();
  useEffect(() => {
    const controller = new AbortController();
    let owned: GLTF | undefined;
    void (async () => {
      try {
        const response = await fetch(assetUrl(model.url), { signal: controller.signal });
        if (!response.ok) throw new Error("Could not load the staged model.");
        const bytes = await response.arrayBuffer();
        if (controller.signal.aborted) return;
        const gltf = await new GLTFLoader().register(embeddedTextureImages).parseAsync(bytes, "");
        if (controller.signal.aborted) {
          disposeVehicleAsset(gltf.scene);
          return;
        }
        owned = gltf;
        const scene = model.placement?.id === "stage-harbor-rib" ? prepareHarborRib(gltf.scene) : gltf.scene;
        setResult({ model, gltf, scene });
      } catch {
        if (!controller.signal.aborted) setResult({ model, gltf: null, scene: null });
      }
    })();
    return () => {
      controller.abort();
      if (owned) disposeVehicleAsset(owned.scene);
    };
  }, [model, attempt]);
  const current = result?.model === model ? result : null;
  const gltf = current?.gltf;
  const backdrop = model === timesSquareModel;
  const animated = Boolean(gltf?.animations.length);
  const animate = animated && !paused;
  return <>
    <div className="ww-staging-viewport" aria-label={"3D preview of " + model.label}>
      {!current && <p role="status">Loading {model.label}…</p>}
      {current && !gltf && <div role="alert">
        <p>Could not load {model.label}.</p>
        <WorldButton onPress={() => { setResult(null); setAttempt(value => value + 1); }}>Retry</WorldButton>
      </div>}
      {gltf && current?.scene && <Canvas frameloop={animate ? "always" : "demand"} dpr={[1, 1.5]} gl={{ antialias: true }}
        fallback={<p>3D preview is unavailable on this device.</p>}>
        <color attach="background" args={[palette.background]}/>
        <PerspectiveCamera makeDefault position={backdrop ? [2.5, 1.9, 3] : [4, 3, 4.8]} fov={43} near={0.02} far={100}/>
        <OrbitControls makeDefault minDistance={backdrop ? .15 : 1.2} maxDistance={15}/>
        <hemisphereLight args={["#f1f6ff", "#39465a", 2]}/>
        <directionalLight position={[3, 5, 4]} intensity={3}/>
        <PreviewModel key={model.url} gltf={gltf} scene={current.scene} animate={animate}>
          {backdrop && <TimesSquarePickSurfaces building={buildingId} onPick={setBuildingId}/>}
        </PreviewModel>
      </Canvas>}
    </div>
    <div className="ww-staging-preview-footer">
      <span>{model.label}{model.lod === undefined ? "" : " · LOD " + model.lod}</span>
      {animated && <WorldButton onPress={() => setPaused(value => !value)}>{paused ? "Play motion" : "Pause motion"}</WorldButton>}
    </div>
    {backdrop && gltf && <div className="ww-city-measurement">
      <label className="ww-field">Building
        <select value={buildingId} onChange={event => setBuildingId(event.target.value)}>
          <option value="">Choose a building or tap its walls</option>
          {timesSquareFit.buildings.map(row => <option key={row.id} value={row.id}>{row.label}</option>)}
        </select>
      </label>
      {building && <output aria-live="polite">
        {(building.max[0] - building.min[0]).toFixed(1)} m wide × {(building.max[2] - building.min[2]).toFixed(1)} m deep × {(building.max[1] - building.min[1]).toFixed(1)} m high
        <br/>Base {(building.min[1] - timesSquareFit.streetY).toFixed(2)} m · Top {(building.max[1] - timesSquareFit.streetY).toFixed(2)} m relative to the street
      </output>}
    </div>}
    {model.credit && <p className="ww-note">
      <a href={model.credit.source} target="_blank" rel="noreferrer">{model.credit.author}</a>
      {" · "}<a href={model.credit.licenseUrl} target="_blank" rel="noreferrer">{model.credit.license}</a>
      {" · "}{model.credit.changes}
    </p>}
  </>;
}

export default function StagingModelLibrary({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const available: Model[] = useMemo(() => [...catalog, ...stagingCraftModels, timesSquareModel].filter(model => assetAvailable(model.url)), []);
  const families = [...new Set(available.map(model => model.family))];
  const [family, setFamily] = useState(families[0] ?? "");
  const [label, setLabel] = useState("");
  const [tier, setTier] = useState("0");
  const [preview, setPreview] = useState<Model | null>(null);
  const models = available.filter(model => model.family === family);
  const labels = [...new Set(models.map(model => model.label))];
  const variants = models.filter(model => model.label === (label || labels[0]));
  const choice = variants.find(model => String(model.lod) === tier) ?? variants[0];

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return <dialog ref={dialog} className="ww-staging-models" role="dialog" aria-labelledby="staging-models-title"
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header>
      <h2 id="staging-models-title">Staging models</h2>
      <WorldButton onPress={onClose}>Close</WorldButton>
    </header>
    <div className="ww-staging-content">
      <div className="ww-staging-options">
        <label className="ww-field">Category
          <select value={family} onChange={event => { setFamily(event.target.value); setLabel(""); setTier("0"); }}>
            {families.map(value => <option key={value}>{value}</option>)}
          </select>
        </label>
        <label className="ww-field">Model
          <select value={choice?.label ?? ""} onChange={event => { setLabel(event.target.value); setTier("0"); }}>
            {labels.map(value => <option key={value}>{value}</option>)}
          </select>
        </label>
        {choice?.lod !== undefined && <label className="ww-field">Detail level
          <select value={choice.lod} onChange={event => setTier(event.target.value)}>
            {variants.map(model => <option key={model.url} value={model.lod}>LOD {model.lod}</option>)}
          </select>
        </label>}
        <WorldButton disabled={!choice} onPress={() => setPreview(choice)}>Preview model</WorldButton>
        {!choice && <p className="ww-note">No models are available in this release.</p>}
      </div>
      <section className="ww-staging-preview" aria-label="Model preview">
        {preview ? <ModelPreview model={preview}/> : <div className="ww-staging-viewport"><p>Choose a model to inspect its geometry and materials.</p></div>}
      </section>
    </div>
  </dialog>;
}
