import Konva from "konva";
import type { RoundaboutLayout } from "../src/sim/layouts/types";
import type { StageApp } from "../src/sim/StageApp";

export function makeMockStageApp(layout: RoundaboutLayout): StageApp {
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
