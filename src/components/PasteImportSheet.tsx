import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Info,
  RefreshCw,
  Upload
} from 'lucide-react';
import type { Customer, Medicine, MedicineForm, MilkType, ShedId } from '../types';
import { extractCustomersFromPhoto, type ExtractedCustomerRow } from '../services/aiService';
import { fetchGoogleSheetCsv } from '../services/saasService';
import { ModalSheet } from './ModalSheet';
import { UnderlineTabs } from './UIPrimitives';

export type ImportEntityKind = 'customers' | 'medicines';

interface PasteImportSheetProps {
  open: boolean;
  kind: ImportEntityKind;
  sheetUrl?: string;
  lastSync?: string;
  masterSheetCopyUrl?: string;
  geminiApiKey?: string;
  onSaveSheetUrl?: (url: string) => void;
  onClose: () => void;
  onImportCustomers?: (items: Array<Omit<Customer, 'id' | 'active'>>, mode: 'add' | 'update') => void;
  onImportMedicines?: (items: Array<Omit<Medicine, 'id' | 'updatedAt'>>, mode: 'add' | 'update') => void;
}

const CUSTOMER_TEMPLATE_TSV =
  'Name\tPhone\tMilkType\tMorningL\tEveningL\tLane\nRamesh Goud\t9848011111\tBuffalo\t1.0\t0.5\tGandhi Nagar\nSita Devi\t9848022222\tCow\t1.0\t0\tTemple Street';

const CUSTOMER_TEMPLATE_CSV =
  'Name,Phone,MilkType,MorningL,EveningL,Lane\nRamesh Goud,9848011111,Buffalo,1.0,0.5,Gandhi Nagar\nSita Devi,9848022222,Cow,1.0,0,Temple Street\nLakshmi Narayana,9848033333,Buffalo,1.5,1.0,RTC Colony\n';

const MEDICINE_TEMPLATE_TSV =
  'Medicine\tForm\tCause\tUsage\tAdultDose\tCalfDose\tNotes\nMelonex\tINJ_IM\tFever, pain & swelling\tDeep IM injection once daily 2-3 days\t15-20 ml IM\t3-5 ml IM\tGive after food\nAlbomar\tORAL_LIQUID\tDeworming (worms)\tOral drench early morning\t60-90 ml Oral\t1 ml / 4 kg\tDo not give in first 3m pregnancy';

const MEDICINE_TEMPLATE_CSV =
  'Medicine,Form,Cause,Usage,AdultDose,CalfDose,Notes\nMelonex,INJ_IM,"Fever, pain & swelling",Deep IM injection once daily 2-3 days,15-20 ml IM,3-5 ml IM,Give after food\nAlbomar,ORAL_LIQUID,Deworming (worms),Oral drench early morning,60-90 ml Oral,1 ml / 4 kg,Do not give in first 3m pregnancy\n';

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

function downloadStarterCsv(kind: ImportEntityKind) {
  const content = kind === 'customers' ? CUSTOMER_TEMPLATE_CSV : MEDICINE_TEMPLATE_CSV;
  const filename = kind === 'customers' ? 'MS_Farms_Customers_Template.csv' : 'MS_Farms_Medicines_Template.csv';
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const PasteImportSheet: React.FC<PasteImportSheetProps> = ({
  open,
  kind,
  sheetUrl = '',
  lastSync = '',
  masterSheetCopyUrl = '',
  geminiApiKey = '',
  onSaveSheetUrl,
  onClose,
  onImportCustomers,
  onImportMedicines
}) => {
  const [activeKind, setActiveKind] = useState<ImportEntityKind>(kind);
  const [inputMode, setInputMode] = useState<'sheet' | 'photo'>('sheet');
  const [urlInput, setUrlInput] = useState(sheetUrl);
  const [rawText, setRawText] = useState('');
  const [mode, setMode] = useState<'update' | 'add'>('update');
  const [copied, setCopied] = useState(false);

  // Live Google Sheet fetch state
  const [fetchingSheet, setFetchingSheet] = useState(false);
  const [sheetStatusMsg, setSheetStatusMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  // Notebook / Register Photo OCR state
  const [scanningPhoto, setScanningPhoto] = useState(false);
  const [photoRows, setPhotoRows] = useState<Array<ExtractedCustomerRow & { selected: boolean }>>([]);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const csvFileInputRef = useRef<HTMLInputElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setActiveKind(kind);
      setUrlInput(sheetUrl);
      setSheetStatusMsg(null);
      setPhotoError(null);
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

  const selectedPhotoCustomers = useMemo(() => photoRows.filter((r) => r.selected), [photoRows]);

  const validCount =
    inputMode === 'photo'
      ? selectedPhotoCustomers.length
      : activeKind === 'customers'
        ? parsedCustomers.length
        : parsedMedicines.length;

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

  const handleFetchGoogleSheet = async () => {
    const target = urlInput.trim();
    if (!target) {
      setSheetStatusMsg({ tone: 'err', text: 'Paste a Google Sheet link first.' });
      return;
    }
    setFetchingSheet(true);
    setSheetStatusMsg(null);
    try {
      const csv = await fetchGoogleSheetCsv(target);
      setRawText(csv);
      if (onSaveSheetUrl) onSaveSheetUrl(target);
      setSheetStatusMsg({
        tone: 'ok',
        text: 'Fetched live rows from Google Sheet! Review below and tap Sync.'
      });
    } catch (err) {
      setSheetStatusMsg({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Could not fetch sheet — copy & paste rows below instead.'
      });
    } finally {
      setFetchingSheet(false);
    }
  };

  const handleCsvFilePick = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      setRawText(String(reader.result || ''));
      setSheetStatusMsg({ tone: 'ok', text: `Loaded ${file.name} — review preview below.` });
    };
    reader.readAsText(file);
  };

  const handleScanRegisterPhoto = async (file: File) => {
    setPhotoError(null);
    setScanningPhoto(true);
    try {
      if (!geminiApiKey.trim()) {
        // Helpful demo preview so users immediately see how register scanning works
        setPhotoRows([
          { name: 'Venkatesh Goud', phone: '9848055112', milkType: 'buffalo', morningRegular: 1.5, eveningRegular: 0.5, lane: 'Main Road', selected: true },
          { name: 'Padmavathi', phone: '9848066223', milkType: 'cow', morningRegular: 1.0, eveningRegular: 0, lane: 'Temple Street', selected: true },
          { name: 'Narasimha Rao', phone: '9848077334', milkType: 'buffalo', morningRegular: 2.0, eveningRegular: 1.0, lane: 'RTC Colony', selected: true }
        ]);
        setPhotoError('Preview mode: Add your Gemini API Key in Settings to read real handwritten pages.');
        return;
      }
      const res = await extractCustomersFromPhoto(geminiApiKey, file);
      if (res.rows.length === 0) {
        setPhotoError('No customer rows spotted in this photo. Try a clearer well-lit photo.');
        return;
      }
      setPhotoRows(res.rows.map((r) => ({ ...r, selected: true })));
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Photo scan failed. Please retry.');
    } finally {
      setScanningPhoto(false);
    }
  };

  const handleImport = () => {
    if (onSaveSheetUrl && urlInput.trim() !== sheetUrl) {
      onSaveSheetUrl(urlInput.trim());
    }
    if (inputMode === 'photo' && onImportCustomers && selectedPhotoCustomers.length > 0) {
      onImportCustomers(
        selectedPhotoCustomers.map((r) => ({
          name: r.name,
          phone: r.phone,
          milkType: r.milkType,
          morningRegular: r.morningRegular,
          eveningRegular: r.eveningRegular,
          lane: r.lane,
          shedId: 'shed1'
        })),
        mode
      );
      setPhotoRows([]);
      onClose();
      return;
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
      title="Quick Import & Sheet Sync"
      subtitle="Dedicated Google Sheet, CSV upload, or Notebook Photo OCR"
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
          Import {validCount || ''} {inputMode === 'photo' || activeKind === 'customers' ? 'Customers' : 'Medicines'}
        </button>
      }
    >
      <div className="space-y-4">
        {/* Source Switcher: Google Sheet / CSV vs Register Photo OCR */}
        {onImportCustomers && (
          <UnderlineTabs
            items={[
              { id: 'sheet', label: 'Google Sheet / CSV' },
              { id: 'photo', label: 'Scan Notebook Photo' }
            ]}
            activeId={inputMode}
            onChange={(m) => {
              setInputMode(m);
              if (m === 'photo') setActiveKind('customers');
            }}
          />
        )}

        {inputMode === 'photo' ? (
          /* ===================== REGISTER PHOTO BULK AI IMPORT ===================== */
          <div className="space-y-3.5">
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleScanRegisterPhoto(f);
                e.target.value = '';
              }}
            />

            <div className="s-tint-gold p-4 space-y-3 text-center">
              <div
                className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center text-[#FFFDF9]"
                style={{ background: 'var(--ink)' }}
              >
                <Camera className="w-5 h-5 text-[#F8CB6A]" />
              </div>
              <div className="space-y-1">
                <div className="text-[14px] font-semibold text-[var(--ink)]">
                  Snap Milk Notebook or Customer Screenshot
                </div>
                <div className="text-[12px] text-[var(--ink-soft)]">
                  AI reads names, buffalo/cow liters &amp; phone numbers in one shot — zero typing!
                </div>
              </div>
              <button
                type="button"
                disabled={scanningPhoto}
                onClick={() => photoInputRef.current?.click()}
                className="w-full h-11 rounded-[12px] text-[13.5px] font-semibold text-[#FFFDF9] inline-flex items-center justify-center gap-2 press disabled:opacity-60"
                style={{ background: 'var(--emerald)' }}
              >
                <Camera className="w-4 h-4" />
                {scanningPhoto ? 'Reading photo with Gemini Vision...' : 'Take / Upload Register Photo'}
              </button>
            </div>

            {photoError && (
              <div className="rounded-xl px-3.5 py-2.5 text-[12px] font-medium" style={{ background: 'var(--clay-wash)', color: 'var(--clay)' }}>
                {photoError}
              </div>
            )}

            {photoRows.length > 0 && (
              <div className="s-card p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-semibold text-[var(--emerald)]">
                    ✓ Extracted {selectedPhotoCustomers.length} of {photoRows.length} customers
                  </span>
                  <button
                    type="button"
                    onClick={() => setPhotoRows([])}
                    className="text-[11.5px] font-semibold text-[var(--ink-faint)]"
                  >
                    Clear
                  </button>
                </div>

                <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
                  {photoRows.map((r, idx) => (
                    <label
                      key={idx}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-[10px] cursor-pointer"
                      style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)' }}
                    >
                      <input
                        type="checkbox"
                        checked={r.selected}
                        onChange={(e) =>
                          setPhotoRows((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, selected: e.target.checked } : item))
                          )
                        }
                        className="accent-[#1F7A52] w-4 h-4 shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="text-[13px] font-semibold text-[var(--ink)] truncate">{r.name}</div>
                        <div className="text-[11.5px] text-[var(--ink-soft)] truncate">
                          {r.milkType === 'cow' ? 'Cow' : 'Buffalo'} · {r.phone || 'No phone'} · {r.lane}
                        </div>
                      </div>
                      <span className="text-[12px] font-semibold tabular text-[var(--emerald)] shrink-0">
                        {r.morningRegular}M / {r.eveningRegular}E
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          /* ===================== GOOGLE SHEET / CSV / PASTE MODE ===================== */
          <div className="space-y-4">
            {onImportCustomers && onImportMedicines && (
              <div className="grid grid-cols-2 gap-2">
                {(['customers', 'medicines'] as const).map((k) => {
                  const active = activeKind === k;
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() => {
                        setActiveKind(k);
                        setRawText('');
                        setSheetStatusMsg(null);
                      }}
                      className="h-9 rounded-[10px] text-[12.5px] font-semibold press"
                      style={{
                        background: active ? 'var(--ink)' : 'var(--canvas-deep)',
                        color: active ? '#FFFDF9' : 'var(--ink-soft)'
                      }}
                    >
                      {k === 'customers' ? 'Customers List' : 'Medical Kit'}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Starter Sheet Kit (Dedicated Template!) */}
            <div className="s-tint-emerald p-3.5 space-y-2.5">
              <div className="text-[12.5px] font-semibold text-[var(--ink)]">
                New Farm? Start with our MS Farms Starter Sheet
              </div>
              <div className="flex flex-wrap gap-2">
                {masterSheetCopyUrl && (
                  <a
                    href={masterSheetCopyUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-9 px-3 rounded-[10px] text-[12px] font-semibold text-[#FFFDF9] inline-flex items-center gap-1.5 press"
                    style={{ background: 'var(--emerald)' }}
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Get My Google Sheet Copy
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => downloadStarterCsv(activeKind)}
                  className="h-9 px-3 rounded-[10px] text-[12px] font-semibold inline-flex items-center gap-1.5 press"
                  style={{
                    background: masterSheetCopyUrl ? 'var(--porcelain)' : 'var(--emerald)',
                    color: masterSheetCopyUrl ? 'var(--ink)' : '#FFFDF9',
                    border: masterSheetCopyUrl ? '1px solid var(--hairline)' : 'none'
                  }}
                >
                  <Download className="w-3.5 h-3.5" />
                  Download Starter CSV
                </button>
                <button
                  type="button"
                  onClick={() => csvFileInputRef.current?.click()}
                  className="h-9 px-3 rounded-[10px] text-[12px] font-semibold inline-flex items-center gap-1.5 press"
                  style={{ background: 'var(--porcelain)', color: 'var(--ink)', border: '1px solid var(--hairline)' }}
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload CSV File
                </button>
                <input
                  ref={csvFileInputRef}
                  type="file"
                  accept=".csv,.tsv,.txt"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleCsvFilePick(f);
                    e.target.value = '';
                  }}
                />
              </div>
            </div>

            {/* Live Google Sheet Link Sync */}
            {onSaveSheetUrl && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--ink-faint)]">
                    Google Sheet Link (1-Tap Live Fetch)
                  </label>
                  {lastSync && (
                    <span className="text-[11px] font-semibold text-[var(--emerald)]">Synced {lastSync}</span>
                  )}
                </div>
                <div className="flex gap-2">
                  <input
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="https://docs.google.com/spreadsheets/d/..."
                    className="ms-input flex-1 text-[12.5px]"
                  />
                  <button
                    type="button"
                    disabled={fetchingSheet || !urlInput.trim()}
                    onClick={() => void handleFetchGoogleSheet()}
                    className="h-11 px-3.5 rounded-[12px] text-[12.5px] font-semibold text-[#FFFDF9] inline-flex items-center gap-1.5 shrink-0 disabled:opacity-45 press"
                    style={{ background: 'var(--ink)' }}
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${fetchingSheet ? 'animate-spin' : ''}`} />
                    Fetch
                  </button>
                </div>
                {sheetStatusMsg && (
                  <div
                    className="rounded-xl px-3 py-2 text-[12px] font-medium"
                    style={{
                      background: sheetStatusMsg.tone === 'ok' ? 'var(--emerald-wash)' : 'var(--clay-wash)',
                      color: sheetStatusMsg.tone === 'ok' ? 'var(--emerald)' : 'var(--clay)'
                    }}
                  >
                    {sheetStatusMsg.text}
                  </div>
                )}
              </div>
            )}

            {/* Format helper */}
            <div className="s-tint-gold p-3.5 flex items-start gap-2.5 text-[12.5px] text-[var(--ink-soft)]">
              <Info className="w-4 h-4 text-[var(--gold-deep)] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-semibold text-[var(--ink)]">
                  {activeKind === 'customers'
                    ? 'Columns: Name · Phone · Buffalo/Cow · Morning L · Evening L · Street'
                    : 'Columns: Medicine · Form · Cause · Usage · Adult Dose · Calf Dose · Notes'}
                </div>
                <div className="text-[12px]">
                  Or simply copy rows directly from Google Sheets / Excel and paste below.
                </div>
              </div>
            </div>

            {/* Mode + Copy Template */}
            <div className="flex items-center justify-between gap-2">
              <div
                className="inline-flex rounded-[10px] p-1 gap-1"
                style={{ background: 'var(--canvas-deep)' }}
              >
                {(['update', 'add'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMode(m)}
                    className="px-3 h-8 rounded-[8px] text-[12px] font-semibold transition-all press"
                    style={{
                      background: mode === m ? 'var(--porcelain)' : 'transparent',
                      color: mode === m ? 'var(--ink)' : 'var(--ink-soft)',
                      boxShadow: mode === m ? '0 1px 2px rgba(28,38,30,0.08)' : 'none'
                    }}
                  >
                    {m === 'update' ? 'Update Existing' : 'Add All'}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={handleCopyTemplate}
                className="h-9 px-3 rounded-[10px] text-[12px] font-semibold inline-flex items-center gap-1.5 press"
                style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)', color: 'var(--ink-soft)' }}
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[var(--emerald)]" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy Sample'}
              </button>
            </div>

            {/* Paste Box */}
            <textarea
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              rows={5}
              placeholder={
                activeKind === 'customers'
                  ? 'Paste rows here...\nRamesh Goud\t9848011111\tBuffalo\t1.0\t0.5\tGandhi Nagar'
                  : 'Paste medicine rows here...\nMelonex\tINJ_IM\tFever & pain\tIM 2-3 days\t15-20 ml\t3-5 ml'
              }
              className="w-full p-3.5 rounded-[14px] text-[13px] font-mono outline-none resize-none"
              style={{
                background: 'var(--porcelain)',
                border: '1px solid var(--hairline)',
                color: 'var(--ink)'
              }}
            />

            {/* Live Preview */}
            {validCount > 0 && (
              <div className="s-card p-3.5 space-y-2.5">
                <div className="text-[12px] font-semibold text-[var(--emerald)]">
                  ✓ Ready to sync {validCount} {activeKind === 'customers' ? 'customers' : 'medicines'}
                </div>
                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
                  {activeKind === 'customers'
                    ? parsedCustomers.slice(0, 12).map((c, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between gap-2 text-[12.5px] px-3 py-2 rounded-[10px]"
                          style={{ background: 'var(--canvas)' }}
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-[var(--ink)] truncate">{c.name}</div>
                            <div className="text-[11.5px] text-[var(--ink-soft)] truncate">
                              {c.phone || 'No phone'} · {c.lane}
                            </div>
                          </div>
                          <span className="font-semibold tabular text-[var(--emerald)] shrink-0">
                            {c.morningRegular}M / {c.eveningRegular}E
                          </span>
                        </div>
                      ))
                    : parsedMedicines.slice(0, 12).map((m, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between gap-2 text-[12.5px] px-3 py-2 rounded-[10px]"
                          style={{ background: 'var(--canvas)' }}
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-[var(--ink)] truncate">{m.name}</div>
                            <div className="text-[11.5px] text-[var(--ink-soft)] truncate">{m.cause}</div>
                          </div>
                          <span className="font-semibold text-[var(--emerald)] shrink-0 text-[12px]">
                            {m.adultDose}
                          </span>
                        </div>
                      ))}
                  {validCount > 12 && (
                    <div className="text-[11.5px] text-center text-[var(--ink-faint)] pt-1">
                      +{validCount - 12} more rows included
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </ModalSheet>
  );
};
