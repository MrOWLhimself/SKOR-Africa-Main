import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { usePageMeta } from "@/hooks/usePageMeta";
import { SITE } from "@/lib/newsroom";
import { NEWS, rpc } from "@/lib/news";
import { NewsShell } from "@/components/news/NewsChrome";

const URL = `${SITE}${NEWS}/how-skor-ratings-work`;

export default function RatingsExplainer() {
  const { data: model } = useQuery({ queryKey: ["news-rating-model"], staleTime: 3600000, queryFn: () => rpc("news_rating_model") });
  const rules = (model?.rules || []).filter((r) => Number(r.weight) !== 0);
  usePageMeta({
    title: "How SKOR Ratings work | SKOR News", url: URL, canonical: URL,
    description: "Every SKOR Rating starts at 6.0 and moves with what a player did on the official match record: goals, assists, saves, cards and results.",
    structuredData: { "@context": "https://schema.org", "@type": "Article", headline: "How SKOR Ratings work", url: URL, publisher: { "@type": "Organization", name: "SKOR Africa", url: SITE } },
  });
  return <NewsShell>
    <main className="sn-wrap" style={{ paddingTop: 24 }}>
      <nav aria-label="Breadcrumb"><ol className="sn-crumbs"><li><Link to={NEWS}>SKOR News</Link></li><li>›<span>How SKOR Ratings work</span></li></ol></nav>
      <article className="sn-prose">
        <h1 className="sn-h1">How SKOR Ratings work</h1>
        <p className="sn-stand">A SKOR Rating is a score from 0 to 10 for one player in one match. It is worked out from the official match record, not from opinion.</p>
        <h2>Where every rating starts</h2>
        <p>Every player who takes part starts at <strong>{model?.baseline ?? 6}.0</strong>. The rating then goes up or down with what they did: scoring, setting up goals, keeping a clean sheet, making saves, or picking up cards. Ratings stay between {model?.min ?? 1} and {model?.max ?? 10}.</p>
        <h2>What moves a rating</h2>
        {rules.length ? <table className="sn-table" style={{ fontSize: 15 }}><thead><tr><th>Action</th><th>Who</th><th className="num">Change</th></tr></thead><tbody>{rules.map((r) => <tr key={`${r.code}${r.position || ""}`}><td>{r.label || r.code}</td><td>{r.position ? String(r.position).toLowerCase().replace(/^./, (c) => c.toUpperCase()) : "Everyone"}</td><td className="num" style={{ color: Number(r.weight) > 0 ? "var(--lime)" : "#ff8a8a", fontWeight: 800 }}>{Number(r.weight) > 0 ? "+" : ""}{Number(r.weight).toFixed(2)}</td></tr>)}</tbody></table> : <p>The rule list loads from the live rating model.</p>}
        <h2 id="coverage">Basic and Advanced data</h2>
        <p>Not every match is logged in the same detail. Some matches only record goals, assists and cards. We call that <strong>Basic</strong> data. Others also record shots, saves, tackles, passes and more. We call that <strong>Advanced</strong> data.</p>
        <p>When a match has only Basic data, its ratings use less information, and you will see a small <strong>Basic</strong> badge next to them. Advanced actions can only move a rating a limited amount, so a player is never rated far higher just because their match was logged in more detail.</p>
        <h2 id="minutes">Estimated minutes</h2>
        <p>If no lineup was recorded for a match, we do not know exactly who played or for how long. Minutes are then estimated from the match record, and the rating shows an <strong>est.</strong> badge.</p>
        <h2 id="confidence">Rating confidence</h2>
        <p>Each rating carries a confidence level of High, Medium or Low. It depends on how complete the match record is: whether there was a lineup, how much was logged, and whether the result has been verified.</p>
        <h2>Why some players have no rating</h2>
        <p>A rating needs a confirmed lineup and a verified match record. If a match was entered without lineups, or the result is still being checked, ratings appear once the record is complete.</p>
        <h2>Player of the Match and Team of the Week</h2>
        <p>The highest SKOR Rating in a match is shown as the top performer in every match report. Fans can also vote for their Player of the Match for 48 hours after full time, one vote each. Every Monday, the best-rated player in each position over the previous week makes the Team of the Week, which an editor checks before it is published.</p>
        <h2>Spotted a mistake?</h2>
        <p>Ratings follow the match record, so a wrong goal or card means a wrong rating. <Link to="/report-error" style={{ color: "var(--lime)" }}>Tell us</Link> and we will check the record.</p>
        <p style={{ fontSize: 13, color: "var(--mute)" }}>Model: {model?.name || "SKOR Football Rating"}{model?.version ? `, version ${model.version}` : ""}.</p>
      </article>
    </main>
  </NewsShell>;
}
