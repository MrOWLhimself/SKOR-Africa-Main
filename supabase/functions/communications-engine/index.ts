import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.107.0";
import webpush from "npm:web-push@3.6.7";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization,apikey,content-type,x-client-info,x-internal-secret,mailtrap-signature", "Access-Control-Allow-Methods": "GET,POST,OPTIONS" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });
const admin = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const validEmail = (value: unknown) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || "").trim());
const phone = (value: unknown) => { const digits = String(value || "").replace(/\D/g, ""); return digits.startsWith("0") ? `234${digits.slice(1)}` : digits; };
// A usable mobile number in international form (Nigerian numbers must be 234 + 10 digits).
const mobile = (value: unknown) => { const p = phone(value); if (p.startsWith("234")) return /^234[789]\d{9}$/.test(p) ? p : ""; return p.length >= 10 && p.length <= 15 ? p : ""; };
// WhatsApp needs an approved template to start a conversation; SMS goes through Termii.
const whatsappReady = () => !!(Deno.env.get("WHATSAPP_ACCESS_TOKEN") && Deno.env.get("WHATSAPP_PHONE_NUMBER_ID") && Deno.env.get("WHATSAPP_TEMPLATE_NAME"));
const smsReady = () => !!(Deno.env.get("TERMII_API_KEY") && Deno.env.get("TERMII_SENDER_ID"));
// "phone" in a trigger's channels = WhatsApp when configured, otherwise SMS, otherwise not sent at all.
const phoneChannel = () => (whatsappReady() ? "whatsapp" : smsReady() ? "sms" : null);
const oneLine = (value: unknown, max: number) => String(value ?? "").replace(/[\r\n\t]+/g, " ").replace(/ {4,}/g, "   ").trim().slice(0, max);
const escapeHtml = (value: unknown) => String(value ?? "").replace(/[&<>\"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[c]!));
const valueAt = (source: Record<string, unknown>, path: string) => path.split(".").reduce((value: any, key) => value == null ? "" : value[key], source as any);
const render = (template: string | null | undefined, variables: Record<string, unknown>) => String(template || "").replace(/{{\s*([\w.]+)\s*}}/g, (_, path) => String(valueAt(variables, path) ?? ""));
// Only https image links from our own storage or site are attached to messages.
const httpsUrl = (value: unknown) => { const v = String(value || "").trim(); return /^https:\/\/(cqnvtzzenifzeojeotcx\.supabase\.co|skor\.africa)\//.test(v) ? v : ""; };
const plain = (value: string) => value.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const branded = ({ preheader, title, body, buttonLabel, buttonUrl, unsubscribeUrl }: any) => `<!doctype html><html><body style="margin:0;background:#0d1117;color:#fff;font-family:Arial,sans-serif"><div style="display:none;max-height:0;overflow:hidden">${escapeHtml(preheader)}</div><table width="100%" cellpadding="0" cellspacing="0" style="background:#0d1117;padding:28px 12px"><tr><td align="center"><table width="100%" cellpadding="0" cellspacing="0" style="max-width:620px;background:#151b23;border:1px solid #29313b;border-radius:20px;overflow:hidden"><tr><td style="padding:28px"><p style="color:#bffe00;font-size:12px;font-weight:800;letter-spacing:2px;margin:0 0 18px">SKOR AFRICA</p><h1 style="font-size:30px;line-height:1.15;margin:0 0 16px">${escapeHtml(title)}</h1><div style="color:#d4d9df;font-size:15px;line-height:1.75">${body}</div>${buttonUrl ? `<p style="margin:26px 0 4px"><a href="${escapeHtml(buttonUrl)}" style="display:inline-block;background:#bffe00;color:#0d1117;text-decoration:none;font-weight:800;padding:13px 20px;border-radius:10px">${escapeHtml(buttonLabel || "Open SKOR Africa")}</a></p>` : ""}</td></tr><tr><td style="padding:18px 28px;border-top:1px solid #29313b;color:#7f8996;font-size:12px">Powering African sport data.${unsubscribeUrl ? ` <a href="${escapeHtml(unsubscribeUrl)}" style="color:#9ba5b1">Unsubscribe from marketing emails</a>.` : ""}</td></tr></table></td></tr></table></body></html>`;

type Recipient = { user_id?: string | null; name?: string | null; email?: string | null; phone?: string | null; telegram_chat_id?: string | number | null; push_token?: string | null; push_provider?: string | null };

async function authorized(req: Request, client: ReturnType<typeof admin>) {
  const internal = req.headers.get("x-internal-secret");
  const expected = Deno.env.get("COMMUNICATIONS_INTERNAL_SECRET") || Deno.env.get("TELEGRAM_WEBHOOK_SECRET");
  if (expected && internal === expected) return { internal: true, user: null };
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data } = await client.auth.getUser(token);
  if (!data.user) return null;
  const { data: row } = await client.from("app_users").select("role").eq("id", data.user.id).maybeSingle();
  if (!["admin", "super_admin"].includes(String(row?.role || "").toLowerCase())) return null;
  return { internal: false, user: data.user };
}

async function addPushRecipients(client: ReturnType<typeof admin>, recipients: Recipient[]) {
  const userIds = [...new Set(recipients.map(r => r.user_id).filter(Boolean))] as string[];
  if (!userIds.length) return recipients;
  const { data } = await client.from("push_subscriptions").select("user_id,provider,token").in("user_id", userIds).eq("is_active", true);
  const byUser = new Map(recipients.filter(r => r.user_id).map(r => [r.user_id, r]));
  return [...recipients, ...(data || []).map(row => ({ ...(byUser.get(row.user_id) || {}), user_id: row.user_id, push_token: row.token, push_provider: row.provider }))];
}

async function resolveRecipients(client: ReturnType<typeof admin>, event: any, strategy: string): Promise<Recipient[]> {
  const payload = event.payload || {};
  let recipients: Recipient[] = [];
  if (strategy === "match_participants" && event.match_id) {
    const { data: match } = await client.from("matches").select("home_team_id,away_team_id,tournament_id").eq("id", event.match_id).maybeSingle();
    const teamIds = [match?.home_team_id, match?.away_team_id].filter(Boolean);
    const [players, teams, officials, telegram] = await Promise.all([
      teamIds.length ? client.from("tournament_players").select("display_name,player_email,player_phone,claimed_by_user_id").in("team_id", teamIds) : Promise.resolve({ data: [] }),
      teamIds.length ? client.from("teams").select("name,manager_email,manager_user_id,captain_whatsapp").in("id", teamIds) : Promise.resolve({ data: [] }),
      client.from("match_assignments").select("user_id,user_email,role").eq("match_id", event.match_id).eq("status", "active"),
      client.from("telegram_subscribers").select("chat_id").eq("tournament_id", event.tournament_id || match?.tournament_id),
    ]);
    recipients = [
      ...(players.data || []).map((r: any) => ({ user_id: r.claimed_by_user_id, name: r.display_name, email: r.player_email, phone: r.player_phone })),
      ...(teams.data || []).map((r: any) => ({ user_id: r.manager_user_id, name: `${r.name} manager`, email: r.manager_email, phone: r.captain_whatsapp })),
      ...(officials.data || []).map((r: any) => ({ user_id: r.user_id, name: r.role || "Match official", email: r.user_email })),
      ...(telegram.data || []).map((r: any) => ({ telegram_chat_id: r.chat_id })),
    ];
  } else if (strategy === "player_and_manager") {
    const [playerResult, teamResult, telegramResult] = await Promise.all([
      payload.player_id ? client.from("tournament_players").select("display_name,player_email,player_phone,claimed_by_user_id,team_id").eq("id", payload.player_id).maybeSingle() : Promise.resolve({ data: null }),
      payload.team_id ? client.from("teams").select("name,manager_email,manager_user_id,captain_whatsapp").eq("id", payload.team_id).maybeSingle() : Promise.resolve({ data: null }),
      client.from("telegram_subscribers").select("chat_id").or([payload.player_id ? `player_id.eq.${payload.player_id}` : "", payload.team_id ? `team_id.eq.${payload.team_id}` : "", event.tournament_id ? `tournament_id.eq.${event.tournament_id}` : ""].filter(Boolean).join(",")),
    ]);
    const p: any = playerResult.data, t: any = teamResult.data;
    recipients = [
      p && { user_id: p.claimed_by_user_id, name: p.display_name, email: p.player_email, phone: p.player_phone },
      t && { user_id: t.manager_user_id, name: `${t.name} manager`, email: t.manager_email, phone: t.captain_whatsapp },
      ...(telegramResult.data || []).map((r: any) => ({ telegram_chat_id: r.chat_id })),
    ].filter(Boolean) as Recipient[];
  } else if (strategy === "official") {
    const { data: assignment } = await client.from("match_assignments").select("user_id,user_email,role,referee_profile_id").eq("id", payload.assignment_id).maybeSingle();
    const { data: profile } = assignment?.referee_profile_id ? await client.from("referee_profiles").select("full_name,email,phone,whatsapp,user_id").eq("id", assignment.referee_profile_id).maybeSingle() : { data: null };
    recipients = [{ user_id: profile?.user_id || assignment?.user_id, name: profile?.full_name || assignment?.role, email: profile?.email || assignment?.user_email, phone: profile?.whatsapp || profile?.phone }];
  } else if (strategy === "club_manager") {
    const {data: club,error} = await client.from("clubs").select("name,manager_email,owner_email,manager_user_id,owner_user_id").eq("id",event.club_id || payload.club_id).maybeSingle();
    if(error) throw error;
    if(club) {
      const {data: roles,error: roleError}=await client.from("club_roles").select("user_id,user_email").eq("club_id",event.club_id || payload.club_id).eq("role","manager").eq("status","active");
      if(roleError) throw roleError;
      const managers=(roles || []).filter((r:any)=>validEmail(r.user_email));
      recipients=managers.length?managers.map((r:any)=>({user_id:r.user_id,name:`${club.name} manager`,email:r.user_email})):[{user_id:club.manager_user_id || club.owner_user_id || null,name:`${club.name} manager`,email:club.manager_email || club.owner_email}];
    }
  } else if (strategy === "team_manager") {
    const { data: team } = await client.from("teams").select("name,manager_email,manager_user_id,captain_whatsapp").eq("id", payload.team_id).maybeSingle();
    if (team) recipients = [{ user_id: team.manager_user_id, name: `${team.name} manager`, email: team.manager_email, phone: team.captain_whatsapp }];
  }
  return addPushRecipients(client, recipients);
}

function addressFor(channel: string, recipient: Recipient) {
  if (channel === "email") return validEmail(recipient.email) ? String(recipient.email).trim().toLowerCase() : "";
  if (channel === "whatsapp" || channel === "sms") return mobile(recipient.phone);
  if (channel === "telegram") return String(recipient.telegram_chat_id || "").trim();
  if (channel === "push") return String(recipient.push_token || "").trim();
  return "";
}

async function queueEvent(client: ReturnType<typeof admin>, event: any, trigger: any, supplied?: Recipient[]) {
  const recipients = supplied?.length ? await addPushRecipients(client, supplied) : await resolveRecipients(client, event, trigger.recipient_strategy);
  const rows: any[] = [];
  const channels = [...new Set(((trigger.channels || ["email"]) as string[]).map(c => c === "phone" ? phoneChannel() : c).filter(Boolean))] as string[];
  for (const recipient of recipients) for (const channel of channels) {
    const address = addressFor(channel, recipient);
    if (!address) continue;
    rows.push({ event_id: event.id, trigger_id: trigger.id, channel, recipient_user_id: recipient.user_id || null, recipient_email: channel === "email" ? address : null, recipient_name: recipient.name || null, recipient_address: address, template_id: trigger.template_id, category: trigger.category, variables: { ...(event.payload || {}), competition_id: event.competition_id || null, tournament_id: event.tournament_id || null, club_id: event.club_id || null, match_id: event.match_id || null, game_id: event.game_id || null, push_provider: recipient.push_provider || null, recipient: { name: recipient.name || "", email: recipient.email || "" } }, scheduled_for: new Date(Date.now() + Number(trigger.delay_seconds || 0) * 1000).toISOString(), max_attempts: trigger.max_attempts || 3 });
  }
  if (rows.length) {const {error}=await client.from("communication_queue").upsert(rows, { onConflict: "event_id,channel,recipient_address,template_id", ignoreDuplicates: true });if(error)throw error;}
  await client.from("communication_events").update({ status: rows.length ? "queued" : "processed", recipient_count: rows.length, processed_at: rows.length ? null : new Date().toISOString(), error: rows.length ? null : "No reachable recipients" }).eq("id", event.id);
  return rows.length;
}

async function emit(client: ReturnType<typeof admin>, body: any, actor: any) {
  const key = String(body.event_key || "").trim();
  if (!key) return json({ success: false, error: "event_key is required" }, 400);
  const { data: trigger } = await client.from("communication_triggers").select("*").eq("event_key", key).eq("status", "active").maybeSingle();
  if (!trigger) return json({ success: false, error: `No active trigger for ${key}` }, 404);
  const idempotency = body.idempotency_key || null;
  const eventPayload = { event_key: key, idempotency_key: idempotency, payload: body.variables || {}, actor_user_id: actor?.user?.id || body.actor_user_id || null, competition_id: body.competition_id, tournament_id: body.tournament_id, club_id: body.club_id, match_id: body.match_id, game_id: body.game_id, status: "received" };
  const result = await client.from("communication_events").upsert(eventPayload, { onConflict: "idempotency_key", ignoreDuplicates: true }).select("*").maybeSingle();
  let event = result.data;
  if (!event && idempotency) event = (await client.from("communication_events").select("*").eq("idempotency_key", idempotency).single()).data;
  if (!event) return json({ success: false, error: result.error?.message || "Event could not be created" }, 400);
  const queued = await queueEvent(client, event, trigger, Array.isArray(body.recipients) ? body.recipients : undefined);
  return { event_id: event.id, queued };
}

async function processReceivedEvents(client: ReturnType<typeof admin>, limit = 100) {
  const { data: events } = await client.from("communication_events").select("*").eq("status", "received").order("created_at").limit(limit);
  let queued = 0, processed = 0;
  for (const event of events || []) {
    const { data: trigger } = await client.from("communication_triggers").select("*").eq("event_key", event.event_key).eq("status", "active").maybeSingle();
    if (!trigger) { await client.from("communication_events").update({ status: "failed", error: "No active trigger" }).eq("id", event.id); continue; }
    queued += await queueEvent(client, event, trigger); processed++;
  }
  return { events_processed: processed, jobs_queued: queued };
}

async function preferenceAllows(client: ReturnType<typeof admin>, job: any) {
  let preference: any = null;
  if (job.recipient_user_id) preference = (await client.from("email_preferences").select("*").eq("user_id", job.recipient_user_id).maybeSingle()).data;
  if (!preference && job.recipient_email) preference = (await client.from("email_preferences").select("*").eq("email", job.recipient_email).maybeSingle()).data;
  if (!preference) return { allowed: true, preference: null };
  if (job.channel === "email" && preference.email_enabled === false) return { allowed: false, preference };
  if (job.channel === "telegram" && preference.telegram_enabled === false) return { allowed: false, preference };
  if ((job.channel === "whatsapp" || job.channel === "sms") && preference.whatsapp_enabled === false) return { allowed: false, preference };
  if (job.category !== "transactional" && preference[job.category] === false) return { allowed: false, preference };
  return { allowed: true, preference };
}

async function sendEmail(job: any, template: any, preference: any) {
  const subject = render(template.subject_template || "SKOR Africa update", job.variables);
  const title = render(template.title_template || template.name, job.variables);
  const bodyText = render(template.body_template || template.description || "Your SKOR Africa record has been updated.", job.variables);
  const buttonLabel = render(template.button_label_template, job.variables);
  const buttonUrl = render(template.button_url_template, job.variables);
  const marketing = !template.is_transactional || ["newsletters", "promotional"].includes(job.category);
  const unsubscribeUrl = marketing && preference?.unsubscribe_token ? `https://cqnvtzzenifzeojeotcx.supabase.co/functions/v1/communications-engine?action=unsubscribe&token=${preference.unsubscribe_token}` : "";
  const imageUrl = httpsUrl(job.variables?.image_url);
  const cardImage = imageUrl ? `<a href="${escapeHtml(buttonUrl || imageUrl)}" style="display:block;margin:0 0 18px"><img src="${escapeHtml(imageUrl)}" alt="${escapeHtml(title)}" width="520" style="display:block;width:100%;max-width:520px;height:auto;border:0;border-radius:16px"></a>` : "";
  const html = branded({ preheader: render(template.preheader_template || subject, job.variables), title, body: `${cardImage}<p>${escapeHtml(bodyText)}</p>`, buttonLabel, buttonUrl, unsubscribeUrl });
  const token = Deno.env.get("MAILTRAP_API_TOKEN");
  if (!token) throw new Error("MAILTRAP_API_TOKEN is not configured");
  const response = await fetch("https://send.api.mailtrap.io/api/send", { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ from: { email: Deno.env.get("MAILTRAP_FROM_EMAIL") || "hello@skor.africa", name: "SKOR Africa" }, to: [{ email: job.recipient_email, name: job.recipient_name || undefined }], subject, html, category: job.category, custom_variables: { communication_queue_id: job.id } }) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error((typeof result?.errors?.[0] === "string" ? result.errors[0] : JSON.stringify(result?.errors?.[0] || result?.message || `Mailtrap HTTP ${response.status}`)));
  return { provider: "mailtrap", messageId: result?.message_ids?.[0] || result?.message_id || null, subject, html };
}

async function sendTelegram(job: any, template: any) {
  const token = Deno.env.get("TELEGRAM_BOT_TOKEN");
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN is not configured");
  const title = render(template.title_template || template.name, job.variables);
  const body = render(template.body_template || template.description, job.variables);
  const url = render(template.button_url_template, job.variables);
  const imageUrl = httpsUrl(job.variables?.image_url);
  if (imageUrl) {
    const caption = `<b>${escapeHtml(title)}</b>${body ? `\n${escapeHtml(body)}` : ""}${url ? `\n\n<a href="${escapeHtml(url)}">Open on SKOR</a>` : ""}`.slice(0, 1000);
    const photo = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: job.recipient_address, photo: imageUrl, caption, parse_mode: "HTML" }) });
    const sent = await photo.json().catch(() => ({}));
    if (photo.ok && sent.ok) return { provider: "telegram", messageId: String(sent?.result?.message_id || "") };
  }
  const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: job.recipient_address, text: `<b>${escapeHtml(title)}</b>\n${escapeHtml(body)}${url ? `\n\n<a href="${escapeHtml(url)}">Open SKOR Africa</a>` : ""}`, parse_mode: "HTML", disable_web_page_preview: true }) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.ok) throw new Error(result?.description || `Telegram HTTP ${response.status}`);
  return { provider: "telegram", messageId: String(result?.result?.message_id || "") };
}

async function sendWhatsApp(job: any, template: any) {
  const token = Deno.env.get("WHATSAPP_ACCESS_TOKEN"), phoneId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID");
  if (!token || !phoneId) throw new Error("WhatsApp Cloud API is not configured");
  const title = render(template.title_template || template.name, job.variables);
  const body = render(template.body_template || template.description, job.variables);
  const url = render(template.button_url_template, job.variables);
  const imageUrl = httpsUrl(job.variables?.image_url);
  const imageTemplate = Deno.env.get("WHATSAPP_IMAGE_TEMPLATE_NAME");
  if (imageUrl && imageTemplate) {
    // Expected template: IMAGE header, body "{{1}}\n\n{{2}}".
    const version = Deno.env.get("WHATSAPP_GRAPH_VERSION") || "v23.0";
    const message = { type: "template", template: { name: imageTemplate, language: { code: Deno.env.get("WHATSAPP_TEMPLATE_LANGUAGE") || "en" }, components: [
      { type: "header", parameters: [{ type: "image", image: { link: imageUrl } }] },
      { type: "body", parameters: [{ type: "text", text: oneLine(title, 60) || "SKOR Africa" }, { type: "text", text: oneLine(`${body}${url ? ` ${url}` : ""}`, 900) || "Open SKOR Africa to share it." }] }] } };
    const response = await fetch(`https://graph.facebook.com/${version}/${phoneId}/messages`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to: job.recipient_address, ...message }) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result?.error?.message || `WhatsApp HTTP ${response.status}`);
    return { provider: "whatsapp", messageId: result?.messages?.[0]?.id || null };
  }
  const templateName = Deno.env.get("WHATSAPP_TEMPLATE_NAME");
  // Business-started messages must use an approved template. Expected template body: "{{1}}\n\n{{2}}".
  const message = templateName
    ? { type: "template", template: { name: templateName, language: { code: Deno.env.get("WHATSAPP_TEMPLATE_LANGUAGE") || "en" }, components: [{ type: "body", parameters: [{ type: "text", text: oneLine(title, 60) || "SKOR Africa" }, { type: "text", text: oneLine(`${body}${url ? ` ${url}` : ""}`, 900) || "Open SKOR Africa for details." }] }] } }
    : { type: "text", text: { preview_url: false, body: `${title}\n\n${body}${url ? `\n\n${url}` : ""}` } };
  const version = Deno.env.get("WHATSAPP_GRAPH_VERSION") || "v23.0";
  const response = await fetch(`https://graph.facebook.com/${version}/${phoneId}/messages`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to: job.recipient_address, ...message }) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result?.error?.message || `WhatsApp HTTP ${response.status}`);
  return { provider: "whatsapp", messageId: result?.messages?.[0]?.id || null };
}

async function sendSms(job: any, template: any) {
  const key = Deno.env.get("TERMII_API_KEY"), sender = Deno.env.get("TERMII_SENDER_ID");
  if (!key || !sender) throw new Error("SMS (Termii) is not configured");
  const title = render(template.title_template || template.name, job.variables);
  const body = render(template.body_template || template.description, job.variables);
  const url = render(template.button_url_template, job.variables);
  // At most 3 SMS parts (459 characters) per notice.
  const text = oneLine(`${title}: ${body}${url ? ` ${url}` : ""}`, 459);
  const base = (Deno.env.get("TERMII_BASE_URL") || "https://api.ng.termii.com").replace(/\/+$/, "");
  const response = await fetch(`${base}/api/sms/send`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ api_key: key, to: job.recipient_address, from: sender, sms: text, type: "plain", channel: Deno.env.get("TERMII_CHANNEL") || "dnd" }) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || (result?.code && String(result.code).toLowerCase() !== "ok")) throw new Error(result?.message || `Termii HTTP ${response.status}`);
  return { provider: "termii_sms", messageId: result?.message_id || null };
}

// One source of truth: the vault keys, which skor-communications-worker also signs with. Serving a different
// public key to browsers than the one used to sign makes every push fail with VapidPkHashMismatch.
async function vapidConfig(client?: ReturnType<typeof admin>) {
  const database = client || admin();
  const { data } = await database.rpc("get_web_push_vapid_config");
  if (data?.web_push_vapid_public_key && data?.web_push_vapid_private_key) {
    return { publicKey: data.web_push_vapid_public_key, privateKey: data.web_push_vapid_private_key, subject: data.web_push_vapid_subject || "mailto:hello@skor.africa" };
  }
  return {
    publicKey: Deno.env.get("WEB_PUSH_VAPID_PUBLIC_KEY") || "",
    privateKey: Deno.env.get("WEB_PUSH_VAPID_PRIVATE_KEY") || "",
    subject: Deno.env.get("WEB_PUSH_VAPID_SUBJECT") || "mailto:hello@skor.africa",
  };
}

async function sendPush(job: any, template: any, client: ReturnType<typeof admin>) {
  const title = render(template.title_template || template.name, job.variables);
  const body = render(template.body_template || template.description, job.variables);
  const url = render(template.button_url_template, job.variables);
  if (job.variables?.push_provider === "webpush" || String(job.recipient_address).startsWith("{")) {
    const { publicKey, privateKey, subject } = await vapidConfig(client);
    if (!publicKey || !privateKey) throw new Error("Web Push VAPID keys are not configured");
    webpush.setVapidDetails(subject, publicKey, privateKey);
    const subscription = JSON.parse(job.recipient_address);
    const result = await webpush.sendNotification(subscription, JSON.stringify({ title, body, url, tag: `skor-${job.event_id}` }));
    return { provider: "webpush", messageId: result?.headers?.location || `${job.id}:${Date.now()}` };
  }
  const response = await fetch("https://exp.host/--/api/v2/push/send", { method: "POST", headers: { "content-type": "application/json", ...(Deno.env.get("EXPO_ACCESS_TOKEN") ? { Authorization: `Bearer ${Deno.env.get("EXPO_ACCESS_TOKEN")}` } : {}) }, body: JSON.stringify({ to: job.recipient_address, sound: "default", title, body, data: { url: render(template.button_url_template, job.variables), event_id: job.event_id } }) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result?.data?.status === "error") throw new Error(result?.data?.message || `Expo HTTP ${response.status}`);
  return { provider: "expo", messageId: result?.data?.id || null };
}

async function processQueue(client: ReturnType<typeof admin>, limit = 50) {
  const now = new Date().toISOString();
  const stale= new Date(Date.now()-10*60000).toISOString();
  await client.from("communication_queue").update({status:"pending",locked_at:null,updated_at:now}).eq("status","processing").lt("locked_at",stale);
  const { data: candidates, error } = await client.from("communication_queue").select("*,email_templates(*)").in("status", ["pending", "failed"]).lte("scheduled_for", now).order("scheduled_for").limit(Math.min(200, Math.max(1, limit * 2)));
  if (error) throw error;
  const jobs = (candidates || []).filter(job => Number(job.attempt_count || 0) < Number(job.max_attempts || 3)).slice(0, limit);
  let sent = 0, failed = 0, skipped = 0;
  for (const job of jobs) {
    const { data: claimed } = await client.from("communication_queue").update({ status: "processing", locked_at: now, attempt_count: Number(job.attempt_count || 0) + 1, updated_at: now }).eq("id", job.id).in("status", ["pending", "failed"]).is("locked_at", null).select("id").maybeSingle();
    if (!claimed) continue;
    const preference = await preferenceAllows(client, job);
    if (!preference.allowed) { await client.from("communication_queue").update({ status: "skipped", error: "recipient_preference", locked_at: null, updated_at: now }).eq("id", job.id); skipped++; continue; }
    const template = job.email_templates || {};
    if(template.status !== "active"){await client.from("communication_queue").update({status:"skipped",error:"template_not_active",locked_at:null,updated_at:now}).eq("id",job.id);skipped++;continue;}
    let logId: string | null = null;
    try {
      let delivery: any;
      if (job.channel === "email") {
        const previewSubject = render(template.subject_template || "SKOR Africa update", job.variables);
        const { data: log } = await client.from("email_notifications").insert({ to_email: job.recipient_email, recipient_email: job.recipient_email, subject: previewSubject, body: "", status: "sending", template_key: job.template_id, category: job.category, provider: "mailtrap", competition_id: job.variables?.competition_id, tournament_id: job.variables?.tournament_id, club_id: job.variables?.club_id, match_id: job.variables?.match_id, attempt_count: Number(job.attempt_count || 0) + 1, metadata: { communication_queue_id: job.id, communication_event_id: job.event_id } }).select("id").single();
        logId = log?.id || null;
        delivery = await sendEmail(job, template, preference.preference);
        if (logId) await client.from("email_notifications").update({ subject: delivery.subject, body: delivery.html, status: "sent", provider_message_id: delivery.messageId, sent_at: now, updated_at: now }).eq("id", logId);
      } else if (job.channel === "telegram") delivery = await sendTelegram(job, template);
      else if (job.channel === "whatsapp") delivery = await sendWhatsApp(job, template);
      else if (job.channel === "sms") delivery = await sendSms(job, template);
      else if (job.channel === "push") delivery = await sendPush(job, template, client);
      else throw new Error(`Unsupported channel ${job.channel}`);
      await client.from("communication_queue").update({ status: "sent", provider: delivery.provider, provider_message_id: delivery.messageId, notification_id: logId, sent_at: now, locked_at: null, error: null, updated_at: now }).eq("id", job.id);
      await client.from("communication_delivery_events").insert({ queue_id: job.id, notification_id: logId, provider: delivery.provider, provider_event_id: delivery.messageId || `${job.id}:${Date.now()}`, event_type: "sent", payload: { channel: job.channel }, occurred_at: now });
      sent++;
    } catch (error: any) {
      const message = String(error?.message || error).slice(0, 1000);
      if (logId) await client.from("email_notifications").update({ status: "failed", error: message, updated_at: now }).eq("id", logId);
      const finalAttempt = Number(job.attempt_count || 0) + 1 >= Number(job.max_attempts || 3);
      const retryMinutes = Math.min(60, 2 ** Number(job.attempt_count || 0));
      await client.from("communication_queue").update({ status: finalAttempt ? "failed" : "pending", scheduled_for: finalAttempt ? job.scheduled_for : new Date(Date.now() + retryMinutes * 60000).toISOString(), error: message, locked_at: null, updated_at: now }).eq("id", job.id);
      failed++;
    }
  }
  return { processed: jobs.length, sent, failed, skipped };
}

async function verifyWebhook(raw: string, signature: string | null) {
  const secret = Deno.env.get("MAILTRAP_WEBHOOK_SECRET");
  if (!secret || !signature) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw)));
  const expected = [...bytes].map(b => b.toString(16).padStart(2, "0")).join("");
  if (expected.length !== signature.length) return false;
  let diff = 0; for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  return diff === 0;
}

async function webhook(client: ReturnType<typeof admin>, req: Request) {
  const raw = await req.text();
  if (!(await verifyWebhook(raw, req.headers.get("mailtrap-signature")))) return json({ success: false, error: "Invalid Mailtrap signature" }, 401);
  let events: any[] = [];
  try { const parsed = JSON.parse(raw); events = Array.isArray(parsed) ? parsed : Array.isArray(parsed.events) ? parsed.events : [parsed]; }
  catch { events = raw.split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line)); }
  for (const event of events) {
    const messageId = event.message_id;
    const { data: log } = await client.from("email_notifications").select("id,metadata").eq("provider_message_id", messageId).maybeSingle();
    const queueId = event.custom_variables?.communication_queue_id || log?.metadata?.communication_queue_id || null;
    const stamp = event.timestamp ? new Date(event.timestamp * 1000).toISOString() : new Date().toISOString();
    await client.from("communication_delivery_events").upsert({ queue_id: queueId, notification_id: log?.id || null, provider: "mailtrap", provider_event_id: event.event_id, event_type: event.event, payload: event, occurred_at: stamp }, { onConflict: "provider,provider_event_id,event_type", ignoreDuplicates: true });
    const logUpdate: any = { updated_at: new Date().toISOString() };
    if (event.event === "delivery") Object.assign(logUpdate, { status: "delivered", delivered_at: stamp });
    else if (event.event === "open") Object.assign(logUpdate, { is_opened: true, opened_at: stamp });
    else if (event.event === "click") Object.assign(logUpdate, { is_clicked: true, clicked_at: stamp });
    else if (["bounce", "reject", "spam", "suspension"].includes(event.event)) Object.assign(logUpdate, { status: "failed", error: event.reason || event.response || event.event });
    if (log?.id) await client.from("email_notifications").update(logUpdate).eq("id", log.id);
    if (queueId && (event.event === "delivery" || ["bounce", "reject", "spam", "suspension"].includes(event.event))) await client.from("communication_queue").update({ status: event.event === "delivery" ? "delivered" : "failed", updated_at: new Date().toISOString() }).eq("id", queueId);
  }
  return json({ success: true, received: events.length });
}

async function unsubscribe(client: ReturnType<typeof admin>, token: string | null) {
  if (!token) return new Response("Invalid unsubscribe link", { status: 400 });
  const { data, error } = await client.from("email_preferences").update({ newsletters: false, promotional: false, marketing_unsubscribed_at: new Date().toISOString() }).eq("unsubscribe_token", token).select("email").maybeSingle();
  if (error || !data) return new Response("This unsubscribe link is invalid or expired.", { status: 404, headers: { "content-type": "text/plain" } });
  return new Response(`<!doctype html><html><body style="margin:0;background:#0d1117;color:#fff;font-family:Arial,sans-serif;display:grid;place-items:center;min-height:100vh"><main style="max-width:520px;padding:36px;text-align:center"><p style="color:#bffe00;font-weight:800;letter-spacing:2px">SKOR AFRICA</p><h1>Marketing emails stopped</h1><p style="color:#b8c0ca;line-height:1.7">${escapeHtml(data.email)} will no longer receive newsletters or promotional email. Match, account and competition service messages remain available through your profile preferences.</p><a href="https://skor.africa/profile" style="display:inline-block;margin-top:20px;background:#bffe00;color:#0d1117;padding:12px 18px;border-radius:10px;text-decoration:none;font-weight:800">Manage preferences</a></main></body></html>`, { headers: { "content-type": "text/html; charset=utf-8" } });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const client = admin(), url = new URL(req.url), queryAction = url.searchParams.get("action");
  try {
    if (queryAction === "push-config") {
      const { publicKey } = await vapidConfig(client);
      return publicKey ? json({ publicKey }) : json({ error: "Web push is not configured" }, 503);
    }
    if (queryAction === "channels") {
      return json({ email: !!Deno.env.get("MAILTRAP_API_TOKEN"), telegram: !!Deno.env.get("TELEGRAM_BOT_TOKEN"), whatsapp: whatsappReady(), whatsapp_image: whatsappReady() && !!Deno.env.get("WHATSAPP_IMAGE_TEMPLATE_NAME"), sms: smsReady() });
    }
    if (queryAction === "webhook") return webhook(client, req);
    if (queryAction === "unsubscribe") return unsubscribe(client, url.searchParams.get("token"));
    if (queryAction === "cron") {
      const secret=req.headers.get("X-Worker-Secret");
      if(!secret || secret.length<32) return json({success:false,error:"Worker authentication required"},401);
      const verified=await client.rpc("telegram_worker_authorized_v154",{p_secret:secret});
      if(verified.error || verified.data!==true) return json({success:false,error:"Worker authentication failed"},401);
      const eventResult = await processReceivedEvents(client, 100);
      const queueResult = await processQueue(client, 100);
      return json({ success: true, ...eventResult, ...queueResult });
    }
    const actor = await authorized(req, client);
    if (!actor) return json({ success: false, error: "Unauthorized" }, 401);
    const body = await req.json().catch(() => ({})), action = queryAction || body.action || "emit";
    if (action === "emit") {
      const result: any = await emit(client, body, actor);
      if (result instanceof Response) return result;
      const processed = body.process_immediately === false ? null : await processQueue(client, Number(body.process_limit || 50));
      return json({ success: true, ...result, processed });
    }
    if (action === "process") return json({ success: true, ...(await processReceivedEvents(client, Number(body.event_limit || 100))), ...(await processQueue(client, Number(body.limit || 50))) });
    return json({ success: false, error: "Unknown action" }, 404);
  } catch (error: any) { return json({ success: false, error: String(error?.message || error) }, 500); }
});
