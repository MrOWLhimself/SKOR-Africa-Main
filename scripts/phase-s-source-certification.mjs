import fs from 'node:fs';
const required = [
  'src/components/system/GlobalErrorBoundary.jsx',
  'src/lib/observability.js',
  'src/lib/networkState.js',
  'src/components/system/NetworkStatusBanner.jsx',
  'src/api/skorClient.js',
  'docs/PRODUCTION_DISASTER_RECOVERY.md',
  'supabase/functions/public_analytics/index.ts',
  'supabase/archive/legacy-src-supabase/migrations/202608280700_phase_p_s_observability_recovery_certification.sql',
];
const checks = required.map((file) => ({ file, present: fs.existsSync(file) }));
const passed = checks.every((x) => x.present);
console.log(JSON.stringify({ phase:'S-source-gate', passed, checks, note:'This source gate does not replace the full 8-team end-to-end production certification simulation.' }, null, 2));
process.exit(passed ? 0 : 1);
