import { createClient } from "https://esm.sh/@supabase/supabase-js@2.107.0";

const cors = {
  "Access-Control-Allow-Origin": "https://skor.africa",
  "Vary": "Origin",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, "Content-Type": "application/json" },
});
const fail = (message: string, status = 400) => response({ success: false, error: message }, status);

function client() {
  return createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function userClient(req: Request) {
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const key = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const authorization = req.headers.get("Authorization") ?? "";
  return createClient(url, key, {
    global: { headers: authorization ? { Authorization: authorization } : {} },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function currentUser(admin: ReturnType<typeof client>, req: Request) {
  const header = req.headers.get("Authorization") ?? "";
  if (!header.startsWith("Bearer ")) return null;
  const { data } = await admin.auth.getUser(header.slice(7));
  return data.user ?? null;
}

async function roleOf(admin: ReturnType<typeof client>, id: string) {
  const { data } = await admin.from("app_users").select("role").eq("id", id).maybeSingle();
  return String(data?.role || "user").toLowerCase();
}

async function requireAdmin(admin: ReturnType<typeof client>, user: any) {
  if (!user || !["admin", "super_admin"].includes(await roleOf(admin, user.id))) throw new Error("ADMIN_REQUIRED");
}

async function canManageTournament(admin: ReturnType<typeof client>, user: any, id?: string) {
  if (!user || !id) return false;
  if (["admin", "super_admin"].includes(await roleOf(admin, user.id))) return true;
  const { data } = await admin.from("tournaments").select("created_by").eq("id", id).maybeSingle();
  if (String(data?.created_by || "") === user.id) return true;
  const filters = [`user_id.eq.${user.id}`];
  if (user.email) filters.push(`user_email.eq.${user.email}`);
  const { data: moderator } = await admin.from("tournament_moderators").select("id")
    .eq("tournament_id", id).eq("status", "active").or(filters.join(",")).limit(1);
  return Boolean(moderator?.length);
}

async function requireTournament(admin: ReturnType<typeof client>, user: any, id?: string) {
  if (!(await canManageTournament(admin, user, id))) throw new Error("TOURNAMENT_REQUIRED");
}

async function canManageCompetition(admin: ReturnType<typeof client>, user: any, id?: string) {
  if (!user || !id) return false;
  if (["admin", "super_admin"].includes(await roleOf(admin, user.id))) return true;
  const { data } = await admin.from("competitions").select("created_by").eq("id", id).maybeSingle();
  if (String(data?.created_by || "") === user.id) return true;
  const { data: access } = await admin.from("competition_access").select("id")
    .eq("competition_id", id).eq("user_id", user.id).eq("status", "active").limit(1);
  return Boolean(access?.length);
}

async function requireCompetition(admin: ReturnType<typeof client>, user: any, id?: string) {
  if (!(await canManageCompetition(admin, user, id))) throw new Error("COMPETITION_REQUIRED");
}

async function canManageClub(admin: ReturnType<typeof client>, user: any, id?: string) {
  if (!user || !id) return false;
  if (["admin", "super_admin"].includes(await roleOf(admin, user.id))) return true;
  const { data: club } = await admin.from("clubs").select("owner_user_id,manager_email").eq("id", id).maybeSingle();
  if (String(club?.owner_user_id || "") === user.id || String(club?.manager_email || "").toLowerCase() === String(user.email || "").toLowerCase()) return true;
  const filters = [`user_id.eq.${user.id}`];
  if (user.email) filters.push(`user_email.eq.${user.email}`);
  const { data: role } = await admin.from("club_roles").select("id").eq("club_id", id).eq("status", "active").or(filters.join(",")).limit(1);
  return Boolean(role?.length);
}

async function requireClub(admin: ReturnType<typeof client>, user: any, id?: string) {
  if (!(await canManageClub(admin, user, id))) throw new Error("CLUB_REQUIRED");
}

async function canManageGame(admin: ReturnType<typeof client>, user: any, id?: string) {
  if (!user || !id) return false;
  if (["admin", "super_admin"].includes(await roleOf(admin, user.id))) return true;
  const { data: game } = await admin.from("multi_sport_games").select("owner_user_id").eq("id", id).maybeSingle();
  if (String(game?.owner_user_id || "") === user.id) return true;
  const { data } = await admin.rpc("can_manage_game_access", { p_game_id: id });
  return Boolean(data);
}

async function requireGame(admin: ReturnType<typeof client>, user: any, id?: string) {
  if (!(await canManageGame(admin, user, id))) throw new Error("GAME_REQUIRED");
}

async function deleteRows(admin: ReturnType<typeof client>, table: string, field: string, value: string) {
  const { data, error } = await admin.from(table).delete().eq(field, value).select("id");
  if (error && error.code !== "42P01" && error.code !== "42703") throw error;
  return data?.length || 0;
}

const emailEscape = (value: unknown) => String(value ?? "")
  .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;").replaceAll("'", "&#039;");

function brandedEmail(input: { preheader?: string; eyebrow?: string; title: string; intro?: string; content?: string; buttonLabel?: string; buttonUrl?: string; footer?: string }) {
  const button = input.buttonLabel && input.buttonUrl
    ? `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:26px 0"><tr><td style="border-radius:10px;background:#c8ff00"><a href="${emailEscape(input.buttonUrl)}" style="display:inline-block;padding:14px 22px;color:#0b0f12;text-decoration:none;font-weight:800;font-size:14px">${emailEscape(input.buttonLabel)}</a></td></tr></table>`
    : "";
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${emailEscape(input.title)}</title></head><body style="margin:0;background:#090d12;color:#f7f8fa;font-family:Arial,Helvetica,sans-serif"><div style="display:none;max-height:0;overflow:hidden">${emailEscape(input.preheader || input.intro || input.title)}</div><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#090d12;padding:28px 12px"><tr><td align="center"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;background:#121820;border:1px solid #28303a;border-radius:18px;overflow:hidden"><tr><td style="padding:25px 30px;border-bottom:1px solid #28303a"><a href="https://skor.africa" style="font-size:23px;font-weight:900;letter-spacing:1px;color:#ffffff;text-decoration:none">SKOR <span style="color:#c8ff00">AFRICA</span></a></td></tr><tr><td style="padding:34px 30px"><p style="margin:0 0 10px;color:#c8ff00;font-size:11px;font-weight:800;letter-spacing:1.8px;text-transform:uppercase">${emailEscape(input.eyebrow || "SKOR Africa update")}</p><h1 style="margin:0 0 18px;color:#ffffff;font-size:30px;line-height:1.16">${emailEscape(input.title)}</h1>${input.intro ? `<p style="margin:0 0 18px;color:#d4d9df;font-size:16px;line-height:1.65">${emailEscape(input.intro)}</p>` : ""}${input.content || ""}${button}<p style="margin:28px 0 0;color:#7f8996;font-size:12px;line-height:1.6">${emailEscape(input.footer || "This message was sent by SKOR Africa. Data. Results. Athletes. Legacy.")}</p></td></tr></table></td></tr></table></body></html>`;
}

function validEmail(value: unknown) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || "").trim());
}

async function sendEmail(admin: ReturnType<typeof client>, options: { to: string; subject: string; html: string; text?: string; templateKey?: string; category?: string; actorUserId?: string; tournamentId?: string; competitionId?: string; clubId?: string; matchId?: string; campaignId?: string; segment?: string; metadata?: Record<string, unknown> }) {
  const to = String(options.to || "").trim().toLowerCase();
  if (!validEmail(to)) throw new Error("A valid recipient email is required");
  const category = options.category || "transactional";
  const { data: preference } = await admin.from("email_preferences").select("match_updates,competition_updates,club_updates,newsletters,sponsor_reports,transactional").eq("email", to).maybeSingle();
  if (preference && category in preference && preference[category] === false && category !== "transactional") {
    const { data: skipped } = await admin.from("email_notifications").insert({ to_email: to, recipient_email: to, subject: options.subject, body: options.html, status: "skipped", template_key: options.templateKey, category, actor_user_id: options.actorUserId, tournament_id: options.tournamentId, competition_id: options.competitionId, club_id: options.clubId, match_id: options.matchId, campaign_id: options.campaignId, segment: options.segment, metadata: { ...(options.metadata || {}), reason: "recipient_preference" } }).select("id").maybeSingle();
    return { id: skipped?.id, skipped: true };
  }
  const { data: log, error: logError } = await admin.from("email_notifications").insert({ to_email: to, recipient_email: to, subject: options.subject, body: options.html, status: "sending", template_key: options.templateKey, category, provider: "mailtrap", actor_user_id: options.actorUserId, tournament_id: options.tournamentId, competition_id: options.competitionId, club_id: options.clubId, match_id: options.matchId, campaign_id: options.campaignId, segment: options.segment, attempt_count: 1, metadata: options.metadata || {} }).select("id").single();
  if (logError) throw logError;
  const key = Deno.env.get("MAILTRAP_API_TOKEN") || Deno.env.get("MAILTRAP_API_KEY");
  if (!key) {
    await admin.from("email_notifications").update({ status: "failed", error: "MAILTRAP_API_TOKEN is not configured", updated_at: new Date().toISOString() }).eq("id", log.id);
    throw new Error("MAILTRAP_API_TOKEN is not configured");
  }
  try {
    const configuredFrom = Deno.env.get("EMAIL_FROM") || "SKOR Africa <news@skor.africa>";
    const senderMatch = configuredFrom.match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
    const sender = senderMatch ? { name: senderMatch[1] || "SKOR Africa", email: senderMatch[2] } : { name: "SKOR Africa", email: configuredFrom };
    const replyTo = Deno.env.get("EMAIL_REPLY_TO") || "hello@skor.africa";
    const result = await fetch("https://send.api.mailtrap.io/api/send", { method: "POST", headers: { Authorization: `Bearer ${key}`, "Api-Token": key, "Content-Type": "application/json" }, body: JSON.stringify({ from: sender, to: [{ email: to }], subject: options.subject, html: options.html, text: options.text, category: options.category || "transactional", reply_to: { email: replyTo } }) });
    const data = await result.json();
    if (!result.ok) throw new Error(data?.message || "Email delivery failed");
    const providerId = data?.message_ids?.[0] || data?.message_id || data?.id || null;
    await admin.from("email_notifications").update({ status: "sent", provider_message_id: providerId, sent_at: new Date().toISOString(), updated_at: new Date().toISOString(), error: null }).eq("id", log.id);
    return { ...data, log_id: log.id };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await admin.from("email_notifications").update({ status: "failed", error: message.slice(0, 1000), updated_at: new Date().toISOString() }).eq("id", log.id);
    throw error;
  }
}

async function invokeOpenAI(prompt: string, schema?: unknown) {
  const key = Deno.env.get("OPENAI_API_KEY");
  if (!key) throw new Error("OPENAI_API_KEY is not configured");
  const result = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: Deno.env.get("OPENAI_MODEL") || "gpt-5-mini",
      input: prompt,
      ...(schema ? { text: { format: { type: "json_schema", name: "result", schema, strict: true } } } : {}),
    }),
  });
  const data = await result.json();
  if (!result.ok) throw new Error(data?.error?.message || "AI request failed");
  return { raw: data, output: data.output_text || data.output?.[0]?.content?.[0]?.text || "" };
}

async function rebuildBasketballMatch(admin: ReturnType<typeof client>, match: any) {
  const { data: events, error } = await admin.from("basketball_events").select("*").eq("match_id", match.id).order("created_at");
  if (error) throw error;
  const scores = { home: 0, away: 0 };
  const players = new Map<string, any>();
  const teams = new Map<string, any>();
  for (const event of events || []) {
    const side = event.team_id === match.home_team_id ? "home" : "away";
    scores[side] += Number(event.points || 0);
    const team = teams.get(event.team_id) || { match_id: match.id, team_id: event.team_id, team_name: event.team_name, points: 0, fgm: 0, fga: 0, three_pm: 0, three_pa: 0, ftm: 0, fta: 0, oreb: 0, dreb: 0, reb: 0, ast: 0, stl: 0, blk: 0, turnovers: 0, team_fouls: 0, timeouts_used: 0 };
    team.points += Number(event.points || 0);
    if (event.points === 1) { team.ftm++; team.fta++; }
    if (event.points === 2) { team.fgm++; team.fga++; }
    if (event.points === 3) { team.fgm++; team.fga++; team.three_pm++; team.three_pa++; }
    if (event.event_type === "rebound_offensive") { team.oreb++; team.reb++; }
    if (event.event_type === "rebound_defensive") { team.dreb++; team.reb++; }
    if (event.event_type === "assist") team.ast++;
    if (event.event_type === "steal") team.stl++;
    if (event.event_type === "block") team.blk++;
    if (event.event_type === "turnover") team.turnovers++;
    if (event.event_type === "foul") team.team_fouls++;
    teams.set(event.team_id, team);
    if (!event.player_id) continue;
    const stat = players.get(event.player_id) || { match_id: match.id, tournament_id: match.tournament_id, player_id: event.player_id, player_name: event.player_name, team_id: event.team_id, team_name: event.team_name, points: 0, fgm: 0, fga: 0, two_pm: 0, two_pa: 0, three_pm: 0, three_pa: 0, ftm: 0, fta: 0, oreb: 0, dreb: 0, reb: 0, ast: 0, stl: 0, blk: 0, turnovers: 0, pf: 0, fouled_out: false };
    stat.points += Number(event.points || 0);
    if (event.points === 1) { stat.ftm++; stat.fta++; }
    if (event.points === 2) { stat.fgm++; stat.fga++; stat.two_pm++; stat.two_pa++; }
    if (event.points === 3) { stat.fgm++; stat.fga++; stat.three_pm++; stat.three_pa++; }
    if (event.event_type === "rebound_offensive") { stat.oreb++; stat.reb++; }
    if (event.event_type === "rebound_defensive") { stat.dreb++; stat.reb++; }
    if (event.event_type === "assist") stat.ast++;
    if (event.event_type === "steal") stat.stl++;
    if (event.event_type === "block") stat.blk++;
    if (event.event_type === "turnover") stat.turnovers++;
    if (event.event_type === "foul") { stat.pf++; stat.fouled_out = stat.pf >= 5; }
    players.set(event.player_id, stat);
  }
  await admin.from("matches").update({ home_score: scores.home, away_score: scores.away }).eq("id", match.id);
  await admin.from("basketball_player_stats").delete().eq("match_id", match.id);
  await admin.from("basketball_team_stats").delete().eq("match_id", match.id);
  if (players.size) { const { error: playerError } = await admin.from("basketball_player_stats").insert([...players.values()]); if (playerError) throw playerError; }
  if (teams.size) { const { error: teamError } = await admin.from("basketball_team_stats").insert([...teams.values()]); if (teamError) throw teamError; }
  return { home_score: scores.home, away_score: scores.away, events: events?.length || 0 };
}

async function ensureCompetitionSeason(admin: ReturnType<typeof client>, user: any, tournament: any) {
  let competitionId = tournament.competition_id; let seasonId = tournament.season_id;
  if (!competitionId) {
    const slugBase = String(tournament.slug || tournament.name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
    const { data, error } = await admin.from("competitions").insert({ name: tournament.name, slug: `${slugBase}-${tournament.id.slice(0, 6)}`, sport: tournament.sport, description: tournament.description, logo_url: tournament.logo_url, banner_url: tournament.banner_url, status: tournament.status, is_public: tournament.is_public, created_by: user.id }).select().single();
    if (error) throw error; competitionId = data.id;
  }
  if (!seasonId) {
    const { data, error } = await admin.from("seasons").insert({ competition_id: competitionId, tournament_id: tournament.id, name: tournament.name, status: tournament.status, start_date: tournament.start_date, end_date: tournament.end_date }).select().single();
    if (error) throw error; seasonId = data.id;
  }
  await admin.from("tournaments").update({ competition_id: competitionId, season_id: seasonId }).eq("id", tournament.id);
  await admin.from("teams").update({ competition_id: competitionId, season_id: seasonId }).eq("tournament_id", tournament.id);
  await admin.from("matches").update({ competition_id: competitionId, season_id: seasonId }).eq("tournament_id", tournament.id);
  return { competitionId, seasonId };
}

async function rebuildBasketballStandings(admin: ReturnType<typeof client>, tournamentId: string) {
  const { data: teams, error: teamError } = await admin.from("teams").select("id,name").eq("tournament_id", tournamentId);
  if (teamError) throw teamError;
  const { data: matches, error: matchError } = await admin.from("matches").select("*").eq("tournament_id", tournamentId).eq("status", "Completed");
  if (matchError) throw matchError;
  const rows = new Map((teams || []).map((team: any) => [team.id, { tournament_id: tournamentId, team_id: team.id, team_name: team.name, played: 0, won: 0, drawn: 0, lost: 0, goals_for: 0, goals_against: 0, goal_difference: 0, points: 0, points_scored: 0, points_allowed: 0, points_difference: 0, forfeits: 0 }]));
  for (const match of matches || []) {
    const home = rows.get(match.home_team_id); const away = rows.get(match.away_team_id);
    if (!home || !away) continue;
    const hs = Number(match.home_score || 0); const as = Number(match.away_score || 0);
    home.played++; away.played++; home.points_scored += hs; home.points_allowed += as; away.points_scored += as; away.points_allowed += hs;
    if (hs > as) { home.won++; home.points += 2; away.lost++; away.points += 1; }
    else if (as > hs) { away.won++; away.points += 2; home.lost++; home.points += 1; }
    home.points_difference = home.points_scored - home.points_allowed; away.points_difference = away.points_scored - away.points_allowed;
  }
  await admin.from("standings").delete().eq("tournament_id", tournamentId);
  if (rows.size) { const { error } = await admin.from("standings").insert([...rows.values()]); if (error) throw error; }
  return [...rows.values()].sort((a: any, b: any) => b.points - a.points || b.points_difference - a.points_difference || b.points_scored - a.points_scored);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const admin = client();
  try {
    const body = await req.json().catch(() => ({}));
    const action = body.__action || new URL(req.url).pathname.split("/").filter(Boolean).pop() || "";
    const user = await currentUser(admin, req);
    if (!user) return fail("Authentication required", 401);

    if (["adminGetUsers", "adminSetUserRole", "adminDeleteTeam", "adminDeleteTournament", "adminUpdateTeam", "adminUpdateTournament", "adminUpdateClubPlayer", "setUserRole"].includes(action)) {
      await requireAdmin(admin, user);
    }

    switch (action) {
      case "adminGetUsers": {
        const page = Number(body.page || 1);
        const perPage = Math.min(1000, Number(body.per_page || 1000));
        const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
        if (error) throw error;
        const ids = data.users.map((u: any) => u.id);
        const { data: roles } = ids.length ? await admin.from("app_users").select("id,role").in("id", ids) : { data: [] };
        const roleMap = Object.fromEntries((roles || []).map((r: any) => [r.id, r.role]));
        return response({ success: true, users: data.users.map((u: any) => ({ ...u, role: roleMap[u.id] || u.app_metadata?.role || "user" })) });
      }
      case "adminSetUserRole":
      case "setUserRole": {
        const id = body.user_id || body.id;
        const role = String(body.role || "user");
        if (!id || !["user", "organizer", "club_manager", "player", "scout", "admin", "super_admin"].includes(role)) return fail("Valid user_id and role required");
        const { error } = await admin.auth.admin.updateUserById(id, { app_metadata: { role } });
        if (error) throw error;
        await admin.from("app_users").upsert({ id, role, updated_at: new Date().toISOString() }, { onConflict: "id" });
        return response({ success: true, user_id: id, role });
      }
      case "inviteUser": {
        await requireAdmin(admin, user);
        const email = String(body.email || "").trim().toLowerCase();
        if (!email) return fail("Email is required");
        const { data, error } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo: body.redirect_to || "https://skor.africa/login" });
        if (error) throw error;
        return response({ success: true, user: data.user });
      }
      case "sendMigratedAccountClaimInvites": {
        await requireAdmin(admin, user);
        const allowedRoles = ["fan", "player", "club_manager", "organizer"];
        const requestedRoles = (Array.isArray(body.roles) ? body.roles : allowedRoles)
          .map((value: unknown) => String(value || "").toLowerCase())
          .filter((value: string) => allowedRoles.includes(value));
        const mappingIds = Array.isArray(body.mapping_ids)
          ? body.mapping_ids.map((value: unknown) => String(value || "").trim()).filter(Boolean).slice(0, 25)
          : [];
        let query = admin.from("user_id_mapping")
          .select("old_id,new_id,email,full_name,role,status")
          .in("role", requestedRoles)
          .eq("status", "pending")
          .not("email", "is", null)
          .order("created_at", { ascending: true })
          .limit(25);
        if (mappingIds.length) query = query.in("old_id", mappingIds);
        const { data: contacts, error: contactsError } = await query;
        if (contactsError) throw contactsError;

        const { data: authData, error: authError } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
        if (authError) throw authError;
        const authByEmail = new Map(authData.users.map((account: any) => [String(account.email || "").toLowerCase(), account]));
        const seen = new Set<string>();
        let sent = 0, failed = 0, skipped = 0, invited = 0, recovered = 0;
        const failures: Array<{ old_id: string; email: string; error: string }> = [];

        for (const contact of contacts || []) {
          const email = String(contact.email || "").trim().toLowerCase();
          if (!validEmail(email) || seen.has(email)) { skipped++; continue; }
          seen.add(email);
          const role = allowedRoles.includes(String(contact.role || "").toLowerCase()) ? String(contact.role).toLowerCase() : "user";
          const existing = authByEmail.get(email);
          try {
            const type = existing ? "recovery" : "invite";
            const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({
              type,
              email,
              options: {
                redirectTo: "https://skor.africa/reset-password?claim=1",
                data: { full_name: contact.full_name || "", role, migrated_old_id: contact.old_id },
              },
            } as any);
            if (linkError) throw linkError;
            const account = linkData.user || existing;
            const actionLink = linkData.properties?.action_link;
            if (!account?.id || !actionLink) throw new Error("Supabase did not return a secure claim link");

            await admin.from("app_users").upsert({ id: account.id, role, updated_at: new Date().toISOString() }, { onConflict: "id" });
            await admin.from("user_id_mapping").update({ new_id: account.id, status: "invited" }).eq("old_id", contact.old_id);
            await sendEmail(admin, {
              to: email,
              subject: "Your SKOR Africa account is waiting for you",
              html: brandedEmail({
                eyebrow: "Claim your SKOR Africa account",
                title: "Your place in the game is still here",
                intro: `Hi ${contact.full_name || "there"}, your ${role.replaceAll("_", " ")} record was carried safely into the new SKOR Africa platform. Choose a new password to take back your account and keep your story connected.`,
                content: `<p style="color:#d4d9df;font-size:15px;line-height:1.7">Use this email address when you return: <strong style="color:#ffffff">${emailEscape(email)}</strong>. This private link is for you alone and will expire for your protection.</p>`,
                buttonLabel: existing ? "Choose a new password" : "Claim my SKOR account",
                buttonUrl: actionLink,
                footer: "If you did not expect this message, you can ignore it. Your account will remain protected.",
              }),
              templateKey: existing ? "migrated_account_recovery" : "migrated_account_claim",
              category: "transactional",
              actorUserId: user.id,
              segment: `migrated_${role}s`,
              metadata: { mapping_old_id: contact.old_id, role, auth_flow: type },
            });
            existing ? recovered++ : invited++;
            sent++;
          } catch (error) {
            failed++;
            failures.push({ old_id: contact.old_id, email, error: error instanceof Error ? error.message : String(error) });
          }
        }
        return response({ success: true, processed: contacts?.length || 0, sent, failed, skipped, invited, recovered, failures });
      }
      case "completeMigratedAccountClaim": {
        const email = String(user.email || "").trim().toLowerCase();
        if (!validEmail(email)) return fail("The signed-in account has no valid email address");
        const { data: mapping, error: mappingError } = await admin.from("user_id_mapping")
          .select("old_id,role,status")
          .eq("email", email)
          .maybeSingle();
        if (mappingError) throw mappingError;
        if (!mapping) return response({ success: true, linked: false, reason: "no_migrated_record" });
        const role = ["fan", "player", "club_manager", "organizer"].includes(String(mapping.role || "").toLowerCase())
          ? String(mapping.role).toLowerCase()
          : "user";
        await admin.from("app_users").upsert({ id: user.id, role, updated_at: new Date().toISOString() }, { onConflict: "id" });
        const { error: updateError } = await admin.from("user_id_mapping")
          .update({ new_id: user.id, status: "claimed" })
          .eq("old_id", mapping.old_id);
        if (updateError) throw updateError;
        return response({ success: true, linked: true, role });
      }
      case "deleteUserAccount": {
        const id = body.user_id || user.id;
        if (id !== user.id) await requireAdmin(admin, user);
        const { error } = await admin.auth.admin.deleteUser(id);
        if (error) throw error;
        return response({ success: true });
      }
      case "adminUpdateTeam":
      case "adminUpdateClubPlayer":
      case "adminUpdateTournament": {
        const table = action === "adminUpdateTeam" ? "teams" : action === "adminUpdateClubPlayer" ? "club_players" : "tournaments";
        const id = body.id || body.team_id || body.player_id || body.tournament_id;
        const updates = { ...(body.data || body.updates || {}) };

        // Ownership columns are UUIDs in Postgres. The admin UI accepts an
        // organizer email for convenience, so resolve it before writing.
        if (table === "tournaments" && typeof updates.created_by === "string" && updates.created_by.includes("@")) {
          const targetEmail = updates.created_by.trim().toLowerCase();
          const { data: usersData, error: usersError } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
          if (usersError) throw usersError;
          const target = usersData.users.find((u) => (u.email || "").toLowerCase() === targetEmail);
          if (!target) throw new Error(`No SKOR account found for ${updates.created_by}`);
          updates.created_by = target.id;
        }

        const { data, error } = await admin.from(table).update(updates).eq("id", id).select().single();
        if (error) throw error;
        return response({ success: true, data });
      }
      case "adminDeleteTeam": {
        const id = body.id || body.team_id;
        const { error } = await admin.from("teams").delete().eq("id", id);
        if (error) throw error;
        return response({ success: true });
      }
      case "adminDeleteTournament":
      case "deleteTournamentCascade": {
        const id = body.tournament_id || body.id;
        if (action === "deleteTournamentCascade") await requireTournament(admin, user, id);
        const tables = ["match_events", "match_lineup_players", "match_lineups", "match_squads", "fan_predictions", "matches", "standings", "tournament_players", "teams", "tournament_sponsors", "tournament_followers", "tournament_moderators", "tournament_groups", "tournament_stages"];
        const counts: Record<string, number> = {};
        if (body.dry_run) {
          for (const table of tables) {
            const { count } = await admin.from(table).select("id", { count: "exact", head: true }).eq("tournament_id", id);
            counts[table] = count || 0;
          }
          return response({ success: true, dry_run: true, would_delete: counts });
        }
        for (const table of tables) counts[table] = await deleteRows(admin, table, "tournament_id", id);
        const { error } = await admin.from("tournaments").delete().eq("id", id);
        if (error) throw error;
        return response({ success: true, deleted: counts });
      }
      case "createTournamentStandings": {
        const id = body.tournament_id;
        await requireTournament(admin, user, id);
        const { data: teams, error } = await admin.from("teams").select("id,name,group_number").eq("tournament_id", id);
        if (error) throw error;
        const rows = (teams || []).map((t: any) => ({ tournament_id: id, team_id: t.id, team_name: t.name, group_number: t.group_number, played: 0, won: 0, drawn: 0, lost: 0, goals_for: 0, goals_against: 0, goal_difference: 0, points: 0 }));
        if (rows.length) await admin.from("standings").upsert(rows, { onConflict: "tournament_id,team_id" });
        return response({ success: true, message: `${rows.length} teams added`, count: rows.length });
      }
      case "cleanDuplicateStandings": {
        await requireAdmin(admin, user);
        let query = admin.from("standings").select("id,tournament_id,season_id,competition_id,team_id,team_name,updated_at").order("updated_at", { ascending: false });
        if (body.tournament_id) query = query.eq("tournament_id", body.tournament_id);
        const { data, error } = await query;
        if (error) throw error;
        const seen = new Set<string>(); const remove: string[] = [];
        for (const row of data || []) { const key = `${row.tournament_id || row.season_id || row.competition_id}:${row.team_id || String(row.team_name).toLowerCase()}`; if (seen.has(key)) remove.push(row.id); else seen.add(key); }
        if (remove.length) await admin.from("standings").delete().in("id", remove);
        return response({ success: true, message: `${remove.length} duplicate standings removed`, removed: remove.length });
      }
      case "removeDuplicateRegistrations": {
        await requireAdmin(admin, user);
        const { data, error } = await admin.from("team_registrations").select("id,tournament_id,team_id,created_at").order("created_at", { ascending: true });
        if (error) throw error;
        const seen = new Set<string>(); const duplicateIds: string[] = [];
        for (const row of data || []) { const key = `${row.tournament_id}:${row.team_id}`; if (seen.has(key)) duplicateIds.push(row.id); else seen.add(key); }
        if (!body.dry_run && duplicateIds.length) await admin.from("team_registrations").delete().in("id", duplicateIds);
        return response({ success: true, dry_run: Boolean(body.dry_run), duplicate_count: duplicateIds.length, ids: duplicateIds });
      }
      case "generatePlayerUniqueCode": {
        const id = body.player_id || body.id;
        const code = crypto.randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase();
        const table = body.table || "player_profiles";
        const { data, error } = await admin.from(table).update({ unique_code: code }).eq("id", id).select().single();
        if (error) throw error;
        return response({ success: true, code, player: data });
      }
      case "generateRegistrationTokens": {
        const id = body.tournament_id;
        await requireTournament(admin, user, id);
        const { data: teams } = await admin.from("teams").select("id,name").eq("tournament_id", id);
        const tokens = (teams || []).map((team: any) => ({ team_id: team.id, team_name: team.name, token: crypto.randomUUID(), url: `https://skor.africa/join-team?tournament=${id}&team=${team.id}` }));
        return response({ success: true, tokens });
      }
      case "getAnalyticsDashboard": {
        const tournamentId = body.tournament_id;
        if (!tournamentId) return fail("tournament_id is required");
        await requireTournament(admin, user, tournamentId);
        const { data: views, error } = await admin
          .from("page_views")
          .select("created_at,visitor_id,session_id,referrer,traffic_source,page_type,device_type,time_on_page_seconds")
          .eq("entity_type", "tournament")
          .eq("entity_id", tournamentId)
          .order("created_at", { ascending: true })
          .limit(50000);
        if (error) throw error;

        const rows = views || [];
        const countBy = (field: string, fallback: string) => rows.reduce((acc: Record<string, number>, row: any) => {
          const key = String(row[field] || fallback);
          acc[key] = (acc[key] || 0) + 1;
          return acc;
        }, {});
        const viewsOverTime = rows.reduce((acc: Record<string, number>, row: any) => {
          const key = String(row.created_at || "").slice(0, 10);
          if (key) acc[key] = (acc[key] || 0) + 1;
          return acc;
        }, {});
        const avgTime = rows.length
          ? Math.round(rows.reduce((sum: number, row: any) => sum + Number(row.time_on_page_seconds || 0), 0) / rows.length)
          : 0;
        return response({
          success: true,
          total_views: rows.length,
          unique_users: new Set(rows.map((row: any) => row.visitor_id).filter(Boolean)).size,
          unique_sessions: new Set(rows.map((row: any) => row.session_id).filter(Boolean)).size,
          avg_time_spent_seconds: avgTime,
          views_over_time: viewsOverTime,
          by_referrer: countBy("traffic_source", "direct"),
          by_section: countBy("page_type", "tournament"),
          by_device: countBy("device_type", "unknown"),
        });
      }
      case "getEntityAnalytics": {
        const entityType = String(body.entity_type || "").trim().toLowerCase();
        const requestedId = String(body.entity_id || "").trim();
        if (!entityType || !requestedId) return fail("entity_type and entity_id are required");

        let acceptedIds = [requestedId];
        if (entityType === "competition") {
          let { data: competition, error: competitionError } = await admin
            .from("competitions").select("id,slug,subdomain,created_by").eq("id", requestedId).maybeSingle();
          if (competitionError) throw competitionError;
          if (!competition) {
            const bySlug = await admin.from("competitions").select("id,slug,subdomain,created_by").eq("slug", requestedId).maybeSingle();
            if (bySlug.error) throw bySlug.error;
            competition = bySlug.data;
          }
          if (!competition) {
            const bySubdomain = await admin.from("competitions").select("id,slug,subdomain,created_by").eq("subdomain", requestedId).maybeSingle();
            if (bySubdomain.error) throw bySubdomain.error;
            competition = bySubdomain.data;
          }
          if (!competition) return fail("Competition not found", 404);
          await requireCompetition(admin, user, competition.id);
          acceptedIds = [competition.id, competition.slug, competition.subdomain].filter(Boolean);
        } else if (entityType === "tournament") {
          await requireTournament(admin, user, requestedId);
        } else {
          await requireAdmin(admin, user);
        }

        const limit = Math.min(Math.max(Number(body.limit || 20000), 1), 50000);
        const { data: views, error: viewsError } = await admin
          .from("page_views")
          .select("created_at,visitor_id,session_id,traffic_source,referrer,page_type,device_type,time_on_page_seconds,is_bounce")
          .eq("entity_type", entityType)
          .in("entity_id", acceptedIds)
          .order("created_at", { ascending: false })
          .limit(limit);
        if (viewsError) throw viewsError;
        return response({ success: true, views: views || [] });
      }
      case "paystackInit": {
        const key = Deno.env.get("PAYSTACK_SECRET_KEY");
        if (!key) throw new Error("PAYSTACK_SECRET_KEY is not configured");
        const payload: any = { email: body.email || user.email, amount: Number(body.amount_kobo || body.amount), callback_url: body.callback_url, metadata: body.metadata || { team_id: body.team_id, tournament_id: body.tournament_id } };
        if (body.subaccount) payload.subaccount = body.subaccount;
        const result = await fetch("https://api.paystack.co/transaction/initialize", { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify(payload) });
        const data = await result.json(); if (!result.ok || !data.status) throw new Error(data.message || "Paystack initialization failed");
        return response({ success: true, ...data.data });
      }
      case "createPaystackSubaccount": {
        await requireAdmin(admin, user);
        const key = Deno.env.get("PAYSTACK_SECRET_KEY"); if (!key) throw new Error("PAYSTACK_SECRET_KEY is not configured");
        const result = await fetch("https://api.paystack.co/subaccount", { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
        const data = await result.json(); if (!result.ok || !data.status) throw new Error(data.message || "Subaccount creation failed");
        return response({ success: true, ...data.data });
      }
      case "sendEmail": {
        await requireAdmin(admin, user);
        const content = body.html || String(body.body || "").replaceAll("\n", "<br>");
        const delivery = await sendEmail(admin, { to: body.to, subject: body.subject, html: brandedEmail({ eyebrow: body.eyebrow || "SKOR Africa", title: body.subject, content: `<div style="color:#d4d9df;font-size:15px;line-height:1.7">${content}</div>` }), text: body.text || body.body, templateKey: body.template_key || "admin_message", category: body.category || "newsletters", actorUserId: user.id, tournamentId: body.tournament_id, competitionId: body.competition_id, clubId: body.club_id, matchId: body.match_id, campaignId: body.campaign_id, segment: body.segment });
        return response({ success: true, delivery });
      }
      case "emailSystemStatus": {
        await requireAdmin(admin, user);
        const { count: failed } = await admin.from("email_notifications").select("id", { count: "exact", head: true }).eq("status", "failed");
        const { count: sent } = await admin.from("email_notifications").select("id", { count: "exact", head: true }).eq("status", "sent");
        return response({ success: true, provider: "mailtrap", configured: Boolean(Deno.env.get("MAILTRAP_API_TOKEN") || Deno.env.get("MAILTRAP_API_KEY")), from_configured: Boolean(Deno.env.get("EMAIL_FROM")), sent: sent || 0, failed: failed || 0 });
      }
      case "invokeLLM":
      case "generateMatchAnalysis": {
        const prompt = body.prompt || `Write a factual football match analysis from this JSON. Do not invent details.\n${JSON.stringify(body)}`;
        const result = await invokeOpenAI(prompt, body.schema || body.response_json_schema);
        return response({ success: true, ...result });
      }
      case "generateAIReport": {
        const playerId = body.playerId || body.player_id;
        const { data: profile } = await admin.from("player_profiles").select("*").eq("id", playerId).single();
        if (!profile) return fail("Player not found", 404);
        const { data: tournamentStats } = await admin.from("tournament_players")
          .select("goals, assists, appearances")
          .or(`display_name.ilike.${profile.full_name},profile_id.eq.${playerId}`);
        const totals = (tournamentStats || []).reduce((acc: any, t: any) => ({
          goals: acc.goals + Number(t.goals || 0), assists: acc.assists + Number(t.assists || 0), appearances: acc.appearances + Number(t.appearances || 0),
        }), { goals: 0, assists: 0, appearances: 0 });
        const prompt = `Write a short, encouraging scout report (100-180 words, plain text, no markdown) for a football player on Skôr Africa.\nPlayer: ${profile.full_name}\nPosition: ${profile.primary_position || "Unknown"}\nCareer stats: ${totals.appearances} appearances, ${totals.goals} goals, ${totals.assists} assists.\nIf stats are all zero, focus on position and potential instead of fabricating achievements.\nRespond with ONLY JSON: {"headline": "6-10 word headline", "content": "..."}`;
        const ai = await invokeOpenAI(prompt);
        let parsed: any = {};
        try { parsed = JSON.parse((ai.output || "{}").replace(/```json|```/g, "").trim()); } catch { parsed = { content: ai.output }; }
        const { data: inserted, error } = await admin.from("ai_analysis").insert({
          player_id: playerId, analysis_type: "player_report", content: parsed.content || "", headline: parsed.headline || null,
          model_version: Deno.env.get("OPENAI_MODEL") || "gpt-5-mini", generated_at: new Date().toISOString(),
        }).select().single();
        if (error) throw error;
        return response({ success: true, analysis: inserted });
      }
      case "generateTournamentOverview": {
        const tournamentId = body.tournamentId || body.tournament_id;
        const { data: tournament } = await admin.from("tournaments").select("*").eq("id", tournamentId).single();
        const { data: standings } = await admin.from("standings").select("*").eq("tournament_id", tournamentId).order("points", { ascending: false }).limit(5);
        const { data: topScorers } = await admin.from("tournament_players").select("display_name, goals").eq("tournament_id", tournamentId).order("goals", { ascending: false }).limit(5);
        const standingsText = (standings || []).map((s: any, i: number) => `${i + 1}. ${s.team_name} - ${s.points}pts (P${s.played} W${s.won} D${s.drawn} L${s.lost})`).join("\n");
        const scorersText = (topScorers || []).filter((p: any) => Number(p.goals || 0) > 0).map((p: any, i: number) => `${i + 1}. ${p.display_name} - ${p.goals} goals`).join("\n");
        const prompt = `Write a short tournament overview (150-250 words, plain text, no markdown) for Skôr Africa.\nTournament: ${tournament?.name || "Unknown"}\nTop of the table:\n${standingsText || "No standings yet."}\nTop scorers:\n${scorersText || "No goals yet."}\nRespond with ONLY JSON: {"headline": "6-10 word headline", "content": "..."}`;
        const ai = await invokeOpenAI(prompt);
        let parsed: any = {};
        try { parsed = JSON.parse((ai.output || "{}").replace(/```json|```/g, "").trim()); } catch { parsed = { content: ai.output }; }
        const { data: inserted, error } = await admin.from("ai_analysis").insert({
          tournament_id: tournamentId, analysis_type: "tournament_overview", content: parsed.content || "", headline: parsed.headline || null,
          model_version: Deno.env.get("OPENAI_MODEL") || "gpt-5-mini", generated_at: new Date().toISOString(),
        }).select().single();
        if (error) throw error;
        return response({ success: true, analysis: inserted });
      }
      case "generateKnockoutPrediction": {
        const tournamentId = body.tournamentId || body.tournament_id;
        const { data: tournament } = await admin.from("tournaments").select("*").eq("id", tournamentId).single();
        const { data: slots } = await admin.from("knockout_slots").select("*").eq("tournament_id", tournamentId).order("round_number");
        const upcoming = (slots || []).filter((s: any) => s.status !== "completed" && s.home_team_name && s.away_team_name);
        if (upcoming.length === 0) return fail("No upcoming knockout fixtures with both teams confirmed yet.");
        const { data: standings } = await admin.from("standings").select("*").eq("tournament_id", tournamentId);
        const formFor = (teamId: string) => { const s = (standings || []).find((row: any) => row.team_id === teamId); return s ? `P${s.played} W${s.won} D${s.drawn} L${s.lost}` : "no group-stage record"; };
        const fixturesText = upcoming.map((s: any) => `${s.round_name}: ${s.home_team_name} (${formFor(s.home_team_id)}) vs ${s.away_team_name} (${formFor(s.away_team_id)})`).join("\n");
        const prompt = `Predict knockout stage outcomes (150-250 words, plain text, no markdown) for Skôr Africa.\nTournament: ${tournament?.name || "Unknown"}\nUpcoming fixtures with group-stage form:\n${fixturesText}\nRespond with ONLY JSON: {"headline": "6-10 word headline", "content": "...", "confidence_pct": <integer 40-90>}`;
        const ai = await invokeOpenAI(prompt);
        let parsed: any = {};
        try { parsed = JSON.parse((ai.output || "{}").replace(/```json|```/g, "").trim()); } catch { parsed = { content: ai.output }; }
        const { data: inserted, error } = await admin.from("ai_analysis").insert({
          tournament_id: tournamentId, analysis_type: "knockout_prediction", content: parsed.content || "", headline: parsed.headline || null,
          confidence_pct: parsed.confidence_pct ?? null, model_version: Deno.env.get("OPENAI_MODEL") || "gpt-5-mini", generated_at: new Date().toISOString(),
        }).select().single();
        if (error) throw error;
        return response({ success: true, analysis: inserted });
      }
      case "sendWhatsAppNotification": {
        await requireAdmin(admin, user);
        if (!/^\+?[1-9]\d{7,14}$/.test(String(body.to || "")) || typeof body.message !== "string" || !body.message.trim() || body.message.length > 4096) return fail("Enter a valid recipient and a message of 1 to 4096 characters");
        const token = Deno.env.get("WHATSAPP_ACCESS_TOKEN"); const phoneId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID");
        if (!token || !phoneId) throw new Error("WhatsApp credentials are not configured");
        const result = await fetch(`https://graph.facebook.com/v23.0/${phoneId}/messages`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ messaging_product: "whatsapp", to: body.to, type: "text", text: { body: body.message } }) });
        const data = await result.json(); if (!result.ok) throw new Error(data?.error?.message || "WhatsApp delivery failed");
        return response({ success: true, delivery: data });
      }
      case "notifyClubPlayerAdded": {
        const clubId = body.club_id;
        await requireClub(admin, user, clubId);
        const email = String(body.player_email || "").trim();
        if (!validEmail(email)) return fail("Player email is required");
        const clubName = String(body.club_name || "your club");
        const playerName = String(body.player_name || "Player");
        const delivery = await sendEmail(admin, { to: email, subject: `You have been added to ${clubName}`, html: brandedEmail({ eyebrow: "Club invitation", title: `Welcome to ${clubName}`, intro: `Hi ${playerName}, your club manager has added you to the club squad on SKOR Africa.`, content: `<p style="color:#d4d9df;font-size:15px;line-height:1.7">Position: ${emailEscape(body.position || "Not specified")}${body.jersey_number ? `<br>Jersey number: ${emailEscape(body.jersey_number)}` : ""}</p>`, buttonLabel: "Open my player account", buttonUrl: "https://skor.africa/login" }), templateKey: "club_player_added", category: "club_updates", actorUserId: user.id, clubId, metadata: { player_name: playerName } });
        return response({ success: true, sent: delivery.skipped ? 0 : 1, skipped: Boolean(delivery.skipped) });
      }
      case "notifyClubClaimStatus": {
        await requireAdmin(admin, user);
        const { data: claim, error } = await admin.from("club_claims").select("id,club_id,club_name,claimant_email,claimant_name,status,admin_notes").eq("id", body.claim_id).single();
        if (error) throw error;
        if (!validEmail(claim.claimant_email)) return response({ success: true, sent: 0, skipped: 1, reason: "no_email" });
        const approved = claim.status === "approved";
        const delivery = await sendEmail(admin, { to: claim.claimant_email, subject: approved ? `The badge is now in your hands: ${claim.club_name}` : `Let us complete your ${claim.club_name} claim`, html: brandedEmail({ eyebrow: "Club management", title: approved ? "The badge is now in your hands" : "Your club story is still waiting", intro: approved ? `Hi ${claim.claimant_name || "Club Manager"}, your claim has been approved. You can now lead ${claim.club_name}'s official story on SKOR Africa, from the next lineup to the next trophy.` : `Hi ${claim.claimant_name || "Club Manager"}, we could not approve your ${claim.club_name} claim yet. One correction can get the club back on the pitch.`, content: claim.admin_notes ? `<p style="color:#d4d9df;font-size:15px;line-height:1.7">What to review: ${emailEscape(claim.admin_notes)}</p>` : "", buttonLabel: approved ? "Take charge of the club" : "Complete the club claim", buttonUrl: approved ? "https://skor.africa/club-manager-dashboard" : "https://skor.africa/clubs" }), templateKey: approved ? "club_claim_approved" : "club_claim_rejected", category: "club_updates", actorUserId: user.id, clubId: claim.club_id, metadata: { claim_id: claim.id, status: claim.status } });
        return response({ success: true, sent: delivery.skipped ? 0 : 1 });
      }
      case "notifyTeamRegistrationStatus": {
        const { data: team, error } = await admin.from("teams").select("id,name,tournament_id,manager_email,registration_status").eq("id", body.team_id).single();
        if (error) throw error;
        await requireTournament(admin, user, team.tournament_id);
        if (!validEmail(team.manager_email)) return response({ success: true, sent: 0, skipped: 1, reason: "no_manager_email" });
        const { data: tournament } = await admin.from("tournaments").select("name,start_date,registration_instructions").eq("id", team.tournament_id).maybeSingle();
        const approved = ["confirmed", "approved"].includes(String(team.registration_status || "").toLowerCase());
        const delivery = await sendEmail(admin, { to: team.manager_email, subject: approved ? `${team.name} has a place in ${tournament?.name || "the competition"}` : `${team.name} registration update`, html: brandedEmail({ eyebrow: "Team registration", title: approved ? "Your team is in" : "Your registration journey has moved", intro: approved ? `${team.name} is officially approved for ${tournament?.name || "the competition"}. The badge, the players and the ambition now have a place on the fixture list.` : `${team.name} is now marked ${team.registration_status || "Pending"} for ${tournament?.name || "the competition"}.`, content: tournament?.start_date ? `<p style="color:#d4d9df;font-size:15px;line-height:1.7">The road begins: ${emailEscape(tournament.start_date)}</p>` : "", buttonLabel: approved ? "Prepare the squad" : "Review registration", buttonUrl: `https://skor.africa/team-dashboard?team=${encodeURIComponent(team.id)}` }), templateKey: approved ? "team_registration_approved" : "team_registration_status", category: "competition_updates", actorUserId: user.id, tournamentId: team.tournament_id, metadata: { team_id: team.id, status: team.registration_status } });
        return response({ success: true, sent: delivery.skipped ? 0 : 1 });
      }
      case "notifyRefereeAssignment": {
        const { data: assignment, error } = await admin.from("match_assignments").select("id,match_id,tournament_id,referee_profile_id,user_email,role,status").eq("id", body.assignment_id).single();
        if (error) throw error;
        await requireTournament(admin, user, assignment.tournament_id);
        const { data: referee } = await admin.from("referee_profiles").select("full_name,email").eq("id", assignment.referee_profile_id).maybeSingle();
        const email = referee?.email || assignment.user_email;
        if (!validEmail(email)) return response({ success: true, sent: 0, skipped: 1, reason: "no_referee_email" });
        const { data: match } = await admin.from("matches").select("home_team_name,away_team_name,match_date,match_time,venue,round_name").eq("id", assignment.match_id).maybeSingle();
        const role = String(assignment.role || "match official").replaceAll("_", " ");
        const delivery = await sendEmail(admin, { to: email, subject: `The whistle is yours: ${match?.home_team_name || "Home"} vs ${match?.away_team_name || "Away"}`, html: brandedEmail({ eyebrow: "Official appointment", title: "The whistle is yours", intro: `Hi ${referee?.full_name || "Official"}, you have been trusted as ${role} for a match that deserves a fair, confident and professional performance.`, content: `<p style="color:#d4d9df;font-size:15px;line-height:1.7">${emailEscape(match?.home_team_name || "Home")} vs ${emailEscape(match?.away_team_name || "Away")}<br>${emailEscape(match?.match_date || "Date TBC")}${match?.match_time ? ` at ${emailEscape(match.match_time)}` : ""}${match?.venue ? `<br>${emailEscape(match.venue)}` : ""}</p>`, buttonLabel: "View my appointment", buttonUrl: "https://skor.africa/referee-dashboard" }), templateKey: "referee_match_assignment", category: "match_updates", actorUserId: user.id, tournamentId: assignment.tournament_id, matchId: assignment.match_id, metadata: { assignment_id: assignment.id, role: assignment.role } });
        return response({ success: true, sent: delivery.skipped ? 0 : 1 });
      }
      case "notifyRefereeReportStatus": {
        const { data: report, error } = await admin.from("referee_match_reports").select("id,match_id,tournament_id,referee_profile_id,status,disciplinary_notes").eq("id", body.report_id).single();
        if (error) throw error;
        await requireTournament(admin, user, report.tournament_id);
        const { data: referee } = await admin.from("referee_profiles").select("full_name,email").eq("id", report.referee_profile_id).maybeSingle();
        if (!validEmail(referee?.email)) return response({ success: true, sent: 0, skipped: 1, reason: "no_referee_email" });
        const accepted = ["verified", "approved", "accepted"].includes(String(report.status || "").toLowerCase());
        const delivery = await sendEmail(admin, { to: referee.email, subject: accepted ? "Your match report has been verified" : "Your match report needs attention", html: brandedEmail({ eyebrow: "Official match report", title: accepted ? "Match report accepted" : "Please review your match report", intro: accepted ? `Hi ${referee.full_name}, your official match report has been verified.` : `Hi ${referee.full_name}, the organizer returned your match report for correction.`, content: report.disciplinary_notes ? `<p style="color:#d4d9df;font-size:15px;line-height:1.7">Review note: ${emailEscape(report.disciplinary_notes)}</p>` : "", buttonLabel: "Open referee dashboard", buttonUrl: "https://skor.africa/referee-dashboard" }), templateKey: accepted ? "referee_report_verified" : "referee_report_correction", category: "match_updates", actorUserId: user.id, tournamentId: report.tournament_id, matchId: report.match_id, metadata: { report_id: report.id, status: report.status } });
        return response({ success: true, sent: delivery.skipped ? 0 : 1 });
      }
      case "notifyOrganizerAssignment": {
        await requireAdmin(admin, user);
        const { data: tournament, error } = await admin.from("tournaments").select("id,name,start_date,end_date,status,created_by").eq("id", body.tournament_id).single();
        if (error) throw error;
        let email = String(body.organizer_email || "").trim();
        if (!validEmail(email) && tournament.created_by) { const { data: owner } = await admin.auth.admin.getUserById(tournament.created_by); email = owner?.user?.email || ""; }
        if (!validEmail(email)) return response({ success: true, sent: 0, skipped: 1, reason: "no_organizer_email" });
        const delivery = await sendEmail(admin, { to: email, subject: `${tournament.name} is now in your hands`, html: brandedEmail({ eyebrow: "Organizer access", title: "Build a competition people will remember", intro: `You now have organizer access to ${tournament.name}. Every fixture, player record and defining moment can now be managed from one place on SKOR Africa.`, content: `<p style="color:#d4d9df;font-size:15px;line-height:1.7">Status: ${emailEscape(tournament.status || "Draft")}${tournament.start_date ? `<br>The journey begins: ${emailEscape(tournament.start_date)}` : ""}</p>`, buttonLabel: "Lead the competition", buttonUrl: `https://skor.africa/tournament-dashboard?id=${encodeURIComponent(tournament.id)}` }), templateKey: "organizer_assignment", category: "competition_updates", actorUserId: user.id, tournamentId: tournament.id });
        return response({ success: true, sent: delivery.skipped ? 0 : 1 });
      }
      case "notifyGameInstitutionStatus": {
        const { data: institution, error } = await admin.from("game_institutions").select("id,game_id,name,delegation_head,contact_email,registration_status,accreditation_status,review_notes").eq("id", body.institution_id).single();
        if (error) throw error;
        await requireGame(admin, user, institution.game_id);
        if (!validEmail(institution.contact_email)) return response({ success: true, sent: 0, skipped: 1, reason: "no_institution_email" });
        const { data: game } = await admin.from("multi_sport_games").select("name,start_date,end_date,city,state").eq("id", institution.game_id).maybeSingle();
        const status = institution.registration_status || institution.accreditation_status || "registered";
        const delivery = await sendEmail(admin, { to: institution.contact_email, subject: `${institution.name} registration update for ${game?.name || "the Games"}`, html: brandedEmail({ eyebrow: "Institution and delegation", title: `Registration status: ${status}`, intro: `Hi ${institution.delegation_head || "Delegation Head"}, ${institution.name} has a new registration update for ${game?.name || "the Games"}.`, content: `<p style="color:#d4d9df;font-size:15px;line-height:1.7">Status: ${emailEscape(status)}${institution.review_notes ? `<br>Review note: ${emailEscape(institution.review_notes)}` : ""}${game?.start_date ? `<br>Games dates: ${emailEscape(game.start_date)} to ${emailEscape(game.end_date || "TBC")}` : ""}</p>`, buttonLabel: "Open delegation registration", buttonUrl: "https://skor.africa/gatig/register" }), templateKey: `game_institution_${String(status).toLowerCase().replaceAll(" ", "_")}`, category: "competition_updates", actorUserId: user.id, metadata: { game_id: institution.game_id, institution_id: institution.id, status } });
        return response({ success: true, sent: delivery.skipped ? 0 : 1 });
      }
      case "notifyGameAthleteStatus": {
        const { data: athlete, error } = await admin.from("game_athletes").select("id,game_id,institution_id,full_name,email,registration_status,eligibility_status,medical_clearance_status,accreditation_status,accreditation_code").eq("id", body.athlete_id).single();
        if (error) throw error;
        await requireGame(admin, user, athlete.game_id);
        if (!validEmail(athlete.email)) return response({ success: true, sent: 0, skipped: 1, reason: "no_athlete_email" });
        const { data: game } = await admin.from("multi_sport_games").select("name,start_date,city").eq("id", athlete.game_id).maybeSingle();
        const status = body.status_type === "accreditation" ? athlete.accreditation_status : body.status_type === "medical" ? athlete.medical_clearance_status : athlete.eligibility_status;
        const delivery = await sendEmail(admin, { to: athlete.email, subject: `${game?.name || "Games"} athlete status update`, html: brandedEmail({ eyebrow: "Athlete registration", title: `${body.status_type || "Eligibility"} status: ${status || "Pending"}`, intro: `Hi ${athlete.full_name}, your athlete record has been updated.`, content: `<p style="color:#d4d9df;font-size:15px;line-height:1.7">Eligibility: ${emailEscape(athlete.eligibility_status || "Pending")}<br>Medical clearance: ${emailEscape(athlete.medical_clearance_status || "Pending")}<br>Accreditation: ${emailEscape(athlete.accreditation_status || "Pending")}${athlete.accreditation_code ? `<br>Accreditation code: ${emailEscape(athlete.accreditation_code)}` : ""}</p>`, buttonLabel: "Open Games hub", buttonUrl: "https://skor.africa/gatig" }), templateKey: `game_athlete_${body.status_type || "status"}`, category: "competition_updates", actorUserId: user.id, metadata: { game_id: athlete.game_id, athlete_id: athlete.id } });
        return response({ success: true, sent: delivery.skipped ? 0 : 1 });
      }
      case "notifyGameOfficialAssignment": {
        const { data: assignment, error } = await admin.from("game_event_official_assignments").select("id,game_id,event_id,official_id,assignment_role,status,notes").eq("id", body.assignment_id).single();
        if (error) throw error;
        await requireGame(admin, user, assignment.game_id);
        const { data: official } = await admin.from("game_technical_officials").select("full_name,email,role").eq("id", assignment.official_id).maybeSingle();
        const { data: event } = await admin.from("game_events").select("title,event_date,start_time,venue_area,stage,category").eq("id", assignment.event_id).maybeSingle();
        if (!validEmail(official?.email)) return response({ success: true, sent: 0, skipped: 1, reason: "no_official_email" });
        const role = String(assignment.assignment_role || official?.role || "technical official").replaceAll("_", " ");
        const delivery = await sendEmail(admin, { to: official.email, subject: `Your Games appointment: ${event?.title || "Event assignment"}`, html: brandedEmail({ eyebrow: "Technical official appointment", title: "A Games moment has been entrusted to you", intro: `Hi ${official.full_name}, you have been appointed as ${role}. Your judgement will help turn competition into a trusted official record.`, content: `<p style="color:#d4d9df;font-size:15px;line-height:1.7">${emailEscape(event?.title || "Event")}<br>${emailEscape(event?.event_date || "Date TBC")}${event?.start_time ? ` at ${emailEscape(event.start_time)}` : ""}${event?.venue_area ? `<br>${emailEscape(event.venue_area)}` : ""}</p>`, buttonLabel: "View Games appointment", buttonUrl: "https://skor.africa/gatig" }), templateKey: "game_official_assignment", category: "match_updates", actorUserId: user.id, metadata: { game_id: assignment.game_id, event_id: assignment.event_id, assignment_id: assignment.id, role: assignment.assignment_role } });
        return response({ success: true, sent: delivery.skipped ? 0 : 1 });
      }
      case "notifyPlayerRegistration": {
        const playerId = body.player_id;
        const { data: player, error } = await admin.from("tournament_players").select("id,tournament_id,team_id,display_name,player_email,position,jersey_number").eq("id", playerId).single();
        if (error) throw error;
        await requireTournament(admin, user, player.tournament_id);
        if (!validEmail(player.player_email)) return response({ success: true, sent: 0, skipped: 1, reason: "no_email" });
        const { data: tournament } = await admin.from("tournaments").select("name").eq("id", player.tournament_id).maybeSingle();
        const { data: team } = await admin.from("teams").select("name").eq("id", player.team_id).maybeSingle();
        const delivery = await sendEmail(admin, { to: player.player_email, subject: `Your registration for ${tournament?.name || "a SKOR Africa competition"}`, html: brandedEmail({ eyebrow: "Player registration", title: "Your player registration is on record", intro: `Hi ${player.display_name}, you have been registered for ${team?.name || "your team"} in ${tournament?.name || "the competition"}.`, content: `<p style="color:#d4d9df;font-size:15px;line-height:1.7">Your match records, goals, cards and awards can now be attached to this registration.</p>`, buttonLabel: "View SKOR Africa", buttonUrl: "https://skor.africa/login" }), templateKey: "player_registration", category: "competition_updates", actorUserId: user.id, tournamentId: player.tournament_id, metadata: { player_id: player.id, team_id: player.team_id } });
        return response({ success: true, sent: delivery.skipped ? 0 : 1 });
      }
      case "notifyMatchdayPlayers": {
        const matchId = body.matchId || body.match_id;
        const { data: match, error } = await admin.from("matches").select("id,tournament_id,home_team_id,away_team_id,home_team_name,away_team_name,match_date,match_time,venue").eq("id", matchId).single();
        if (error) throw error;
        await requireTournament(admin, user, match.tournament_id);
        const { data: players } = await admin.from("tournament_players").select("display_name,player_email,team_id").eq("tournament_id", match.tournament_id).in("team_id", [match.home_team_id, match.away_team_id]).not("player_email", "is", null);
        let sent = 0, skipped = 0, failed = 0;
        for (const player of players || []) {
          try {
            const delivery = await sendEmail(admin, { to: player.player_email, subject: `${match.home_team_name} vs ${match.away_team_name} is ready`, html: brandedEmail({ eyebrow: "Matchday", title: `${match.home_team_name} vs ${match.away_team_name}`, intro: `Hi ${player.display_name}, your match is now live or ready for matchday action.`, content: `<p style="color:#d4d9df;font-size:15px;line-height:1.7">${emailEscape(match.match_date || "Date TBC")}${match.match_time ? ` at ${emailEscape(match.match_time)}` : ""}${match.venue ? `<br>${emailEscape(match.venue)}` : ""}</p>`, buttonLabel: "Open Match Centre", buttonUrl: `https://skor.africa/match-day?match=${encodeURIComponent(match.id)}&tournament=${encodeURIComponent(match.tournament_id)}` }), templateKey: "matchday_player", category: "match_updates", actorUserId: user.id, tournamentId: match.tournament_id, matchId: match.id });
            delivery.skipped ? skipped++ : sent++;
          } catch { failed++; }
        }
        return response({ success: true, sent, skipped, failed, recipients: players?.length || 0 });
      }
      case "notifyFollowers": {
        const tournamentId = body.tournament_id || body.tournamentId;
        await requireTournament(admin, user, tournamentId);
        const { data: followers } = await admin.from("tournament_followers").select("user_id").eq("tournament_id", tournamentId);
        const ids = [...new Set((followers || []).map((x: any) => x.user_id).filter(Boolean))];
        const { data: usersData, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
        if (error) throw error;
        const emails = usersData.users.filter((x: any) => ids.includes(x.id) && validEmail(x.email)).map((x: any) => x.email);
        const matchName = String(body.match_name || "A match you follow");
        const isLive = body.type === "live";
        let sent = 0, failed = 0;
        for (const email of emails) try { await sendEmail(admin, { to: email, subject: isLive ? `${matchName} is live` : `${matchName} update`, html: brandedEmail({ eyebrow: isLive ? "Live match" : "Competition update", title: isLive ? `${matchName} is live now` : matchName, intro: body.message || "A new update has been recorded for a competition you follow.", buttonLabel: "Open Match Centre", buttonUrl: body.match_id ? `https://skor.africa/match-day?match=${encodeURIComponent(body.match_id)}` : `https://skor.africa/tournament?id=${encodeURIComponent(tournamentId)}` }), templateKey: isLive ? "follower_match_live" : "follower_update", category: "match_updates", actorUserId: user.id, tournamentId }); sent++; } catch { failed++; }
        return response({ success: true, sent, failed, recipients: emails.length });
      }
      case "alertIncompleteSquads": {
        const tournamentId = body.tournament_id;
        const competitionId = body.competition_id;
        if (tournamentId) await requireTournament(admin, user, tournamentId); else await requireCompetition(admin, user, competitionId);
        let teamQuery = admin.from("teams").select("id,name,manager_email,tournament_id,competition_id");
        teamQuery = tournamentId ? teamQuery.eq("tournament_id", tournamentId) : teamQuery.eq("competition_id", competitionId);
        const { data: teams, error } = await teamQuery;
        if (error) throw error;
        const ids = (teams || []).map((x: any) => x.id);
        const { data: players } = ids.length ? await admin.from("tournament_players").select("team_id").in("team_id", ids) : { data: [] };
        const counts = (players || []).reduce((map: Record<string, number>, p: any) => ({ ...map, [p.team_id]: (map[p.team_id] || 0) + 1 }), {});
        const minimum = Number(body.minimum_players || 11);
        const incomplete = (teams || []).filter((x: any) => validEmail(x.manager_email) && (counts[x.id] || 0) < minimum);
        let sent = 0, failed = 0;
        for (const team of incomplete) try { await sendEmail(admin, { to: team.manager_email, subject: `${team.name} squad registration is incomplete`, html: brandedEmail({ eyebrow: "Squad registration", title: "Complete your squad registration", intro: `${team.name} currently has ${counts[team.id] || 0} registered player(s). The required minimum is ${minimum}.`, content: body.deadline ? `<p style="color:#d4d9df;font-size:15px;line-height:1.7">Registration deadline: ${emailEscape(body.deadline)}</p>` : "", buttonLabel: "Open club dashboard", buttonUrl: "https://skor.africa/club-manager-dashboard" }), templateKey: "incomplete_squad", category: "competition_updates", actorUserId: user.id, tournamentId: team.tournament_id, competitionId: team.competition_id, segment: "incomplete_squads", metadata: { team_id: team.id, player_count: counts[team.id] || 0, minimum } }); sent++; } catch { failed++; }
        return response({ success: true, alerts_sent: sent, failed, eligible: incomplete.length });
      }
      case "sendClaimProfileInvites": {
        await requireAdmin(admin, user);
        const playerIds = Array.isArray(body.player_ids) ? body.player_ids.slice(0, 500) : [];
        const { data: players, error } = await admin.from("tournament_players").select("id,display_name,player_email,tournament_id").in("id", playerIds);
        if (error) throw error;
        let sent = 0, failed = 0;
        for (const player of players || []) {
          if (!validEmail(player.player_email)) continue;
          try { await sendEmail(admin, { to: player.player_email, subject: `Claim your ${player.display_name} player record`, html: brandedEmail({ eyebrow: "SKOR player identity", title: "Your football record is waiting", intro: `A player record for ${player.display_name} already exists on SKOR Africa. Claim it to keep your competition history connected to one profile.`, buttonLabel: "Claim my player profile", buttonUrl: `https://skor.africa/claim?player_id=${encodeURIComponent(player.id)}` }), templateKey: "claim_player_profile", category: "transactional", actorUserId: user.id, tournamentId: player.tournament_id, segment: "unclaimed_players", metadata: { player_id: player.id } }); sent++; } catch { failed++; }
        }
        return response({ success: true, sent, failed, total: players?.length || 0 });
      }
      case "linkMigratedEmailToPlayer": {
        await requireAdmin(admin, user);
        const mappingId = String(body.mapping_old_id || "").trim();
        const playerId = String(body.player_id || "").trim();
        if (!mappingId || !playerId) return fail("Migrated contact and player record are required");
        const { data: contact, error: contactError } = await admin.from("user_id_mapping").select("old_id,email,full_name,role,status").eq("old_id", mappingId).single();
        if (contactError) throw contactError;
        if (!validEmail(contact.email)) return fail("The migrated contact has no valid email address");
        const { data: player, error: playerError } = await admin.from("tournament_players").select("id,display_name,player_email,profile_id,claim_status,tournament_id,team_id").eq("id", playerId).single();
        if (playerError) throw playerError;
        if (player.profile_id || String(player.claim_status || "").toLowerCase() === "claimed") return fail("This player record has already been claimed", 409);
        if (player.player_email && player.player_email.toLowerCase() !== contact.email.toLowerCase()) return fail("This player record is already linked to another email", 409);
        const { error: updateError } = await admin.from("tournament_players").update({
          player_email: contact.email.toLowerCase(),
          claim_status: "unclaimed",
          claim_requester_name: contact.full_name || null,
          claim_requester_email: contact.email.toLowerCase(),
        }).eq("id", player.id);
        if (updateError) throw updateError;
        const delivery = await sendEmail(admin, {
          to: contact.email,
          subject: `${player.display_name}, your football story is waiting`,
          html: brandedEmail({
            eyebrow: "Your SKOR Africa identity",
            title: "This record carries your name. Make it yours.",
            intro: `A football record for ${player.display_name} already exists on SKOR Africa. It may contain the matches, goals, cards and awards that tell part of your journey.`,
            content: `<p style="color:#d4d9df;font-size:15px;line-height:1.7">Sign in with <strong style="color:#ffffff">${emailEscape(contact.email)}</strong>, review the record and claim it. Once confirmed, future performances can stay connected to one permanent player profile.</p>`,
            buttonLabel: "Claim my football record",
            buttonUrl: `https://skor.africa/claim?player_id=${encodeURIComponent(player.id)}`,
          }),
          templateKey: "claim_player_profile",
          category: "transactional",
          actorUserId: user.id,
          tournamentId: player.tournament_id,
          segment: "unclaimed_players",
          metadata: { player_id: player.id, mapping_old_id: contact.old_id, team_id: player.team_id },
        });
        return response({ success: true, linked: true, sent: delivery.skipped ? 0 : 1, player_id: player.id, email: contact.email });
      }
      case "submitSitemap": {
        await requireAdmin(admin, user);
        const siteUrl = new URL(body.site_url || "https://skor.africa/");
        const sitemapUrl = new URL(body.sitemap_url || body.url || "https://skor.africa/sitemap.xml");
        if (siteUrl.protocol !== "https:" || sitemapUrl.protocol !== "https:" || siteUrl.hostname !== sitemapUrl.hostname) {
          return fail("Site URL and sitemap URL must use HTTPS and the same domain");
        }
        const url = sitemapUrl.toString();
        const result = await fetch(url, { method: "GET" });
        if (!result.ok) throw new Error(`Sitemap returned HTTP ${result.status}`);
        const xml = await result.text();
        if (!xml.includes("<urlset") && !xml.includes("<sitemapindex")) throw new Error("The URL did not return a valid XML sitemap");
        const urlCount = (xml.match(/<loc>/g) || []).length;
        return response({ success: true, url, status: result.status, url_count: urlCount });
      }
      case "rebuildTournamentStats":
      case "syncMatchEventStats": {
        const id = body.tournament_id; await requireTournament(admin, user, id);
        const authorization = req.headers.get("Authorization")!;
        const result = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/recalculate_standings`, { method: "POST", headers: { Authorization: authorization, "Content-Type": "application/json" }, body: JSON.stringify({ tournament_id: id }) });
        const data = await result.json(); if (!result.ok) throw new Error(data.error || "Stats rebuild failed");
        return response({ success: true, report: data });
      }
      case "recordBasketballEvent": {
        const matchId = body.match_id;
        const { data: match, error: matchError } = await admin.from("matches").select("*").eq("id", matchId).single();
        if (matchError || !match) return fail("Match not found", 404);
        await requireTournament(admin, user, match.tournament_id);
        if (!body.team_id || !body.event_type) return fail("team_id and event_type are required");
        const points = [1, 2, 3].includes(Number(body.points)) ? Number(body.points) : 0;
        const event = {
          match_id: matchId, tournament_id: match.tournament_id, competition_id: match.competition_id,
          season_id: match.season_id, team_id: body.team_id, team_name: body.team_name,
          player_id: body.player_id || null, player_name: body.player_name || null,
          quarter: Number(body.quarter || 1), game_clock_time: body.game_clock_time || null,
          event_type: body.event_type, points, assisting_player_id: body.assisting_player_id || null,
          assisting_player_name: body.assisting_player_name || null, foul_type: body.foul_type || null,
          free_throws_awarded: Number(body.free_throws_awarded || 0), caused_disqualification: Boolean(body.caused_disqualification),
          notes: body.notes || null, created_by: user.id,
        };
        const { data: inserted, error: insertError } = await admin.from("basketball_events").insert(event).select().single();
        if (insertError) throw insertError;
        if (points) {
          const isHome = body.team_id === match.home_team_id;
          const scoreField = isHome ? "home_score" : "away_score";
          const { error: scoreError } = await admin.from("matches").update({ [scoreField]: Number(match[scoreField] || 0) + points, status: match.status === "Scheduled" ? "Live" : match.status }).eq("id", matchId);
          if (scoreError) throw scoreError;
        }
        if (body.player_id) {
          const { data: stat } = await admin.from("basketball_player_stats").select("*").eq("match_id", matchId).eq("player_id", body.player_id).maybeSingle();
          const next: any = stat || { match_id: matchId, tournament_id: match.tournament_id, player_id: body.player_id, player_name: body.player_name, team_id: body.team_id, team_name: body.team_name };
          next.points = Number(next.points || 0) + points;
          if (points === 1) { next.ftm = Number(next.ftm || 0) + 1; next.fta = Number(next.fta || 0) + 1; }
          if (points === 2) { next.fgm = Number(next.fgm || 0) + 1; next.fga = Number(next.fga || 0) + 1; next.two_pm = Number(next.two_pm || 0) + 1; next.two_pa = Number(next.two_pa || 0) + 1; }
          if (points === 3) { next.fgm = Number(next.fgm || 0) + 1; next.fga = Number(next.fga || 0) + 1; next.three_pm = Number(next.three_pm || 0) + 1; next.three_pa = Number(next.three_pa || 0) + 1; }
          if (body.event_type === "assist") next.ast = Number(next.ast || 0) + 1;
          if (body.event_type === "rebound_offensive") { next.oreb = Number(next.oreb || 0) + 1; next.reb = Number(next.reb || 0) + 1; }
          if (body.event_type === "rebound_defensive") { next.dreb = Number(next.dreb || 0) + 1; next.reb = Number(next.reb || 0) + 1; }
          if (body.event_type === "steal") next.stl = Number(next.stl || 0) + 1;
          if (body.event_type === "block") next.blk = Number(next.blk || 0) + 1;
          if (body.event_type === "turnover") next.turnovers = Number(next.turnovers || 0) + 1;
          if (body.event_type === "foul") { next.pf = Number(next.pf || 0) + 1; next.fouled_out = next.pf >= 5 || Boolean(body.caused_disqualification); }
          const { error: statError } = stat ? await admin.from("basketball_player_stats").update(next).eq("id", stat.id) : await admin.from("basketball_player_stats").insert(next);
          if (statError) throw statError;
        }
        return response({ success: true, event: inserted });
      }
      case "basketballGameAction": {
        const matchId = body.match_id;
        const { data: match, error: matchError } = await admin.from("matches").select("*").eq("id", matchId).single();
        if (matchError || !match) return fail("Match not found", 404);
        await requireTournament(admin, user, match.tournament_id);
        const { data: state } = await admin.from("basketball_matches").select("*").eq("match_id", matchId).maybeSingle();
        const currentQuarter = Number(state?.current_quarter || 1);
        const actionName = body.action;
        if (actionName === "start") {
          const row = { match_id: matchId, tournament_id: match.tournament_id, current_quarter: currentQuarter, game_clock_seconds: Number(state?.game_clock_seconds || 600), match_status: "live" };
          const { error } = state ? await admin.from("basketball_matches").update(row).eq("id", state.id) : await admin.from("basketball_matches").insert(row); if (error) throw error;
          await admin.from("matches").update({ status: "Live" }).eq("id", matchId);
        } else if (actionName === "next_quarter") {
          if (!state) return fail("Start the game first");
          await admin.from("basketball_matches").update({ current_quarter: currentQuarter + 1, game_clock_seconds: currentQuarter >= 4 ? 300 : 600, home_team_fouls_this_quarter: 0, away_team_fouls_this_quarter: 0 }).eq("id", state.id);
        } else if (actionName === "complete") {
          if (Number(match.home_score || 0) === Number(match.away_score || 0)) return fail("A basketball game cannot finish tied. Add an overtime period.");
          await admin.from("basketball_matches").update({ match_status: "completed", game_clock_seconds: 0 }).eq("match_id", matchId);
          await admin.from("matches").update({ status: "Completed" }).eq("id", matchId);
          await rebuildBasketballStandings(admin, match.tournament_id);
        } else if (actionName === "timeout") {
          if (!state || !["home", "away"].includes(body.side)) return fail("Start the game and choose a side");
          const field = body.side === "home" ? "home_timeouts_remaining" : "away_timeouts_remaining";
          await admin.from("basketball_matches").update({ [field]: Math.max(0, Number(state[field] ?? 5) - 1) }).eq("id", state.id);
        } else if (actionName === "set_clock") {
          if (!state) return fail("Start the game first");
          const seconds = Math.max(0, Number(body.game_clock_seconds || 0));
          await admin.from("basketball_matches").update({ game_clock_seconds: seconds, shot_clock_remaining_seconds: Math.max(0, Number(body.shot_clock_remaining_seconds ?? state.shot_clock_remaining_seconds ?? 24)) }).eq("id", state.id);
        } else return fail("Unsupported basketball game action");
        return response({ success: true, action: actionName });
      }
      case "deleteBasketballEvent": {
        const eventId = body.event_id;
        const { data: event, error: eventError } = await admin.from("basketball_events").select("*").eq("id", eventId).single();
        if (eventError || !event) return fail("Basketball event not found", 404);
        await requireTournament(admin, user, event.tournament_id);
        const { data: match, error: matchError } = await admin.from("matches").select("*").eq("id", event.match_id).single();
        if (matchError) throw matchError;
        const { error } = await admin.from("basketball_events").delete().eq("id", eventId); if (error) throw error;
        const rebuilt = await rebuildBasketballMatch(admin, match);
        if (match.status === "Completed") await rebuildBasketballStandings(admin, match.tournament_id);
        return response({ success: true, rebuilt });
      }
      case "rebuildBasketballTournament": {
        const tournamentId = body.tournament_id; await requireTournament(admin, user, tournamentId);
        const { data: matches, error } = await admin.from("matches").select("*").eq("tournament_id", tournamentId); if (error) throw error;
        for (const match of matches || []) await rebuildBasketballMatch(admin, match);
        const standings = await rebuildBasketballStandings(admin, tournamentId);
        return response({ success: true, matches: matches?.length || 0, standings });
      }
      case "closeSportTournament": {
        const tournamentId = body.tournament_id;
        const { data: tournament, error: tournamentError } = await admin.from("tournaments").select("*").eq("id", tournamentId).single();
        if (tournamentError || !tournament) return fail("Tournament not found", 404);
        await requireTournament(admin, user, tournamentId);
        const sport = String(tournament.sport || "").toLowerCase();
        if (!["basketball", "athletics"].includes(sport)) return fail("This closing workflow supports basketball and athletics");
        const { competitionId, seasonId } = await ensureCompetitionSeason(admin, user, tournament);
        await admin.from("competition_hall_of_fames").delete().eq("tournament_id", tournamentId).eq("source", "automatic_sport_close");
        const seasonName = tournament.name; const seasonYear = Number(String(tournament.start_date || new Date().getFullYear()).slice(0, 4));
        const hallRows: any[] = [];
        let champion: any = null; let runnerUp: any = null; let topPerformer: any = null;
        if (sport === "basketball") {
          const { count: games } = await admin.from("matches").select("id", { count: "exact", head: true }).eq("tournament_id", tournamentId);
          const { count: incomplete } = await admin.from("matches").select("id", { count: "exact", head: true }).eq("tournament_id", tournamentId).neq("status", "Completed");
          if (!games) return fail("Add and complete at least one basketball game before closing");
          if (incomplete) return fail(`${incomplete} basketball game(s) are not completed`);
          const standings = await rebuildBasketballStandings(admin, tournamentId); champion = standings[0]; runnerUp = standings[1];
          const { data: stats } = await admin.from("basketball_player_stats").select("*").eq("tournament_id", tournamentId);
          const totals = new Map<string, any>();
          for (const stat of stats || []) { const row = totals.get(stat.player_id) || { player_id: stat.player_id, player_name: stat.player_name, team_id: stat.team_id, team_name: stat.team_name, points: 0, reb: 0, ast: 0, stl: 0, blk: 0, turnovers: 0 }; for (const key of ["points","reb","ast","stl","blk","turnovers"]) row[key] += Number(stat[key] || 0); totals.set(stat.player_id, row); }
          const leaders = [...totals.values()].sort((a: any,b: any) => b.points-a.points); const mvp = [...totals.values()].sort((a: any,b: any) => (b.points+b.reb+b.ast+b.stl+b.blk-b.turnovers)-(a.points+a.reb+a.ast+a.stl+a.blk-a.turnovers))[0]; topPerformer = mvp || leaders[0];
          if (champion) hallRows.push({ record_type: "champion", title: "Basketball Champions", team_id: champion.team_id, team_name: champion.team_name, club_name: champion.team_name, value: champion.points });
          if (runnerUp) hallRows.push({ record_type: "runner_up", title: "Basketball Runners-up", team_id: runnerUp.team_id, team_name: runnerUp.team_name, club_name: runnerUp.team_name, value: runnerUp.points });
          if (leaders[0]) hallRows.push({ record_type: "basketball_top_scorer", title: "Scoring Champion", player_id: leaders[0].player_id, player_name: leaders[0].player_name, team_id: leaders[0].team_id, team_name: leaders[0].team_name, value: leaders[0].points, notes: `${leaders[0].points} points` });
          if (mvp) hallRows.push({ record_type: "basketball_mvp", title: "Most Valuable Player", player_id: mvp.player_id, player_name: mvp.player_name, team_id: mvp.team_id, team_name: mvp.team_name, value: mvp.points+mvp.reb+mvp.ast+mvp.stl+mvp.blk-mvp.turnovers, notes: `${mvp.points} PTS, ${mvp.reb} REB, ${mvp.ast} AST` });
        } else {
          const { data: events } = await admin.from("athletics_events").select("id,event_name,status").eq("tournament_id", tournamentId);
          if (!events?.length) return fail("Add and complete at least one athletics event before closing");
          const incomplete = events.filter((event: any) => event.status !== "completed"); if (incomplete.length) return fail(`${incomplete.length} athletics event(s) are not completed`);
          const { data: points } = await admin.from("championship_points_logs").select("*").eq("tournament_id", tournamentId);
          const teams = new Map<string, any>(); const athletes = new Map<string, any>();
          for (const point of points || []) { const tk = point.team_id || point.team_name; const tr = teams.get(tk) || { team_id: point.team_id, team_name: point.team_name, points: 0 }; tr.points += Number(point.points_earned || 0); teams.set(tk,tr); const ak = point.athlete_id || point.athlete_name; const ar = athletes.get(ak) || { athlete_id: point.athlete_id, athlete_name: point.athlete_name, team_id: point.team_id, team_name: point.team_name, points: 0, golds: 0 }; ar.points += Number(point.points_earned || 0); if (Number(point.position)===1) ar.golds++; athletes.set(ak,ar); }
          const standings = [...teams.values()].sort((a:any,b:any)=>b.points-a.points); champion=standings[0]; runnerUp=standings[1]; topPerformer=[...athletes.values()].sort((a:any,b:any)=>b.golds-a.golds||b.points-a.points)[0];
          if (champion) hallRows.push({ record_type: "champion", title: "Athletics Meet Champions", team_id: champion.team_id, team_name: champion.team_name, club_name: champion.team_name, value: champion.points });
          if (runnerUp) hallRows.push({ record_type: "runner_up", title: "Athletics Meet Runners-up", team_id: runnerUp.team_id, team_name: runnerUp.team_name, club_name: runnerUp.team_name, value: runnerUp.points });
          if (topPerformer) hallRows.push({ record_type: "athletics_best_athlete", title: "Best Athlete", player_id: topPerformer.athlete_id, player_name: topPerformer.athlete_name, team_id: topPerformer.team_id, team_name: topPerformer.team_name, value: topPerformer.points, notes: `${topPerformer.golds} gold medal(s), ${topPerformer.points} points` });
          for (const point of (points || []).filter((p:any)=>Number(p.position)===1)) hallRows.push({ record_type: "athletics_event_winner", title: point.event_name, player_id: point.athlete_id, player_name: point.athlete_name, team_id: point.team_id, team_name: point.team_name, value: point.points_earned, notes: "Gold medal" });
          const { data: records } = await admin.from("athletics_records").select("*").eq("tournament_id", tournamentId);
          for (const record of records || []) hallRows.push({ record_type: "athletics_record", title: `${record.discipline} ${record.record_type || "record"}`, player_id: record.athlete_id, player_name: record.athlete_name, team_id: record.team_id, team_name: record.team_name, value: record.result_value, notes: record.result_display || record.description });
        }
        const common = { competition_id: competitionId, season_id: seasonId, tournament_id: tournamentId, competition_name: tournament.name, season_name: seasonName, season_year: seasonYear, source: "automatic_sport_close", verified: true, created_by: user.id };
        if (hallRows.length) { const { error } = await admin.from("competition_hall_of_fames").insert(hallRows.map(row => ({ ...common, ...row }))); if (error) throw error; }
        await admin.from("tournaments").update({ status: "Completed", registration_open: false, champion_team_id: champion?.team_id || null, champion_team_name: champion?.team_name || null, runner_up_team_name: runnerUp?.team_name || null, top_scorer_name: topPerformer?.player_name || topPerformer?.athlete_name || null, top_scorer_goals: Number(topPerformer?.points || 0) }).eq("id", tournamentId);
        await admin.from("seasons").update({ status: "Completed", champion_team_id: champion?.team_id || null, champion_team_name: champion?.team_name || null, top_scorer_name: topPerformer?.player_name || topPerformer?.athlete_name || null, top_scorer_goals: Number(topPerformer?.points || 0) }).eq("id", seasonId);
        await admin.from("competitions").update({ status: "Completed" }).eq("id", competitionId);
        return response({ success: true, competition_id: competitionId, season_id: seasonId, hall_of_fame_records: hallRows.length, champion, runner_up: runnerUp, top_performer: topPerformer });
      }
      case "validateTournamentClosure": {
        const tournamentId = String(body.tournament_id || "");
        await requireTournament(admin, user, tournamentId);
        const { data: tournament, error: tournamentError } = await admin.from("tournaments").select("*").eq("id", tournamentId).single();
        if (tournamentError || !tournament) return fail("Tournament not found", 404);
        const [{ data: matches, error: matchError }, { data: teams }, { data: players }, { count: motmCount }] = await Promise.all([
          admin.from("matches").select("id,status,home_team_id,away_team_id,home_score,away_score,went_to_pens,home_score_pens,away_score_pens,home_penalty_score,away_penalty_score,round_name,stage").eq("tournament_id", tournamentId),
          admin.from("teams").select("id,name,club_id").eq("tournament_id", tournamentId),
          admin.from("tournament_players").select("id,display_name,profile_id,team_id").eq("tournament_id", tournamentId),
          admin.from("match_player_awards").select("id", { count: "exact", head: true }).eq("tournament_id", tournamentId),
        ]);
        if (matchError) throw matchError;
        const completeStatuses = new Set(["completed", "ended", "full time", "full_time", "walkover", "cancelled"]);
        const unresolved = (matches || []).filter((match: any) => !completeStatuses.has(String(match.status || "").toLowerCase()));
        const missingScores = (matches || []).filter((match: any) => completeStatuses.has(String(match.status || "").toLowerCase()) && !["cancelled"].includes(String(match.status || "").toLowerCase()) && (match.home_score == null || match.away_score == null));
        const penaltyTies = (matches || []).filter((match: any) => Boolean(match.went_to_pens) && Number(match.home_score_pens ?? match.home_penalty_score) === Number(match.away_score_pens ?? match.away_penalty_score));
        const finalMatches = (matches || []).filter((match: any) => /final/i.test(`${match.round_name || ""} ${match.stage || ""}`) && !/semi|quarter|third/i.test(`${match.round_name || ""} ${match.stage || ""}`));
        const unlinkedPlayers = (players || []).filter((player: any) => !player.profile_id);
        const blockers: any[] = [];
        const warnings: any[] = [];
        if (!(teams || []).length) blockers.push({ code: "NO_TEAMS", label: "No teams", detail: "Add tournament teams before closing." });
        if (!(matches || []).length) blockers.push({ code: "NO_FIXTURES", label: "No fixtures", detail: "At least one fixture is required." });
        if (unresolved.length) blockers.push({ code: "UNRESOLVED_FIXTURES", label: "Unresolved fixtures", detail: `${unresolved.length} fixture(s) are scheduled, live, postponed or abandoned.` });
        if (missingScores.length) blockers.push({ code: "MISSING_SCORES", label: "Missing scores", detail: `${missingScores.length} completed fixture(s) have no final score.` });
        if (penaltyTies.length) blockers.push({ code: "PENALTY_TIES", label: "Invalid penalty result", detail: `${penaltyTies.length} shootout(s) still have equal penalty scores.` });
        if (["knockout", "group_knockout", "cup"].includes(String(tournament.tournament_type || "").toLowerCase()) && !finalMatches.length) blockers.push({ code: "NO_FINAL", label: "Final missing", detail: "No final fixture could be identified." });
        if (!String(tournament.awards || "").trim()) warnings.push({ code: "NO_AWARDS", label: "Awards not configured", detail: "Add the official tournament awards before archiving." });
        if (!motmCount) warnings.push({ code: "NO_MOTM", label: "No match awards", detail: "No Man of the Match award is recorded." });
        if (unlinkedPlayers.length) warnings.push({ code: "UNLINKED_PLAYERS", label: "Unlinked player identities", detail: `${unlinkedPlayers.length} player(s) are not linked to permanent profiles.` });
        return response({ success: true, ready: blockers.length === 0, blockers, warnings, summary: `${matches?.length || 0} fixtures, ${teams?.length || 0} teams, ${players?.length || 0} players checked.` });
      }
      case "closeFootballTournament": {
        const tournamentId = String(body.tournament_id || "");
        const { data: tournament, error: tournamentError } = await admin.from("tournaments").select("*").eq("id", tournamentId).single();
        if (tournamentError || !tournament) return fail("Tournament not found", 404);
        await requireTournament(admin, user, tournamentId);
        const { data: teams, error: teamError } = await admin.from("teams").select("id,name,club_id").eq("tournament_id", tournamentId);
        if (teamError) throw teamError;
        const byId = new Map((teams || []).map((team: any) => [team.id, team]));
        const champion: any = byId.get(String(body.champion_team_id || ""));
        if (!champion) return fail("Select a valid tournament champion");
        const runnerUp: any = byId.get(String(body.runner_up_team_id || "")) || null;
        const thirdPlace: any = byId.get(String(body.third_place_team_id || "")) || null;
        const { data: closureMatches, error: closureMatchError } = await admin.from("matches").select("id,status,home_score,away_score,went_to_pens,home_score_pens,away_score_pens,home_penalty_score,away_penalty_score").eq("tournament_id", tournamentId);
        if (closureMatchError) throw closureMatchError;
        const completeStatuses = new Set(["completed", "ended", "full time", "full_time", "walkover", "cancelled"]);
        const unresolved = (closureMatches || []).filter((match: any) => !completeStatuses.has(String(match.status || "").toLowerCase()));
        if (unresolved.length) return fail(`${unresolved.length} fixture(s) must be completed or formally cancelled before closing`);
        const missingScores = (closureMatches || []).filter((match: any) => String(match.status || "").toLowerCase() !== "cancelled" && (match.home_score == null || match.away_score == null));
        if (missingScores.length) return fail(`${missingScores.length} completed fixture(s) are missing a final score`);
        const penaltyTies = (closureMatches || []).filter((match: any) => Boolean(match.went_to_pens) && Number(match.home_score_pens ?? match.home_penalty_score) === Number(match.away_score_pens ?? match.away_penalty_score));
        if (penaltyTies.length) return fail(`${penaltyTies.length} penalty shootout(s) do not have a winner`);
        const { competitionId, seasonId } = await ensureCompetitionSeason(admin, user, tournament);
        const endDate = body.end_date || tournament.end_date || new Date().toISOString().slice(0, 10);
        const topScorerName = String(body.top_scorer_name || "").trim() || null;
        const topScorerGoals = body.top_scorer_goals === "" || body.top_scorer_goals == null ? null : Number(body.top_scorer_goals);
        const topScorer = topScorerName ? (await admin.from("tournament_players").select("id,profile_id,display_name,team_id,team_name").eq("tournament_id", tournamentId).ilike("display_name", topScorerName).limit(1)).data?.[0] : null;
        const { count: matchesPlayed } = await admin.from("matches").select("id", { count: "exact", head: true }).eq("tournament_id", tournamentId).in("status", ["Completed", "Ended"]);
        const { data: completedMatches } = await admin.from("matches").select("home_score,away_score").eq("tournament_id", tournamentId).in("status", ["Completed", "Ended"]);
        const totalGoals = (completedMatches || []).reduce((sum: number, match: any) => sum + Number(match.home_score || 0) + Number(match.away_score || 0), 0);
        const startDate = tournament.start_date ? new Date(`${tournament.start_date}T00:00:00Z`) : new Date();
        const finishDate = new Date(`${endDate}T00:00:00Z`);
        const year = Number(String(tournament.start_date || endDate).slice(0, 4));
        const historyPayload = {
          competition_id: competitionId, season_id: seasonId, tournament_id: tournamentId, competition_name: tournament.name,
          season_name: tournament.name, season_label: tournament.name, season_year: year, year, was_held: true,
          archive_status: "complete", status: "Completed", start_month: startDate.getUTCMonth() + 1, start_year: startDate.getUTCFullYear(),
          end_month: finishDate.getUTCMonth() + 1, end_year: finishDate.getUTCFullYear(), champion_team_id: champion.id,
          champion_name: champion.name, champion_team: champion.name, champion_club_id: champion.club_id || null,
          runner_up_team_id: runnerUp?.id || null, runner_up_name: runnerUp?.name || null, runner_up_team: runnerUp?.name || null,
          runner_up_club_id: runnerUp?.club_id || null, third_place_team_id: thirdPlace?.id || null,
          third_place_team: thirdPlace?.name || null, third_place_club_id: thirdPlace?.club_id || null,
          top_scorer_name: topScorerName, top_scorer_goals: topScorerGoals, top_scorer_team: topScorer?.team_name || null,
          top_scorer_profile_id: topScorer?.profile_id || null, num_teams: teams?.length || 0, teams_count: teams?.length || 0,
          matches_played: matchesPlayed || 0, total_goals: totalGoals, archived_at: new Date().toISOString(), archived_by: user.id, created_by: user.id,
        };
        const { data: existingHistory } = await admin.from("historical_seasons").select("id").eq("tournament_id", tournamentId).maybeSingle();
        let historicalSeasonId = existingHistory?.id;
        if (historicalSeasonId) {
          const { error } = await admin.from("historical_seasons").update(historyPayload).eq("id", historicalSeasonId); if (error) throw error;
        } else {
          const { data, error } = await admin.from("historical_seasons").insert(historyPayload).select("id").single(); if (error) throw error; historicalSeasonId = data.id;
        }
        await admin.from("competition_hall_of_fames").delete().eq("tournament_id", tournamentId).eq("source", "automatic_football_close");
        const common = { competition_id: competitionId, season_id: seasonId, tournament_id: tournamentId, historical_season_id: historicalSeasonId, competition_name: tournament.name, season_name: tournament.name, season_year: year, source: "automatic_football_close", verified: true, created_by: user.id };
        const hallRows: any[] = [{ ...common, record_type: "champion", title: "Champions", team_id: champion.id, team_name: champion.name, club_id: champion.club_id || null, club_name: champion.name }];
        if (runnerUp) hallRows.push({ ...common, record_type: "runner_up", title: "Runners-up", team_id: runnerUp.id, team_name: runnerUp.name, club_id: runnerUp.club_id || null, club_name: runnerUp.name });
        if (thirdPlace) hallRows.push({ ...common, record_type: "third_place", title: "Third Place", team_id: thirdPlace.id, team_name: thirdPlace.name, club_id: thirdPlace.club_id || null, club_name: thirdPlace.name });
        if (topScorerName) hallRows.push({ ...common, record_type: "top_scorer", title: "Top Scorer", player_id: topScorer?.id || null, profile_id: topScorer?.profile_id || null, player_name: topScorerName, team_id: topScorer?.team_id || null, team_name: topScorer?.team_name || null, club_name: topScorer?.team_name || null, value: topScorerGoals, notes: topScorerGoals == null ? null : `${topScorerGoals} goals` });
        const { error: hallError } = await admin.from("competition_hall_of_fames").insert(hallRows); if (hallError) throw hallError;
        const { error: tournamentUpdateError } = await admin.from("tournaments").update({ status: "Completed", registration_open: false, end_date: endDate, champion_team_id: champion.id, champion_team_name: champion.name, runner_up_team_name: runnerUp?.name || null, third_place_team_name: thirdPlace?.name || null, top_scorer_name: topScorerName, top_scorer_goals: topScorerGoals }).eq("id", tournamentId); if (tournamentUpdateError) throw tournamentUpdateError;
        const { error: seasonUpdateError } = await admin.from("seasons").update({ status: "Completed", end_date: endDate, champion_team_id: champion.id, champion_team_name: champion.name, top_scorer_name: topScorerName, top_scorer_goals: topScorerGoals }).eq("id", seasonId); if (seasonUpdateError) throw seasonUpdateError;
        await admin.from("competitions").update({ status: "Completed", total_seasons: 1, total_teams: teams?.length || 0, total_matches: matchesPlayed || 0, total_goals: totalGoals, last_history_sync_at: new Date().toISOString() }).eq("id", competitionId);
        return response({ success: true, competition_id: competitionId, season_id: seasonId, historical_season_id: historicalSeasonId, hall_of_fame_records: hallRows.length });
      }
      case "savePrediction": {
        const matchId = String(body.match_id || "");
        const homeScore = Number(body.predicted_home_score); const awayScore = Number(body.predicted_away_score);
        const extras = body.extras && typeof body.extras === "object" ? body.extras : {};
        const confidenceLevel = ["normal", "high", "max"].includes(String(body.confidence_level || "normal")) ? String(body.confidence_level || "normal") : "normal";
        const confidenceMultiplier = confidenceLevel === "max" ? 3 : confidenceLevel === "high" ? 2 : 1;
        const comboSize = Object.values(extras).filter((value: any) => value !== null && value !== undefined && value !== "").length;
        const referralToken = body.referral_token ? String(body.referral_token) : null;
        if (!matchId || !Number.isInteger(homeScore) || homeScore < 0 || !Number.isInteger(awayScore) || awayScore < 0) return fail("Enter valid non-negative whole-number scores");
        const { data: match, error } = await admin.from("matches").select("id,tournament_id,status,match_date,match_time").eq("id", matchId).single();
        if (error || !match) return fail("Match not found", 404);
        if (["live", "completed", "ended", "cancelled", "postponed"].includes(String(match.status || "").toLowerCase())) return fail("Predictions are closed for this match");
        if (match.match_date) { const kickoff = new Date(`${match.match_date}T${match.match_time || "00:00:00"}`); if (!Number.isNaN(kickoff.getTime()) && kickoff.getTime() <= Date.now()) return fail("Predictions closed at kickoff"); }
        await admin.from("fan_predictions").delete().eq("match_id", matchId).eq("user_id", user.id).eq("is_settled", false);
        const { data: prediction, error: insertError } = await admin.from("fan_predictions").insert({ user_id: user.id, match_id: matchId, tournament_id: match.tournament_id, predicted_home_score: homeScore, predicted_away_score: awayScore, predicted_outcome: homeScore > awayScore ? "home" : awayScore > homeScore ? "away" : "draw", extras, confidence_level: confidenceLevel, confidence_multiplier: confidenceMultiplier, combo_size: comboSize, referral_token: referralToken, points_awarded: 0, is_settled: false, created_by: user.id }).select().single();
        if (insertError) throw insertError;
        return response({ success: true, prediction });
      }
      case "saveNewsroomPost": {
        await requireAdmin(admin, user);
        const postId = body.id ? String(body.id) : null; const payload = body.post || {};
        if (!String(payload.title || "").trim()) return fail("A title is required");
        const allowed = ["title","subtitle","slug","excerpt","content","cover_image","cover_image_url","category","status","tags","author","seo_title","seo_description","seo_keywords","reading_time","featured_competition","featured_player","featured_club","published_at","competition_id","tournament_id","player_id","club_id","newsroom_section","source_type","source_name","source_url","is_featured","is_trending","featured_rank","game_id","game_sport_id","game_athlete_id","game_institution_id","game_event_id","youtube_url","youtube_video_id"];
        const clean: any = Object.fromEntries(allowed.filter(key => payload[key] !== undefined).map(key => [key, payload[key]]));
        // WAUG newsroom writes must go through the guarded newsroom operation.
        let existingPost: any = null;
        if (postId) {
          const { data, error } = await admin.from("blog_posts")
            .select("id,game_id,game_sport_id,game_athlete_id,game_institution_id,game_event_id")
            .eq("id", postId).maybeSingle();
          if (error) throw error;
          existingPost = data;
        }
        const { data: waugGame } = await admin.from("multi_sport_games").select("id").eq("slug","waug-2026").maybeSingle();
        const targetGameId = String(payload.game_id || existingPost?.game_id || "");
        const isWaugStory = Boolean(waugGame?.id && targetGameId === String(waugGame.id));
        if (isWaugStory) {
          const waugData: any = {};
          for (const key of ["title","slug","content","excerpt","cover_image_url","status","game_sport_id","game_athlete_id","game_institution_id","game_event_id","subtitle","cover_image","category","author","seo_title","seo_description","seo_keywords","reading_time","newsroom_section","source_type","source_name","source_url","is_featured","is_trending","featured_rank","youtube_url","youtube_video_id"]) {
            if (clean[key] !== undefined) waugData[key] = clean[key];
          }
          if (!waugData.game_sport_id && existingPost?.game_sport_id) waugData.game_sport_id = existingPost.game_sport_id;
          if (!waugData.game_athlete_id && existingPost?.game_athlete_id) waugData.game_athlete_id = existingPost.game_athlete_id;
          if (!waugData.game_institution_id && existingPost?.game_institution_id) waugData.game_institution_id = existingPost.game_institution_id;
          if (!waugData.game_event_id && existingPost?.game_event_id) waugData.game_event_id = existingPost.game_event_id;
          const actor = userClient(req);
          const { data: result, error: rpcError } = await actor.rpc("waug_newsroom_v1", {
            p_data: waugData,
            p_id: postId,
            p_offset: 0,
            p_sport: waugData.game_sport_id || null,
          });
          if (rpcError) throw rpcError;
          const rows = Array.isArray(result?.rows) ? result.rows : [];
          const post = postId ? (rows.find((row: any) => String(row.id) === String(postId)) || rows[0] || null) : (rows[0] || null);
          return response({ success: true, post, newsroom: result });
        }
        if (postId) { const { data, error } = await admin.from("blog_posts").update(clean).eq("id", postId).select().single(); if (error) throw error; return response({ success: true, post: data }); }
        clean.created_by = user.id; clean.author_id = user.id;
        const { data, error } = await admin.from("blog_posts").insert(clean).select().single(); if (error) throw error;
        return response({ success: true, post: data });
      }
      case "deleteNewsroomPost": {
        await requireAdmin(admin, user);
        const id = String(body.id || ""); if (!id) return fail("Post ID is required");
        const { error } = await admin.from("blog_posts").delete().eq("id", id); if (error) throw error;
        return response({ success: true });
      }
      case "syncRosterToSquad": {
        const clubId = body.club_id;
        if (!clubId) return fail("club_id is required");
        const role = await roleOf(admin, user.id);
        const { data: club } = await admin.from("clubs").select("owner_user_id,manager_email").eq("id", clubId).maybeSingle();
        if (!club || (club.owner_user_id !== user.id && club.manager_email !== user.email && !["admin", "super_admin"].includes(role))) return fail("Club manager access required", 403);
        const { data: teams, error: teamError } = await admin.from("teams").select("id,tournament_id,season_id").eq("club_id", clubId).not("tournament_id", "is", null);
        if (teamError) throw teamError;
        const { data: players, error: playerError } = await admin.from("team_players").select("*").eq("club_id", clubId).not("status", "in", "(released,transferred)");
        if (playerError) throw playerError;
        const results = [];
        for (const team of teams || []) {
          const { data: existing } = await admin.from("tournament_players").select("profile_id,display_name").eq("team_id", team.id);
          const keys = new Set((existing || []).map((p: any) => p.profile_id || String(p.display_name).trim().toLowerCase()));
          const rows = (players || []).filter((p: any) => !keys.has(p.profile_id || String(p.display_name).trim().toLowerCase())).map((p: any) => ({ tournament_id: team.tournament_id, season_id: team.season_id, team_id: team.id, profile_id: p.profile_id || p.player_id || null, display_name: p.display_name, jersey_number: p.jersey_number, position: p.position }));
          if (rows.length) { const { error } = await admin.from("tournament_players").insert(rows); if (error) throw error; }
          results.push({ team_id: team.id, newly_added: rows.length });
        }
        return response({ success: true, results });
      }
      case "syncClubDatabase": {
        await requireAdmin(admin, user);
        const { data: teams, error } = await admin.from("teams").select("id,name,club_id,tournament_id");
        if (error) throw error;
        const missing = (teams || []).filter((team: any) => !team.club_id);
        const duplicates = new Map<string, string[]>();
        for (const team of teams || []) { const key = String(team.name).trim().toLowerCase(); duplicates.set(key, [...(duplicates.get(key) || []), team.id]); }
        const duplicateGroups = [...duplicates.entries()].filter(([, ids]) => ids.length > 1).map(([name, ids]) => ({ name, ids }));
        return response({ success: true, action: body.action || "report", report: { total_teams: teams?.length || 0, missing_club_links: missing.length, duplicate_name_groups: duplicateGroups.length }, missing, duplicates: duplicateGroups, message: "Club database audit completed. No destructive merge is performed automatically." });
      }
      case "linkPlayerProfiles": {
        await requireAdmin(admin, user);
        const { data: unlinked, error } = await admin.from("team_players").select("id,user_id,display_name,player_email").is("profile_id", null);
        if (error) throw error;
        const { data: profiles } = await admin.from("player_profiles").select("id,user_id,full_name");
        let linked = 0;
        for (const player of unlinked || []) {
          const match = (profiles || []).find((p: any) => (player.user_id && p.user_id === player.user_id) || String(p.full_name).trim().toLowerCase() === String(player.display_name).trim().toLowerCase());
          if (match) { const { error: updateError } = await admin.from("team_players").update({ profile_id: match.id }).eq("id", player.id); if (updateError) throw updateError; linked++; }
        }
        return response({ success: true, linked, unmatched: (unlinked?.length || 0) - linked });
      }
      case "migrateTournamentToCompetitionSeason": {
        const id = body.tournament_id; await requireTournament(admin, user, id);
        const { data: tournament, error } = await admin.from("tournaments").select("*").eq("id", id).single(); if (error) throw error;
        if (tournament.competition_id && tournament.season_id) return response({ success: true, competition_id: tournament.competition_id, season_id: tournament.season_id, message: "Tournament is already migrated." });
        const slug = `${String(tournament.slug || tournament.name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "")}-${id.slice(0, 6)}`;
        const { data: competition, error: competitionError } = await admin.from("competitions").insert({ name: tournament.name, slug, sport: tournament.sport || "Football", description: tournament.description, logo_url: tournament.logo_url, banner_url: tournament.banner_url, status: tournament.status, is_public: tournament.is_public, created_by: user.id }).select().single(); if (competitionError) throw competitionError;
        const { data: season, error: seasonError } = await admin.from("seasons").insert({ competition_id: competition.id, tournament_id: id, name: tournament.name, status: tournament.status, start_date: tournament.start_date, end_date: tournament.end_date, champion_team_id: tournament.champion_team_id, champion_team_name: tournament.champion_team_name, top_scorer_name: tournament.top_scorer_name, top_scorer_goals: tournament.top_scorer_goals }).select().single(); if (seasonError) throw seasonError;
        await admin.from("tournaments").update({ competition_id: competition.id, season_id: season.id }).eq("id", id);
        await admin.from("teams").update({ competition_id: competition.id, season_id: season.id }).eq("tournament_id", id);
        await admin.from("matches").update({ competition_id: competition.id, season_id: season.id }).eq("tournament_id", id);
        await admin.from("tournament_players").update({ season_id: season.id }).eq("tournament_id", id);
        return response({ success: true, competition_id: competition.id, season_id: season.id, message: "Competition and season created and linked." });
      }
      case "generateMultiStageTournament": {
        const id = body.tournament_id; await requireTournament(admin, user, id);
        const { data: teams, error } = await admin.from("teams").select("id,name").eq("tournament_id", id).order("name"); if (error) throw error;
        if (!teams || teams.length < 2) return fail("At least two teams are required");
        const stageType = body.stage || "group";
        const { data: stage, error: stageError } = await admin.from("tournament_stages").insert({ tournament_id: id, stage_name: stageType === "group" ? "Group Stage" : stageType === "semi" ? "Semi-Final" : stageType === "final" ? "Final" : "Knockout", stage_type: stageType, stage_order: 1, status: "upcoming", teams_advance: body.teams_advance_per_group || 2, created_by: user.id }).select().single(); if (stageError) throw stageError;
        const fixtures: any[] = [];
        if (stageType === "group") {
          const count = Math.max(1, Math.min(Number(body.num_groups || 1), teams.length));
          const groups = Array.from({ length: count }, (_, i) => ({ name: `Group ${String.fromCharCode(65 + i)}`, teams: [] as any[] }));
          teams.forEach((team: any, i: number) => groups[i % count].teams.push(team));
          for (let gi = 0; gi < groups.length; gi++) {
            const group = groups[gi]; const { data: groupRow, error: groupError } = await admin.from("tournament_groups").insert({ tournament_id: id, stage_id: stage.id, group_name: group.name, group_order: gi + 1 }).select().single(); if (groupError) throw groupError;
            for (let i = 0; i < group.teams.length; i++) for (let j = i + 1; j < group.teams.length; j++) fixtures.push({ tournament_id: id, stage_id: stage.id, home_team_id: group.teams[i].id, away_team_id: group.teams[j].id, home_team_name: group.teams[i].name, away_team_name: group.teams[j].name, status: "Scheduled", stage: group.name, round_name: group.name, created_by: user.id });
            await admin.from("teams").update({ group_number: gi + 1 }).in("id", group.teams.map((t: any) => t.id));
          }
        } else {
          for (let i = 0; i + 1 < teams.length; i += 2) fixtures.push({ tournament_id: id, stage_id: stage.id, home_team_id: teams[i].id, away_team_id: teams[i + 1].id, home_team_name: teams[i].name, away_team_name: teams[i + 1].name, status: "Scheduled", stage: stage.stage_name, round_name: stage.stage_name, created_by: user.id });
        }
        if (fixtures.length) { const { error: fixtureError } = await admin.from("matches").insert(fixtures); if (fixtureError) throw fixtureError; }
        return response({ success: true, stage_id: stage.id, fixtures_count: fixtures.length });
      }
      default:
        return fail(`Unsupported backend action: ${action}`, 404);
    }
  } catch (error: any) {
    const message = error?.message || String(error);
    if (message === "ADMIN_REQUIRED") return fail("Platform administrator access required", 403);
    if (message === "TOURNAMENT_REQUIRED") return fail("Tournament owner or moderator access required", 403);
    if (message === "COMPETITION_REQUIRED") return fail("Competition owner or staff access required", 403);
    if (message === "CLUB_REQUIRED") return fail("Club owner or manager access required", 403);
    if (message === "GAME_REQUIRED") return fail("Games owner or management-team access required", 403);
    return fail(message, 500);
  }
});
