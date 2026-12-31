import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, FileSpreadsheet, Info } from 'lucide-react';
import type { Customer, Medicine, MedicineForm, MilkType, ShedId } from '../types';
import { ModalSheet } from './ModalSheet';
import { UnderlineTabs } from './UIPrimitives';

export type ImportEntityKind = 'customers' | 'medicines';

interface PasteImportSheetProps {
  open: boolean;
  kind: ImportEntityKind;
  sheetUrl?: string;
  lastSync?: string;
  onSaveSheetUrl?: (url: string) => void;
  onClose: () => void;
  onImportCustomers?: (items: Array<Omit<Customer, 'id' | 'active'>>, mode: 'add' | 'update') => void;
  onImportMedicines?: (items: Array<Omit<Medicine, 'id' | 'updatedAt'>>, mode: 'add' | 'update') => void;
}

const CUSTOMER_TEMPLATE_TSV =
  'Name\tPhone\tMilkType\tMorningL\tEveningL\tLane\nRamesh Goud\t9848011111\tBuffalo\t1.0\t0.5\tGandhi Nagar\nSita Devi\t9848022222\tCow\t1.0\t0\tTemple Street';

const MEDICINE_TEMPLATE_TSV =
  'Medicine\tForm\tCause\tUsage\tAdultDose\tCalfDose\tNotes\nMelonex\tINJ_IM\tFever, pain & swelling\tDeep IM injection once daily 2-3 days\t15-20 ml IM\t3-5 ml IM\tGive after food\nAlbomar\tORAL_LIQUID\tDeworming (worms)\tOral drench early morning\t60-90 ml Oral\t1 ml / 4 kg\tDo not give in first 3m pregnancy';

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
  if (s === 'INJ_IM' || s.includes('IM') || s.includes('SC')) return 'INJ_IM';
  if (s === 'INJ_IV' || s.includes('IV')) return 'INJ_IV';
  if (s === 'ORAL_LIQUID' || s.includes('ORAL') || s.includes('LIQUID') || s.includes('SYRUP') || s.includes('DRENCH')) {
    return 'ORAL_LIQUID';
  }
  if (s === 'BOLUS' || s.includes('TAB') || s.includes('PILL')) return 'BOLUS';
  if (s === 'TOPICAL' || s.includes('SPRAY') || s.includes('OINT') || s.includes('CREAM')) return 'TOPICAL';
  return 'OTHER';
}

function parseMilkType(raw: string | undefined): MilkType {
  if (!raw) return 'buffalo';
  const s = raw.toLowerCase().trim();
  if (s === 'c' || s.startsWith('cow')) return 'cow';
  return 'buffalo';
}

function parseNumberOr(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const n = parseFloat(raw.replace(/[^\d.]/g, ''));
  return Number.isFinite(n) && n >= 0 ? +n.toFixed(1) : fallback;
}

export const PasteImportSheet: React.FC<PasteImportSheetProps> = ({
  open,
  kind,
  sheetUrl = '',
  lastSync = '',
  onSaveSheetUrl,
  onClose,
  onImportCustomers,
  onImportMedicines
}) => {
  const [activeKind, setActiveKind] = useState<ImportEntityKind>(kind);
  const [urlInput, setUrlInput] = useState(sheetUrl);
  const [rawText, setRawText] = useState('');
  const [mode, setMode] = useState<'update' | 'add'>('update');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (open) {
      setActiveKind(kind);
      setUrlInput(sheetUrl);
    }
  }, [open, kind, sheetUrl]);

  const parsedCustomers = useMemo(() => {
    if (activeKind !== 'customers' || !rawText.trim()) return [];
    const lines = rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return [];
    const delim = detectDelimiter(lines);
    const firstCells = splitRow(lines[0], delim).map((c) => c.toLowerCase());
    const hasHeader =
      firstCells.some((c) => c.includes('name') || c.includes('customer')) &&
      firstCells.some((c) => c.includes('phone') || c.includes('milk') || c.includes('morning') || c.includes('whatsapp'));
    const dataLines = hasHeader ? lines.slice(1) : lines;

    return dataLines
      .map((line): Omit<Customer, 'id' | 'active'> | null => {
        const cells = splitRow(line, delim);
        const name = (cells[0] || '').trim();
        if (!name) return null;
        const col1 = (cells[1] || '').trim();
        const col1IsMilk = /^(b|c|buffalo|cow)$/i.test(col1);
        const rowShed: ShedId = 'shed1';
        if (col1IsMilk) {
          return {
            name,
            milkType: parseMilkType(col1),
            morningRegular: parseNumberOr(cells[2], 1.0),
            eveningRegular: parseNumberOr(cells[3], 0),
            phone: (cells[4] || '').replace(/[^\d+]/g, ''),
            lane: (cells[5] || '').trim() || 'Main Road',
            shedId: rowShed
          };
        }
        return {
          name,
          phone: col1.replace(/[^\d+]/g, ''),
          milkType: parseMilkType(cells[2]),
          morningRegular: parseNumberOr(cells[3], 1.0),
          eveningRegular: parseNumberOr(cells[4], 0),
          lane: (cells[5] || '').trim() || (cells[6] || '').trim() || 'Main Road',
          shedId: rowShed
        };
      })
      .filter((x): x is Omit<Customer, 'id' | 'active'> => Boolean(x));
  }, [activeKind, rawText]);

  const parsedMedicines = useMemo(() => {
    if (activeKind !== 'medicines' || !rawText.trim()) return [];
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

    return dataLines
      .map((line): Omit<Medicine, 'id' | 'updatedAt'> | null => {
        const cells = splitRow(line, delim);
        const name = (cells[0] || '').trim();
        if (!name) return null;
        return {
          name,
          form: normalizeMedicineForm(cells[1] || 'OTHER'),
          cause: (cells[2] || '').trim() || 'General veterinary use',
          usage: (cells[3] || '').trim() || 'As advised by veterinarian',
          adultDose: (cells[4] || '').trim() || 'Check label',
          calfDose: (cells[5] || '').trim() || 'Check vet dose',
          notes: (cells[6] || '').trim() || undefined
        };
      })
      .filter((x): x is Omit<Medicine, 'id' | 'updatedAt'> => Boolean(x));
  }, [activeKind, rawText]);

  const validCount = activeKind === 'customers' ? parsedCustomers.length : parsedMedicines.length;

  const handleCopyTemplate = async () => {
    const tpl = activeKind === 'customers' ? CUSTOMER_TEMPLATE_TSV : MEDICINE_TEMPLATE_TSV;
    try {
      await navigator.clipboard.writeText(tpl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setRawText(tpl);
    }
  };

  const handleImport = () => {
    if (onSaveSheetUrl && urlInput.trim() !== sheetUrl) {
      onSaveSheetUrl(urlInput.trim());
    }
    if (activeKind === 'customers' && onImportCustomers && parsedCustomers.length > 0) {
      onImportCustomers(parsedCustomers, mode);
      setRawText('');
      onClose();
    } else if (activeKind === 'medicines' && onImportMedicines && parsedMedicines.length > 0) {
      onImportMedicines(parsedMedicines, mode);
      setRawText('');
      onClose();
    }
  };

  return (
    <ModalSheet
      open={open}
      onClose={onClose}
      title="Google Sheet Sync"
      subtitle="Copy rows from Google Sheets or Excel and paste below"
      headerLeft={
        <span
          className="w-10 h-10 rounded-[12px] flex items-center justify-center shrink-0"
          style={{ background: 'var(--emerald-wash)', color: 'var(--emerald)' }}
        >
          <FileSpreadsheet className="w-5 h-5" />
        </span>
      }
      footer={
        <button
          type="button"
          disabled={validCount === 0}
          onClick={handleImport}
          className="w-full h-11 rounded-[12px] text-[15px] font-semibold text-[#FFFDF9] disabled:opacity-40 press"
          style={{ background: 'var(--emerald)' }}
        >
          Sync {validCount || ''} {activeKind === 'customers' ? 'Customers' : 'Medicines'}
        </button>
      }
    >
      <div className="space-y-4">
        {onImportCustomers && onImportMedicines && (
          <UnderlineTabs
            items={[
              { id: 'customers', label: 'Customers' },
              { id: 'medicines', label: 'Medical List' }
            ]}
            activeId={activeKind}
            onChange={(next) => {
              setActiveKind(next);
              setRawText('');
            }}
          />
        )}

        {onSaveSheetUrl && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--ink-faint)]">
                Google Sheet Link (Optional)
              </label>
              {lastSync && <span className="text-[11px] text-[var(--ink-faint)]">Synced {lastSync}</span>}
            </div>
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              onBlur={() => onSaveSheetUrl(urlInput.trim())}
              placeholder="https://docs.google.com/spreadsheets/d/..."
              className="ms-input text-[13px]"
            />
          </div>
        )}

        <div className="s-card p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--ink)]">
              <Info className="w-4 h-4 text-[var(--emerald)]" />
              Expected Columns
            </span>
            <button
              type="button"
              onClick={handleCopyTemplate}
              className="h-8 px-3 rounded-full text-[12px] font-semibold inline-flex items-center gap-1 press"
              style={{ background: 'var(--gold-wash)', color: 'var(--gold-deep)' }}
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy Template'}
            </button>
          </div>
          <div className="text-[12px] font-mono text-[var(--ink-soft)] leading-relaxed break-words">
            {activeKind === 'customers'
              ? 'Name · Phone · Buffalo/Cow · MorningL · EveningL · Street'
              : 'Medicine · Form · Cause · Usage · AdultDose · CalfDose · Notes'}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="ms-well grid grid-cols-2 p-1 rounded-[12px] flex-1">
            <button
              type="button"
              onClick={() => setMode('update')}
              className="h-8 rounded-[9px] text-[12px] font-semibold"
              style={{
                background: mode === 'update' ? 'var(--porcelain)' : 'transparent',
                color: mode === 'update' ? 'var(--ink)' : 'var(--ink-soft)'
              }}
            >
              Add &amp; Update
            </button>
            <button
              type="button"
              onClick={() => setMode('add')}
              className="h-8 rounded-[9px] text-[12px] font-semibold"
              style={{
                background: mode === 'add' ? 'var(--porcelain)' : 'transparent',
                color: mode === 'add' ? 'var(--ink)' : 'var(--ink-soft)'
              }}
            >
              Add Only
            </button>
          </div>

          <button
            type="button"
            onClick={() =>
              setRawText(activeKind === 'customers' ? CUSTOMER_TEMPLATE_TSV : MEDICINE_TEMPLATE_TSV)
            }
            className="h-10 px-3.5 rounded-[12px] text-[12px] font-semibold press"
            style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)', color: 'var(--ink-soft)' }}
          >
            Load Sample
          </button>
        </div>

        <textarea
          rows={5}
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          placeholder="Paste rows copied from Google Sheets..."
          className="ms-input font-mono text-[12px] resize-none min-h-[120px]"
        />

        {validCount > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[12px] font-semibold">
              <span className="text-[var(--emerald)]">Ready to sync: {validCount} rows</span>
              <button
                type="button"
                onClick={() => setRawText('')}
                className="text-[var(--ink-faint)] underline"
              >
                Clear
              </button>
            </div>
            <div className="s-card max-h-40 overflow-y-auto divide-y divide-[var(--hairline)]">
              {activeKind === 'customers'
                ? parsedCustomers.slice(0, 12).map((c, idx) => (
                    <div key={idx} className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-[13px]">
                      <div className="min-w-0">
                        <div className="font-semibold text-[var(--ink)] truncate">{c.name}</div>
                        <div className="text-[12px] text-[var(--ink-soft)] truncate">
                          {c.phone || 'No phone'} · {c.lane}
                        </div>
                      </div>
                      <span className="text-[12px] font-semibold tabular shrink-0 text-[var(--emerald)]">
                        {c.morningRegular}M / {c.eveningRegular}E
                      </span>
                    </div>
                  ))
                : parsedMedicines.slice(0, 12).map((m, idx) => (
                    <div key={idx} className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-[13px]">
                      <div className="min-w-0">
                        <div className="font-semibold text-[var(--ink)] truncate">{m.name}</div>
                        <div className="text-[12px] text-[var(--ink-soft)] truncate">{m.cause}</div>
                      </div>
                      <span className="text-[12px] font-semibold shrink-0 text-[var(--gold-deep)]">
                        {m.adultDose}
                      </span>
                    </div>
                  ))}
            </div>
          </div>
        )}
      </div>
    </ModalSheet>
  );
};
