import React, { useState } from "react";
import { Link } from "react-router-dom";
import { usePageMeta } from "@/hooks/usePageMeta";
import ApplicationsReview from "@/components/recruitment/ApplicationsReview";

const TABS = [
  ["campus_rep", "Campus Reps", "Applications from skor.africa/campus-reps. Contact shortlisted students by email or WhatsApp, then approve the reps you onboard.", "/campus-reps"],
  ["writer", "Writers", "Applications from skor.africa/write-for-skor. Approving creates the writer's author page and newsroom access; they need a SKOR account with the same email.", "/write-for-skor"],
];

/** /admin/applications: Campus Rep and Write for SKOR applications. */
export default function AdminApplications() {
  usePageMeta({ title: "Applications | SKOR admin", description: "Campus Rep and writer applications.", robots: "noindex, nofollow" });
  const [tab, setTab] = useState(() => (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("type") === "writer" ? "writer" : "campus_rep"));
  const current = TABS.find((t) => t[0] === tab);
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8">
      <header>
        <p className="text-xs font-black uppercase tracking-[.2em] text-primary">SKOR admin · people</p>
        <h1 className="font-heading text-4xl">Applications</h1>
        <div className="mt-4 flex gap-2">{TABS.map(([k, l]) => <button key={k} type="button" onClick={() => setTab(k)} className={`rounded-full border px-4 py-1.5 text-sm font-bold ${tab === k ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>{l}</button>)}</div>
      </header>
      <ApplicationsReview key={tab} kind={tab} title={current[1]} intro={<>{current[2]} <Link to={current[3]} className="underline">View the public page</Link>.</>} />
    </div>
  );
}
