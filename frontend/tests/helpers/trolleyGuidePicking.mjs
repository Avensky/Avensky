import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { act, createElement } from 'react';
import * as THREE from 'three';
import ts from 'typescript';

test('construction guide allows selection through to a low trolley rail', async () => {
  // Mount the production scene, using real R3F event dispatch and Three raycasts.
  // The only stand-ins are the DOM window and renderer; no private layout is used.
  const sourceRoot = new URL('../../src/', import.meta.url).href;
  const hook = registerHooks({
    resolve(specifier, context, next) {
      try { return next(specifier, context); }
      catch (error) {
        if (!specifier.startsWith('.') || !context.parentURL?.startsWith(sourceRoot)) throw error;
        for (const extension of ['.ts', '.tsx', '.js', '/index.ts', '/index.tsx']) {
          const url = new URL(specifier + extension, context.parentURL);
          if (existsSync(url)) return { shortCircuit: true, url: url.href };
        }
        throw error;
      }
    },
    load(url, context, next) {
      if (url.endsWith('.json')) return next(url, { ...context, importAttributes: { type: 'json' } });
      if (/\.(?:css|webp|png|jpe?g|svg)$/.test(url) && url.startsWith('file:')) {
        return { shortCircuit: true, format: 'module', source: 'export default ' + JSON.stringify(url) };
      }
      if (!url.startsWith(sourceRoot) || !/\.tsx?$/.test(url)) return next(url, context);
      const input = readFileSync(new URL(url), 'utf8').replaceAll('import.meta.env', '({MODE:"test",DEV:false,BASE_URL:"/"})');
      const source = url.endsWith('.tsx')
        ? ts.transpileModule(input, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX } }).outputText
        : stripTypeScriptTypes(input, { mode: 'transform' });
      return { shortCircuit: true, format: 'module', source };
    },
  });
  const dom = new JSDOM('<canvas></canvas>', { url: 'http://localhost', pretendToBeVisual: true });
  const globals = new Map();
  const setGlobal = (name, value) => {
    globals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { value, configurable: true });
  };
  for (const name of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'HTMLCanvasElement', 'Node', 'Event', 'CustomEvent', 'localStorage', 'MutationObserver', 'requestAnimationFrame', 'cancelAnimationFrame']) {
    const value = dom.window[name];
    setGlobal(name, name.endsWith('Frame') ? value.bind(dom.window) : value);
  }
  setGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  dom.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  let root;
  try {
    const { createRoot, extend, events } = await import('@react-three/fiber');
    const { default: LayoutScene } = await import('../../src/worldBuilder/scene/LayoutScene.tsx');
    const { emptyLayout } = await import('../../src/worldBuilder/document/layoutDocument.ts');
    const { autoTrolley } = await import('../../src/worldBuilder/generation/autoRoad.ts');
    const { useLayoutStore: store } = await import('../../src/worldBuilder/state/layoutStore.ts');
    const base = { ...emptyLayout('test'), base: 'replace', ground: true, repeat: false };
    const { doc } = autoTrolley(base, [0, 0], [0, 120], 0);
    const rail = doc.objects.find(object => object.piece === 'trolley-rail');
    const bed = doc.objects.find(object => object.piece === 'trolley-track');
    assert.ok(rail && bed);
    store.setState({ doc, saved: doc, projectId: null, selected: null, cursor: [0, 0, 0], placing: null, wireframe: false, view: '3d' });
    const canvas = dom.window.document.querySelector('canvas');
    extend(THREE);
    const gl = { domElement: canvas, render() {}, setSize() {}, setPixelRatio() {}, shadowMap: {}, capabilities: { getMaxAnisotropy: () => 1 } };
    root = createRoot(canvas);
    let state;
    await root.configure({ gl, events, frameloop: 'never', size: { width: 900, height: 600, top: 0, left: 0 }, onCreated: next => { state = next; } });
    await act(async () => root.render(createElement(LayoutScene)));
    async function click(x, z) {
      const { camera, scene, events: eventManager } = state.get();
      camera.clearViewOffset();
      camera.up.set(0, 0, -1);
      camera.position.set(x, 30, z);
      camera.lookAt(x, 0, z);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld(true);
      scene.updateMatrixWorld(true);
      const pointer = { offsetX: 450, offsetY: 300, button: 0, pointerId: 1, target: canvas };
      await act(async () => {
        eventManager.handlers.onPointerDown(pointer);
        eventManager.handlers.onPointerUp(pointer);
        eventManager.handlers.onClick(pointer);
      });
      return store.getState().selected;
    }
    const [x, , z] = rail.position;
    assert.equal(await click(x, z), rail.id);
    assert.equal(await click(-90, 75), null);
    await act(async () => store.setState({ wireframe: true }));
    assert.equal(await click(x, z), bed.id);
    await act(async () => store.setState({ selected: null, wireframe: false, placing: 'crate' }));
    const count = store.getState().doc.objects.length;
    await click(x, z);
    assert.equal(store.getState().doc.objects.length, count + 1);
    assert.equal(store.getState().doc.objects.at(-1).piece, 'crate');
  } finally {
    if (root) await act(async () => root.unmount());
    dom.window.close();
    hook.deregister();
    for (const [name, descriptor] of globals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  }
});
