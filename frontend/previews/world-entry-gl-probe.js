// Opt-in local GL attribution. No runtime imports, extra GL queries, or fences.
(() => {
let sourceTrace;
const phase = () => sourceTrace?.marks.at(-1)?.phase ?? "world-loading";
const mode = () => sourceTrace?.frames.at(-1)?.mode ?? null;
const observedRenderers = [];
const boundedPush = (items, value, limit = 2400) => {
	if (items.length === limit) items.shift();
	items.push(value);
};
const glPasses = [], glStack = [];
const glPhaseFrames = {};
const captureWindows = new Map([
	["rain-preparation", 16],
	["alive-before-impact", 16],
	["fatal-impact-destruction", 16],
	["defeat-mouse-orbit", 16],
	["confirmed-recovery-1", 16],
	["weather-strike", 16],
	["cadence-driving", 16],
	["cadence-wreck", 16],
	["cadence-wreck-discard", 16],
	["cadence-wreck-restored", 16],
	["cadence-restored", 16],
	["cadence-alive-exterior", 16]
]);
const maxWeatherDrawsPerPass = 8;
const glIds = new WeakMap();
const glDraws = new Map();
const glPrograms = new Map();
const worldCovered = () => Boolean(window.document?.querySelector("[data-world-cover]"));
const glDataOwners = new Map();
const glRestores = [];
const profiledRenderers = new WeakSet();
let glIdCount = 0, glPassCount = 0, glDraw;
const glId = (value) => {
	if (value === null || typeof value !== "object") return null;
	let id = glIds.get(value);
	if (!id) {
		id = "r" + ++glIdCount;
		glIds.set(value, id);
	}
	return id;
};
const retainSlow = (items, value) => {
	if (items.length < 16) items.push(value);
	else {
		let min = 0;
		for (let i = 1; i < items.length; i++) if (items[i].ms < items[min].ms) min = i;
		if (value.ms > items[min].ms) items[min] = value;
	}
};
const ownData = (value, owner) => {
	const id = glId(value);
	if (!id) return;
	let owners = glDataOwners.get(id);
	if (!owners) {
		owners = new Set();
		glDataOwners.set(id, owners);
	}
	owners.add(owner);
};
const ownTexture = (value, owner) => {
	if (!value?.isTexture) return;
	const texture = value;
	ownData(texture.image, owner);
	if (texture.image?.data) ownData(texture.image.data, owner);
};
const rendererCounts = (renderer) => ({
	...renderer.info.memory,
	programs: renderer.info.programs?.length ?? 0
});
function installGLAttribution(renderer) {
	if (profiledRenderers.has(renderer)) return;
	profiledRenderers.add(renderer);
	const gl = renderer.getContext();
	observedRenderers.push({
		renderer: glId(renderer),
		context: glId(gl),
		at: performance.now()
	});
	const methods = gl;
	const boundBuffers = new Map();
	let weatherCallOwner;
	const bufferBytes = (value, offset = 0, length) => {
		if (typeof value === "number") return value;
		if (value instanceof ArrayBuffer) return value.byteLength;
		if (!ArrayBuffer.isView(value)) return 0;
		const size = "BYTES_PER_ELEMENT" in value ? Number(value.BYTES_PER_ELEMENT) : 1;
		return length ? length * size : Math.max(0, value.byteLength - offset * size);
	};
	const observed = [
		"createProgram",
		"createShader",
		"shaderSource",
		"attachShader",
		"compileShader",
		"linkProgram",
		"getProgramParameter",
		"getShaderParameter",
		"getProgramInfoLog",
		"getShaderInfoLog",
		"getActiveUniform",
		"getActiveAttrib",
		"getUniformLocation",
		"getAttribLocation",
		"useProgram",
		"createBuffer",
		"bindBuffer",
		"bufferData",
		"bufferSubData",
		"createTexture",
		"texImage2D",
		"texImage3D",
		"texSubImage2D",
		"texSubImage3D",
		"texStorage2D",
		"texStorage3D",
		"compressedTexImage2D",
		"compressedTexImage3D",
		"compressedTexSubImage2D",
		"compressedTexSubImage3D",
		"generateMipmap",
		"renderbufferStorage",
		"renderbufferStorageMultisample",
		"drawElements",
		"drawArrays",
		"drawElementsInstanced",
		"drawArraysInstanced",
		"finish"
	];
	for (const name of observed) {
		const original = methods[name];
		if (typeof original !== "function") continue;
		methods[name] = function(...args) {
			if (name === "bindBuffer") boundBuffers.set(args[0], args[1]);
			const pass = glStack.at(-1);
			if (!pass) {
				// Program initialization normally runs between render passes during
				// covered entry. Follow the native handle through to its first draw.
				const logAt = name === "getProgramInfoLog" ? performance.now() : null;
				const result = original.apply(gl, args);
				if (logAt !== null) {
					const program = glPrograms.get(glId(args[0]));
					if (program) program.firstInfoLog ??= {
						at: logAt, ms: performance.now() - logAt, covered: worldCovered(), phase: phase()
					};
				}
				if (name === "createProgram") glPrograms.set(glId(result), {
					at: performance.now(),
					covered: worldCovered(),
					phase: phase(),
					draw: glDraw,
					target: glId(renderer.getRenderTarget())
				});
				return result;
			}
			const at = performance.now();
			const result = original.apply(gl, args);
			const done = performance.now(), ms = done - at;
			if (name === "finish" && pass.main && renderer.getRenderTarget() === null) {
				pass.submittedAt = at;
				pass.finishedAt = done;
			}
			const metric = pass.calls[name] ??= {
				calls: 0,
				ms: 0,
				maxMs: 0,
				bytes: 0
			};
			metric.calls++;
			metric.ms += ms;
			metric.maxMs = Math.max(metric.maxMs, ms);
			if (name.startsWith("draw")) {
				if (weatherCallOwner?.pass === pass) weatherCallOwner.nativeDraws++;
				const mesh = glDraws.get(glDraw)?.name;
				if (mesh?.startsWith("road-visual-")) pass.roadDraws.visual++;
				else if (mesh?.startsWith("road-fallback-") || mesh?.startsWith("road-collision-")) pass.roadDraws.fallback++;
			}
			if (name === "getProgramInfoLog") {
				const program = glPrograms.get(glId(args[0]));
				if (program) program.firstInfoLog ??= { at, ms, covered: worldCovered(), phase: phase() };
			}
			if (weatherCallOwner?.pass === pass && (name === "getProgramInfoLog" || name === "getShaderInfoLog")) {
				const logs = weatherCallOwner.calls[name] ??= { calls: 0, ms: 0 };
				logs.calls++;
				logs.ms += ms;
			}
			const call = {
				name,
				at,
				ms,
				draw: glDraw,
				target: glId(renderer.getRenderTarget())
			};
			if (/Program|Shader|Uniform|Attrib/.test(name)) {
				call.resource = glId(args[0]);
				if (typeof args[1] === "number" || typeof args[1] === "string") call.parameter = args[1];
			}
			if (name === "createProgram") {
				call.resource = glId(result);
				glPrograms.set(call.resource, {
					at, covered: worldCovered(),
					phase: phase(),
					draw: glDraw,
					target: call.target,
					pass: pass.id
				});
			}
			if (name === "bufferData" || name === "bufferSubData") {
				const allocation = name === "bufferData", data = args[allocation ? 1 : 2];
				const bytes = bufferBytes(data, Number(args[3] ?? 0), args[4]);
				metric.bytes += bytes;
				Object.assign(call, {
					data: glId(data),
					buffer: glId(boundBuffers.get(args[0])),
					bytes,
					allocation,
					byteOffset: allocation ? 0 : args[1],
					bufferTarget: args[0]
				});
				boundedPush(pass.uploads, call, 256);
			} else if (/^(tex|compressedTex)/.test(name)) {
				const data = args.find((value) => value !== null && typeof value === "object");
				const dimensions = data;
				Object.assign(call, {
					data: glId(data),
					sourceWidth: dimensions?.width,
					sourceHeight: dimensions?.height,
					arguments: args.filter((value) => typeof value === "number")
				});
				// Provided typed-view size can exceed a subimage transfer. Storage
				// dimensions/format are separate; driver allocation bytes are unknown.
				if (ArrayBuffer.isView(data)) {
					call.sourceViewBytes = data.byteLength;
					metric.sourceViewBytes = (metric.sourceViewBytes ?? 0) + data.byteLength;
				}
				boundedPush(pass.uploads, call, 256);
			}
			retainSlow(pass.slowCalls, call);
			pass.probeBookkeepingMs += performance.now() - done;
			return result;
		};
		glRestores.push(() => {
			methods[name] = original;
		});
	}
	const originalDirect = renderer.renderBufferDirect;
	renderer.renderBufferDirect = function(...args) {
		const [camera, , geometry, material, object] = args;
		const pass = glStack.at(-1), beforeProbe = pass ? performance.now() : 0;
		const key = [
			object.uuid,
			geometry.uuid,
			material.uuid
		].join("/");
		let record = glDraws.get(key);
		if (!record) {
			const ancestors = [];
			let parent = object;
			for (let depth = 0; parent && depth < 10; depth++, parent = parent.parent) if (parent.name) ancestors.push(parent.name);
			const mesh = object;
			for (const [name, attribute] of Object.entries(geometry.attributes)) ownData(attribute.array, key + ":" + name);
			if (geometry.index) ownData(geometry.index.array, key + ":index");
			for (const name of ["instanceMatrix", "instanceColor"]) if (mesh[name]) ownData(mesh[name].array, key + ":" + name);
			for (const [name, value] of Object.entries(material)) ownTexture(value, key + ":" + name);
			if (material.isShaderMaterial) for (const [name, uniform] of Object.entries(material.uniforms)) {
				ownTexture(uniform.value, key + ":uniform:" + name);
				if (Array.isArray(uniform.value)) uniform.value.forEach((value, index) => ownTexture(value, key + ":uniform:" + name + ":" + index));
			}
			const physical = material;
			record = {
				object: object.uuid,
				name: object.name,
				type: object.type,
				ancestors,
				geometry: geometry.uuid,
				material: material.uuid,
				materialName: material.name,
				materialType: material.type,
				transparent: material.transparent,
				side: material.side,
				transmission: physical.transmission ?? 0,
				firstAt: performance.now(),
				firstPhase: phase(),
				firstMode: mode(),
				firstTarget: glId(renderer.getRenderTarget()),
				firstCamera: camera.uuid,
				programs: {}
			};
			glDraws.set(key, record);
			pass?.newDraws.push(key);
		}
		const previousDraw = glDraw;
		glDraw = key;
		const previousWeatherOwner = weatherCallOwner;
		weatherCallOwner = undefined;
		// The slowest-call sample may omit fast or zero-duration native calls.
		// Count every log query for these named submissions in captured passes.
		if (pass && (object.name === "world-rain" || object.name === "storm-lightning")) {
			if (pass.weatherDraws.length < maxWeatherDrawsPerPass) weatherCallOwner = { pass, calls: {}, nativeDraws: 0 };
			else pass.weatherDrawsDropped++;
		}
		const at = pass ? performance.now() : 0;
		if (pass) pass.probeBookkeepingMs += at - beforeProbe;
		try {
			return originalDirect.apply(renderer, args);
		} finally {
			const done = pass ? performance.now() : 0;
			const boneTexture = object.skeleton?.boneTexture;
			if (boneTexture && record.boneTexture !== boneTexture.uuid) {
				ownTexture(boneTexture, key + ":boneTexture");
				record.boneTexture = boneTexture.uuid;
			}
			const program = renderer.properties.get(material).currentProgram;
			const programId = glId(program?.program);
			if (programId) {
				const target = glId(renderer.getRenderTarget());
				const weather = object.name === "world-rain" || object.name === "storm-lightning";
				const byTarget = weather ? (record.weatherFirstUses ??= {}) : null;
				const targetKey = programId + "/" + (target ?? "canvas");
				if (!record.programs[programId] || (byTarget && !byTarget[targetKey])) {
					const use = { program: programId, target, camera: camera.uuid, at: performance.now(),
						phase: phase(), mode: mode(), pass: pass?.id, name: program.name, type: program.type };
					record.programs[programId] ??= use;
					if (byTarget) byTarget[targetKey] = use;
				}
			}
			if (pass) {
				const submission = {
					draw: key,
					ms: done - at,
					at,
					program: programId,
					target: glId(renderer.getRenderTarget()),
					camera: camera.uuid
				};
				retainSlow(pass.slowDraws, submission);
				if (weatherCallOwner) pass.weatherDraws.push({ ...submission, calls: weatherCallOwner.calls, nativeDraws: weatherCallOwner.nativeDraws });
				pass.probeBookkeepingMs += performance.now() - done;
			}
			glDraw = previousDraw;
			weatherCallOwner = previousWeatherOwner;
		}
	};
	glRestores.push(() => {
		renderer.renderBufferDirect = originalDirect;
	});
	const original = renderer.render;
	renderer.render = function(scene, camera) {
		const parent = glStack.at(-1);
		const phaseName = parent?.phase ?? phase();
		const main = !parent && renderer.getRenderTarget() === null && Boolean(scene.getObjectByName("occupied-gameplay-drivers"));
		if (!parent && (!main || (glPhaseFrames[phaseName] ?? 0) >= (captureWindows.get(phaseName) ?? 0))) {
			return original.call(renderer, scene, camera);
		}
		if (main) glPhaseFrames[phaseName] = (glPhaseFrames[phaseName] ?? 0) + 1;
		const pass = {
			id: ++glPassCount,
			renderer: glId(renderer),
			context: glId(gl),
			parent: parent?.id ?? null,
			phase: phaseName,
			mode: mode(),
			at: performance.now(),
			target: glId(renderer.getRenderTarget()),
			camera: camera.uuid,
			cameraName: camera.name,
			main,
			shadowEnabled: renderer.shadowMap.enabled,
			shadowAutoUpdate: renderer.shadowMap.autoUpdate,
			probeBookkeepingMs: 0,
			before: rendererCounts(renderer),
			calls: {},
			uploads: [],
			slowCalls: [],
			slowDraws: [],
			roadDraws: { visual: 0, fallback: 0 },
			weatherDraws: [],
			weatherDrawsDropped: 0,
			newDraws: []
		};
		glPasses.push(pass);
		glStack.push(pass);
		try {
			return original.call(renderer, scene, camera);
		} finally {
			pass.endedAt = performance.now();
			pass.after = rendererCounts(renderer);
			glStack.pop();
		}
	};
	glRestores.push(() => {
		renderer.render = original;
	});
}
const observer = (event) => {
	const renderer = event.detail;
	if (renderer?.isWebGLRenderer && typeof renderer.render === "function" &&
      typeof renderer.renderBufferDirect === "function" && typeof renderer.getContext === "function") installGLAttribution(renderer);
};
const host = window;
const tools = host.__THREE_DEVTOOLS__ ??= new EventTarget();
tools.addEventListener("observe", observer);
Object.assign(window, { auditGL: {
	bind(trace) {
		sourceTrace = trace;
	},
	snapshot() {
		return {
			scope: "Each named capture window counts main frames and includes their nested renders. Native call totals belong to the innermost pass. Draw and render wall times include child work. First-use registries span the finite cold run.",
			captureWindows: Object.fromEntries(captureWindows),
			maxWeatherDrawsPerPass,
			limits: "CPU wall time inside GL APIs is not GPU elapsed time. finish can include previously queued work. Buffer upload bytes follow supplied offsets/lengths. Texture sourceViewBytes count the provided typed view, not exact transferred bytes or driver allocation sizes. Ownership covers geometry attributes, material textures, shallow shader uniforms and bone textures; internally generated textures may remain unattributed. Top 16 slow calls/draws and last 256 upload calls per pass are retained. Observer bookkeeping is approximate, without a matched uninstrumented timing claim. Pass modes/frame numbers are joined to the original fixture trace after capture.",
			observedRenderers,
			passes: glPasses,
			draws: Object.fromEntries(glDraws),
			programs: Object.fromEntries(glPrograms),
			dataOwners: Object.fromEntries([...glDataOwners].map(([id, owners]) => [id, [...owners]]))
		};
	},
	dispose() {
		for (const restore of glRestores.reverse()) restore();
		tools.removeEventListener("observe", observer);
	}
} });

})();
