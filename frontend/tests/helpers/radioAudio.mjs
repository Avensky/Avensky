// Keep the same media lifecycle for tuning, range changes and DJ breaks.
// Capture every deck so the tests can also check disposal and late events.
export function radioAudio(created, currentTime = 0) {
  return class {
    constructor(src = "") {
      this.src = src;
      this.paused = true;
      this.currentTime = currentTime;
      created?.(this);
    }
    async play() { this.paused = false; this.onplay?.(); }
    pause() { this.paused = true; this.onpause?.(); }
    removeAttribute(name) { if (name === "src") this.src = ""; }
    load() { this.currentTime = 0; }
  };
}
