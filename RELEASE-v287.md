# SKOR Africa v287: referees' associations, outside matches, assessors and commissioners

Run `supabase/migrations/20261118370000_official_associations.sql` (also appended to
SKOR-run-in-supabase-sql-editor.sql under "v287") after v286.

## Referees
- /referee/records: matches officiated outside SKOR. Match, competition and organiser details; private proof
  (appointment letter, report, team sheet, photo) in the new private bucket `official-evidence`.
  Trust levels: self-reported, evidence attached, confirmed, not confirmed. Only confirmed matches count in
  totals, finals, SKOR rating and the season count, and they show on the public profile.
- Organiser confirmation by email: "Ask organiser to confirm" sends a one-tap link (no account needed) only when the
  referee ticks that the organiser agreed to be contacted. At most 3 emails per match, 3 days apart; opted-out
  organisers are never emailed again.
- /referee/credentials: join an association, submit a licence (number, grade, dates, document) for association
  verification, yearly assessment results, private assessor feedback.
- Dashboard: links to the new pages and the association workspace; commissioner report and "Assess officials"
  buttons per assignment; "Reports due" now covers commissioner reports and assessments; new record tiles
  (assessor mark, as commissioner, outside SKOR confirmed, assessments given).
- Fix: the report form's text boxes (v286) lost focus after each letter. Fixed, and the new forms avoid it.

## Organisers of outside competitions
- /confirm-official/:token (public): confirm or correct the match, opt out, or ask to hear about SKOR. The page and
  email introduce SKOR (free fixtures, live scores, referee crews, graphics). One lead per competition.

## Associations
- /association/:id workspace for association admins, secretaries and assessors:
  overview (members, licences, outside matches to review, top members, incidents in members' matches),
  members (approve, decline, suspend, grade, role, add by email with invitation, CSV),
  licences (open document, verify or reject with a note, expiring within 60 days),
  outside matches (confirm or not confirmed),
  yearly assessment (matches and assessor practical mark from SKOR; fitness, laws exam, CPD; promote, retain or
  demote, which updates the grade; CSV), settings (grades, fitness test, contact, logo).
- A verified licence sets the verified badge, grade and association on the referee profile, and shows on the public
  profile and the digital ID ("LICENCE VALID / EXPIRED" with the expiry date).

## Assessors and commissioners
- New crew role "Referee assessor" (organisers assign it like other crew slots; it cannot be combined with another
  role in the same match and never appears in the public crew).
- /referee/assess/:matchId: the assessor marks each official (control, positioning, decisions ×2, fitness,
  teamwork) with incidents and development points. Private to the official, association and organiser.
- /referee/commissioner/:matchId: commissioner report (timing, attendance, 8-point checklist, incidents, security,
  officials, summary, recommendation: no action / warning / disciplinary). Organiser accepts or returns it.
- Organiser "Reports & ratings" shows commissioner report status and the assessment count per match.
- SKOR rating: assessor marks weigh 60% and organiser ratings 40% when both exist; commissioner reports count with
  referee reports.

## SKOR admin
- /admin/associations: create the pilot association and appoint its first admin by email (Admin page links).
- /admin/competition-leads: deduplicated outside competitions with organiser contact (consented only), referees and
  matches reported, status (new, contacted, wants a demo, joined, not interested, opted out), notes, CSV. A lead is
  marked "joined" automatically when that organiser's email creates a competition on SKOR.

## Not built yet (phase 4)
- Officials on request (organisers request a crew from an association) and match fee payments.
- Referee reward credit when an introduced organiser joins: the join is tracked on the lead, but the credit itself
  is not issued.
