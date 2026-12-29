import Konva from "konva";
import type { StageApp } from "./StageApp";
import type { RoundaboutLayout, Cardinal, Point } from "./layouts/types";
import {
  createRoundaboutRoute,
  stopPredicate,
  ccwSteps,
  ringLaneForExit,
  type SimPath,
} from "./paths/roundaboutRoute";
import { createCrossroadsRoute } from "./paths/crossroadsRoute";
import {
  createCar,
  createBus,
  createPedestrian,
  createBike,
  createTram,
  poseActor,
  poseTram,
  setCarBlinker,
} from "./components/actors";
import { aabbFromCenter, aabbOverlap } from "./collision";
import {
  type DfaModel,
  resolveSignal,
  isSignalGreen,
  isSignalUncontrolled,
  labelForSignal,
  chipClass,
  signalCountdownSec,
} from "./signals";
import { RAIL_X, RAIL_STOP } from "./layouts/autorskieRondo";

interface VehicleActor {
  id: string;
  role: string;
  entry: Cardinal;
  exit: Cardinal;
  node: Konva.Group;
  path: SimPath;
  progress: number;
  /** Stała prędkość liniowa [px/s] — dłuższa trasa = dłuższy czas przejazdu. */
  speedPx: number;
  stopProgress: number;
  /** Stop przed torem z zachodu (wlot). */
  railGateIn: number | null;
  /** Stop przed torem od wschodu (zjazd na W). */
  railGateOut: number | null;
  waitTimer: number;
  stallTimer?: number;
  lastBlockReason?: string;
  /** Pozostały czas przed pierwszym ruchem (wyrównany start). */
  spawnHold: number;
  isBus?: boolean;
  busStopProgress?: number | null;
  busDwellSec?: number;
  busDwellLeft?: number;
  busDwelled?: boolean;
  busMergeX?: [number, number];
}

interface PedActor {
  id: string;
  role: string;
  node: Konva.Group;
  vertical: boolean;
  x: number;
  y: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  dir: number;
  speed: number;
  /** Start poza jezdnią; cel = przeciwny chodnik; po dojściu done. */
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  done: boolean;
  crossing: boolean;
  /** Czas poza jezdnią po przejściu — potem respawn. */
  waitOff: number;
}

interface BikeActor {
  id: string;
  node: Konva.Group;
  path: SimPath;
  progress: number;
  speedPx: number;
  spawnHold: number;
  waitTimer: number;
  crossingArm: Cardinal | null;
  bikeStall?: number;
}

export type TrafficProfile =
  "normal" | "heavy" | "rush_morning" | "rush_evening";

export interface SimHud {
  stateId: string;
  stepLabel: string;
  timeLeft: string;
  cycles: string;
  progress: number;
  chips: { name: string; label: string; cls: string; countdown?: number }[];
  collisions: string[];
  stateIndex: number;
  stateRemainingSec: number;
  simTimeSec: number;
  metrics: {
    completed: number;
    throughputPerMin: string;
    avgWaitSec: string;
    queued: number;
  };
}

export class SimRuntime {
  private stageApp: StageApp;
  private layout: RoundaboutLayout;
  private dfa: DfaModel | null = null;
  private stateIndex = 0;
  private stateRemaining = 0;
  private stateTotal = 1;
  private cycles = 0;
  private running = false;
  private speed = 1;
  private debug = false;
  private unsafeMode = false;
  private nightMode = false;
  private blinkPhase = 0;
  private trafficProfile: TrafficProfile = "normal";
  private heatmapEnabled = false;
  private simTimeSec = 0;
  private completedVehicles = 0;
  private totalWaitSec = 0;
  private queuedVehicles = 0;
  private heatGrid: Float32Array | null = null;
  private heatCols = 0;
  private heatRows = 0;
  private heatCanvas: HTMLCanvasElement | null = null;
  private heatDirty = false;
  private heatAccumDt = 0;
  private static readonly HEAT_CELL = 24;
  /** Callback UI gdy pauza z kolizji (przycisk Wznów + debug). */
  private onPausedByCollision: (() => void) | null = null;
  private vehicles: VehicleActor[] = [];
  private peds: PedActor[] = [];
  private bikes: BikeActor[] = [];
  /** Progress 0→1 along dedicated track; opposite directions never share a rail. */
  private tramEW = 0.2; // W→E on southern WE track
  private tramWE = 0.65; // E→W on northern WE track
  private tramNS = 0.25; // N→S on eastern NS track
  private tramSN = 0.7; // S→N on western NS track
  private tramEWNode: Konva.Group | null = null;
  private tramWENode: Konva.Group | null = null;
  private tramNSNode: Konva.Group | null = null;
  private tramSNNode: Konva.Group | null = null;
  /** Skręt W→S po łuku SW (jak realne rozjazdy na Czyżyńskim). */
  private tramTurnNode: Konva.Group | null = null;
  /** Pociąg po lewej (N→S); progress poza [0,1] = poza kadrem. */
  private tramMoving = { ew: false, we: false, ns: false, sn: false };
  private trainT = -0.35;
  private trainNode: Konva.Group | null = null;
  /** Czas zatrzymania pociągu przed przejazdem (do przerywania ewentualnych deadlocków). */
  private trainHoldSeconds = 0;
  /** Rogatki: zachód/wschód toru × północ/południe jezdni. */
  private barriers: Konva.Group[] = [];
  private barriersDown = false;
  private barrierAnim = 0;
  private railLightW: Konva.Group | null = null;
  private railLightE: Konva.Group | null = null;
  /** HUD PKP: czerwone gdy zamknięte / zagrożenie, inaczej zielone + countdown. */
  private railHudStop = false;
  private railHudCountdown = 0;
  private lastHud: SimHud | null = null;
  private collisionMsgs: string[] = [];
  /** Ile klatek z rzędu para AABB — banner tylko przy trwałym styku, nie przy otarciu. */
  private collisionStreak = new Map<string, number>();
  /** Dystans dojazdu/zjazdu — poza krawędź layoutu (także na pełnym ekranie). */
  private static readonly ARM_RUN = 950;
  private static readonly TRAM_MX = 800;
  private static readonly TRAM_MY = 800;
  private static readonly TRAIN_MY = 600;

  constructor(stageApp: StageApp) {
    this.stageApp = stageApp;
    this.layout = stageApp.layout;
  }

  setLayout(layout: RoundaboutLayout) {
    if (this.layout.id === layout.id) return;
    this.layout = layout;
    this.stageApp.setLayout(layout);
    this.resetMetrics();
    this.spawnActors();
    this.syncSignals();
  }

  setDfa(dfa: DfaModel | null) {
    this.dfa = dfa;
    this.stateIndex = 0;
    this.cycles = 0;
    this.collisionMsgs = [];
    this.collisionStreak.clear();
    if (dfa?.states?.[0]) {
      this.stateTotal = (dfa.states[0].duration_ms || 1000) / 1000;
      this.stateRemaining = this.stateTotal;
    }
    this.resetMetrics();
    this.spawnActors();
    this.syncSignals();
    if (!this.debug) {
      this.stageApp.clearDebug();
    }
  }

  setRunning(v: boolean) {
    this.running = v;
  }

  isRunning() {
    return this.running;
  }

  setOnPausedByCollision(cb: (() => void) | null) {
    this.onPausedByCollision = cb;
  }

  setSpeed(v: number) {
    this.speed = v;
  }

  isDebug(): boolean {
    return this.debug;
  }

  setDebug(v: boolean) {
    this.debug = v;
    this.stageApp.setDebug(v);
    if (!v) this.stageApp.clearDebug();
  }

  isUnsafeMode(): boolean {
    return this.unsafeMode;
  }

  setUnsafeMode(v: boolean) {
    this.unsafeMode = v;
  }

  isNightMode(): boolean {
    return this.nightMode;
  }

  setNightMode(v: boolean) {
    this.nightMode = v;
    if (v) {
      this.trainT = -0.5;
      this.barriersDown = false;
      this.railHudStop = false;
      this.railHudCountdown = 0;
    }
    this.poseTrain(0);
    this.syncSignals();
    this.lastHud = this.buildHud();
  }

  getTrafficProfile(): TrafficProfile {
    return this.trafficProfile;
  }

  setTrafficProfile(p: TrafficProfile) {
    if (this.trafficProfile === p) return;
    this.trafficProfile = p;
    this.resetMetrics();
    this.spawnActors();
    this.lastHud = this.buildHud();
  }

  isHeatmap(): boolean {
    return this.heatmapEnabled;
  }

  setHeatmap(v: boolean) {
    this.heatmapEnabled = v;
    this.stageApp.setHeatmap(v);
    if (v) {
      this.renderHeatmap();
      this.heatDirty = false;
    }
  }

  resetMetrics() {
    this.simTimeSec = 0;
    this.completedVehicles = 0;
    this.totalWaitSec = 0;
    this.queuedVehicles = 0;
    this.heatCols = Math.ceil(this.layout.width / SimRuntime.HEAT_CELL);
    this.heatRows = Math.ceil(this.layout.height / SimRuntime.HEAT_CELL);
    this.heatGrid = new Float32Array(this.heatCols * this.heatRows);
    this.heatDirty = false;
    this.heatAccumDt = 0;
    this.stageApp.setHeatmapImage(null);
  }

  private resolveEffectiveSignal(role: string): string {
    if (this.nightMode) return "YELLOW_FLASHING";
    return resolveSignal(this.dfa, this.stateIndex, role);
  }

  stepState() {
    this.advanceState();
  }

  getHud(): SimHud {
    return (
      this.lastHud || {
        stateId: "-",
        stepLabel: "- / -",
        timeLeft: "- s",
        cycles: "0",
        progress: 0,
        chips: [],
        collisions: [],
        stateIndex: 0,
        stateRemainingSec: 0,
        simTimeSec: 0,
        metrics: {
          completed: 0,
          throughputPerMin: "0.0",
          avgWaitSec: "0.0 s",
          queued: 0,
        },
      }
    );
  }

  tick(dt: number) {
    if (!this.dfa?.states?.length) return;
    this.blinkPhase += dt;
    if (this.running) {
      this.simTimeSec += dt * this.speed;
      this.stateRemaining -= dt * this.speed;
      if (this.stateRemaining <= 0) this.advanceState();
      const subSteps = Math.max(1, Math.ceil((dt * this.speed) / 0.04));
      const subDt = dt / subSteps;
      for (let s = 0; s < subSteps; s++) {
        this.updateActors(subDt, s === subSteps - 1);
      }
      this.heatAccumDt += dt;
      if (this.heatmapEnabled && this.heatDirty && this.heatAccumDt >= 0.25) {
        this.heatAccumDt = 0;
        this.heatDirty = false;
        this.renderHeatmap();
      }
    }
    this.syncSignals();
    this.drawDebug();
    this.lastHud = this.buildHud();
    this.stageApp.layers.actors.batchDraw();
  }

  private advanceState() {
    if (!this.dfa?.states?.length) return;
    this.stateIndex = (this.stateIndex + 1) % this.dfa.states.length;
    if (this.stateIndex === 0) this.cycles += 1;
    const st = this.dfa.states[this.stateIndex];
    this.stateTotal = (st.duration_ms || 1000) / 1000;
    this.stateRemaining = this.stateTotal;
  }

  private spawnActors() {
    this.stageApp.clearActors();
    this.vehicles = [];
    this.peds = [];
    this.bikes = [];
    const L = this.layout;
    const layer = this.stageApp.layers.actors;

    const isCrossroads = L.kind === "crossroads";
    const vehicleSpecs = [...L.vehicles];
    if (this.trafficProfile !== "normal") {
      L.vehicles.forEach((v) => {
        if (v.kind === "bus") return;
        const extraDelays: number[] = [];
        if (this.trafficProfile === "heavy") {
          extraDelays.push(2.0);
        } else if (
          this.trafficProfile === "rush_morning" &&
          (v.entry === "west" || v.entry === "north")
        ) {
          extraDelays.push(1.6, 3.2);
        } else if (
          this.trafficProfile === "rush_evening" &&
          (v.entry === "east" || v.entry === "south")
        ) {
          extraDelays.push(1.6, 3.2);
        }
        extraDelays.forEach((offset, idx) => {
          vehicleSpecs.push({
            ...v,
            id: `${v.id}-${this.trafficProfile}-${idx}`,
            spawnDelay: (v.spawnDelay ?? 0) + offset,
            speed: Math.max(70, v.speed * (0.94 + (idx % 2) * 0.08)),
          });
        });
      });
    }
    vehicleSpecs.forEach((v) => {
      const steps = ccwSteps(v.entry, v.exit);
      const exitRingR = v.exitRingR ?? ringLaneForExit(steps, L.ringLanes);
      const entryRingR = v.ringR;
      const path = isCrossroads
        ? createCrossroadsRoute(
            L.cx,
            L.cy,
            L.ringOuter,
            v.entry,
            v.exit,
            v.laneOffset,
            SimRuntime.ARM_RUN,
            SimRuntime.ARM_RUN,
          )
        : createRoundaboutRoute(
            L.cx,
            L.cy,
            entryRingR,
            exitRingR,
            v.entry,
            v.exit,
            {
              lane: Math.abs(v.laneOffset),
              approachDist: SimRuntime.ARM_RUN,
              exitDist: SimRuntime.ARM_RUN,
              approachRingR: L.ringOuter,
              busStop: v.busStop,
            },
          );
      const stop = L.stops.find((s) => s.dir === v.entry)!;
      const pred = stopPredicate(
        v.entry,
        L.cx,
        L.cy,
        L.ringOuter,
        stop.out,
        v.kind === "bus" ? 23 : 18,
      );
      const stopProgress = path.progressAtStop(pred);
      const hw = L.arms[0].halfWidth;
      const westGate = RAIL_X - RAIL_STOP;
      const eastGate = RAIL_X + RAIL_STOP;
      const start = path.sample(0);
      let railGateIn: number | null = null;
      let railGateOut: number | null = null;
      if (!isCrossroads) {
        if (start.x < westGate - 5) {
          // Stop przed zachodnią linią zatrzymania PKP (westGate - 10)
          railGateIn = path.progressAtStop(
            (p: Point) =>
              Math.abs(p.y - L.cy) < hw + 30 && p.x >= westGate - 28,
          );
        }
        // Zjazd na zachód — linia stop WSCHÓD toru (eastGate + 10)
        for (let t = 0.45; t <= 1.001; t += 0.004) {
          const p = path.sample(Math.min(1, t));
          const fx = Math.cos(p.angle);
          if (
            Math.abs(p.y - L.cy) < hw + 28 &&
            fx < -0.25 &&
            p.x <= eastGate + 28
          ) {
            railGateOut = t;
            break;
          }
        }
        // Wjazd ze wschodu przez tor (E→…): stop przed wschodnią linią zatrzymania
        if (start.x > eastGate + 5 && railGateOut == null) {
          for (let t = 0; t <= 0.55; t += 0.004) {
            const p = path.sample(t);
            const fx = Math.cos(p.angle);
            if (
              Math.abs(p.y - L.cy) < hw + 28 &&
              fx < -0.2 &&
              p.x <= eastGate + 28
            ) {
              railGateOut = t;
              break;
            }
          }
        }
      }
      const isBus = v.kind === "bus";
      const node = isBus ? createBus(v.color, v.id) : createCar(v.color, v.id);
      const busStopProgress =
        v.busStop != null
          ? path.progressAtStop((p: Point) => p.x <= v.busStop!.xStop)
          : null;
      layer.add(node);
      const progress = 0;
      const sample = path.sample(progress);
      poseActor(node, sample.x, sample.y, sample.angle);
      this.vehicles.push({
        id: v.id,
        role: v.role,
        entry: v.entry,
        exit: v.exit,
        node,
        path,
        progress,
        speedPx: v.speed,
        stopProgress,
        railGateIn,
        railGateOut,
        waitTimer: 0,
        spawnHold: v.spawnDelay ?? 0,
        isBus,
        busStopProgress,
        busDwellSec: v.busStop?.dwellSec ?? 0,
        busDwellLeft: v.busStop?.dwellSec ?? 0,
        busDwelled: false,
        busMergeX: v.busStop ? [v.busStop.xExit, v.busStop.xStop] : undefined,
      });
    });

    L.pedestrians.forEach((p) => {
      const z = L.zebras.find((zz) => zz.dir === p.zebra)!;
      const arm = L.arms.find((a) => a.dir === p.zebra)!;
      const dist = L.ringOuter + z.out;
      const curb = arm.halfWidth - 2;
      const walkPad = L.bikeRingR ? 30 : 28; // poza jezdnią i poza ścieżką rowerową
      const node = createPedestrian(p.id);
      layer.add(node);
      let vertical = false;
      let minX = 0,
        maxX = 0,
        minY = 0,
        maxY = 0;
      let startX = L.cx;
      let startY = L.cy;
      let endX = L.cx;
      let endY = L.cy;
      if (p.zebra === "north" || p.zebra === "south") {
        const y = p.zebra === "north" ? L.cy - dist : L.cy + dist;
        minX = L.cx - curb;
        maxX = L.cx + curb;
        startX = p.fromStart ? minX - walkPad : maxX + walkPad;
        endX = p.fromStart ? maxX + walkPad : minX - walkPad;
        startY = y;
        endY = y;
      } else {
        vertical = true;
        const x = p.zebra === "west" ? L.cx - dist : L.cx + dist;
        minY = L.cy - curb;
        maxY = L.cy + curb;
        startY = p.fromStart ? minY - walkPad : maxY + walkPad;
        endY = p.fromStart ? maxY + walkPad : minY - walkPad;
        startX = x;
        endX = x;
      }
      node.position({ x: startX, y: startY });
      const pedRole = isCrossroads
        ? p.zebra === "north" || p.zebra === "south"
          ? "PEDESTRIAN_WE"
          : "PEDESTRIAN_NS"
        : "PEDESTRIAN";
      this.peds.push({
        id: p.id,
        role: pedRole,
        node,
        vertical,
        x: startX,
        y: startY,
        minX,
        maxX,
        minY,
        maxY,
        dir: p.fromStart ? 1 : -1,
        speed: 48,
        startX,
        startY,
        endX,
        endY,
        done: false,
        crossing: false,
        waitOff: 0,
      });
    });

    if (!isCrossroads && L.bikeRingR && L.bikes?.length) {
      const br = L.bikeRingR;
      const ao = L.bikeArmOffset ?? 103;
      const bayEast = L.busBays?.find((bay) => bay.dir === "east");
      L.bikes.forEach((b) => {
        const path = createRoundaboutRoute(
          L.cx,
          L.cy,
          br,
          br,
          b.entry,
          b.exit,
          {
            lane: ao,
            approachDist: SimRuntime.ARM_RUN,
            exitDist: SimRuntime.ARM_RUN,
            approachRingR: br + 14,
            bikeBayBypass: bayEast
              ? { x0: bayEast.x0, x1: bayEast.x1, yBypass: bayEast.yBay - 24 }
              : undefined,
          },
        );
        const node = createBike(b.color, b.id);
        const s = path.sample(0);
        poseTram(node, s.x, s.y, s.angle);
        layer.add(node);
        this.bikes.push({
          id: b.id,
          node,
          path,
          progress: 0,
          speedPx: b.speed,
          spawnHold: b.spawnDelay ?? 0,
          waitTimer: 0,
          crossingArm: null,
        });
      });
    }

    const hasWeTrams = L.tracks.some((t) => t.kind === "we");
    const hasNsTrams = L.tracks.some((t) => t.kind === "ns");
    if (hasWeTrams) {
      this.tramEWNode = createTram("ew");
      this.tramWENode = createTram("we");
      layer.add(this.tramEWNode);
      layer.add(this.tramWENode);
    } else {
      this.tramEWNode = null;
      this.tramWENode = null;
    }
    if (hasNsTrams) {
      this.tramNSNode = createTram("ns");
      this.tramSNNode = createTram("sn");
      layer.add(this.tramNSNode);
      layer.add(this.tramSNNode);
    } else {
      this.tramNSNode = null;
      this.tramSNNode = null;
    }
    this.tramTurnNode = null;
    this.tramEW = 0.02;
    this.tramWE = 0.98;
    this.tramNS = 0.04;
    this.tramSN = 0.96;
    if (!isCrossroads) {
      this.spawnRailCrossing(layer);
      this.poseTrain();
    } else {
      this.trainNode = null;
      this.barriers = [];
      this.barriersDown = false;
    }
    this.poseTrams();
  }

  private trainY(): number {
    const M = SimRuntime.TRAIN_MY;
    return -M + this.trainT * (this.layout.height + 2 * M);
  }

  private spawnRailCrossing(layer: Konva.Layer) {
    const L = this.layout;
    const hw = L.arms[0].halfWidth;
    const westStop = RAIL_X - RAIL_STOP;
    const eastStop = RAIL_X + RAIL_STOP;
    const marks = this.stageApp.layers.markings;
    const sigs = this.stageApp.layers.signals;

    // Linie stop przed rogatkami — wyrównane z liniami zatrzymania rowerzystów
    marks.find(".rail-stop").forEach((n) => n.destroy());
    const paintStop = (x: number) => {
      for (let y = L.cy - hw + 10; y < L.cy + hw - 10; y += 22) {
        marks.add(
          new Konva.Line({
            points: [x, y, x, y + 12],
            stroke: "#f8fafc",
            strokeWidth: 3,
            name: "rail-stop",
            listening: false,
          }),
        );
      }
    };
    paintStop(westStop - 10);
    paintStop(eastStop + 10);

    this.trainNode = new Konva.Group({ name: "train", listening: false });
    this.trainNode.add(
      new Konva.Rect({
        x: -12,
        y: -52,
        width: 24,
        height: 104,
        fill: "#1e3a5f",
        stroke: "#0f172a",
        strokeWidth: 2,
        cornerRadius: 3,
      }),
    );
    this.trainNode.add(
      new Konva.Rect({
        x: -9,
        y: -44,
        width: 18,
        height: 16,
        fill: "#38bdf8",
        opacity: 0.85,
      }),
    );
    layer.add(this.trainNode);

    /** Światło przejazdu: czerwone przy zamkniętych / zielone przy otwartych + sekundy. */
    const mkRailLight = (x: number, y: number, name: string) => {
      const g = new Konva.Group({ x, y, name, listening: false });
      g.add(
        new Konva.Rect({
          x: -10,
          y: -52,
          width: 20,
          height: 40,
          fill: "#0f172a",
          stroke: "#94a3b8",
          strokeWidth: 1.2,
          cornerRadius: 2,
        }),
      );
      g.add(
        new Konva.Circle({
          x: 0,
          y: -38,
          radius: 5.5,
          fill: "#ef4444",
          name: "bulb-r",
        }),
      );
      g.add(
        new Konva.Circle({
          x: 0,
          y: -22,
          radius: 5.5,
          fill: "#1e293b",
          name: "bulb-g",
        }),
      );
      g.add(
        new Konva.Text({
          x: -28,
          y: -8,
          width: 56,
          text: "PKP",
          fontSize: 10,
          fontStyle: "bold",
          fill: "#f8fafc",
          align: "center",
        }),
      );
      g.add(
        new Konva.Text({
          x: -28,
          y: -68,
          width: 56,
          text: "",
          fontSize: 14,
          fontStyle: "bold",
          fill: "#fbbf24",
          align: "center",
          name: "countdown",
        }),
      );
      sigs.add(g);
      return g;
    };
    this.railLightW?.destroy();
    this.railLightE?.destroy();
    this.barriers.forEach((b) => b.destroy());
    this.railLightW = mkRailLight(
      Math.max(28, westStop - 4),
      L.cy + hw + 114,
      "rail-sig-w",
    );
    this.railLightE = mkRailLight(eastStop + 28, L.cy - hw - 64, "rail-sig-e");

    /**
     * Rogatka top-down: dwie połówki na stronę toru (obejmują jezdnię oraz ścieżki rowerowe),
     * płynnie opuszczane do środka i unoszone symetrycznie na pobocza.
     */
    this.barriers = [];
    this.barrierAnim = 0;
    const barrierHalf = L.bikeRingR ? (L.bikeArmOffset ?? 103) + 12 : hw;
    const mkHalfArm = (dirY: 1 | -1, name: string) => {
      const arm = new Konva.Group({
        x: 0,
        y: dirY > 0 ? -barrierHalf - 4 : barrierHalf + 4,
        name,
        listening: false,
      });
      const len = barrierHalf + 1;
      const y0 = dirY > 0 ? 0 : -len;
      arm.add(
        new Konva.Rect({
          x: -5,
          y: y0,
          width: 10,
          height: len,
          fill: "#f8fafc",
          stroke: "#0f172a",
          strokeWidth: 1,
          cornerRadius: 2,
        }),
      );
      const stripes = 6;
      const step = (len - 6) / stripes;
      for (let i = 0; i < stripes; i++) {
        arm.add(
          new Konva.Rect({
            x: -5,
            y: y0 + 3 + i * step,
            width: 10,
            height: step * 0.55,
            fill: "#ef4444",
          }),
        );
      }
      return arm;
    };

    const mkBoom = (x: number, foldAway: 1 | -1, name: string) => {
      const g = new Konva.Group({ x, y: L.cy, name, listening: false });
      g.setAttr("foldAway", foldAway);
      // Słupki przy zewnętrznej krawędzi (poza ścieżką rowerową)
      g.add(
        new Konva.Rect({
          x: -5,
          y: -barrierHalf - 9,
          width: 10,
          height: 10,
          fill: "#475569",
          cornerRadius: 2,
        }),
      );
      g.add(
        new Konva.Rect({
          x: -5,
          y: barrierHalf - 1,
          width: 10,
          height: 10,
          fill: "#475569",
          cornerRadius: 2,
        }),
      );
      g.add(mkHalfArm(1, "arm-top"));
      g.add(mkHalfArm(-1, "arm-bot"));
      sigs.add(g);
      this.barriers.push(g);
      return g;
    };
    // Zachód: złóż lekko na zewnątrz (−); wschód: na zewnątrz (+)
    mkBoom(westStop, -1, "boom-w");
    mkBoom(eastStop, 1, "boom-e");
    this.trainT = -0.5;
  }

  /**
   * Ktoś jest MIĘDZY belkami (na torach) — awaryjne otwarcie + pociąg czeka.
   * Auta stojące przed linią stop NIE liczą się (inaczej rogatki bez sensu podskakują).
   */
  private crossingTrapped(): boolean {
    const L = this.layout;
    const hw = L.arms[0].halfWidth;
    const west = RAIL_X - RAIL_STOP;
    const east = RAIL_X + RAIL_STOP;
    const onTracks = (x: number, y: number) =>
      x > west + 2 && x < east - 2 && Math.abs(y - L.cy) < hw + 28;
    if (
      this.vehicles.some((v) => {
        const s = v.path.sample(Math.min(1, v.progress));
        return onTracks(s.x, s.y);
      })
    )
      return true;
    for (const t of [this.tramEW, this.tramWE]) {
      // Tram ma ~42 px półdługości — środek + zasięg pudła
      if (t <= 0.02 || t >= 0.98) continue;
      const x = this.tramMapX(t);
      if (x > west - 54 && x < east + 54) return true;
    }
    if (this.peds.some((p) => !p.done && onTracks(p.x, p.y))) return true;
    if (
      this.bikes.some((b) => {
        if (b.spawnHold > 0 || b.progress >= 1) return false;
        const bs = b.path.sample(b.progress);
        return onTracks(bs.x, bs.y);
      })
    )
      return true;
    return false;
  }

  private poseTrain(dt: number = 0) {
    const L = this.layout;
    if (this.nightMode) {
      this.trainT = -0.5;
      if (this.trainNode) this.trainNode.visible(false);
      this.barriersDown = false;
      this.railHudStop = false;
      this.railHudCountdown = 0;
      const animStep = Math.min(1, dt * 2.8 * this.speed);
      this.barrierAnim = Math.max(0, this.barrierAnim - animStep);
      const openFrac = 1 - this.barrierAnim;
      for (const b of this.barriers) {
        const foldAway = (b.getAttr("foldAway") as number) || 1;
        const armTop = b.findOne(".arm-top") as Konva.Group | null;
        const armBot = b.findOne(".arm-bot") as Konva.Group | null;
        if (armTop) {
          armTop.scaleY(1);
          armTop.rotation(-foldAway * 90 * openFrac);
        }
        if (armBot) {
          armBot.scaleY(1);
          armBot.rotation(foldAway * 90 * openFrac);
        }
      }
      [this.railLightW, this.railLightE].forEach((g) => {
        if (!g) return;
        const red = g.findOne(".bulb-r") as Konva.Circle | null;
        const green = g.findOne(".bulb-g") as Konva.Circle | null;
        const cd = g.findOne(".countdown") as Konva.Text | null;
        if (red) red.fill("#1e293b");
        if (green) green.fill("#1e293b");
        if (cd) cd.text("");
      });
      return;
    }
    const y = this.trainY();
    if (this.trainNode) {
      this.trainNode.visible(this.trainT > -0.02 && this.trainT < 1.02);
      this.trainNode.position({ x: RAIL_X, y });
    }
    const dist = Math.abs(y - L.cy);
    const onApproach = this.trainT > -0.02 && this.trainT < 1.02;
    const wantClose = onApproach && dist < 520;
    const trapped = this.crossingTrapped();
    // Zamknij gdy nikt NIE jest na torach. Auta/tram przed belką NIE blokują zamknięcia
    // (wcześniej clearToClose + holdTrain = deadlock: pociąg stał w nieskończoność).
    if (!wantClose) {
      this.barriersDown = false;
    } else if (trapped) {
      this.barriersDown = false;
    } else {
      this.barriersDown = true;
    }
    const targetAnim = this.barriersDown ? 1 : 0;
    const animStep = Math.min(1, dt * 2.8 * this.speed);
    if (this.barrierAnim < targetAnim) {
      this.barrierAnim = Math.min(targetAnim, this.barrierAnim + animStep);
    } else if (this.barrierAnim > targetAnim) {
      this.barrierAnim = Math.max(targetAnim, this.barrierAnim - animStep);
    }
    const openFrac = 1 - this.barrierAnim;
    for (const b of this.barriers) {
      const foldAway = (b.getAttr("foldAway") as number) || 1;
      const armTop = b.findOne(".arm-top") as Konva.Group | null;
      const armBot = b.findOne(".arm-bot") as Konva.Group | null;
      if (armTop) {
        armTop.scaleY(1);
        armTop.rotation(-foldAway * 90 * openFrac);
      }
      if (armBot) {
        armBot.scaleY(1);
        armBot.rotation(foldAway * 90 * openFrac);
      }
    }
    const etaSec = this.railCountdownSec(wantClose);
    const stop = this.barriersDown || wantClose;
    this.railHudStop = stop;
    this.railHudCountdown = etaSec;
    const syncRailLight = (g: Konva.Group | null) => {
      if (!g) return;
      const red = g.findOne(".bulb-r") as Konva.Circle | null;
      const green = g.findOne(".bulb-g") as Konva.Circle | null;
      const cd = g.findOne(".countdown") as Konva.Text | null;
      if (red) red.fill(stop ? "#ef4444" : "#1e293b");
      if (green) green.fill(stop ? "#1e293b" : "#22c55e");
      if (cd) cd.text(etaSec > 0 ? String(etaSec) : "");
    };
    syncRailLight(this.railLightW);
    syncRailLight(this.railLightE);
  }

  /**
   * Odliczanie PKP jak przy zwykłych światłach:
   * zielone → za ile czerwone (zamknięcie); czerwone → za ile znów zielone.
   */
  private railCountdownSec(wantClose: boolean): number {
    const L = this.layout;
    const M = 180;
    const span = L.height + 2 * M;
    const dTdt = Math.max(0.09 * this.speed, 0.01);
    const yOf = (t: number) => -M + t * span;
    if (this.barriersDown) {
      // Do zielonego: pociąg musi wyjść ze strefy wantClose (dist ≥ 520)
      let t = this.trainT;
      let acc = 0;
      for (let i = 0; i < 900; i++) {
        t += dTdt * 0.05;
        if (t > 1.25) t = -0.45;
        acc += 0.05;
        const yy = yOf(t);
        const on = t > -0.02 && t < 1.02;
        const close = on && Math.abs(yy - L.cy) < 520;
        if (!close) return Math.max(1, Math.ceil(acc));
      }
      return 1;
    }
    // Zielone / zaraz czerwone: sekundy do wantClose (czerwone PKP)
    let t = this.trainT;
    let acc = 0;
    for (let i = 0; i < 900; i++) {
      const yy = yOf(t);
      const on = t > -0.02 && t < 1.02;
      if (on && Math.abs(yy - L.cy) < 520) {
        if (wantClose) return Math.max(1, Math.ceil(Math.max(acc, 0.4)));
        return Math.max(1, Math.ceil(acc));
      }
      t += dTdt * 0.05;
      if (t > 1.25) t = -0.45;
      acc += 0.05;
    }
    return 0;
  }

  private poseTrams() {
    const L = this.layout;
    const weSouth = L.cy + 9.5;
    const weNorth = L.cy - 9.5;
    const nsEast = L.cx + 9.5;
    const nsWest = L.cx - 9.5;
    // Margin poza layout — tram wyjeżdża za kadr (bleed), dopiero potem znika
    const mapX = (t: number) => this.tramMapX(t);
    const mapY = (t: number) => this.tramMapY(t);
    const onScreen = (t: number) => t > -0.02 && t < 1.02;

    if (this.tramEWNode) {
      this.tramEWNode.visible(onScreen(this.tramEW));
      poseTram(this.tramEWNode, mapX(this.tramEW), weSouth, 0);
    }
    if (this.tramWENode) {
      this.tramWENode.visible(onScreen(this.tramWE));
      poseTram(this.tramWENode, mapX(this.tramWE), weNorth, Math.PI);
    }
    if (this.tramNSNode) {
      this.tramNSNode.visible(onScreen(this.tramNS));
      poseTram(this.tramNSNode, nsEast, mapY(this.tramNS), Math.PI * 0.5);
    }
    if (this.tramSNNode) {
      this.tramSNNode.visible(onScreen(this.tramSN));
      poseTram(this.tramSNNode, nsWest, mapY(this.tramSN), -Math.PI * 0.5);
    }
    if (this.tramTurnNode) this.tramTurnNode.visible(false);
  }

  private updateActors(dt: number, runCollisions = true) {
    const L = this.layout;
    // Trams: przeciwne kierunki = osobne tory; osie WE⊥NS = mutex + clearance
    const weSig = this.resolveEffectiveSignal("TRAM_WE");
    const nsSig = this.resolveEffectiveSignal("TRAM_NS");
    const weGo =
      isSignalGreen(weSig) ||
      (isSignalUncontrolled(weSig) && this.blinkPhase % 16 < 7);
    const nsGo =
      isSignalGreen(nsSig) ||
      (isSignalUncontrolled(nsSig) &&
        this.blinkPhase % 16 >= 8 &&
        this.blinkPhase % 16 < 15);
    const weInJunction = this.tramAxisInJunction("we");
    const nsInJunction = this.tramAxisInJunction("ns");
    const weMayEnter = weGo && (this.unsafeMode || !nsInJunction);
    const nsMayEnter = nsGo && (this.unsafeMode || !weInJunction);
    const tramStepX =
      (236.8 / (L.width + 2 * SimRuntime.TRAM_MX)) * dt * this.speed;
    const tramStepY =
      (184 / (L.height + 2 * SimRuntime.TRAM_MY)) * dt * this.speed;
    // Poza kadrem także na szerokim ekranie — czeka przed wjazdem, nie na krawędzi
    const HOLD_LO = 0.08;
    const HOLD_HI = 0.92;
    const carBlockingTram = (
      axis: "we" | "ns",
      t: number,
      dir: 1 | -1,
    ): boolean => {
      const tx =
        axis === "we" ? this.tramMapX(t) : L.cx + (dir > 0 ? 9.5 : -9.5);
      const ty =
        axis === "we" ? L.cy + (dir > 0 ? 9.5 : -9.5) : this.tramMapY(t);
      if (
        axis === "we" &&
        this.railThreat() &&
        tx > RAIL_X - RAIL_STOP - 55 &&
        tx < RAIL_X + RAIL_STOP + 55
      ) {
        return false;
      }
      return this.vehicles.some((v) => {
        if (v.progress <= v.stopProgress - 0.01 || v.progress >= 0.9)
          return false;
        const s = v.path.sample(Math.min(1, v.progress));
        if (Math.hypot(s.x - L.cx, s.y - L.cy) > L.ringOuter + 28) return false;
        if (axis === "we") {
          const ahead = (s.x - tx) * dir;
          if (
            (v.stallTimer ?? 0) >= 1.5 &&
            v.lastBlockReason === "wouldHitTram" &&
            Math.abs(s.y - ty) >= 14
          )
            return false;
          return (
            Math.abs(s.y - ty) < 36 &&
            (Math.abs(s.y - ty) < 15 || (v.stallTimer ?? 0) < 1.5) &&
            ahead > -10 &&
            ahead < (L.kind === "crossroads" ? 185 : 140)
          );
        } else {
          const ahead = (s.y - ty) * dir;
          if (
            (v.stallTimer ?? 0) >= 1.5 &&
            v.lastBlockReason === "wouldHitTram" &&
            Math.abs(s.x - tx) >= 14
          )
            return false;
          return (
            Math.abs(s.x - tx) < 36 &&
            (Math.abs(s.x - tx) < 15 || (v.stallTimer ?? 0) < 1.5) &&
            ahead > -10 &&
            ahead < 140
          );
        }
      });
    };
    const pedBlockingTram = (
      axis: "we" | "ns",
      t: number,
      dir: 1 | -1,
    ): boolean => {
      const tx =
        axis === "we" ? this.tramMapX(t) : L.cx + (dir > 0 ? 9.5 : -9.5);
      const ty =
        axis === "we" ? L.cy + (dir > 0 ? 9.5 : -9.5) : this.tramMapY(t);
      const pedHit = this.peds.some((p) => {
        if (!p.crossing || p.done) return false;
        if (axis === "we") {
          const ahead = (p.x - tx) * dir;
          return Math.abs(p.y - ty) < 18 && ahead > -20 && ahead < 105;
        } else {
          const ahead = (p.y - ty) * dir;
          return Math.abs(p.x - tx) < 18 && ahead > -20 && ahead < 105;
        }
      });
      if (pedHit) return true;
      return this.bikes.some((b) => {
        if (b.spawnHold > 0 || b.progress >= 1 || !b.crossingArm) return false;
        const bs = b.path.sample(b.progress);
        const latLim = (b.bikeStall ?? 0) >= 1.5 ? 16.5 : 19;
        if (axis === "we") {
          const ahead = (bs.x - tx) * dir;
          return Math.abs(bs.y - ty) < latLim && ahead > -20 && ahead < 88;
        } else {
          const ahead = (bs.y - ty) * dir;
          return Math.abs(bs.x - tx) < latLim && ahead > -20 && ahead < 88;
        }
      });
    };
    const advance = (
      axis: "we" | "ns",
      t: number,
      dir: 1 | -1,
      mayEnter: boolean,
    ) => {
      if (
        !this.unsafeMode &&
        (carBlockingTram(axis, t, dir) || pedBlockingTram(axis, t, dir))
      )
        return t;
      const tramStep = axis === "we" ? tramStepX : tramStepY;
      const inJ = this.tramInJunction(axis, t);
      const x = axis === "we" ? this.tramMapX(t) : 0;
      const atRailHold =
        axis === "we" &&
        dir > 0 &&
        x > RAIL_X - 120 &&
        x <= RAIL_X - RAIL_STOP - 48;
      const committed =
        !atRailHold && (dir > 0 ? t > HOLD_LO + 0.01 : t < HOLD_HI - 0.01);
      const orthoInJ = this.unsafeMode
        ? false
        : axis === "we"
          ? nsInJunction
          : weInJunction;
      if (mayEnter || inJ || (committed && !orthoInJ)) {
        let n = t + dir * tramStep;
        // Wyjedź za kadr, dopiero potem respawn
        if (dir > 0 && n > 1.05) n = -0.05;
        if (dir < 0 && n < -0.05) n = 1.05;
        return n;
      }
      const n = t + dir * tramStep;
      if (atRailHold) return t;
      if (dir > 0) return Math.min(n, HOLD_LO);
      return Math.max(n, HOLD_HI);
    };
    // Pas tramu przez tarczę + pierścień — sprawdza czy przed wjazdem z HOLD tory są wolne
    const carOnWe = this.vehicles.some((v) => {
      if (v.progress <= v.stopProgress || v.progress >= 0.9) return false;
      const s = v.path.sample(Math.min(1, v.progress));
      return (
        Math.abs(s.y - L.cy) < 30 && Math.abs(s.x - L.cx) < L.ringOuter + 20
      );
    });
    const carOnNs = this.vehicles.some((v) => {
      if (v.progress <= v.stopProgress || v.progress >= 0.9) return false;
      const s = v.path.sample(Math.min(1, v.progress));
      return (
        Math.abs(s.x - L.cx) < 30 && Math.abs(s.y - L.cy) < L.ringOuter + 20
      );
    });
    // Przy zagrożeniu PKP tram W↔E nie wjeżdża; jeśli już na przejeździe — ewakuacja poza belki
    const nextEW = this.advanceTramPastRail(
      this.tramEW,
      1,
      advance(
        "we",
        this.tramEW,
        1,
        weMayEnter && (this.unsafeMode || !carOnWe),
      ),
    );
    const nextWE = this.advanceTramPastRail(
      this.tramWE,
      -1,
      advance(
        "we",
        this.tramWE,
        -1,
        weMayEnter && (this.unsafeMode || !carOnWe),
      ),
    );
    const nextNS = advance(
      "ns",
      this.tramNS,
      1,
      nsMayEnter && (this.unsafeMode || !carOnNs),
    );
    const nextSN = advance(
      "ns",
      this.tramSN,
      -1,
      nsMayEnter && (this.unsafeMode || !carOnNs),
    );
    this.tramMoving = {
      ew: Math.abs(nextEW - this.tramEW) > 1e-6,
      we: Math.abs(nextWE - this.tramWE) > 1e-6,
      ns: Math.abs(nextNS - this.tramNS) > 1e-6,
      sn: Math.abs(nextSN - this.tramSN) > 1e-6,
    };
    this.tramEW = nextEW;
    this.tramWE = nextWE;
    this.tramNS = nextNS;
    this.tramSN = nextSN;

    // Pociąg N→S: stój przed jezdnią TYLKO gdy ktoś jest na torach (ewakuacja).
    // Nie wymagaj barriersDown — inaczej tram przed belką blokował pociąg na zawsze.
    const trainYNow = this.trainY();
    const stopBeforeRoad = L.cy - L.arms[0].halfWidth - 100;
    const approachingRoad =
      this.trainT > -0.02 && this.trainT < 1.02 && trainYNow < L.cy + 10;
    const holdTrain =
      approachingRoad &&
      trainYNow > stopBeforeRoad - 30 &&
      this.crossingTrapped();
    if (holdTrain) {
      this.trainHoldSeconds += dt * this.speed;
    } else {
      this.trainHoldSeconds = 0;
    }
    // Awaryjne przełamanie deadlocka: jeśli pociąg stoi > 5s z powodu blokady,
    // pojazdy na torach otrzymują bezwzględną ewakuację, a po 8s pociąg wznawia bieg.
    const isCrossroads = L.kind === "crossroads";
    if (!isCrossroads) {
      if (!holdTrain || this.trainHoldSeconds > 8) {
        this.trainT +=
          (100 / (L.height + 2 * SimRuntime.TRAIN_MY)) * dt * this.speed;
        if (this.trainT > 1.1) this.trainT = -0.15;
      }
      this.poseTrain(dt);
    }

    this.poseTrams();

    // Piesi: jedno przejście chodnik→chodnik; po chwili respawn (bez ping-ponga)
    this.peds.forEach((p) => {
      const pedSig = this.resolveEffectiveSignal(p.role);
      const pedUncontrolled = isSignalUncontrolled(pedSig);
      const canPed = isSignalGreen(pedSig) || pedUncontrolled;
      if (p.done) {
        p.waitOff += dt * this.speed;
        if (p.waitOff > (pedUncontrolled ? 12 : 6)) {
          p.done = false;
          p.crossing = false;
          p.waitOff = 0;
          p.x = p.startX;
          p.y = p.startY;
          p.node.position({ x: p.startX, y: p.startY });
        } else {
          p.node.position({ x: p.endX, y: p.endY });
        }
        return;
      }
      const onRoad = p.vertical
        ? p.y >= p.minY && p.y <= p.maxY
        : p.x >= p.minX && p.x <= p.maxX;
      if (!p.crossing) {
        if (!canPed) return;
        if (!this.unsafeMode) {
          const tramNearStart = this.tramAabbs("full").some((t) => {
            const cx = t.box.x + t.box.w / 2;
            const cy = t.box.y + t.box.h / 2;
            return Math.hypot(p.startX - cx, p.startY - cy) < 130;
          });
          const carNearStart = this.vehicles.some((v) => {
            if (v.spawnHold > 0 || v.progress >= 0.92) return false;
            const s = v.path.sample(Math.min(1, v.progress));
            return Math.hypot(p.startX - s.x, p.startY - s.y) < 65;
          });
          const bikeNearStart = this.bikeAabbs().some(
            (bb) => Math.hypot(p.startX - bb.x, p.startY - bb.y) < 36,
          );
          if (tramNearStart || carNearStart || bikeNearStart) return;
        }
        p.crossing = true;
      }
      if (!canPed && !onRoad) {
        // Czerwone zanim weszli — wróć na start
        p.crossing = false;
        p.x = p.startX;
        p.y = p.startY;
        p.node.position({ x: p.x, y: p.y });
        return;
      }
      const dx = p.endX - p.x;
      const dy = p.endY - p.y;
      const dist = Math.hypot(dx, dy) || 1;
      const step = p.speed * dt * this.speed;
      const nx = dist <= step ? p.endX : p.x + (dx / dist) * step;
      const ny = dist <= step ? p.endY : p.y + (dy / dist) * step;
      const carInWay = this.vehicles.some((v) => {
        if (v.progress <= v.stopProgress + 0.005 || v.progress >= 0.92)
          return false;
        if ((v.stallTimer ?? 0) >= 2.0) return false;
        const s = v.path.sample(Math.min(1, v.progress));
        const dNext = Math.hypot(nx - s.x, ny - s.y);
        const dCur = Math.hypot(p.x - s.x, p.y - s.y);
        if (onRoad && dNext >= dCur) return false;
        return dNext < 28 && dNext < dCur;
      });
      const tramInWay = this.tramAabbs("full").some((t) => {
        const moving =
          (t.id === "tram-EW" && this.tramMoving.ew) ||
          (t.id === "tram-WE" && this.tramMoving.we) ||
          (t.id === "tram-NS" && this.tramMoving.ns) ||
          (t.id === "tram-SN" && this.tramMoving.sn);
        if (!moving) return false;
        const pad = 14;
        return (
          nx >= t.box.x - pad &&
          nx <= t.box.x + t.box.w + pad &&
          ny >= t.box.y - pad &&
          ny <= t.box.y + t.box.h + pad
        );
      });
      const bikeInWay = this.bikeAabbs().some((bb) => {
        if (bb.bikeStall >= 1.5) return false;
        const dNext = Math.hypot(nx - bb.x, ny - bb.y);
        return dNext < 22 && dNext < Math.hypot(p.x - bb.x, p.y - bb.y);
      });
      if (this.unsafeMode || (!carInWay && !tramInWay && !bikeInWay)) {
        if (dist <= step) {
          p.x = p.endX;
          p.y = p.endY;
          p.done = true;
          p.crossing = false;
        } else {
          p.x = nx;
          p.y = ny;
        }
      }
      p.node.position({ x: p.x, y: p.y });
    });

    // Rowerzyści: dojazd ścieżką z krawędzi planszy → rondo (r=228, światło ROWERY) → wyjazd
    if (this.bikes.length > 0 && L.bikeRingR) {
      const br = L.bikeRingR;
      const hw = L.arms[0].halfWidth;
      const armHalfAng = Math.asin(Math.min(0.95, (hw + 6) / br));
      const bikeSig = this.resolveEffectiveSignal("BIKE");
      const canBikeCross =
        isSignalGreen(bikeSig) || isSignalUncontrolled(bikeSig);
      const armAtPos = (px: number, py: number): Cardinal | null => {
        if (Math.abs(Math.hypot(px - L.cx, py - L.cy) - br) > 18) return null;
        const ang = Math.atan2(py - L.cy, px - L.cx);
        const defs: [Cardinal, number][] = [
          ["east", 0],
          ["south", Math.PI * 0.5],
          ["west", Math.PI],
          ["north", -Math.PI * 0.5],
        ];
        for (const [dir, base] of defs) {
          let d = ang - base;
          while (d > Math.PI) d -= Math.PI * 2;
          while (d < -Math.PI) d += Math.PI * 2;
          if (Math.abs(d) <= armHalfAng) return dir;
        }
        return null;
      };
      this.bikes.forEach((b) => {
        if (b.spawnHold > 0) {
          b.spawnHold -= dt * this.speed;
          return;
        }
        if (b.progress >= 1) {
          b.crossingArm = null;
          b.waitTimer += dt * this.speed;
          if (b.waitTimer > (this.nightMode ? 10.0 : 2.0)) {
            b.progress = 0;
            b.waitTimer = 0;
            b.spawnHold = 0.5;
          }
          return;
        }
        const cur = b.path.sample(b.progress);
        const step = (b.speedPx / Math.max(b.path.length, 1)) * dt * this.speed;
        const nextProg = Math.min(1, b.progress + step);
        const nxt = b.path.sample(nextProg);

        const curArm = armAtPos(cur.x, cur.y);
        const nextArm = armAtPos(nxt.x, nxt.y);
        if (!curArm && nextArm && !canBikeCross) {
          b.crossingArm = null;
          return;
        }
        // Przejazd PKP na ramieniu W — rogatki obowiązują też rowerzystów (stop przed rogatką)
        const curOnRail = Math.abs(cur.x - RAIL_X) < RAIL_STOP + 18;
        const nxtOnRail = Math.abs(nxt.x - RAIL_X) < RAIL_STOP + 18;
        if (
          (this.railThreat() || this.barriersDown || this.barrierAnim > 0.05) &&
          !curOnRail &&
          nxtOnRail
        ) {
          return;
        }
        const bikeAhead = this.bikes.some((o) => {
          if (o.id === b.id || o.spawnHold > 0 || o.progress >= 1) return false;
          if (curArm && (b.bikeStall ?? 0) >= 2.0) return false;
          const os = o.path.sample(o.progress);
          const d = Math.hypot(os.x - nxt.x, os.y - nxt.y);
          return d < 26 && d < Math.hypot(os.x - cur.x, os.y - cur.y);
        });
        if (bikeAhead) {
          b.bikeStall = (b.bikeStall ?? 0) + dt * this.speed;
          return;
        }
        const pedInWay =
          !this.unsafeMode &&
          this.pedAabbs().some((pb) => {
            const px = pb.box.x + pb.box.w / 2;
            const py = pb.box.y + pb.box.h / 2;
            const dNext = Math.hypot(nxt.x - px, nxt.y - py);
            const dCur = Math.hypot(cur.x - px, cur.y - py);
            const minPedGap = curArm && (b.bikeStall ?? 0) >= 2.0 ? 12 : 22;
            return dNext < minPedGap && dNext < dCur;
          });
        if (pedInWay) {
          b.bikeStall = (b.bikeStall ?? 0) + dt * this.speed;
          return;
        }

        if (nextArm && !this.unsafeMode) {
          const carInWay = this.vehicles.some((v) => {
            if (
              v.spawnHold > 0 ||
              v.progress <= v.stopProgress + 0.005 ||
              v.progress >= 0.94
            )
              return false;
            const s = v.path.sample(Math.min(1, v.progress));
            const dNext = Math.hypot(nxt.x - s.x, nxt.y - s.y);
            if (curArm && (b.bikeStall ?? 0) >= 1.5) {
              return (v.stallTimer ?? 0) >= 1.5 ? false : dNext < 18;
            }
            if (curArm && (v.stallTimer ?? 0) >= 2.0) return dNext < 24;
            if (
              curArm &&
              dNext > 26 &&
              dNext >= Math.hypot(cur.x - s.x, cur.y - s.y)
            )
              return false;
            const minGap = !curArm ? 54 : (v.stallTimer ?? 0) >= 0.3 ? 24 : 34;
            return dNext < minGap;
          });
          const tramInWay = this.tramAabbs("full").some((t) => {
            const moving =
              (t.id === "tram-EW" && this.tramMoving.ew) ||
              (t.id === "tram-WE" && this.tramMoving.we) ||
              (t.id === "tram-NS" && this.tramMoving.ns) ||
              (t.id === "tram-SN" && this.tramMoving.sn);
            const pad = moving ? 18 : (b.bikeStall ?? 0) >= 1.5 ? 2 : 6;
            return (
              nxt.x >= t.box.x - pad &&
              nxt.x <= t.box.x + t.box.w + pad &&
              nxt.y >= t.box.y - pad &&
              nxt.y <= t.box.y + t.box.h + pad
            );
          });
          if (carInWay || tramInWay) {
            b.bikeStall = (b.bikeStall ?? 0) + dt * this.speed;
            return;
          }
        }
        b.bikeStall = 0;
        b.progress = nextProg;
        b.crossingArm = nextArm;
        poseTram(b.node, nxt.x, nxt.y, nxt.angle);
      });
    }

    const tramBoxes = this.tramAabbs("traffic");
    const tramBlocking = tramBoxes.length > 0;

    // Faza 1: zaproponuj progress (kolejność: dalej na trasie najpierw — liderzy)
    const order = [...this.vehicles].sort((a, b) => b.progress - a.progress);
    const proposed = new Map<string, number>();
    let queuedCount = 0;
    for (const v of order) {
      if (v.spawnHold > 0) {
        v.spawnHold -= dt * this.speed;
        if (v.spawnHold <= 0 && v.progress === 0) {
          const sp = v.path.sample(0);
          const blockedAtSpawn = this.vehicles.some((o) => {
            if (o.id === v.id || o.spawnHold > 0) return false;
            const op = proposed.get(o.id) ?? o.progress;
            if (op >= 0.96) return false;
            const os = o.path.sample(Math.min(1, op));
            return Math.hypot(sp.x - os.x, sp.y - os.y) < 52;
          });
          if (blockedAtSpawn) v.spawnHold = 0.2;
        }
        if (v.spawnHold > 0) {
          proposed.set(v.id, v.progress);
          continue;
        }
      }
      if (v.isBus && v.busStopProgress != null && !v.busDwelled) {
        const bsProg = v.busStopProgress;
        if (v.progress >= bsProg - 0.002) {
          v.busDwellLeft = (v.busDwellLeft ?? 0) - dt * this.speed;
          if (v.busDwellLeft <= 0) {
            v.busDwelled = true;
          } else {
            proposed.set(v.id, bsProg);
            continue;
          }
        }
      }
      const sig = this.resolveEffectiveSignal(v.role);
      const uncontrolled = isSignalUncontrolled(sig);
      const canDrive = isSignalGreen(sig) || uncontrolled;
      const stopAt = v.stopProgress;
      // progress = ułamek długości trasy → ta sama speedPx, różny czas przejazdu
      const step = (v.speedPx / Math.max(v.path.length, 1)) * dt * this.speed;
      let next = v.progress;
      const lookProg = Math.min(1, v.progress + Math.max(step * 5.5, 0.012));
      const lookPose = v.path.sample(lookProg);
      const nowPose = v.path.sample(Math.min(1, v.progress));
      const carBox = aabbFromCenter(
        lookPose.x,
        lookPose.y,
        v.isBus ? 13 : 12,
        v.isBus ? 26 : 22,
        lookPose.angle - Math.PI / 2,
      );
      const nowBox = aabbFromCenter(
        nowPose.x,
        nowPose.y,
        v.isBus ? 11 : 10,
        v.isBus ? 22 : 18,
        nowPose.angle - Math.PI / 2,
      );
      const lookBox = aabbFromCenter(
        lookPose.x,
        lookPose.y,
        v.isBus ? 12 : 11,
        v.isBus ? 24 : 20,
        lookPose.angle - Math.PI / 2,
      );
      const fx = Math.cos(nowPose.angle);
      const inWeTrackNow =
        Math.abs(nowPose.y - L.cy) < 12 &&
        Math.hypot(nowPose.x - L.cx, nowPose.y - L.cy) < L.ringOuter + 20;
      const inNsTrackNow =
        Math.abs(nowPose.x - L.cx) < 12 &&
        Math.hypot(nowPose.x - L.cx, nowPose.y - L.cy) < L.ringOuter + 20;
      const carOnArm =
        Math.hypot(nowPose.x - L.cx, nowPose.y - L.cy) > L.ringOuter - 15;
      const parallelWeArm = carOnArm && Math.abs(nowPose.y - L.cy) > 18;
      const parallelNsArm = carOnArm && Math.abs(nowPose.x - L.cx) > 18;

      const betweenRail =
        Math.abs(nowPose.y - L.cy) < L.arms[0].halfWidth + 18 &&
        nowPose.x > RAIL_X - RAIL_STOP - 36 &&
        nowPose.x < RAIL_X + RAIL_STOP + 36;
      // Pojazd ewakuujący się z przejazdu za rogatki wyjazdowe
      const evacuatingRail =
        this.railThreat() &&
        Math.abs(nowPose.y - L.cy) < L.arms[0].halfWidth + 18 &&
        nowPose.x > RAIL_X - RAIL_STOP - 20 &&
        nowPose.x < RAIL_X + RAIL_STOP + 20 &&
        ((fx < -0.2 && nowPose.x < RAIL_X + RAIL_STOP + 15) ||
          (fx > 0.2 && nowPose.x > RAIL_X - RAIL_STOP - 15));

      const aheadPose = v.path.sample(
        Math.min(1, v.progress + Math.max(step * 18, 0.022)),
      );
      const wouldHitTram =
        !this.unsafeMode &&
        tramBlocking &&
        !inWeTrackNow &&
        !inNsTrackNow &&
        !evacuatingRail &&
        tramBoxes.some((tb) => {
          // Na ramieniu z osobnym pasem nie ma kolizji z tramem jadącym w osi jezdni
          if (parallelWeArm && (tb.id === "tram-EW" || tb.id === "tram-WE"))
            return false;
          if (parallelNsArm && (tb.id === "tram-NS" || tb.id === "tram-SN"))
            return false;
          const aheadTramBox = aabbFromCenter(
            aheadPose.x,
            aheadPose.y,
            v.isBus ? 13 : 12,
            v.isBus ? 26 : 22,
            aheadPose.angle - Math.PI / 2,
          );
          const tbMoving =
            (tb.id === "tram-EW" && this.tramMoving.ew) ||
            (tb.id === "tram-WE" && this.tramMoving.we) ||
            (tb.id === "tram-NS" && this.tramMoving.ns) ||
            (tb.id === "tram-SN" && this.tramMoving.sn);
          return (
            aabbOverlap(nowBox, tb.box) ||
            aabbOverlap(carBox, tb.box) ||
            (tbMoving && aabbOverlap(aheadTramBox, tb.box))
          );
        });
      const trainHit = this.trainAabb();
      const wouldHitTrain =
        !betweenRail &&
        !evacuatingRail &&
        !!trainHit &&
        (aabbOverlap(nowBox, trainHit.box) ||
          aabbOverlap(carBox, trainHit.box) ||
          Math.hypot(nowPose.x - RAIL_X, nowPose.y - this.trainY()) < 48);

      // Na przejeździe lub podczas ewakuacji — jedź dalej; rogatki nie blokują wyjazdu
      const wouldHitBarrier =
        !betweenRail &&
        !evacuatingRail &&
        this.barrierAabbs().some(
          (b) =>
            aabbOverlap(nowBox, b.box) ||
            aabbOverlap(lookBox, b.box) ||
            aabbOverlap(carBox, b.box),
        );
      const fyNow = Math.sin(nowPose.angle);
      const wouldHitPed =
        !this.unsafeMode &&
        this.pedAabbs().some((pb) => {
          const px = pb.box.x + pb.box.w / 2;
          const py = pb.box.y + pb.box.h / 2;
          const pedAhead = (px - nowPose.x) * fx + (py - nowPose.y) * fyNow;
          if (pedAhead < -10) return false;
          return (
            aabbOverlap(nowBox, pb.box) ||
            aabbOverlap(lookBox, pb.box) ||
            Math.hypot(aheadPose.x - px, aheadPose.y - py) < 30
          );
        });
      // Korytarz torowy: zatrzymaj auto PRZED wejściem na torowisko na pierścieniu, jeśli nadjeżdża tramwaj.
      // Jeśli auto już jest na torowisku (inWeTrackNow / inNsTrackNow) — ewakuuj (tramwaj poczeka w carBlockingTram).
      const ewX = this.tramMapX(this.tramEW);
      const weX = this.tramMapX(this.tramWE);
      const nsY = this.tramMapY(this.tramNS);
      const snY = this.tramMapY(this.tramSN);
      const ewActive = ewX > 85 && ewX < L.width - 85;
      const weActive = weX > 85 && weX < L.width - 85;
      const nsActive = nsY > 7 && nsY < L.height - 7;
      const snActive = snY > 7 && snY < L.height - 7;
      let tramCorridor = false;
      if (
        !this.unsafeMode &&
        v.progress >
          (L.kind === "crossroads" ? stopAt - 0.02 : stopAt + 0.035) &&
        v.progress < 0.78
      ) {
        for (
          let t = v.progress + 0.008;
          t <= Math.min(1, v.progress + 0.06);
          t += 0.008
        ) {
          const p = v.path.sample(t);
          if (Math.hypot(p.x - L.cx, p.y - L.cy) > L.ringOuter + 8) continue;
          const trackHalf = L.kind === "crossroads" ? 26 : 21.5;
          if (!inWeTrackNow && Math.abs(p.y - L.cy) < trackHalf + 18) {
            const maxAhead = L.kind === "crossroads" ? 250 : 180;
            const ewNear =
              this.tramMoving.ew &&
              ewActive &&
              p.x - ewX > -55 &&
              p.x - ewX < maxAhead;
            const weNear =
              this.tramMoving.we &&
              weActive &&
              weX - p.x > -55 &&
              weX - p.x < maxAhead;
            if (ewNear || weNear) {
              tramCorridor = true;
              break;
            }
          }
          if (!inNsTrackNow && Math.abs(p.x - L.cx) < trackHalf + 18) {
            const maxAheadNs = L.kind === "crossroads" ? 220 : 165;
            const nsNear =
              this.tramMoving.ns &&
              nsActive &&
              p.y - nsY > -50 &&
              p.y - nsY < maxAheadNs;
            const snNear =
              this.tramMoving.sn &&
              snActive &&
              snY - p.y > -50 &&
              snY - p.y < maxAheadNs;
            if (nsNear || snNear) {
              tramCorridor = true;
              break;
            }
          }
        }
      }
      const railBlock = this.railBlocksVehicle(v);
      const railYellowBox = this.railCrossingBlockedAhead(v);
      const leftTurnYieldBlock = this.unsafeMode
        ? false
        : this.leftTurnMustYield(v);
      const uncontrolledYieldBlock =
        uncontrolled && !this.unsafeMode
          ? this.uncontrolledMustYield(v)
          : false;
      // Za linią stop → już na wlocie/pierścieniu: czerwone wlotu nie obowiązuje
      const pastStop = v.progress > stopAt + 0.012;
      const onRing = pastStop && v.progress < 0.78;
      const inJunctionBox =
        L.kind === "crossroads" &&
        v.progress > stopAt + 0.005 &&
        v.progress < 0.56;
      const followGap = onRing ? 40 : 42;
      let followScale = 1;
      const wouldHitCar = this.vehicles.some((o) => {
        if (o.id === v.id || o.spawnHold > 0) return false;
        if (this.unsafeMode && o.entry !== v.entry) return false;
        const oProg = proposed.get(o.id) ?? o.progress;
        const os = o.path.sample(Math.min(1, oProg));
        const dist = Math.hypot(nowPose.x - os.x, nowPose.y - os.y);
        const effGap = v.isBus || o.isBus ? Math.max(followGap, 54) : followGap;
        if (dist > effGap + 12) return false;
        const oBox = aabbFromCenter(
          os.x,
          os.y,
          o.isBus ? 11 : 10,
          o.isBus ? 22 : 18,
          os.angle - Math.PI / 2,
        );
        const fx = Math.cos(nowPose.angle);
        const fy = Math.sin(nowPose.angle);
        const ahead = (os.x - nowPose.x) * fx + (os.y - nowPose.y) * fy;
        const oAhead =
          (nowPose.x - os.x) * Math.cos(os.angle) +
          (nowPose.y - os.y) * Math.sin(os.angle);
        const relLead = ahead - oAhead;
        const sameRoute = o.entry === v.entry && o.exit === v.exit;
        if (sameRoute) {
          if (v.progress < oProg && dist < 52) return true;
          return false;
        }
        const shouldYieldToO =
          relLead > 1 || (Math.abs(relLead) <= 1 && v.id < o.id);
        const side = Math.abs(
          -(os.x - nowPose.x) * fy + (os.y - nowPose.y) * fx,
        );
        // Sąsiedni pas tego samego wlotu (obok) — OK
        if (o.entry === v.entry && side > 16 && Math.abs(ahead) < 14)
          return false;
        const overlapped = aabbOverlap(nowBox, oBox) && side < 20;
        if (overlapped) {
          // Ściśle antysymetryczny priorytet: tylko auto z tyłu staje, lider odjeżdża
          if (
            ahead > 0 &&
            (o.stallTimer ?? 0) > 0 &&
            ((v.stallTimer ?? 0) < 2.0 || v.id < o.id)
          )
            return true;
          return shouldYieldToO;
        }
        if (ahead < -2) return false;
        if (relLead < -2 && ahead < 14 && (o.stallTimer ?? 0) === 0)
          return false;
        if (side > (onRing || inJunctionBox ? 32 : 20)) return false;
        if (
          (aabbOverlap(lookBox, oBox) || aabbOverlap(carBox, oBox)) &&
          !((v.stallTimer ?? 0) >= 6.0 && dist > 32) &&
          (shouldYieldToO ||
            (!sameRoute &&
              o.entry !== v.entry &&
              ahead > -4 &&
              side < 22 &&
              (o.stallTimer ?? 0) > 0 &&
              ((v.stallTimer ?? 0) < 2.0 || v.id < o.id)))
        )
          return true;
        if (
          o.entry === v.entry &&
          ahead > 8 &&
          dist < (v.isBus || o.isBus ? Math.max(followGap, 54) : followGap) &&
          side < 14
        )
          return shouldYieldToO;
        // Merge / zmiana pasa na pierścieniu (zarówno różne wloty, jak i spirala tego samego wlotu)
        if (onRing && ahead > 0 && side < 22 && dist < followGap + 8) {
          const myR = Math.hypot(nowPose.x - L.cx, nowPose.y - L.cy);
          const myLookR = Math.hypot(lookPose.x - L.cx, lookPose.y - L.cy);
          const oR = Math.hypot(os.x - L.cx, os.y - L.cy);
          if (Math.abs(myR - oR) > 22 && Math.abs(myLookR - oR) > 20) {
            followScale = Math.min(followScale, 0.75);
            return false;
          }
          if (shouldYieldToO || (dist < 26 && v.progress < o.progress)) {
            followScale = Math.min(
              followScale,
              Math.max(0.15, (dist - 14) / (followGap + 8)),
            );
            if (dist < 28) return true;
          }
          return false;
        }
        if (
          shouldYieldToO &&
          ahead > 6 &&
          side < (onRing ? 15 : 12) &&
          dist < followGap
        ) {
          followScale = Math.min(
            followScale,
            Math.max(0.3, (dist - 12) / followGap),
          );
          return dist < 18;
        }
        return false;
      });
      const pedBlock = this.unsafeMode ? false : this.pedBlocksVehicle(v);
      const wouldHitBike =
        !this.unsafeMode &&
        this.bikeAabbs().some((bb) => {
          if (bb.crossingArm == null) return false;
          if (aabbOverlap(nowBox, bb.box) || aabbOverlap(lookBox, bb.box))
            return true;
          const bikeAhead =
            (bb.x - nowPose.x) * fx + (bb.y - nowPose.y) * fyNow;
          if (bikeAhead < -16) return false;
          return (
            Math.hypot(aheadPose.x - bb.x, aheadPose.y - bb.y) < 34 ||
            Math.hypot(nowPose.x - bb.x, nowPose.y - bb.y) < 34
          );
        });
      const busMergeBlock =
        v.isBus &&
        v.busDwelled &&
        v.busMergeX != null &&
        nowPose.x >= v.busMergeX[0] + 12 &&
        nowPose.x <= v.busMergeX[1] &&
        nowPose.y < L.cy - 76 &&
        this.vehicles.some((o) => {
          if (o.id === v.id || o.entry !== v.entry) return false;
          const op = proposed.get(o.id) ?? o.progress;
          if (op >= 0.96) return false;
          const os = o.path.sample(Math.min(1, op));
          return os.x <= nowPose.x + 18 && os.x >= nowPose.x - 42;
        });
      const hardBlock =
        wouldHitTram ||
        wouldHitTrain ||
        wouldHitBarrier ||
        wouldHitPed ||
        wouldHitBike ||
        tramCorridor ||
        railBlock ||
        railYellowBox ||
        leftTurnYieldBlock ||
        busMergeBlock ||
        wouldHitCar;

      if (!hardBlock) {
        const moveStep = step * followScale;
        if ((!canDrive && !pastStop) || uncontrolledYieldBlock || pedBlock) {
          if (v.progress < stopAt - 0.004) {
            next = Math.min(stopAt, v.progress + moveStep);
          } else {
            next = v.progress;
          }
        } else {
          next = v.progress + moveStep;
        }
      }
      next = this.clampRailGates(v, next);
      if (
        v.progress < 1 &&
        next < 1 &&
        Math.abs(next - v.progress) < step * 0.15
      ) {
        this.totalWaitSec += dt * this.speed;
        queuedCount += 1;
        this.recordHeat(nowPose.x, nowPose.y, dt * this.speed);
        v.stallTimer = (v.stallTimer ?? 0) + dt * this.speed;
        const reasons: string[] = [];
        if (!canDrive && !pastStop) reasons.push(`red(${sig})`);
        if (wouldHitTram) reasons.push("wouldHitTram");
        if (wouldHitTrain) reasons.push("wouldHitTrain");
        if (wouldHitBarrier) reasons.push("wouldHitBarrier");
        if (wouldHitPed) reasons.push("wouldHitPed");
        if (wouldHitBike) reasons.push("wouldHitBike");
        if (tramCorridor) reasons.push("tramCorridor");
        if (railBlock) reasons.push("railBlock");
        if (railYellowBox) reasons.push("railYellowBox");
        if (leftTurnYieldBlock) reasons.push("leftTurnYield");
        if (uncontrolledYieldBlock) reasons.push("uncontrolledYield");
        if (pedBlock) reasons.push("pedOrBikeBlock");
        if (busMergeBlock) reasons.push("busMergeBlock");
        if (wouldHitCar) reasons.push("wouldHitCar");
        v.lastBlockReason = reasons.join(",") || "stopLine";
      } else {
        v.stallTimer = 0;
        v.lastBlockReason = "";
      }
      if (next >= 1) {
        if (v.waitTimer === 0) {
          this.completedVehicles += 1;
        }
        v.waitTimer += dt * this.speed;
        if (v.waitTimer > 2.2) {
          // Respawn tylko gdy slot startowy wolny
          const startPose = v.path.sample(0);
          const clear = !this.vehicles.some((o) => {
            if (o.id === v.id) return false;
            const op = proposed.get(o.id) ?? o.progress;
            if (op > 0.12) return false;
            const os = o.path.sample(Math.min(1, op));
            return Math.hypot(startPose.x - os.x, startPose.y - os.y) < 40;
          });
          if (clear) {
            next = 0;
            v.waitTimer = 0;
            v.spawnHold = this.trafficProfile === "normal" ? 0.8 : 0.25;
            if (v.isBus) {
              v.busDwelled = false;
              v.busDwellLeft = v.busDwellSec ?? 1.8;
            }
          } else {
            next = 1;
          }
        } else {
          next = 1;
        }
      }
      proposed.set(v.id, next);
    }
    this.queuedVehicles = queuedCount;

    // Faza 2: zastosuj + pose
    this.vehicles.forEach((v) => {
      v.progress = proposed.get(v.id) ?? v.progress;
      const s = v.path.sample(Math.min(1, v.progress));
      poseActor(v.node, s.x, s.y, s.angle);
      const lit = Math.floor(performance.now() / 200) % 2 === 0;
      setCarBlinker(v.node, s.blinker, lit);
    });

    if (runCollisions) this.checkCollisions();
  }

  /** Wąski pas środka — clearance, nie „parking” na wyspie. */
  private tramInJunction(axis: "we" | "ns", t: number): boolean {
    if (axis === "we") {
      return Math.abs(this.tramMapX(t) - this.layout.cx) < 120;
    }
    return Math.abs(this.tramMapY(t) - this.layout.cy) < 95;
  }

  private tramAxisInJunction(axis: "we" | "ns"): boolean {
    if (axis === "we") {
      return (
        this.tramInJunction("we", this.tramEW) ||
        this.tramInJunction("we", this.tramWE)
      );
    }
    return (
      this.tramInJunction("ns", this.tramNS) ||
      this.tramInJunction("ns", this.tramSN)
    );
  }

  private tramMapX(t: number): number {
    const MX = SimRuntime.TRAM_MX;
    return -MX + t * (this.layout.width + 2 * MX);
  }

  private tramMapY(t: number): number {
    const MY = SimRuntime.TRAM_MY;
    return -MY + t * (this.layout.height + 2 * MY);
  }

  /**
   * Hitbox tramu. `full` = pudło 84×22 (debug / pociąg / rogatki).
   * `traffic` = ciaśniej vs auta (bez fałszywych otarć sąsiedniego pasa).
   */
  private tramAabbs(kind: "full" | "traffic" = "full"): {
    id: string;
    box: ReturnType<typeof aabbFromCenter>;
    x: number;
    y: number;
  }[] {
    const L = this.layout;
    const weSouth = L.cy + 9.5;
    const weNorth = L.cy - 9.5;
    const nsEast = L.cx + 9.5;
    const nsWest = L.cx - 9.5;
    const out: {
      id: string;
      box: ReturnType<typeof aabbFromCenter>;
      x: number;
      y: number;
    }[] = [];
    const tw = kind === "full" ? 84 : 64;
    const th = kind === "full" ? 22 : 14;
    const push = (
      id: string,
      t: number,
      x: number,
      y: number,
      angle: number,
    ) => {
      if (t < -0.02 || t > 1.02) return;
      out.push({ id, x, y, box: aabbFromCenter(x, y, tw, th, angle) });
    };
    if (this.tramEWNode) {
      push("tram-EW", this.tramEW, this.tramMapX(this.tramEW), weSouth, 0);
      push(
        "tram-WE",
        this.tramWE,
        this.tramMapX(this.tramWE),
        weNorth,
        Math.PI,
      );
    }
    if (this.tramNSNode) {
      push(
        "tram-NS",
        this.tramNS,
        nsEast,
        this.tramMapY(this.tramNS),
        Math.PI * 0.5,
      );
      push(
        "tram-SN",
        this.tramSN,
        nsWest,
        this.tramMapY(this.tramSN),
        -Math.PI * 0.5,
      );
    }
    return out;
  }

  private railThreat(): boolean {
    if (this.nightMode) return false;
    if (this.layout.kind === "crossroads") return false;
    if (this.barriersDown) return true;
    const dist = Math.abs(this.trainY() - this.layout.cy);
    return this.trainT > -0.02 && this.trainT < 1.02 && dist < 520;
  }

  private railBlocksVehicle(v: VehicleActor): boolean {
    if (!this.railThreat()) return false;
    const L = this.layout;
    const hw = L.arms[0].halfWidth;
    const now = v.path.sample(Math.min(1, v.progress));
    if (Math.abs(now.y - L.cy) > hw + 16) return false;
    const westStop = RAIL_X - RAIL_STOP;
    const eastStop = RAIL_X + RAIL_STOP;
    const fx = Math.cos(now.angle);
    // Już między belkami lub ewakuacja poza strefę zagrożenia — nie blokuj!
    if (now.x > westStop - 10 && now.x < eastStop + 10) return false;
    if (fx < -0.2 && now.x < eastStop + 10) return false;
    if (fx > 0.2 && now.x > westStop - 10) return false;
    // →E: stój przed zachodnią belką (większy luz pod AABB)
    if (fx > 0.2 && now.x <= westStop - 20 && now.x >= westStop - 75)
      return true;
    // →W: stój przed wschodnią belką
    if (fx < -0.2 && now.x >= eastStop + 20 && now.x <= eastStop + 75)
      return true;
    return false;
  }

  /**
   * Zasady pierwszeństwa przy wyłączonej sygnalizacji / żółtym migającym:
   * - Rondo: wjeżdżający ustępuje pojazdom będącym już na tarczy ronda.
   * - Skrzyżowanie: reguła prawej ręki (ustąpienie nadjeżdżającym z prawej).
   */
  private uncontrolledMustYield(v: VehicleActor): boolean {
    if (
      v.progress < v.stopProgress - 0.025 ||
      v.progress > v.stopProgress + 0.002
    ) {
      return false;
    }
    if (this.pedOnArmZebra(v.entry)) return true;

    if (this.layout.kind !== "crossroads") {
      if (this.bikes.some((b) => b.crossingArm === v.entry)) return true;
      const entryPose = v.path.sample(Math.min(1, v.stopProgress + 0.05));
      const ringStalled = this.vehicles.filter(
        (o) =>
          o.spawnHold <= 0 &&
          o.progress > o.stopProgress + 0.02 &&
          o.progress < 0.78 &&
          (o.stallTimer ?? 0) > 0.5,
      ).length;
      if (ringStalled >= 8) return true;
      const ringConflict = this.vehicles.some((o) => {
        if (o.id === v.id || o.spawnHold > 0) return false;
        if (o.progress <= o.stopProgress + 0.02 || o.progress >= 0.78)
          return false;
        const os = o.path.sample(Math.min(1, o.progress));
        const dx = entryPose.x - os.x;
        const dy = entryPose.y - os.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 125) return false;
        const ox = Math.cos(os.angle);
        const oy = Math.sin(os.angle);
        return dx * ox + dy * oy > -15;
      });
      if (ringConflict) return true;

      return this.tramAabbs("full").some((tb) => {
        const tx = tb.box.x + tb.box.w / 2;
        const ty = tb.box.y + tb.box.h / 2;
        return Math.hypot(tx - entryPose.x, ty - entryPose.y) < 105;
      });
    }

    if (this.tramEWNode) {
      const ewX = this.tramMapX(this.tramEW);
      const weX = this.tramMapX(this.tramWE);
      const cx = this.layout.cx;
      if (
        (this.tramMoving.ew && ewX > cx - 260 && ewX < cx + 110) ||
        (this.tramMoving.we && weX < cx + 260 && weX > cx - 110)
      ) {
        return true;
      }
    }

    const rightOfEntry: Record<Cardinal, Cardinal> = {
      south: "east",
      north: "west",
      west: "south",
      east: "north",
    };
    const rightEntry = rightOfEntry[v.entry];
    const insideFromRight = this.vehicles.some(
      (o) =>
        o.entry === rightEntry &&
        o.spawnHold <= 0 &&
        o.progress > o.stopProgress + 0.01 &&
        o.progress < 0.52,
    );
    if (insideFromRight) return true;
    if (v.progress > v.stopProgress + 0.01) {
      return false;
    }
    const anyInJunction = this.vehicles.some(
      (o) =>
        o.id !== v.id &&
        o.spawnHold <= 0 &&
        o.progress > o.stopProgress + 0.01 &&
        o.progress < 0.54,
    );
    if (anyInJunction) return true;
    const dirs: Cardinal[] = ["north", "east", "south", "west"];
    const turnDir = dirs[Math.floor(this.simTimeSec / 5) % 4];
    if ((v.stallTimer ?? 0) > 4.0) {
      return v.entry !== turnDir;
    }

    const allFourWaiting = dirs.every((d) =>
      this.vehicles.some(
        (x) =>
          x.entry === d &&
          x.spawnHold <= 0 &&
          x.progress >= x.stopProgress - 0.12 &&
          x.progress <= x.stopProgress + 0.03,
      ),
    );
    if (allFourWaiting) return v.entry !== turnDir;

    return this.vehicles.some((o) => {
      if (o.entry !== rightEntry || o.spawnHold > 0) return false;
      if (o.progress < o.stopProgress - 0.09 || o.progress >= 0.52)
        return false;
      // Nie czekaj w nieskończoność na auto z prawej, które samo stoi przed linią stop
      if (o.progress <= o.stopProgress + 0.01 && (o.stallTimer ?? 0) > 1.5)
        return false;
      return true;
    });
  }

  private recordHeat(x: number, y: number, dtSec: number) {
    if (!this.heatGrid || this.heatCols <= 0 || this.heatRows <= 0) return;
    const col = Math.floor(x / SimRuntime.HEAT_CELL);
    const row = Math.floor(y / SimRuntime.HEAT_CELL);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const c = col + dx;
        const r = row + dy;
        if (c < 0 || c >= this.heatCols || r < 0 || r >= this.heatRows)
          continue;
        const weight = dx === 0 && dy === 0 ? 1.0 : 0.35;
        this.heatGrid[r * this.heatCols + c] += dtSec * weight;
      }
    }
    this.heatDirty = true;
  }

  private renderHeatmap() {
    if (typeof document === "undefined" || !this.heatGrid) return;
    if (!this.heatCanvas) {
      this.heatCanvas = document.createElement("canvas");
    }
    const w = this.heatCols;
    const h = this.heatRows;
    if (this.heatCanvas.width !== w || this.heatCanvas.height !== h) {
      this.heatCanvas.width = w;
      this.heatCanvas.height = h;
    }
    const ctx = this.heatCanvas.getContext("2d");
    if (!ctx) return;
    const img = ctx.createImageData(w, h);
    let maxVal = 0;
    for (let i = 0; i < this.heatGrid.length; i++) {
      if (this.heatGrid[i] > maxVal) maxVal = this.heatGrid[i];
    }
    if (maxVal < 0.05) {
      ctx.clearRect(0, 0, w, h);
      this.stageApp.setHeatmapImage(this.heatCanvas);
      return;
    }
    const normMax = Math.max(maxVal, 3.0);
    for (let i = 0; i < this.heatGrid.length; i++) {
      const v = Math.min(1, this.heatGrid[i] / normMax);
      if (v < 0.04) continue;
      let r = 250;
      let g = 204;
      let b = 21;
      if (v > 0.5) {
        const t = (v - 0.5) * 2;
        r = Math.round(249 + (239 - 249) * t);
        g = Math.round(115 + (68 - 115) * t);
        b = Math.round(22 + (68 - 22) * t);
      } else {
        const t = v * 2;
        r = Math.round(250 + (249 - 250) * t);
        g = Math.round(204 + (115 - 204) * t);
        b = Math.round(21 + (22 - 21) * t);
      }
      const p = i * 4;
      img.data[p] = r;
      img.data[p + 1] = g;
      img.data[p + 2] = b;
      img.data[p + 3] = Math.round(Math.min(200, 40 + v * 160));
    }
    ctx.putImageData(img, 0, 0);
    this.stageApp.setHeatmapImage(this.heatCanvas);
  }

  /**
   * Kolizyjny lewoskręt na skrzyżowaniu dwufazowym:
   * Pojazd skręcający w lewo wjeżdża za linię stop i ustępuje pierwszeństwa
   * pojazdom jadącym z naprzeciwka (prosto/w prawo) oraz tramwajom W–E.
   */
  private leftTurnMustYield(v: VehicleActor): boolean {
    if (this.layout.kind !== "crossroads") return false;
    const isLeft = (en: Cardinal, ex: Cardinal) =>
      (en === "west" && ex === "north") ||
      (en === "north" && ex === "east") ||
      (en === "east" && ex === "south") ||
      (en === "south" && ex === "west");
    if (!isLeft(v.entry, v.exit)) return false;
    if (v.progress < 0.41 || v.progress >= 0.47) return false;
    if ((v.stallTimer ?? 0) > 2.5) return false;

    const opp: Record<Cardinal, Cardinal> = {
      west: "east",
      east: "west",
      north: "south",
      south: "north",
    };
    const oppEntry = opp[v.entry];
    const oncoming = this.vehicles.some((o) => {
      if (o.entry !== oppEntry || isLeft(o.entry, o.exit)) return false;
      if (o.progress >= 0.62) return false;
      const oppSig = this.resolveEffectiveSignal(o.role);
      const canOppDrive = isSignalGreen(oppSig) || isSignalUncontrolled(oppSig);
      if (!canOppDrive && o.progress <= o.stopProgress + 0.01) return false;
      if (
        isSignalUncontrolled(oppSig) &&
        o.progress <= o.stopProgress + 0.01 &&
        (o.stallTimer ?? 0) > 1.5
      )
        return false;
      return o.progress > o.stopProgress - 0.14;
    });
    if (oncoming) return true;

    if (
      (v.entry === "west" ||
        v.entry === "east" ||
        isSignalUncontrolled(this.resolveEffectiveSignal("TRAM_WE"))) &&
      this.tramEWNode
    ) {
      const ewX = this.tramMapX(this.tramEW);
      const weX = this.tramMapX(this.tramWE);
      if (
        (ewX > -18 && ewX < this.layout.width - 174) ||
        (weX > 174 && weX < this.layout.width + 18)
      ) {
        return true;
      }
    }
    return false;
  }

  /**
   * Zasada "żółtego pola" (anti-gridlock) na przejeździe kolejowym:
   * Zakaz wjazdu na przejazd, jeżeli za przejazdem w tym samym pasie nie ma wolnego miejsca.
   */
  private railCrossingBlockedAhead(v: VehicleActor): boolean {
    if (this.nightMode || this.layout.kind === "crossroads") return false;
    const L = this.layout;
    const hw = L.arms[0].halfWidth;
    const now = v.path.sample(Math.min(1, v.progress));
    if (Math.abs(now.y - L.cy) > hw + 16) return false;
    const westStop = RAIL_X - RAIL_STOP;
    const eastStop = RAIL_X + RAIL_STOP;
    const fx = Math.cos(now.angle);
    // Jeśli pojazd już wjechał na przejazd — ewakuuj, nie zatrzymuj go na torach!
    if (now.x > westStop - 12 && now.x < eastStop + 12) return false;

    // →W (zjazd na zachód): zatrzymaj przed wschodnią linią stop PKP
    if (fx < -0.2 && now.x >= eastStop + 6 && now.x <= eastStop + 48) {
      const exitBlocked = this.vehicles.some((o) => {
        if (o.id === v.id) return false;
        const os = o.path.sample(Math.min(1, o.progress));
        const ofy = Math.cos(os.angle);
        return (
          ofy < -0.2 &&
          Math.abs(os.y - now.y) < 14 && // ten sam pas ruchu
          os.x <= westStop + 20 &&
          os.x >= westStop - 115
        );
      });
      if (exitBlocked) return true;
    }

    // →E (wjazd od zachodu): zatrzymaj przed zachodnią linią stop PKP
    if (fx > 0.2 && now.x <= westStop - 6 && now.x >= westStop - 48) {
      const exitBlocked = this.vehicles.some((o) => {
        if (o.id === v.id) return false;
        const os = o.path.sample(Math.min(1, o.progress));
        const ofy = Math.cos(os.angle);
        return (
          ofy > 0.2 &&
          Math.abs(os.y - now.y) < 14 && // ten sam pas ruchu
          os.x >= eastStop - 20 &&
          os.x <= eastStop + 115
        );
      });
      if (exitBlocked) return true;
    }

    return false;
  }

  private clampRailGates(v: VehicleActor, next: number): number {
    if (!this.railThreat()) return next;
    const now = v.path.sample(Math.min(1, v.progress));
    const westStop = RAIL_X - RAIL_STOP;
    const eastStop = RAIL_X + RAIL_STOP;
    const fx = Math.cos(now.angle);
    // Ewakuacja: jeśli pojazd już minął linię wjazdową — nie zaciskaj rogatek, pozwól zjechać!
    if (fx < -0.2 && now.x < eastStop + 10) return next;
    if (fx > 0.2 && now.x > westStop - 10) return next;

    const clampAt = (gate: number | null) => {
      if (gate == null) return next;
      if (v.progress <= gate + 0.012 && next > gate) return gate;
      return next;
    };
    next = clampAt(v.railGateIn);
    next = clampAt(v.railGateOut);
    return next;
  }

  /** Tram W↔E: stop przed belką; jeśli już między belkami przy pociągu — jedź dalej (ewakuacja). */
  private advanceTramPastRail(t: number, dir: 1 | -1, next: number): number {
    if (!this.railThreat()) return next;
    const MX = SimRuntime.TRAM_MX;
    const span = this.layout.width + 2 * MX;
    const halfLen = 52;
    const westT = (RAIL_X - RAIL_STOP - halfLen + MX) / span;
    const eastT = (RAIL_X + RAIL_STOP + halfLen + MX) / span;
    const x = this.tramMapX(t);
    const west = RAIL_X - RAIL_STOP;
    const east = RAIL_X + RAIL_STOP;
    const between = x > west - halfLen && x < east + halfLen;
    if (between) {
      // Ewakuacja: nie wracaj za belkę w stronę pociągu
      return next;
    }
    if (dir > 0 && t <= westT + 0.02 && next > westT) return westT;
    if (dir < 0 && t >= eastT - 0.02 && next < eastT) return eastT;
    return next;
  }

  private pedAabbs(): { id: string; box: ReturnType<typeof aabbFromCenter> }[] {
    return this.peds
      .filter((p) => !p.done && p.crossing)
      .map((p) => ({
        id: p.id,
        box: aabbFromCenter(p.x, p.y, 8, 8, 0),
      }));
  }

  private trainAabb(): {
    id: string;
    box: ReturnType<typeof aabbFromCenter>;
  } | null {
    if (this.layout.kind === "crossroads") return null;
    if (this.trainT < 0.02 || this.trainT > 0.98) return null;
    const y = this.trainY();
    // Pociąg w okolicy jezdni W–E — zawsze hitbox do kolizji
    if (Math.abs(y - this.layout.cy) > this.layout.arms[0].halfWidth + 110)
      return null;
    return { id: "train", box: aabbFromCenter(RAIL_X, y, 24, 100, 0) };
  }

  /** Hitboxy zamkniętych rogatek (belka w poprzek jezdni). */
  private barrierAabbs(): {
    id: string;
    box: ReturnType<typeof aabbFromCenter>;
  }[] {
    if (this.layout.kind === "crossroads") return [];
    if (!this.barriersDown) return [];
    const L = this.layout;
    const hw = L.arms[0].halfWidth;
    const westStop = RAIL_X - RAIL_STOP;
    const eastStop = RAIL_X + RAIL_STOP;
    return [
      {
        id: "barrier-W",
        box: aabbFromCenter(westStop, L.cy, 14, 2 * hw - 8, 0),
      },
      {
        id: "barrier-E",
        box: aabbFromCenter(eastStop, L.cy, 14, 2 * hw - 8, 0),
      },
    ];
  }

  private pedOnArmZebra(arm: Cardinal): boolean {
    const L = this.layout;
    return this.peds.some((p) => {
      if (p.done || !p.crossing) return false;
      const onStrip =
        arm === "north" || arm === "south"
          ? !p.vertical && p.x > p.minX + 4 && p.x < p.maxX - 4
          : p.vertical && p.y > p.minY + 4 && p.y < p.maxY - 4;
      if (!onStrip) return false;
      if (arm === "north") return p.y < L.cy - L.ringOuter;
      if (arm === "south") return p.y > L.cy + L.ringOuter;
      if (arm === "west") return p.x < L.cx - L.ringOuter;
      return p.x > L.cx + L.ringOuter;
    });
  }

  private pedBlocksVehicle(v: VehicleActor): boolean {
    const beforeStop =
      v.progress >= v.stopProgress - 0.025 &&
      v.progress <= v.stopProgress + 0.015;
    return beforeStop && this.pedOnArmZebra(v.entry);
  }

  private bikeAabbs(): {
    id: string;
    box: ReturnType<typeof aabbFromCenter>;
    x: number;
    y: number;
    angle: number;
    crossingArm: Cardinal | null;
    bikeStall: number;
  }[] {
    return this.bikes
      .filter((b) => b.spawnHold <= 0 && b.progress < 1)
      .map((b) => {
        const s = b.path.sample(b.progress);
        return {
          id: b.id,
          x: s.x,
          y: s.y,
          angle: s.angle,
          crossingArm: b.crossingArm,
          bikeStall: b.bikeStall ?? 0,
          box: aabbFromCenter(s.x, s.y, 12, 7, s.angle),
        };
      });
  }

  private checkCollisions() {
    this.collisionMsgs = [];
    type Hit = {
      id: string;
      box: ReturnType<typeof aabbFromCenter>;
      entry?: Cardinal;
      x: number;
      y: number;
      angle: number;
    };
    const cars: Hit[] = this.vehicles
      .filter((v) => v.spawnHold <= 0 && v.progress > 0.01 && v.progress < 0.98)
      .map((v) => {
        const s = v.path.sample(Math.min(1, v.progress));
        return {
          id: v.id,
          entry: v.entry,
          x: s.x,
          y: s.y,
          angle: s.angle,
          box: aabbFromCenter(
            s.x,
            s.y,
            v.isBus ? 11 : 10,
            v.isBus ? 22 : 18,
            s.angle - Math.PI / 2,
          ),
        };
      });
    const tramsTraffic: Hit[] = this.tramAabbs("traffic").map((t) => ({
      id: t.id,
      box: t.box,
      x: t.x,
      y: t.y,
      angle: 0,
    }));
    const tramsFull: Hit[] = this.tramAabbs("full").map((t) => ({
      id: t.id,
      box: t.box,
      x: t.x,
      y: t.y,
      angle: 0,
    }));

    const rawHits = new Set<string>();
    const reportPair = (a: Hit, b: Hit) => {
      if (!aabbOverlap(a.box, b.box)) return;
      const tramPair = a.id.startsWith("tram-") && b.id.startsWith("tram-");
      if (tramPair) {
        const weAxis = (id: string) => id === "tram-EW" || id === "tram-WE";
        const nsAxis = (id: string) => id === "tram-NS" || id === "tram-SN";
        if (weAxis(a.id) && weAxis(b.id)) return;
        if (nsAxis(a.id) && nsAxis(b.id)) return;
        const turnPair =
          (a.id === "tram-TURN" &&
            (b.id === "tram-EW" || b.id === "tram-NS" || b.id === "tram-SN")) ||
          (b.id === "tram-TURN" &&
            (a.id === "tram-EW" || a.id === "tram-NS" || a.id === "tram-SN"));
        if (turnPair) return;
      }
      const fx = Math.cos(a.angle);
      const fy = Math.sin(a.angle);
      const side = Math.abs(-(b.x - a.x) * fy + (b.y - a.y) * fx);
      const ahead = (b.x - a.x) * fx + (b.y - a.y) * fy;
      // Sąsiedni pas tego samego wlotu — nie alarmuj
      if (a.entry && a.entry === b.entry) {
        if (side > 16 && Math.abs(ahead) < 22) return;
      }
      // Różne wloty, równoległe pasy pierścienia (np. nL R155 vs sR R205) — otarcie AABB OK
      if (a.entry && b.entry && a.entry !== b.entry) {
        const ra = Math.hypot(a.x - this.layout.cx, a.y - this.layout.cy);
        const rb = Math.hypot(b.x - this.layout.cx, b.y - this.layout.cy);
        if (Math.abs(ra - rb) > 18 && side > 14) return;
        if (side > 24 && Math.abs(ahead) < 36) return;
      }
      rawHits.add(`${a.id} × ${b.id}`);
    };

    for (let i = 0; i < cars.length; i++) {
      for (let j = i + 1; j < cars.length; j++) reportPair(cars[i], cars[j]);
    }
    for (const c of cars) {
      for (const t of tramsTraffic) {
        // Otarcia pasa obok toru — nie pauzuj; tylko realny nalot na pudło
        if (Math.hypot(c.x - t.x, c.y - t.y) > 36) continue;
        reportPair(c, t);
      }
    }
    for (let i = 0; i < tramsFull.length; i++) {
      for (let j = i + 1; j < tramsFull.length; j++)
        reportPair(tramsFull[i], tramsFull[j]);
    }
    const train = this.trainAabb();
    if (train) {
      const th = { ...train, x: RAIL_X, y: this.trainY(), angle: 0 };
      for (const c of cars) reportPair(c, th);
      for (const t of tramsFull) reportPair(t, th);
    }
    const westStop = RAIL_X - RAIL_STOP;
    const eastStop = RAIL_X + RAIL_STOP;
    const hw = this.layout.arms[0].halfWidth;
    for (const bar of this.barrierAabbs()) {
      const bx = bar.box.x + bar.box.w / 2;
      const by = bar.box.y + bar.box.h / 2;
      const bh = { id: bar.id, box: bar.box, x: bx, y: by, angle: 0 };
      for (const c of cars) {
        const onArm = Math.abs(c.y - this.layout.cy) < hw + 22;
        // Na przejeździe / przy linii stop — stój, nie raportuj „kolizji z belką”
        if (onArm && c.x > westStop - 40 && c.x < eastStop + 40) continue;
        if (
          onArm &&
          (Math.abs(c.x - westStop) < 36 || Math.abs(c.x - eastStop) < 36)
        )
          continue;
        reportPair(c, bh);
      }
      for (const t of tramsFull) {
        // Tram stojący PRZED belką — AABB może stykać krawędź; to nie kolizja na torach
        if (t.x + 40 < westStop - 2 || t.x - 40 > eastStop + 2) continue;
        reportPair(t, bh);
      }
    }
    const peds = this.pedAabbs().map((p) => ({
      ...p,
      x: p.box.x + p.box.w / 2,
      y: p.box.y + p.box.h / 2,
      angle: 0,
    }));
    for (const ped of peds) {
      for (const c of cars) {
        const v = this.vehicles.find((vv) => vv.id === c.id);
        if (v && (v.stallTimer ?? 0) >= 1.5) continue;
        reportPair(c, ped);
      }
      for (const t of tramsFull) {
        const moving =
          (t.id === "tram-EW" && this.tramMoving.ew) ||
          (t.id === "tram-WE" && this.tramMoving.we) ||
          (t.id === "tram-NS" && this.tramMoving.ns) ||
          (t.id === "tram-SN" && this.tramMoving.sn);
        if (!moving) continue;
        reportPair(t, ped);
      }
      if (train)
        reportPair(ped, { ...train, x: RAIL_X, y: this.trainY(), angle: 0 });
      for (const bar of this.barrierAabbs()) {
        reportPair(ped, {
          id: bar.id,
          box: bar.box,
          x: bar.box.x + bar.box.w / 2,
          y: bar.box.y + bar.box.h / 2,
          angle: 0,
        });
      }
    }
    const bikes = this.bikeAabbs();
    for (let i = 0; i < bikes.length; i++) {
      const bk = bikes[i];
      for (const c of cars) {
        const v = this.vehicles.find((vv) => vv.id === c.id);
        if (v && (v.stallTimer ?? 0) >= 1.5) continue;
        reportPair(c, bk);
      }
      for (const t of tramsFull) reportPair(t, bk);
      if (train)
        reportPair(bk, { ...train, x: RAIL_X, y: this.trainY(), angle: 0 });
      for (const ped of peds) {
        if (bk.bikeStall >= 1.5) continue;
        reportPair(bk, ped);
      }
      for (let j = i + 1; j < bikes.length; j++) reportPair(bk, bikes[j]);
    }

    const nextStreak = new Map<string, number>();
    for (const key of rawHits) {
      const n = (this.collisionStreak.get(key) || 0) + 1;
      nextStreak.set(key, n);
      // 3 klatki ≈ 50ms — pauza od razu do oglądania hitboxów
      if (n >= 3) this.collisionMsgs.push(key);
    }
    this.collisionStreak = nextStreak;
    if (this.collisionMsgs.length && this.running) {
      this.running = false;
      this.debug = true;
      this.stageApp.setDebug(true);
      this.onPausedByCollision?.();
    }
  }

  private syncSignals() {
    const blinkOn = Math.floor(this.blinkPhase * 2) % 2 === 0;
    this.layout.signals.forEach((spec) => {
      const node = this.stageApp.signalNodes.get(spec.id);
      if (!node) return;
      const state = this.resolveEffectiveSignal(spec.role);
      node.setSignalState(state, blinkOn);
      const sec = this.nightMode
        ? 0
        : signalCountdownSec(
            this.dfa,
            this.stateIndex,
            this.stateRemaining,
            spec.role,
          );
      node.setCountdown(sec > 0.05 ? sec : 0);
    });
    this.stageApp.layers.signals.batchDraw();
  }

  private drawDebug() {
    if (!this.debug) return;
    const dbg = this.stageApp.layers.debug;
    dbg.destroyChildren();
    const L = this.layout;
    // Ring lane centerlines
    L.ringLanes.forEach((r) => {
      dbg.add(
        new Konva.Circle({
          x: L.cx,
          y: L.cy,
          radius: r,
          stroke: "rgba(250,204,21,0.35)",
          strokeWidth: 1,
          listening: false,
        }),
      );
    });
    if (L.bikeRingR) {
      dbg.add(
        new Konva.Circle({
          x: L.cx,
          y: L.cy,
          radius: L.bikeRingR,
          stroke: "rgba(251,146,60,0.5)",
          strokeWidth: 1,
          dash: [6, 6],
          listening: false,
        }),
      );
    }
    // Active signal highlight
    L.signals.forEach((spec) => {
      const state = this.resolveEffectiveSignal(spec.role);
      if (!isSignalGreen(state)) return;
      dbg.add(
        new Konva.Circle({
          x: spec.x,
          y: spec.y,
          radius: 22,
          stroke: "#22c55e",
          strokeWidth: 2,
          listening: false,
        }),
      );
    });
    this.tramAabbs("full").forEach((t) => {
      const hit = this.collisionMsgs.some((m) => m.includes(t.id));
      dbg.add(
        new Konva.Rect({
          x: t.box.x,
          y: t.box.y,
          width: t.box.w,
          height: t.box.h,
          fill: hit ? "rgba(239,68,68,0.25)" : "rgba(34,211,238,0.2)",
          stroke: hit ? "#ef4444" : "#22d3ee",
          strokeWidth: 2.5,
          listening: false,
        }),
      );
    });
    const trainDbg = this.trainAabb();
    if (trainDbg) {
      dbg.add(
        new Konva.Rect({
          x: trainDbg.box.x,
          y: trainDbg.box.y,
          width: trainDbg.box.w,
          height: trainDbg.box.h,
          stroke: this.collisionMsgs.some((m) => m.includes("train"))
            ? "#ef4444"
            : "#f59e0b",
          strokeWidth: 2,
          listening: false,
        }),
      );
    }
    this.barrierAabbs().forEach((b) => {
      dbg.add(
        new Konva.Rect({
          x: b.box.x,
          y: b.box.y,
          width: b.box.w,
          height: b.box.h,
          stroke: this.collisionMsgs.some((m) => m.includes(b.id))
            ? "#ef4444"
            : "#f97316",
          strokeWidth: 2,
          listening: false,
        }),
      );
    });
    this.pedAabbs().forEach((p) => {
      dbg.add(
        new Konva.Rect({
          x: p.box.x,
          y: p.box.y,
          width: p.box.w,
          height: p.box.h,
          stroke: this.collisionMsgs.some((m) => m.includes(p.id))
            ? "#ef4444"
            : "#34d399",
          strokeWidth: 1.5,
          listening: false,
        }),
      );
    });
    this.bikeAabbs().forEach((bk) => {
      dbg.add(
        new Konva.Rect({
          x: bk.box.x,
          y: bk.box.y,
          width: bk.box.w,
          height: bk.box.h,
          stroke: this.collisionMsgs.some((m) => m.includes(bk.id))
            ? "#ef4444"
            : "#a3e635",
          strokeWidth: 1.5,
          listening: false,
        }),
      );
    });
    this.vehicles.forEach((v) => {
      const s = v.path.sample(Math.min(1, v.progress));
      const box = aabbFromCenter(
        s.x,
        s.y,
        v.isBus ? 18 : 16,
        v.isBus ? 40 : 30,
        s.angle - Math.PI / 2,
      );
      dbg.add(
        new Konva.Rect({
          x: box.x,
          y: box.y,
          width: box.w,
          height: box.h,
          stroke: this.collisionMsgs.some((m) => m.includes(v.id))
            ? "#ef4444"
            : "#38bdf8",
          strokeWidth: 1.5,
          listening: false,
        }),
      );
      const stop = v.path.sample(v.stopProgress);
      dbg.add(
        new Konva.Circle({
          x: stop.x,
          y: stop.y,
          radius: 4,
          fill: "#fbbf24",
          listening: false,
        }),
      );
      const pts: number[] = [];
      for (let t = 0; t <= 1.001; t += 0.02) {
        const p = v.path.sample(t);
        pts.push(p.x, p.y);
      }
      dbg.add(
        new Konva.Line({
          points: pts,
          stroke: "rgba(56,189,248,0.45)",
          strokeWidth: 1.5,
          listening: false,
        }),
      );
    });
    dbg.batchDraw();
  }

  getStuckVehicles(minSec = 4) {
    return this.vehicles
      .filter((v) => (v.stallTimer ?? 0) >= minSec && v.progress < 1)
      .map((v) => {
        const p = v.path.sample(Math.min(1, v.progress));
        return {
          id: v.id,
          entry: v.entry,
          exit: v.exit,
          progress: Number(v.progress.toFixed(3)),
          stopProgress: Number(v.stopProgress.toFixed(3)),
          stallSec: Number((v.stallTimer ?? 0).toFixed(1)),
          reason: v.lastBlockReason || "",
          x: Math.round(p.x),
          y: Math.round(p.y),
        };
      });
  }

  private buildHud(): SimHud {
    const st = this.dfa?.states?.[this.stateIndex];
    const chips: SimHud["chips"] = [];
    if (st?.outputs) {
      const roleOf = (name: string) => {
        const lk = name.toLowerCase();
        if (lk.includes("polnoc")) return "NORTH";
        if (lk.includes("poludnie")) return "SOUTH";
        if (lk.includes("zachod")) return "WEST";
        if (lk.includes("wschod")) return "EAST";
        if (lk.includes("piesi_we") || lk.includes("piesi_ew"))
          return "PEDESTRIAN_WE";
        if (lk.includes("piesi_ns") || lk.includes("piesi_sn"))
          return "PEDESTRIAN_NS";
        if (lk.includes("pies")) return "PEDESTRIAN";
        if (lk.includes("rower") || lk.includes("bike")) return "BIKE";
        if (lk.includes("_we")) return "TRAM_WE";
        if (lk.includes("_ns")) return "TRAM_NS";
        return "";
      };
      // Stała kolejność: wloty → piesi → tramwaje
      const order = (name: string) => {
        const r = roleOf(name);
        const rank: Record<string, number> = {
          WEST: 1,
          EAST: 2,
          SOUTH: 3,
          NORTH: 4,
          PEDESTRIAN: 5,
          PEDESTRIAN_WE: 5,
          PEDESTRIAN_NS: 6,
          TRAM_WE: 7,
          TRAM_NS: 8,
        };
        return rank[r] ?? 50;
      };
      Object.entries(st.outputs)
        .sort((a, b) => order(a[0]) - order(b[0]))
        .forEach(([name, sig]) => {
          const effSig = this.nightMode ? "YELLOW_FLASHING" : sig;
          const roleGuess = roleOf(name);
          const countdown =
            !this.nightMode && roleGuess
              ? signalCountdownSec(
                  this.dfa,
                  this.stateIndex,
                  this.stateRemaining,
                  roleGuess,
                )
              : undefined;
          chips.push({
            name,
            label: labelForSignal(effSig),
            cls: chipClass(effSig),
            countdown: countdown && countdown > 0.05 ? countdown : undefined,
          });
        });
    }
    // PKP — nie ma w DFA, stan z rogatek / pociągu (tylko na rondzie)
    if (this.layout.kind !== "crossroads") {
      chips.push({
        name: "PKP_Przejazd",
        label: this.nightMode ? "WYŁ." : this.railHudStop ? "CZERW." : "ZIEL.",
        cls: this.nightMode ? "off" : this.railHudStop ? "red" : "green",
        countdown:
          !this.nightMode && this.railHudCountdown > 0.05
            ? this.railHudCountdown
            : undefined,
      });
    }
    const throughput =
      this.simTimeSec > 1
        ? ((this.completedVehicles / this.simTimeSec) * 60).toFixed(1)
        : "0.0";
    const avgWait =
      this.completedVehicles > 0
        ? (this.totalWaitSec / this.completedVehicles).toFixed(1)
        : this.vehicles.length > 0
          ? (this.totalWaitSec / this.vehicles.length).toFixed(1)
          : "0.0";
    return {
      stateId: this.nightMode ? "NOC" : st?.id || `q${this.stateIndex}`,
      stepLabel: this.nightMode
        ? "Żółte migające"
        : `${this.stateIndex + 1} / ${this.dfa?.states.length || 0}`,
      timeLeft: this.nightMode
        ? "∞"
        : `${Math.max(0, this.stateRemaining).toFixed(1)} s`,
      cycles: String(this.cycles),
      progress: this.nightMode
        ? 0
        : this.stateTotal > 0
          ? 1 - this.stateRemaining / this.stateTotal
          : 0,
      chips,
      collisions: this.collisionMsgs,
      stateIndex: this.stateIndex,
      stateRemainingSec: Math.max(0, this.stateRemaining),
      simTimeSec: this.simTimeSec,
      metrics: {
        completed: this.completedVehicles,
        throughputPerMin: throughput,
        avgWaitSec: `${avgWait} s`,
        queued: this.queuedVehicles,
      },
    };
  }
}
