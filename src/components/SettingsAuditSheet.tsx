import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Camera,
  Check,
  Cloud,
  Download,
  History,
  Mic,
  RotateCcw,
  Shield,
  Smartphone,
  Trash2,
  Upload
} from 'lucide-react';
import type { FarmData, FarmSettings, VoiceEngine } from '../types';
import { getShedName } from '../utils/farmMath';
import { ModalSheet } from './ModalSheet';
import { UnderlineTabs } from './UIPrimitives';

interface SettingsAuditSheetProps {
  open: boolean;
  initialTab: 'settings' | 'audit';
  data: FarmData;
  cloudUser: User | null;
  firebaseReady: boolean;
  syncStatus: 'local' | 'syncing' | 'synced' | 'offline';
  isAppInstalled?: boolean;
  canNativeInstall?: boolean;
  isAdmin?: boolean;
  onInstallApp?: () => void;
  onOpenAdminPanel?: () => void;
  onPreviewAuthGate?: (mode: 'welcome' | 'gated') => void;
  onClose: () => void;
  onUpdateSettings: (patch: Partial<FarmSettings>) => void;
  onUndoAudit: (id: string) => void;
  onMarkAuditSeen?: () => void;
  onResetDemo: () => void;
  onResetClean: () => void;
  onClearSelective?: (opts: {
    customers?: boolean;
    herd?: boolean;
    savedSheets?: boolean;
    finances?: boolean;
    audit?: boolean;
    resetMedicines?: boolean;
  }) => void;
  onImportJson: (jsonStr: string) => void;
  onConnectCloud: () => Promise<void>;
  onDisconnectCloud: () => Promise<void>;
  onOpenSheetSync: () => void;
  onOpenDemos?: () => void;
  onShowToast: (msg: string) => void;
}

const ENGINE_STATS: Record<VoiceEngine, { speed: string; cost: string; acc: string }> = {
  gemini: { speed: '~1.2s', cost: '₹0.04/call', acc: '97%' },
  tinyasr: { speed: '~0.4s', cost: '₹0 (Local)', acc: '86%' },
  hybrid: { speed: '~0.8s', cost: '₹0–0.04', acc: '96%' }
};

export const SettingsAuditSheet: React.FC<SettingsAuditSheetProps> = ({
  open,
  initialTab,
  data,
  cloudUser,
  firebaseReady,
  syncStatus,
  isAppInstalled = false,
  canNativeInstall = false,
  isAdmin = false,
  onInstallApp,
  onOpenAdminPanel,
  onPreviewAuthGate,
  onClose,
  onUpdateSettings,
  onUndoAudit,
  onMarkAuditSeen,
  onResetDemo,
  onResetClean,
  onClearSelective,
  onImportJson,
  onConnectCloud,
  onDisconnectCloud,
  onOpenSheetSync,
  onOpenDemos,
  onShowToast
}) => {
  const [tab, setTab] = useState<'settings' | 'audit'>(initialTab);
  const [showFirebaseInput, setShowFirebaseInput] = useState(false);
  const [clearPanelOpen, setClearPanelOpen] = useState(false);
  const [farmNameDraft, setFarmNameDraft] = useState(data.settings.farmName || 'MS Farms');
  const [buffRateDraft, setBuffRateDraft] = useState(String(data.settings.rates.buffalo));
  const [cowRateDraft, setCowRateDraft] = useState(String(data.settings.rates.cow));
  const [clearOpts, setClearOpts] = useState({
    customers: false,
    herd: false,
    savedSheets: false,
    finances: false,
    audit: false,
    resetMedicines: false
  });

  React.useEffect(() => {
    if (open) {
      setTab(initialTab);
      setClearPanelOpen(false);
      setFarmNameDraft(data.settings.farmName || 'MS Farms');
      setBuffRateDraft(String(data.settings.rates.buffalo));
      setCowRateDraft(String(data.settings.rates.cow));
      if (initialTab === 'audit') onMarkAuditSeen?.();
    }
    // Sync drafts only when modal opens or tab switches
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialTab, onMarkAuditSeen]);

  if (!open) return null;

  const s = data.settings;
  const engStats = ENGINE_STATS[s.voiceEngine];

  const handleExportBackup = () => {
    const slug = (s.farmName || 'ms-farms')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'ms-farms';
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onShowToast(`Downloaded ${s.farmName || 'MS Farms'} JSON backup ✓`);
  };

  const handleImportFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        onImportJson(String(reader.result || ''));
      } catch {
        onShowToast('Invalid backup JSON file');
      }
    };
    reader.readAsText(file);
  };

  return (
    <ModalSheet
      open={open}
      onClose={onClose}
      title={tab === 'settings' ? 'Farm, AI & Cloud Settings' : 'Activity History & Undo'}
      subtitle={tab === 'settings' ? 'Configure rates, UPI ID, Voice AI & backup' : `${data.audit.length} logged actions`}
      bodyClassName="px-5 py-3 space-y-4"
    >
      <UnderlineTabs
        items={[
          { id: 'settings', label: 'Settings' },
          { id: 'audit', label: 'Activity Log', count: data.audit.length }
        ]}
        activeId={tab}
        onChange={(next) => {
          setTab(next);
          if (next === 'audit') onMarkAuditSeen?.();
        }}
      />

      <div className="space-y-3.5 pt-1">
          {tab === 'audit' ? (
            <>
              <div className="text-xs text-[var(--ink-soft)] px-1">
                Every voice command, scanned bill, and manual change is saved permanently with 1-tap Undo.
              </div>
              {data.audit.length === 0 ? (
                <div className="ms-card p-6 text-center text-xs text-[var(--ink-soft)]">
                  No activity recorded yet.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {data.audit.map((a) => (
                    <div key={a.id} className={`ms-card p-3 space-y-1.5 ${a.undone ? 'opacity-50' : ''}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-7 h-7 rounded-xl flex items-center justify-center shrink-0"
                            style={{
                              background:
                                a.source === 'voice'
                                  ? 'var(--gold-wash)'
                                  : a.source === 'camera'
                                    ? 'var(--buffalo-wash)'
                                    : 'var(--canvas-deep)',
                              color:
                                a.source === 'voice'
                                  ? 'var(--gold-deep)'
                                  : a.source === 'camera'
                                    ? 'var(--buffalo)'
                                    : 'var(--ink-soft)'
                            }}
                          >
                            {a.source === 'voice' ? (
                              <Mic className="w-3.5 h-3.5" />
                            ) : a.source === 'camera' ? (
                              <Camera className="w-3.5 h-3.5" />
                            ) : (
                              <Check className="w-3.5 h-3.5" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-bold truncate">{a.summary}</div>
                            <div className="text-[10px] text-[var(--ink-faint)]">
                              {a.timeLabel} · {a.engineUsed} · {getShedName(data, a.shedContext)}
                            </div>
                          </div>
                        </div>

                        {a.undone ? (
                          <span
                            className="text-[10px] font-bold px-2 py-0.5 rounded-full"
                            style={{ background: 'var(--canvas-deep)', color: 'var(--ink-faint)' }}
                          >
                            Undone
                          </span>
                        ) : (
                          <button
                            onClick={() => onUndoAudit(a.id)}
                            className="px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 inline-flex items-center gap-1"
                            style={{ background: 'var(--clay-wash)', color: 'var(--clay)' }}
                          >
                            <RotateCcw className="w-3 h-3" />
                            Undo
                          </button>
                        )}
                      </div>

                      <div
                        className="text-xs font-telugu px-2.5 py-1.5 rounded-lg"
                        style={{ background: 'var(--canvas)', color: 'var(--ink-soft)' }}
                      >
                        "{a.utterance}"
                      </div>
                      <div className="text-[11px] font-semibold tabular text-[var(--emerald)]">{a.diff}</div>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <>
              {/* Permanent Install MS Farms App Card */}
              <div className="s-tint-emerald p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-[#FFFDF9]"
                    style={{ background: 'var(--emerald)' }}
                  >
                    <Smartphone className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-[var(--ink)]">
                      {isAppInstalled ? 'MS Farms App Installed' : 'Install MS Farms App'}
                    </div>
                    <div className="text-[11.5px] text-[var(--ink-soft)] truncate">
                      {isAppInstalled
                        ? 'Running in full-screen offline mode'
                        : canNativeInstall
                          ? '1-tap Home Screen install ready'
                          : 'Add to Home Screen for offline farm use'}
                    </div>
                  </div>
                </div>
                {isAppInstalled ? (
                  <span
                    className="px-2.5 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
                    style={{ background: 'var(--porcelain)', color: 'var(--emerald)' }}
                  >
                    <Check className="w-3 h-3" />
                    Installed
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={onInstallApp}
                    className="h-9 px-3.5 rounded-xl text-[12px] font-semibold text-[#FFFDF9] inline-flex items-center gap-1.5 shrink-0 press"
                    style={{ background: 'var(--emerald)' }}
                  >
                    <Download className="w-3.5 h-3.5" />
                    Install
                  </button>
                )}
              </div>

              {/* Interactive Guided Demos Entry */}
              {onOpenDemos && (
                <div className="s-card p-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-semibold text-[var(--ink)]">
                      Interactive Guides (10 Demos)
                    </div>
                    <div className="text-[11.5px] text-[var(--ink-soft)] truncate">
                      Live step-by-step walkthroughs for sheets, bills &amp; herd
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenDemos}
                    className="h-9 px-3.5 rounded-[10px] text-[12px] font-semibold shrink-0 press"
                    style={{ background: 'var(--canvas-deep)', color: 'var(--ink)' }}
                  >
                    Open
                  </button>
                </div>
              )}

              {/* Native Founder Workspace Switcher */}
              {(isAdmin || !firebaseReady) && (
                <div
                  className="s-card p-4 space-y-3"
                  style={{ borderColor: 'var(--hairline)' }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-9 h-9 rounded-[11px] flex items-center justify-center shrink-0 text-[#FFFDF9]"
                        style={{ background: '#18241C' }}
                      >
                        <Shield className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-semibold text-[var(--ink)]">
                          Founder Console
                        </div>
                        <div className="text-[11.5px] text-[var(--ink-soft)] truncate">
                          {isAdmin
                            ? 'Manage farm approvals, pricing & dedicated sheets'
                            : 'Preview approvals, variable pricing & UPI checkout'}
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {onOpenAdminPanel && (
                      <button
                        type="button"
                        onClick={onOpenAdminPanel}
                        className="h-9 px-3.5 rounded-[10px] text-[12.5px] font-semibold text-[#FFFDF9] inline-flex items-center gap-1.5 press"
                        style={{ background: '#18241C' }}
                      >
                        Open Console
                      </button>
                    )}
                    {onPreviewAuthGate && !firebaseReady && (
                      <>
                        <button
                          type="button"
                          onClick={() => onPreviewAuthGate('welcome')}
                          className="h-9 px-3 rounded-[10px] text-[12px] font-semibold press"
                          style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)', color: 'var(--ink)' }}
                        >
                          Trial Page
                        </button>
                        <button
                          type="button"
                          onClick={() => onPreviewAuthGate('gated')}
                          className="h-9 px-3 rounded-[10px] text-[12px] font-semibold press"
                          style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)', color: 'var(--ink)' }}
                        >
                          UPI Gate
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* Farm Name, Billing UPI + PhonePe & Google Sheet Sync */}
              <div className="ms-card p-3.5 space-y-2.5">
                <div className="text-xs font-bold">Farm Profile &amp; WhatsApp Bill Details</div>
                <div className="rounded-xl p-2.5" style={{ background: 'var(--canvas)' }}>
                  <div className="text-[10px] font-bold uppercase text-[var(--ink-faint)]">Farm Name</div>
                  <input
                    value={farmNameDraft}
                    maxLength={80}
                    placeholder="MS Farms"
                    onChange={(e) => {
                      const val = e.target.value;
                      setFarmNameDraft(val);
                      if (val.trim()) onUpdateSettings({ farmName: val });
                    }}
                    onBlur={() => {
                      const clean = farmNameDraft.trim() || 'MS Farms';
                      setFarmNameDraft(clean);
                      onUpdateSettings({ farmName: clean });
                    }}
                    className="w-full mt-0.5 text-xs font-bold bg-transparent outline-none text-[var(--ink)]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-xl p-2.5" style={{ background: 'var(--emerald-wash)' }}>
                    <div className="text-[10px] font-bold uppercase text-[var(--emerald)]">UPI ID</div>
                    <input
                      value={s.upiId || ''}
                      onChange={(e) => onUpdateSettings({ upiId: e.target.value })}
                      placeholder="msfarms@ybl"
                      className="w-full mt-0.5 text-xs font-bold bg-transparent outline-none text-[var(--ink)]"
                    />
                  </div>
                  <div className="rounded-xl p-2.5" style={{ background: 'var(--emerald-wash)' }}>
                    <div className="text-[10px] font-bold uppercase text-[var(--emerald)]">PhonePe / GPay No.</div>
                    <input
                      type="tel"
                      value={s.upiPhone || ''}
                      onChange={(e) => onUpdateSettings({ upiPhone: e.target.value })}
                      placeholder="9515135665"
                      className="w-full mt-0.5 text-xs font-bold bg-transparent outline-none text-[var(--ink)] tabular"
                    />
                  </div>
                </div>
                <button
                  onClick={onOpenSheetSync}
                  className="w-full py-2 rounded-xl text-xs font-bold"
                  style={{ background: 'var(--canvas-deep)', color: 'var(--ink)' }}
                >
                  Open Google Sheet Sync (Customers &amp; Medicines)
                </button>
              </div>

              {/* Voice Engine Customizer */}
              <div className="ms-card p-3.5 space-y-3">
                <div>
                  <div className="text-xs font-bold">Voice &amp; AI Engine</div>
                  <div className="text-[11px] text-[var(--ink-soft)]">
                    Switch anytime between Gemini Audio &amp; ₹0 Local / TinyASR
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'gemini', title: 'Gemini Audio', sub: 'Best Telugu' },
                      { id: 'tinyasr', title: 'TinyASR / Local', sub: 'Offline · ₹0' },
                      { id: 'hybrid', title: 'Auto Hybrid', sub: 'Recommended' }
                    ] as const
                  ).map((opt) => {
                    const active = s.voiceEngine === opt.id;
                    return (
                      <button
                        key={opt.id}
                        onClick={() => onUpdateSettings({ voiceEngine: opt.id })}
                        className="p-2.5 rounded-2xl text-left transition-all"
                        style={{
                          background: active ? 'var(--gold-wash)' : 'var(--canvas)',
                          border: `1.5px solid ${active ? 'var(--gold)' : 'var(--hairline)'}`
                        }}
                      >
                        <div className="text-[11px] font-bold text-[var(--ink)]">{opt.title}</div>
                        <div
                          className="text-[10px] font-semibold mt-0.5"
                          style={{ color: active ? 'var(--gold-deep)' : 'var(--ink-soft)' }}
                        >
                          {opt.sub}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-xl p-2 text-center" style={{ background: 'var(--canvas)' }}>
                  <div>
                    <div className="text-[10px] text-[var(--ink-faint)]">Speed</div>
                    <div className="text-xs font-bold tabular">{engStats.speed}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[var(--ink-faint)]">Cost</div>
                    <div className="text-xs font-bold tabular text-[var(--emerald)]">{engStats.cost}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[var(--ink-faint)]">Telugu Acc.</div>
                    <div className="text-xs font-bold tabular text-[var(--gold-deep)]">{engStats.acc}</div>
                  </div>
                </div>

                <div className="space-y-1.5 pt-1 border-t border-[var(--hairline)]">
                  <label className="block">
                    <span className="text-[11px] font-semibold text-[var(--ink-soft)]">
                      Free Gemini API Key (Google AI Studio)
                    </span>
                    <input
                      type="password"
                      value={s.geminiApiKey}
                      onChange={(e) => onUpdateSettings({ geminiApiKey: e.target.value })}
                      placeholder="AQ... or AIza... (saved privately on this phone)"
                      className="w-full mt-1 px-3 py-2 rounded-xl text-xs font-mono outline-none"
                      style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)' }}
                    />
                  </label>
                  <label className="flex items-center justify-between text-xs pt-1 cursor-pointer">
                    <div>
                      <div className="font-medium">Gemini Decision-2 Smart Router</div>
                      <div className="text-[10px] text-[var(--ink-faint)]">0 output tokens · ~₹0.008/call for 85% commands</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={s.toggles.useDecisionsRouter !== false}
                      onChange={(e) =>
                        onUpdateSettings({ toggles: { ...s.toggles, useDecisionsRouter: e.target.checked } })
                      }
                      className="accent-[#1F7A52] w-4 h-4 shrink-0"
                    />
                  </label>
                  <label className="flex items-center justify-between text-xs pt-1 cursor-pointer">
                    <div>
                      <div className="font-medium">Two-Way Telugu AI Reply</div>
                      <div className="text-[10px] text-[var(--ink-faint)]">AI replies warmly in Telugu alongside action card</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={Boolean(s.toggles.aiReplyEnabled)}
                      onChange={(e) =>
                        onUpdateSettings({ toggles: { ...s.toggles, aiReplyEnabled: e.target.checked } })
                      }
                      className="accent-[#1F7A52] w-4 h-4 shrink-0"
                    />
                  </label>
                  <label className="flex items-center justify-between text-xs pt-1 cursor-pointer">
                    <span className="font-medium">Always show Confirmation Card</span>
                    <input
                      type="checkbox"
                      checked={s.toggles.alwaysConfirm}
                      onChange={(e) =>
                        onUpdateSettings({ toggles: { ...s.toggles, alwaysConfirm: e.target.checked } })
                      }
                      className="accent-[#1F7A52] w-4 h-4 shrink-0"
                    />
                  </label>
                </div>
              </div>

              {/* Milk Rates */}
              <div className="ms-card p-3.5 space-y-2">
                <div className="text-xs font-bold">Default Milk Rates (Live Recalculates Bills)</div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-xl p-2.5" style={{ background: 'var(--buffalo-wash)' }}>
                    <div className="text-[11px] font-semibold text-[var(--buffalo)]">Buffalo (₹/L)</div>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={buffRateDraft}
                      placeholder="80"
                      onChange={(e) => {
                        const raw = e.target.value.replace(/[^0-9.]/g, '');
                        setBuffRateDraft(raw);
                        const parsed = parseFloat(raw);
                        if (Number.isFinite(parsed) && parsed > 0 && parsed <= 10000) {
                          onUpdateSettings({ rates: { ...s.rates, buffalo: parsed } });
                        }
                      }}
                      onBlur={() => {
                        const parsed = parseFloat(buffRateDraft);
                        const safe = Number.isFinite(parsed) && parsed > 0 ? Math.min(10000, parsed) : s.rates.buffalo || 80;
                        setBuffRateDraft(String(safe));
                        onUpdateSettings({ rates: { ...s.rates, buffalo: safe } });
                      }}
                      className="w-full mt-0.5 font-serif-display text-lg font-bold bg-transparent outline-none tabular"
                    />
                  </div>
                  <div className="rounded-xl p-2.5" style={{ background: 'var(--cow-wash)' }}>
                    <div className="text-[11px] font-semibold text-[var(--gold-deep)]">Cow (₹/L)</div>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={cowRateDraft}
                      placeholder="60"
                      onChange={(e) => {
                        const raw = e.target.value.replace(/[^0-9.]/g, '');
                        setCowRateDraft(raw);
                        const parsed = parseFloat(raw);
                        if (Number.isFinite(parsed) && parsed > 0 && parsed <= 10000) {
                          onUpdateSettings({ rates: { ...s.rates, cow: parsed } });
                        }
                      }}
                      onBlur={() => {
                        const parsed = parseFloat(cowRateDraft);
                        const safe = Number.isFinite(parsed) && parsed > 0 ? Math.min(10000, parsed) : s.rates.cow || 60;
                        setCowRateDraft(String(safe));
                        onUpdateSettings({ rates: { ...s.rates, cow: safe } });
                      }}
                      className="w-full mt-0.5 font-serif-display text-lg font-bold bg-transparent outline-none tabular"
                    />
                  </div>
                </div>
              </div>

              {/* Firebase Cloud Sync & Backup */}
              <div className="ms-card p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Cloud className="w-4 h-4 text-[var(--emerald)]" />
                    <div>
                      <div className="text-xs font-bold">Firebase Cloud Sync</div>
                      <div className="text-[11px] text-[var(--ink-soft)]">
                        {cloudUser
                          ? `${cloudUser.email} · ${syncStatus}`
                          : firebaseReady
                            ? 'Ready — Sign in with Google to sync'
                            : 'Offline Local Mode (Add Firebase Config to sync)'}
                      </div>
                    </div>
                  </div>
                  {firebaseReady && (
                    <button
                      onClick={() => (cloudUser ? onDisconnectCloud() : onConnectCloud())}
                      className="px-3 py-1.5 rounded-full text-[11px] font-bold"
                      style={{
                        background: cloudUser ? 'var(--clay-wash)' : 'var(--emerald)',
                        color: cloudUser ? 'var(--clay)' : '#FFFDF9'
                      }}
                    >
                      {cloudUser ? 'Sign Out' : 'Google Sync'}
                    </button>
                  )}
                </div>

                <button
                  onClick={() => setShowFirebaseInput((v) => !v)}
                  className="text-[11px] font-bold underline text-[var(--gold-deep)]"
                >
                  {showFirebaseInput ? 'Hide Firebase Config' : 'Configure Firebase Project JSON'}
                </button>

                {showFirebaseInput && (
                  <textarea
                    rows={3}
                    value={s.firebaseConfigJson}
                    onChange={(e) => onUpdateSettings({ firebaseConfigJson: e.target.value })}
                    placeholder='{"apiKey":"...","authDomain":"...","projectId":"...","appId":"..."}'
                    className="w-full p-2.5 rounded-xl text-[11px] font-mono outline-none resize-none"
                    style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)' }}
                  />
                )}

                <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[var(--hairline)]">
                  <button
                    onClick={handleExportBackup}
                    className="py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5"
                    style={{ background: 'var(--canvas-deep)', color: 'var(--ink)' }}
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export Backup
                  </button>
                  <label
                    className="py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    style={{ background: 'var(--canvas-deep)', color: 'var(--ink)' }}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Import Backup
                    <input
                      type="file"
                      accept="application/json"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleImportFile(f);
                      }}
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={onResetDemo}
                    className="py-2 rounded-xl text-[11px] font-bold inline-flex items-center justify-center gap-1"
                    style={{ background: 'var(--canvas-deep)', color: 'var(--ink)' }}
                  >
                    <History className="w-3.5 h-3.5" />
                    Load Demo Data
                  </button>
                  <button
                    type="button"
                    onClick={() => setClearPanelOpen((v) => !v)}
                    className="py-2 rounded-xl text-[11px] font-bold inline-flex items-center justify-center gap-1"
                    style={{ background: 'var(--clay-wash)', color: 'var(--clay)' }}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {clearPanelOpen ? 'Cancel Clear' : 'Clear / Reset Data'}
                  </button>
                </div>

                {/* Safe Selective Clear Panel (Replaces Nuclear 1-Tap Wipe!) */}
                {clearPanelOpen && (
                  <div
                    className="rounded-2xl p-3.5 space-y-2.5 mt-1"
                    style={{ background: 'var(--canvas)', border: '1px solid rgba(181,74,50,0.28)' }}
                  >
                    <div className="text-[12px] font-semibold text-[var(--ink)]">
                      Choose exactly what to clear (other data stays safe):
                    </div>
                    <div className="space-y-1.5 text-[12px]">
                      {(
                        [
                          { key: 'customers', label: `Customers & Deliveries (${data.customers.length})` },
                          { key: 'herd', label: `Herd & Deworming (${data.herd.length})` },
                          { key: 'savedSheets', label: `Saved Session Sheets (${(data.savedSheets || []).length})` },
                          { key: 'finances', label: `Expenses, Income & Payments (${data.expenses.length + (data.extraIncomes || []).length + data.payments.length})` },
                          { key: 'audit', label: `Activity History Log (${data.audit.length})` },
                          { key: 'resetMedicines', label: 'Reset Vet Medicines back to 16 defaults' }
                        ] as const
                      ).map((opt) => (
                        <label
                          key={opt.key}
                          className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg cursor-pointer"
                          style={{ background: 'var(--porcelain)' }}
                        >
                          <input
                            type="checkbox"
                            checked={clearOpts[opt.key]}
                            onChange={(e) =>
                              setClearOpts((prev) => ({ ...prev, [opt.key]: e.target.checked }))
                            }
                            className="accent-[#B54A32] w-4 h-4 shrink-0"
                          />
                          <span className="text-[var(--ink)] font-medium">{opt.label}</span>
                        </label>
                      ))}
                    </div>

                    <div className="flex gap-2 pt-1">
                      <button
                        type="button"
                        disabled={!Object.values(clearOpts).some(Boolean)}
                        onClick={() => {
                          if (onClearSelective) {
                            onClearSelective(clearOpts);
                          } else {
                            onResetClean();
                          }
                          setClearOpts({
                            customers: false,
                            herd: false,
                            savedSheets: false,
                            finances: false,
                            audit: false,
                            resetMedicines: false
                          });
                          setClearPanelOpen(false);
                        }}
                        className="flex-1 h-9 rounded-xl text-[12px] font-semibold text-[#FFFDF9] disabled:opacity-40 press"
                        style={{ background: 'var(--clay)' }}
                      >
                        Clear Selected
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setClearOpts({
                            customers: true,
                            herd: true,
                            savedSheets: true,
                            finances: true,
                            audit: true,
                            resetMedicines: false
                          });
                        }}
                        className="h-9 px-3 rounded-xl text-[11.5px] font-semibold press"
                        style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)', color: 'var(--ink-soft)' }}
                      >
                        Select All
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
      </div>
    </ModalSheet>
  );
};
