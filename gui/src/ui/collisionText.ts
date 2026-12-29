/** Czytelne opisy kolizji i konfliktów dla banera na planszy. */

const ENTRY_PL: Record<string, string> = {
  n: "północy",
  s: "południa",
  w: "zachodu",
  e: "wschodu",
};

const LANE_PL: Record<string, string> = {
  L: "skręt w lewo",
  M: "na wprost",
  S: "na wprost",
  R: "skręt w prawo",
};

const ZEBRA_PL: Record<string, string> = {
  N: "północnym",
  S: "południowym",
  W: "zachodnim",
  E: "wschodnim",
};

const TRAM_PL: Record<string, string> = {
  EW: "tramwaj W→E",
  WE: "tramwaj E→W",
  NS: "tramwaj N→S",
  SN: "tramwaj S→N",
  TURN: "tramwaj skręcający",
};

/** Id aktora z symulacji → opis po polsku (np. „nL” → „auto z północy (skręt w lewo)”). */
export function describeActor(rawId: string): string {
  // Dodatkowe auta z profilu ruchu mają sufiks, np. „nL-heavy-0”
  const id = rawId.replace(/-(heavy|rush_morning|rush_evening|normal)-\d+$/, "");

  if (id === "train") return "pociąg";
  if (id === "barrier-W") return "rogatka zachodnia";
  if (id === "barrier-E") return "rogatka wschodnia";
  if (id.startsWith("tram-")) {
    return TRAM_PL[id.slice(5)] ?? `tramwaj (${id.slice(5)})`;
  }
  const bus = id.match(/^bus([NSWE])$/i);
  if (bus) return `autobus z ${ENTRY_PL[bus[1].toLowerCase()]}`;
  const car = id.match(/^([nswe])([LMRS])$/);
  if (car) return `auto z ${ENTRY_PL[car[1]]} (${LANE_PL[car[2]]})`;
  const ped = id.match(/^p([NSWE])$/);
  if (ped) return `pieszy na przejściu ${ZEBRA_PL[ped[1]]}`;
  const bike = id.match(/^bike(\d+)$/);
  if (bike) return `rowerzysta nr ${bike[1]}`;
  return id;
}

/** Klucz „a × b” z symulacji → „auto z północy (…) ↔ tramwaj N→S”. */
export function describeCollisionKey(key: string): string {
  const parts = key.split(" × ");
  if (parts.length !== 2) return key;
  return `${describeActor(parts[0])} ↔ ${describeActor(parts[1])}`;
}

export function formatSimClock(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/** Banner dla kolizji, która już zaszła na planszy (symulacja jest wstrzymana). */
export function formatRuntimeCollisions(
  keys: string[],
  ctx: { programValid: boolean; stepLabel: string; stateId: string; simSec: number },
): string {
  const when = `krok ${ctx.stepLabel.replace(/\s/g, "")} · ${formatSimClock(ctx.simSec)}`;
  if (keys.length === 1) {
    return `${describeCollisionKey(keys[0])} (${when})`;
  }
  const lines = keys.slice(0, 3).map((k) => `• ${describeCollisionKey(k)}`);
  if (keys.length > 3) lines.push(`… i ${keys.length - 3} więcej`);
  return [...lines, when].join("\n");
}

/** Numer kroku (1-based), którego dotyczy błąd walidatora, albo null. */
export function stepFromCompilerError(message: string): number | null {
  const m =
    message.match(/pomiędzy krokiem \d+ a krokiem (\d+)/i) ??
    message.match(/\bKrok (\d+)\b/i);
  return m ? Number(m[1]) : null;
}

/** Sekundy do początku kroku `target` (0-based) licząc od bieżącego momentu cyklu. */
export function secondsUntilStep(
  durationsSec: number[],
  current: number,
  remainingSec: number,
  target: number,
): number {
  const n = durationsSec.length;
  if (!n || target === current) return 0;
  let t = Math.max(0, remainingSec);
  for (let i = (current + 1) % n; i !== target; i = (i + 1) % n) {
    t += durationsSec[i];
  }
  return t;
}

/** Tekst banera dla błędu kompilatora (z odliczaniem do kroku, którego dotyczy). */
export function formatCompilerError(
  type: string,
  message: string,
  live?: { durationsSec: number[]; current: number; remainingSec: number },
): string {
  const step = stepFromCompilerError(message);
  void type; // nazwa klasy wyjątku nie jest pokazywana użytkownikowi
  const lines = [message];
  if (step != null && live && step >= 1 && step <= live.durationsSec.length) {
    const target = step - 1;
    const sec = secondsUntilStep(
      live.durationsSec,
      live.current,
      live.remainingSec,
      target,
    );
    lines.push(
      sec <= 0
        ? `Konflikt trwa teraz: krok ${step} jest aktywny na planszy.`
        : `Do kroku ${step} z konfliktem: ${sec.toFixed(1)} s.`,
    );
  }
  return lines.join("\n");
}
