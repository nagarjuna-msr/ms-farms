import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ClipboardList,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Link2,
  RefreshCw,
  Sparkles,
  Upload,
  X
} from 'lucide-react';
import type { Customer, Medicine } from '../types';
import { extractCustomersFromPhoto, type ExtractedCustomerRow } from '../services/aiService';
import { fetchGoogleSheetCsv } from '../services/saasService';
import {
  parseCustomersTable,
  parseMedicinesTable,
  resolveGoogleSheetCsvUrl,
  type CustomerImportMode
} from '../utils/sheetParser';
import { ModalSheet } from './ModalSheet';
import { UnderlineTabs } from './UIPrimitives';

export type ImportEntityKind = 'customers' | 'medicines';
export type ImportMethodTab = 'link' | 'paste' | 'photo';

interface PasteImportSheetProps {
  open: boolean;
  kind: ImportEntityKind;
  initialMethod?: ImportMethodTab;
  existingCustomerCount?: number;
  sheetUrl?: string;
  lastSync?: string;
  masterSheetCopyUrl?: string;
  geminiApiKey?: string;
  onSaveSheetUrl?: (url: string) => void;
  onClose: () => void;
  onImportCustomers?: (items: Array<Omit<Customer, 'id' | 'active'>>, mode: CustomerImportMode) => void;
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
  initialMethod = 'link',
  existingCustomerCount = 0,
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
  const [method, setMethod] = useState<ImportMethodTab>(initialMethod);
  const [urlInput, setUrlInput] = useState(sheetUrl);
  const [rawText, setRawText] = useState('');
  const [excludedIndices, setExcludedIndices] = useState<Set<number>>(new Set());
  const [customerMode, setCustomerMode] = useState<CustomerImportMode>('update');
  const [medMode, setMedMode] = useState<'update' | 'add'>('update');

  // Live Google Sheet fetch state
  const [fetchingSheet, setFetchingSheet] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  // Notebook / Register Photo OCR state
  const [scanningPhoto, setScanningPhoto] = useState(false);
  const [photoRows, setPhotoRows] = useState<Array<ExtractedCustomerRow & { selected: boolean }>>([]);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const csvFileInputRef = useRef<HTMLInputElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setActiveKind(kind);
      setMethod(kind === 'medicines' && initialMethod === 'photo' ? 'link' : initialMethod);
      setUrlInput(sheetUrl);
      setStatusMsg(null);
      setPhotoError(null);
      setExcludedIndices(new Set());
    }
  }, [open, kind, initialMethod, sheetUrl]);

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
    method === 'photo'
      ? selectedPhotoCustomers.length
      : activeKind === 'customers'
        ? activeCustomers.length
        : activeMedicines.length;

  const buffaloCount = useMemo(
    () =>
      (method === 'photo' ? selectedPhotoCustomers : activeCustomers).filter((c) => c.milkType === 'buffalo').length,
    [method, selectedPhotoCustomers, activeCustomers]
  );
  const cowCount = validCount - buffaloCount;

  const handleLoadSample = () => {
    const tpl = activeKind === 'customers' ? CUSTOMER_TEMPLATE_TSV : MEDICINE_TEMPLATE_TSV;
    setRawText(tpl);
    setExcludedIndices(new Set());
    setStatusMsg({ tone: 'ok', text: 'Sample loaded! Check preview below and tap Import.' });
  };

  const handleFetchGoogleSheet = async (overrideUrl?: string) => {
    const target = (overrideUrl ?? urlInput).trim();
    if (!target) {
      setStatusMsg({ tone: 'err', text: 'Paste a Google Sheet link first.' });
      return;
    }
    setFetchingSheet(true);
    setStatusMsg(null);
    try {
      const csv = await fetchGoogleSheetCsv(target);
      setRawText(csv);
      setExcludedIndices(new Set());
      if (onSaveSheetUrl) onSaveSheetUrl(target);
      const count =
        activeKind === 'customers' ? parseCustomersTable(csv).items.length : parseMedicinesTable(csv).items.length;
      if (count === 0) {
        setStatusMsg({
          tone: 'err',
          text: 'Sheet loaded, but 0 rows matched. Check that your sheet has a Name column.'
        });
      } else {
        setStatusMsg({
          tone: 'ok',
          text: `Loaded ${count} rows from Google Sheet — check preview below & tap Import.`
        });
      }
    } catch (err) {
      setStatusMsg({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Could not load sheet. Make sure Share is set to "Anyone with the link → Viewer".'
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
      const count =
        activeKind === 'customers' ? parseCustomersTable(content).items.length : parseMedicinesTable(content).items.length;
      setStatusMsg({
        tone: count > 0 ? 'ok' : 'err',
        text: count > 0 ? `Loaded ${count} rows from ${file.name}.` : `No valid rows found in ${file.name}.`
      });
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
        setPhotoError('Preview mode: Add your free Gemini API Key in Settings to read real handwritten pages.');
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
    if (method === 'photo' && onImportCustomers && selectedPhotoCustomers.length > 0) {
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
        customerMode
      );
      setPhotoRows([]);
      onClose();
      return;
    }
    if (activeKind === 'customers' && onImportCustomers && activeCustomers.length > 0) {
      onImportCustomers(activeCustomers, customerMode);
      setRawText('');
      setExcludedIndices(new Set());
      onClose();
    } else if (activeKind === 'medicines' && onImportMedicines && activeMedicines.length > 0) {
      onImportMedicines(activeMedicines, medMode);
      setRawText('');
      setExcludedIndices(new Set());
      onClose();
    }
  };

  return (
    <ModalSheet
      open={open}
      onClose={onClose}
      title={activeKind === 'customers' ? 'Import Customers' : 'Import Vet Medicines'}
      subtitle="Pick 1 easy method below — no manual typing needed"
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
          {validCount > 0
            ? `Import ${validCount} ${method === 'photo' || activeKind === 'customers' ? 'Customers' : 'Medicines'}`
            : `Load ${activeKind === 'customers' ? 'Customers' : 'Medicines'} Above First`}
        </button>
      }
    >
      <div className="space-y-4">
        {/* Clean Entity Switcher (Only if both handlers provided) */}
        {onImportCustomers && onImportMedicines && (
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-[12px]" style={{ background: 'var(--canvas-deep)' }}>
            {(['customers', 'medicines'] as const).map((k) => {
              const active = activeKind === k;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    setActiveKind(k);
                    if (k === 'medicines' && method === 'photo') setMethod('link');
                    setRawText('');
                    setExcludedIndices(new Set());
                    setStatusMsg(null);
                  }}
                  className="h-9 rounded-[9px] text-[13px] font-semibold transition-all press"
                  style={{
                    background: active ? 'var(--porcelain)' : 'transparent',
                    color: active ? 'var(--ink)' : 'var(--ink-soft)',
                    boxShadow: active ? '0 1px 3px rgba(24,36,28,0.08)' : 'none'
                  }}
                >
                  {k === 'customers' ? 'Customers' : 'Vet Medicines'}
                </button>
              );
            })}
          </div>
        )}

        {/* STEP 1: SINGLE-FOCUS 3-METHOD TABS (ZERO CONFUSION!) */}
        <UnderlineTabs
          items={
            activeKind === 'customers'
              ? [
                  { id: 'link', label: 'Sheet Link' },
                  { id: 'paste', label: 'Paste / CSV' },
                  { id: 'photo', label: 'Photo Scan' }
                ]
              : [
                  { id: 'link', label: 'Sheet Link' },
                  { id: 'paste', label: 'Paste / CSV' }
                ]
          }
          activeId={method}
          onChange={(next) => {
            setMethod(next as ImportMethodTab);
            setStatusMsg(null);
            setPhotoError(null);
          }}
        />

        {/* ==================== METHOD 1: GOOGLE SHEET LINK ==================== */}
        {method === 'link' && (
          <div className="space-y-3.5">
            <div className="s-card p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[13px] font-semibold text-[var(--ink)] inline-flex items-center gap-1.5">
                  <Link2 className="w-4 h-4 text-[var(--emerald)]" />
                  Connect Google Sheet
                </div>
                {lastSync && (
                  <span className="text-[11px] font-semibold text-[var(--emerald)]">Synced {lastSync}</span>
                )}
              </div>

              <div className="text-[12.5px] text-[var(--ink-soft)] leading-relaxed">
                In Google Sheets tap <strong className="text-[var(--ink)]">Share → Anyone with the link (Viewer)</strong>, copy link, and paste below:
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
                  className="h-11 px-3.5 rounded-[12px] text-[13px] font-semibold text-[#FFFDF9] inline-flex items-center gap-1.5 shrink-0 disabled:opacity-45 press"
                  style={{ background: '#18241C' }}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${fetchingSheet ? 'animate-spin' : ''}`} />
                  {fetchingSheet ? 'Loading' : 'Load'}
                </button>
              </div>

              <div className="pt-2 border-t border-[var(--hairline)] flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[12px] text-[var(--ink-faint)]">Don&apos;t have a sheet yet?</span>
                <div className="flex items-center gap-2">
                  {masterSheetCopyUrl && (
                    <a
                      href={masterSheetCopyUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[12px] font-semibold text-[var(--emerald)] inline-flex items-center gap-1 press"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Get Google Sheet Copy
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => downloadStarterCsv(activeKind)}
                    className="text-[12px] font-semibold text-[var(--ink)] underline inline-flex items-center gap-1 press"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Starter Template
                  </button>
                </div>
              </div>
            </div>

            {statusMsg && (
              <div
                className="rounded-xl px-3.5 py-2.5 text-[12.5px] font-medium leading-snug"
                style={{
                  background: statusMsg.tone === 'ok' ? 'var(--emerald-wash)' : 'var(--clay-wash)',
                  color: statusMsg.tone === 'ok' ? 'var(--emerald)' : 'var(--clay)'
                }}
              >
                {statusMsg.text}
              </div>
            )}
          </div>
        )}

        {/* ==================== METHOD 2: PASTE OR UPLOAD CSV FILE ==================== */}
        {method === 'paste' && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => csvFileInputRef.current?.click()}
                className="flex-1 h-10 px-3 rounded-[11px] text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 press"
                style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)', color: 'var(--ink)' }}
              >
                <Upload className="w-4 h-4 text-[var(--emerald)]" />
                Upload CSV File
              </button>
              <button
                type="button"
                onClick={handleLoadSample}
                className="h-10 px-3.5 rounded-[11px] text-[12.5px] font-semibold inline-flex items-center gap-1.5 press"
                style={{ background: 'var(--canvas-deep)', color: 'var(--ink)' }}
              >
                <Sparkles className="w-3.5 h-3.5 text-[var(--gold-deep)]" />
                Try Sample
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

            <div className="space-y-1.5">
              <label className="text-[12px] font-medium text-[var(--ink-soft)] inline-flex items-center gap-1.5">
                <ClipboardList className="w-3.5 h-3.5" />
                Or copy rows from Google Sheets / Excel / WhatsApp &amp; paste:
              </label>
              <textarea
                value={rawText}
                onChange={(e) => {
                  setRawText(e.target.value);
                  setExcludedIndices(new Set());
                }}
                rows={5}
                placeholder={
                  activeKind === 'customers'
                    ? 'Name, Phone, Buffalo/Cow, Morning, Evening, Street\nRamesh Goud, 9848011111, Buffalo, 1.0, 0.5, Gandhi Nagar'
                    : 'Medicine, Form, Cause, Usage, Adult Dose, Calf Dose'
                }
                className="w-full p-3.5 rounded-[14px] text-[12.5px] font-mono outline-none resize-none"
                style={{
                  background: 'var(--porcelain)',
                  border: '1px solid var(--hairline)',
                  color: 'var(--ink)'
                }}
              />
            </div>

            {statusMsg && (
              <div
                className="rounded-xl px-3.5 py-2.5 text-[12.5px] font-medium leading-snug"
                style={{
                  background: statusMsg.tone === 'ok' ? 'var(--emerald-wash)' : 'var(--clay-wash)',
                  color: statusMsg.tone === 'ok' ? 'var(--emerald)' : 'var(--clay)'
                }}
              >
                {statusMsg.text}
              </div>
            )}
          </div>
        )}

        {/* ==================== METHOD 3: NOTEBOOK PHOTO OCR ==================== */}
        {method === 'photo' && (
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

            <div className="s-card p-5 space-y-3 text-center">
              <div
                className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center text-[#FFFDF9]"
                style={{ background: '#18241C' }}
              >
                <Camera className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <div className="text-[14.5px] font-semibold text-[var(--ink)]">
                  Snap Milk Notebook or Customer List
                </div>
                <div className="text-[12.5px] text-[var(--ink-soft)] leading-relaxed">
                  Take a clear photo of your handwritten register or WhatsApp list — AI reads every name &amp; liter automatically.
                </div>
              </div>
              <button
                type="button"
                disabled={scanningPhoto}
                onClick={() => photoInputRef.current?.click()}
                className="w-full h-11 rounded-[12px] text-[13.5px] font-semibold text-[#FFFDF9] inline-flex items-center justify-center gap-2 press disabled:opacity-60"
                style={{ background: '#18241C' }}
              >
                <Camera className="w-4 h-4" />
                {scanningPhoto ? 'Reading photo...' : 'Take / Upload Register Photo'}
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
                  <span className="text-[12.5px] font-semibold text-[var(--emerald)]">
                    ✓ Found {selectedPhotoCustomers.length} customers
                  </span>
                  <button
                    type="button"
                    onClick={() => setPhotoRows([])}
                    className="text-[12px] font-semibold text-[var(--ink-faint)]"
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
        )}

        {/* ==================== STEP 2: REVIEW & MODE (SHOWN ONLY WHEN DATA READY!) ==================== */}
        {validCount > 0 && (
          <div className="s-card p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--emerald)]">
                <Check className="w-4 h-4" />
                {validCount} {method === 'photo' || activeKind === 'customers' ? 'Customers' : 'Medicines'} Ready
              </div>
              {(method === 'photo' || activeKind === 'customers') && (
                <span className="text-[11.5px] font-medium text-[var(--ink-soft)] tabular">
                  {buffaloCount} Buffalo · {cowCount} Cow
                </span>
              )}
            </div>

            {/* Plain-English Import Mode Picker */}
            {method === 'photo' || activeKind === 'customers' ? (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setCustomerMode('update')}
                  className="p-2.5 rounded-[11px] text-left transition-all press"
                  style={{
                    background: customerMode === 'update' ? 'var(--emerald-wash)' : 'var(--canvas)',
                    border: customerMode === 'update' ? '1.5px solid var(--emerald)' : '1px solid var(--hairline)'
                  }}
                >
                  <div className="text-[12.5px] font-semibold text-[var(--ink)]">Update &amp; Add</div>
                  <div className="text-[11px] text-[var(--ink-soft)] mt-0.5">
                    Keep existing ({existingCustomerCount}) + add new
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setCustomerMode('replace')}
                  className="p-2.5 rounded-[11px] text-left transition-all press"
                  style={{
                    background: customerMode === 'replace' ? 'var(--emerald-wash)' : 'var(--canvas)',
                    border: customerMode === 'replace' ? '1.5px solid var(--emerald)' : '1px solid var(--hairline)'
                  }}
                >
                  <div className="text-[12.5px] font-semibold text-[var(--ink)]">Replace List</div>
                  <div className="text-[11px] text-[var(--ink-soft)] mt-0.5">
                    Use ONLY these {validCount} customers
                  </div>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {(['update', 'add'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMedMode(m)}
                    className="h-9 rounded-[10px] text-[12px] font-semibold press"
                    style={{
                      background: medMode === m ? 'var(--emerald-wash)' : 'var(--canvas)',
                      border: medMode === m ? '1.5px solid var(--emerald)' : '1px solid var(--hairline)',
                      color: 'var(--ink)'
                    }}
                  >
                    {m === 'update' ? 'Update Matching' : 'Add All'}
                  </button>
                ))}
              </div>
            )}

            {/* Preview List (for Sheet Link & Paste modes) */}
            {method !== 'photo' && (
              <div className="space-y-1.5 max-h-52 overflow-y-auto pr-0.5">
                {activeKind === 'customers'
                  ? parsedCustomersRes.items.slice(0, 100).map((c, idx) => {
                      if (excludedIndices.has(idx)) return null;
                      return (
                        <div
                          key={idx}
                          className="flex items-center justify-between gap-2 text-[12.5px] px-3 py-2 rounded-[10px]"
                          style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)' }}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[11px] text-[var(--ink-faint)] tabular w-5 shrink-0">
                                {idx + 1}.
                              </span>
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
                            <div className="text-[11px] text-[var(--ink-soft)] truncate pl-6">
                              {c.phone || 'No phone'} · {c.lane}
                            </div>
                          </div>
                          <span className="font-semibold tabular text-[var(--emerald)] shrink-0 text-[12px]">
                            {c.morningRegular}M/{c.eveningRegular}E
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
                  : parsedMedicinesRes.items.slice(0, 100).map((m, idx) => {
                      if (excludedIndices.has(idx)) return null;
                      return (
                        <div
                          key={idx}
                          className="flex items-center justify-between gap-2 text-[12.5px] px-3 py-2 rounded-[10px]"
                          style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)' }}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="font-semibold text-[var(--ink)] truncate">{m.name}</div>
                            <div className="text-[11px] text-[var(--ink-soft)] truncate">{m.cause}</div>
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
                {validCount > 100 && (
                  <div className="text-[11.5px] text-center text-[var(--ink-faint)] pt-1">
                    +{validCount - 100} more rows ready to import
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </ModalSheet>
  );
};
