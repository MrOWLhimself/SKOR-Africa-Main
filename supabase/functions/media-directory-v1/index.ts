import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.107.0";

const headers = { "Content-Type": "application/json", "Cache-Control": "public, max-age=60, s-maxage=120" };
const ok = (data: unknown) => new Response(JSON.stringify(data), { status: 200, headers });
const fail = (error: string, status = 400) => new Response(JSON.stringify({ valid: false, error }), { status, headers: { ...headers, "Cache-Control": "no-store" } });
const clean = (value: unknown) => String(value || "").trim().slice(0, 120);

Deno.serve(async (request) => {
  if (request.method !== "GET") return fail("Method not allowed", 405);
  const providedKey = request.headers.get("X-SKOR-Media-Key") || request.headers.get("apikey") || "";
  const privateKey = Deno.env.get("MEDIA_DIRECTORY_API_KEY") || "";
  const keyAccepted = privateKey ? providedKey === privateKey : providedKey.length >= 20;
  if (!keyAccepted) return fail("Invalid media directory key", 401);
  const url = new URL(request.url);
  const db = createClient(Deno.env.get("SUPABASE_URL") || "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "", { auth: { persistSession: false } });
  const action = clean(url.searchParams.get("action") || "directory");
  try {
    if (action === "validate") {
      const definitions = [
        ["competition_id", "competitions"], ["tournament_id", "tournaments"], ["match_id", "matches"], ["club_id", "clubs"], ["player_id", "player_profiles"],
      ] as const;
      const supplied = definitions.filter(([field]) => clean(url.searchParams.get(field)));
      if (!supplied.length) return fail("At least one record ID is required");
      const checks = await Promise.all(supplied.map(async ([field, table]) => {
        const id = clean(url.searchParams.get(field));
        const { data, error } = await db.from(table).select("id").eq("id", id).maybeSingle();
        return { field, id, valid: !error && !!data };
      }));
      const invalid = checks.filter(item => !item.valid);
      return invalid.length ? fail(`Unknown SKOR record: ${invalid.map(x => x.field).join(", ")}`, 404) : ok({ valid: true, records: checks });
    }

    const tournamentId = clean(url.searchParams.get("tournament_id"));
    const competitionId = clean(url.searchParams.get("competition_id"));
    const [{ data: competitions, error: competitionError }, { data: tournaments, error: tournamentError }] = await Promise.all([
      db.from("competitions").select("id,name,slug,sport,logo_url,status,location_city,location_state").eq("is_public", true).order("name").limit(200),
      db.from("tournaments").select("id,competition_id,name,slug,sport,status,start_date,end_date,logo_url").eq("is_public", true).order("start_date", { ascending: false }).limit(300),
    ]);
    if (competitionError || tournamentError) throw competitionError || tournamentError;
    let matches: unknown[] = [];
    if (tournamentId || competitionId) {
      let query = db.from("matches").select("id,tournament_id,competition_id,home_team_name,away_team_name,status,match_date,match_time,venue").order("match_date", { ascending: false }).limit(300);
      query = tournamentId ? query.eq("tournament_id", tournamentId) : query.eq("competition_id", competitionId);
      const result = await query;
      if (result.error) throw result.error;
      matches = result.data || [];
    }
    return ok({ valid: true, competitions: competitions || [], tournaments: tournaments || [], matches });
  } catch (error) {
    console.error("media-directory-v1", error);
    return fail("The SKOR media directory is temporarily unavailable", 500);
  }
});
