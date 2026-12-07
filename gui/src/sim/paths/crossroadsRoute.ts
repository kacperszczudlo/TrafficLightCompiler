import type { Cardinal, Point } from "../layouts/types";
import type { PathSample, SimPath } from "./roundaboutRoute";

function dirUnit(dir: Cardinal): Point {
  switch (dir) {
    case "north":
      return { x: 0, y: -1 };
    case "south":
      return { x: 0, y: 1 };
    case "west":
      return { x: -1, y: 0 };
    case "east":
      return { x: 1, y: 0 };
  }
}

function rhtLateral(dir: Cardinal, laneOffset: number): Point {
  // RHT: inbound sits on right side looking toward center, outbound on opposite side.
  switch (dir) {
    case "north":
      return { x: -laneOffset, y: 0 };
    case "south":
      return { x: laneOffset, y: 0 };
    case "west":
      return { x: 0, y: laneOffset };
    case "east":
      return { x: 0, y: -laneOffset };
  }
}

/**
 * Tworzy trasę dla klasycznego skrzyżowania 4-wlotowego (bez wyspy ronda):
 * - przejazd na wprost: linia prosta,
 * - skręt w prawo lub w lewo: gładka krzywa Béziera wewnątrz tarczy skrzyżowania.
 */
export function createCrossroadsRoute(
  cx: number,
  cy: number,
  boxHalf: number,
  entry: Cardinal,
  exit: Cardinal,
  laneOffset: number,
  approachDist: number,
  exitDist: number,
): SimPath {
  const eU = dirUnit(entry);
  const eLat = rhtLateral(entry, laneOffset);
  const start: Point = {
    x: cx + eU.x * (boxHalf + approachDist) + eLat.x,
    y: cy + eU.y * (boxHalf + approachDist) + eLat.y,
  };
  const enterBox: Point = {
    x: cx + eU.x * boxHalf + eLat.x,
    y: cy + eU.y * boxHalf + eLat.y,
  };

  const xU = dirUnit(exit);
  // Outbound RHT side is opposite to inbound lateral
  const xLat = rhtLateral(exit, -laneOffset);
  const leaveBox: Point = {
    x: cx + xU.x * boxHalf + xLat.x,
    y: cy + xU.y * boxHalf + xLat.y,
  };
  const end: Point = {
    x: cx + xU.x * (boxHalf + exitDist) + xLat.x,
    y: cy + xU.y * (boxHalf + exitDist) + xLat.y,
  };

  const SAMPLES = 240;
  const pts: Point[] = [];
  const straight =
    (entry === "west" && exit === "east") ||
    (entry === "east" && exit === "west") ||
    (entry === "north" && exit === "south") ||
    (entry === "south" && exit === "north");
  const rightTurn =
    (entry === "west" && exit === "south") ||
    (entry === "south" && exit === "east") ||
    (entry === "east" && exit === "north") ||
    (entry === "north" && exit === "west");
  const leftTurn =
    (entry === "west" && exit === "north") ||
    (entry === "north" && exit === "east") ||
    (entry === "east" && exit === "south") ||
    (entry === "south" && exit === "west");

  // Punkt kontrolny krzywej Béziera: dla lewoskrętu przeciwne kierunki mijają się bezkolizyjnie przed sobą
  const ctrl: Point = straight
    ? { x: (enterBox.x + leaveBox.x) / 2, y: (enterBox.y + leaveBox.y) / 2 }
    : leftTurn
      ? entry === "west"
        ? { x: cx - 12, y: cy + 12 }
        : entry === "east"
          ? { x: cx + 12, y: cy - 12 }
          : entry === "north"
            ? { x: cx - 12, y: cy - 12 }
            : { x: cx + 12, y: cy + 12 }
      : entry === "north" || entry === "south"
        ? { x: enterBox.x, y: leaveBox.y }
        : { x: leaveBox.x, y: enterBox.y };

  const seg1 = Math.hypot(enterBox.x - start.x, enterBox.y - start.y);
  const seg2 = straight
    ? Math.hypot(leaveBox.x - enterBox.x, leaveBox.y - enterBox.y)
    : 1.5 * Math.hypot(leaveBox.x - enterBox.x, leaveBox.y - enterBox.y);
  const seg3 = Math.hypot(end.x - leaveBox.x, end.y - leaveBox.y);
  const totalApprox = seg1 + seg2 + seg3 || 1;
  const t1 = seg1 / totalApprox;
  const t2 = (seg1 + seg2) / totalApprox;

  for (let i = 0; i <= SAMPLES; i++) {
    const u = i / SAMPLES;
    if (u <= t1) {
      const k = t1 > 0 ? u / t1 : 0;
      pts.push({
        x: start.x + (enterBox.x - start.x) * k,
        y: start.y + (enterBox.y - start.y) * k,
      });
    } else if (u <= t2) {
      const k = t2 > t1 ? (u - t1) / (t2 - t1) : 0;
      const omt = 1 - k;
      pts.push({
        x: omt * omt * enterBox.x + 2 * omt * k * ctrl.x + k * k * leaveBox.x,
        y: omt * omt * enterBox.y + 2 * omt * k * ctrl.y + k * k * leaveBox.y,
      });
    } else {
      const k = 1 - t2 > 0 ? (u - t2) / (1 - t2) : 1;
      pts.push({
        x: leaveBox.x + (end.x - leaveBox.x) * k,
        y: leaveBox.y + (end.y - leaveBox.y) * k,
      });
    }
  }

  const cumLen: number[] = [0];
  for (let i = 1; i < pts.length; i++) {
    cumLen.push(
      cumLen[i - 1] +
        Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y),
    );
  }
  const totalLength = cumLen[cumLen.length - 1] || 1;

  const sample = (t: number): PathSample => {
    const clamped = Math.max(0, Math.min(1, t));
    const target = clamped * totalLength;
    let lo = 0;
    let hi = cumLen.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (cumLen[mid] <= target) lo = mid;
      else hi = mid;
    }
    const seg = cumLen[hi] - cumLen[lo] || 1;
    const f = Math.max(0, Math.min(1, (target - cumLen[lo]) / seg));
    const p0 = pts[lo];
    const p1 = pts[hi];
    const x = p0.x + (p1.x - p0.x) * f;
    const y = p0.y + (p1.y - p0.y) * f;
    const angle = Math.atan2(p1.y - p0.y, p1.x - p0.x);
    const inTurn = !straight && clamped >= t1 * 0.35 && clamped <= t2 * 1.02;
    const blinker = inTurn ? (rightTurn ? "right" : "left") : "none";
    return { x, y, angle, blinker };
  };

  const progressAtStop = (pred: (p: PathSample) => boolean): number => {
    for (let i = 0; i <= 500; i++) {
      const t = i / 500;
      const s = sample(t);
      if (pred(s)) return t;
    }
    return 0.4;
  };

  return { length: totalLength, sample, progressAtStop };
}
