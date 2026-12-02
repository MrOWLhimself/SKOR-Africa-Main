export const fasuLabel = (v = '') => String(v).replaceAll('_', ' ').replace(/\b\w/g, m => m.toUpperCase());
export const fasuResultEvent = (r, events = []) => events.find(e => e.id === r.event_id);
export const fasuResultTitle = (r, events = []) => fasuResultEvent(r, events)?.name || r.result_payload?.title || r.result_payload?.event || r.result_key || 'Event result';
export const fasuResultRows = r => {
 const p = r.result_payload || {};
 const rows = p.performances || p.rows || p.podium || [];
 return Array.isArray(rows) ? rows : [];
};
export const fasuResultScore = r => {
 const p = r.result_payload || {};
 const value = p.score ?? p.result ?? p.mark;
 return typeof value === 'string' || typeof value === 'number' ? String(value) : null;
};
export const resultTransitions = {draft:['submitted','withdrawn'],submitted:['draft','verified','disputed','withdrawn'],verified:['submitted','official','disputed'],official:['disputed'],disputed:['submitted','verified','withdrawn'],withdrawn:[]};
export function filterFasuResults(results, events, sports, {sport = '', query = ''} = {}) {
 const sportId = sports.find(s => s.sport_key === sport)?.id;
 return results.filter(r => (!sport || fasuResultEvent(r,events)?.sport_id === sportId) && `${fasuResultTitle(r,events)} ${JSON.stringify(fasuResultRows(r))}`.toLowerCase().includes(query.toLowerCase()));
}
export function buildResultPayload(form, previous = {}) {
 const performances = (form.performances || []).filter(r => r.competitor || r.institution || r.mark);
 if (!form.score && !performances.length) throw new Error('Enter a score, mark or at least one performance.');
 return {...previous,title:form.title || previous.title,score:form.score || null,performances:performances.map(r => ({...r,rank:r.rank === '' ? null : Number(r.rank)}))};
}
