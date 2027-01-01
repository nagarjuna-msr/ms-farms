import type { Customer, Medicine, MedicineForm, MilkType, ShedId } from '../types';

export interface ParsedCustomersResult {
  items: Array<Omit<Customer, 'id' | 'active'>>;
  detectedMode: 'headers' | 'smart';
  skippedRows: number;
}

export interface ParsedMedicinesResult {
  items: Array<Omit<Medicine, 'id' | 'updatedAt'>>;
  detectedMode: 'headers' | 'smart';
  skippedRows: number;
}

export type CustomerImportMode = 'update' | 'replace' | 'add';

export interface CustomerMergeResult {
  nextCustomers: Customer[];
  added: number;
  updated: number;
  replacedCount: number;
}

// =============================================================================
// RFC-4180 MULTILINE-SAFE CSV / TSV / MULTI-SPACE TABLE PARSER
// =============================================================================
export function detectDelimiter(lines: string[]): '\t' | ',' | ';' | '|' | 'spaces' {
  const sample = lines.slice(0, 8);
  const tabCount = sample.reduce((s, l) => s + (l.match(/\t/g)?.length || 0), 0);
  if (tabCount >= Math.max(1, sample.length - 1)) return '\t';
  const commaCount = sample.reduce((s, l) => s + (l.match(/,/g)?.length || 0), 0);
  if (commaCount >= Math.max(1, sample.length - 1)) return ',';
  const semiCount = sample.reduce((s, l) => s + (l.match(/;/g)?.length || 0), 0);
  if (semiCount >= Math.max(1, sample.length - 1)) return ';';
  const pipeCount = sample.reduce((s, l) => s + (l.match(/\|/g)?.length || 0), 0);
  if (pipeCount >= Math.max(1, sample.length - 1)) return '|';
  return 'spaces';
}

export function splitRow(line: string, delim: '\t' | ',' | ';' | '|' | 'spaces'): string[] {
  if (delim === '\t') {
    return line.split('\t').map((c) => c.trim().replace(/^"|"$/g, ''));
  }
  if (delim === 'spaces') {
    if (/\s{2,}/.test(line)) {
      return line.split(/\s{2,}/).map((c) => c.trim()).filter(Boolean);
    }
    return [line.trim()];
  }
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delim && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

/**
 * Parses full CSV/TSV text into rows while properly respecting quoted cells that
 * contain embedded newlines (common in Google Sheets exports).
 */
export function parseDelimitedRows(rawText: string, delim: '\t' | ',' | ';' | '|' | 'spaces'): string[][] {
  if (delim === 'spaces' || delim === '\t') {
    return rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => splitRow(l, delim));
  }

  const rows: string[][] = [];
  let row: string[] = [];
  let cur = '';
  let inQuotes = false;

  for (let i = 0; i < rawText.length; i++) {
    const ch = rawText[i];
    if (ch === '"') {
      if (inQuotes && rawText[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delim && !inQuotes) {
      row.push(cur.trim());
      cur = '';
    } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (ch === '\r' && rawText[i + 1] === '\n') i++;
      row.push(cur.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.length > 0 || row.length > 0) {
    row.push(cur.trim());
    if (row.some((c) => c.length > 0)) rows.push(row);
  }
  return rows;
}

// =============================================================================
// STRICT PHONE & FIELD NORMALIZERS (NEVER RETURNS "+", "+91", OR DUMMY NUMBERS!)
// =============================================================================
const DUMMY_PHONES = new Set([
  '0000000000',
  '1111111111',
  '2222222222',
  '3333333333',
  '4444444444',
  '5555555555',
  '6666666666',
  '7777777777',
  '8888888888',
  '9999999999',
  '1234567890',
  '0123456789'
]);

export function normalizeIndianPhone(raw: string | undefined): string {
  if (!raw) return '';
  let digits = raw.replace(/\D/g, '');
  // Strip Indian country code prefix if 12 digits starting with 91 or 11 digits starting with 0
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  // Require at least 10 valid digits (prevents "+", "+91", "0", "1" from ever being stored as a phone!)
  if (digits.length < 10 || digits.length > 13) return '';
  if (DUMMY_PHONES.has(digits)) return '';
  return digits;
}

export function parseMilkType(raw: string | undefined): MilkType {
  if (!raw) return 'buffalo';
  const s = raw.toLowerCase().trim();
  if (s === 'c' || s.startsWith('cow') || s.includes('ఆవు')) return 'cow';
  return 'buffalo';
}

function isMilkTypeToken(raw: string): boolean {
  const s = raw.toLowerCase().trim();
  return /^(b|c|buff|buffalo|buffalo\s*milk|cow|cow\s*milk|గేదె|ఆవు)$/i.test(s);
}

function isPhoneToken(raw: string): boolean {
  const digits = normalizeIndianPhone(raw);
  return digits.length >= 10 && /^[\d\s+\-()]+$/.test(raw.trim());
}

function isSerialToken(raw: string): boolean {
  return /^\d{1,3}\.?$/.test(raw.trim());
}

function parseQtyValue(raw: string | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed === '-' || trimmed === 'nil' || trimmed === 'none' || trimmed === 'off' || trimmed === 'no') {
    return 0;
  }
  if (trimmed === '1/2' || trimmed === 'half' || trimmed === '½') return 0.5;
  if (trimmed === '1 1/2' || trimmed === '1½') return 1.5;
  if (trimmed === '2 1/2' || trimmed === '2½') return 2.5;
  const cleaned = trimmed.replace(/(?:liters?|litres?|ltrs?|ltr|l|m|e)$/gi, '').trim();
  if (!/^\d+(?:\.\d+)?$/.test(cleaned)) return null;
  const n = parseFloat(cleaned);
  return Number.isFinite(n) && n >= 0 && n <= 200 ? +n.toFixed(1) : null;
}

function parseCombinedQty(raw: string | undefined): { morning: number; evening: number } | null {
  if (!raw) return null;
  const s = raw.trim();
  const m = s.match(/(\d+(?:\.\d+)?)\s*(?:l|m)?\s*[/+,&\s]\s*(\d+(?:\.\d+)?)\s*(?:l|e)?/i);
  if (!m) return null;
  const morn = parseFloat(m[1]);
  const eve = parseFloat(m[2]);
  if (Number.isFinite(morn) && Number.isFinite(eve)) {
    return { morning: +morn.toFixed(1), evening: +eve.toFixed(1) };
  }
  return null;
}

function parseSingleSpaceCustomerLine(line: string): Omit<Customer, 'id' | 'active'> | null {
  let working = line.trim().replace(/^\d{1,3}[.)]\s+/, '');
  if (!working) return null;

  let phone = '';
  const phoneMatch = working.match(/(?:\+91[\s-]?)?\b\d{10}\b/);
  if (phoneMatch) {
    phone = normalizeIndianPhone(phoneMatch[0]);
    working = `${working.slice(0, phoneMatch.index)} | ${working.slice((phoneMatch.index || 0) + phoneMatch[0].length)}`;
  }

  let milkType: MilkType = 'buffalo';
  const milkMatch = working.match(/\b(buffalo|cow|buff)\b/i);
  if (milkMatch && milkMatch.index !== undefined) {
    milkType = parseMilkType(milkMatch[1]);
    working = `${working.slice(0, milkMatch.index)} | ${working.slice(milkMatch.index + milkMatch[0].length)}`;
  }

  const segments = working.split('|').map((s) => s.trim()).filter(Boolean);
  const nameRaw = (segments[0] || '').replace(/\s+\d+(?:\.\d+)?(?:\s+\d+(?:\.\d+)?)?$/, '').trim();
  if (!nameRaw) return null;

  const rest = segments.slice(1).join(' ');
  const numMatches = [...rest.matchAll(/\b(\d+(?:\.\d+)?)\s*l?\b/gi)]
    .map((m) => parseFloat(m[1]))
    .filter((n) => Number.isFinite(n) && n >= 0 && n <= 50);

  const morningRegular = numMatches.length >= 1 ? +numMatches[0].toFixed(1) : 1.0;
  const eveningRegular = numMatches.length >= 2 ? +numMatches[1].toFixed(1) : 0;

  const laneClean = rest
    .replace(/\b\d+(?:\.\d+)?\s*(?:l|m|e)?\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    name: nameRaw,
    phone,
    milkType,
    morningRegular,
    eveningRegular,
    lane: laneClean || 'Main Road',
    shedId: 'shed1'
  };
}

// =============================================================================
// HEADER-AWARE + MULTI-ROW SCANNING CUSTOMER TABLE PARSER
// =============================================================================
interface CustomerColMap {
  name?: number;
  phone?: number;
  milkType?: number;
  morning?: number;
  evening?: number;
  combinedQty?: number;
  lane?: number;
  rate?: number;
  sno?: number;
}

function detectCustomerHeaders(cells: string[]): CustomerColMap | null {
  const map: CustomerColMap = {};
  let matched = 0;

  cells.forEach((raw, idx) => {
    const h = raw.toLowerCase().replace(/[^a-z0-9/+\s]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!h) return;

    if (map.sno === undefined && /^(s\s*no|sno|sl|sl\s*no|no|sr|sr\s*no|#)$/.test(h)) {
      map.sno = idx;
      matched++;
    } else if (
      map.phone === undefined &&
      /(phone|mobile|whatsapp|contact|tel|cell|\bph\b|\bmob\b|ph\s*no|mob\s*no|wa\s*no)/.test(h)
    ) {
      map.phone = idx;
      matched++;
    } else if (map.name === undefined && /(^name$|customer|client|member|party|home)/.test(h)) {
      map.name = idx;
      matched++;
    } else if (map.milkType === undefined && /(milk\s*type|milktype|^milk$|^type$|buffalo|cow|b\/c|category)/.test(h)) {
      map.milkType = idx;
      matched++;
    } else if (map.combinedQty === undefined && /(m\/e|morning\/evening|m\s*&\s*e|am\/pm)/.test(h)) {
      map.combinedQty = idx;
      matched++;
    } else if (
      map.morning === undefined &&
      /(morning|mrng|morn|^am$|^m$|morning\s*l|morningl|daily|qty|quantity|liters|litres)/.test(h)
    ) {
      map.morning = idx;
      matched++;
    } else if (map.evening === undefined && /(evening|evng|eve|^pm$|^e$|evening\s*l|eveningl)/.test(h)) {
      map.evening = idx;
      matched++;
    } else if (map.lane === undefined && /(lane|street|area|route|address|colony|road|location|village)/.test(h)) {
      map.lane = idx;
      matched++;
    } else if (map.rate === undefined && /(rate|price|rs\/l)/.test(h)) {
      map.rate = idx;
      matched++;
    }
  });

  if (matched >= 2 && (map.name !== undefined || map.phone !== undefined || map.morning !== undefined)) {
    return map;
  }
  return null;
}

export function parseCustomersTable(rawText: string): ParsedCustomersResult {
  const nonEmptyLines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (nonEmptyLines.length === 0) {
    return { items: [], detectedMode: 'smart', skippedRows: 0 };
  }

  const delim = detectDelimiter(nonEmptyLines);
  const allRows = parseDelimitedRows(rawText, delim);
  if (allRows.length === 0) {
    return { items: [], detectedMode: 'smart', skippedRows: 0 };
  }

  // Scan first 5 rows so decorative Sheet title rows ("MS FARMS CUSTOMER LIST") never break header matching!
  let headerRowIdx = -1;
  let headerMap: CustomerColMap | null = null;
  for (let r = 0; r < Math.min(5, allRows.length); r++) {
    if (allRows[r].length >= 2) {
      const detected = detectCustomerHeaders(allRows[r]);
      if (detected) {
        headerRowIdx = r;
        headerMap = detected;
        break;
      }
    }
  }

  const dataRows = headerRowIdx >= 0 ? allRows.slice(headerRowIdx + 1) : allRows;

  const items: Array<Omit<Customer, 'id' | 'active'>> = [];
  let skippedRows = 0;

  for (const cells of dataRows) {
    // Case 1: Single unsplit line (e.g. space-separated typed/copied from WhatsApp)
    if (cells.length === 1) {
      const parsed = parseSingleSpaceCustomerLine(cells[0]);
      if (parsed) items.push(parsed);
      else skippedRows++;
      continue;
    }

    // Case 2: Header-mapped columns (exact order independence!)
    if (headerMap) {
      const nameIdx = headerMap.name ?? (headerMap.sno === 0 ? 1 : 0);
      const name = (cells[nameIdx] || '').trim();
      if (!name || /^(name|customer|customer name|total|grand total|sum)$/i.test(name)) {
        skippedRows++;
        continue;
      }

      let morningRegular = 1.0;
      let eveningRegular = 0;

      if (headerMap.combinedQty !== undefined) {
        const comb = parseCombinedQty(cells[headerMap.combinedQty]);
        if (comb) {
          morningRegular = comb.morning;
          eveningRegular = comb.evening;
        } else {
          const single = parseQtyValue(cells[headerMap.combinedQty]);
          if (single !== null) morningRegular = single;
        }
      } else {
        if (headerMap.morning !== undefined) {
          const comb = parseCombinedQty(cells[headerMap.morning]);
          if (comb) {
            morningRegular = comb.morning;
            eveningRegular = comb.evening;
          } else {
            const val = parseQtyValue(cells[headerMap.morning]);
            morningRegular = val !== null ? val : 1.0;
          }
        }
        if (headerMap.evening !== undefined) {
          const val = parseQtyValue(cells[headerMap.evening]);
          eveningRegular = val !== null ? val : 0;
        }
      }

      const customRateVal = headerMap.rate !== undefined ? parseQtyValue(cells[headerMap.rate]) : null;
      const rowShed: ShedId = 'shed1';

      items.push({
        name,
        phone: headerMap.phone !== undefined ? normalizeIndianPhone(cells[headerMap.phone]) : '',
        milkType: headerMap.milkType !== undefined ? parseMilkType(cells[headerMap.milkType]) : 'buffalo',
        morningRegular,
        eveningRegular,
        lane: (headerMap.lane !== undefined ? (cells[headerMap.lane] || '').trim() : '') || 'Main Road',
        customRate: customRateVal && customRateVal >= 20 ? Math.round(customRateVal) : undefined,
        shedId: rowShed
      });
      continue;
    }

    // Case 3: Headerless smart row detection
    let startIdx = 0;
    if (cells.length >= 3 && isSerialToken(cells[0]) && !isSerialToken(cells[1])) {
      startIdx = 1;
    }
    const row = cells.slice(startIdx);
    const name = (row[0] || '').trim();
    if (!name || /^(name|customer|total|grand total)$/i.test(name)) {
      skippedRows++;
      continue;
    }

    let phone = '';
    let milkType: MilkType = 'buffalo';
    const qtys: number[] = [];
    const textRest: string[] = [];

    for (let i = 1; i < row.length; i++) {
      const cell = (row[i] || '').trim();
      if (!cell) continue;
      if (!phone && isPhoneToken(cell)) {
        phone = normalizeIndianPhone(cell);
      } else if (isMilkTypeToken(cell)) {
        milkType = parseMilkType(cell);
      } else {
        const comb = parseCombinedQty(cell);
        if (comb && qtys.length === 0) {
          qtys.push(comb.morning, comb.evening);
        } else {
          const q = parseQtyValue(cell);
          if (q !== null && qtys.length < 2) {
            qtys.push(q);
          } else {
            textRest.push(cell);
          }
        }
      }
    }

    items.push({
      name,
      phone,
      milkType,
      morningRegular: qtys.length >= 1 ? qtys[0] : 1.0,
      eveningRegular: qtys.length >= 2 ? qtys[1] : 0,
      lane: textRest.join(' · ') || 'Main Road',
      shedId: 'shed1'
    });
  }

  return {
    items,
    detectedMode: headerMap ? 'headers' : 'smart',
    skippedRows
  };
}

// =============================================================================
// PURE, ZERO-COLLAPSE BATCH MERGER (FIXES 47 -> 1 BUG PERMANENTLY!)
// =============================================================================
function normNameKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function mergeCustomersBatch(
  existing: Customer[],
  incoming: Array<Omit<Customer, 'id' | 'active'>>,
  mode: CustomerImportMode,
  batchTs = Date.now()
): CustomerMergeResult {
  if (incoming.length === 0) {
    return { nextCustomers: existing, added: 0, updated: 0, replacedCount: 0 };
  }

  // Count how many times each valid 10-digit phone appears in existing & incoming.
  // Only match by phone when the phone is UNIQUE (prevents family/shared or dummy phones from collapsing rows!)
  const existingPhoneCounts = new Map<string, number>();
  for (const c of existing) {
    const p = normalizeIndianPhone(c.phone);
    if (p) existingPhoneCounts.set(p, (existingPhoneCounts.get(p) || 0) + 1);
  }
  const incomingPhoneCounts = new Map<string, number>();
  for (const it of incoming) {
    const p = normalizeIndianPhone(it.phone);
    if (p) incomingPhoneCounts.set(p, (incomingPhoneCounts.get(p) || 0) + 1);
  }

  // Mode 1: REPLACE — cleanly replaces current list with the imported sheet in exact sheet order,
  // while preserving existing Customer IDs where names match so past payments remain linked.
  if (mode === 'replace') {
    const byName = new Map<string, Customer>();
    for (const c of existing) {
      const k = normNameKey(c.name);
      if (!byName.has(k)) byName.set(k, c);
    }
    const usedIds = new Set<string>();
    const replacedList: Customer[] = incoming.map((item, idx) => {
      const prevMatch = byName.get(normNameKey(item.name));
      const reuseId = prevMatch && !usedIds.has(prevMatch.id) ? prevMatch.id : null;
      if (reuseId) usedIds.add(reuseId);
      return {
        ...item,
        phone: normalizeIndianPhone(item.phone),
        id: reuseId || `cust-imp-${batchTs}-${idx}`,
        active: true
      };
    });
    return {
      nextCustomers: replacedList,
      added: replacedList.length,
      updated: 0,
      replacedCount: existing.length
    };
  }

  // Mode 2: ADD ALL — keeps all existing customers and prepends incoming in exact top-to-bottom sheet order.
  if (mode === 'add') {
    const newOnes: Customer[] = incoming.map((item, idx) => ({
      ...item,
      phone: normalizeIndianPhone(item.phone),
      id: `cust-imp-${batchTs}-${idx}`,
      active: true
    }));
    return {
      nextCustomers: [...newOnes, ...existing],
      added: newOnes.length,
      updated: 0,
      replacedCount: 0
    };
  }

  // Mode 3: UPDATE EXISTING & ADD NEW — matches ONLY against PRE-EXISTING customers (NEVER intra-batch overwrite!)
  const updatedExisting = existing.map((c) => ({ ...c }));
  const matchedExistingIndices = new Set<number>();
  const newlyAdded: Customer[] = [];
  let updated = 0;

  incoming.forEach((item, idx) => {
    const cleanP = normalizeIndianPhone(item.phone);
    const key = normNameKey(item.name);

    // 1. Exact name match among unmatched pre-existing customers
    let matchIdx = updatedExisting.findIndex(
      (c, i) => !matchedExistingIndices.has(i) && normNameKey(c.name) === key
    );

    // 2. Fallback: unique valid 10-digit phone match among unmatched pre-existing customers
    if (
      matchIdx === -1 &&
      cleanP &&
      existingPhoneCounts.get(cleanP) === 1 &&
      incomingPhoneCounts.get(cleanP) === 1
    ) {
      matchIdx = updatedExisting.findIndex(
        (c, i) => !matchedExistingIndices.has(i) && normalizeIndianPhone(c.phone) === cleanP
      );
    }

    if (matchIdx >= 0) {
      matchedExistingIndices.add(matchIdx);
      const prevCust = updatedExisting[matchIdx];
      updatedExisting[matchIdx] = {
        ...prevCust,
        ...item,
        phone: cleanP || prevCust.phone,
        lane: item.lane && item.lane !== 'Main Road' ? item.lane : prevCust.lane || item.lane,
        customRate: item.customRate !== undefined ? item.customRate : prevCust.customRate,
        active: prevCust.active
      };
      updated++;
    } else {
      newlyAdded.push({
        ...item,
        phone: cleanP,
        id: `cust-imp-${batchTs}-${idx}`,
        active: true
      });
    }
  });

  return {
    nextCustomers: [...newlyAdded, ...updatedExisting],
    added: newlyAdded.length,
    updated,
    replacedCount: 0
  };
}

// =============================================================================
// HEADER-AWARE + SMART MEDICINE TABLE PARSER
// =============================================================================
export function normalizeMedicineForm(raw: string): MedicineForm {
  const s = raw.trim().toUpperCase().replace(/[\s/-]+/g, '_');
  if (s === 'INJ_IM' || s.includes('IM') || s.includes('SC')) return 'INJ_IM';
  if (s === 'INJ_IV' || s.includes('IV')) return 'INJ_IV';
  if (s === 'ORAL_LIQUID' || s.includes('ORAL') || s.includes('LIQUID') || s.includes('SYRUP') || s.includes('DRENCH')) {
    return 'ORAL_LIQUID';
  }
  if (s === 'BOLUS' || s.includes('TAB') || s.includes('PILL')) return 'BOLUS';
  if (s === 'TOPICAL' || s.includes('SPRAY') || s.includes('OINT') || s.includes('CREAM')) return 'TOPICAL';
  return 'OTHER';
}

interface MedColMap {
  sno?: number;
  name?: number;
  form?: number;
  cause?: number;
  usage?: number;
  adultDose?: number;
  calfDose?: number;
  notes?: number;
}

function detectMedicineHeaders(cells: string[]): MedColMap | null {
  const map: MedColMap = {};
  let matched = 0;
  cells.forEach((raw, idx) => {
    const h = raw.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!h) return;
    if (map.sno === undefined && /^(s\s*no|sno|sl|no|#)$/.test(h)) {
      map.sno = idx;
      matched++;
    } else if (map.name === undefined && /(medicine|drug|tablet|injection|^name$)/.test(h)) {
      map.name = idx;
      matched++;
    } else if (map.form === undefined && /(form|type|route)/.test(h)) {
      map.form = idx;
      matched++;
    } else if (map.cause === undefined && /(cause|symptom|disease|use for|when to use|indication)/.test(h)) {
      map.cause = idx;
      matched++;
    } else if (map.usage === undefined && /(usage|how to use|direction|method|admin)/.test(h)) {
      map.usage = idx;
      matched++;
    } else if (map.adultDose === undefined && /(adult|mother|cow|buffalo|dosage|dose)/.test(h) && !h.includes('calf')) {
      map.adultDose = idx;
      matched++;
    } else if (map.calfDose === undefined && /(calf)/.test(h)) {
      map.calfDose = idx;
      matched++;
    } else if (map.notes === undefined && /(note|remark|precaution|warning)/.test(h)) {
      map.notes = idx;
      matched++;
    }
  });
  return matched >= 2 && map.name !== undefined ? map : null;
}

export function parseMedicinesTable(rawText: string): ParsedMedicinesResult {
  const nonEmptyLines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (nonEmptyLines.length === 0) {
    return { items: [], detectedMode: 'smart', skippedRows: 0 };
  }

  const delim = detectDelimiter(nonEmptyLines);
  const allRows = parseDelimitedRows(rawText, delim);
  if (allRows.length === 0) {
    return { items: [], detectedMode: 'smart', skippedRows: 0 };
  }

  let headerRowIdx = -1;
  let headerMap: MedColMap | null = null;
  for (let r = 0; r < Math.min(5, allRows.length); r++) {
    if (allRows[r].length >= 2) {
      const detected = detectMedicineHeaders(allRows[r]);
      if (detected) {
        headerRowIdx = r;
        headerMap = detected;
        break;
      }
    }
  }

  const dataRows = headerRowIdx >= 0 ? allRows.slice(headerRowIdx + 1) : allRows;

  const items: Array<Omit<Medicine, 'id' | 'updatedAt'>> = [];
  let skippedRows = 0;

  for (const cells of dataRows) {
    if (cells.length === 0) {
      skippedRows++;
      continue;
    }

    if (headerMap) {
      const nameIdx = headerMap.name ?? (headerMap.sno === 0 ? 1 : 0);
      const name = (cells[nameIdx] || '').trim();
      if (!name) {
        skippedRows++;
        continue;
      }
      items.push({
        name,
        form: normalizeMedicineForm(headerMap.form !== undefined ? cells[headerMap.form] || 'OTHER' : 'OTHER'),
        cause: (headerMap.cause !== undefined ? cells[headerMap.cause] : '')?.trim() || 'General veterinary use',
        usage: (headerMap.usage !== undefined ? cells[headerMap.usage] : '')?.trim() || 'As advised by veterinarian',
        adultDose: (headerMap.adultDose !== undefined ? cells[headerMap.adultDose] : '')?.trim() || 'Check label',
        calfDose: (headerMap.calfDose !== undefined ? cells[headerMap.calfDose] : '')?.trim() || 'Check vet dose',
        notes: (headerMap.notes !== undefined ? cells[headerMap.notes] : '')?.trim() || undefined
      });
      continue;
    }

    let startIdx = 0;
    if (cells.length >= 3 && isSerialToken(cells[0]) && !isSerialToken(cells[1])) startIdx = 1;
    const row = cells.slice(startIdx);
    const name = (row[0] || '').trim();
    if (!name) {
      skippedRows++;
      continue;
    }
    items.push({
      name,
      form: normalizeMedicineForm(row[1] || 'OTHER'),
      cause: (row[2] || '').trim() || 'General veterinary use',
      usage: (row[3] || '').trim() || 'As advised by veterinarian',
      adultDose: (row[4] || '').trim() || 'Check label',
      calfDose: (row[5] || '').trim() || 'Check vet dose',
      notes: (row[6] || '').trim() || undefined
    });
  }

  return {
    items,
    detectedMode: headerMap ? 'headers' : 'smart',
    skippedRows
  };
}

// =============================================================================
// ROBUST GOOGLE SHEETS CSV URL RESOLVER (STANDARD + PUBLISHED + DIRECT CSV)
// =============================================================================
export function resolveGoogleSheetCsvUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  const pubMatch = trimmed.match(/^(https:\/\/docs\.google\.com\/spreadsheets\/d\/e\/[a-zA-Z0-9-_]+)/);
  if (pubMatch) {
    const gidMatch = trimmed.match(/[?#&]gid=(\d+)/);
    const gidPart = gidMatch ? `&gid=${gidMatch[1]}&single=true` : '';
    return `${pubMatch[1]}/pub?output=csv${gidPart}`;
  }

  const idMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]{15,})/);
  if (idMatch) {
    const gidMatch = trimmed.match(/[?#&]gid=(\d+)/);
    const gidPart = gidMatch ? `&gid=${gidMatch[1]}` : '';
    return `https://docs.google.com/spreadsheets/d/${idMatch[1]}/gviz/tq?tqx=out:csv${gidPart}`;
  }

  if (/^https?:\/\/.+\.(?:csv|tsv)(?:\?.*)?$/i.test(trimmed)) {
    return trimmed;
  }

  return null;
}
