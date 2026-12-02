import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { skor } from "@/api/skorClient";
import EntityLink from "@/components/navigation/EntityLink";

const labels = {
  possession: "Possession",
  shots: "Shots",
  shots_on_target: "Shots on target",
  passes: "Passes",
  pass_accuracy: "Pass accuracy",
  tackles: "Tackles",
};

export default function ClubAnalysisReport() {
  const { id } = useParams();
  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["club-analysis-report", id],
    queryFn: () => skor.entities.ClubMatchAnalysis.filter({ id }, "", 1),
    enabled: !!id,
  });
  const report = rows[0];
  const { data: clubs = [] } = useQuery({
    queryKey: ["club-analysis-club", report?.club_id],
    queryFn: () => skor.entities.Club.filter({ id: report.club_id }, "", 1),
    enabled: !!report?.club_id,
  });
  const club = clubs[0];
  if (isLoading)
    return (
      <div className="p-12 text-center text-muted-foreground">
        Loading report...
      </div>
    );
  if (!report)
    return (
      <div className="p-12 text-center">
        <p>Analysis report not found or you do not have access.</p>
        <Link
          className="mt-4 inline-block text-primary"
          to="/club-manager-dashboard"
        >
          Return to club dashboard
        </Link>
      </div>
    );
  return (
    <main className="min-h-screen bg-[#eef1ed] px-4 py-8 text-[#111711] print:bg-white print:p-0">
      <article className="mx-auto max-w-4xl overflow-hidden rounded-3xl bg-white shadow-xl print:max-w-none print:rounded-none print:shadow-none">
        <header className="bg-[#0D1117] p-7 text-white sm:p-10">
          <div className="flex items-start justify-between gap-5">
            <div>
              <p className="text-xs font-black uppercase tracking-[.2em] text-[#BFFE00]">
                SKOR match analysis
              </p>
              <h1 className="mt-2 text-4xl font-black">{report.title}</h1>
              <p className="mt-2 text-white/55">
                {report.match_date || "Date not recorded"} ·{" "}
                {report.opponent_name ||
                  report.result_summary ||
                  "Club performance report"}
              </p>
            </div>
            {club?.logo_url && (
              <img
                src={club.logo_url}
                alt=""
                className="h-20 w-20 rounded-2xl bg-white object-contain p-2"
              />
            )}
          </div>
          <div className="mt-7 flex flex-wrap gap-2 text-xs">
            <span className="rounded-full border border-white/15 px-3 py-1.5">
              {report.formation || "Formation not recorded"}
            </span>
            <span className="rounded-full border border-white/15 px-3 py-1.5 capitalize">
              {report.source_type?.replaceAll("_", " ")}
            </span>
            <span className="rounded-full border border-white/15 px-3 py-1.5 capitalize">
              {report.visibility}
            </span>
          </div>
        </header>
        <div className="space-y-8 p-7 sm:p-10">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-5">
            <div>
              <p className="text-xs uppercase text-black/40">Club</p>
              <EntityLink
                type="club"
                id={club?.id}
                slug={club?.slug}
                className="text-xl font-black hover:text-green-700"
              >
                {club?.name || "Club"}
              </EntityLink>
            </div>
            <p className="text-3xl font-black">
              {report.result_summary || "Match review"}
            </p>
          </div>
          <section>
            <h2 className="text-xl font-black">Performance numbers</h2>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {Object.entries(report.team_metrics || {})
                .filter(([, v]) => v !== "" && v != null)
                .map(([key, value]) => (
                  <div key={key} className="rounded-2xl bg-[#f0f4ee] p-4">
                    <p className="text-2xl font-black">
                      {value}
                      {["possession", "pass_accuracy"].includes(key) ? "%" : ""}
                    </p>
                    <p className="text-xs text-black/45">
                      {labels[key] || key.replaceAll("_", " ")}
                    </p>
                  </div>
                ))}
            </div>
          </section>
          {[
            ["Tactical review", report.tactical_review],
            ["What worked", report.strengths],
            ["Areas to improve", report.improvements],
          ]
            .filter(([, value]) => value)
            .map(([title, value]) => (
              <section key={title}>
                <h2 className="text-xl font-black">{title}</h2>
                <p className="mt-2 whitespace-pre-wrap leading-7 text-black/65">
                  {value}
                </p>
              </section>
            ))}
          <footer className="border-t pt-5 text-xs text-black/40">
            Generated by SKOR Africa. Statistics are displayed according to the
            report source and verification label.
          </footer>
        </div>
      </article>
      <div className="mx-auto mt-5 flex max-w-4xl justify-end gap-2 print:hidden">
        <Button variant="outline" asChild>
          <Link to="/club-manager-dashboard">Back</Link>
        </Button>
        <Button onClick={() => window.print()}>
          <Printer className="mr-2 h-4 w-4" />
          Print or save PDF
        </Button>
      </div>
    </main>
  );
}
