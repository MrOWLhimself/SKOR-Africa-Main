import { supabase } from '@/lib/supabase';

export async function institutionContext(slug) {
  const normalized=String(slug||'').trim().toLowerCase();
  const { data: institution, error } = await supabase.from('institution_profiles').select('id,slug,public_slug,institution_type,status,cover_media_asset_id,sport_organization_id,sport_organizations(name,short_name,logo_url)').or(`slug.eq.${normalized},public_slug.eq.${normalized}`).eq('status','active').single();
  if (error) throw error;
  const [{ data: sessions, error: sessionError }, { data: units, error: unitError }] = await Promise.all([
    supabase.from('academic_sessions').select('*').eq('institution_id', institution.id).eq('is_current', true).limit(1),
    supabase.from('institution_units').select('id,parent_unit_id,unit_type,name,short_name,slug,logo_media_asset_id,cover_media_asset_id,sport_organization_id').eq('institution_id', institution.id).eq('status', 'active').order('unit_type').order('name'),
  ]);
  if (sessionError) throw sessionError;
  if (unitError) throw unitError;
  return { institution, session: sessions?.[0] || null, units: units || [] };
}

export async function registerInstitutionAthlete(payload, photo) {
  const body = new FormData();
  Object.entries(payload).forEach(([key, value]) => body.append(key, key === 'sports' ? JSON.stringify(value) : String(value ?? '')));
  body.append('photo', photo);
  const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/institution-athlete-register`;
  const response = await fetch(url, { method: 'POST', headers: { apikey: import.meta.env.VITE_SUPABASE_ANON_KEY }, body });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.success) throw new Error(result.error || 'Registration could not be submitted');
  return result;
}

export async function requestInstitutionClaim(email) {
  const redirectTo = `${window.location.origin}/institution/claim`;
  const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo, shouldCreateUser: true } });
  if (error) throw error;
}

export async function claimInstitutionProfile() {
  const { data, error } = await supabase.rpc('claim_my_institution_athlete_profile');
  if (error) throw error;
  return data;
}

export async function institutionCommand(institutionId) {
  const [{ data: offices, error: oe }, { data: appointments, error: ae }, { data: registrations, error: re }, { data: scopes, error: se }, { data: sports, error: spe }, { data: teams, error: te }, { data: analytics, error: ane }, capabilities, readiness] = await Promise.all([
    supabase.from('institution_offices').select('*,institution_units(name,unit_type)').eq('institution_id', institutionId).order('scope_type'),
    supabase.from('institution_office_appointments').select('*,institution_offices!inner(institution_id,title,scope_type,unit_id)').eq('institution_offices.institution_id', institutionId).order('created_at', { ascending: false }),
    supabase.from('institution_athlete_registrations').select('id,full_name,academic_level,sports,status,claim_status,identity_resolution_status,faculty_unit_id,department_unit_id,sport_person_id,submitted_at').eq('institution_id', institutionId).order('submitted_at', { ascending: false }),
    supabase.from('institution_competition_scopes').select('*,competitions(name,slug,status),tournaments(name,status)').eq('institution_id', institutionId),
    supabase.from('institution_sport_activations').select('*,platform_sports(id,name,slug,category),academic_sessions(name)').eq('institution_id', institutionId).order('created_at'),
    supabase.from('team_sport_organization_links').select('*,teams(id,name,logo_url,registration_status),institution_units(name,unit_type),platform_sports(name,slug)').eq('institution_id', institutionId),
    supabase.from('institution_daily_analytics').select('*').eq('institution_id', institutionId).order('metric_date', { ascending: false }).limit(30),
    supabase.rpc('institution_user_capabilities', { p_institution_id: institutionId }),
    supabase.rpc('institution_readiness', { p_institution_id: institutionId }),
  ]);
  if (oe || ae || re || se || spe || te || ane || capabilities.error || readiness.error) throw oe || ae || re || se || spe || te || ane || capabilities.error || readiness.error;
  return { offices: offices || [], appointments: appointments || [], registrations: registrations || [], scopes: scopes || [], sports: sports || [], teams: teams || [], analytics: analytics || [], capabilities: capabilities.data || [], readiness: readiness.data || {} };
}

export async function publicInstitution(slug) {
  const resolved = await resolvePublicInstitutionSlug(slug);
  const { data, error } = await supabase.rpc('public_institution_page', { p_slug: resolved.internal_slug });
  if (error) throw error;
  if (!data) throw new Error('Institution not found');
  return { ...data, routing: resolved };
}

export async function publicInstitutionUnit(institutionSlug, unitSlug) {
  const resolved = await resolvePublicInstitutionSlug(institutionSlug);
  const { data, error } = await supabase.rpc('public_institution_unit_page', { p_institution_slug: resolved.internal_slug, p_unit_slug: unitSlug });
  if (error) throw error;
  if (!data) throw new Error('Institution unit not found');
  return { ...data, routing: resolved };
}

export async function publicInstitutionHierarchy(slug) {
  const resolved = await resolvePublicInstitutionSlug(slug);
  const { data, error } = await supabase.rpc('public_institution_hierarchy', { p_slug: resolved.internal_slug });
  if (error) throw error;
  return data || { units: [], directors: [] };
}

export async function publicInstitutionDestination(institutionSlug, destinationSlug) {
  const resolved = await resolvePublicInstitutionSlug(institutionSlug);
  const { data, error } = await supabase.rpc('public_institution_destination', { p_institution_slug: resolved.internal_slug, p_destination_slug: destinationSlug });
  if (error) throw error;
  if (!data) throw new Error('Institution event destination not found');
  return data;
}

export async function saveInstitutionFollowerProfile(payload) {
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth?.user) throw new Error('Sign in to complete follower onboarding');
  const row = { ...payload, user_id: auth.user.id, onboarding_status: 'complete', updated_at: new Date().toISOString() };
  const { data, error } = await supabase.from('institution_follower_profiles').upsert(row, { onConflict: 'user_id,institution_id' }).select('id').single();
  if (error) throw error;
  await followInstitutionEntity('institution', payload.institution_id, false);
  return data;
}

export async function followInstitutionEntity(entityType, entityId, following) {
  const fn = following ? 'unfollow_entity' : 'follow_entity';
  const args = following ? { p_entity_type: entityType, p_entity_id: entityId } : { p_entity_type: entityType, p_entity_id: entityId, p_preferences: {} };
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data;
}

export async function bulkCreateInstitutionUnits(institutionId, rows) {
  const { data, error } = await supabase.rpc('bulk_create_institution_units', { p_institution_id: institutionId, p_rows: rows });
  if (error) throw error;
  return data;
}

export async function publicInstitutionHistory(slug) {
  const resolved = await resolvePublicInstitutionSlug(slug);
  const { data, error } = await supabase.rpc('public_institution_history', { p_slug: resolved.internal_slug });
  if (error) throw error;
  return data || { external_representations: [], honours: [], milestones: [], coverage: [] };
}

export async function publicInstitutionRecords(slug, filters = {}) {
  const resolved = await resolvePublicInstitutionSlug(slug);
  const { data, error } = await supabase.rpc('public_institution_record_centre', { p_slug: resolved.internal_slug, p_filters: filters });
  if (error) throw error;
  return data || { records: [], coverage: [] };
}

export async function publicInstitutionH2H(slug, entityType = null, sportId = null) {
  const resolved = await resolvePublicInstitutionSlug(slug);
  const { data, error } = await supabase.rpc('public_institution_h2h', { p_slug: resolved.internal_slug, p_entity_type: entityType, p_platform_sport_id: sportId });
  if (error) throw error;
  return data || [];
}

export async function institutionPhase3Command(institutionId) {
  const { data, error } = await supabase.rpc('institution_phase3_command', { p_institution_id: institutionId });
  if (error) throw error;
  return data || {};
}

export async function publicInstitutionLeaderboards(slug, metric = 'goals', scopeType = 'institution', scopeId = null, format = null) {
  const resolved = await resolvePublicInstitutionSlug(slug);
  const { data, error } = await supabase.rpc('public_institution_leaderboards', { p_slug: resolved.internal_slug, p_metric: metric, p_scope_type: scopeType, p_scope_id: scopeId, p_limit: 20, ...(format ? { p_format: format } : {}) });
  if (error) throw error;
  return data || { metric, rows: [] };
}

export async function publicInstitutionAwards(slug) {
  const resolved = await resolvePublicInstitutionSlug(slug);
  const { data, error } = await supabase.rpc('public_institution_awards', { p_slug: resolved.internal_slug });
  if (error) throw error;
  return data || { programmes: [], editions: [], categories: [], results: [] };
}

export async function resolvePublicInstitutionSlug(slug) {
  const { data, error } = await supabase.rpc('resolve_public_institution_slug', { p_slug: slug });
  if (data?.id) return data;

  // Keep public Institution pages available while PostgREST refreshes its
  // schema cache after a production migration. This is a read-only fallback
  // against the same canonical Institution profile, not a second identity.
  if (error?.code === 'PGRST202' || error?.status === 404 || error?.message?.includes('schema cache')) {
    const normalized = String(slug || '').trim().toLowerCase();
    const { data: profile, error: profileError } = await supabase
      .from('institution_profiles')
      .select('id,public_slug,slug,sport_organization_id')
      .or(`public_slug.eq.${normalized},slug.eq.${normalized}`)
      .eq('status', 'active')
      .maybeSingle();
    if (profileError) throw profileError;
    if (profile?.id) return {
      id: profile.id,
      public_slug: profile.public_slug,
      internal_slug: profile.slug,
      canonical_path: `/${profile.public_slug || profile.slug}`,
      sport_organization_id: profile.sport_organization_id,
    };
  }

  if (error) throw error;
  throw new Error('Institution not found');
}

export async function publicInstitutionAthleteIntelligence(slug, sportPersonId) {
  const { data, error } = await supabase.rpc('public_institution_athlete_intelligence', { p_institution_slug: slug, p_sport_person_id: sportPersonId });
  if (error) throw error;
  return data || {};
}

export async function institutionSelectionPool(institutionId, sessionId, filters = {}) {
  const { data, error } = await supabase.rpc('institution_selection_pool', { p_institution_id: institutionId, p_academic_session_id: sessionId, p_platform_sport_id: filters.sportId || null, p_faculty_unit_id: filters.facultyId || null, p_department_unit_id: filters.departmentId || null });
  if (error) throw error;
  return data || [];
}

export async function commercialProductMatrix() {
  const [{ data: products, error: pe }, { data: plans, error: ple }, { data: features, error: fe }, { data: prices, error: pre }] = await Promise.all([
    supabase.from('commercial_products').select('id,product_key,name,entity_type,description').eq('status', 'active').order('name'),
    supabase.from('commercial_plans').select('id,product_id,plan_key,name,tier,description,limits').eq('status', 'active').order('tier'),
    supabase.from('commercial_plan_features').select('plan_id,entitlement_value,commercial_features(feature_key,name)'),
    supabase.from('commercial_prices').select('id,plan_id,currency,billing_interval,amount_minor,introductory_amount_minor,effective_from,effective_until').eq('is_active', true),
  ]);
  if (pe || ple || fe || pre) throw pe || ple || fe || pre;
  return { products: products || [], plans: plans || [], features: features || [], prices: prices || [] };
}

export async function institutionCommercialAccount(institutionId) {
  const { data: account, error } = await supabase.from('commercial_billing_accounts').select('id,display_name,status,default_currency,commercial_subscriptions(id,status,access_type,starts_at,current_period_end,expires_at,commercial_plans(name,plan_key,tier)),commercial_transactions(id,status,amount_minor,currency,created_at),commercial_invoices(id,invoice_number,status,total_minor,currency,issued_at)').eq('owner_type', 'institution').eq('owner_id', institutionId).maybeSingle();
  if (error) throw error;
  return account;
}

export async function hasCommercialEntitlement(ownerType, ownerId, featureKey) {
  const { data, error } = await supabase.rpc('has_commercial_entitlement', { p_owner_type: ownerType, p_owner_id: String(ownerId), p_feature_key: featureKey });
  if (error) throw error;
  return Boolean(data);
}

export async function createScoutProfile(payload) {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth?.user) throw new Error('Sign in to create a scout profile');
  const { data, error } = await supabase.from('scout_profiles_v2').insert({ ...payload, user_id: auth.user.id, verification_status: 'unverified' }).select('id,display_name,scout_type,verification_status,status').single();
  if (error) throw error;
  return data;
}

export async function myScoutWorkspace() {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth?.user) throw new Error('Sign in to use Scout');
  const { data: scout, error } = await supabase.from('scout_profiles_v2').select('id,display_name,scout_type,verification_status,status').eq('user_id', auth.user.id).maybeSingle();
  if (error) throw error;
  if (!scout) return { scout: null, savedSearches: [], board: [], contactRequests: [] };
  const [{ data: savedSearches }, { data: board }, { data: contactRequests }] = await Promise.all([
    supabase.from('scout_saved_searches').select('*').eq('scout_profile_id', scout.id).order('updated_at', { ascending: false }),
    supabase.from('scout_board_items').select('*,sport_people(id,skor_id,full_name,photo_url)').eq('scout_profile_id', scout.id).order('updated_at', { ascending: false }),
    supabase.from('athlete_contact_requests').select('id,sport_person_id,purpose,opportunity_type,status,created_at,responded_at').eq('scout_profile_id', scout.id).order('created_at', { ascending: false }),
  ]);
  return { scout, savedSearches: savedSearches || [], board: board || [], contactRequests: contactRequests || [] };
}

export async function uploadInstitutionLogo(institutionId, file) {
  if (!institutionId || !file) throw new Error('Institution and logo file are required');
  if (!['image/png','image/jpeg','image/webp','image/svg+xml'].includes(file.type)) throw new Error('Use PNG, JPG, WEBP or SVG');
  if (file.size > 5 * 1024 * 1024) throw new Error('Logo must be 5MB or smaller');
  const { data: profile, error: profileError } = await supabase.from('institution_profiles').select('id,sport_organization_id').eq('id', institutionId).single();
  if (profileError) throw profileError;
  const ext=(file.name.split('.').pop()||'png').toLowerCase().replace(/[^a-z0-9]/g,'');
  const path=`institutions/${institutionId}/logo-${Date.now()}.${ext}`;
  const { error: uploadError } = await supabase.storage.from('uploads').upload(path, file, { contentType:file.type, upsert:false, cacheControl:'3600' });
  if (uploadError) throw uploadError;
  const { data: publicData } = supabase.storage.from('uploads').getPublicUrl(path);
  const logoUrl=publicData.publicUrl;
  const { error: updateError } = await supabase.from('sport_organizations').update({ logo_url:logoUrl, updated_at:new Date().toISOString() }).eq('id', profile.sport_organization_id);
  if (updateError) throw updateError;
  return { logo_url: logoUrl, storage_path:path };
}

export async function institutionOfficeRoster(institutionId) {
  const { data, error } = await supabase.rpc('institution_office_roster', { p_institution_id: institutionId });
  if (error) throw error;
  return data || [];
}

export async function assignInstitutionOfficeByEmail({ institutionId, officeId, email, academicSessionId = null, isPrimary = true, isPublic = true }) {
  const { data, error } = await supabase.rpc('institution_assign_office_by_email', {
    p_institution_id: institutionId,
    p_office_id: officeId,
    p_email: email,
    p_academic_session_id: academicSessionId,
    p_is_primary: isPrimary,
    p_is_public: isPublic,
  });
  if (error) throw error;
  return data;
}

export async function endInstitutionOfficeAppointment(institutionId, appointmentId, reason = 'Appointment ended') {
  const { data, error } = await supabase.rpc('institution_end_office_appointment', {
    p_institution_id: institutionId,
    p_appointment_id: appointmentId,
    p_reason: reason,
  });
  if (error) throw error;
  return data;
}


export async function publicInstitutionDirectorDirectory(slug) {
  const { data, error } = await supabase.rpc('public_institution_director_directory', { p_slug: slug });
  if (error) throw error; return data || { directors: [] };
}
export async function publicInstitutionDirectorProfile(slug, directorSlug) {
  const { data, error } = await supabase.rpc('public_institution_director_profile', { p_institution_slug: slug, p_director_slug: directorSlug });
  if (error) throw error; return data || {};
}
export async function institutionArchiveSummary(institutionId) {
  const { data, error } = await supabase.rpc('institution_archive_summary', { p_institution_id: institutionId });
  if (error) throw error; return data || {};
}

// Verified inter-institution participation is part of the institution's permanent
// sport record. This returns canonical people for a sport without creating a
// second athlete profile for each Games edition.
export async function publicInstitutionSportAthletes(institutionSlug, sportSlug) {
  const { institution } = await institutionContext(institutionSlug);
  const { data: gameInstitutions, error: giError } = await supabase
    .from('game_institutions')
    .select('id,game_id')
    .eq('sport_organization_id', institution.sport_organization_id);
  if (giError) throw giError;
  if (!gameInstitutions?.length) return [];
  const gameIds = [...new Set(gameInstitutions.map(x => x.game_id).filter(Boolean))];
  const institutionIds = gameInstitutions.map(x => x.id);
  const { data: sports, error: sportError } = await supabase
    .from('game_sports')
    .select('id,game_id,name,slug,platform_sport_id')
    .in('game_id', gameIds)
    .eq('slug', sportSlug);
  if (sportError) throw sportError;
  if (!sports?.length) return [];
  const sportIds = sports.map(x => x.id);
  const { data: entries, error: entryError } = await supabase
    .from('game_athlete_sport_entries')
    .select('athlete_id,sport_id,event_category,position_role,status')
    .in('institution_id', institutionIds)
    .in('sport_id', sportIds);
  if (entryError) throw entryError;
  const athleteIds = [...new Set((entries || []).map(x => x.athlete_id).filter(Boolean))];
  if (!athleteIds.length) return [];
  const { data: athletes, error: athleteError } = await supabase
    .from('game_athletes')
    .select('id,full_name,photo_url,department,faculty,level,sport_person_id,game_id,registration_status,eligibility_status')
    .in('id', athleteIds);
  if (athleteError) throw athleteError;
  const personIds = [...new Set((athletes || []).map(x => x.sport_person_id).filter(Boolean))];
  const { data: people, error: peopleError } = personIds.length
    ? await supabase.from('sport_people').select('id,full_name,photo_url,public_code,skor_id,status').in('id', personIds)
    : { data: [], error: null };
  if (peopleError) throw peopleError;
  const peopleById = new Map((people || []).map(x => [x.id, x]));
  const entryByAthlete = new Map();
  for (const entry of entries || []) {
    if (!entryByAthlete.has(entry.athlete_id)) entryByAthlete.set(entry.athlete_id, []);
    entryByAthlete.get(entry.athlete_id).push(entry);
  }
  const unique = new Map();
  for (const athlete of athletes || []) {
    const person = athlete.sport_person_id ? peopleById.get(athlete.sport_person_id) : null;
    const key = athlete.sport_person_id || athlete.id;
    if (!unique.has(key)) unique.set(key, {
      ...athlete,
      ...(person || {}),
      game_athlete_id: athlete.id,
      sport_person_id: athlete.sport_person_id,
      full_name: person?.full_name || athlete.full_name,
      photo_url: person?.photo_url || athlete.photo_url,
      sport_entries: entryByAthlete.get(athlete.id) || [],
    });
  }
  return [...unique.values()].sort((a,b) => String(a.full_name || '').localeCompare(String(b.full_name || '')));
}
