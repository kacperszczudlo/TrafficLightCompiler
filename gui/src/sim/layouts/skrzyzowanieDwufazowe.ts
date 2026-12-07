import type { RoundaboutLayout, SignalSpec } from "./types";

const W = 1000;
const H = 750;
const CX = 500;
const CY = 375;
const BOX = 98;
const HW = 94;
const STOP = 50;
const ZEBRA = 24;

function buildSignals(): SignalSpec[] {
  const colInL = CX - 120; // 380
  const colInR = CX + 120; // 620
  const colOutL = CX - 180; // 320
  const colOutR = CX + 180; // 680
  const rowTop = CY - 156; // 219 — etykiety powyżej pieszych (253/265)
  const rowBot = CY + 222; // 597 — timery poniżej pieszych (485/497)

  return [
    // Wloty pojazdów (symetrycznie względem osi skrzyżowania)
    {
      id: "sigN",
      role: "NORTH",
      x: colInL,
      y: rowTop,
      kind: "vehicle",
      label: "WLOT N",
    },
    {
      id: "sigS",
      role: "SOUTH",
      x: colInR,
      y: rowBot,
      kind: "vehicle",
      label: "WLOT S",
    },
    {
      id: "sigW",
      role: "WEST",
      x: colOutL,
      y: rowBot,
      kind: "vehicle",
      label: "WLOT W",
    },
    {
      id: "sigE",
      role: "EAST",
      x: colOutR,
      y: rowTop,
      kind: "vehicle",
      label: "WLOT E",
    },

    // Piesi_WE: przejścia na ramionach N i S (równoległe do osi W–E)
    {
      id: "pedN",
      role: "PEDESTRIAN_WE",
      x: colInR,
      y: rowTop,
      kind: "pedestrian",
      label: "PIESI WE",
    },
    {
      id: "pedS",
      role: "PEDESTRIAN_WE",
      x: colInL,
      y: rowBot,
      kind: "pedestrian",
      label: "PIESI WE",
    },

    // Piesi_NS: przejścia na ramionach W i E (równoległe do osi N–S)
    {
      id: "pedW",
      role: "PEDESTRIAN_NS",
      x: colOutL,
      y: rowTop,
      kind: "pedestrian",
      label: "PIESI NS",
    },
    {
      id: "pedE",
      role: "PEDESTRIAN_NS",
      x: colOutR,
      y: rowBot,
      kind: "pedestrian",
      label: "PIESI NS",
    },

    // Sygnalizator tramwajowy STK (poza tarczą skrzyżowania — na zieleni nad wlotem W)
    {
      id: "tramWE",
      role: "TRAM_WE",
      x: CX - 245,
      y: rowTop,
      kind: "tram",
      label: "W↔E",
    },
  ];
}

/**
 * Klasyczne skrzyżowanie 4-wlotowe dla programu dwufazowego:
 * 3 pasy na wlocie (lewo, prosto, prosto/prawo), kolizyjny lewoskręt z ustąpieniem pierwszeństwa,
 * linia tramwajowa WE oraz 2 niezależne fazy piesze (Piesi_WE, Piesi_NS).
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
        { offset: -76, kind: "in", arrow: "straightRight" },
        { offset: -52, kind: "in", arrow: "straight" },
        { offset: -28, kind: "in", arrow: "left" },
        { offset: 28, kind: "out", arrow: "straight" },
        { offset: 52, kind: "out", arrow: "straight" },
        { offset: 76, kind: "out", arrow: "straight" },
      ],
    },
    {
      dir: "south",
      label: "Wlot Południe",
      halfWidth: HW,
      medianHalf: 16,
      signalRole: "SOUTH",
      lanes: [
        { offset: 28, kind: "in", arrow: "left" },
        { offset: 52, kind: "in", arrow: "straight" },
        { offset: 76, kind: "in", arrow: "straightRight" },
        { offset: -76, kind: "out", arrow: "straight" },
        { offset: -52, kind: "out", arrow: "straight" },
        { offset: -28, kind: "out", arrow: "straight" },
      ],
    },
    {
      dir: "west",
      label: "Wlot Zachód",
      halfWidth: HW,
      medianHalf: 16,
      signalRole: "WEST",
      lanes: [
        { offset: 28, kind: "in", arrow: "left" },
        { offset: 52, kind: "in", arrow: "straight" },
        { offset: 76, kind: "in", arrow: "straightRight" },
        { offset: -76, kind: "out", arrow: "straight" },
        { offset: -52, kind: "out", arrow: "straight" },
        { offset: -28, kind: "out", arrow: "straight" },
      ],
    },
    {
      dir: "east",
      label: "Wlot Wschód",
      halfWidth: HW,
      medianHalf: 16,
      signalRole: "EAST",
      lanes: [
        { offset: -76, kind: "in", arrow: "straightRight" },
        { offset: -52, kind: "in", arrow: "straight" },
        { offset: -28, kind: "in", arrow: "left" },
        { offset: 28, kind: "out", arrow: "straight" },
        { offset: 52, kind: "out", arrow: "straight" },
        { offset: 76, kind: "out", arrow: "straight" },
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
    // Faza I: Oś W–E (lewo, prosto, prosto/prawo)
    {
      id: "wL",
      color: "#a78bfa",
      role: "WEST",
      entry: "west",
      exit: "north",
      ringR: 0,
      laneOffset: 28,
      speed: 90,
      spawnDelay: 0.7,
    },
    {
      id: "wS",
      color: "#fb7185",
      role: "WEST",
      entry: "west",
      exit: "east",
      ringR: 0,
      laneOffset: 52,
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
      laneOffset: 76,
      speed: 95,
      spawnDelay: 0.35,
    },
    {
      id: "eL",
      color: "#38bdf8",
      role: "EAST",
      entry: "east",
      exit: "south",
      ringR: 0,
      laneOffset: 28,
      speed: 90,
      spawnDelay: 0.7,
    },
    {
      id: "eS",
      color: "#ec4899",
      role: "EAST",
      entry: "east",
      exit: "west",
      ringR: 0,
      laneOffset: 52,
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
      laneOffset: 76,
      speed: 95,
      spawnDelay: 0.35,
    },
    // Faza II: Oś N–S (lewo, prosto, prosto/prawo)
    {
      id: "nL",
      color: "#60a5fa",
      role: "NORTH",
      entry: "north",
      exit: "east",
      ringR: 0,
      laneOffset: 28,
      speed: 90,
      spawnDelay: 0.7,
    },
    {
      id: "nS",
      color: "#2dd4bf",
      role: "NORTH",
      entry: "north",
      exit: "south",
      ringR: 0,
      laneOffset: 52,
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
      laneOffset: 76,
      speed: 95,
      spawnDelay: 0.35,
    },
    {
      id: "sL",
      color: "#c084fc",
      role: "SOUTH",
      entry: "south",
      exit: "west",
      ringR: 0,
      laneOffset: 28,
      speed: 90,
      spawnDelay: 0.7,
    },
    {
      id: "sS",
      color: "#0ea5e9",
      role: "SOUTH",
      entry: "south",
      exit: "north",
      ringR: 0,
      laneOffset: 52,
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
      laneOffset: 76,
      speed: 95,
      spawnDelay: 0.35,
    },
  ],
  pedestrians: [
    { id: "pN", zebra: "north", fromStart: true },
    { id: "pS", zebra: "south", fromStart: true },
    { id: "pW", zebra: "west", fromStart: true },
    { id: "pE", zebra: "east", fromStart: true },
  ],
};
