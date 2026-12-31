#!/usr/bin/env node

import fs from "node:fs";

const WHEELS = ["FL", "FR", "RL", "RR"];
const NEWTONS_PER_POUND_FORCE = 4.4482216153;

function parseCsv(text) {
  const rows = text.trim().split(/\r?\n/);
  if (rows.length < 2) throw new Error("capture needs a header and at least one row");
  const headers = rows[0].split(",");
  if (new Set(headers).size !== headers.length) throw new Error("duplicate telemetry header");
  return rows.slice(1).map((line, index) => {
    const values = line.split(",");
    if (values.length !== headers.length) throw new Error(`row ${index + 2} has a different column count`);
    return Object.fromEntries(headers.map((header, column) => [header, values[column].trim() === "" ? NaN : Number(values[column])]));
  });
}

function requireColumns(rows, extraColumns = []) {
  const required = ["tick", "station", "speed", "cmd_throttle", "cmd_brake", "body_contact", "guard_reset", "room_clamp", ...extraColumns];
  for (const wheel of WHEELS) required.push(`${wheel}_hit`, `${wheel}_load_N`, `${wheel}_travel`);
  for (const column of required) {
    if (!rows.every(row => Number.isFinite(row[column]))) throw new Error(`missing numeric column ${column}`);
  }
}

function mph(metersPerSecond) {
  return metersPerSecond / 0.44704;
}

function wheelState(row) {
  return Object.fromEntries(WHEELS.map(wheel => [wheel, {
    hit: row[`${wheel}_hit`],
    load_lbf: row[`${wheel}_load_N`] / NEWTONS_PER_POUND_FORCE,
    travel_percent: row[`${wheel}_travel`] * 100,
  }]));
}

function hasLoadedContact(row, wheel) {
  return row[`${wheel}_hit`] === 1 && row[`${wheel}_load_N`] > 0;
}

function summarizeLoadedSupport(rows) {
  const rowsByWheelCount = [0, 0, 0, 0, 0];
  let minimumWheels = WHEELS.length + 1;
  let firstMinimum;
  for (const row of rows) {
    const supportedWheels = WHEELS.filter(wheel => hasLoadedContact(row, wheel));
    const count = supportedWheels.length;
    rowsByWheelCount[count]++;
    if (count < minimumWheels) {
      minimumWheels = count;
      firstMinimum = { tick: row.tick, station_m: row.station, supportedWheels };
    }
  }
  return { minimumWheels, rowsByWheelCount, firstMinimum };
}

function isClamp(before, after) {
  return after.room_clamp === 1 && after.cmd_brake === 0 && after.cmd_throttle > 0 &&
    after.body_contact === 0 && after.guard_reset === 0 &&
    WHEELS.every(wheel => hasLoadedContact(after, wheel)) && mph(before.speed) - mph(after.speed) > 5;
}

export function analyzeCapture(text, station = null) {
  const rows = parseCsv(text);
  requireColumns(rows);
  const ordered = rows.every((row, index) => index === 0 || row.tick === rows[index - 1].tick + 1);
  if (!ordered) throw new Error("capture ticks must be consecutive");
  const index = station === null ? Math.floor(rows.length / 2) : rows.reduce((best, row, i) =>
    Math.abs(row.station - station) < Math.abs(rows[best].station - station) ? i : best, 0);
  const events = [];
  for (let i = 1; i < rows.length; i++) {
    if (isClamp(rows[i - 1], rows[i])) events.push({
      tick: rows[i].tick,
      station_m: rows[i].station,
      before_mph: mph(rows[i - 1].speed),
      after_mph: mph(rows[i].speed),
      throttle_percent: rows[i].cmd_throttle * 100,
      brake_percent: rows[i].cmd_brake * 100,
      wheels: wheelState(rows[i]),
    });
  }
  return {
    rows: rows.length,
    ordered,
    selected: { tick: rows[index].tick, station_m: rows[index].station, wheels: wheelState(rows[index]) },
    clampEvents: events,
    contactContinuity: Math.min(...rows.map(row => WHEELS.reduce((count, wheel) => count + row[`${wheel}_hit`], 0))),
    loadedSupport: summarizeLoadedSupport(rows),
    roomClampRows: rows.filter(row => row.room_clamp === 1).length,
    resetRows: rows.filter(row => row.guard_reset === 1 || row.body_contact === 1).length,
  };
}

export function compareCaptures(leftText, rightText) {
  const left = parseCsv(leftText);
  const right = parseCsv(rightText);
  requireColumns(left, ["x", "z"]);
  requireColumns(right, ["x", "z"]);
  let rightIndex = 0;
  let speedDifferences = 0;
  let positionDifferences = 0;
  let maxHorizontalSeparationM = 0;
  let comparedRows = 0;
  for (const leftRow of left) {
    while (rightIndex + 1 < right.length && Math.abs(right[rightIndex + 1].station - leftRow.station) <= Math.abs(right[rightIndex].station - leftRow.station)) rightIndex++;
    const rightRow = right[rightIndex];
    if (!rightRow || Math.abs(rightRow.station - leftRow.station) > 0.05) continue;
    comparedRows++;
    if (leftRow.speed !== rightRow.speed) speedDifferences++;
    if (leftRow.x !== rightRow.x || leftRow.z !== rightRow.z) positionDifferences++;
    maxHorizontalSeparationM = Math.max(maxHorizontalSeparationM, Math.hypot(leftRow.x - rightRow.x, leftRow.z - rightRow.z));
  }
  return { leftRows: left.length, rightRows: right.length, comparedRows, speedDifferences, positionDifferences, maxHorizontalSeparationM };
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const [capture, stationText] = process.argv.slice(2);
  if (!capture) throw new Error("usage: check-brz-clamp.mjs capture.csv [station_m]");
  const output = analyzeCapture(fs.readFileSync(capture, "utf8"), stationText === undefined ? null : Number(stationText));
  process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
}
