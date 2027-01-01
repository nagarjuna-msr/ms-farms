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
  Sparkles,
  Upload,
  X
} from 'lucide-react';
import type { Customer, Medicine } from '../types';
import { extractCustomersFromPhoto, type ExtractedCustomerRow } from '../services/aiService';
import { fetchGoogleSheetCsv } from '../services/saasService';
import { parseCustomersTable, parseMedicinesTable, resolveGoogleSheetCsvUrl } from '../utils/sheetParser';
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
  const [excludedIndices, setExcludedIndices] = useState<Set<number>>(new Set());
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
      setExcludedIndices(new Set());
    }
  }, [open, kind, sheetUrl]);

  const parsedCustomersRes = useMemo(() => {
    if (activeKind !== 'customers' || !rawText.trim()) {
      return { items: [], detectedMode: 'smart' as const, skippedRows: 0 };
    }
    return parseCustomersTable(rawText);
  }, [activeKind, rawText]);

  const parsedMedicinesRes = useMemo(() => {
    if (activeKind !== 'medicines' || !rawText.trim()) {
      return { items: [], detectedMode: 'smart' as const, skippedRows: 0 };
    }
    return parseMedicinesTable(rawText);
  }, [activeKind, rawText]);

  const activeCustomers = useMemo(
    () => parsedCustomersRes.items.filter((_, idx) => !excludedIndices.has(idx)),
    [parsedCustomersRes.items, excludedIndices]
  );

  const activeMedicines = useMemo(
    () => parsedMedicinesRes.items.filter((_, idx) => !excludedIndices.has(idx)),
    [parsedMedicinesRes.items, excludedIndices]
  );

  const selectedPhotoCustomers = useMemo(() => photoRows.filter((r) => r.selected), [photoRows]);

  const validCount =
    inputMode === 'photo'
      ? selectedPhotoCustomers.length
      : activeKind === 'customers'
        ? activeCustomers.length
        : activeMedicines.length;

  const handleLoadSample = () => {
    const tpl = activeKind === 'customers' ? CUSTOMER_TEMPLATE_TSV : MEDICINE_TEMPLATE_TSV;
    setRawText(tpl);
    setExcludedIndices(new Set());
    setSheetStatusMsg({ tone: 'ok', text: 'Sample loaded! Edit rows or tap Import below.' });
  };

  const handleCopyTemplate = async () => {
    const tpl = activeKind === 'customers' ? CUSTOMER_TEMPLATE_TSV : MEDICINE_TEMPLATE_TSV;
    try {
      await navigator.clipboard.writeText(tpl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      handleLoadSample();
    }
  };

  const handleFetchGoogleSheet = async (overrideUrl?: string) => {
    const target = (overrideUrl ?? urlInput).trim();
    if (!target) {
      setSheetStatusMsg({ tone: 'err', text: 'Paste a Google Sheet link first.' });
      return;
    }
    setFetchingSheet(true);
    setSheetStatusMsg(null);
    try {
      const csv = await fetchGoogleSheetCsv(target);
      setRawText(csv);
      setExcludedIndices(new Set());
      if (onSaveSheetUrl) onSaveSheetUrl(target);
      const count =
        activeKind === 'customers' ? parseCustomersTable(csv).items.length : parseMedicinesTable(csv).items.length;
      if (count === 0) {
        setSheetStatusMsg({
          tone: 'err',
          text: 'Sheet fetched, but 0 valid rows found. Check that columns include Name & Milk/Quantities.'
        });
      } else {
        setSheetStatusMsg({
          tone: 'ok',
          text: `Fetched ${count} live rows from Google Sheet! Review below and tap Import.`
        });
      }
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
      const content = String(reader.result || '');
      setRawText(content);
      setExcludedIndices(new Set());
      setSheetStatusMsg({ tone: 'ok', text: `Loaded ${file.name} — review preview below.` });
    };
    reader.readAsText(file);
  };

  const handleScanRegisterPhoto = async (file: File) => {
    setPhotoError(null);
    setScanningPhoto(true);
    try {
      if (!geminiApiKey.trim()) {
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
    if (activeKind === 'customers' && onImportCustomers && activeCustomers.length > 0) {
      onImportCustomers(activeCustomers, mode);
      setRawText('');
      setExcludedIndices(new Set());
      onClose();
    } else if (activeKind === 'medicines' && onImportMedicines && activeMedicines.length > 0) {
      onImportMedicines(activeMedicines, mode);
      setRawText('');
      setExcludedIndices(new Set());
      onClose();
    }
  };

  const detectedMode =
    activeKind === 'customers' ? parsedCustomersRes.detectedMode : parsedMedicinesRes.detectedMode;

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
              <div
                className="rounded-xl px-3.5 py-2.5 text-[12px] font-medium"
                style={{ background: 'var(--clay-wash)', color: 'var(--clay)' }}
              >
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
                        setExcludedIndices(new Set());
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

            {/* Self-Explanatory 1-2-3 Visual Sheet Setup */}
            <div className="s-card p-4 space-y-3">
              <div className="text-[13px] font-semibold text-[var(--ink)]">
                How to connect your Google Sheet (3 easy steps)
              </div>

              <div className="space-y-2.5 text-[12.5px] text-[var(--ink-soft)]">
                <div className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[var(--ink)] text-[#FFFDF9] text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <div className="space-y-1.5 flex-1">
                    <div>
                      <strong className="text-[var(--ink)]">Get the ready sheet:</strong> Download our template or open a Google Sheet copy.
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {masterSheetCopyUrl && (
                        <a
                          href={masterSheetCopyUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-8 px-3 rounded-[9px] text-[12px] font-semibold text-[#FFFDF9] inline-flex items-center gap-1.5 press"
                          style={{ background: 'var(--emerald)' }}
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          Make Google Sheet Copy
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => downloadStarterCsv(activeKind)}
                        className="h-8 px-3 rounded-[9px] text-[12px] font-semibold inline-flex items-center gap-1.5 press"
                        style={{
                          background: masterSheetCopyUrl ? 'var(--canvas)' : 'var(--emerald)',
                          color: masterSheetCopyUrl ? 'var(--ink)' : '#FFFDF9',
                          border: masterSheetCopyUrl ? '1px solid var(--hairline)' : 'none'
                        }}
                      >
                        <Download className="w-3.5 h-3.5" />
                        Download Starter Sheet
                      </button>
                      <button
                        type="button"
                        onClick={() => csvFileInputRef.current?.click()}
                        className="h-8 px-3 rounded-[9px] text-[12px] font-semibold inline-flex items-center gap-1.5 press"
                        style={{ background: 'var(--canvas)', color: 'var(--ink)', border: '1px solid var(--hairline)' }}
                      >
                        <Upload className="w-3.5 h-3.5" />
                        Upload CSV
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
                </div>

                <div className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[var(--canvas-deep)] text-[var(--ink)] text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <div>
                    <strong className="text-[var(--ink)]">Add customers &amp; share:</strong> Fill rows in Google Sheets, then tap{' '}
                    <strong className="text-[var(--ink)]">Share → Anyone with the link (Viewer)</strong>.
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[var(--canvas-deep)] text-[var(--ink)] text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <div>
                    <strong className="text-[var(--ink)]">Paste the link below:</strong> Your list imports automatically — or simply copy-paste rows into the box.
                  </div>
                </div>
              </div>
            </div>

            {/* Live Google Sheet Link Sync (Auto-fetches on valid paste!) */}
            {onSaveSheetUrl && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--ink-faint)]">
                    Google Sheet Link (Share → Anyone with link)
                  </label>
                  {lastSync && (
                    <span className="text-[11px] font-semibold text-[var(--emerald)]">Synced {lastSync}</span>
                  )}
                </div>
                <div className="flex gap-2">
                  <input
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    onPaste={(e) => {
                      const pasted = e.clipboardData?.getData('text') || '';
                      if (resolveGoogleSheetCsvUrl(pasted)) {
                        window.setTimeout(() => void handleFetchGoogleSheet(pasted), 60);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleFetchGoogleSheet();
                      }
                    }}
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
                    {fetchingSheet ? 'Syncing' : 'Fetch'}
                  </button>
                </div>
                {sheetStatusMsg && (
                  <div
                    className="rounded-xl px-3 py-2 text-[12px] font-medium leading-snug"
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

            {/* Format Helper */}
            <div className="s-tint-gold p-3.5 flex items-start gap-2.5 text-[12.5px] text-[var(--ink-soft)]">
              <Info className="w-4 h-4 text-[var(--gold-deep)] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-semibold text-[var(--ink)]">
                  {activeKind === 'customers'
                    ? 'Works in any column order — Name, Phone, Buffalo/Cow, Morning, Evening, Street'
                    : 'Columns: Medicine · Form · Cause · Usage · Adult Dose · Calf Dose · Notes'}
                </div>
                <div className="text-[12px]">
                  Auto-detects Google Sheets tabs, CSV commas, S.No columns, or space-separated lines.
                </div>
              </div>
            </div>

            {/* Mode + Sample Buttons */}
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="inline-flex rounded-[10px] p-1 gap-1" style={{ background: 'var(--canvas-deep)' }}>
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

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleLoadSample}
                  className="h-9 px-2.5 rounded-[10px] text-[12px] font-semibold inline-flex items-center gap-1 press"
                  style={{ background: 'var(--gold-wash)', color: 'var(--gold-deep)' }}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Load Sample
                </button>
                <button
                  type="button"
                  onClick={handleCopyTemplate}
                  className="h-9 px-2.5 rounded-[10px] text-[12px] font-semibold inline-flex items-center gap-1 press"
                  style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)', color: 'var(--ink-soft)' }}
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-[var(--emerald)]" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>

            {/* Paste Box */}
            <textarea
              value={rawText}
              onChange={(e) => {
                setRawText(e.target.value);
                setExcludedIndices(new Set());
              }}
              rows={5}
              placeholder={
                activeKind === 'customers'
                  ? 'Paste rows from Google Sheets, Excel, or WhatsApp...\nRamesh Goud, 9848011111, Buffalo, 1.0, 0.5, Gandhi Nagar'
                  : 'Paste medicine rows here...\nMelonex, INJ_IM, Fever & pain, IM 2-3 days, 15-20 ml, 3-5 ml'
              }
              className="w-full p-3.5 rounded-[14px] text-[13px] font-mono outline-none resize-none"
              style={{
                background: 'var(--porcelain)',
                border: '1px solid var(--hairline)',
                color: 'var(--ink)'
              }}
            />

            {/* Accurate Live Preview with Row Removal */}
            {validCount > 0 && (
              <div className="s-card p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-semibold text-[var(--emerald)]">
                    ✓ Ready to import {validCount} {activeKind === 'customers' ? 'customers' : 'medicines'}
                  </span>
                  <span
                    className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold"
                    style={{ background: 'var(--canvas-deep)', color: 'var(--ink-soft)' }}
                  >
                    {detectedMode === 'headers' ? 'Matched by Headers' : 'Smart Auto-Detect'}
                  </span>
                </div>

                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                  {activeKind === 'customers'
                    ? parsedCustomersRes.items.slice(0, 25).map((c, idx) => {
                        if (excludedIndices.has(idx)) return null;
                        return (
                          <div
                            key={idx}
                            className="flex items-center justify-between gap-2 text-[12.5px] px-3 py-2 rounded-[10px]"
                            style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)' }}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="font-semibold text-[var(--ink)] truncate">{c.name}</span>
                                <span
                                  className="px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0"
                                  style={{
                                    background: c.milkType === 'cow' ? 'var(--cow-wash)' : 'var(--buffalo-wash)',
                                    color: c.milkType === 'cow' ? 'var(--gold-deep)' : 'var(--buffalo)'
                                  }}
                                >
                                  {c.milkType === 'cow' ? 'Cow' : 'Buffalo'}
                                </span>
                              </div>
                              <div className="text-[11.5px] text-[var(--ink-soft)] truncate">
                                {c.phone || 'No phone'} · {c.lane}
                              </div>
                            </div>
                            <span className="font-semibold tabular text-[var(--emerald)] shrink-0">
                              {c.morningRegular}M / {c.eveningRegular}E
                            </span>
                            <button
                              type="button"
                              onClick={() => setExcludedIndices((prev) => new Set(prev).add(idx))}
                              className="w-6 h-6 rounded-full flex items-center justify-center text-[var(--ink-faint)] hover:text-[var(--clay)] press shrink-0"
                              aria-label={`Remove ${c.name}`}
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })
                    : parsedMedicinesRes.items.slice(0, 25).map((m, idx) => {
                        if (excludedIndices.has(idx)) return null;
                        return (
                          <div
                            key={idx}
                            className="flex items-center justify-between gap-2 text-[12.5px] px-3 py-2 rounded-[10px]"
                            style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)' }}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="font-semibold text-[var(--ink)] truncate">{m.name}</div>
                              <div className="text-[11.5px] text-[var(--ink-soft)] truncate">{m.cause}</div>
                            </div>
                            <span className="font-semibold tabular text-[var(--emerald)] shrink-0 text-[12px]">
                              {m.adultDose}
                            </span>
                            <button
                              type="button"
                              onClick={() => setExcludedIndices((prev) => new Set(prev).add(idx))}
                              className="w-6 h-6 rounded-full flex items-center justify-center text-[var(--ink-faint)] hover:text-[var(--clay)] press shrink-0"
                              aria-label={`Remove ${m.name}`}
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })}
                  {validCount > 25 && (
                    <div className="text-[11.5px] text-center text-[var(--ink-faint)] pt-1">
                      +{validCount - 25} more rows included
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
