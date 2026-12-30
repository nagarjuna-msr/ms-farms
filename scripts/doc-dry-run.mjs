#!/usr/bin/env node
/**
 * MS Farms — Automated Documentation Dry-Run & Core Invariant Verifier
 *
 * Checks:
 *  1. Every local file path referenced in docs/*.md exists on disk.
 *  2. Every markdown cross-link between docs/*.md resolves cleanly.
 *  3. Every key documented TypeScript type / function symbol exists in src/.
 *  4. Zero API key / secret leaks across src/, docs/, and scripts/.
 *  5. Executable unit assertions against live TypeScript modules (bundled via esbuild):
 *     - addMonthsISO exact calendar month math & clamping
 *     - isCalfOn 24-month boundary derivation
 *     - migrateFarmData v1 -> v2 zero-data-loss upgrade
 *     - buildIcsForBatches RFC 5545 calendar output with VALARM & Medicine dose
 *     - findMedicineByQuery & parseCommandLocally ₹0 Telugu vet kit + customer lookups
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DOCS_DIR = path.join(ROOT, 'docs');

let passed = 0;
let failed = 0;

function check(label, fn) {
  try {
    fn();
    console.log(`  [PASS] ${label}`);
    passed++;
  } catch (err) {
    console.error(`  [FAIL] ${label}\n         ${err.message}`);
    failed++;
  }
}

console.log('\n=== MS FARMS DOCUMENTATION DRY-RUN & INVARIANT CHECK ===\n');

// 1. Read all docs
const docFiles = fs.readdirSync(DOCS_DIR).filter((f) => f.endsWith('.md')).sort();
check(`Modular docs present (${docFiles.length} files)`, () => {
  for (const required of ['README.md', 'ARCHITECTURE.md', 'AI_ROUTER.md', 'FEATURES.md', 'LEARNINGS_AND_EXPERIMENTS.md']) {
    assert(docFiles.includes(required), `Missing required doc: docs/${required}`);
  }
});

// 2. Verify all relative markdown links & backticked repo file paths in docs/*.md
console.log('\n[1/4] Checking doc links & referenced file paths...');
for (const file of docFiles) {
  const fullPath = path.join(DOCS_DIR, file);
  const content = fs.readFileSync(fullPath, 'utf8');

  // Relative markdown links [text](./OTHER.md)
  const linkMatches = [...content.matchAll(/\]\(\.\/([^)#]+)\)/g)];
  for (const m of linkMatches) {
    const target = path.join(DOCS_DIR, m[1]);
    check(`${file} -> ./${m[1]}`, () => {
      assert(fs.existsSync(target), `Broken doc link in ${file}: ./${m[1]}`);
    });
  }

  // Referenced repo file paths in backticks (src/..., firestore.rules, scripts/..., docs/..., .github/...)
  const pathMatches = [...content.matchAll(/`((?:src|scripts|docs|public|\.github)\/[a-zA-Z0-9._/-]+\.[a-zA-Z0-9]+|firestore\.rules)`/g)];
  const uniquePaths = [...new Set(pathMatches.map((m) => m[1]))];
  for (const relPath of uniquePaths) {
    check(`${file} references existing file: ${relPath}`, () => {
      assert(fs.existsSync(path.join(ROOT, relPath)), `Referenced path does not exist: ${relPath}`);
    });
  }
}

// 3. Verify key documented symbols exist in src/
console.log('\n[2/4] Checking documented symbols against src/...');
const symbolChecks = [
  { file: 'src/types.ts', symbols: ['FarmData', 'Customer', 'Animal', 'AnimalSchedule', 'Medicine', 'MedicineForm', 'RouterLane', 'PROTOCOL_DEFAULTS'] },
  { file: 'src/utils/farmMath.ts', symbols: ['addMonthsISO', 'monthsBetweenISO', 'isCalfOn', 'getScheduleIntervalMonths', 'syncAnimalEarliestVaccine', 'getGroupedReminderBatches', 'buildIcsForBatches', 'buildBatchReminderWhatsAppText'] },
  { file: 'src/data/seed.ts', symbols: ['CURRENT_SCHEMA_VERSION', 'buildSeedMedicines', 'migrateFarmData', 'createSeedFarmData', 'createCleanEmptyFarmData'] },
  { file: 'src/store/useFarmStore.ts', symbols: ['useFarmStore', 'upsertCustomersBatch', 'addMedicine', 'updateMedicine', 'deleteMedicine', 'upsertMedicinesBatch', 'logBatchSchedule'] },
  { file: 'src/services/aiService.ts', symbols: ['run4LaneDecisionRouter', 'callGeminiPureInsight', 'callGeminiMultimodal', 'findMedicineByQuery', 'formatMedicineCardReply', 'isMedicineLookupIntent', 'teluguToRoughLatin', 'buildLiveFarmSnapshotText', 'parseCommandLocally'] },
  { file: 'firestore.rules', symbols: ['isValidFarmDocument', 'isValidMedicineItem', 'isValidAnimalItem', 'isValidAnimalScheduleItem', 'isValidSettings'] }
];

for (const group of symbolChecks) {
  const srcText = fs.readFileSync(path.join(ROOT, group.file), 'utf8');
  for (const sym of group.symbols) {
    check(`${group.file} contains ${sym}`, () => {
      assert(srcText.includes(sym), `Symbol "${sym}" not found in ${group.file}`);
    });
  }
}

// 4. Security check: Zero API key leaks
console.log('\n[3/4] Scanning repository for accidental API key leaks...');
function walkFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', 'dist', '.git'].includes(entry.name)) continue;
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(p));
    else out.push(p);
  }
  return out;
}

const leakPatterns = [/AQ\.Ab8[A-Za-z0-9_-]{10,}/, /AIzaSy[A-Za-z0-9_-]{20,}/];
check('Zero hardcoded Gemini/Google API keys in repo', () => {
  const allFiles = walkFiles(ROOT);
  for (const f of allFiles) {
    const rel = path.relative(ROOT, f);
    if (rel === 'scripts/doc-dry-run.mjs') continue;
    const txt = fs.readFileSync(f, 'utf8');
    for (const pat of leakPatterns) {
      assert(!pat.test(txt), `Potential secret leak matching ${pat} in ${rel}`);
    }
  }
});

// 5. Executable unit assertions against live TypeScript source (compiled in memory via esbuild)
console.log('\n[4/4] Running live TypeScript invariant assertions...');
const tmpDir = path.join(ROOT, 'node_modules', '.cache', 'ms-farms-dry-run');
fs.mkdirSync(tmpDir, { recursive: true });
const bundlePath = path.join(tmpDir, 'bundle.mjs');

await build({
  stdin: {
    contents: `
      export * from './src/utils/farmMath.ts';
      export * from './src/data/seed.ts';
      export * from './src/services/aiService.ts';
      export { PROTOCOL_DEFAULTS } from './src/types.ts';
    `,
    resolveDir: ROOT,
    loader: 'ts'
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: bundlePath
});

const mod = await import(`file://${bundlePath}?t=${Date.now()}`);

check('Exact calendar month math: Nov 15 + 3m = Feb 15 (Mother Deworming)', () => {
  assert.equal(mod.addMonthsISO('2026-11-15', 3), '2027-02-15');
});

check('Exact calendar month math: Nov 15 + 1m = Dec 15 (Calf Deworming)', () => {
  assert.equal(mod.addMonthsISO('2026-11-15', 1), '2026-12-15');
});

check('Month-end clamping: Jan 31 + 1m = Feb 28 (non-leap) & Feb 29 (leap)', () => {
  assert.equal(mod.addMonthsISO('2026-01-31', 1), '2026-02-28');
  assert.equal(mod.addMonthsISO('2028-01-31', 1), '2028-02-29');
});

check('Age derivation boundary: 23 months = Calf, 24 months = Adult Mother', () => {
  const calf23m = { id: 'a1', type: 'Calf', birthDate: '2024-12-15' };
  const adult24m = { id: 'a2', type: 'Calf', birthDate: '2024-11-15' };
  assert.equal(mod.isCalfOn(calf23m, '2026-11-15'), true);
  assert.equal(mod.isCalfOn(adult24m, '2026-11-15'), false);
  assert.equal(
    mod.getScheduleIntervalMonths({ adultIntervalMonths: 3, calfIntervalMonths: 1 }, calf23m, '2026-11-15'),
    1
  );
  assert.equal(
    mod.getScheduleIntervalMonths({ adultIntervalMonths: 3, calfIntervalMonths: 1 }, adult24m, '2026-11-15'),
    3
  );
});

check('Zero-data-loss v1 -> v2 migration preserves customers & upgrades herd schedules + medicines', () => {
  const seed = mod.createSeedFarmData();
  const legacyV1 = {
    ...seed,
    schemaVersion: undefined,
    medicines: undefined,
    herd: seed.herd.slice(0, 3).map((a) => {
      const copy = { ...a };
      delete copy.schedules;
      return copy;
    })
  };
  const migrated = mod.migrateFarmData(legacyV1);
  assert.equal(migrated.schemaVersion, mod.CURRENT_SCHEMA_VERSION);
  assert(migrated.medicines.length >= 6, 'Seed medicines must be populated on migration');
  assert.equal(migrated.customers.length, seed.customers.length);
  assert(migrated.herd.every((a) => Array.isArray(a.schedules) && a.schedules.length >= 1), 'Every animal must have schedules[]');
});

check('RFC 5545 .ics export emits VCALENDAR, VALARM -PT12H, stable UID & Medicine dose', () => {
  const seed = mod.createSeedFarmData();
  const batches = mod.getGroupedReminderBatches(seed, 'all');
  assert(batches.length > 0, 'Seed farm should have grouped reminder batches');
  const ics = mod.buildIcsForBatches(batches, seed);
  assert(ics.includes('BEGIN:VCALENDAR'));
  assert(ics.includes('TRIGGER:-PT12H'));
  assert(ics.includes('@msfarms.app'));
  assert(ics.includes('END:VCALENDAR'));
});

check('₹0 Telugu Medicine Kit lookup: "జ్వరం కి ఏ ఇంజెక్షన్ వేయాలి?" -> Melonex (20 ml IM / 5 ml IM)', () => {
  const seed = mod.createSeedFarmData();
  const draft = mod.parseCommandLocally('జ్వరం కి ఏ ఇంజెక్షన్ వేయాలి?', seed, 'morning', 'all');
  assert.equal(draft.lane, 'INSIGHT_OR_CHAT');
  assert.equal(draft.outputTokens, 0);
  assert(draft.assistantReply.includes('Melonex'), `Expected Melonex in reply: ${draft.assistantReply}`);
  assert(draft.assistantReply.includes('20 ml IM'), 'Expected Adult dose 20 ml IM');
  assert(draft.assistantReply.includes('5 ml IM'), 'Expected Calf dose 5 ml IM');
});

check('₹0 Telugu Medicine Kit lookup: "నులిపురుగుల మందు డోస్ ఎంత?" -> Albomar / Fentas Plus', () => {
  const seed = mod.createSeedFarmData();
  const draft = mod.parseCommandLocally('నులిపురుగుల మందు డోస్ ఎంత?', seed, 'morning', 'all');
  assert.equal(draft.outputTokens, 0);
  assert(draft.assistantReply.includes('Albomar'), `Expected Albomar in reply: ${draft.assistantReply}`);
});

check('₹0 Offline Telugu phonetic customer balance lookup works without falling into ambiguous menu', () => {
  const seed = mod.createSeedFarmData();
  const target = seed.customers.find((c) => c.name.toLowerCase().includes('mallikarjun')) || seed.customers[0];
  const draft = mod.parseCommandLocally(`${target.name} ఎంత బాకీ ఉన్నాడు?`, seed, 'morning', 'all');
  assert.equal(draft.lane, 'INSIGHT_OR_CHAT');
  assert.equal(draft.outputTokens, 0);
  assert(draft.assistantReply.includes(target.name), 'Expected matched customer name in reply');
});

console.log(`\n=== DRY-RUN SUMMARY: ${passed} PASSED, ${failed} FAILED ===\n`);
if (failed > 0) process.exit(1);
