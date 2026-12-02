import { supabase } from '@/lib/supabase';

const unwrap = ({ data, error }) => {
  if (error) throw error;
  return data;
};

const q = (name) => supabase.from(name);
async function readAll(makeQuery) {
 const rows=[];
 for(let offset=0;;offset+=500){const batch=unwrap(await makeQuery().range(offset,offset+499))||[];rows.push(...batch);if(batch.length<500)return rows;}
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const FASU_TABLES = {
  editions: 'fasu_games_editions',
  delegations: 'fasu_delegations',
  institutions: 'fasu_institutions',
  athletes: 'fasu_athletes',
  sports: 'fasu_sports',
  venues: 'fasu_venues',
  events: 'fasu_events',
  entries: 'fasu_event_entries',
  schedule: 'fasu_schedule_items',
  results: 'fasu_results',
  medals: 'fasu_medals',
  imports: 'fasu_import_batches',
  roles: 'fasu_operator_roles',
  audit: 'fasu_audit_log',
};

const editableTables = new Set([
  FASU_TABLES.delegations,
  FASU_TABLES.institutions,
  FASU_TABLES.athletes,
  FASU_TABLES.sports,
  FASU_TABLES.venues,
  FASU_TABLES.events,
  FASU_TABLES.entries,
  FASU_TABLES.schedule,
  FASU_TABLES.results,
  FASU_TABLES.medals,
  FASU_TABLES.imports,
  FASU_TABLES.roles,
]);

const assertEditable = (table) => {
  if (!editableTables.has(table)) throw new Error(`Unsupported FASU write table: ${table}`);
};

export const fasuPhaseThreeService = {
  getSession: async () => unwrap(await supabase.auth.getSession()),
  getUser: async () => {
    const session = unwrap(await supabase.auth.getSession());
    return session?.session ? unwrap(await supabase.auth.getUser()) : { user: null };
  },

  listEditions: async () => unwrap(await q(FASU_TABLES.editions).select('*').order('year', { ascending: false })),

  resolveEdition: async (slug = 'cairo-2026') =>
    unwrap(await q(FASU_TABLES.editions).select('*').eq('slug', slug).maybeSingle()),

  publicAthleteById: async (athleteRef) => {
    const snapshot = unwrap(await supabase.rpc('fasu_public_website', { p_slug: 'cairo-2026' }));
    return (snapshot.athletes || []).find(a => a.id === athleteRef || a.external_id === athleteRef) || null;
  },
  publicAthletesByEdition: async (editionId) => {
    const snapshot = unwrap(await supabase.rpc('fasu_public_website', { p_slug: 'cairo-2026' }));
    return snapshot.edition?.id === editionId ? snapshot.athletes || [] : [];
  },

  publicSponsorsBySlug: async (slug = 'cairo-2026', placement = 'fasu_hub_hero') => {
    const edition = unwrap(await q(FASU_TABLES.editions).select('id').eq('slug', slug).eq('public_status', 'published').maybeSingle());
    if (!edition?.id) return [];
    const space = unwrap(await q('competition_operation_spaces').select('id').eq('source_type', 'fasu_edition').eq('source_id', edition.id).maybeSingle());
    if (!space?.id) return [];
    return unwrap(await q('sponsor_inventory_items').select('id,name,placement_key,creative_url,destination_url,desktop_size,mobile_size,starts_at,ends_at').eq('operation_space_id', space.id).eq('placement_key', placement).eq('status', 'active').eq('approval_status', 'approved').order('created_at', { ascending: false }).limit(3));
  },

  listMyRoles: async (editionId) => {
    if (!editionId) return [];
    return unwrap(await q(FASU_TABLES.roles).select('id,edition_id,user_id,role_key,sport_id,active,created_at').eq('edition_id', editionId).eq('user_id', (await fasuPhaseThreeService.getUser())?.user?.id).eq('active', true));
  },

  directorSnapshot: async (editionId) => {
    const specs = [
      ['institutions', FASU_TABLES.institutions], ['athletes', FASU_TABLES.athletes],
      ['sports', FASU_TABLES.sports], ['events', FASU_TABLES.events],
      ['schedule', FASU_TABLES.schedule], ['results', FASU_TABLES.results],
      ['medals', FASU_TABLES.medals], ['operators', FASU_TABLES.roles],
    ];
    const responses = await Promise.all(specs.map(([,table]) => q(table).select('id', { count: 'exact', head: true }).eq('edition_id', editionId)));
    const counts = {};
    responses.forEach((response,index) => { if (response.error) throw response.error; counts[specs[index][0]] = response.count || 0; });
    const [official, pending] = await Promise.all([
      q(FASU_TABLES.results).select('id', { count: 'exact', head: true }).eq('edition_id', editionId).eq('verification_status', 'official'),
      q(FASU_TABLES.results).select('id', { count: 'exact', head: true }).eq('edition_id', editionId).in('verification_status', ['submitted','verified','disputed']),
    ]);
    if (official.error) throw official.error; if (pending.error) throw pending.error;
    return { ...counts, officialResults: official.count || 0, pendingReview: pending.count || 0 };
  },

  list: async (table, editionId, { order = 'created_at', ascending = false } = {}) => readAll(() => {
    let query = q(table).select('*');
    if (editionId && table !== FASU_TABLES.editions) query = query.eq('edition_id', editionId);
    return query.order(order, {ascending}).order('id');
  }),
  updateEdition: async (id, patch) => unwrap(await q(FASU_TABLES.editions).update(patch).eq('id',id).select('*').single()),
  createMany: async (table, editionId, rows) => {
    assertEditable(table);
    if (!rows.length || rows.length > 500) throw new Error('Import between 1 and 500 records per file.');
    return unwrap(await q(table).insert(rows.map(row=>({...row,edition_id:editionId}))).select('id'));
  },

  create: async (table, editionId, payload) => {
    assertEditable(table);
    const body = { ...payload, edition_id: editionId };
    return unwrap(await q(table).insert(body).select('*').single());
  },

  update: async (table, id, patch) => {
    assertEditable(table);
    const protectedFields = ['id', 'edition_id', 'created_at'];
    const clean = Object.fromEntries(Object.entries(patch || {}).filter(([key]) => !protectedFields.includes(key)));
    return unwrap(await q(table).update(clean).eq('id', id).select('*').single());
  },

  archive: async (table, id) => {
    if (![FASU_TABLES.delegations, FASU_TABLES.institutions, FASU_TABLES.athletes].includes(table)) {
      throw new Error('Permanent deletion is disabled. This record type is not archive-enabled.');
    }
    return unwrap(await q(table).update({ is_active: false, archived_at: new Date().toISOString() }).eq('id', id).select('*').single());
  },

  transitionResult: async (resultId, nextStatus, reason = null) =>
    unwrap(await supabase.rpc('fasu_transition_result', {
      p_result_id: resultId,
      p_next_status: nextStatus,
      p_reason: reason,
    })),

  replaceResultMedals: async (resultId, medals) =>
    unwrap(await supabase.rpc('fasu_replace_result_medals', {
      p_result_id: resultId,
      p_medals: medals,
    })),

  medalTable: async (editionId, scope = 'institution') =>
    unwrap(await q('fasu_medal_table').select('*').eq('edition_id', editionId).eq('scope', scope).order('rank_position')),

  publicSnapshotBySlug: async (slug = 'cairo-2026') => {
    return unwrap(await supabase.rpc('fasu_public_website', { p_slug: slug }));
  },

  publicSnapshot: async (editionId) => {
    const [sports, schedule, results, institutionMedals, countryMedals] = await Promise.all([
      q(FASU_TABLES.sports).select('*').eq('edition_id', editionId).eq('active', true).order('sort_order'),
      q(FASU_TABLES.schedule).select('*').eq('edition_id', editionId).eq('public_status', 'published').order('starts_at'),
      q(FASU_TABLES.results).select('*').eq('edition_id', editionId).eq('verification_status', 'official').order('official_at', { ascending: false }),
      q('fasu_medal_table').select('*').eq('edition_id', editionId).eq('scope', 'institution').order('rank_position'),
      q('fasu_medal_table').select('*').eq('edition_id', editionId).eq('scope', 'country').order('rank_position'),
    ]);
    return {
      sports: unwrap(sports) || [],
      schedule: unwrap(schedule) || [],
      results: unwrap(results) || [],
      institutionMedals: unwrap(institutionMedals) || [],
      countryMedals: unwrap(countryMedals) || [],
    };
  },
};

export default fasuPhaseThreeService;
