import { supabase } from '@/lib/supabase';

const call = async (name, args = {}) => {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data || {};
};

export const institutionDirectory = (filters = {}) => call('public_institution_directory', {
  p_country: filters.country || null, p_region: filters.region || null,
  p_institution_type: filters.type || null, p_sport_slug: filters.sport || null,
  p_limit: filters.limit || 24, p_offset: filters.offset || 0,
});

export const compareInstitutions = (slugs, filters = {}) => call('public_institution_comparison', {
  p_slugs: slugs, p_session_code: filters.session || null, p_sport_slug: filters.sport || null,
});

export const networkSchedule = (filters = {}) => call('public_network_schedule', {
  p_date: filters.date || new Date().toISOString().slice(0, 10), p_sport_slug: filters.sport || null,
  p_institution_slug: filters.institution || null, p_status: filters.status || null,
  p_limit: filters.limit || 50, p_offset: filters.offset || 0,
});

export const networkResults = (filters = {}) => call('public_network_results', {
  p_sport_slug: filters.sport || null, p_institution_slug: filters.institution || null,
  p_date_from: filters.from || null, p_date_to: filters.to || null,
  p_limit: filters.limit || 50, p_offset: filters.offset || 0,
});

export const networkSearch = (query, types = null) => call('public_network_search', { p_query: query, p_types: types, p_limit: 30 });
export const networkAthletes = (filters = {}) => call('public_network_athletes', {
  p_sport_slug: filters.sport || null, p_position: filters.position || null,
  p_institution_slug: filters.institution || null, p_verified_only: Boolean(filters.verified),
  p_limit: filters.limit || 24, p_offset: filters.offset || 0,
});
export const networkRankings = (key = 'institution-football', period = null) => call('public_network_rankings', { p_methodology_key: key, p_period_key: period, p_limit: 50 });
// format: optional football format code ('4s', '11s'...) so leaderboards across competitions do not mix formats.
export const networkLeaderboard = (key = 'institution-football-goals', period = null, format = null) => call('public_network_leaderboard', { p_leaderboard_key: key, p_period_key: period, p_limit: 50, ...(format ? { p_format: format } : {}) });
export const trendingAthletes = (days = 30) => call('public_network_trending_athletes', { p_days: days, p_limit: 24 });
export const institutionNetworkH2H = (left, right, sport = null) => call('public_institution_network_h2h', { p_left_slug: left, p_right_slug: right, p_sport_slug: sport });
export const networkOpportunities = (filters = {}) => call('public_network_opportunities', { p_sport_slug: filters.sport || null, p_type: filters.type || null, p_limit: 24, p_offset: filters.offset || 0 });
export const myOpportunityMatches = () => call('my_opportunity_matches', { p_limit: 24 });
export const mySkorFeed = (before = null) => call('my_skor_network_feed', { p_limit: 30, p_before: before });
export const networkAdminIntelligence = () => call('network_admin_intelligence');
export const publicEmbedData = (widgetType, scope = {}) => call('public_embed_data', { p_widget_type: widgetType, p_scope: scope, p_limit: 12 });
