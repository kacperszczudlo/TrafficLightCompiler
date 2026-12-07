import type { RoundaboutLayout, SignalSpec } from "./types";

const W = 1000;
const H = 750;
const CX = 500;
const CY = 375;
const BOX = 96;
const HW = 82;
const STOP = 50;
const ZEBRA = 24;
const GAP = 32;
const HEAD = 74;

function buildSignals(): SignalSpec[] {
  const stopN = CY - BOX - STOP;
  const stopS = CY + BOX + STOP;
  const stopE = CX + BOX + STOP;
  const zebraN = CY - BOX - ZEBRA;
  const zebraE = CX + BOX + ZEBRA;
  const armN = CY - HW;
  const armS = CY + HW;
  const armW = CX - HW;
  const armE = CX + HW;
  const southClear = (edge: number) => edge + GAP + HEAD;
  const northClear = (edge: number) => edge - GAP;

  return [
    {
      id: "sigN",
      role: "NORTH",
      x: armW - GAP,
      y: stopN,
      kind: "vehicle",
      label: "WLOT N",
    },
    {
      id: "sigS",
      role: "SOUTH",
      x: armE + GAP,
      y: stopS,
      kind: "vehicle",
      label: "WLOT S",
    },
    {
      id: "sigW",
      role: "WEST",
      x: 340,
      y: 565,
      kind: "vehicle",
      label: "WLOT W",
    },
    {
      id: "sigE",
      role: "EAST",
      x: stopE,
      y: northClear(armN),
      kind: "vehicle",
      label: "WLOT E",
    },
    // Piesi_WE: przejścia na ramionach N i S (równoległe do osi W–E)
    {
      id: "pedN",
      role: "PEDESTRIAN_WE",
      x: armE + GAP,
      y: northClear(zebraN),
      kind: "pedestrian",
      label: "PIESI WE",
    },
    {
      id: "pedS",
      role: "PEDESTRIAN_WE",
      x: 395,
      y: 512,
      kind: "pedestrian",
      label: "PIESI WE",
    },
    // Piesi_NS: przejścia na ramionach W i E (równoległe do osi N–S)
    {
      id: "pedW",
      role: "PEDESTRIAN_NS",
      x: 330,
      y: northClear(armN),
      kind: "pedestrian",
      label: "PIESI NS",
    },
    {
      id: "pedE",
      role: "PEDESTRIAN_NS",
      x: zebraE + GAP,
      y: southClear(armS),
      kind: "pedestrian",
      label: "PIESI NS",
    },
    // Sygnalizator tramwajowy STK (poza tarczą skrzyżowania — na zieleni nad wlotem W)
    {
      id: "tramWE",
      role: "TRAM_WE",
      x: 255,
      y: 245,
      kind: "tram",
      label: "W↔E",
    },
  ];
}

/**
 * Klasyczne skrzyżowanie 4-wlotowe dla programu dwufazowego z linią tramwajową WE (bez wyspy ronda, torów NS i PKP).
 */
export const DWUFAZOWE: RoundaboutLayout = {
  id: "dwufazowe",
  name: "Skrzyżowanie Dwufazowe",
  kind: "crossroads",
  width: W,
  height: H,
  cx: CX,
  cy: CY,
  ringOuter: BOX,
  ringLanes: [],
  islandR: 0,
  cloverPad: 24,
  arms: [
    {
      dir: "north",
      label: "Wlot Północ",
      halfWidth: HW,
      medianHalf: 16,
      signalRole: "NORTH",
      lanes: [
        { offset: -62, kind: "in", arrow: "straightRight" },
        { offset: -36, kind: "in", arrow: "straight" },
        { offset: 36, kind: "out", arrow: "straight" },
        { offset: 62, kind: "out", arrow: "straight" },
      ],
    },
    {
      dir: "south",
      label: "Wlot Południe",
      halfWidth: HW,
      medianHalf: 16,
      signalRole: "SOUTH",
      lanes: [
        { offset: 36, kind: "in", arrow: "straight" },
        { offset: 62, kind: "in", arrow: "straightRight" },
        { offset: -62, kind: "out", arrow: "straight" },
        { offset: -36, kind: "out", arrow: "straight" },
      ],
    },
    {
      dir: "west",
      label: "Wlot Zachód",
      halfWidth: HW,
      medianHalf: 16,
      signalRole: "WEST",
      lanes: [
        { offset: 36, kind: "in", arrow: "straight" },
        { offset: 62, kind: "in", arrow: "straightRight" },
        { offset: -62, kind: "out", arrow: "straight" },
        { offset: -36, kind: "out", arrow: "straight" },
      ],
    },
    {
      dir: "east",
      label: "Wlot Wschód",
      halfWidth: HW,
      medianHalf: 16,
      signalRole: "EAST",
      lanes: [
        { offset: -62, kind: "in", arrow: "straightRight" },
        { offset: -36, kind: "in", arrow: "straight" },
        { offset: 36, kind: "out", arrow: "straight" },
        { offset: 62, kind: "out", arrow: "straight" },
      ],
    },
  ],
  zebras: [
    { dir: "north", out: ZEBRA, height: 18 },
    { dir: "south", out: ZEBRA, height: 18 },
    { dir: "west", out: ZEBRA, height: 18 },
    { dir: "east", out: ZEBRA, height: 18 },
  ],
  stops: [
    { dir: "north", out: STOP, yieldOut: 0 },
    { dir: "south", out: STOP, yieldOut: 0 },
    { dir: "west", out: STOP, yieldOut: 0 },
    { dir: "east", out: STOP, yieldOut: 0 },
  ],
  signals: buildSignals(),
  tracks: [{ kind: "we", y: CY, offsets: [-14, -5, 5, 14] }],
  vehicles: [
    // Faza I: Oś W–E (prosto + skręt w prawo)
    {
      id: "wS",
      color: "#fb7185",
      role: "WEST",
      entry: "west",
      exit: "east",
      ringR: 0,
      laneOffset: 36,
      speed: 105,
      spawnDelay: 0,
    },
    {
      id: "wR",
      color: "#f59e0b",
      role: "WEST",
      entry: "west",
      exit: "south",
      ringR: 0,
      laneOffset: 62,
      speed: 95,
      spawnDelay: 0.45,
    },
    {
      id: "eS",
      color: "#ec4899",
      role: "EAST",
      entry: "east",
      exit: "west",
      ringR: 0,
      laneOffset: 36,
      speed: 105,
      spawnDelay: 0,
    },
    {
      id: "eR",
      color: "#fbbf24",
      role: "EAST",
      entry: "east",
      exit: "north",
      ringR: 0,
      laneOffset: 62,
      speed: 95,
      spawnDelay: 0.45,
    },
    // Faza II: Oś N–S (prosto + skręt w prawo)
    {
      id: "nS",
      color: "#2dd4bf",
      role: "NORTH",
      entry: "north",
      exit: "south",
      ringR: 0,
      laneOffset: 36,
      speed: 105,
      spawnDelay: 0,
    },
    {
      id: "nR",
      color: "#34d399",
      role: "NORTH",
      entry: "north",
      exit: "west",
      ringR: 0,
      laneOffset: 62,
      speed: 95,
      spawnDelay: 0.45,
    },
    {
      id: "sS",
      color: "#38bdf8",
      role: "SOUTH",
      entry: "south",
      exit: "north",
      ringR: 0,
      laneOffset: 36,
      speed: 105,
      spawnDelay: 0,
    },
    {
      id: "sR",
      color: "#f472b6",
      role: "SOUTH",
      entry: "south",
      exit: "east",
      ringR: 0,
      laneOffset: 62,
      speed: 95,
      spawnDelay: 0.45,
    },
  ],
  pedestrians: [
    { id: "pN", zebra: "north", fromStart: true },
    { id: "pS", zebra: "south", fromStart: true },
    { id: "pW", zebra: "west", fromStart: true },
    { id: "pE", zebra: "east", fromStart: true },
  ],
};
