import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { Worker } from "node:worker_threads";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const esbuild = require("esbuild");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const guiDir = path.resolve(__dirname, "..");
const repoDir = path.resolve(guiDir, "..");

function findPython() {
  const venvWin = path.join(repoDir, ".venv", "Scripts", "python.exe");
  if (fs.existsSync(venvWin)) return venvWin;
  const venvUnix = path.join(repoDir, ".venv", "bin", "python");
  if (fs.existsSync(venvUnix)) return venvUnix;
  return process.platform === "win32" ? "python" : "python3";
}

function compileDfas(outPath) {
  const py = findPython();
  const code = [
    "import json, sys",
    "from compiler import compile_source_string",
    "r = compile_source_string(open('examples/rondo_autorskie.traffic', encoding='utf-8').read())",
    "d = compile_source_string(open('examples/skrzyzowanie_dwufazowe.traffic', encoding='utf-8').read())",
    "assert r['valid'] and d['valid'], (r.get('error_message'), d.get('error_message'))",
    "open(sys.argv[1], 'w', encoding='utf-8').write(json.dumps({'rondo': r['dfa'], 'dwu': d['dfa']}))",
  ].join("; ");
  execFileSync(py, ["-c", code, outPath], { cwd: repoDir, stdio: "inherit" });
}

function runWorker(workerFile, workerData) {
  return new Promise((resolve, reject) => {
    const w = new Worker(workerFile, { workerData });
    w.on("message", resolve);
    w.on("error", reject);
    w.on("exit", (code) => {
      if (code !== 0) reject(new Error(`Worker exited with code ${code}`));
    });
  });
}

async function runPool(items, concurrency, fn) {
  const results = new Array(items.length);
  let nextIdx = 0;
  const runners = Array.from(
    { length: Math.min(concurrency, items.length) },
    async () => {
      while (nextIdx < items.length) {
        const idx = nextIdx++;
        results[idx] = await fn(items[idx], idx);
      }
    },
  );
  await Promise.all(runners);
  return results;
}

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tlc-sim-tests-"));

try {
  const t0 = Date.now();
  const dfasPath = path.join(tmpDir, "dfas.json");
  const canvasStubPath = path.join(tmpDir, "canvas-stub.cjs");
  const regBundlePath = path.join(tmpDir, "simRegression.test.cjs");
  const workerBundlePath = path.join(tmpDir, "simMatrixWorker.cjs");

  console.log("[1/3] Compiling .traffic examples to DFA...");
  compileDfas(dfasPath);
  const dfas = JSON.parse(fs.readFileSync(dfasPath, "utf-8"));

  fs.writeFileSync(
    canvasStubPath,
    `module.exports = {
  createCanvas: (w = 300, h = 150) => ({
    width: w, height: h, style: {},
    getContext: () => ({
      save() {}, restore() {}, scale() {}, translate() {}, rotate() {},
      beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {},
      rect() {}, fill() {}, stroke() {}, clearRect() {}, fillRect() {},
      strokeRect() {}, measureText: () => ({ width: 0 }), fillText() {},
      strokeText() {}, setLineDash() {}, drawImage() {}, transform() {}, setTransform() {},
    }),
    toDataURL: () => "",
  }),
};
`,
  );

  const commonBuild = {
    bundle: true,
    platform: "node",
    format: "cjs",
    alias: { canvas: canvasStubPath },
    logLevel: "silent",
  };

  await Promise.all([
    esbuild.build({
      ...commonBuild,
      entryPoints: [path.join(guiDir, "tests", "simRegression.test.ts")],
      outfile: regBundlePath,
    }),
    esbuild.build({
      ...commonBuild,
      entryPoints: [path.join(guiDir, "tests", "simMatrixWorker.ts")],
      outfile: workerBundlePath,
    }),
  ]);

  console.log("[2/3] Running targeted regression tests...");
  const regRes = spawnSync(process.execPath, ["--test", regBundlePath], {
    env: { ...process.env, SIM_DFAS_PATH: dfasPath },
    stdio: "inherit",
  });
  if (regRes.status !== 0) {
    process.exitCode = regRes.status || 1;
    throw new Error("Regression test suite failed");
  }

  const maps = [
    { name: "rondo_autorskie", dfa: dfas.rondo },
    { name: "skrzyzowanie_dwufazowe", dfa: dfas.dwu },
  ];
  const speeds = [0.5, 1, 2, 4];
  const profiles = ["normal", "heavy", "rush_morning", "rush_evening"];
  const modes = [
    { label: "Dzień", night: false },
    { label: "Nocny", night: true },
  ];

  const tasks = [];
  for (const m of maps) {
    for (const mode of modes) {
      for (const profile of profiles) {
        for (const speed of speeds) {
          tasks.push({
            mapName: m.name,
            dfa: m.dfa,
            night: mode.night,
            profile,
            speed,
          });
        }
      }
    }
  }

  const workers = Math.max(1, Math.min(os.cpus().length, 16));
  console.log(
    `[3/3] Running ${tasks.length}-scenario 10-cycle matrix (${workers} workers)...`,
  );

  let passed = 0;
  let failed = 0;
  const results = await runPool(tasks, workers, async (task) => {
    const res = await runWorker(workerBundlePath, task);
    if (res.ok) {
      passed++;
    } else {
      failed++;
      console.error(
        `  FAIL [${res.mapName} | ${res.night ? "Nocny" : "Dzień"} | ${res.profile} | ${res.speed}x] cycles=${res.cycles} completed=${res.completed} collision=${res.collision}@${res.collisionAtSec}s stuck=${res.stuck120s.join(",")}`,
      );
    }
    return res;
  });

  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(
    `\nMatrix summary: ${passed}/${results.length} passed, ${failed} failed in ${elapsed}s`,
  );
  if (failed > 0) {
    process.exitCode = 1;
  }
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
