import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.107.0";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });
const text = (value: FormDataEntryValue | null) => String(value ?? "").trim();
const normEmail = (value: string) => value.trim().toLowerCase();
const normPhone = (value: string) => value.replace(/[^0-9+]/g, "").replace(/^0/, "+234");
const slug = (value: string) => value.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ success: false, error: "Method not allowed" }, 405);
  try {
    const db = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false, autoRefreshToken: false } });
    const form = await req.formData();
    const institutionSlug = text(form.get("institution_slug"));
    const sessionCode = text(form.get("session_code"));
    const fullName = text(form.get("full_name"));
    const email = normEmail(text(form.get("email")));
    const phone = normPhone(text(form.get("phone")));
    const matricNumber = text(form.get("matric_number")).toUpperCase();
    const facultyUnitId = text(form.get("faculty_unit_id"));
    const departmentUnitId = text(form.get("department_unit_id"));
    const academicLevel = text(form.get("academic_level"));
    const gender = text(form.get("gender")) || null;
    const sports = JSON.parse(text(form.get("sports")) || "[]");
    const positionOrEvent = text(form.get("position_or_event")) || null;
    const photo = form.get("photo");
    if (!institutionSlug || !sessionCode || !fullName || !email || !phone || !matricNumber || !facultyUnitId || !departmentUnitId || !academicLevel) throw new Error("Complete every required field");
    if (!Array.isArray(sports) || sports.length === 0) throw new Error("Select at least one sport");
    if (!(photo instanceof File) || photo.size === 0) throw new Error("Profile photo is required");
    if (photo.size > 5 * 1024 * 1024) throw new Error("Profile photo must be 5MB or smaller");
    if (!["image/jpeg", "image/png", "image/webp"].includes(photo.type)) throw new Error("Profile photo must be JPG, PNG or WEBP");

    const { data: institution, error: institutionError } = await db.from("institution_profiles").select("id,status").eq("slug", institutionSlug).eq("status", "active").single();
    if (institutionError || !institution) throw new Error("Institution registration is unavailable");
    const { data: session } = await db.from("academic_sessions").select("id").eq("institution_id", institution.id).eq("session_code", sessionCode).eq("status", "active").single();
    if (!session) throw new Error("Academic session is unavailable");
    const { data: units } = await db.from("institution_units").select("id,institution_id,parent_unit_id,unit_type").in("id", [facultyUnitId, departmentUnitId]);
    const faculty = units?.find((u) => u.id === facultyUnitId);
    const department = units?.find((u) => u.id === departmentUnitId);
    if (!faculty || !department || faculty.unit_type !== "faculty" || department.unit_type !== "department" || department.parent_unit_id !== faculty.id || faculty.institution_id !== institution.id || department.institution_id !== institution.id) throw new Error("Faculty and Department selection is invalid");

    const { data: duplicate } = await db.from("institution_athlete_registrations").select("id,sport_person_id,claim_status").eq("institution_id", institution.id).eq("academic_session_id", session.id).eq("matric_number", matricNumber).maybeSingle();
    if (duplicate) return json({ success: true, duplicate: true, registration_id: duplicate.id, sport_person_id: duplicate.sport_person_id, claim_status: duplicate.claim_status });

    const fileExt = photo.type === "image/png" ? "png" : photo.type === "image/webp" ? "webp" : "jpg";
    const objectKey = `athletes/${institution.id}/${session.id}/${crypto.randomUUID()}.${fileExt}`;
    const { error: uploadError } = await db.storage.from("institution-public").upload(objectKey, photo, { contentType: photo.type, upsert: false });
    if (uploadError) throw uploadError;
    const photoUrl = db.storage.from("institution-public").getPublicUrl(objectKey).data.publicUrl;
    const { data: media, error: mediaError } = await db.from("media_assets").insert({ url: photoUrl, media_type: "image", mime_type: photo.type, file_size: photo.size, object_key: objectKey, original_filename: photo.name, visibility: "public", source_type: "institution_registration", source_metadata: { institution_id: institution.id, academic_session_id: session.id } }).select("id").single();
    if (mediaError) throw mediaError;

    let person: { id: string; full_name: string; user_id?: string | null } | null = null;
    let resolutionStatus = "created";
    let resolutionMethod = "new_canonical_identity";
    let confidence = 1;
    const { data: priorMembership } = await db.from("institution_academic_memberships").select("sport_person_id,sport_people(id,full_name,user_id)").eq("institution_id", institution.id).eq("matric_number", matricNumber).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (priorMembership?.sport_people) {
      person = priorMembership.sport_people as unknown as typeof person;
      resolutionStatus = "matched"; resolutionMethod = "institution_matric_number"; confidence = 1;
    } else {
      const { data: candidates } = await db.from("sport_people").select("id,full_name,user_id,email_normalized,phone_normalized").or(`email_normalized.eq.${email},phone_normalized.eq.${phone}`).eq("status", "active").limit(10);
      const exact = candidates?.filter((p) => p.full_name.trim().toLowerCase() === fullName.trim().toLowerCase()) ?? [];
      if (exact.length === 1) { person = exact[0]; resolutionStatus = "matched"; resolutionMethod = "contact_and_name"; confidence = 0.95; }
      else if ((candidates?.length ?? 0) > 0) { resolutionStatus = "review_required"; resolutionMethod = "ambiguous_contact"; confidence = 0.5; }
    }
    if (!person) {
      const { data, error } = await db.from("sport_people").insert({ full_name: fullName, gender, photo_url: photoUrl, email_normalized: email, phone_normalized: phone, nationality: "Nigeria" }).select("id,full_name,user_id").single();
      if (error) throw error;
      person = data;
    }
    const publicSlug = `${slug(person.full_name)}-${person.id.slice(0, 8)}`;
    const { data: existingProfile } = await db.from("player_profiles").select("id").eq("sport_person_id", person.id).maybeSingle();
    if (!existingProfile) await db.from("player_profiles").insert({ sport_person_id: person.id, full_name: person.full_name, photo_url: photoUrl, public_slug: publicSlug, is_public: true, verification_status: "unverified" });

    const { data: registration, error: regError } = await db.from("institution_athlete_registrations").insert({ institution_id: institution.id, academic_session_id: session.id, faculty_unit_id: faculty.id, department_unit_id: department.id, full_name: fullName, email, phone, matric_number: matricNumber, gender, academic_level: academicLevel, sports, position_or_event: positionOrEvent, profile_media_asset_id: media.id, sport_person_id: person.id, identity_resolution_status: resolutionStatus, identity_confidence: confidence, identity_resolution_method: resolutionMethod, claim_status: "pending_confirmation", status: "accepted", processed_at: new Date().toISOString() }).select("id").single();
    if (regError) throw regError;
    await db.from("institution_academic_memberships").insert({ institution_id: institution.id, academic_session_id: session.id, sport_person_id: person.id, faculty_unit_id: faculty.id, department_unit_id: department.id, matric_number: matricNumber, academic_level: academicLevel, status: "active", source_registration_id: registration.id });
    await db.from("institution_athlete_eligibility").upsert({ institution_id: institution.id, academic_session_id: session.id, sport_person_id: person.id, verification_status: "pending" }, { onConflict: "institution_id,academic_session_id,sport_person_id" });
    await db.from("institution_athlete_claims").insert({ registration_id: registration.id, sport_person_id: person.id, intended_email_normalized: email, status: "pending_confirmation", expires_at: new Date(Date.now() + 30 * 86400000).toISOString() });
    await db.from("institution_audit_log").insert({ institution_id: institution.id, action: "athlete_registration_processed", target_type: "institution_athlete_registrations", target_id: registration.id, new_value: { sport_person_id: person.id, resolution_status: resolutionStatus, resolution_method: resolutionMethod } });
    return json({ success: true, registration_id: registration.id, sport_person_id: person.id, claim_status: "pending_confirmation", identity_resolution_status: resolutionStatus });
  } catch (error) {
    return json({ success: false, error: error instanceof Error ? error.message : String(error) }, 400);
  }
});
