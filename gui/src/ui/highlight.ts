function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** Podświetla składnię języka .traffic oraz opcjonalnie zaznacza linię błędu. */
export function highlightTraffic(
  code: string,
  errorLine?: number | null,
): string {
  const lines = code.split("\n");
  return (
    lines
      .map((rawLine, idx) => {
        const lineNum = idx + 1;
        const highlighted = highlightTrafficLine(rawLine);
        const cls = errorLine === lineNum ? "hl-line hl-line-error" : "hl-line";
        return `<span class="${cls}">${highlighted || " "}</span>`;
      })
      .join("\n") + (code.endsWith("\n") ? "\n" : "")
  );
}

function highlightTrafficLine(line: string): string {
  const commentIdx = line.indexOf("//");
  const codePart = commentIdx >= 0 ? line.slice(0, commentIdx) : line;
  const commentPart = commentIdx >= 0 ? line.slice(commentIdx) : "";

  let html = escapeHtml(codePart);

  // Strings "..."
  html = html.replace(/"([^"]*)"/g, '<span class="tok-str">"$1"</span>');

  // Collision operator <->
  html = html.replace(/&lt;-&gt;/g, '<span class="tok-op">&lt;-&gt;</span>');

  // Durations like 20s, 500ms, 1m
  html = html.replace(
    /\b(\d+(?:ms|s|m))\b/g,
    '<span class="tok-num">$1</span>',
  );

  // Keywords
  html = html.replace(
    /\b(skrzyzowanie|kierunki|kolizje|cykl|krok|czas)\b/g,
    '<span class="tok-kw">$1</span>',
  );

  // Signal types
  html = html.replace(
    /\b(pojazdy|samochody|tramwaje|piesi|kolej|rowery)\b/g,
    '<span class="tok-type">$1</span>',
  );

  // Signal states (semantic colors)
  html = html.replace(
    /\b(ZIELONE|TRAM_JAZDA|PRZEJAZD_OTWARTY)\b/g,
    '<span class="tok-green">$1</span>',
  );
  html = html.replace(
    /\b(ZOLTE|CZERWONE_ZOLTE|ZOLTE_MIGAJACE|ZIELONE_MIGAJACE|TRAM_UWAGA|PRZEJAZD_OSTRZEZENIE)\b/g,
    '<span class="tok-yellow">$1</span>',
  );
  html = html.replace(
    /\b(CZERWONE|TRAM_STOJ|PRZEJAZD_ZAMKNIETY|WYLACZONE)\b/g,
    '<span class="tok-red">$1</span>',
  );

  if (commentPart) {
    html += `<span class="tok-comment">${escapeHtml(commentPart)}</span>`;
  }
  return html;
}

/** Prosty formatter wcięć (4 spacje) dla plików .traffic. */
export function formatTrafficCode(code: string): string {
  const lines = code.split("\n");
  let indent = 0;
  const out: string[] = [];

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) {
      out.push("");
      continue;
    }
    if (trimmed.startsWith("}")) {
      indent = Math.max(0, indent - 1);
    }
    out.push("    ".repeat(indent) + trimmed);
    if (trimmed.endsWith("{") && !trimmed.startsWith("//")) {
      indent += 1;
    }
  }
  return out.join("\n");
}

/** Podświetla składnię wygenerowanego sterownika Python (jednoprzebiegowy tokenizer). */
export function highlightPython(code: string): string {
  const lines = code.split("\n");
  let inTriple = false;
  const tokenRe =
    /(#.*$)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|\b(import|from|as|class|def|return|if|elif|else|while|for|in|try|except|break|continue|and|or|not|True|False|None)\b|\b(\d+(?:\.\d+)?)\b/g;

  return lines
    .map((line) => {
      if (line.includes('"""')) {
        const count = (line.match(/"""/g) || []).length;
        const result = `<span class="tok-str">${escapeHtml(line)}</span>`;
        if (count % 2 === 1) inTriple = !inTriple;
        return result;
      }
      if (inTriple) {
        return `<span class="tok-str">${escapeHtml(line)}</span>`;
      }

      let out = "";
      let lastIdx = 0;
      tokenRe.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = tokenRe.exec(line)) !== null) {
        if (m.index > lastIdx) {
          out += escapeHtml(line.slice(lastIdx, m.index));
        }
        const [full, comment, str, kw, num] = m;
        if (comment)
          out += `<span class="tok-comment">${escapeHtml(full)}</span>`;
        else if (str) out += `<span class="tok-str">${escapeHtml(full)}</span>`;
        else if (kw) out += `<span class="tok-kw">${escapeHtml(full)}</span>`;
        else if (num) out += `<span class="tok-num">${escapeHtml(full)}</span>`;
        lastIdx = m.index + full.length;
      }
      if (lastIdx < line.length) {
        out += escapeHtml(line.slice(lastIdx));
      }
      return out;
    })
    .join("\n");
}

/** Podświetla składnię JSON modelu IR Automatu Moore'a. */
export function highlightJson(jsonStr: string): string {
  const escaped = escapeHtml(jsonStr);
  return escaped.replace(
    /(&quot;.*?&quot;|"[^"]*")(?=\s*:)|("[^"]*")|\b(\d+(?:\.\d+)?)\b|\b(true|false|null)\b/g,
    (match, key, str, num, bool) => {
      if (key) return `<span class="tok-kw">${key}</span>`;
      if (str) return `<span class="tok-str">${str}</span>`;
      if (num) return `<span class="tok-num">${num}</span>`;
      if (bool) return `<span class="tok-type">${bool}</span>`;
      return match;
    },
  );
}
