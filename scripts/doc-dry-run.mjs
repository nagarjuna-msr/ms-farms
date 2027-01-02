#!/usr/bin/env node
/**
 * MS Farms — Automated Documentation Dry-Run & Core Invariant Verifier (v4)
 *
 * Checks:
 *  1. Every local file path referenced in docs/*.md exists on disk.
 *  2. Every markdown cross-link between docs/*.md resolves cleanly.
 *  3. Every key documented TypeScript type / function symbol exists in src/ & firestore.rules.
 *  4. Zero API key / secret leaks across the repository.
 *  5. Live TypeScript unit assertions:
 *     - addMonthsISO exact calendar month math & month-end clamping
 *     - isCalfOn 24-month boundary derivation
 *     - migrateFarmData v1 -> v3 zero-data-loss upgrade (16 medicines, savedSheets, extraIncomes, upiId)
 *     - getBalanceSummary combines auto milk sales + extra incomes - expenses
 *     - buildWhatsAppBillText includes UPI ID & single farm MS Farms branding
 *     - ₹0 Telugu Medicine Kit lookup across the 16-medicine handbook (Melonex, Albomar, Ivermectin, Bloatosil)
 *     - ₹0 Offline Telugu phonetic customer balance lookup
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

console.log('\n=== MS FARMS v4 DOCUMENTATION DRY-RUN & INVARIANT CHECK ===\n');

const docFiles = fs.readdirSync(DOCS_DIR).filter((f) => f.endsWith('.md')).sort();
check(`Modular docs present (${docFiles.length} files)`, () => {
  for (const required of ['README.md', 'ARCHITECTURE.md', 'AI_ROUTER.md', 'FEATURES.md', 'LEARNINGS_AND_EXPERIMENTS.md']) {
    assert(docFiles.includes(required), `Missing required doc: docs/${required}`);
  }
});

console.log('\n[1/4] Checking doc links & referenced file paths...');
for (const file of docFiles) {
  const fullPath = path.join(DOCS_DIR, file);
  const content = fs.readFileSync(fullPath, 'utf8');

  const linkMatches = [...content.matchAll(/\]\(\.\/([^)#]+)\)/g)];
  for (const m of linkMatches) {
    const target = path.join(DOCS_DIR, m[1]);
    check(`${file} -> ./${m[1]}`, () => {
      assert(fs.existsSync(target), `Broken doc link in ${file}: ./${m[1]}`);
    });
  }

  const pathMatches = [...content.matchAll(/`((?:src|scripts|docs|public|\.github)\/[a-zA-Z0-9._/-]+\.[a-zA-Z0-9]+|firestore\.rules)`/g)];
  const uniquePaths = [...new Set(pathMatches.map((m) => m[1]))];
  for (const relPath of uniquePaths) {
    check(`${file} references existing file: ${relPath}`, () => {
      assert(fs.existsSync(path.join(ROOT, relPath)), `Referenced path does not exist: ${relPath}`);
    });
  }
}

console.log('\n[2/4] Checking documented symbols against src/ & firestore.rules...');
const symbolChecks = [
  { file: 'src/types.ts', symbols: ['FarmData', 'Customer', 'Animal', 'AnimalSchedule', 'Medicine', 'IncomeEntry', 'SavedSessionSheet', 'BillSentStatus', 'RouterLane', 'PROTOCOL_DEFAULTS'] },
  { file: 'src/utils/farmMath.ts', symbols: ['addMonthsISO', 'monthsBetweenISO', 'isCalfOn', 'getScheduleIntervalMonths', 'syncAnimalEarliestVaccine', 'getSessionMilkYield', 'getBalanceSummary', 'buildWhatsAppBillText', 'downloadCsvFile'] },
  { file: 'src/utils/sheetParser.ts', symbols: ['parseCustomersTable', 'parseMedicinesTable', 'mergeCustomersBatch', 'normalizeIndianPhone', 'resolveGoogleSheetCsvUrl', 'detectDelimiter', 'splitRow'] },
  { file: 'src/data/guidedDemos.ts', symbols: ['GUIDED_DEMOS', 'GUIDE_CATEGORIES'] },
  { file: 'src/voice-guide/audioEngine.ts', symbols: ['VoiceGuideAudioEngine'] },
  { file: 'src/voice-guide/VoiceGuideBeacon.tsx', symbols: ['VoiceGuideBeacon', 'createPortal'] },
  { file: 'src/voice-guide/VoiceGuidePlayer.tsx', symbols: ['VoiceGuidePlayer', 'createPortal'] },
  { file: 'src/voice-guide/VoiceGuideCatalogSheet.tsx', symbols: ['VoiceGuideCatalogSheet', 'Voice Help Guides'] },
  { file: 'src/data/seed.ts', symbols: ['CURRENT_SCHEMA_VERSION', 'buildSeedMedicines', 'migrateFarmData', 'createSeedFarmData', 'createCleanEmptyFarmData'] },
  { file: 'src/store/useFarmStore.ts', symbols: ['useFarmStore', 'setMilkYield', 'closeAndAdvanceSession', 'deleteCustomer', 'clearSelectiveData', 'rescheduleAnimalProtocol', 'logBatchSchedule', 'addExtraIncome', 'markBillSent', 'upsertCustomersBatch', 'upsertMedicinesBatch'] },
  { file: 'src/services/aiService.ts', symbols: ['run4LaneDecisionRouter', 'callGeminiPureInsight', 'callGeminiMultimodal', 'extractCustomersFromPhoto', 'findMedicineByQuery', 'formatMedicineCardReply', 'isMedicineLookupIntent', 'teluguToRoughLatin', 'buildLiveFarmSnapshotText', 'parseCommandLocally'] },
  { file: 'src/services/saasService.ts', symbols: ['DEFAULT_SAAS_CONFIG', 'evaluateAccess', 'subscribeSaasConfig', 'saveSaasConfig', 'checkIsAdminEmail', 'ensureInitialAccessRequest', 'submitOwnerPaymentProof', 'adminUpdateFarmAccess', 'fetchGoogleSheetCsv', 'buildUpiPaymentUri'] },
  { file: 'src/components/ModalSheet.tsx', symbols: ['ModalSheet', 'useBodyScrollLock', 'createPortal'] },
  { file: 'src/components/UIPrimitives.tsx', symbols: ['UnderlineTabs', 'ChipRail'] },
  { file: 'src/hooks/usePWAInstall.ts', symbols: ['usePWAInstall', 'beforeinstallprompt'] },
  { file: 'src/components/InstallAppBanner.tsx', symbols: ['InstallAppBanner', 'Install MS Farms App'] },
  { file: 'src/components/AuthGateView.tsx', symbols: ['AuthGateView', 'Try Live Demo'] },
  { file: 'src/components/AdminPanelSheet.tsx', symbols: ['AdminPanelSheet', 'Founder Console'] },
  { file: 'src/components/AISheet.tsx', symbols: ['createPortal', 'useBodyScrollLock'] },
  { file: 'firestore.rules', symbols: ['isValidFarmDocument', 'isValidMedicineItem', 'isValidAnimalItem', 'isValidAnimalScheduleItem', 'isValidSettings', 'isAdmin', 'hasActiveAccess', 'isValidSaasConfig', 'isValidAccessRequest'] }
];

for (const group of symbolChecks) {
  const srcText = fs.readFileSync(path.join(ROOT, group.file), 'utf8');
  for (const sym of group.symbols) {
    check(`${group.file} contains ${sym}`, () => {
      assert(srcText.includes(sym), `Symbol "${sym}" not found in ${group.file}`);
    });
  }
}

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

check('CSS regression guard: src/index.css never uses transform: translateY(0) in keyframes', () => {
  const css = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
  assert(!/transform\s*:\s*translateY\(0\)/.test(css), 'Found transform: translateY(0) in src/index.css which traps fixed modals!');
});

check('Portal guard: all fixed inset-0 overlays live only in ModalSheet.tsx & AISheet.tsx', () => {
  const compDir = path.join(ROOT, 'src/components');
  for (const f of fs.readdirSync(compDir)) {
    if (!f.endsWith('.tsx')) continue;
    if (f === 'ModalSheet.tsx' || f === 'AISheet.tsx') continue;
    const txt = fs.readFileSync(path.join(compDir, f), 'utf8');
    assert(!txt.includes('fixed inset-0'), `Non-portal fixed inset-0 modal found in src/components/${f}`);
  }
});

check('Voice Guide audio assets: every audioSrc in guidedDemos.ts exists as a valid MP3 in public/guides-audio/', () => {
  const demosText = fs.readFileSync(path.join(ROOT, 'src/data/guidedDemos.ts'), 'utf8');
  const matches = [...demosText.matchAll(/audioSrc:\s*'([^']+)'/g)].map((m) => m[1]);
  assert(matches.length >= 22, `Expected >= 22 audioSrc entries, got ${matches.length}`);
  for (const rel of matches) {
    const full = path.join(ROOT, 'public', rel);
    assert(fs.existsSync(full), `Missing generated voiceover MP3: public/${rel}`);
    assert(fs.statSync(full).size > 10000, `Voiceover MP3 looks empty/corrupt: public/${rel}`);
  }
});

console.log('\n[4/4] Running live TypeScript invariant assertions...');
const tmpDir = path.join(ROOT, 'node_modules', '.cache', 'ms-farms-dry-run');
fs.mkdirSync(tmpDir, { recursive: true });
const bundlePath = path.join(tmpDir, 'bundle.mjs');

await build({
  stdin: {
    contents: `
      export * from './src/utils/farmMath.ts';
      export * from './src/utils/sheetParser.ts';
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
  assert.equal(mod.getScheduleIntervalMonths({ adultIntervalMonths: 3, calfIntervalMonths: 1 }, calf23m, '2026-11-15'), 1);
  assert.equal(mod.getScheduleIntervalMonths({ adultIntervalMonths: 3, calfIntervalMonths: 1 }, adult24m, '2026-11-15'), 3);
});

check('Zero-data-loss v1 -> v3 migration upgrades herd schedules, 16 medicines, extraIncomes & UPI', () => {
  const seed = mod.createSeedFarmData();
  const legacyV1 = {
    ...seed,
    schemaVersion: undefined,
    medicines: undefined,
    extraIncomes: undefined,
    savedSheets: undefined,
    billSent: undefined,
    herd: seed.herd.slice(0, 3).map((a) => {
      const copy = { ...a };
      delete copy.schedules;
      return copy;
    })
  };
  const migrated = mod.migrateFarmData(legacyV1);
  assert.equal(migrated.schemaVersion, mod.CURRENT_SCHEMA_VERSION);
  assert.equal(migrated.medicines.length, 16, 'Must seed all 16 core vet medicines');
  assert.equal(migrated.settings.farmName, 'MS Farms');
  assert(migrated.settings.upiId, 'Default UPI ID should be initialized');
  assert(migrated.herd.every((a) => Array.isArray(a.schedules) && a.schedules.length >= 1));
});

check('Unified Balance combines auto Milk Sales + Extra Income minus Expenses', () => {
  const seed = mod.createSeedFarmData();
  const today = mod.todayISO();
  const bal = mod.getBalanceSummary(seed, 'ALL', today, 'morning');
  assert(bal.milkSales > 0, 'Milk sales must be > 0');
  assert(bal.extraIncome >= 1200, 'Seed extra income should be included');
  assert.equal(bal.net, bal.totalIncome - bal.totalExpense);
});

check('WhatsApp bill text uses exact clean MS Farms format with UPI ID + PhonePe number', () => {
  const seed = mod.createSeedFarmData();
  seed.settings.upiPhone = '9515135665';
  const billText = mod.buildWhatsAppBillText(seed, seed.customers[0], '2027-01');
  assert(billText.includes('MS Farms\nMonth : Jan 2027'));
  assert(billText.includes('Customer : '));
  assert(billText.includes('Total Delivered : '));
  assert(billText.includes('Liters'));
  assert(billText.includes('Monthly Total : '));
  assert(billText.includes('UPI / PhonePe : msfarms@ybl , 9515135665'));
  assert(billText.includes('THANK YOU ! - MS FARMS'));
  assert(!billText.includes('Shed:'), 'Should not include Shed label in single-farm mode');
});

check('₹0 Telugu Medicine Kit lookup matches Melonex (Fever), Ivermectin (Ticks), Bloatosil (Bloat)', () => {
  const seed = mod.createSeedFarmData();
  const fever = mod.parseCommandLocally('జ్వరం కి ఏ ఇంజెక్షన్ వేయాలి?', seed, 'morning', 'all');
  assert.equal(fever.outputTokens, 0);
  assert(fever.assistantReply.includes('Melonex'));

  const ticks = mod.parseCommandLocally('పేలు గోమారి కి ఏ మందు?', seed, 'morning', 'all');
  assert.equal(ticks.outputTokens, 0);
  assert(ticks.assistantReply.includes('Ivermectin'));

  const bloat = mod.parseCommandLocally('కడుపు ఉబ్బరం కి ఏ మందు?', seed, 'morning', 'all');
  assert.equal(bloat.outputTokens, 0);
  assert(bloat.assistantReply.includes('Bloatosil'));
});

check('₹0 Offline Telugu phonetic customer balance lookup works accurately', () => {
  const seed = mod.createSeedFarmData();
  const target = seed.customers.find((c) => c.name.toLowerCase().includes('mallikarjun')) || seed.customers[0];
  const draft = mod.parseCommandLocally(`${target.name} ఎంత బాకీ ఉన్నాడు?`, seed, 'morning', 'all');
  assert.equal(draft.lane, 'INSIGHT_OR_CHAT');
  assert.equal(draft.outputTokens, 0);
  assert(draft.assistantReply.includes(target.name));
});

check('Sheet parser handles standard TSV sample accurately (headers + exact columns)', () => {
  const tsv = 'Name\tPhone\tMilkType\tMorningL\tEveningL\tLane\nRamesh Goud\t9848011111\tBuffalo\t1.0\t0.5\tGandhi Nagar\nSita Devi\t9848022222\tCow\t1.0\t0\tTemple Street';
  const res = mod.parseCustomersTable(tsv);
  assert.equal(res.detectedMode, 'headers');
  assert.equal(res.items.length, 2);
  assert.equal(res.items[0].name, 'Ramesh Goud');
  assert.equal(res.items[0].phone, '9848011111');
  assert.equal(res.items[0].milkType, 'buffalo');
  assert.equal(res.items[0].morningRegular, 1);
  assert.equal(res.items[0].eveningRegular, 0.5);
  assert.equal(res.items[1].milkType, 'cow');
  assert.equal(res.items[1].eveningRegular, 0);
});

check('Sheet parser handles reordered columns & S.No leading column', () => {
  const csv = 'S.No,Customer Name,Morning,Evening,Type,Mobile,Area\n1,Lakshmi Devi,1.5,0.5,Cow,9848099999,RTC Colony\n2,Subba Rao,0,1.0,Buffalo,,Main Road';
  const res = mod.parseCustomersTable(csv);
  assert.equal(res.detectedMode, 'headers');
  assert.equal(res.items.length, 2);
  assert.equal(res.items[0].name, 'Lakshmi Devi');
  assert.equal(res.items[0].milkType, 'cow');
  assert.equal(res.items[0].morningRegular, 1.5);
  assert.equal(res.items[0].eveningRegular, 0.5);
  assert.equal(res.items[0].phone, '9848099999');
  assert.equal(res.items[1].morningRegular, 0);
  assert.equal(res.items[1].eveningRegular, 1);
});

check('Sheet parser handles space-separated copied rows without tabs/commas', () => {
  const raw = 'Ramesh Goud 9848011111 Buffalo 1.5 0.5 Gandhi Nagar\nSita Devi 9848022222 Cow 1.0 0 Temple Street';
  const res = mod.parseCustomersTable(raw);
  assert.equal(res.items.length, 2);
  assert.equal(res.items[0].name, 'Ramesh Goud');
  assert.equal(res.items[0].phone, '9848011111');
  assert.equal(res.items[0].morningRegular, 1.5);
  assert.equal(res.items[0].eveningRegular, 0.5);
  assert.equal(res.items[1].milkType, 'cow');
});

check('Google Sheets URL resolver handles standard share links AND /d/e/2PACX published URLs', () => {
  const std = mod.resolveGoogleSheetCsvUrl('https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit#gid=12345');
  assert.equal(std, 'https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/gviz/tq?tqx=out:csv&gid=12345');
  const pub = mod.resolveGoogleSheetCsvUrl('https://docs.google.com/spreadsheets/d/e/2PACX-1vTestPublishedKey12345/pubhtml?gid=0&single=true');
  assert.equal(pub, 'https://docs.google.com/spreadsheets/d/e/2PACX-1vTestPublishedKey12345/pub?output=csv&gid=0&single=true');
});

check('47-customer Sheet Import NEVER collapses to 1 even with +91, +, 0, dummy phones, or shared family phones', () => {
  const rows = ['MS FARMS MASTER SHEET', 'Name,Phone,MilkType,Morning,Evening,Lane'];
  for (let i = 1; i <= 47; i++) {
    const phone = i <= 15 ? '+91' : i <= 25 ? '+' : i <= 35 ? '0000000000' : i <= 42 ? '9848011111' : `98480${String(10000 + i)}`;
    rows.push(`Customer ${i},${phone},${i % 4 === 0 ? 'Cow' : 'Buffalo'},1.0,0.5,Street ${i}`);
  }
  const parsed = mod.parseCustomersTable(rows.join('\n'));
  assert.equal(parsed.detectedMode, 'headers', 'Should skip decorative title row and detect headers on row 2');
  assert.equal(parsed.items.length, 47, 'All 47 customers must be parsed');

  // Test update mode into empty list (the exact bug scenario!)
  const mergedEmpty = mod.mergeCustomersBatch([], parsed.items, 'update', 1700000000000);
  assert.equal(mergedEmpty.nextCustomers.length, 47, 'CRITICAL: All 47 customers MUST remain distinct (never collapse to 1!)');
  assert.equal(mergedEmpty.added, 47);
  assert.equal(mergedEmpty.nextCustomers[0].name, 'Customer 1', 'Sheet top-to-bottom order preserved');
  assert.equal(mergedEmpty.nextCustomers[46].name, 'Customer 47');

  // Test replace mode against existing 75 demo customers
  const seed = mod.createSeedFarmData();
  const replaced = mod.mergeCustomersBatch(seed.customers, parsed.items, 'replace', 1700000000001);
  assert.equal(replaced.nextCustomers.length, 47, 'Replace mode leaves exactly 47 imported customers');
  assert.equal(replaced.added, 47);
});

check('normalizeIndianPhone rejects "+", "+91", "0", dummy phones & strips 91 prefix cleanly', () => {
  assert.equal(mod.normalizeIndianPhone('+'), '');
  assert.equal(mod.normalizeIndianPhone('+91'), '');
  assert.equal(mod.normalizeIndianPhone('0'), '');
  assert.equal(mod.normalizeIndianPhone('0000000000'), '');
  assert.equal(mod.normalizeIndianPhone('9999999999'), '');
  assert.equal(mod.normalizeIndianPhone('+91 98480 12345'), '9848012345');
  assert.equal(mod.normalizeIndianPhone('09515135665'), '9515135665');
});

check('v10 regression guards: Milk Rate input never clamps onChange to 10; Voice Guide uses persistent unlocked audio; deleteSavedSheet wired', () => {
  const settingsSrc = fs.readFileSync(path.join(ROOT, 'src/components/SettingsAuditSheet.tsx'), 'utf8');
  assert(!settingsSrc.includes('Math.max(10, Number(e.target.value)'), 'Milk Rate input must NOT clamp onChange to 10!');
  assert(settingsSrc.includes('buffRateDraft') && settingsSrc.includes('cowRateDraft'), 'Milk rates must use string drafts for clean deletion');

  const engineSrc = fs.readFileSync(path.join(ROOT, 'src/voice-guide/audioEngine.ts'), 'utf8');
  assert(engineSrc.includes('sharedVoiceGuideEngine') && engineSrc.includes('unlock()'), 'VoiceGuideAudioEngine must expose shared singleton + unlock()');

  const storeSrc = fs.readFileSync(path.join(ROOT, 'src/store/useFarmStore.ts'), 'utf8');
  assert(storeSrc.includes('deleteSavedSheet'), 'useFarmStore must support individual deleteSavedSheet');

  // Verify "Customer Phone" header maps to phone BEFORE name
  const phoneFirstCsv = 'Customer Phone,Customer Name,Milk,Morning\n9848012345,Ramesh,Buffalo,1.5';
  const parsed = mod.parseCustomersTable(phoneFirstCsv);
  assert.equal(parsed.items.length, 1);
  assert.equal(parsed.items[0].name, 'Ramesh');
  assert.equal(parsed.items[0].phone, '9848012345');

  // Verify mergeCustomersBatch preserves customRate & paused active state on Update
  const existing = [
    {
      id: 'c-1',
      name: 'Ramesh',
      phone: '9848012345',
      milkType: 'buffalo',
      morningRegular: 1.0,
      eveningRegular: 0.5,
      lane: 'Temple Street',
      shedId: 'shed1',
      customRate: 90,
      active: false
    }
  ];
  const merged = mod.mergeCustomersBatch(existing, parsed.items, 'update', 1700000000002);
  assert.equal(merged.nextCustomers[0].customRate, 90, 'Must preserve customRate when sheet omits Rate column');
  assert.equal(merged.nextCustomers[0].lane, 'Temple Street', 'Must preserve real lane when sheet omits Lane column');
  assert.equal(merged.nextCustomers[0].active, false, 'Must not silently un-pause paused customers');
});

check('v11/v12 Herd 4-Milestone invariants: Buffalo +10m / Cow +9m, 60d PD, 7m Dry-Off, 10d Pre-Delivery & Home Alerts', () => {
  assert.equal(mod.getExpectedCalvingDate('2026-04-12', 'Buffalo'), '2027-02-12', 'Buffalo gestation = +10 months');
  assert.equal(mod.getExpectedCalvingDate('2026-04-12', 'Cow'), '2027-01-12', 'Cow gestation = +9 months');

  const seed = mod.createSeedFarmData();
  const baseAnimal = seed.herd[0];

  // 10-day Pre-Delivery alert
  const near = mod.getBreedingSummary(
    { ...baseAnimal, breeding: { aiDate: '2026-03-10', pdStatus: 'pregnant', expectedCalvingDate: '2027-01-10' } },
    '2027-01-02',
    14
  );
  assert.equal(near.effectiveStatus, 'near_calving', 'Within 10 days must auto-flag near_calving');
  assert.equal(near.alertStage, 'pre_delivery');
  assert.equal(near.daysToCalving, 8);

  // 7-month Stop Milking (Dry-Off) alert -> clears cleanly once dryOffDoneDate is logged
  const dryDue = mod.getBreedingSummary(
    { ...baseAnimal, breeding: { aiDate: '2026-06-10', pdStatus: 'pregnant', expectedCalvingDate: '2027-04-10' } },
    '2027-01-02',
    14
  );
  assert.equal(dryDue.alertStage, 'dry_off', 'At ~7 months pregnant, must emit dry_off alert');
  assert.equal(dryDue.isDryOffDue, true);

  const dryDone = mod.getBreedingSummary(
    {
      ...baseAnimal,
      breeding: {
        aiDate: '2026-06-10',
        pdStatus: 'pregnant',
        expectedCalvingDate: '2027-04-10',
        dryOffDoneDate: '2027-01-02'
      }
    },
    '2027-01-02',
    14
  );
  assert.equal(dryDone.alertStage, 'none', 'Once dryOffDoneDate is set, dry_off alert must clear cleanly');

  // 60-day PD Check alert
  const pdWaiting = mod.getBreedingSummary(
    { ...baseAnimal, breeding: { aiDate: '2026-11-10', pdStatus: 'waiting_pd', expectedCalvingDate: '2027-09-10' } },
    '2027-01-02',
    14
  );
  assert.equal(pdWaiting.effectiveStatus, 'waiting_pd');
  assert.equal(pdWaiting.alertStage, 'pd_due');
  assert.equal(pdWaiting.isPdDue, true, '53 days post-AI should flag 60d PD Check Due');

  // Home Dashboard alerts aggregate pre-delivery + dry-off + PD + deworming
  const homeAlerts = mod.getHomeHerdAlerts(seed, mod.todayISO());
  assert(homeAlerts.some((a) => a.id.startsWith('breed-predel-')), 'Home alerts must include 10d Pre-Delivery');
  assert(homeAlerts.some((a) => a.id.startsWith('breed-dry-')), 'Home alerts must include 7m Stop Milking Dry-Off');
  assert(homeAlerts.some((a) => a.id.startsWith('breed-pd-')), 'Home alerts must include 60d PD Check');

  // Silenced reminder check
  const silenced = mod.getAnimalVaccineStatus(
    { ...baseAnimal, schedules: baseAnimal.schedules.map((s) => ({ ...s, reminderEnabled: false })) },
    '2027-01-02',
    14
  );
  assert.equal(silenced.status, 'clear');
  assert.equal(silenced.label, 'Reminder Off');
});

console.log(`\n=== DRY-RUN SUMMARY: ${passed} PASSED, ${failed} FAILED ===\n`);
if (failed > 0) process.exit(1);
