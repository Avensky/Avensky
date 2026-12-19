export function audioRuntime(fixture) {
  const sources = [], buffers = [];
  const param = () => ({ value: 0, cancelScheduledValues() {}, setValueAtTime(v) { this.value = v; },
    setTargetAtTime(v) { this.value = v; }, linearRampToValueAtTime(v) { this.value = v; } });
  const node = () => ({ connections: [], connect(next) { this.connections.push(next); return next; }, disconnect() { this.connections = []; } });
  const spatial = () => Object.fromEntries(["positionX", "positionY", "positionZ", "forwardX", "forwardY", "forwardZ", "upX", "upY", "upZ"].map(key => [key, param()]));
  const source = () => {
    const events = new EventTarget();
    const value = { ...node(), playbackRate: param(), frequency: param(), starts: 0, stops: 0,
      start(...args) { this.starts++; this.startArgs = args; }, stop(at) { this.stops++; this.stopAt = at; this.onended?.(); events.dispatchEvent(new Event("ended")); },
      addEventListener: events.addEventListener.bind(events) };
    sources.push(value); return value;
  };
  const context = {
    state: "running", currentTime: 1, listener: spatial(),
    createGain: () => ({ ...node(), gain: param() }), createBufferSource: source, createOscillator: source,
    createBiquadFilter: () => ({ ...node(), frequency: param(), Q: param(), gain: param() }),
    createPanner: () => ({ ...node(), ...spatial() }), createDelay: () => ({ ...node(), delayTime: param() }),
    createBuffer: () => ({ copyToChannel() {} }),
    async decodeAudioData(data) {
      buffers.push(data);
      if (fixture.hold.has(data.clip)) await new Promise(resolve => fixture.decodes.push(resolve));
      return data;
    },
  };
  return { context, output: context.createGain(), sources, buffers };
}
