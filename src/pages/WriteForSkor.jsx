import React from "react";
import { Link } from "react-router-dom";
import RecruitmentPage, { Field, fieldClass } from "@/components/recruitment/RecruitmentPage";
import { AfricaCountrySelect } from "@/components/africa/AfricaInputs";
import { WRITE_FOR_SKOR, WRITER_BEATS } from "@/data/recruitment";

const initial = { full_name: "", email: "", phone: "", country_code: "", city: "", institution: "", beats: "", competitions: "", experience: "", samples: "", bio: "", x_handle: "", website: "" };

export default function WriteForSkor() {
  return (
    <RecruitmentPage
      copy={WRITE_FOR_SKOR}
      kind="writer"
      initial={initial}
      formTitle="Apply to write"
      aside={<p className="text-sm text-white/50">Read our <Link to="/editorial-policy" className="font-bold text-[#BFFE00]">editorial standards</Link> and see the <Link to="/newsroom" className="font-bold text-[#BFFE00]">Newsroom</Link>.</p>}
      renderFields={(form, set) => {
        const beats = form.beats ? form.beats.split(", ") : [];
        const toggle = (b) => set("beats", (beats.includes(b) ? beats.filter((x) => x !== b) : [...beats, b]).join(", "));
        return (
          <>
            <Field label="Full name" required><input required value={form.full_name} onChange={(e) => set("full_name", e.target.value)} className={fieldClass} placeholder="As it should appear on your byline" /></Field>
            <Field label="Email" required><input required type="email" value={form.email} onChange={(e) => set("email", e.target.value)} className={fieldClass} placeholder="Use this email for your SKOR account" /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Phone / WhatsApp"><input value={form.phone} onChange={(e) => set("phone", e.target.value)} className={fieldClass} placeholder="+234…" /></Field>
              <Field label="City"><input value={form.city} onChange={(e) => set("city", e.target.value)} className={fieldClass} /></Field>
            </div>
            <AfricaCountrySelect value={form.country_code} onChange={(code) => set("country_code", code)} className="border-white/10 bg-[#101611] text-white" />
            <Field label="School, campus press or organisation"><input value={form.institution} onChange={(e) => set("institution", e.target.value)} className={fieldClass} /></Field>
            <fieldset>
              <legend className="text-xs text-white/50">What do you want to cover?</legend>
              <div className="mt-2 flex flex-wrap gap-2">{WRITER_BEATS.map((b) => (
                <button type="button" key={b} onClick={() => toggle(b)} aria-pressed={beats.includes(b)} className={`rounded-full border px-3 py-1.5 text-xs font-bold ${beats.includes(b) ? "border-[#BFFE00] bg-[#BFFE00] text-black" : "border-white/15 text-white/70"}`}>{b}</button>
              ))}</div>
            </fieldset>
            <Field label="Competitions you can cover"><input value={form.competitions} onChange={(e) => set("competitions", e.target.value)} className={fieldClass} placeholder="e.g. FUOYE Champions League, Ijebu Premier League" /></Field>
            <Field label="Your writing experience" required><textarea required minLength={20} rows={4} value={form.experience} onChange={(e) => set("experience", e.target.value)} className={fieldClass} placeholder="Where have you written or reported before? Beginners are welcome: tell us what you follow." /></Field>
            <Field label="Links to your writing (up to three)"><textarea rows={3} value={form.samples} onChange={(e) => set("samples", e.target.value)} className={fieldClass} placeholder="One link per line" /></Field>
            <Field label="Short bio for your author page"><textarea rows={3} maxLength={400} value={form.bio} onChange={(e) => set("bio", e.target.value)} className={fieldClass} placeholder="Two sentences about you and what you cover" /></Field>
            <Field label="X (Twitter) handle"><input value={form.x_handle} onChange={(e) => set("x_handle", e.target.value)} className={fieldClass} placeholder="@yourname" /></Field>
          </>
        );
      }}
    />
  );
}
