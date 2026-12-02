// Referee workflow: profile, competition pool, match crews, match-day console, reports and ratings.
// Every call goes through a skor_ref_* database function that checks who the caller is.
import { supabase } from "@/lib/supabase";

const call = async (fn, args = {}) => {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message || "Something went wrong");
  return data;
};

export const OFFICIAL_ROLES = [
  ["referee", "Referee"], ["assistant_referee_1", "Assistant referee 1"], ["assistant_referee_2", "Assistant referee 2"],
  ["fourth_official", "Fourth official"], ["reserve_official", "Reserve official"], ["match_commissioner", "Match commissioner"], ["referee_assessor", "Referee assessor"],
];
export const roleLabel = (r) => (OFFICIAL_ROLES.find(([k]) => k === r)?.[1]) || ({ centre_referee: "Referee", assistant_referee: "Assistant referee" }[r]) || String(r || "").replace(/_/g, " ");
export const STATUS_LABEL = { pending: "Awaiting reply", accepted: "Accepted", active: "Confirmed", completed: "Completed", declined: "Declined", invited: "Invited", removed: "Removed" };
export const RIGHTS = [
  ["view", "View only", "Officials see their assignment, line-ups and events, and file the report. The organiser records the match."],
  ["discipline", "Cards and incidents", "The referee can also record yellow and red cards, injuries and incidents during the match."],
  ["full", "Full match", "The referee can record every Match Desk event (goals, cards, substitutions…). The organiser still starts and ends the match."],
];
export const BADGES = ["Grassroots", "Class 3", "Class 2", "Class 1", "State", "National", "FIFA"];

export const refStatus = () => call("skor_ref_status");
export const refDashboard = () => call("skor_ref_dashboard");
export const saveRefProfile = (p) => call("skor_ref_save_profile", { p });
export const respondAssignment = (id, accept, note = null) => call("skor_ref_respond", { p_assignment: id, p_accept: accept, p_note: note });
export const respondInvite = (id, accept) => call("skor_ref_pool_respond", { p_id: id, p_accept: accept });

export const searchReferees = (q, tournamentId) => call("skor_ref_search", { p_q: q, p_tournament: tournamentId || null });
export const loadPool = (tournamentId) => call("skor_ref_pool", { p_tournament: tournamentId });
export const addToPool = (tournamentId, { profileId = null, email = null, name = null, phone = null }) => call("skor_ref_pool_add", { p_tournament: tournamentId, p_profile: profileId, p_email: email, p_name: name, p_phone: phone });
export const removeFromPool = (id) => call("skor_ref_pool_remove", { p_id: id });
export const saveRefSettings = (tournamentId, p) => call("skor_ref_settings_save", { p_tournament: tournamentId, p });

export const loadCrew = (matchId) => call("skor_ref_crew", { p_match_id: matchId });
export const loadFixtureCrews = (tournamentId) => call("skor_ref_fixture_crews", { p_tournament: tournamentId });
export const assignOfficial = (matchId, role, { profileId = null, email = null, name = null, note = null }) => call("skor_ref_assign", { p_match_id: matchId, p_role: role, p_profile: profileId, p_email: email, p_name: name, p_note: note });
export const unassignOfficial = (assignmentId, reason = null) => call("skor_ref_unassign", { p_assignment: assignmentId, p_reason: reason });

export const loadConsole = (matchId) => call("skor_ref_match_console", { p_match_id: matchId });
export const addIncident = (matchId, { type, description, minute = null, severity = "NORMAL", teamId = null, playerId = null }) =>
  call("skor_ref_add_incident", { p_match_id: matchId, p_type: type, p_description: description, p_minute: minute, p_severity: severity, p_team: teamId, p_player: playerId });

export const loadReport = (matchId) => call("skor_ref_report", { p_match_id: matchId });
export const saveReport = (matchId, p, submit = false) => call("skor_ref_report_save", { p_match_id: matchId, p, p_submit: submit });
export const reviewReport = (reportId, accept, note = null) => call("skor_ref_report_review", { p_report: reportId, p_accept: accept, p_note: note });
export const loadReviews = (tournamentId) => call("skor_ref_reviews", { p_tournament: tournamentId });
export const rateOfficial = (matchId, profileId, p) => call("skor_ref_rate", { p_match_id: matchId, p_profile: profileId, p });
export const publicCrew = (matchId) => call("skor_ref_public_crew", { p_match_id: matchId });

export const fmtDate = (d, t) => (d ? `${new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}${t ? ` · ${String(t).slice(0, 5)}` : ""}` : "Date TBC");

// ---------- associations, licences, outside matches, assessments (v287) ----------
export const EXTERNAL_ROLES = [["referee", "Referee"], ["assistant_referee", "Assistant referee"], ["fourth_official", "Fourth official"], ["reserve_official", "Reserve official"], ["match_commissioner", "Match commissioner"], ["referee_assessor", "Referee assessor"]];
export const LEVELS = ["Grassroots / community", "School / university", "State league", "Regional league", "National league", "International", "Friendly"];
export const TRUST = {
  self_reported: { label: "Self-reported", tone: "border-border text-muted-foreground", help: "Your word only. Add proof or ask the organiser to confirm." },
  evidence: { label: "Evidence attached", tone: "border-sky-400/40 text-sky-300", help: "Proof is attached. Waiting for the organiser or your association to confirm." },
  confirmed: { label: "Confirmed", tone: "border-primary/50 text-primary", help: "Confirmed by the organiser, your association or SKOR. Counts in your stats and rating." },
  rejected: { label: "Not confirmed", tone: "border-red-400/40 text-red-300", help: "The organiser or reviewer did not confirm this match." },
};
export const DOC_KINDS = [["appointment", "Appointment letter"], ["report", "Match report"], ["team_sheet", "Team sheet"], ["photo", "Photo"], ["other", "Other"]];
export const ASSESS_CRITERIA = [
  ["control", "Match control and game management"], ["positioning", "Positioning and movement"], ["decisions", "Decision accuracy (counts double)"],
  ["fitness", "Fitness and work rate"], ["teamwork", "Teamwork and communication"],
];
export const DECISIONS = { pending: "Not decided", promote: "Promote", retain: "Retain grade", demote: "Demote" };

export const myCredentials = () => call("skor_ref_credentials");
export const listAssociations = () => call("skor_assoc_list");
export const joinAssociation = (id, memberNo, grade) => call("skor_assoc_join", { p_assoc: id, p_member_no: memberNo || null, p_grade: grade || null });
export const submitLicence = (p) => call("skor_ref_licence_submit", { p });
export const reviewLicence = (id, approve, note = null) => call("skor_assoc_licence_review", { p_licence: id, p_approve: approve, p_note: note });

export const listExternal = () => call("skor_ref_external_list");
export const saveExternal = (p) => call("skor_ref_external_save", { p });
export const deleteExternal = (id) => call("skor_ref_external_delete", { p_match: id });
export const addExternalDocument = (id, path, name, kind) => call("skor_ref_external_add_document", { p_match: id, p_path: path, p_name: name, p_kind: kind });
export const requestConfirmation = (id) => call("skor_ref_external_request", { p_match: id });
export const reviewExternal = (id, approve, note = null) => call("skor_assoc_external_review", { p_match: id, p_approve: approve, p_note: note });
export const confirmView = (token) => call("skor_external_confirm_view", { p_token: token });
export const confirmAnswer = (token, confirm, { note = null, optOut = false, interested = false } = {}) =>
  call("skor_external_confirm", { p_token: token, p_confirm: confirm, p_note: note, p_opt_out: optOut, p_interested: interested });

export const createAssociation = (p) => call("skor_assoc_create", { p });
export const addAssociationStaff = (id, email, role) => call("skor_assoc_add_staff", { p_assoc: id, p_email: email, p_role: role });
export const associationDashboard = (id) => call("skor_assoc_dashboard", { p_assoc: id });
export const updateMember = (memberId, p) => call("skor_assoc_member_update", { p_member: memberId, p });
export const updateAssociation = (id, p) => call("skor_assoc_update", { p_assoc: id, p });
export const loadSeason = (id, season) => call("skor_assoc_season", { p_assoc: id, p_season: String(season) });
export const saveSeason = (id, profileId, season, p) => call("skor_assoc_season_save", { p_assoc: id, p_profile: profileId, p_season: String(season), p });

export const loadLeads = (status = null) => call("skor_leads", { p_status: status });
export const updateLead = (id, status, notes = null) => call("skor_lead_update", { p_id: id, p_status: status, p_notes: notes });

export const loadAssessForm = (matchId) => call("skor_assess_form", { p_match: matchId });
export const saveAssessment = (matchId, officialId, p, submit = false) => call("skor_assess_save", { p_match: matchId, p_official: officialId, p, p_submit: submit });
export const loadCommReport = (matchId) => call("skor_comm_report", { p_match: matchId });
export const saveCommReport = (matchId, p, submit = false) => call("skor_comm_report_save", { p_match: matchId, p, p_submit: submit });
export const reviewCommReport = (id, accept, note = null) => call("skor_comm_report_review", { p_report: id, p_accept: accept, p_note: note });
export const publicOfficialProfile = (id) => call("skor_ref_public_profile", { p_id: id });

// Private evidence (licences, outside-match proof): <user id>/<folder>/<file>. Read through short signed links.
const EVIDENCE = "official-evidence";
export async function uploadEvidence(file, folder = "proof") {
  if (!file) throw new Error("Choose a file");
  if (file.size > 10 * 1024 * 1024) throw new Error("Files must be 10 MB or smaller");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Sign in first");
  const ext = (file.name.split(".").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "bin";
  const path = `${user.id}/${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage.from(EVIDENCE).upload(path, file, { contentType: file.type || "application/octet-stream", upsert: false });
  if (error) throw new Error(error.message || "Upload failed");
  return path;
}
export async function openEvidence(path) {
  // Open the tab before the await so phone browsers don't block it as a pop-up.
  const w = globalThis.open("", "_blank");
  if (w) w.opener = null;
  const { data, error } = await supabase.storage.from(EVIDENCE).createSignedUrl(path, 300);
  if (error) { w?.close(); throw new Error(error.message || "Could not open the file"); }
  if (w) w.location.href = data.signedUrl; else globalThis.location.assign(data.signedUrl);
}
export const licenceState = (l) => !l ? null : l.status !== "verified" ? l.status : (l.expires_on && new Date(l.expires_on) < new Date() ? "expired" : "verified");
