import { chipClass, labelForSignal, type DfaModel } from "../sim/signals";

function formatDur(ms?: number): string {
  const val = ms ?? 1000;
  return val >= 1000
    ? `${(val / 1000).toFixed(val % 1000 === 0 ? 0 : 1)}s`
    : `${val}ms`;
}

function shortHeader(name: string): string {
  return name
    .replace("Wlot_Zachod", "Zach")
    .replace("Wlot_Wschod", "Wsch")
    .replace("Wlot_Poludnie", "Płd")
    .replace("Wlot_Polnoc", "Płn")
    .replace("Tramwaj_Linia_", "Tr.")
    .replace("Piesi_Przejscia", "Piesi")
    .replace("Piesi_", "P.");
}

/** Renderuje czytelną tabelę przejść Automatu Moore'a zamiast surowego JSON-a. */
export function renderMooreTable(
  container: HTMLElement,
  dfa: DfaModel | null,
  activeIndex: number = 0,
): void {
  if (!dfa?.states?.length) {
    container.innerHTML =
      '<div class="moore-empty">Skompiluj program, aby zobaczyć czytelną tabelę przejść Automatu Moore\'a.</div>';
    return;
  }

  const dirs = Object.keys(dfa.states[0].outputs || {});
  const totalMs = dfa.states.reduce((acc, s) => acc + (s.duration_ms ?? 0), 0);

  const headCells = dirs
    .map((d) => `<th title="${d}">${shortHeader(d)}</th>`)
    .join("");

  const rows = dfa.states
    .map((st, idx) => {
      const id = st.id || `q${idx}`;
      const nextIdx = (idx + 1) % dfa.states.length;
      const nextId = dfa.states[nextIdx]?.id || `q${nextIdx}`;
      const isActive = idx === activeIndex;
      const cells = dirs
        .map((d) => {
          const sig = st.outputs[d] || "CZERWONE";
          const cls = chipClass(sig);
          const lbl = labelForSignal(sig);
          return `<td><span class="moore-pill ${cls}" title="${d}: ${sig}">${lbl}</span></td>`;
        })
        .join("");
      return `<tr data-state-idx="${idx}" class="${isActive ? "active-state" : ""}">
        <td class="moore-state-id"><span class="state-badge">${id}</span> <span class="moore-next">→ ${nextId}</span></td>
        <td class="moore-dur">${formatDur(st.duration_ms)}</td>
        ${cells}
      </tr>`;
    })
    .join("");

  container.innerHTML = `
    <div class="moore-summary-bar">
      <span><strong>${dfa.name}</strong></span>
      <span>${dfa.states.length} stanów</span>
      <span>Cykl: ${formatDur(totalMs)}</span>
    </div>
    <div class="moore-table-scroll">
      <table class="moore-table">
        <thead>
          <tr>
            <th>Przejście</th>
            <th>Czas</th>
            ${headCells}
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;
}

/** Podświetla aktualnie aktywny wiersz w tabeli Automatu Moore'a podczas symulacji. */
export function updateActiveMooreRow(
  container: HTMLElement,
  activeIndex: number,
): void {
  const rows =
    container.querySelectorAll<HTMLTableRowElement>("tr[data-state-idx]");
  rows.forEach((row) => {
    const idx = Number(row.dataset.stateIdx);
    row.classList.toggle("active-state", idx === activeIndex);
  });
}
