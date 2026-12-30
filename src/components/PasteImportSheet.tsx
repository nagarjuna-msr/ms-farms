import React, { useMemo, useState } from 'react';
import { Check, Copy, FileSpreadsheet, Info, X } from 'lucide-react';
import type { Customer, Medicine, MedicineForm, MilkType, ShedId } from '../types';

export type ImportEntityKind = 'customers' | 'medicines';

interface PasteImportSheetProps {
  open: boolean;
  kind: ImportEntityKind;
  defaultShedId?: ShedId;
  shedNames?: { shed1: string; shed2: string };
  onClose: () => void;
  onImportCustomers?: (items: Array<Omit<Customer, 'id' | 'active'>>, mode: 'add' | 'update') => void;
  onImportMedicines?: (items: Array<Omit<Medicine, 'id' | 'updatedAt'>>, mode: 'add' | 'update') => void;
}

const CUSTOMER_TEMPLATE_TSV =
  'Name\tPhone\tMilkType\tMorningL\tEveningL\tShed\tLane\nRamesh Goud\t9848011111\tBuffalo\t1.0\t0.5\tS1\tGandhi Nagar\nSita Devi\t9848022222\tCow\t1.0\t0\tS2\tTemple Street';

const MEDICINE_TEMPLATE_TSV =
  'Medicine\tForm\tCause\tUsage\tAdultDose\tCalfDose\tNotes\nMelonex\tINJ_IM\tFever, pain & swelling\tDeep IM injection once daily 2-3 days\t20 ml IM\t5 ml IM\tGive after food\nAlbomar\tORAL_LIQUID\tDeworming (worms)\tOral drench early morning\t60-90 ml Oral\t15-20 ml Oral\tRepeat 3m mother / 1m calf';

function detectDelimiter(lines: string[]): string {
  const sample = lines.slice(0, 5).join('\n');
  if (sample.includes('\t')) return '\t';
  if (sample.includes(';')) return ';';
  return ',';
}

function splitRow(line: string, delim: string): string[] {
  if (delim === '\t') {
    return line.split('\t').map((c) => c.trim().replace(/^"|"$/g, ''));
  }
  // Simple RFC-4180 aware split for comma/semicolon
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

function normalizeMedicineForm(raw: string): MedicineForm {
  const s = raw.trim().toUpperCase().replace(/[\s/-]+/g, '_');
  if (s === 'INJ_IM' || s.includes('IM')) return 'INJ_IM';
  if (s === 'INJ_IV' || s.includes('IV')) return 'INJ_IV';
  if (s === 'ORAL_LIQUID' || s.includes('ORAL') || s.includes('LIQUID') || s.includes('SYRUP') || s.includes('DRENCH')) {
    return 'ORAL_LIQUID';
  }
  if (s === 'BOLUS' || s.includes('TAB') || s.includes('PILL')) return 'BOLUS';
  if (s === 'TOPICAL' || s.includes('SPRAY') || s.includes('OINT') || s.includes('CREAM')) return 'TOPICAL';
  return 'OTHER';
}

function parseShed(raw: string | undefined, fallback: ShedId): ShedId {
  if (!raw) return fallback;
  const s = raw.toLowerCase().trim();
  if (s === '2' || s === 's2' || s === 'shed2' || s.includes('2')) return 'shed2';
  if (s === '1' || s === 's1' || s === 'shed1' || s.includes('1')) return 'shed1';
  return fallback;
}

function parseMilkType(raw: string | undefined): MilkType {
  if (!raw) return 'buffalo';
  const s = raw.toLowerCase().trim();
  if (s === 'c' || s.startsWith('cow') || s.includes('ఆవు')) return 'cow';
  return 'buffalo';
}

function parseNumberOr(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const n = parseFloat(raw.replace(/[^\d.]/g, ''));
  return Number.isFinite(n) && n >= 0 ? +n.toFixed(1) : fallback;
}

interface ParsedCustomerRow {
  valid: boolean;
  reason?: string;
  item?: Omit<Customer, 'id' | 'active'>;
}

interface ParsedMedicineRow {
  valid: boolean;
  reason?: string;
  item?: Omit<Medicine, 'id' | 'updatedAt'>;
}

export const PasteImportSheet: React.FC<PasteImportSheetProps> = ({
  open,
  kind,
  defaultShedId = 'shed1',
  shedNames = { shed1: 'MS Farms 1', shed2: 'MS Farms 2' },
  onClose,
  onImportCustomers,
  onImportMedicines
}) => {
  const [rawText, setRawText] = useState('');
  const [mode, setMode] = useState<'update' | 'add'>('update');
  const [shedId, setShedId] = useState<ShedId>(defaultShedId);
  const [copied, setCopied] = useState(false);

  const parsedCustomers = useMemo<ParsedCustomerRow[]>(() => {
    if (kind !== 'customers' || !rawText.trim()) return [];
    const lines = rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return [];
    const delim = detectDelimiter(lines);

    // Detect & skip header row
    const firstCells = splitRow(lines[0], delim).map((c) => c.toLowerCase());
    const hasHeader =
      firstCells.some((c) => c.includes('name') || c.includes('customer')) &&
      firstCells.some((c) => c.includes('phone') || c.includes('milk') || c.includes('morning') || c.includes('whatsapp'));
    const dataLines = hasHeader ? lines.slice(1) : lines;

    return dataLines.map((line) => {
      const cells = splitRow(line, delim);
      const name = (cells[0] || '').trim();
      if (!name) return { valid: false, reason: 'Missing customer name' };

      // Support both new Google Sheets column order:
      // [Name, Phone, MilkType, MorningL, EveningL, Shed, Lane]
      // AND legacy shorthand:
      // [Name, B/C, MorningL, EveningL, Phone, Lane]
      const col1 = (cells[1] || '').trim();
      const col1LooksLikeMilk = /^(b|c|buffalo|cow)$/i.test(col1);

      let phone = '';
      let milkType: MilkType = 'buffalo';
      let morningRegular = 1.0;
      let eveningRegular = 0.5;
      let rowShed: ShedId = shedId;
      let lane = 'Main Street';

      if (col1LooksLikeMilk) {
        milkType = parseMilkType(col1);
        morningRegular = parseNumberOr(cells[2], 1.0);
        eveningRegular = parseNumberOr(cells[3], 0);
        phone = (cells[4] || '').replace(/[^\d+]/g, '');
        lane = (cells[5] || '').trim() || 'Main Street';
        rowShed = parseShed(cells[6], shedId);
      } else {
        phone = col1.replace(/[^\d+]/g, '');
        milkType = parseMilkType(cells[2]);
        morningRegular = parseNumberOr(cells[3], 1.0);
        eveningRegular = parseNumberOr(cells[4], 0);
        rowShed = parseShed(cells[5], shedId);
        lane = (cells[6] || '').trim() || 'Main Street';
      }

      return {
        valid: true,
        item: {
          name,
          phone,
          milkType,
          morningRegular,
          eveningRegular,
          shedId: rowShed,
          lane
        }
      };
    });
  }, [kind, rawText, shedId]);

  const parsedMedicines = useMemo<ParsedMedicineRow[]>(() => {
    if (kind !== 'medicines' || !rawText.trim()) return [];
    const lines = rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return [];
    const delim = detectDelimiter(lines);

    const firstCells = splitRow(lines[0], delim).map((c) => c.toLowerCase());
    const hasHeader =
      firstCells.some((c) => c.includes('medicine') || c.includes('drug') || c.includes('name')) &&
      firstCells.some((c) => c.includes('cause') || c.includes('dose') || c.includes('form') || c.includes('use'));
    const dataLines = hasHeader ? lines.slice(1) : lines;

    return dataLines.map((line) => {
      const cells = splitRow(line, delim);
      const name = (cells[0] || '').trim();
      if (!name) return { valid: false, reason: 'Missing medicine name' };

      const form = normalizeMedicineForm(cells[1] || 'OTHER');
      const cause = (cells[2] || '').trim() || 'General veterinary use';
      const usage = (cells[3] || '').trim() || 'As advised by veterinarian';
      const adultDose = (cells[4] || '').trim() || 'Check label';
      const calfDose = (cells[5] || '').trim() || 'Check vet dose';
      const notes = (cells[6] || '').trim() || undefined;

      return {
        valid: true,
        item: { name, form, cause, usage, adultDose, calfDose, notes }
      };
    });
  }, [kind, rawText]);

  if (!open) return null;

  const validCustomers = parsedCustomers.filter((r) => r.valid && r.item).map((r) => r.item!);
  const validMedicines = parsedMedicines.filter((r) => r.valid && r.item).map((r) => r.item!);
  const validCount = kind === 'customers' ? validCustomers.length : validMedicines.length;
  const totalCount = kind === 'customers' ? parsedCustomers.length : parsedMedicines.length;

  const handleCopyTemplate = async () => {
    const tpl = kind === 'customers' ? CUSTOMER_TEMPLATE_TSV : MEDICINE_TEMPLATE_TSV;
    try {
      await navigator.clipboard.writeText(tpl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setRawText(tpl);
    }
  };

  const handleImport = () => {
    if (kind === 'customers' && onImportCustomers && validCustomers.length > 0) {
      onImportCustomers(validCustomers, mode);
      setRawText('');
      onClose();
    } else if (kind === 'medicines' && onImportMedicines && validMedicines.length > 0) {
      onImportMedicines(validMedicines, mode);
      setRawText('');
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      style={{ background: 'rgba(30,42,33,0.48)', backdropFilter: 'blur(4px)' }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[88vh] flex flex-col rounded-t-[28px] sm:rounded-[28px] overflow-hidden"
        style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 pt-5 pb-3 flex items-center justify-between border-b border-[var(--hairline)]">
          <div className="flex items-center gap-2.5">
            <span
              className="w-8 h-8 rounded-xl flex items-center justify-center"
              style={{ background: 'var(--emerald-wash)', color: 'var(--emerald)' }}
            >
              <FileSpreadsheet className="w-4 h-4" />
            </span>
            <div>
              <h3 className="font-serif-display text-base font-bold leading-tight text-[var(--ink)]">
                {kind === 'customers' ? 'Import Customers from Sheets' : 'Import Medicine List from Sheets'}
              </h3>
              <div className="text-[11px] text-[var(--ink-soft)]">
                Copy rows in Google Sheets / Excel &amp; paste below
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center"
            style={{ background: 'var(--canvas-deep)', color: 'var(--ink-soft)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 overflow-y-auto space-y-3">
          {/* Template & Column Hint */}
          <div
            className="rounded-2xl p-3 space-y-2"
            style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--ink)]">
                <Info className="w-3.5 h-3.5 text-[var(--emerald)]" />
                Expected Columns (Tab or Comma separated)
              </div>
              <button
                type="button"
                onClick={handleCopyTemplate}
                className="px-2.5 py-1 rounded-full text-[10px] font-bold inline-flex items-center gap-1 transition-transform active:scale-95"
                style={{ background: 'var(--gold-wash)', color: 'var(--gold-deep)' }}
              >
                {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {copied ? 'Copied!' : 'Copy Sheet Template'}
              </button>
            </div>
            <div className="text-[11px] font-mono text-[var(--ink-soft)] leading-relaxed break-words">
              {kind === 'customers'
                ? 'Name | Phone | MilkType (Buffalo/Cow) | MorningL | EveningL | Shed (S1/S2) | Lane'
                : 'Medicine | Form (INJ_IM / ORAL_LIQUID / BOLUS) | Cause | Usage | AdultDose | CalfDose | Notes'}
            </div>
          </div>

          {/* Options Row */}
          <div className="grid grid-cols-2 gap-2">
            <div className="ms-well grid grid-cols-2 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setMode('update')}
                className="py-1.5 rounded-lg text-[11px] font-bold transition-all"
                style={{
                  background: mode === 'update' ? 'var(--porcelain)' : 'transparent',
                  color: mode === 'update' ? 'var(--ink)' : 'var(--ink-soft)',
                  boxShadow: mode === 'update' ? '0 1px 2px rgba(60,46,20,0.12)' : 'none'
                }}
              >
                Add &amp; Update
              </button>
              <button
                type="button"
                onClick={() => setMode('add')}
                className="py-1.5 rounded-lg text-[11px] font-bold transition-all"
                style={{
                  background: mode === 'add' ? 'var(--porcelain)' : 'transparent',
                  color: mode === 'add' ? 'var(--ink)' : 'var(--ink-soft)',
                  boxShadow: mode === 'add' ? '0 1px 2px rgba(60,46,20,0.12)' : 'none'
                }}
              >
                Add New Only
              </button>
            </div>

            {kind === 'customers' ? (
              <select
                value={shedId}
                onChange={(e) => setShedId(e.target.value as ShedId)}
                className="px-3 py-1.5 rounded-xl text-[11px] font-bold outline-none"
                style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
              >
                <option value="shed1">Default: {shedNames.shed1}</option>
                <option value="shed2">Default: {shedNames.shed2}</option>
              </select>
            ) : (
              <button
                type="button"
                onClick={() => setRawText(MEDICINE_TEMPLATE_TSV)}
                className="px-3 py-1.5 rounded-xl text-[11px] font-bold text-[var(--ink-soft)]"
                style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
              >
                Load Sample Rows
              </button>
            )}
          </div>

          {/* Paste Box */}
          <textarea
            rows={5}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder={
              kind === 'customers'
                ? 'Paste rows from Google Sheets here...\nExample:\nRamesh Goud\t9848011111\tBuffalo\t1.0\t0.5\tS1\tGandhi Nagar'
                : 'Paste rows from Google Sheets here...\nExample:\nMelonex\tINJ_IM\tFever & Pain\tDeep IM once daily\t20 ml IM\t5 ml IM\tAfter food'
            }
            className="w-full p-3 rounded-2xl text-xs font-mono outline-none resize-none"
            style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)' }}
          />

          {/* Live Preview Table */}
          {totalCount > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span className="text-[var(--emerald)]">
                  Preview: {validCount} ready {totalCount > validCount ? `(${totalCount - validCount} skipped)` : ''}
                </span>
                <button
                  type="button"
                  onClick={() => setRawText('')}
                  className="text-[var(--ink-faint)] underline"
                >
                  Clear
                </button>
              </div>
              <div
                className="max-h-40 overflow-y-auto rounded-2xl divide-y"
                style={{
                  background: 'var(--porcelain)',
                  border: '1px solid var(--hairline)',
                  borderColor: 'var(--hairline)'
                }}
              >
                {kind === 'customers'
                  ? validCustomers.slice(0, 12).map((c, idx) => (
                      <div key={idx} className="px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
                        <div className="min-w-0">
                          <div className="font-bold text-[var(--ink)] truncate">{c.name}</div>
                          <div className="text-[10px] text-[var(--ink-soft)] truncate">
                            {c.phone || 'No phone'} · {c.lane} · {c.shedId === 'shed1' ? 'S1' : 'S2'}
                          </div>
                        </div>
                        <span className="font-bold tabular shrink-0 text-[var(--emerald)]">
                          {c.milkType === 'buffalo' ? 'B' : 'C'} · {c.morningRegular}M/{c.eveningRegular}E
                        </span>
                      </div>
                    ))
                  : validMedicines.slice(0, 12).map((m, idx) => (
                      <div key={idx} className="px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
                        <div className="min-w-0">
                          <div className="font-bold text-[var(--ink)] truncate">{m.name}</div>
                          <div className="text-[10px] text-[var(--ink-soft)] truncate">{m.cause}</div>
                        </div>
                        <span className="font-bold shrink-0 text-[var(--gold-deep)] text-[10px]">
                          {m.adultDose}
                        </span>
                      </div>
                    ))}
                {validCount > 12 && (
                  <div className="px-3 py-1.5 text-center text-[10px] font-semibold text-[var(--ink-faint)]">
                    + {validCount - 12} more rows ready to import
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-[var(--hairline)]">
          <button
            type="button"
            disabled={validCount === 0}
            onClick={handleImport}
            className="w-full py-3 rounded-2xl text-xs font-bold text-[#FFFDF9] disabled:opacity-40 transition-transform active:scale-[0.98]"
            style={{ background: 'var(--emerald)' }}
          >
            Import {validCount || ''} {kind === 'customers' ? 'Customers' : 'Medicines'} ✓
          </button>
        </div>
      </div>
    </div>
  );
};
