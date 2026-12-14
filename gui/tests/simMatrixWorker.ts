import { parentPort, workerData } from "node:worker_threads";
import { SimRuntime, type TrafficProfile } from "../src/sim/SimRuntime";
import { AUTORSKIE } from "../src/sim/layouts/autorskieRondo";
import { DWUFAZOWE } from "../src/sim/layouts/skrzyzowanieDwufazowe";
import type { DfaModel } from "../src/sim/signals";
import { makeMockStageApp } from "./mockStage";

export interface MatrixTask {
  mapName: "rondo_autorskie" | "skrzyzowanie_dwufazowe";
  speed: number;
  profile: TrafficProfile;
  night: boolean;
  dfa: DfaModel;
}

export interface MatrixResult {
  mapName: string;
  speed: number;
  profile: TrafficProfile;
  night: boolean;
  ok: boolean;
  cycles: number;
  simSec: number;
  completed: number;
  throughput: string;
  avgWait: string;
  collision: string | null;
  collisionAtSec: number | null;
  stuck120s: string[];
}

const task = workerData as MatrixTask;
const layout = task.mapName === "rondo_autorskie" ? AUTORSKIE : DWUFAZOWE;

const sim = new SimRuntime(makeMockStageApp(layout));
sim.setDfa(task.dfa);
sim.setTrafficProfile(task.profile);
sim.setNightMode(task.night);
sim.setSpeed(task.speed);
sim.setRunning(true);

const DT = 1 / 30;
const TARGET_CYCLES = 10;
const MAX_SIM_SEC = 1000;

let simSec = 0;
let firstCollision: string | null = null;
let collisionAtSec: number | null = null;

while (simSec < MAX_SIM_SEC) {
  sim.tick(DT);
  simSec += DT * task.speed;
  const hud = sim.getHud();
  if (hud.collisions.length > 0) {
    firstCollision = hud.collisions.join(", ");
    collisionAtSec = Number(simSec.toFixed(2));
    break;
  }
  if (Number(hud.cycles) >= TARGET_CYCLES) {
    break;
  }
}

const hud = sim.getHud();
const stuck = sim
  .getStuckVehicles(120)
  .map((s) => `${s.id}(${s.stallSec}s:${s.reason})`);
const cycles = Number(hud.cycles);
const ok =
  !firstCollision &&
  cycles >= TARGET_CYCLES &&
  hud.metrics.completed > 0 &&
  stuck.length === 0;

const result: MatrixResult = {
  mapName: task.mapName,
  speed: task.speed,
  profile: task.profile,
  night: task.night,
  ok,
  cycles,
  simSec: Math.round(simSec),
  completed: hud.metrics.completed,
  throughput: hud.metrics.throughputPerMin,
  avgWait: hud.metrics.avgWaitSec,
  collision: firstCollision,
  collisionAtSec,
  stuck120s: stuck,
};

parentPort?.postMessage(result);
