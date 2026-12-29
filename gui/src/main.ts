import "./style.css";
import { StageApp } from "./sim/StageApp";
import { SimRuntime, type TrafficProfile } from "./sim/SimRuntime";
import { AUTORSKIE } from "./sim/layouts/autorskieRondo";
import { DWUFAZOWE } from "./sim/layouts/skrzyzowanieDwufazowe";
import { compileCode, fetchExamples } from "./api/compileClient";
import type { DfaModel } from "./sim/signals";
import {
  highlightJson,
  highlightPython,
  highlightTraffic,
} from "./ui/highlight";
import {
  formatCompilerError,
  formatRuntimeCollisions,
} from "./ui/collisionText";
import { renderMooreTable, updateActiveMooreRow } from "./ui/mooreView";

const DEFAULT_EXAMPLE = "rondo_autorskie.traffic";

// Elementy DOM
const codeEditor = document.getElementById("codeEditor") as HTMLTextAreaElement;
const codeHighlight = document.getElementById(
  "codeHighlight",
) as HTMLPreElement;
const lineNumbers = document.getElementById("lineNumbers") as HTMLDivElement;
const cursorPos = document.getElementById("cursorPos") as HTMLSpanElement;
const saveTrafficBtn = document.getElementById(
  "saveTrafficBtn",
) as HTMLButtonElement | null;
const toggleEditorExpandBtn = document.getElementById(
  "toggleEditorExpandBtn",
) as HTMLButtonElement | null;
const mooreTableContainer = document.getElementById(
  "mooreTableContainer",
) as HTMLDivElement;
const toggleInspectorExpandBtn = document.getElementById(
  "toggleInspectorExpandBtn",
) as HTMLButtonElement | null;
const paneEditor = document.querySelector(".pane-editor") as HTMLElement;
const workspaceBody = document.querySelector(".workspace-body") as HTMLElement;
const horizontalSplitter = document.getElementById(
  "horizontalSplitter",
) as HTMLDivElement | null;
const verticalSplitter = document.getElementById(
  "verticalSplitter",
) as HTMLDivElement | null;
let currentErrorLine: number | null = null;
let rawDfaJsonText = "";

const compileBtn = document.getElementById("compileBtn") as HTMLButtonElement;
const compilerStatusBadge = document.getElementById("compilerStatusBadge")!;
const currentFileName = document.getElementById("currentFileName")!;
const compilerLogsContainer = document.getElementById("compilerLogsContainer")!;
const targetCodeContainer = document.getElementById("targetCodeContainer")!;
const dfaJsonContainer = document.getElementById("dfaJsonContainer")!;
const downloadCodeBtn = document.getElementById(
  "downloadCodeBtn",
) as HTMLButtonElement;
const copyCodeBtn = document.getElementById(
  "copyCodeBtn",
) as HTMLButtonElement | null;
const copyDfaBtn = document.getElementById(
  "copyDfaBtn",
) as HTMLButtonElement | null;
const exampleSelect = document.getElementById(
  "exampleSelect",
) as HTMLSelectElement | null;
const resetCodeBtn = document.getElementById(
  "resetCodeBtn",
) as HTMLButtonElement | null;

const playPauseBtn = document.getElementById(
  "playPauseBtn",
) as HTMLButtonElement;
const playPauseText = document.getElementById("playPauseText")!;
const playPauseIcon = document.getElementById("playPauseIcon")!;
const stepBtn = document.getElementById("stepBtn") as HTMLButtonElement;
const restartBtn = document.getElementById(
  "restartBtn",
) as HTMLButtonElement | null;
const toggleDebugBtn = document.getElementById(
  "toggleDebugBtn",
) as HTMLButtonElement | null;
const toggleNightBtn = document.getElementById(
  "toggleNightBtn",
) as HTMLButtonElement | null;
const toggleHeatmapBtn = document.getElementById(
  "toggleHeatmapBtn",
) as HTMLButtonElement | null;
const trafficProfileSelect = document.getElementById(
  "trafficProfileSelect",
) as HTMLSelectElement | null;
const simSpeedSelect = document.getElementById("simSpeed") as HTMLSelectElement;
const activeIntersectionName = document.getElementById(
  "activeIntersectionName",
)!;
const stateIdDisplay = document.getElementById("stateIdDisplay")!;
const stepProgressDisplay = document.getElementById("stepProgressDisplay")!;
const stateTimeDisplay = document.getElementById("stateTimeDisplay")!;
const cycleCountDisplay = document.getElementById("cycleCountDisplay")!;
const throughputDisplay = document.getElementById("throughputDisplay");
const avgWaitDisplay = document.getElementById("avgWaitDisplay");
const completedDisplay = document.getElementById("completedDisplay");
const queuedDisplay = document.getElementById("queuedDisplay");
const stateProgressBar = document.getElementById("stateProgressBar")!;
const signalsGrid = document.getElementById("signalsGrid")!;
const collisionAlertBanner = document.getElementById("collisionAlertBanner")!;
const collisionAlertBadge = document.getElementById("collisionAlertBadge");
const collisionAlertText = document.getElementById("collisionAlertText")!;

// Obsługa zakładek inspektora
document.querySelectorAll(".itab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const tab = (btn as HTMLElement).dataset.tab;
    document
      .querySelectorAll(".itab-btn")
      .forEach((b) => b.classList.remove("active"));
    document
      .querySelectorAll(".itab-content")
      .forEach((c) => c.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById(tab!)?.classList.add("active");
  });
});

// Numeracja linii, podświetlanie składni i statystyki edytora
function updateEditorMetrics() {
  const text = codeEditor.value;
  const lineCount = text.split("\n").length;

  let numsHtml = "";
  for (let i = 1; i <= lineCount; i++) {
    const errCls = currentErrorLine === i ? " line-num-error" : "";
    numsHtml += `<div class="line-num${errCls}">${i}</div>`;
  }
  lineNumbers.innerHTML = numsHtml;
  codeHighlight.innerHTML = highlightTraffic(text, currentErrorLine);
}

function saveCurrentTraffic() {
  const filename =
    (currentFileName.textContent || "").trim() || DEFAULT_EXAMPLE;
  sessionExamples[filename] = codeEditor.value;
  if (saveTrafficBtn) {
    const orig = saveTrafficBtn.innerHTML;
    saveTrafficBtn.innerHTML = `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"></polyline></svg><span>Zapisano</span>`;
    saveTrafficBtn.classList.add("btn-copied");
    setTimeout(() => {
      saveTrafficBtn.innerHTML = orig;
      saveTrafficBtn.classList.remove("btn-copied");
    }, 1400);
  }
  void doCompile();
}

if (saveTrafficBtn) {
  saveTrafficBtn.addEventListener("click", () => saveCurrentTraffic());
}

window.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
    e.preventDefault();
    saveCurrentTraffic();
  }
});

if (toggleEditorExpandBtn && workspaceBody) {
  toggleEditorExpandBtn.addEventListener("click", () => {
    workspaceBody.classList.remove("inspector-fullscreen");
    const insSpan = toggleInspectorExpandBtn?.querySelector("span");
    if (insSpan) insSpan.textContent = "Rozwiń";
    const expanded = workspaceBody.classList.toggle("editor-fullscreen");
    const span = toggleEditorExpandBtn.querySelector("span");
    if (span) span.textContent = expanded ? "Zwiń" : "Rozwiń";
  });
}

if (toggleInspectorExpandBtn && workspaceBody) {
  toggleInspectorExpandBtn.addEventListener("click", () => {
    workspaceBody.classList.remove("editor-fullscreen");
    const edSpan = toggleEditorExpandBtn?.querySelector("span");
    if (edSpan) edSpan.textContent = "Rozwiń";
    const expanded = workspaceBody.classList.toggle("inspector-fullscreen");
    const span = toggleInspectorExpandBtn.querySelector("span");
    if (span) span.textContent = expanded ? "Zwiń" : "Rozwiń";
  });
}

document
  .querySelectorAll<HTMLButtonElement>(".moore-mode-btn")
  .forEach((btn) => {
    btn.addEventListener("click", () => {
      const mode = btn.dataset.mooreMode;
      document
        .querySelectorAll(".moore-mode-btn")
        .forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      if (mode === "json") {
        mooreTableContainer.classList.add("hidden");
        dfaJsonContainer.classList.remove("hidden");
      } else {
        mooreTableContainer.classList.remove("hidden");
        dfaJsonContainer.classList.add("hidden");
      }
    });
  });

// Przeciągalne splittery
if (horizontalSplitter && workspaceBody) {
  horizontalSplitter.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    horizontalSplitter.classList.add("dragging");
    const onMove = (ev: PointerEvent) => {
      const rect = workspaceBody.getBoundingClientRect();
      const px = Math.max(
        320,
        Math.min(rect.width - 360, ev.clientX - rect.left),
      );
      workspaceBody.style.setProperty("--editor-pane-width", `${px}px`);
    };
    const onUp = () => {
      horizontalSplitter.classList.remove("dragging");
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  });
}

if (verticalSplitter && paneEditor) {
  verticalSplitter.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    verticalSplitter.classList.add("dragging");
    const onMove = (ev: PointerEvent) => {
      const rect = paneEditor.getBoundingClientRect();
      const h = Math.max(
        150,
        Math.min(rect.height - 140, rect.bottom - ev.clientY),
      );
      paneEditor.style.setProperty("--inspector-height", `${h}px`);
    };
    const onUp = () => {
      verticalSplitter.classList.remove("dragging");
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  });
}

function updateCursorPosition() {
  const sel = codeEditor.selectionStart;
  const textBefore = codeEditor.value.substring(0, sel);
  const line = textBefore.split("\n").length;
  const col = sel - textBefore.lastIndexOf("\n");
  cursorPos.textContent = `Ln ${line}, Col ${col}`;
}

codeEditor.addEventListener("input", () => {
  currentErrorLine = null;
  updateEditorMetrics();
  updateCursorPosition();
});
codeEditor.addEventListener("keyup", updateCursorPosition);
codeEditor.addEventListener("click", updateCursorPosition);
codeEditor.addEventListener("scroll", () => {
  lineNumbers.scrollTop = codeEditor.scrollTop;
  codeHighlight.scrollTop = codeEditor.scrollTop;
  codeHighlight.scrollLeft = codeEditor.scrollLeft;
});

// Wcięcie klawiszem Tab (4 spacje)
codeEditor.addEventListener("keydown", (e) => {
  if (e.key === "Tab") {
    e.preventDefault();
    const start = codeEditor.selectionStart;
    const end = codeEditor.selectionEnd;
    codeEditor.value =
      codeEditor.value.substring(0, start) +
      "    " +
      codeEditor.value.substring(end);
    codeEditor.selectionStart = codeEditor.selectionEnd = start + 4;
    updateEditorMetrics();
    updateCursorPosition();
  }
});

// Segmented speed controls
document.querySelectorAll(".speed-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document
      .querySelectorAll(".speed-btn")
      .forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    const spd = parseFloat((btn as HTMLElement).dataset.speed || "1.0");
    sim.setSpeed(spd);
    if (simSpeedSelect) simSpeedSelect.value = String(spd);
  });
});

// Silnik symulacji Konva
const stageHost = document.getElementById("stageHost") as HTMLDivElement;
const stageApp = new StageApp(stageHost, AUTORSKIE);
const sim = new SimRuntime(stageApp);

function updateDebugBtnState(active: boolean) {
  if (!toggleDebugBtn) return;
  if (active) {
    toggleDebugBtn.classList.add("active");
    toggleDebugBtn.title = "Geometria: WŁĄCZONA (kliknij, aby ukryć)";
  } else {
    toggleDebugBtn.classList.remove("active");
    toggleDebugBtn.title = "Geometria: WYŁĄCZONA (kliknij, aby wyświetlić)";
  }
}

sim.setOnPausedByCollision(() => {
  playPauseText.textContent = "Wznów";
  playPauseIcon.innerHTML = '<polygon points="5 3 19 12 5 21 5 3"></polygon>';
  updateDebugBtnState(true);
});

let examples: Record<string, string> = {};
const sessionExamples: Record<string, string> = {};
let generatedTargetCode = "";
let currentDfa: DfaModel | null = null;
let compileError: { type: string; message: string; dfa: DfaModel | null } | null =
  null;

async function loadExamples() {
  try {
    examples = await fetchExamples();
    const names = Object.keys(examples);

    if (exampleSelect && names.length > 0) {
      exampleSelect.innerHTML = "";
      names.forEach((name) => {
        const opt = document.createElement("option");
        opt.value = name;
        opt.textContent = name;
        exampleSelect.appendChild(opt);
      });
      const selectedName = examples[DEFAULT_EXAMPLE]
        ? DEFAULT_EXAMPLE
        : names[0];
      exampleSelect.value = selectedName;
      codeEditor.value = examples[selectedName];
      currentFileName.textContent = selectedName;
    } else {
      const src = examples[DEFAULT_EXAMPLE];
      if (src) {
        codeEditor.value = src;
        currentFileName.textContent = DEFAULT_EXAMPLE;
      }
    }
  } catch (err) {
    console.warn("Błąd ładowania przykładów:", err);
  } finally {
    updateEditorMetrics();
    updateCursorPosition();
  }
}

if (exampleSelect) {
  exampleSelect.addEventListener("change", () => {
    const chosen = exampleSelect.value;
    const src = sessionExamples[chosen] ?? examples[chosen];
    if (src != null) {
      codeEditor.value = src;
      currentFileName.textContent = chosen;
      updateEditorMetrics();
      updateCursorPosition();
      void doCompile();
    }
  });
}

if (resetCodeBtn) {
  resetCodeBtn.addEventListener("click", () => {
    const chosen = exampleSelect?.value || DEFAULT_EXAMPLE;
    delete sessionExamples[chosen];
    if (examples[chosen]) {
      codeEditor.value = examples[chosen];
      currentFileName.textContent = chosen;
      updateEditorMetrics();
      updateCursorPosition();
      void doCompile();
    }
  });
}

function setBadge(kind: "ready" | "valid" | "error", text: string) {
  compilerStatusBadge.className = `status-pill ${kind}`;
  compilerStatusBadge.querySelector(".status-text")!.textContent = text;
}

function renderLogs(
  logs: string[] | undefined,
  valid: boolean,
  errType?: string,
  errMsg?: string,
) {
  compilerLogsContainer.innerHTML = "";
  (logs || []).forEach((line) => {
    const div = document.createElement("div");
    div.className = "console-line info";

    if (/^\[\d\/5\]/.test(line)) {
      div.className = "console-line stage";
    } else if (
      line.includes("SUKCES") ||
      line.includes("VALID") ||
      line.includes("[+]")
    ) {
      div.className = "console-line success";
    } else if (
      line.startsWith("[!]") ||
      line.includes("Exception") ||
      line.includes("Error")
    ) {
      div.className = "console-line error";
    }

    div.textContent = line;
    compilerLogsContainer.appendChild(div);
  });

  if (valid) {
    const div = document.createElement("div");
    div.className = "console-line success";
    div.style.fontWeight = "bold";
    div.textContent =
      "[+] VALID: YES — Program spełnia wszystkie kryteria bezpieczeństwa.";
    compilerLogsContainer.appendChild(div);
  } else {
    const div = document.createElement("div");
    div.className = "console-line error";
    div.style.fontWeight = "bold";
    div.textContent = `[-] VALID: NO — ${errType || "Błąd"}: ${errMsg || "Program odrzucony przez walidator"}`;
    compilerLogsContainer.appendChild(div);
  }
}

async function doCompile() {
  const code = codeEditor.value;
  if (!code.trim()) return;
  setBadge("ready", "Kompilacja...");
  try {
    const result = await compileCode(code);
    renderLogs(
      result.logs,
      result.valid,
      result.error_type,
      result.error_message,
    );
    if (result.valid && result.dfa) {
      currentErrorLine = null;
      compileError = null;
      updateEditorMetrics();
      setBadge("valid", "VALID: YES");
      collisionAlertBanner.classList.add("hidden");
      generatedTargetCode = result.target_code || "";
      currentDfa = result.dfa;
      targetCodeContainer.innerHTML = highlightPython(generatedTargetCode);
      rawDfaJsonText = JSON.stringify(result.dfa, null, 2);
      dfaJsonContainer.innerHTML = highlightJson(rawDfaJsonText);
      renderMooreTable(mooreTableContainer, result.dfa, 0);

      downloadCodeBtn.disabled = false;
      if (copyCodeBtn) copyCodeBtn.disabled = false;
      if (copyDfaBtn) copyDfaBtn.disabled = false;
      playPauseBtn.disabled = false;
      stepBtn.disabled = false;
      if (restartBtn) restartBtn.disabled = false;
      if (toggleDebugBtn) toggleDebugBtn.disabled = false;
      if (toggleNightBtn) toggleNightBtn.disabled = false;
      if (toggleHeatmapBtn) toggleHeatmapBtn.disabled = false;

      activeIntersectionName.textContent = result.dfa.name;
      const targetLayout = result.dfa.name.toLowerCase().includes("dwufazowe")
        ? DWUFAZOWE
        : AUTORSKIE;
      sim.setLayout(targetLayout);
      sim.setUnsafeMode(false);
      sim.setDfa(result.dfa);
      sim.setRunning(true);
      playPauseText.textContent = "Zatrzymaj";
      playPauseIcon.innerHTML =
        '<rect x="6" y="4" width="4" height="16"></rect><rect x="14" y="4" width="4" height="16"></rect>';

      // Po kompilacji poprawnego kodu wyłącz geometrię powypadkową
      sim.setDebug(false);
      updateDebugBtnState(false);
    } else {
      const m = (result.error_message || "").match(/linia\s+(\d+)/i);
      currentErrorLine = m ? Number(m[1]) : null;
      updateEditorMetrics();
      setBadge("error", "VALID: NO");
      collisionAlertBanner.classList.remove("hidden");
      if (collisionAlertBadge)
        collisionAlertBadge.textContent =
          "BŁĄD PROGRAMU";
      compileError = {
        type: result.error_type || "Błąd",
        message: result.error_message || "Program odrzucony przez walidator",
        dfa: result.dfa ?? null,
      };
      collisionAlertText.textContent = formatCompilerError(
        compileError.type,
        compileError.message,
      );
      if (result.dfa) {
        currentDfa = result.dfa;
        renderMooreTable(mooreTableContainer, result.dfa, 0);
        rawDfaJsonText = JSON.stringify(result.dfa, null, 2);
        dfaJsonContainer.innerHTML = highlightJson(rawDfaJsonText);
        sim.setUnsafeMode(true);
        sim.setDfa(result.dfa);
        playPauseBtn.disabled = false;
        stepBtn.disabled = false;
        if (restartBtn) restartBtn.disabled = false;
        if (toggleDebugBtn) toggleDebugBtn.disabled = false;
        if (toggleNightBtn) toggleNightBtn.disabled = false;
        if (toggleHeatmapBtn) toggleHeatmapBtn.disabled = false;
        activeIntersectionName.textContent = `[ZAGROŻENIE] ${result.dfa.name}`;
        sim.setRunning(true);
        // Przy błędzie/kolizji włącz geometrię do inspekcji
        sim.setDebug(true);
        updateDebugBtnState(true);
      } else {
        playPauseBtn.disabled = true;
        stepBtn.disabled = true;
        if (restartBtn) restartBtn.disabled = true;
        if (toggleDebugBtn) toggleDebugBtn.disabled = true;
        if (toggleNightBtn) toggleNightBtn.disabled = true;
        if (toggleHeatmapBtn) toggleHeatmapBtn.disabled = true;
        sim.setRunning(false);
        sim.setUnsafeMode(false);
        sim.setDfa(null);
        sim.setDebug(false);
        updateDebugBtnState(false);
      }
      downloadCodeBtn.disabled = true;
      if (copyCodeBtn) copyCodeBtn.disabled = true;
      if (copyDfaBtn) copyDfaBtn.disabled = true;
    }
  } catch (e) {
    setBadge("error", "Błąd połączenia");
    renderLogs(
      [`[!] Błąd komunikacji z serwerem: ${(e as Error).message}`],
      false,
    );
  }
}

compileBtn.addEventListener("click", () => void doCompile());
window.addEventListener("keydown", (e) => {
  if (e.key === "F5" || (e.ctrlKey && e.key === "Enter")) {
    e.preventDefault();
    void doCompile();
  }
});

playPauseBtn.addEventListener("click", () => {
  if (sim.isRunning()) {
    sim.setRunning(false);
    playPauseText.textContent = "Wznów";
    playPauseIcon.innerHTML = '<polygon points="5 3 19 12 5 21 5 3"></polygon>';
  } else {
    sim.setRunning(true);
    playPauseText.textContent = "Zatrzymaj";
    playPauseIcon.innerHTML =
      '<rect x="6" y="4" width="4" height="16"></rect><rect x="14" y="4" width="4" height="16"></rect>';
  }
});

stepBtn.addEventListener("click", () => {
  sim.setRunning(false);
  playPauseText.textContent = "Wznów";
  playPauseIcon.innerHTML = '<polygon points="5 3 19 12 5 21 5 3"></polygon>';
  sim.stepState();
});

if (restartBtn) {
  restartBtn.addEventListener("click", () => {
    if (currentDfa) {
      sim.setDfa(currentDfa);
      sim.setRunning(true);
      playPauseText.textContent = "Zatrzymaj";
      playPauseIcon.innerHTML =
        '<rect x="6" y="4" width="4" height="16"></rect><rect x="14" y="4" width="4" height="16"></rect>';
    }
  });
}

if (toggleDebugBtn) {
  toggleDebugBtn.addEventListener("click", () => {
    const nextState = !sim.isDebug();
    sim.setDebug(nextState);
    updateDebugBtnState(nextState);
  });
}

if (toggleNightBtn) {
  toggleNightBtn.addEventListener("click", () => {
    const next = !sim.isNightMode();
    sim.setNightMode(next);
    toggleNightBtn.classList.toggle("active", next);
  });
}

if (toggleHeatmapBtn) {
  toggleHeatmapBtn.addEventListener("click", () => {
    const next = !sim.isHeatmap();
    sim.setHeatmap(next);
    toggleHeatmapBtn.classList.toggle("active", next);
  });
}

if (trafficProfileSelect) {
  trafficProfileSelect.addEventListener("change", () => {
    sim.setTrafficProfile(trafficProfileSelect.value as TrafficProfile);
  });
}

downloadCodeBtn.addEventListener("click", () => {
  if (!generatedTargetCode) return;
  const blob = new Blob([generatedTargetCode], {
    type: "text/plain;charset=utf-8",
  });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "sterownik.py";
  a.click();
});

function showCopiedNotification(btn: HTMLButtonElement, originalHtml: string) {
  btn.innerHTML = `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"></polyline></svg> Skopiowano`;
  btn.classList.add("btn-copied");
  setTimeout(() => {
    btn.innerHTML = originalHtml;
    btn.classList.remove("btn-copied");
  }, 1600);
}

if (copyCodeBtn) {
  copyCodeBtn.addEventListener("click", () => {
    if (!generatedTargetCode) return;
    const orig = copyCodeBtn.innerHTML;
    void navigator.clipboard.writeText(generatedTargetCode).then(() => {
      showCopiedNotification(copyCodeBtn, orig);
    });
  });
}

if (copyDfaBtn) {
  copyDfaBtn.addEventListener("click", () => {
    if (!rawDfaJsonText) return;
    const orig = copyDfaBtn.innerHTML;
    void navigator.clipboard.writeText(rawDfaJsonText).then(() => {
      showCopiedNotification(copyDfaBtn, orig);
    });
  });
}

function paintHud() {
  const hud = sim.getHud();
  stateIdDisplay.textContent = hud.stateId;
  stepProgressDisplay.textContent = `(${hud.stepLabel})`;
  stateTimeDisplay.textContent = hud.timeLeft;
  cycleCountDisplay.textContent = hud.cycles;
  if (throughputDisplay)
    throughputDisplay.textContent = hud.metrics.throughputPerMin;
  if (avgWaitDisplay) avgWaitDisplay.textContent = hud.metrics.avgWaitSec;
  if (completedDisplay)
    completedDisplay.textContent = String(hud.metrics.completed);
  if (queuedDisplay) queuedDisplay.textContent = String(hud.metrics.queued);
  const stageHostEl = document.getElementById("stageHost");
  if (stageHostEl) {
    stageHostEl.dataset.stuck = JSON.stringify(sim.getStuckVehicles(4));
  }
  stateProgressBar.style.transform = `scaleX(${Math.max(0, Math.min(1, hud.progress))})`;
  const stepMatch = hud.stepLabel.match(/^(\d+)/);
  if (stepMatch) {
    updateActiveMooreRow(mooreTableContainer, Number(stepMatch[1]) - 1);
  }

  signalsGrid.innerHTML = "";
  hud.chips.forEach((c) => {
    const chip = document.createElement("div");
    chip.className = "signal-chip";
    const eta =
      c.countdown != null && c.countdown > 0
        ? `${Math.ceil(c.countdown)}s`
        : "";
    chip.title = `${c.name}: ${c.label}${eta ? ` ${eta}` : ""}`;
    chip.innerHTML = `
      <span class="sig-dot ${c.cls}" aria-hidden="true"></span>
      <span class="dir-name">${c.name}</span>
      <span class="sig-indicator ${c.cls}">${eta || "•"}</span>
    `;
    signalsGrid.appendChild(chip);
  });

  if (hud.collisions.length) {
    collisionAlertBanner.classList.remove("hidden");
    const isValid = compilerStatusBadge.classList.contains("valid");
    if (collisionAlertBadge) {
      collisionAlertBadge.textContent = isValid ? "KOLIZJA" : "BŁĄD PROGRAMU";
    }
    collisionAlertText.textContent = formatRuntimeCollisions(hud.collisions, {
      programValid: isValid,
      stepLabel: hud.stepLabel,
      stateId: hud.stateId,
      simSec: hud.simTimeSec,
    });
  } else if (compileError) {
    // Program odrzucony: odliczanie na żywo do kroku z konfliktem
    const states = compileError.dfa?.states;
    collisionAlertBanner.classList.remove("hidden");
    if (collisionAlertBadge)
      collisionAlertBadge.textContent =
        "BŁĄD PROGRAMU";
    collisionAlertText.textContent = formatCompilerError(
      compileError.type,
      compileError.message,
      states?.length && sim.isRunning()
        ? {
            durationsSec: states.map((s) => (s.duration_ms || 1000) / 1000),
            current: hud.stateIndex,
            remainingSec: hud.stateRemainingSec,
          }
        : undefined,
    );
  } else if (compilerStatusBadge.classList.contains("valid")) {
    collisionAlertBanner.classList.add("hidden");
  }
}

let lastTime = performance.now();
function loop(now: number) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  sim.tick(dt);
  paintHud();
  requestAnimationFrame(loop);
}

void loadExamples().then(() => {
  (window as unknown as { __sim?: SimRuntime }).__sim = sim;
  void doCompile().then(() => {
    requestAnimationFrame(loop);
  });
});
