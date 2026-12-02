import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type,x-skor-api-key", "Access-Control-Allow-Methods": "GET,OPTIONS" };
const json = (body: unknown, status = 200, extra: Record<string,string> = {}) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": status === 200 ? "public,max-age=30,stale-while-revalidate=120" : "no-store", ...extra } });
const hex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map(v => v.toString(16).padStart(2,"0")).join("");
const hash = async (value: string) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  const started = Date.now();
  const rawKey = req.headers.get("x-skor-api-key")?.trim();
  if (!rawKey) return json({ error: "api_key_required" }, 401);

  const url = new URL(req.url);
  const resource = url.pathname.split("/").filter(Boolean).pop() || "";
  const allowedResources: Record<string,string> = {
    institutions: "institutions:read", schedule: "fixtures:read", results: "results:read",
    athletes: "athletes:read", rankings: "rankings:read", leaderboards: "leaderboards:read", opportunities: "opportunities:read"
  };
  const requiredScope = allowedResources[resource];
  if (!requiredScope) return json({ error: "resource_not_found", version: "v1" }, 404);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const keyHash = await hash(rawKey);
  const { data: keyRow } = await admin.from("platform_api_keys").select("id,status,scopes,expires_at,consumer_id,platform_api_consumers!inner(status,allowed_scopes,rate_limit_per_minute,entitlement_id)").eq("key_hash",keyHash).maybeSingle();
  const consumer = Array.isArray(keyRow?.platform_api_consumers) ? keyRow.platform_api_consumers[0] : keyRow?.platform_api_consumers;
  if (!keyRow || keyRow.status !== "active" || consumer?.status !== "active" || (keyRow.expires_at && new Date(keyRow.expires_at) <= new Date())) return json({ error: "api_key_invalid_or_revoked" }, 401);
  const scopes = new Set([...(keyRow.scopes || []), ...(consumer?.allowed_scopes || [])]);
  if (!scopes.has(requiredScope) && !scopes.has("network:read")) return json({ error: "scope_not_entitled", required_scope: requiredScope }, 403);

  const since = new Date(Date.now() - 60_000).toISOString();
  const { count } = await admin.from("platform_api_usage_events").select("id", { count: "exact", head: true }).eq("api_key_id",keyRow.id).gte("occurred_at",since);
  const limit = Number(consumer?.rate_limit_per_minute || 60);
  if (Number(count || 0) >= limit) {
    await admin.from("platform_api_usage_events").insert({ api_key_id:keyRow.id,resource,status_code:429,metadata:{ version:"v1" } });
    return json({ error: "rate_limit_exceeded", limit, window_seconds: 60 }, 429, { "Retry-After":"60" });
  }

  const qp = (key:string) => url.searchParams.get(key) || null;
  const calls: Record<string,[string,Record<string,unknown>]> = {
    institutions:["public_institution_directory",{p_country:qp("country"),p_region:qp("region"),p_institution_type:qp("type"),p_sport_slug:qp("sport"),p_limit:Math.min(Number(qp("limit")||24),50),p_offset:Number(qp("offset")||0)}],
    schedule:["public_network_schedule",{p_date:qp("date")||new Date().toISOString().slice(0,10),p_sport_slug:qp("sport"),p_institution_slug:qp("institution"),p_status:qp("status"),p_limit:Math.min(Number(qp("limit")||50),100),p_offset:Number(qp("offset")||0)}],
    results:["public_network_results",{p_sport_slug:qp("sport"),p_institution_slug:qp("institution"),p_date_from:qp("from"),p_date_to:qp("to"),p_limit:Math.min(Number(qp("limit")||50),100),p_offset:Number(qp("offset")||0)}],
    athletes:["public_network_athletes",{p_sport_slug:qp("sport"),p_position:qp("position"),p_institution_slug:qp("institution"),p_verified_only:qp("verified")==="true",p_limit:Math.min(Number(qp("limit")||24),50),p_offset:Number(qp("offset")||0)}],
    rankings:["public_network_rankings",{p_methodology_key:qp("key")||"institution-football",p_period_key:qp("period"),p_limit:Math.min(Number(qp("limit")||50),100)}],
    leaderboards:["public_network_leaderboard",{p_leaderboard_key:qp("key")||"institution-football-goals",p_period_key:qp("period"),p_limit:Math.min(Number(qp("limit")||50),100)}],
    opportunities:["public_network_opportunities",{p_sport_slug:qp("sport"),p_type:qp("type"),p_limit:Math.min(Number(qp("limit")||24),50),p_offset:Number(qp("offset")||0)}],
  };
  const [fn,args] = calls[resource];
  const { data, error } = await admin.rpc(fn,args);
  const status = error ? 500 : 200;
  await Promise.all([
    admin.from("platform_api_usage_events").insert({api_key_id:keyRow.id,resource,status_code:status,metadata:{version:"v1",duration_ms:Date.now()-started}}),
    admin.from("platform_api_keys").update({last_used_at:new Date().toISOString()}).eq("id",keyRow.id),
    admin.from("network_observability_events").insert({event_category:"api",operation:`v1.${resource}`,status:error?"error":"success",error_code:error?.code||null,duration_ms:Date.now()-started}),
  ]);
  if (error) return json({ error:"api_request_failed", code:error.code },500);
  return json({ api_version:"v1", resource, data });
});
