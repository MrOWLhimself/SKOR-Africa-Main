import { supabase } from '@/lib/supabase';

export async function getPublicUserProfile(identifier) {
  const base = supabase.from('public_user_profiles').select('user_id,public_slug,display_name,avatar_url,position,bio,country,country_code,state,city,website,instagram,tiktok,is_public,created_at,updated_at');
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(identifier || ''));
  const query = isUuid
    ? base.eq('user_id', identifier)
    : base.eq('public_slug', identifier);
  const { data: profile, error } = await query.maybeSingle();
  if (error) throw error;
  if (!profile || !profile.is_public) throw new Error('This user profile is not public.');

  const [fanResult, clubResult, playerResult] = await Promise.all([
    supabase.from('fan_profiles').select('display_name,avatar_url,total_points,prediction_points,reaction_points,streak,tier,share_points,shares_count,influence_score').eq('user_id', profile.user_id).maybeSingle(),
    supabase.from('club_followers').select('id', { count: 'exact', head: true }).eq('user_id', profile.user_id),
    supabase.from('player_followers').select('id', { count: 'exact', head: true }).eq('user_id', profile.user_id),
  ]);
  return { profile, fan: fanResult.data || null, clubFollows: clubResult.count || 0, playerFollows: playerResult.count || 0 };
}

export async function upsertMyPublicProfile(form, userId) {
  if (!userId) throw new Error('Sign in to update your public profile.');
  const displayName = String(form.full_name || '').trim();
  const slugBase = displayName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'skor-fan';
  const payload = {
    user_id: userId,
    public_slug: `${slugBase}-${String(userId).slice(0, 6)}`,
    display_name: displayName,
    avatar_url: form.avatar_url || null,
    position: form.position || null,
    bio: form.bio || null,
    country: form.country || null,
    country_code: form.country_code || null,
    state: form.state || form.admin_region_1 || null,
    city: form.city || null,
    website: form.website || null,
    instagram: form.instagram || null,
    tiktok: form.tiktok || null,
    is_public: true,
    updated_at: new Date().toISOString(),
  };
  const { data, error } = await supabase.from('public_user_profiles').upsert(payload, { onConflict: 'user_id' }).select().single();
  if (error) throw error;
  return data;
}
