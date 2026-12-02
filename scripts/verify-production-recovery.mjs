import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifestPath = path.join(root, "recovery", "production-manifest.json");
const failures = [];

if (!fs.existsSync(manifestPath)) {
  console.error("Recovery manifest is missing.");
  process.exit(1);
}

const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
const productionFunctions = manifest.edge_functions ?? [];
const productionMigrations = manifest.migration_history ?? [];

for (const fn of productionFunctions) {
  if (!fn.recovered_files?.length) {
    failures.push(`${fn.slug}: no recovered source files`);
    continue;
  }

  for (const file of fn.recovered_files) {
    const absolute = path.join(root, file.path);
    if (!fs.existsSync(absolute)) {
      failures.push(`${fn.slug}: missing ${file.path}`);
      continue;
    }
    const actual = crypto.createHash("sha256").update(fs.readFileSync(absolute)).digest("hex");
    if (actual !== file.sha256) failures.push(`${fn.slug}: checksum mismatch for ${file.path}`);
  }
}

const recoveredDirectories = fs.readdirSync(path.join(root, "recovery", "production-functions"), {
  withFileTypes: true,
}).filter((entry) => entry.isDirectory()).length;

if (recoveredDirectories !== productionFunctions.length) {
  failures.push(`expected ${productionFunctions.length} recovered function directories, found ${recoveredDirectories}`);
}

const localMigrationCount = fs.readdirSync(path.join(root, "supabase", "migrations"))
  .filter((name) => name.endsWith(".sql")).length;

console.log(`Production migrations inventoried: ${productionMigrations.length}`);
console.log(`Local migration files: ${localMigrationCount}`);
console.log(`Production Edge Functions recovered: ${recoveredDirectories}`);
console.log(`Production functions absent from root source: ${manifest.production_functions_missing_from_root_source.length}`);
console.log(`Duplicated secondary sources: ${manifest.duplicated_secondary_sources.length}`);

if (failures.length) {
  console.error("Recovery verification failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log("Recovery source files and checksums are complete.");
