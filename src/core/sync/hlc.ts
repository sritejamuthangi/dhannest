/**
 * Hybrid logical clock (HLC): wall-clock milliseconds, a counter and the device id, formatted
 * with fixed widths so plain string comparison orders them. Every device issues strictly
 * increasing values even if its wall clock jumps backwards, and observing a remote clock moves
 * the local one forward (bounded, so a device with a wildly wrong clock cannot poison others).
 *
 *   000001773568800000.000003.<deviceId>
 */
export interface Hlc {
  wall: number;
  counter: number;
  node: string;
}

const WALL_DIGITS = 15;
const COUNTER_DIGITS = 6;
const MAX_COUNTER = 999_999;
/** Remote clocks are trusted at most this far ahead of the local wall clock. */
export const MAX_DRIFT_MS = 24 * 60 * 60 * 1000;
export const HLC_PATTERN = /^(\d{15})\.(\d{6})\.([A-Za-z0-9-]{1,64})$/;

export function formatHlc({ wall, counter, node }: Hlc): string {
  return `${String(Math.max(0, Math.trunc(wall))).padStart(WALL_DIGITS, '0')}.${String(counter).padStart(COUNTER_DIGITS, '0')}.${node}`;
}

export function parseHlc(value: string): Hlc | null {
  const match = HLC_PATTERN.exec(value);
  if (!match?.[1] || !match[2] || !match[3]) return null;
  return { wall: Number(match[1]), counter: Number(match[2]), node: match[3] };
}

export function zeroHlc(node: string): Hlc {
  return { wall: 0, counter: 0, node };
}

/** Next clock for a local event. */
export function tickHlc(state: Hlc, nowMs: number): Hlc {
  const wall = Math.max(state.wall, nowMs);
  const counter = wall === state.wall ? state.counter + 1 : 0;
  return counter > MAX_COUNTER
    ? { wall: wall + 1, counter: 0, node: state.node }
    : { wall, counter, node: state.node };
}

/** Moves the local clock past a remote one (clamped to MAX_DRIFT_MS into the future). */
export function receiveHlc(state: Hlc, remote: Hlc, nowMs: number): Hlc {
  const remoteWall = Math.min(remote.wall, nowMs + MAX_DRIFT_MS);
  const wall = Math.max(state.wall, remoteWall, nowMs);
  let counter = 0;
  if (wall === state.wall && wall === remoteWall)
    counter = Math.max(state.counter, remote.counter) + 1;
  else if (wall === state.wall) counter = state.counter + 1;
  else if (wall === remoteWall) counter = remote.counter + 1;
  return counter > MAX_COUNTER
    ? { wall: wall + 1, counter: 0, node: state.node }
    : { wall, counter, node: state.node };
}

/** HLC for a moment in the past (used when a device joins with data edited before sync). */
export function hlcAt(iso: string, node: string): string {
  const wall = Date.parse(iso);
  return formatHlc({ wall: Number.isFinite(wall) ? wall : 0, counter: 0, node });
}

export function hlcToIso(value: string): string {
  const parsed = parseHlc(value);
  return new Date(parsed ? parsed.wall : 0).toISOString();
}
