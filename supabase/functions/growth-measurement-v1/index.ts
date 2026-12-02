import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: cors });
const text = (value: unknown, max = 500) => String(value ?? "").trim().slice(0, max);

function youtubeId(value: string, type: string) {
  const raw = text(value, 500);
  if (!raw) return "";
  if (!raw.includes("http")) return raw.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 100);
  try {
    const url = new URL(raw);
    if (type === "video") return url.searchParams.get("v") || url.pathname.split("/").filter(Boolean).pop() || "";
    if (type === "playlist") return url.searchParams.get("list") || "";
    if (type === "channel") return url.pathname.split("/").filter(Boolean).pop() || "";
  } catch { return ""; }
  return "";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  if (req.method === "GET" && new URL(req.url).searchParams.get("resource") === "ads.txt") {
    const { data } = await admin.from("site_settings").select("value").eq("key", "ads_txt_content").maybeSingle();
    const raw = String(data?.value || "").trim();
    const content = /pub-\d+/.test(raw) ? raw : "";
    return new Response(content ? `${content}\n` : "# SKOR Africa ads.txt is not configured\n", {
      headers: { "Access-Control-Allow-Origin": "*", "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=300" },
    });
  }
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  let body: Record<string, any> = {};
  try { body = await req.json(); } catch { return reply({ error: "Invalid JSON" }, 400); }
  const action = text(body.action, 80);

  const authHeader = req.headers.get("Authorization") || "";
  let user: any = null;
  if (authHeader.startsWith("Bearer ")) {
    const { data } = await admin.auth.getUser(authHeader.slice(7));
    user = data.user || null;
  }
  const requireUser = () => user ? null : reply({ error: "Sign in required" }, 401);
  async function isAdmin() {
    if (!user) return false;
    const { data } = await admin.from("app_users").select("role").eq("id", user.id).maybeSingle();
    return ["admin", "super_admin", "superadmin"].includes(String(data?.role || "").toLowerCase());
  }

  try {
    if (action === "public_config") {
      const [{ data: settings }, { data: placements }] = await Promise.all([
        admin.from("site_settings").select("key,value").in("key", [
          "ga_measurement_id","gtm_id","meta_pixel_id","tiktok_pixel_id","adsense_publisher_id","adsense_enabled",
          "google_ads_conversion_id","google_ads_conversion_label_subscription","google_ads_conversion_label_registration",
          "google_ads_remarketing_enabled","youtube_channel_url","youtube_channel_name"
        ]),
        admin.from("ad_placements").select("placement_key,format,adsense_slot_id,is_enabled,config"),
      ]);
      return reply({ settings: Object.fromEntries((settings || []).map((x: any) => [x.key, x.value])), placements: placements || [] });
    }

    if (action === "videos") {
      let query = admin.from("youtube_media_sources").select("*").eq("status", "published").order("is_featured", { ascending: false }).order("display_order");
      const section = text(body.section, 20);
      if (section === "newsroom") query = query.in("section", ["newsroom", "both"]);
      if (section === "media") query = query.in("section", ["media", "both"]);
      const { data, error } = await query.limit(50);
      if (error) throw error;
      return reply({ videos: data || [] });
    }

    if (action === "track_campaign_click") {
      const code = text(body.code, 80);
      if (!code) return reply({ tracked: false });
      const { data: link } = await admin.from("organizer_campaign_links").select("id").ilike("code", code).eq("is_active", true).maybeSingle();
      if (!link) return reply({ tracked: false });
      const { error } = await admin.rpc("increment_organizer_campaign_click", { p_link_id: link.id });
      if (error) throw error;
      return reply({ tracked: true });
    }

    if (action === "track_attribution") {
      const visitorId = text(body.visitor_id, 160);
      let referralCode = text(body.referral_code, 80);
      if (!visitorId && !referralCode && !body.utm_campaign) return reply({ tracked: false });
      if (referralCode) {
        const [{ data: referral }, { data: campaign }] = await Promise.all([
          admin.from("growth_referral_codes").select("code").ilike("code", referralCode).eq("status", "active").maybeSingle(),
          admin.from("organizer_campaign_links").select("code").ilike("code", referralCode).eq("is_active", true).maybeSingle(),
        ]);
        const valid = referral || campaign;
        if (!valid) return reply({ tracked: false, reason: "invalid_referral" });
        referralCode = valid.code;
      }
      const record = {
        visitor_id: visitorId || null,
        session_id: text(body.session_id, 160) || null,
        referral_code: referralCode || null,
        landing_path: text(body.landing_path, 500) || null,
        utm_source: text(body.utm_source, 160) || null,
        utm_medium: text(body.utm_medium, 160) || null,
        utm_campaign: text(body.utm_campaign, 160) || null,
        utm_content: text(body.utm_content, 160) || null,
        last_seen_at: new Date().toISOString(),
        metadata: typeof body.metadata === "object" && body.metadata ? body.metadata : {},
      };
      let error: any = null;
      if (visitorId && referralCode) {
        const existing = await admin.from("growth_attributions").select("id").eq("visitor_id", visitorId).eq("referral_code", referralCode).maybeSingle();
        const result = existing.data
          ? await admin.from("growth_attributions").update(record).eq("id", existing.data.id)
          : await admin.from("growth_attributions").insert(record);
        error = result.error;
      } else {
        const result = await admin.from("growth_attributions").insert(record);
        error = result.error;
      }
      if (error) throw error;
      return reply({ tracked: true, referral_code: referralCode || null });
    }

    if (action === "conversion") {
      const blocked = requireUser(); if (blocked) return blocked;
      const visitorId = text(body.visitor_id, 160);
      const referralCode = text(body.referral_code, 80).toUpperCase();
      let query = admin.from("growth_attributions").select("*").order("last_seen_at", { ascending: false }).limit(1);
      query = referralCode ? query.eq("referral_code", referralCode) : query.eq("visitor_id", visitorId);
      const { data: attribution } = await query.maybeSingle();
      if (attribution) {
        const valueMinor = Math.max(0, Number(body.value_minor || 0));
        await admin.from("growth_attributions").update({
          converted_user_id: user.id,
          conversion_event: text(body.event_name, 100),
          conversion_value_minor: valueMinor,
          currency: text(body.currency, 8) || "NGN",
          last_seen_at: new Date().toISOString(),
        }).eq("id", attribution.id);
        const transactionReference = text(body.metadata?.payment_reference || body.metadata?.transaction_reference, 200);
        if (attribution.referral_code && valueMinor > 0 && transactionReference) {
          const { data: referral } = await admin.from("growth_referral_codes").select("id,commission_rate").eq("code", attribution.referral_code).eq("status", "active").maybeSingle();
          if (referral && Number(referral.commission_rate || 0) > 0) {
            await admin.from("growth_commission_ledger").upsert({
              referral_code_id: referral.id,
              attribution_id: attribution.id,
              transaction_reference: transactionReference,
              transaction_type: text(body.event_name, 100),
              gross_amount_minor: valueMinor,
              commission_rate: Number(referral.commission_rate),
              commission_amount_minor: Math.round(valueMinor * Number(referral.commission_rate) / 100),
              currency: text(body.currency, 8) || "NGN",
              status: "pending",
              updated_at: new Date().toISOString(),
            }, { onConflict: "transaction_reference" });
          }
        }
      }
      return reply({ recorded: true, attributed: Boolean(attribution) });
    }

    if (action === "my_referral") {
      const blocked = requireUser(); if (blocked) return blocked;
      const { data } = await admin.from("growth_referral_codes").select("*").eq("owner_user_id", user.id).eq("status", "active").maybeSingle();
      return reply({ referral: data || null });
    }

    if (action === "admin_dashboard") {
      if (!(await isAdmin())) return reply({ error: "Admin access required" }, 403);
      const days = Math.min(365, Math.max(1, Number(body.days || 30)));
      const since = new Date(Date.now() - days * 86400000).toISOString();
      const [views, sessions, attributions, costs, payments, referrals, commissions] = await Promise.all([
        admin.from("page_views").select("id,visitor_id,traffic_source,created_at").gte("created_at", since),
        admin.from("visitor_sessions").select("id,visitor_id,traffic_source,created_at").gte("created_at", since),
        admin.from("growth_attributions").select("*").gte("created_at", since),
        admin.from("growth_campaign_costs").select("*").gte("period_end", since.slice(0,10)),
        admin.from("subscription_payments").select("amount_minor,status,created_at").eq("status", "paid").gte("created_at", since),
        admin.from("growth_referral_codes").select("id,code,owner_email,owner_type,status"),
        admin.from("growth_commission_ledger").select("commission_amount_minor,status,created_at").gte("created_at", since),
      ]);
      const rows = attributions.data || [];
      const totalCost = (costs.data || []).reduce((s: number, x: any) => s + Number(x.cost_minor || 0), 0);
      const conversions = rows.filter((x: any) => x.conversion_event);
      const organizers = new Set(conversions.filter((x: any) => ["organizer_created","competition_created","subscribe"].includes(x.conversion_event)).map((x: any) => x.converted_user_id || x.id));
      const revenue = (payments.data || []).reduce((s: number, x: any) => s + Number(x.amount_minor || 0), 0);
      const bySource: Record<string, any> = {};
      for (const x of rows) {
        const key = x.utm_source || (x.referral_code ? "referral" : "direct");
        bySource[key] ||= { source: key, visits: 0, conversions: 0, value_minor: 0 };
        bySource[key].visits += 1;
        if (x.conversion_event) bySource[key].conversions += 1;
        bySource[key].value_minor += Number(x.conversion_value_minor || 0);
      }
      return reply({
        range_days: days,
        overview: {
          page_views: (views.data || []).length,
          visitors: new Set((views.data || []).map((x: any) => x.visitor_id).filter(Boolean)).size,
          sessions: (sessions.data || []).length,
          attributed_visits: rows.length,
          conversions: conversions.length,
          organizers: organizers.size,
          cost_minor: totalCost,
          revenue_minor: revenue,
          cost_per_organizer_minor: organizers.size ? Math.round(totalCost / organizers.size) : 0,
          pending_commission_minor: (commissions.data || []).filter((x: any) => x.status === "pending").reduce((s: number,x: any)=>s+Number(x.commission_amount_minor||0),0),
        },
        sources: Object.values(bySource).sort((a: any,b: any)=>b.conversions-a.conversions),
        referrals: referrals.data || [],
      });
    }

    if (action === "admin_save_video") {
      if (!(await isAdmin())) return reply({ error: "Admin access required" }, 403);
      const sourceType = text(body.video?.source_type, 20);
      const id = youtubeId(body.video?.youtube_id || body.video?.url, sourceType);
      if (!id || !["channel","playlist","video"].includes(sourceType)) return reply({ error: "Valid YouTube channel, playlist or video link required" }, 400);
      const payload = {
        source_type: sourceType,
        youtube_id: id,
        title: text(body.video?.title, 200) || "SKOR Africa video",
        description: text(body.video?.description, 1000) || null,
        thumbnail_url: text(body.video?.thumbnail_url, 500) || (sourceType === "video" ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null),
        channel_name: text(body.video?.channel_name, 200) || null,
        section: ["newsroom","media","both"].includes(body.video?.section) ? body.video.section : "newsroom",
        entity_type: text(body.video?.entity_type, 80) || null,
        entity_id: text(body.video?.entity_id, 160) || null,
        is_featured: Boolean(body.video?.is_featured),
        status: ["draft","published","archived"].includes(body.video?.status) ? body.video.status : "published",
        display_order: Number(body.video?.display_order || 0),
        created_by: user.id,
        updated_at: new Date().toISOString(),
      };
      const result = body.video?.id
        ? await admin.from("youtube_media_sources").update(payload).eq("id", body.video.id).select().single()
        : await admin.from("youtube_media_sources").insert(payload).select().single();
      if (result.error) throw result.error;
      return reply({ video: result.data });
    }

    if (action === "admin_save_referral") {
      if (!(await isAdmin())) return reply({ error: "Admin access required" }, 403);
      const email = text(body.referral?.owner_email, 320).toLowerCase();
      let ownerId = text(body.referral?.owner_user_id, 80);
      if (!ownerId && email) {
        const { data } = await admin.from("app_users").select("id").ilike("email", email).maybeSingle();
        ownerId = data?.id || "";
      }
      if (!ownerId) return reply({ error: "A registered owner email or user ID is required" }, 400);
      const code = (text(body.referral?.code, 40) || `SKOR${crypto.randomUUID().slice(0,8)}`).toUpperCase().replace(/[^A-Z0-9_-]/g, "");
      const payload = {
        owner_user_id: ownerId,
        owner_email: email || null,
        code,
        owner_type: body.referral?.owner_type || "organizer",
        commission_rate: Math.min(100, Math.max(0, Number(body.referral?.commission_rate || 0))),
        attribution_days: Math.min(365, Math.max(1, Number(body.referral?.attribution_days || 30))),
        status: body.referral?.status || "active",
        created_by: user.id,
        updated_at: new Date().toISOString(),
      };
      const result = body.referral?.id
        ? await admin.from("growth_referral_codes").update(payload).eq("id", body.referral.id).select().single()
        : await admin.from("growth_referral_codes").insert(payload).select().single();
      if (result.error) throw result.error;
      return reply({ referral: result.data });
    }

    return reply({ error: "Unknown action" }, 400);
  } catch (error) {
    console.error("growth-measurement-v1", action, error);
    return reply({ error: error instanceof Error ? error.message : "Request failed" }, 500);
  }
});
