// This is display normalization only. Authorization remains in permissionEngine.
export function staffPermissionLabels(value, fallback = []) {
  if (typeof value === 'string') {
    try { value = JSON.parse(value); } catch { value = undefined; }
  }
  if (Array.isArray(value)) {
    return [...new Set(value.filter(item => typeof item === 'string' && item.trim()).map(item => item.trim()))];
  }
  if (value && typeof value === 'object') {
    return Object.entries(value).filter(([, enabled]) => enabled === true).map(([name]) => name);
  }
  return Array.isArray(fallback) ? fallback.filter(item => typeof item === 'string') : [];
}
