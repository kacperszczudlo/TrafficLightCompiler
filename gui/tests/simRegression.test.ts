import fs from "node:fs";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SimRuntime, type TrafficProfile } from "../src/sim/SimRuntime";
import { AUTORSKIE } from "../src/sim/layouts/autorskieRondo";
import { DWUFAZOWE } from "../src/sim/layouts/skrzyzowanieDwufazowe";
import type { DfaModel } from "../src/sim/signals";
import { makeMockStageApp } from "./mockStage";

const dfasPath = process.env.SIM_DFAS_PATH;
if (!dfasPath) {
  throw new Error("SIM_DFAS_PATH environment variable is required");
}
const dfas = JSON.parse(fs.readFileSync(dfasPath, "utf-8")) as {
  rondo: DfaModel;
  dwu: DfaModel;
};

describe("SimRuntime regression suite", () => {
  it("HUD shows numeric countdown (not dot) for Rowery_Przejazdy in day mode and clears it in night mode", () => {
    const sim = new SimRuntime(makeMockStageApp(AUTORSKIE));
    sim.setDfa(dfas.rondo);
    sim.setRunning(true);
    sim.tick(1 / 30);

    const dayHud = sim.getHud();
    const bikeChip = dayHud.chips.find((c) => c.name === "Rowery_Przejazdy");
    assert.ok(bikeChip, "Rowery_Przejazdy chip should be present in HUD");
    assert.ok(
      bikeChip.countdown != null && bikeChip.countdown > 0,
      `Expected Rowery_Przejazdy countdown > 0 in day mode, got ${bikeChip.countdown}`,
    );

    sim.setNightMode(true);
    const nightHud = sim.getHud();
    const nightBikeChip = nightHud.chips.find(
      (c) => c.name === "Rowery_Przejazdy",
    );
    assert.ok(
      nightBikeChip,
      "Rowery_Przejazdy chip should exist in night mode",
    );
    assert.equal(
      nightBikeChip.countdown,
      undefined,
      "Night mode should not show countdown",
    );
  });

  it("never snaps vehicles backwards at stop line on yellow/red across full cycle sweep (wL-rush_morning regression)", () => {
    const dt = 0.04;
    const speed = 4;
    for (let preSec = 0; preSec <= 75; preSec += 2) {
      const sim = new SimRuntime(makeMockStageApp(AUTORSKIE));
      sim.setDfa(dfas.rondo);
      sim.setSpeed(speed);
      sim.setRunning(true);
      for (let t = 0; t < preSec; t += dt * speed) {
        sim.tick(dt);
      }
      sim.setTrafficProfile("rush_morning");
      for (let t = 0; t < 80; t += dt * speed) {
        sim.tick(dt);
        const hud = sim.getHud();
        assert.equal(
          hud.collisions.length,
          0,
          `Collision at preSec=${preSec}, t=${t.toFixed(2)}, state=${hud.stateId}: ${hud.collisions.join(", ")}`,
        );
      }
    }
  });

  it("keeps PKP barriers open until tram clears full barrier span at 60fps (tram-EW × barrier-E regression)", () => {
    const sim = new SimRuntime(makeMockStageApp(AUTORSKIE));
    sim.setDfa(dfas.rondo);
    sim.setTrafficProfile("rush_morning");
    sim.setSpeed(1);
    sim.setRunning(true);

    const dt = 1 / 60;
    for (let t = 0; t < 600; t += dt) {
      sim.tick(dt);
      const hud = sim.getHud();
      assert.equal(
        hud.collisions.length,
        0,
        `Collision at t=${t.toFixed(2)}s (${hud.stateId}): ${hud.collisions.join(", ")}`,
      );
    }
  });

  it("handles mid-run traffic profile and night-mode transitions without collisions on both maps", () => {
    const profiles: TrafficProfile[] = [
      "normal",
      "heavy",
      "rush_morning",
      "rush_evening",
    ];
    for (const [name, layout, dfa] of [
      ["rondo_autorskie", AUTORSKIE, dfas.rondo],
      ["skrzyzowanie_dwufazowe", DWUFAZOWE, dfas.dwu],
    ] as const) {
      const sim = new SimRuntime(makeMockStageApp(layout));
      sim.setDfa(dfa);
      sim.setSpeed(4);
      sim.setRunning(true);

      const dt = 1 / 30;
      for (let i = 0; i < profiles.length; i++) {
        sim.setTrafficProfile(profiles[i]);
        sim.setNightMode(i % 2 === 1);
        for (let t = 0; t < 45; t += dt * 4) {
          sim.tick(dt);
          const hud = sim.getHud();
          assert.equal(
            hud.collisions.length,
            0,
            `${name} collided during profile=${profiles[i]} night=${i % 2 === 1}: ${hud.collisions.join(", ")}`,
          );
        }
      }
    }
  });

  it("produces an actual board collision when unsafeMode is enabled for conflicting green phases", () => {
    const conflictCarsDfa: DfaModel = structuredClone(dfas.rondo);
    conflictCarsDfa.states[0].outputs.Wlot_Polnoc = "GREEN";

    const simCars = new SimRuntime(makeMockStageApp(AUTORSKIE));
    simCars.setUnsafeMode(true);
    simCars.setDfa(conflictCarsDfa);
    simCars.setRunning(true);

    let carCollided = false;
    const dt = 1 / 30;
    for (let t = 0; t < 75; t += dt) {
      simCars.tick(dt);
      const hud = simCars.getHud();
      if (hud.collisions.length > 0) {
        carCollided = true;
        break;
      }
    }
    assert.ok(
      carCollided,
      "Expected cars from Wlot_Zachod and Wlot_Polnoc to collide in unsafeMode",
    );
    assert.equal(
      simCars.isRunning(),
      false,
      "Simulation should pause when collision occurs",
    );

    const conflictTramsDfa: DfaModel = structuredClone(dfas.rondo);
    conflictTramsDfa.states[0].outputs.Tramwaj_Linia_NS = "TRAM_GO";

    const simTrams = new SimRuntime(makeMockStageApp(AUTORSKIE));
    simTrams.setUnsafeMode(true);
    simTrams.setDfa(conflictTramsDfa);
    simTrams.setRunning(true);

    let tramCollided = false;
    for (let t = 0; t < 75; t += dt) {
      simTrams.tick(dt);
      const hud = simTrams.getHud();
      if (hud.collisions.length > 0) {
        tramCollided = true;
        break;
      }
    }
    assert.ok(
      tramCollided,
      "Expected conflicting trams or vehicles to collide in unsafeMode",
    );
  });
});
