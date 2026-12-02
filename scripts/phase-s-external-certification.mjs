import fs from 'node:fs';
import path from 'node:path';

const input = process.argv[2] || 'phase-s-external-evidence.json';
const file = path.resolve(process.cwd(), input);
if (!fs.existsSync(file)) {
  console.error(`Evidence file not found: ${file}`);
  process.exit(2);
}
const evidence = JSON.parse(fs.readFileSync(file, 'utf8'));
const required = {
  poor_network: [
    'cached_page_usable_offline',
    'no_repeating_competition_requests',
    'no_repeating_analytics_requests',
    'no_repeating_auth_refresh_requests',
    'single_controlled_refresh_on_reconnect',
    'no_unhandled_rejection'
  ],
  offline_analyst: [
    'captured_offline',
    'persisted_in_indexeddb',
    'synced_after_reconnect',
    'original_capture_time_preserved',
    'idempotent_replay',
    'no_duplicate_server_event'
  ],
  pdf_equal: [
    'pdf_downloaded_from_storage',
    'blob_sha256_computed',
    'source_snapshot_sha256_computed',
    'rendered_values_match_source_snapshot'
  ],
  public_page_equal: [
    'deployed_page_loaded',
    'canonical_match_count_matches',
    'canonical_goal_count_matches',
    'canonical_team_count_matches',
    'canonical_player_count_matches',
    'no_console_data_error'
  ]
};

let failed = false;
const result = {};
for (const [check, fields] of Object.entries(required)) {
  const supplied = evidence?.[check] || {};
  const missing = fields.filter((f) => supplied[f] !== true);
  result[check] = {
    status: missing.length ? 'PENDING' : 'PASS',
    missing,
    notes: supplied.notes || null,
    captured_at: supplied.captured_at || null
  };
  if (missing.length) failed = true;
}
console.log(JSON.stringify(result, null, 2));
process.exit(failed ? 1 : 0);
