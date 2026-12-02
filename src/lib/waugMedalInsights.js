export const medalKinds = ['gold', 'silver', 'bronze'];
export function medalInsights(rows = []) {
  const institutions = rows.map(row => {
    const medals = Object.fromEntries(medalKinds.map(kind => [kind, Math.max(0, Number(row[kind]) || 0)]));
    return {...row, ...medals, total: medals.gold + medals.silver + medals.bronze};
  });
  const totals = Object.fromEntries(medalKinds.map(kind => [kind, institutions.reduce((sum, row) => sum + row[kind], 0)]));
  return {institutions, totals, total: totals.gold + totals.silver + totals.bronze, winners: institutions.filter(row => row.total > 0).length};
}
export function medalPercentage(value, total) { return total > 0 ? 100 * value / total : 0; }
