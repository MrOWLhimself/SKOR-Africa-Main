import React, { useEffect, useRef, useState } from "react";

// [score-chart …] draws a two-team "points per period" bar chart inside a story, with an optional
// final-score header (crest, score, "Champions" / "Runners-up") and a caption/source line.
// Everything comes from the shortcode, so it also works for matches that are not on SKOR.
// Plain SVG, no chart library: it stays light on mid-range phones.
//
// [score-chart title="2026 WBLA final | December 20" home="Al Ahly" away="Ferroviário"
//   home_logo="https://…" away_logo="https://…" home_score=111 away_score=82
//   home_note="Champions" away_note="Runners-up" labels="Q1,Q2,Q3,Q4"
//   home_values="25,28,32,26" away_values="25,21,26,10"
//   caption="Points scored in each quarter. Source: Al Ahly's official match report."]

export const CHART_COLORS = { home: "#BFFE00", away: "#5AB4FF" };
const MAX_PERIODS = 12;
const clean = (v, n = 120) => String(v ?? "").replace(/["[\]]/g, "").replace(/\s+/g, " ").trim().slice(0, n);
const httpsUrl = (v) => (/^https:\/\/[^\s"]+$/i.test(String(v || "").trim()) ? String(v).trim() : "");
const list = (v) => String(v ?? "").split(",").map((s) => s.trim());
const num = (v) => { const n = Number(String(v ?? "").trim()); return Number.isFinite(n) && n >= 0 ? n : null; };
const color = (v, d) => (/^#[0-9a-f]{6}$/i.test(String(v || "")) ? v : d);

export function parseChart(a = {}) {
  const labels = list(a.labels).filter(Boolean).slice(0, MAX_PERIODS).map((l) => clean(l, 16));
  const hv = list(a.home_values).map(num);
  const av = list(a.away_values).map(num);
  return {
    title: clean(a.title, 90), caption: clean(a.caption, 240),
    labels,
    home: { name: clean(a.home, 40) || "Home", logo: httpsUrl(a.home_logo), score: clean(a.home_score, 8), note: clean(a.home_note, 24), values: labels.map((_, i) => hv[i] ?? 0), color: color(a.home_color, CHART_COLORS.home) },
    away: { name: clean(a.away, 40) || "Away", logo: httpsUrl(a.away_logo), score: clean(a.away_score, 8), note: clean(a.away_note, 24), values: labels.map((_, i) => av[i] ?? 0), color: color(a.away_color, CHART_COLORS.away) },
  };
}

// Editor form fields -> shortcode text. Quotes and brackets are removed so the shortcode always parses.
export function chartShortcode(f) {
  const pairs = [
    ["title", f.title], ["home", f.home], ["away", f.away], ["home_logo", httpsUrl(f.home_logo)], ["away_logo", httpsUrl(f.away_logo)],
    ["home_score", f.home_score], ["away_score", f.away_score], ["home_note", f.home_note], ["away_note", f.away_note],
    ["labels", f.labels], ["home_values", f.home_values], ["away_values", f.away_values], ["caption", f.caption],
  ];
  return `[score-chart ${pairs.filter(([, v]) => clean(v, 400)).map(([k, v]) => `${k}="${clean(v, k.endsWith("logo") ? 400 : 240)}"`).join(" ")}]`;
}

// "Nice" axis maximum and step (e.g. 32 -> 36 in steps of 9 like the reference, 3 -> 4 in steps of 1).
function axis(max) {
  if (max <= 0) return { top: 4, step: 1 };
  const steps = 4;
  const raw = max / steps;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const nice = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 9, 10].map((m) => m * mag).find((s) => s * steps >= max) || 10 * mag;
  const step = Math.max(1, Math.ceil(nice));
  return { top: step * steps, step };
}

function Crest({ src, name }) {
  return src
    ? <img className="sc-crest" src={src} alt="" width="56" height="56" loading="lazy" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.style.display = "none"; }} />
    : <span className="sc-crest is-blank" aria-hidden="true">{name.trim()[0] || "?"}</span>;
}

export function ScoreChart({ chart }) {
  const { labels, home, away, title, caption } = chart;
  // Draw at the real on-screen width so text stays readable on small phones (no scaled-down labels).
  const box = useRef(null);
  const [W, setW] = useState(640);
  useEffect(() => {
    const el = box.current; if (!el || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(([e]) => { const w = Math.round(e.contentRect.width); if (w > 0) setW(Math.max(280, Math.min(760, w))); });
    ro.observe(el); return () => ro.disconnect();
  }, []);
  if (labels.length < 1) return null;
  const all = [...home.values, ...away.values];
  const { top, step } = axis(Math.max(...all, 0) * 1.06);
  const H = W < 480 ? 230 : 300, L = 30, R = 4, T = 22, B = 30;
  const plotW = W - L - R, plotH = H - T - B;
  const group = plotW / labels.length;
  const gap = Math.min(10, group * 0.06);
  const barW = Math.min(64, (group - gap * 3) / 2);
  const y = (v) => T + plotH - (v / top) * plotH;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const hasScore = home.score !== "" || away.score !== "";
  const hs = Number(home.score), as = Number(away.score);
  const winner = hasScore && Number.isFinite(hs) && Number.isFinite(as) && hs !== as ? (hs > as ? "home" : "away") : null;
  const summary = `${title ? title + ". " : ""}${labels.map((l, i) => `${l}: ${home.name} ${home.values[i]}, ${away.name} ${away.values[i]}`).join("; ")}.`;
  return <figure className="sn-w sc" data-widget="score-chart">
    {title && <figcaption className="sc-title">{title}</figcaption>}
    {hasScore && <div className="sc-head">
      {[["home", home], ["away", away]].map(([side, t]) => <div key={side} className="sc-team">
        <Crest src={t.logo} name={t.name} />
        <strong className="sc-name">{t.name}</strong>
        <span className={`sc-score${winner === side ? " is-win" : ""}`} style={winner === side ? { color: t.color } : undefined}>{t.score}</span>
        {t.note && <span className="sc-note">{t.note}</span>}
      </div>)}
    </div>}
    <div ref={box} className="sc-plot"><svg className="sc-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary} preserveAspectRatio="xMidYMid meet">
      {ticks.map((t) => <g key={t}>
        <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className={t === 0 ? "sc-base" : "sc-grid"} />
        <text x={L - 8} y={y(t) + 4} className="sc-tick" textAnchor="end">{t}</text>
      </g>)}
      {labels.map((label, i) => {
        const x0 = L + group * i + (group - barW * 2 - gap) / 2;
        const lead = home.values[i] === away.values[i] ? null : home.values[i] > away.values[i] ? "home" : "away";
        return <g key={i}>
          {[["home", home, x0], ["away", away, x0 + barW + gap]].map(([side, t, x]) => {
            const v = t.values[i], h = Math.max(0, y(0) - y(v));
            return <g key={side} className="sc-bar" style={{ "--d": `${i * 70}ms` }}>
              <rect x={x} y={y(v)} width={barW} height={h} rx={Math.min(6, barW / 4)} fill={t.color} opacity={lead && lead !== side ? 0.42 : 1} />
              <text x={x + barW / 2} y={y(v) - 6} className="sc-val" textAnchor="middle">{v}</text>
            </g>;
          })}
          <text x={L + group * i + group / 2} y={H - 8} className="sc-label" textAnchor="middle">{label}</text>
        </g>;
      })}
    </svg></div>
    <div className="sc-legend" aria-hidden="true">
      <span><i style={{ background: home.color }} />{home.name}</span>
      <span><i style={{ background: away.color }} />{away.name}</span>
    </div>
    <table className="sr-only"><caption>{title || "Score by period"}</caption><thead><tr><th scope="col">Period</th><th scope="col">{home.name}</th><th scope="col">{away.name}</th></tr></thead><tbody>{labels.map((l, i) => <tr key={i}><th scope="row">{l}</th><td>{home.values[i]}</td><td>{away.values[i]}</td></tr>)}</tbody></table>
    {caption && <p className="sc-caption">{caption}</p>}
  </figure>;
}

export function ScoreChartWidget({ attrs }) {
  return <ScoreChart chart={parseChart(attrs)} />;
}
