import fs from "node:fs";
import Konva from "konva";
import { SimRuntime, type TrafficProfile } from "../src/sim/SimRuntime";
import { AUTORSKIE } from "../src/sim/layouts/autorskieRondo";
import { DWUFAZOWE } from "../src/sim/layouts/skrzyzowanieDwufazowe";
import type { RoundaboutLayout } from "../src/sim/layouts/types";
import type { DfaModel } from "../src/sim/signals";
import type { StageApp } from "../src/sim/StageApp";

const dfasPath = process.argv[2];
if (!dfasPath) {
  throw new Error("Usage: acceptance10Cycles.mjs <dfas.json>");
}
const dfas = JSON.parse(fs.readFileSync(dfasPath, "utf-8")) as {
  rondo: DfaModel;
  dwu: DfaModel;
};

function makeMockStageApp(layout: RoundaboutLayout): StageApp {
  const mkLayer = () => new (Konva.Layer as unknown as new () => unknown)();
  return {
    layout,
    stage: new (Konva.Stage as unknown as new () => unknown)(),
    layers: {
      grass: mkLayer(),
      asphalt: mkLayer(),
      tracks: mkLayer(),
      markings: mkLayer(),
      heatmap: mkLayer(),
      signals: mkLayer(),
      actors: mkLayer(),
      debug: mkLayer(),
    },
    signalNodes: new Map(),
    setLayout(l: RoundaboutLayout) {
      this.layout = l;
    },
    setDebug() {},
    clearDebug() {
      (this.layers.debug as { destroyChildren: () => void }).destroyChildren();
    },
    clearActors() {
      (this.layers.actors as { destroyChildren: () => void }).destroyChildren();
    },
    setHeatmap() {},
    setHeatmapImage() {},
  } as unknown as StageApp;
}

const maps: { name: string; layout: RoundaboutLayout; dfa: DfaModel }[] = [
  { name: "rondo_autorskie", layout: AUTORSKIE, dfa: dfas.rondo },
  { name: "skrzyzowanie_dwufazowe", layout: DWUFAZOWE, dfa: dfas.dwu },
];
const profiles: TrafficProfile[] = [
  "normal",
  "heavy",
  "rush_morning",
  "rush_evening",
];
const modes = [
  { label: "Dzień (światła)", night: false },
  { label: "Nocny (żółte mig.)", night: true },
];

const DT = 1 / 30;
let totalFailed = 0;

for (const map of maps) {
  for (const mode of modes) {
    for (const profile of profiles) {
      const stageApp = makeMockStageApp(map.layout);
      const sim = new SimRuntime(stageApp);
      sim.setDfa(map.dfa);
      sim.setTrafficProfile(profile);
      sim.setNightMode(mode.night);
      sim.setSpeed(1);
      sim.setRunning(true);

      let firstCollision: string | null = null;
      let collisionTimeSec = 0;
      let simSec = 0;
      const maxSec = 900; // safety cap (> 10 cycles)

      while (simSec < maxSec) {
        sim.tick(DT);
        simSec += DT;
        const hud = sim.getHud();
        if (hud.collisions.length > 0 && !firstCollision) {
          firstCollision = hud.collisions.join(", ");
          collisionTimeSec = simSec;
          break;
        }
        if (Number(hud.cycles) >= 10) {
          break;
        }
      }

      const hud = sim.getHud();
      const stuck = sim.getStuckVehicles(120); // > 120s permanent freeze
      const ok =
        !firstCollision && Number(hud.cycles) >= 10 && stuck.length === 0;
      if (!ok) totalFailed += 1;

      console.log(
        JSON.stringify({
          map: map.name,
          mode: mode.label,
          profile,
          ok,
          cycles: Number(hud.cycles),
          simSec: Math.round(simSec),
          throughput: hud.metrics.throughputPerMin,
          avgWait: hud.metrics.avgWaitSec,
          completed: hud.metrics.completed,
          queued: hud.metrics.queued,
          collision: firstCollision,
          collisionAtSec: firstCollision
            ? Number(collisionTimeSec.toFixed(1))
            : null,
          stuck120s: stuck,
        }),
      );
    }
  }
}

if (totalFailed > 0) {
  console.error(`FAILED SCENARIOS: ${totalFailed} / 16`);
  process.exit(1);
}
console.log(
  "ALL 16 SCENARIOS x 10 CYCLES PASSED WITH 0 COLLISIONS AND 0 PERMANENT STALLS",
);
