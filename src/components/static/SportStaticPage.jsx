import React, { useEffect } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowRight, CircleDot } from "lucide-react";
import Footer from "@/components/layout/Footer";

export function SportStaticPage({
  eyebrow = "SKÔR AFRICA",
  title,
  intro,
  updated,
  sections = [],
  children,
  cta,
}) {
  useEffect(() => {
    if (title) document.title = `${title} | Skôr Africa`;
  }, [title]);

  return (
    <div className="min-h-screen bg-[#0D1117] text-white">
      <section className="relative overflow-hidden border-b border-white/10">
        <div className="absolute inset-0 pointer-events-none" style={{
          backgroundImage: "linear-gradient(rgba(255,255,255,.035) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.035) 1px, transparent 1px)",
          backgroundSize: "56px 56px",
        }} />
        <div className="absolute -top-32 right-[-80px] h-80 w-80 rounded-full bg-[#BFFE00]/10 blur-3xl pointer-events-none" />
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 lg:py-20 relative">
          <Link to="/" className="inline-flex items-center gap-2 text-xs font-semibold tracking-wide text-white/50 hover:text-[#BFFE00] transition-colors mb-10">
            <ArrowLeft className="w-4 h-4" /> BACK TO SKÔR
          </Link>
          <div className="flex items-center gap-2 mb-4 text-[#BFFE00]">
            <CircleDot className="w-3.5 h-3.5" />
            <span className="text-[11px] font-black tracking-[0.2em] uppercase">{eyebrow}</span>
          </div>
          <h1 className="font-heading text-5xl sm:text-6xl lg:text-8xl leading-[0.92] tracking-wide max-w-5xl uppercase">{title}</h1>
          {intro && <p className="mt-6 max-w-3xl text-base sm:text-lg leading-8 text-white/60">{intro}</p>}
          {updated && <p className="mt-6 text-[11px] font-semibold tracking-[0.15em] uppercase text-white/35">Last updated: {updated}</p>}
        </div>
      </section>

      <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
        {children ? children : (
          <div className="space-y-12">
            {sections.map((section, index) => (
              <article key={`${section.heading}-${index}`} className="grid gap-5 md:grid-cols-[190px_1fr] md:gap-10 border-b border-white/8 pb-10 last:border-b-0">
                <div>
                  <p className="font-heading text-2xl tracking-wide text-white uppercase">{section.heading}</p>
                </div>
                <div className="space-y-4 text-[15px] sm:text-base leading-7 text-white/62">
                  {section.paragraphs?.map((p, i) => <p key={i}>{p}</p>)}
                  {section.list?.length ? (
                    <ul className="space-y-2.5 pt-1">
                      {section.list.map((item, i) => (
                        <li key={i} className="flex gap-3">
                          <span className="mt-2 h-1.5 w-1.5 rounded-full bg-[#BFFE00] shrink-0" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        )}

        {cta && (
          <div className="mt-14 rounded-2xl border border-[#BFFE00]/20 bg-[#BFFE00]/[0.05] p-6 sm:p-8 flex flex-col sm:flex-row gap-5 sm:items-center sm:justify-between">
            <div>
              <p className="font-heading text-3xl tracking-wide uppercase">{cta.title}</p>
              {cta.text && <p className="text-sm text-white/55 mt-2 max-w-2xl leading-6">{cta.text}</p>}
            </div>
            {cta.to && (
              <Link to={cta.to} className="inline-flex items-center justify-center gap-2 rounded-full bg-[#BFFE00] text-[#0D1117] px-5 py-3 text-xs font-black tracking-wide whitespace-nowrap">
                {cta.label || "CONTINUE"} <ArrowRight className="w-4 h-4" />
              </Link>
            )}
            {cta.href && (
              <a href={cta.href} target="_blank" rel="noreferrer" className="inline-flex items-center justify-center gap-2 rounded-full bg-[#BFFE00] text-[#0D1117] px-5 py-3 text-xs font-black tracking-wide whitespace-nowrap">
                {cta.label || "CONTINUE"} <ArrowRight className="w-4 h-4" />
              </a>
            )}
          </div>
        )}
      </section>
      <Footer />
    </div>
  );
}

export function StatBlock({ value, label }) {
  return (
    <div className="border-l-2 border-[#BFFE00] pl-4">
      <div className="font-heading text-4xl sm:text-5xl tracking-wide">{value}</div>
      <div className="mt-1 text-[10px] font-bold tracking-[0.15em] uppercase text-white/40">{label}</div>
    </div>
  );
}
