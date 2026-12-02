import React from "react";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";

export default function AuthLayout({ title, subtitle, footer, children, eyebrow = "Your place in the game", storyTitle = "African sport remembers the people who show up.", storyText = "Your matches, clubs, victories and communities deserve a home that keeps the story alive." }) {
  return (
    <main className="min-h-screen bg-[#080B10] text-white lg:grid lg:grid-cols-[1.05fr_.95fr]">
      <section className="hidden lg:flex relative overflow-hidden border-r border-white/10 p-10 xl:p-14 flex-col justify-between">
        <img src="/skor-auth-stadium-v2-1600.webp" srcSet="/skor-auth-stadium-v2-800.webp 800w, /skor-auth-stadium-v2-1600.webp 1586w" sizes="55vw" width="1586" height="715" decoding="async" alt="Footballer walking from the tunnel toward a floodlit stadium" className="absolute inset-0 h-full w-full object-cover object-[22%_100%]" />
        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/60 to-black/35" />
        <div className="relative z-10">
          <Link to="/" className="inline-flex items-center gap-3" aria-label="SKOR Africa home">
            <span className="font-heading text-4xl tracking-[0.16em] text-[#BFFE00]">SKÔR</span>
            <span className="text-[10px] uppercase tracking-[0.28em] text-white/65">Africa</span>
          </Link>
        </div>

        <div className="relative z-10 max-w-xl py-10">
          <p className="text-xs uppercase tracking-[0.24em] text-[#BFFE00] mb-5">{eyebrow}</p>
          <h2 className="font-heading text-5xl xl:text-6xl leading-[0.96] tracking-tight">
            {storyTitle}
          </h2>
          <p className="mt-6 text-base text-white/58 leading-7 max-w-lg">
            {storyText}
          </p>
          <div className="mt-9 h-1 w-20 rounded-full bg-[#BFFE00]" />
        </div>

        <p className="relative z-10 text-xs text-white/60">SKOR Africa Sports Technology</p>
      </section>

      <section className="min-h-screen flex items-center justify-center px-5 py-8 sm:px-8">
        <div className="w-full max-w-[460px]">
          <div className="lg:hidden flex items-center justify-between mb-10">
            <Link to="/" className="font-heading text-3xl tracking-[0.14em] text-[#BFFE00]">SKÔR</Link>
            <Link to="/" className="inline-flex items-center gap-1.5 text-xs text-white/65 hover:text-white"><ArrowLeft className="w-3.5 h-3.5" /> Home</Link>
          </div>

          <div className="relative mb-7 h-40 overflow-hidden rounded-3xl border border-white/10 lg:hidden">
            <img src="/skor-auth-stadium-v2-800.webp" srcSet="/skor-auth-stadium-v2-800.webp 800w, /skor-auth-stadium-v2-1600.webp 1586w" sizes="(max-width: 500px) 100vw, 460px" width="800" height="361" decoding="async" alt="Footballer walking toward a floodlit stadium" className="h-full w-full object-cover object-[50%_85%]" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 to-transparent" />
            <p className="absolute bottom-4 left-4 right-4 text-xs font-semibold uppercase tracking-[0.18em] text-[#BFFE00]">{eyebrow}</p>
          </div>

          <div className="mb-7">
            <h1 className="font-heading text-3xl sm:text-4xl tracking-tight">{title}</h1>
            {subtitle && <p className="text-white/70 mt-2 leading-6">{subtitle}</p>}
          </div>

          <div className="rounded-3xl border border-white/10 bg-[#10141B] p-5 sm:p-7 shadow-2xl shadow-black/20">
            {children}
          </div>
          {footer && <p className="text-center text-sm text-white/65 mt-6">{footer}</p>}
          <p className="text-center text-[11px] leading-5 text-white/60 mt-5">By continuing, you agree to SKOR Africa's terms and privacy policy.</p>
        </div>
      </section>
    </main>
  );
}
