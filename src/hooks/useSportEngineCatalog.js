import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { SPORTS, SPORT_ICONS, SPORT_SLUGS } from '@/lib/constants';

const fallback = SPORTS.map((name, index) => ({
  id: null,
  slug: SPORT_SLUGS[name] || name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
  name,
  icon_key: null,
  display_order: index + 1,
  engine_status: 'unknown',
  automation_enabled: false,
  engine_key: null,
  engine_type: null,
  engine_version: null,
  competition_format: null,
  scoring_mode: null,
  best_of_default: 1,
  participant_mode: 'team',
  icon: SPORT_ICONS[name] || '🏆',
}));

export function useSportEngineCatalog() {
  return useQuery({
    queryKey: ['platform-sport-engine-catalog'],
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_sport_engine_catalog');
      if (error) throw error;
      const rows = Array.isArray(data) ? data : [];
      return rows.map((row) => ({
        ...row,
        icon: SPORT_ICONS[row.name] || '🏆',
      }));
    },
    placeholderData: fallback,
  });
}

export async function attachSportEngine(contextType, contextId, sportSlug, ruleProfileSlug = 'platform-default') {
  const { data, error } = await supabase.rpc('attach_sport_engine', {
    p_context_type: contextType,
    p_context_id: String(contextId),
    p_sport_slug: sportSlug,
    p_rule_profile_slug: ruleProfileSlug,
  });
  if (error) throw error;
  return data;
}
