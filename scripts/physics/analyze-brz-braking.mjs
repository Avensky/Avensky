#!/usr/bin/env node

import fs from "node:fs";

const WHEELS = ["FL", "FR", "RL", "RR"];
const NEWTONS_PER_POUND_FORCE = 4.4482216153;

function parseCsv(text) {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 2) throw new Error("capture needs a header and at least one row");
  const headers = lines[0].split(",");
  if (new Set(headers).size !== headers.length) throw new Error("duplicate telemetry header");
  return lines.slice(1).map((line, index) => {
    const values = line.split(",");
    if (values.length !== headers.length) throw new Error("row " + (index + 2) + " has a different column count");
    return Object.fromEntries(headers.map((header, column) => [
      header,
      values[column].trim() === "" ? NaN : Number(values[column]),
    ]));
  });
}

function requireColumns(rows) {
  const required = ["tick", "station", "speed", "cmd_brake"];
  for (const wheel of WHEELS) required.push(wheel + "_hit", wheel + "_load_N");
  for (const column of required) {
    if (!rows.every(row => Number.isFinite(row[column]))) throw new Error("missing numeric column " + column);
  }
}

function mph(metersPerSecond) {
  return metersPerSecond / 0.44704;
}

function lbf(newtons) {
  return newtons / NEWTONS_PER_POUND_FORCE;
}

function horizontalDistance(start, end) {
  if ([start.x, start.z, end.x, end.z].every(Number.isFinite)) return Math.hypot(end.x - start.x, end.z - start.z);
  return Math.abs(end.station - start.station);
}

function summarizeInterval(rows, start, end, dtSeconds) {
  const first = rows[start];
  const last = rows[end];
  const minimumLoads = Object.fromEntries(WHEELS.map(wheel => [
    wheel,
    Math.min(...rows.slice(start, end + 1).map(row => lbf(row[wheel + "_load_N"]))),
  ]));
  const minimumLoadedWheels = Math.min(...rows.slice(start, end + 1).map(row =>
    WHEELS.filter(wheel => row[wheel + "_hit"] === 1 && row[wheel + "_load_N"] > 0).length));
  return {
    first_tick: first.tick,
    last_tick: last.tick,
    elapsed_seconds: (last.tick - first.tick) * dtSeconds,
    distance_m: horizontalDistance(first, last),
    start_mph: mph(first.speed),
    end_mph: mph(last.speed),
    minimum_load_lbf: minimumLoads,
    minimum_loaded_wheels: minimumLoadedWheels,
    stopped: mph(last.speed) <= 0.5,
  };
}

export function analyzeBraking(text, options = {}) {
  const brakeThreshold = options.brakeThreshold === undefined ? 0.05 : options.brakeThreshold;
  const dtSeconds = options.dtSeconds === undefined ? 1 / 60 : options.dtSeconds;
  const stopMph = options.stopMph === undefined ? 0.5 : options.stopMph;
  const restartMph = options.restartMph === undefined ? 2 : options.restartMph;
  const rows = parseCsv(text);
  requireColumns(rows);
  if (!rows.every((row, index) => index === 0 || row.tick === rows[index - 1].tick + 1)) {
    throw new Error("capture ticks must be consecutive");
  }
  const intervals = [];
  let start = null;
  for (let index = 0; index <= rows.length; index++) {
    const active = index < rows.length && rows[index].cmd_brake >= brakeThreshold;
    if (active && start === null) start = index;
    if (!active && start !== null) {
      const end = index - 1;
      const interval = summarizeInterval(rows, start, end, dtSeconds);
      interval.stopped = mph(rows[end].speed) <= stopMph;
      interval.restart_tick = null;
      for (let next = end + 1; next < rows.length; next++) {
        if (mph(rows[next].speed) > restartMph) {
          interval.restart_tick = rows[next].tick;
          break;
        }
      }
      intervals.push(interval);
      start = null;
    }
  }
  return { rows: rows.length, brake_threshold: brakeThreshold, intervals };
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const capture = process.argv[2];
  if (!capture) throw new Error("usage: analyze-brz-braking.mjs capture.csv [brake_threshold]");
  const threshold = process.argv[3] === undefined ? 0.05 : Number(process.argv[3]);
  process.stdout.write(JSON.stringify(analyzeBraking(fs.readFileSync(capture, "utf8"), {
    brakeThreshold: threshold,
  }), null, 2) + "\n");
}
