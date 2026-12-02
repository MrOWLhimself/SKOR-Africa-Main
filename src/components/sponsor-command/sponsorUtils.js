export const safeNumber = (value, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export const formatCurrency = (amount = 0) => `₦${safeNumber(amount).toLocaleString()}`;

export const tierWeight = { title: 5, official_sponsor: 4, gold: 4, official_partner: 3, silver: 3, bronze: 2, media: 2, partner: 1, associate: 1 };

export const tierLabel = (tier) => ({
  title: 'Title Sponsor',
  official_sponsor: 'Official Sponsor',
  gold: 'Gold Sponsor',
  official_partner: 'Official Partner',
  silver: 'Silver Sponsor',
  bronze: 'Bronze Sponsor',
  media: 'Media Partner',
  partner: 'Partner',
  associate: 'Associate Sponsor',
}[tier] || 'Partner');

export const aggregateSponsorMetrics = (metrics = [], sponsors = []) => {
  const sponsorMap = new Map();
  sponsors.forEach((s) => {
    const key = s.id || s.name || s.company_name;
    sponsorMap.set(key, {
      id: s.id,
      name: s.name || s.company_name || 'Unnamed Sponsor',
      tier: s.tier || 'partner',
      logo_url: s.logo_url,
      active: s.active !== false,
      website_url: s.website_url,
      impressions: 0,
      clicks: 0,
      checkins: 0,
      leads: 0,
      value: 0,
      placements: {},
    });
  });

  metrics.forEach((m) => {
    const name = m.sponsor_name || m.name || 'Unknown Sponsor';
    const key = m.sponsor_id || name;
    const existing = sponsorMap.get(key) || sponsorMap.get(name) || {
      id: m.sponsor_id || name,
      name,
      tier: m.tier || 'partner',
      active: true,
      impressions: 0,
      clicks: 0,
      checkins: 0,
      leads: 0,
      value: 0,
      placements: {},
    };
    existing.impressions += safeNumber(m.impressions);
    existing.clicks += safeNumber(m.clicks);
    existing.checkins += safeNumber(m.checkins);
    existing.leads += safeNumber(m.lead_captures || m.leads);
    existing.value += safeNumber(m.campaign_value || m.value);
    const placement = m.placement || 'general';
    existing.placements[placement] = (existing.placements[placement] || 0) + safeNumber(m.impressions);
    sponsorMap.set(key, existing);
  });

  return [...sponsorMap.values()].sort((a, b) =>
    tierWeight[b.tier] - tierWeight[a.tier] || b.impressions - a.impressions || b.value - a.value
  );
};

export const buildDailyMetrics = (metrics = []) => {
  const grouped = metrics.reduce((acc, m) => {
    const day = (m.date || m.created_date || '').slice(0, 10) || 'Unknown';
    if (!acc[day]) acc[day] = { date: day, impressions: 0, clicks: 0, leads: 0, value: 0 };
    acc[day].impressions += safeNumber(m.impressions);
    acc[day].clicks += safeNumber(m.clicks);
    acc[day].leads += safeNumber(m.lead_captures || m.leads);
    acc[day].value += safeNumber(m.campaign_value || m.value);
    return acc;
  }, {});
  return Object.values(grouped).sort((a, b) => a.date.localeCompare(b.date)).slice(-30);
};

export const estimateSponsorValue = ({ impressions = 0, clicks = 0, leads = 0, checkins = 0 }) => {
  return Math.round((safeNumber(impressions) * 2.5) + (safeNumber(clicks) * 75) + (safeNumber(leads) * 450) + (safeNumber(checkins) * 150));
};

export const exportSponsorCsv = (rows = []) => {
  const header = ['Sponsor', 'Tier', 'Impressions', 'Clicks', 'Check-ins', 'Leads', 'Campaign Value', 'CTR'];
  const body = rows.map((s) => [
    s.name,
    tierLabel(s.tier),
    s.impressions,
    s.clicks,
    s.checkins,
    s.leads,
    s.value,
    s.impressions ? `${((s.clicks / s.impressions) * 100).toFixed(2)}%` : '0%',
  ]);
  const csv = [header, ...body].map((row) => row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `skor-sponsor-command-report-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(url);
};
