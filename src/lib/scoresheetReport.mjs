export function reportField(report, label) {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return report?.match(new RegExp(`${escaped}\\s*:\\s*([^;\\n]+)`, 'i'))?.[1]?.trim().split(/\.\s+(?=[A-Z][^:]+:)/)[0].replace(/\.$/, '') || '';
}

export function technicalStaff(report, side) {
  const lines = (report || '').split('\n');
  const start = lines.findIndex(line => {
    const column = line.indexOf('Bench officials:');
    return column >= 0 && (side === 'home' ? column < 40 : column >= 40);
  });
  if (start < 0) return '';
  const column = side === 'home' ? 0 : lines[start].indexOf('Bench officials:');
  const staff = [];
  for (let i = start; i < lines.length; i++) {
    const content = (side === 'home' ? lines[i].slice(0, 65) : lines[i].slice(column)).trim();
    if (i > start && !content) break;
    staff.push(content);
  }
  return staff.join(' ').replace('Bench officials:', '').trim();
}
