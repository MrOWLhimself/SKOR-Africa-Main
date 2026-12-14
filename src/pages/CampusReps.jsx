import React from "react";
import { Link } from "react-router-dom";
import RecruitmentPage, { Field, fieldClass } from "@/components/recruitment/RecruitmentPage";
import { AfricaCountrySelect } from "@/components/africa/AfricaInputs";
import { CAMPUS_REPS } from "@/data/recruitment";

const initial = { full_name: "", email: "", phone: "", country_code: "", city: "", institution: "", faculty: "", level: "", campus_competitions: "", involvement: "", motivation: "", socials: "", website: "" };

export default function CampusReps() {
  return (
    <RecruitmentPage
      copy={CAMPUS_REPS}
      kind="campus_rep"
      initial={initial}
      formTitle="Apply to be a Campus Rep"
      aside={<p className="text-sm text-white/50">Prefer writing? <Link to="/write-for-skor" className="font-bold text-[#BFFE00]">Write for SKOR</Link> instead.</p>}
      renderFields={(form, set) => (
        <>
          <Field label="Full name" required><input required value={form.full_name} onChange={(e) => set("full_name", e.target.value)} className={fieldClass} /></Field>
          <Field label="Email" required><input required type="email" value={form.email} onChange={(e) => set("email", e.target.value)} className={fieldClass} /></Field>
          <Field label="Phone / WhatsApp" required><input required minLength={7} value={form.phone} onChange={(e) => set("phone", e.target.value)} className={fieldClass} placeholder="+234…" /></Field>
          <Field label="University, polytechnic or college" required><input required value={form.institution} onChange={(e) => set("institution", e.target.value)} className={fieldClass} placeholder="e.g. Federal University Oye-Ekiti" /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Faculty or department"><input value={form.faculty} onChange={(e) => set("faculty", e.target.value)} className={fieldClass} /></Field>
            <Field label="Level / year"><input value={form.level} onChange={(e) => set("level", e.target.value)} className={fieldClass} placeholder="e.g. 300 level" /></Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="City"><input value={form.city} onChange={(e) => set("city", e.target.value)} className={fieldClass} /></Field>
            <AfricaCountrySelect value={form.country_code} onChange={(code) => set("country_code", code)} className="border-white/10 bg-[#101611] text-white" />
          </div>
          <Field label="Competitions on your campus"><textarea rows={3} value={form.campus_competitions} onChange={(e) => set("campus_competitions", e.target.value)} className={fieldClass} placeholder="Faculty, departmental, hostel or freshers' leagues you know, and who runs them" /></Field>
          <Field label="Your role in campus sport"><input value={form.involvement} onChange={(e) => set("involvement", e.target.value)} className={fieldClass} placeholder="Player, organiser, official, sports media, fan…" /></Field>
          <Field label="Why do you want to be a Campus Rep?" required><textarea required minLength={20} rows={4} value={form.motivation} onChange={(e) => set("motivation", e.target.value)} className={fieldClass} /></Field>
          <Field label="Social media handles"><input value={form.socials} onChange={(e) => set("socials", e.target.value)} className={fieldClass} placeholder="Instagram, X, TikTok" /></Field>
        </>
      )}
    />
  );
}
