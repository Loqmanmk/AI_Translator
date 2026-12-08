import { useMemo } from "react";

import { usePrefersReducedMotion } from "@/lib/usePrefersReducedMotion";

import { glyphPoolFor } from "./segment";
import { useFlipCascade } from "./useFlipCascade";

/** "zh-CN" → "ZH"; no language yet (auto-detect) → "AUTO". */
function routeCode(language: string | null): string {
  if (!language) return "AUTO";
  return (language.split(/[-_]/)[0] ?? language).toUpperCase();
}

function CodeTiles({
  code,
  side,
  animate,
}: {
  code: string;
  side: "from" | "to";
  animate: boolean;
}) {
  const finals = useMemo(() => Array.from(code), [code]);
  const { shown, done } = useFlipCascade(finals, { pool: glyphPoolFor("en"), animate, key: code });
  const sideAttribute = side === "from" ? { "data-route-from": "" } : { "data-route-to": "" };
  return (
    <span className="flap-row" {...sideAttribute}>
      {shown.map((glyph, i) => (
        <span key={i} className="flap-tile">
          <span key={glyph} className={done ? "flap-face" : "flap-face animate-flap"}>
            {glyph}
          </span>
        </span>
      ))}
    </span>
  );
}

/**
 * The language pair as small departure-board tiles (EN ▸ FR). They flip when the pair
 * changes and once when the app opens. Decorative: the selects carry the meaning.
 */
export function RouteTiles({ from, to }: { from: string | null; to: string }) {
  const animate = !usePrefersReducedMotion();
  return (
    <div aria-hidden="true" className="route-tiles flex items-center gap-2">
      <CodeTiles code={routeCode(from)} side="from" animate={animate} />
      <span className="font-instrument text-sm text-ink-muted">▸</span>
      <CodeTiles code={routeCode(to)} side="to" animate={animate} />
    </div>
  );
}
