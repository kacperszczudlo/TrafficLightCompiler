import Konva from "konva";
import type { RoundaboutLayout } from "./layouts/types";
import { RAIL_X, RAIL_STOP } from "./layouts/autorskieRondo";
import {
  buildArmLaneDashes,
  buildRingLaneLines,
  buildStopLine,
  buildYieldLine,
  buildZebra,
  placeArmArrows,
  ASPHALT,
} from "./components/markings";
import { createSignalNode, type SignalNode } from "./components/signals";

export interface StageLayers {
  grass: Konva.Layer;
  asphalt: Konva.Layer;
  tracks: Konva.Layer;
  markings: Konva.Layer;
  heatmap: Konva.Layer;
  signals: Konva.Layer;
  actors: Konva.Layer;
  debug: Konva.Layer;
}

export class StageApp {
  readonly stage: Konva.Stage;
  readonly layers: StageLayers;
  readonly signalNodes = new Map<string, SignalNode>();
  layout: RoundaboutLayout;

  constructor(container: HTMLDivElement, layout: RoundaboutLayout) {
    this.layout = layout;
    this.stage = new Konva.Stage({
      container,
      width: layout.width,
      height: layout.height,
    });
    this.layers = {
      grass: new Konva.Layer({ name: "grass" }),
      asphalt: new Konva.Layer({ name: "asphalt" }),
      tracks: new Konva.Layer({ name: "tracks" }),
      markings: new Konva.Layer({ name: "markings" }),
      heatmap: new Konva.Layer({
        name: "heatmap",
        visible: false,
        listening: false,
      }),
      signals: new Konva.Layer({ name: "signals" }),
      actors: new Konva.Layer({ name: "actors" }),
      debug: new Konva.Layer({ name: "debug", visible: false }),
    };
    Object.values(this.layers).forEach((l) => this.stage.add(l));
    this.rebuildStatic();
    this.fitToParent(container);
  }

  fitToParent(container: HTMLDivElement) {
    const resize = () => {
      const rect = container.getBoundingClientRect();
      if (rect.width < 40 || rect.height < 40) return;
      // Stage = cały panel; layout contain + wyśrodkowany (bleed ramion sięga krawędzi).
      const scale = Math.min(
        rect.width / this.layout.width,
        rect.height / this.layout.height,
      );
      this.stage.width(rect.width);
      this.stage.height(rect.height);
      this.stage.scale({ x: scale, y: scale });
      this.stage.position({
        x: (rect.width - this.layout.width * scale) / 2,
        y: (rect.height - this.layout.height * scale) / 2,
      });
      this.stage.batchDraw();
    };
    resize();
    requestAnimationFrame(resize);
    window.addEventListener("resize", resize);
    if (typeof ResizeObserver !== "undefined") {
      new ResizeObserver(resize).observe(container);
    }
  }

  setLayout(layout: RoundaboutLayout) {
    if (this.layout.id === layout.id) return;
    this.layout = layout;
    this.rebuildStatic();
  }

  setDebug(enabled: boolean) {
    this.layers.debug.visible(enabled);
    this.layers.debug.batchDraw();
  }

  setHeatmap(enabled: boolean) {
    this.layers.heatmap.visible(enabled);
    this.layers.heatmap.batchDraw();
  }

  setHeatmapImage(canvas: HTMLCanvasElement | null) {
    const layer = this.layers.heatmap;
    layer.destroyChildren();
    if (canvas) {
      layer.add(
        new Konva.Image({
          x: 0,
          y: 0,
          width: this.layout.width,
          height: this.layout.height,
          image: canvas,
          listening: false,
        }),
      );
    }
    if (layer.visible()) {
      layer.batchDraw();
    }
  }

  rebuildStatic() {
    const L = this.layout;
    const { cx, cy } = L;
    Object.values(this.layers).forEach((layer) => {
      if (
        layer !== this.layers.actors &&
        layer !== this.layers.debug &&
        layer !== this.layers.heatmap
      ) {
        layer.destroyChildren();
      }
    });
    this.signalNodes.clear();

    // Bleed: prostokątne ramiona wychodzą poza layout → sięgają krawędzi panelu.
    const BLEED = 900;
    this.layers.grass.add(
      new Konva.Rect({
        x: -BLEED,
        y: -BLEED,
        width: L.width + BLEED * 2,
        height: L.height + BLEED * 2,
        fill: "#131b15",
        listening: false,
      }),
    );

    // Prostokątny krzyż + koło (bez trapezów) — ciągły asfalt na styku.
    const asphaltG = new Konva.Group({ listening: false });
    const hw0 = L.arms[0]?.halfWidth ?? 90;
    asphaltG.add(
      new Konva.Rect({
        x: cx - hw0,
        y: -BLEED,
        width: hw0 * 2,
        height: L.height + BLEED * 2,
        fill: ASPHALT,
        listening: false,
      }),
    );
    asphaltG.add(
      new Konva.Rect({
        x: -BLEED,
        y: cy - hw0,
        width: L.width + BLEED * 2,
        height: hw0 * 2,
        fill: ASPHALT,
        listening: false,
      }),
    );
    const isCrossroads = L.kind === "crossroads";
    if (!isCrossroads) {
      asphaltG.add(
        new Konva.Circle({
          x: cx,
          y: cy,
          radius: L.ringOuter,
          fill: ASPHALT,
          listening: false,
        }),
      );
      // Clover: obetnij zielenią zewnętrzne narożniki krzyża (poza pierścieniem)
      const pad = L.cloverPad;
      (
        [
          [cx - L.ringOuter, cy - L.ringOuter],
          [cx + L.ringOuter, cy - L.ringOuter],
          [cx - L.ringOuter, cy + L.ringOuter],
          [cx + L.ringOuter, cy + L.ringOuter],
        ] as [number, number][]
      ).forEach(([px, py], i) => {
        const qx = i % 2 === 0 ? -1 : 1;
        const qy = i < 2 ? -1 : 1;
        asphaltG.add(
          new Konva.Arc({
            x: px,
            y: py,
            innerRadius: 0,
            outerRadius: pad,
            angle: 90,
            rotation:
              qx < 0 && qy < 0
                ? 180
                : qx > 0 && qy < 0
                  ? 270
                  : qx < 0 && qy > 0
                    ? 90
                    : 0,
            fill: "#131b15",
            listening: false,
          }),
        );
      });
      // Island
      asphaltG.add(
        new Konva.Circle({
          x: cx,
          y: cy,
          radius: L.islandR,
          fill: "#1a271f",
          stroke: "#2e4334",
          strokeWidth: 2,
        }),
      );
      // Wyspy rozdzielające wlot/wylot — dłuższe, żeby rondo wyglądało na podzielone (jak schemat)
      L.arms.forEach((arm) => {
        const base = arm.medianHalf + 2;
        const tipIn = 22;
        const tipOut = 48;
        const pts: number[] = [];
        if (arm.dir === "north") {
          pts.push(
            cx - base,
            cy - L.ringOuter - tipOut,
            cx + base,
            cy - L.ringOuter - tipOut,
            cx + base * 0.35,
            cy - L.ringOuter + tipIn,
            cx - base * 0.35,
            cy - L.ringOuter + tipIn,
          );
        } else if (arm.dir === "south") {
          pts.push(
            cx - base,
            cy + L.ringOuter + tipOut,
            cx + base,
            cy + L.ringOuter + tipOut,
            cx + base * 0.35,
            cy + L.ringOuter - tipIn,
            cx - base * 0.35,
            cy + L.ringOuter - tipIn,
          );
        } else if (arm.dir === "west") {
          pts.push(
            cx - L.ringOuter - tipOut,
            cy - base,
            cx - L.ringOuter - tipOut,
            cy + base,
            cx - L.ringOuter + tipIn,
            cy + base * 0.35,
            cx - L.ringOuter + tipIn,
            cy - base * 0.35,
          );
        } else {
          pts.push(
            cx + L.ringOuter + tipOut,
            cy - base,
            cx + L.ringOuter + tipOut,
            cy + base,
            cx + L.ringOuter - tipIn,
            cy + base * 0.35,
            cx + L.ringOuter - tipIn,
            cy - base * 0.35,
          );
        }
        asphaltG.add(
          new Konva.Line({
            points: pts,
            closed: true,
            fill: "#1a271f",
            stroke: "#2e4334",
            strokeWidth: 1.5,
          }),
        );
      });
    }
    this.layers.asphalt.add(asphaltG);

    const TB = 900;
    if (!isCrossroads) {
      // Przejazd kolejowy (lewa strona) — tory N–S
      const railX = 72;
      [-6, 6].forEach((o) => {
        this.layers.tracks.add(
          new Konva.Line({
            points: [railX + o, -TB, railX + o, L.height + TB],
            stroke: "#374151",
            strokeWidth: 3,
            listening: false,
          }),
        );
      });
      for (let y = -TB; y < L.height + TB; y += 28) {
        this.layers.tracks.add(
          new Konva.Line({
            points: [railX - 14, y, railX + 14, y],
            stroke: "#4b5563",
            strokeWidth: 2,
            listening: false,
          }),
        );
      }
    }

    // Tracks tramwajowe (też z bleedem — widać do krawędzi panelu)
    L.tracks.forEach((t) => {
      if (t.kind === "we" && t.y != null && t.offsets) {
        t.offsets.forEach((o) => {
          this.layers.tracks.add(
            new Konva.Line({
              points: [-TB, t.y! + o, L.width + TB, t.y! + o],
              stroke: "#212121",
              strokeWidth: 2.2,
              listening: false,
            }),
          );
        });
      } else if (t.kind === "ns" && t.x != null && t.offsets) {
        t.offsets.forEach((o) => {
          this.layers.tracks.add(
            new Konva.Line({
              points: [t.x! + o, -TB, t.x! + o, L.height + TB],
              stroke: "#212121",
              strokeWidth: 2.2,
              listening: false,
            }),
          );
        });
      } else if (
        t.kind === "arc" &&
        t.cx != null &&
        t.cy != null &&
        t.r != null &&
        t.a0 != null &&
        t.a1 != null
      ) {
        const pts: number[] = [];
        const steps = 24;
        for (let i = 0; i <= steps; i++) {
          const a = t.a0 + ((t.a1 - t.a0) * i) / steps;
          pts.push(t.cx + Math.cos(a) * t.r, t.cy + Math.sin(a) * t.r);
        }
        this.layers.tracks.add(
          new Konva.Line({
            points: pts,
            stroke: "#212121",
            strokeWidth: 2.2,
            listening: false,
          }),
        );
      }
    });

    // Markings (czerwone spirale ze schematu — tylko w debug, nie na jezdni na stałe)
    if (!isCrossroads && L.ringLanes.length > 0) {
      this.layers.markings.add(buildRingLaneLines(L));
    }
    if (!isCrossroads && L.bikeRingR) {
      const br = L.bikeRingR;
      const ao = L.bikeArmOffset ?? 103;
      const dxJoin = Math.sqrt(Math.max(1, br * br - ao * ao));
      const bayEast = L.busBays?.find((b) => b.dir === "east");
      // 8 ścieżek dojazdowych wzdłuż ramion poza krawędź planszy (prawa/lewa strona każdego ramienia)
      const feeders: number[][] = [
        // North (lewa i prawa strona ramienia N)
        [cx - ao, -BLEED, cx - ao, cy - dxJoin],
        [cx + ao, -BLEED, cx + ao, cy - dxJoin],
        // South
        [cx - ao, cy + dxJoin, cx - ao, L.height + BLEED],
        [cx + ao, cy + dxJoin, cx + ao, L.height + BLEED],
        // West
        [-BLEED, cy - ao, cx - dxJoin, cy - ao],
        [-BLEED, cy + ao, cx - dxJoin, cy + ao],
        // East (dolna strona prosto; górna omija zatokę autobusową od tyłu)
        [cx + dxJoin, cy + ao, L.width + BLEED, cy + ao],
        bayEast
          ? [
              cx + dxJoin,
              cy - ao,
              bayEast.x0 - 24,
              cy - ao,
              bayEast.x0 + 8,
              bayEast.yBay - 24,
              bayEast.x1 - 8,
              bayEast.yBay - 24,
              bayEast.x1 + 24,
              cy - ao,
              L.width + BLEED,
              cy - ao,
            ]
          : [cx + dxJoin, cy - ao, L.width + BLEED, cy - ao],
      ];
      feeders.forEach((pts) => {
        this.layers.markings.add(
          new Konva.Line({
            points: pts,
            stroke: "#2c140c",
            strokeWidth: 15,
            lineCap: "round",
            lineJoin: "round",
            listening: false,
          }),
        );
        this.layers.markings.add(
          new Konva.Line({
            points: pts,
            stroke: "#5c2818",
            strokeWidth: 12,
            lineCap: "round",
            lineJoin: "round",
            listening: false,
          }),
        );
      });
      this.layers.markings.add(
        new Konva.Circle({
          x: cx,
          y: cy,
          radius: br,
          stroke: "#2c140c",
          strokeWidth: 13,
          listening: false,
        }),
      );
      this.layers.markings.add(
        new Konva.Circle({
          x: cx,
          y: cy,
          radius: br,
          stroke: "#5c2818",
          strokeWidth: 10,
          listening: false,
        }),
      );
      const armHalf = Math.max(...L.arms.map((a) => a.halfWidth));
      const span = Math.asin(Math.min(0.95, armHalf / br));
      [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5].forEach((baseA) => {
        [br - 5.5, br + 5.5].forEach((edgeR) => {
          const pts: number[] = [];
          const steps = 12;
          for (let i = 0; i <= steps; i++) {
            const a = baseA - span + (2 * span * i) / steps;
            pts.push(cx + Math.cos(a) * edgeR, cy + Math.sin(a) * edgeR);
          }
          this.layers.markings.add(
            new Konva.Line({
              points: pts,
              stroke: "#f8fafc",
              strokeWidth: 1.5,
              dash: [7, 7],
              listening: false,
            }),
          );
        });
        // Linia zatrzymania dla rowerzystów przed wlotem (jazda CCW: od baseA + span)
        const stopA = baseA + span + 0.04;
        this.layers.markings.add(
          new Konva.Line({
            points: [
              cx + Math.cos(stopA) * (br - 5.5),
              cy + Math.sin(stopA) * (br - 5.5),
              cx + Math.cos(stopA) * (br + 5.5),
              cy + Math.sin(stopA) * (br + 5.5),
            ],
            stroke: "#f8fafc",
            strokeWidth: 2.5,
            listening: false,
          }),
        );
      });
      // Linie zatrzymania dla rowerzystów przed rogatkami przejazdu PKP (ramię W)
      [RAIL_X - RAIL_STOP - 10, RAIL_X + RAIL_STOP + 10].forEach((rx) => {
        [cy - ao, cy + ao].forEach((ry) => {
          this.layers.markings.add(
            new Konva.Line({
              points: [rx, ry - 5.5, rx, ry + 5.5],
              stroke: "#f8fafc",
              strokeWidth: 2.5,
              listening: false,
            }),
          );
        });
      });
    }
    if (L.busBays?.length) {
      L.busBays.forEach((bay) => {
        const arm = L.arms.find((a) => a.dir === bay.dir);
        const hw = arm?.halfWidth ?? 90;
        const curbY = cy - hw;
        const bayTop = bay.yBay - 12;
        const xMid0 = bay.x0 + 26;
        const xMid1 = bay.x1 - 26;
        // Zatoka autobusowa przy krawężniku
        this.layers.asphalt.add(
          new Konva.Line({
            points: [
              bay.x1,
              curbY,
              xMid1,
              bayTop,
              xMid0,
              bayTop,
              bay.x0,
              curbY,
            ],
            closed: true,
            fill: "#1e293b",
            stroke: "#475569",
            strokeWidth: 1.5,
            listening: false,
          }),
        );
        // Przerywana linia oddzielająca zatokę od pasa ruchu
        this.layers.markings.add(
          new Konva.Line({
            points: [bay.x0 + 8, curbY, bay.x1 - 8, curbY],
            stroke: "#fbbf24",
            strokeWidth: 1.5,
            dash: [8, 6],
            listening: false,
          }),
        );
        // Napis BUS na zatoce
        this.layers.markings.add(
          new Konva.Text({
            x: (bay.x0 + bay.x1) / 2 - 18,
            y: bay.yBay - 5,
            width: 36,
            text: "BUS",
            fontSize: 10,
            fontStyle: "bold",
            fill: "rgba(251, 191, 36, 0.85)",
            align: "center",
            listening: false,
          }),
        );
      });
    }
    L.arms.forEach((arm) => {
      this.layers.markings.add(buildArmLaneDashes(L, arm));
      this.layers.markings.add(placeArmArrows(L, arm));
    });
    L.zebras.forEach((z) => {
      const arm = L.arms.find((a) => a.dir === z.dir)!;
      this.layers.markings.add(buildZebra(L, z, arm));
    });
    L.stops.forEach((s) => {
      const arm = L.arms.find((a) => a.dir === s.dir)!;
      this.layers.markings.add(buildStopLine(L, s, arm));
      if (s.yieldOut > 0) {
        this.layers.markings.add(buildYieldLine(L, s, arm));
      }
    });

    // Signals
    L.signals.forEach((spec) => {
      const node = createSignalNode(spec) as SignalNode;
      node.setSignalState("CZERWONE");
      this.signalNodes.set(spec.id, node);
      this.layers.signals.add(node);
    });

    this.layers.grass.batchDraw();
    this.layers.asphalt.batchDraw();
    this.layers.tracks.batchDraw();
    this.layers.markings.batchDraw();
    this.layers.signals.batchDraw();
  }

  clearActors() {
    this.layers.actors.destroyChildren();
    this.layers.actors.batchDraw();
  }

  clearDebug() {
    this.layers.debug.destroyChildren();
    this.layers.debug.batchDraw();
  }
}
