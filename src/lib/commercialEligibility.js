const scopeKeys = ['competition_id','season_id','tournament_id','stage_id','match_id'];
export const targetingKeys = ['institution_id','institution_slug','unit_id','game_id','sport_slug','award_edition_id'];
export function commercialFitsContext(item, context) {
  if (scopeKeys.some(key => item?.[key] && item[key] !== context[key])) return false;
  const targeting = item?.targeting || {};
  return targetingKeys.every(key => {
    const value = targeting[key];
    if (!value) return true;
    return Array.isArray(value) ? value.includes(context[key]) : value === context[key];
  });
}
export function commercialIsDeliverable(row, context, now = Date.now()) {
  const campaign = row?.commercial_campaigns, creative = row?.commercial_creatives;
  if (!campaign || !creative || String(creative.status).toLowerCase() !== 'approved') return false;
  if (!['active','live'].includes(String(campaign.status || '').toLowerCase())) return false;
  if (!['approved','active','live'].includes(String(campaign.approval_status || '').toLowerCase())) return false;
  if (!['active','live','booked'].includes(String(row.status || '').toLowerCase())) return false;
  for (const item of [campaign,row]) {
    if (item.starts_at && (!Number.isFinite(Date.parse(item.starts_at)) || Date.parse(item.starts_at) > now)) return false;
    if (item.ends_at && (!Number.isFinite(Date.parse(item.ends_at)) || Date.parse(item.ends_at) <= now)) return false;
    if (!commercialFitsContext(item,context)) return false;
  }
  // A creative must belong to the booked campaign, even when the relation is visible to an admin.
  return !creative.campaign_id || creative.campaign_id === campaign.id;
}
