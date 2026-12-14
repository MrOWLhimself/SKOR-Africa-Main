import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { usePageMeta } from "@/hooks/usePageMeta";
import { SportStaticPage } from "@/components/static/SportStaticPage";
import { EDITORIAL_INTRO, EDITORIAL_SECTIONS, EDITORIAL_UPDATED, NEWSROOM_EMAIL } from "@/data/editorialPolicy";

const URL = "https://skor.africa/editorial-policy";

export default function EditorialPolicy() {
  usePageMeta({
    title: "Editorial Standards and Corrections | SKOR Africa Newsroom",
    description: "Who publishes the SKOR Africa Newsroom, how match reports and stories are made and checked, our independence rules and how to request a correction.",
    url: URL,
    structuredData: {
      "@context": "https://schema.org",
      "@type": "NewsMediaOrganization",
      "@id": "https://skor.africa/#organization",
      name: "SKOR Africa",
      url: "https://skor.africa/",
      logo: "https://skor.africa/icon-512.png",
      email: NEWSROOM_EMAIL,
      publishingPrinciples: URL,
      correctionsPolicy: `${URL}#corrections`,
      verificationFactCheckingPolicy: `${URL}#accuracy`,
      ownershipFundingInfo: `${URL}#who-we-are`,
      masthead: `${URL}#team`,
    },
  });
  const { data: team = [] } = useQuery({
    queryKey: ["newsroom-team"],
    staleTime: 600000,
    queryFn: async () => {
      const { data, error } = await supabase.from("newsroom_authors").select("slug,display_name,bio,photo_url,is_house,is_active").eq("is_active", true).order("is_house", { ascending: false });
      return error ? [] : data || [];
    },
  });

  return (
    <SportStaticPage eyebrow="SKOR AFRICA NEWSROOM" title="Editorial Standards" intro={EDITORIAL_INTRO} updated={EDITORIAL_UPDATED}>
      <div className="space-y-12">
        {EDITORIAL_SECTIONS.map((section) => (
          <article key={section.id} id={section.id} className="grid scroll-mt-24 gap-5 border-b border-white/8 pb-10 md:grid-cols-[190px_1fr] md:gap-10">
            <h2 className="font-heading text-2xl uppercase tracking-wide text-white">{section.heading}</h2>
            <div className="space-y-4 text-[15px] leading-7 text-white/62 sm:text-base">
              {section.paragraphs?.map((p) => <p key={p}>{p}</p>)}
              {section.list?.length ? (
                <ul className="space-y-2.5">
                  {section.list.map((item) => (
                    <li key={item} className="flex gap-3"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#BFFE00]" /><span>{item}</span></li>
                  ))}
                </ul>
              ) : null}
              {section.id === "corrections" && (
                <div className="flex flex-wrap gap-3 pt-2">
                  <Link to="/report-error" className="rounded-full bg-[#BFFE00] px-4 py-2 text-xs font-black text-black">Report an error</Link>
                  <Link to="/contact" className="rounded-full border border-white/15 px-4 py-2 text-xs font-bold hover:border-[#BFFE00]/40">Contact form</Link>
                  <a href={`mailto:${NEWSROOM_EMAIL}`} className="rounded-full border border-white/15 px-4 py-2 text-xs font-bold hover:border-[#BFFE00]/40">{NEWSROOM_EMAIL}</a>
                </div>
              )}
            </div>
          </article>
        ))}

        <article id="team" className="grid scroll-mt-24 gap-5 md:grid-cols-[190px_1fr] md:gap-10">
          <h2 className="font-heading text-2xl uppercase tracking-wide text-white">Newsroom team</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {team.map((a) => (
              <Link key={a.slug} to={`/newsroom/author/${a.slug}`} className="flex gap-4 rounded-xl border border-white/8 bg-white/[0.015] p-4 hover:border-[#BFFE00]/40">
                {a.photo_url ? <img src={a.photo_url} alt="" className="h-12 w-12 shrink-0 rounded-full object-cover" loading="lazy" /> : <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#BFFE00]/10 font-black text-[#BFFE00]">{(a.display_name || "S").slice(0, 1)}</span>}
                <span>
                  <span className="block font-bold text-white">{a.display_name}</span>
                  <span className="mt-1 block text-sm leading-6 text-white/55">{a.is_house ? "Match reports and data stories built from official match records." : (a.bio || "Reporter, SKOR Africa Newsroom")}</span>
                </span>
              </Link>
            ))}
            {!team.length && <p className="text-white/50">See every byline on the <Link to="/newsroom" className="text-[#BFFE00]">Newsroom</Link>.</p>}
          </div>
        </article>
      </div>
    </SportStaticPage>
  );
}
