import assert from "node:assert/strict";
import {
  isSignalFlashingYellow,
  isSignalOff,
  isSignalUncontrolled,
  isSignalYellow,
  isSignalGreen,
  signalCountdownSec,
  labelForSignal,
  chipClass,
  type DfaModel,
} from "../src/sim/signals";

assert.equal(isSignalFlashingYellow("YELLOW_FLASHING"), true);
assert.equal(isSignalFlashingYellow("ZOLTE_MIGAJACE"), true);
assert.equal(isSignalFlashingYellow("YELLOW"), false);

assert.equal(isSignalOff("OFF"), true);
assert.equal(isSignalOff("WYLACZONE"), true);
assert.equal(isSignalOff("RED"), false);

assert.equal(isSignalUncontrolled("YELLOW_FLASHING"), true);
assert.equal(isSignalUncontrolled("OFF"), true);
assert.equal(isSignalUncontrolled("RED"), false);
assert.equal(isSignalUncontrolled("GREEN"), false);

// YELLOW_FLASHING must not be misclassified as solid YELLOW
assert.equal(isSignalYellow("YELLOW_FLASHING"), false);
assert.equal(isSignalYellow("YELLOW"), true);
assert.equal(isSignalGreen("YELLOW_FLASHING"), false);

assert.equal(labelForSignal("YELLOW_FLASHING"), "ŻÓŁ.MIG");
assert.equal(labelForSignal("OFF"), "WYŁ.");
assert.equal(chipClass("YELLOW_FLASHING"), "yellow");
assert.equal(chipClass("OFF"), "off");

const nightDfa: DfaModel = {
  name: "NightTest",
  states: [
    {
      duration_ms: 10000,
      outputs: { Wlot_Zachod: "YELLOW_FLASHING", Piesi: "OFF" },
    },
    {
      duration_ms: 10000,
      outputs: { Wlot_Zachod: "YELLOW_FLASHING", Piesi: "OFF" },
    },
  ],
};
assert.equal(signalCountdownSec(nightDfa, 0, 5.0, "WEST"), 0);
assert.equal(signalCountdownSec(nightDfa, 0, 5.0, "PEDESTRIAN"), 0);

console.log("testSignals.ts: ALL ASSERTIONS PASSED");
