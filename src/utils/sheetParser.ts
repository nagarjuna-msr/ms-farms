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

// =============================================================================
// DELIMITER & RFC-4180 CSV / TSV / MULTI-SPACE ROW SPLITTER
// =============================================================================
export function detectDelimiter(lines: string[]): '\t' | ',' | ';' | '|' | 'spaces' {
  const sample = lines.slice(0, 6);
  const tabCount = sample.reduce((s, l) => s + (l.match(/\t/g)?.length || 0), 0);
  if (tabCount >= sample.length) return '\t';
  const commaCount = sample.reduce((s, l) => s + (l.match(/,/g)?.length || 0), 0);
  if (commaCount >= sample.length) return ',';
  const semiCount = sample.reduce((s, l) => s + (l.match(/;/g)?.length || 0), 0);
  if (semiCount >= sample.length) return ';';
  const pipeCount = sample.reduce((s, l) => s + (l.match(/\|/g)?.length || 0), 0);
  if (pipeCount >= sample.length) return '|';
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

// =============================================================================
// FIELD NORMALIZERS
// =============================================================================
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
  const digits = raw.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 13 && /^[\d\s+\-()]+$/.test(raw.trim());
}

function isSerialToken(raw: string): boolean {
  return /^\d{1,3}\.?$/.test(raw.trim());
}

function parseQtyValue(raw: string | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed === '-' || trimmed === 'nil' || trimmed === 'none' || trimmed === 'off') return 0;
  if (trimmed === '1/2' || trimmed === 'half') return 0.5;
  const cleaned = trimmed.replace(/(?:liters?|litres?|ltrs?|l|m|e)$/gi, '').trim();
  if (!/^\d+(?:\.\d+)?$/.test(cleaned)) return null;
  const n = parseFloat(cleaned);
  return Number.isFinite(n) && n >= 0 && n <= 200 ? +n.toFixed(1) : null;
}

function parseCombinedQty(raw: string | undefined): { morning: number; evening: number } | null {
  if (!raw) return null;
  const s = raw.trim();
  // Matches "1.0/0.5", "1M / 0.5E", "1.5 + 0.5", "1M 0.5E"
  const m = s.match(/(\d+(?:\.\d+)?)\s*(?:l|m)?\s*[/+,&\s]\s*(\d+(?:\.\d+)?)\s*(?:l|e)?/i);
  if (!m) return null;
  const morn = parseFloat(m[1]);
  const eve = parseFloat(m[2]);
  if (Number.isFinite(morn) && Number.isFinite(eve)) {
    return { morning: +morn.toFixed(1), evening: +eve.toFixed(1) };
  }
  return null;
}

function cleanPhone(raw: string | undefined): string {
  if (!raw) return '';
  return raw.replace(/[^\d+]/g, '').slice(0, 16);
}

// Smart single-line parser when user pastes space-separated lines without tabs/commas
// e.g. "Ramesh Goud 9848011111 Buffalo 1.0 0.5 Gandhi Nagar"
function parseSingleSpaceCustomerLine(line: string): Omit<Customer, 'id' | 'active'> | null {
  let working = line.trim().replace(/^\d{1,3}[.)]\s+/, '');
  if (!working) return null;

  let phone = '';
  const phoneMatch = working.match(/(?:\+91[\s-]?)?\b\d{10}\b/);
  if (phoneMatch) {
    phone = cleanPhone(phoneMatch[0]);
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
// HEADER-AWARE + SMART CUSTOMER TABLE PARSER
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
    } else if (map.name === undefined && /(^name$|customer|client|member|party|home)/.test(h)) {
      map.name = idx;
      matched++;
    } else if (map.phone === undefined && /(phone|mobile|whatsapp|contact|number|tel|cell|^ph$)/.test(h)) {
      map.phone = idx;
      matched++;
    } else if (map.milkType === undefined && /(milk\s*type|milktype|^milk$|^type$|buffalo|cow|b\/c|category)/.test(h)) {
      map.milkType = idx;
      matched++;
    } else if (map.combinedQty === undefined && /(m\/e|morning\/evening|m\s*&\s*e|am\/pm)/.test(h)) {
      map.combinedQty = idx;
      matched++;
    } else if (map.morning === undefined && /(morning|mrng|morn|^am$|^m$|morning\s*l|morningl|daily|qty|quantity|liters|litres)/.test(h)) {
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

  // Require at least 2 recognized header columns (with Name or at least 2 distinct farm columns)
  if (matched >= 2 && (map.name !== undefined || map.phone !== undefined || map.morning !== undefined)) {
    return map;
  }
  return null;
}

export function parseCustomersTable(rawText: string): ParsedCustomersResult {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return { items: [], detectedMode: 'smart', skippedRows: 0 };
  }

  const delim = detectDelimiter(lines);
  const firstCells = splitRow(lines[0], delim);
  const headerMap = firstCells.length >= 2 ? detectCustomerHeaders(firstCells) : null;
  const dataLines = headerMap ? lines.slice(1) : lines;

  const items: Array<Omit<Customer, 'id' | 'active'>> = [];
  let skippedRows = 0;

  for (const line of dataLines) {
    const cells = splitRow(line, delim);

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
      if (!name || /^(name|customer|total|grand total)$/i.test(name)) {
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
        phone: headerMap.phone !== undefined ? cleanPhone(cells[headerMap.phone]) : '',
        milkType: headerMap.milkType !== undefined ? parseMilkType(cells[headerMap.milkType]) : 'buffalo',
        morningRegular,
        eveningRegular,
        lane: (headerMap.lane !== undefined ? (cells[headerMap.lane] || '').trim() : '') || 'Main Road',
        customRate: customRateVal && customRateVal >= 20 ? Math.round(customRateVal) : undefined,
        shedId: rowShed
      });
      continue;
    }

    // Case 3: Headerless smart row detection (handles S.No, missing phone, Buffalo/Cow in any column!)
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
        phone = cleanPhone(cell);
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
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return { items: [], detectedMode: 'smart', skippedRows: 0 };
  }

  const delim = detectDelimiter(lines);
  const firstCells = splitRow(lines[0], delim);
  const headerMap = firstCells.length >= 2 ? detectMedicineHeaders(firstCells) : null;
  const dataLines = headerMap ? lines.slice(1) : lines;

  const items: Array<Omit<Medicine, 'id' | 'updatedAt'>> = [];
  let skippedRows = 0;

  for (const line of dataLines) {
    const cells = splitRow(line, delim);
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

  // 1. Google Sheets "Publish to the web" URL: /spreadsheets/d/e/2PACX-.../pub...
  const pubMatch = trimmed.match(/^(https:\/\/docs\.google\.com\/spreadsheets\/d\/e\/[a-zA-Z0-9-_]+)/);
  if (pubMatch) {
    const gidMatch = trimmed.match(/[?#&]gid=(\d+)/);
    const gidPart = gidMatch ? `&gid=${gidMatch[1]}&single=true` : '';
    return `${pubMatch[1]}/pub?output=csv${gidPart}`;
  }

  // 2. Standard Google Sheets URL: /spreadsheets/d/{SHEET_ID}/...
  const idMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]{15,})/);
  if (idMatch) {
    const gidMatch = trimmed.match(/[?#&]gid=(\d+)/);
    const gidPart = gidMatch ? `&gid=${gidMatch[1]}` : '';
    return `https://docs.google.com/spreadsheets/d/${idMatch[1]}/gviz/tq?tqx=out:csv${gidPart}`;
  }

  // 3. Direct HTTPS CSV / TSV link
  if (/^https?:\/\/.+\.(?:csv|tsv)(?:\?.*)?$/i.test(trimmed)) {
    return trimmed;
  }

  return null;
}
