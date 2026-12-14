import { supabase } from "@/lib/supabase";
import { submitContactForm } from "@/lib/contactV44";

const LABEL = { writer: "Write for SKOR", campus_rep: "Campus Rep" };

// Saves the application, then emails the SKOR inbox through the contact form service.
// The email is a courtesy alert: the application is already stored if it fails.
export async function submitApplication(kind, form) {
  const { data, error } = await supabase.rpc("skor_apply", { p_kind: kind, p_data: form });
  if (error) throw new Error(error.message || "Your application could not be sent.");
  const lines = Object.entries(form)
    .filter(([k, v]) => v && !["website", "full_name", "email", "phone", "country_code"].includes(k))
    .map(([k, v]) => `${k.replace(/_/g, " ")}: ${v}`);
  submitContactForm({
    name: form.full_name, email: form.email, phone: form.phone, country_code: form.country_code,
    organisation: form.institution || "", subject: `${LABEL[kind]} application`,
    message: [`New ${LABEL[kind]} application. Review it in SKOR (${kind === "writer" ? "Newsroom > Staff" : "/admin/applications"}).`, "", ...lines].join("\n"),
  }).catch(() => {});
  return data;
}

export async function listApplications(kind) {
  const { data, error } = await supabase.rpc("skor_applications_list", { p_kind: kind });
  if (error) throw error;
  return data || [];
}

export async function reviewApplication(id, status, note) {
  const { data, error } = await supabase.rpc("skor_application_review", { p_id: id, p_status: status, p_note: note || null });
  if (error) throw error;
  return data;
}
