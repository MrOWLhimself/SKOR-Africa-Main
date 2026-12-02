import { supabase } from "@/lib/supabase";

async function rpc(name, params = {}) {
  const { data, error } = await supabase.rpc(name, params);
  if (error) throw error;
  return data;
}


async function invoke(name, body = {}) {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) throw error;
  if (data?.success === false) throw new Error(data.error || "Request failed");
  return data?.data ?? data;
}
export const clubPlatformService = {
  workspaceHome: () => rpc("get_my_workspace_home"),
  setWorkspace: (type, id = null) =>
    rpc("set_my_workspace_preference", {
      p_workspace_type: type,
      p_workspace_id: id,
    }),
  overview: (clubId) =>
    rpc("get_club_platform_overview", { p_club_id: clubId }),
  action: (clubId, action, payload) =>
    rpc("club_platform_action", {
      p_action: action,
      p_club_id: clubId,
      p_payload: payload,
    }),
  submitAnalysis: (clubId, analysisId) =>
    rpc("submit_club_analysis", {
      p_club_id: clubId,
      p_analysis_id: analysisId,
    }),
  newsroomQueue: () => rpc("get_club_newsroom_queue"),
  reviewNews: (postId, decision, note = "") =>
    rpc("review_club_news_submission", {
      p_post_id: postId,
      p_decision: decision,
      p_note: note,
    }),
  communicationsOverview: (clubId) =>
    invoke("club-communications-v7210", { action: "overview", club_id: clubId }),
  sendNewsletter: (clubId, payload) =>
    invoke("club-communications-v7210", { action: "newsletter", club_id: clubId, ...payload }),
  sendTelegram: (clubId, payload) =>
    invoke("club-communications-v7210", { action: "telegram", club_id: clubId, ...payload }),
};
