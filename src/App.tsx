import React, { useEffect, useState } from 'react';
import {
  Calendar,
  Check,
  ChevronDown,
  Clock,
  FileSpreadsheet,
  HelpCircle,
  History,
  Home,
  IndianRupee,
  Mic,
  Milk,
  Moon,
  RotateCcw,
  Settings,
  Sun
} from 'lucide-react';
import type { AccessRequest, SaasConfig, TabId } from './types';
import { useFarmStore } from './store/useFarmStore';
import { TodayView } from './components/TodayView';
import { DeliveriesView } from './components/DeliveriesView';
import { HerdView, type HerdSubTab } from './components/HerdView';
import { MoneyView, type MoneySubTab } from './components/MoneyView';
import { AISheet } from './components/AISheet';
import { SettingsAuditSheet } from './components/SettingsAuditSheet';
import { YieldLogModal } from './components/YieldLogModal';
import { PasteImportSheet, type ImportEntityKind, type ImportMethodTab } from './components/PasteImportSheet';
import { InstallAppBanner } from './components/InstallAppBanner';
import { AuthGateView } from './components/AuthGateView';
import { AdminPanelSheet } from './components/AdminPanelSheet';
import { ModalSheet } from './components/ModalSheet';
import {
  VoiceGuideCatalogSheet,
  VoiceGuidePlayer,
  type VoiceGuide,
  type VoiceGuideMode
} from './voice-guide';
import { GUIDED_DEMOS, GUIDE_CATEGORIES, type MSFarmsGuideAction } from './data/guidedDemos';
import { usePWAInstall } from './hooks/usePWAInstall';
import {
  checkIsAdminEmail,
  ensureInitialAccessRequest,
  evaluateAccess,
  loadLocalSaasConfig,
  submitOwnerPaymentProof,
  subscribeMyAccess,
  subscribeSaasConfig
} from './services/saasService';
import { addDaysISO, todayISO } from './data/seed';
import { formatDateShort } from './utils/farmMath';

export default function App() {
  const store = useFarmStore();
  const pwa = usePWAInstall();
  const [tab, setTab] = useState<TabId>('today');
  const [herdInitialSubTab, setHerdInitialSubTab] = useState<HerdSubTab | undefined>(undefined);
  const [moneyInitialSubTab, setMoneyInitialSubTab] = useState<MoneySubTab | undefined>(undefined);

  // SaaS Multi-Tenant Auth, Trial, Approval & Admin State
  const [saasConfig, setSaasConfig] = useState<SaasConfig>(loadLocalSaasConfig);
  const [saasConfigReady, setSaasConfigReady] = useState(!store.firebaseReady);
  const [isAdmin, setIsAdmin] = useState(false);
  const [accessRequest, setAccessRequest] = useState<AccessRequest | null>(null);
  const [accessLoading, setAccessLoading] = useState(false);
  const [demoMode, setDemoMode] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [previewGate, setPreviewGate] = useState<'welcome' | 'gated' | null>(null);
  const [manualUpgradeOpen, setManualUpgradeOpen] = useState(false);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [headerFarmDraft, setHeaderFarmDraft] = useState('');

  const [aiSheet, setAiSheet] = useState<{ open: boolean; mode: 'voice' | 'text' | 'camera' }>({
    open: false,
    mode: 'voice'
  });
  const [settingsSheet, setSettingsSheet] = useState<{ open: boolean; tab: 'settings' | 'audit' }>({
    open: false,
    tab: 'settings'
  });
  const [yieldModalOpen, setYieldModalOpen] = useState(false);
  const [sheetModal, setSheetModal] = useState<{
    open: boolean;
    kind: ImportEntityKind;
    method?: ImportMethodTab;
  }>({
    open: false,
    kind: 'customers',
    method: 'link'
  });
  const [demosSheetOpen, setDemosSheetOpen] = useState(false);
  const [guideMode, setGuideMode] = useState<VoiceGuideMode>('auto');
  const [activeTour, setActiveTour] = useState<{
    guide: VoiceGuide<MSFarmsGuideAction>;
    stepIndex: number;
  } | null>(null);

  const applyTourStep = React.useCallback((guide: VoiceGuide<MSFarmsGuideAction>, idx: number) => {
    const step = guide.steps[idx];
    if (!step) return;
    const act = step.action;
    if (act) {
      setTab(act.tab);
      if (act.tab === 'herd' && act.subTab) setHerdInitialSubTab(act.subTab as HerdSubTab);
      if (act.tab === 'money' && act.subTab) setMoneyInitialSubTab(act.subTab as MoneySubTab);

      setYieldModalOpen(act.openModal === 'yield');
      setAiSheet((prev) => ({ ...prev, open: act.openModal === 'ai', mode: 'voice' }));
      setSettingsSheet((prev) => ({ ...prev, open: act.openModal === 'settings', tab: 'settings' }));
      if (act.openModal === 'sheet-link' || act.openModal === 'sheet-paste' || act.openModal === 'sheet-photo') {
        const m: ImportMethodTab =
          act.openModal === 'sheet-photo' ? 'photo' : act.openModal === 'sheet-paste' ? 'paste' : 'link';
        setSheetModal({ open: true, kind: 'customers', method: m });
      } else {
        setSheetModal((s) => ({ ...s, open: false }));
      }
    }
    setActiveTour({ guide, stepIndex: idx });
  }, []);

  const exitTour = React.useCallback(() => {
    setActiveTour(null);
    setYieldModalOpen(false);
    setAiSheet((prev) => ({ ...prev, open: false }));
    setSettingsSheet((prev) => ({ ...prev, open: false }));
    setSheetModal((s) => ({ ...s, open: false }));
  }, []);

  // Track unseen Activity History count (clears to 0 as soon as user opens Activity Log!)
  const LAST_SEEN_AUDIT_KEY = 'ms_farms_last_seen_audit_v1';
  const [lastSeenAuditId, setLastSeenAuditId] = useState<string>(() => {
    try {
      return localStorage.getItem(LAST_SEEN_AUDIT_KEY) || '';
    } catch {
      return '';
    }
  });

  const unseenAuditCount = React.useMemo(() => {
    const list = store.data.audit;
    if (list.length === 0) return 0;
    if (!lastSeenAuditId) return list.length;
    const idx = list.findIndex((a) => a.id === lastSeenAuditId);
    return idx === -1 ? list.length : idx;
  }, [store.data.audit, lastSeenAuditId]);

  const markAuditSeen = React.useCallback(() => {
    const latestId = store.data.audit[0]?.id || '';
    if (!latestId) return;
    setLastSeenAuditId(latestId);
    try {
      localStorage.setItem(LAST_SEEN_AUDIT_KEY, latestId);
    } catch {
      // ignore
    }
  }, [store.data.audit]);

  useEffect(() => {
    const unsub = subscribeSaasConfig((cfg) => {
      setSaasConfig(cfg);
      setSaasConfigReady(true);
    });
    return unsub;
  }, [store.firebaseReady]);

  useEffect(() => {
    if (!store.firebaseReady || !store.cloudUser) {
      setIsAdmin(false);
      setAccessRequest(null);
      setAccessLoading(false);
      return;
    }
    if (!saasConfigReady) return;

    let cancelled = false;
    setAccessLoading(true);
    const user = store.cloudUser;

    checkIsAdminEmail(user.email)
      .then((adm) => {
        if (!cancelled) setIsAdmin(adm);
      })
      .catch(() => {
        if (!cancelled) setIsAdmin(false);
      });

    ensureInitialAccessRequest(user, saasConfig, store.data.settings.farmName).catch(() => {
      // handled cleanly by live listener
    });

    const unsub = subscribeMyAccess(user.uid, (req) => {
      if (cancelled) return;
      setAccessRequest(req);
      setAccessLoading(false);
      if (req?.assignedSheetUrl && !store.data.settings.googleSheetUrl) {
        store.updateSettings({ googleSheetUrl: req.assignedSheetUrl });
      }
    });

    return () => {
      cancelled = true;
      unsub();
    };
  }, [store.firebaseReady, store.cloudUser?.uid, saasConfigReady]);

  const accessEval = evaluateAccess(accessRequest, isAdmin);
  const isMorning = store.activeSession === 'morning';
  const farmName = (store.data.settings.farmName || 'MS Farms').trim() || 'MS Farms';
  const farmInitials = React.useMemo(() => {
    const parts = farmName.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return farmName.slice(0, 2).toUpperCase() || 'MS';
  }, [farmName]);
  const isViewingPastOrFuture = store.activeDate !== todayISO();

  const openDateProfilePicker = () => {
    setHeaderFarmDraft(farmName);
    setDatePickerOpen(true);
  };

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    try {
      await store.connectGoogleCloud();
      setDemoMode(false);
      setPreviewGate(null);
      setManualUpgradeOpen(false);
    } finally {
      setSigningIn(false);
    }
  };

  // Preview or Live Auth / Approval / Renewal Gate
  const shouldShowWelcome = previewGate === 'welcome' || (store.firebaseReady && !store.cloudUser && !demoMode);
  const shouldShowGated =
    previewGate === 'gated' ||
    manualUpgradeOpen ||
    (store.firebaseReady && Boolean(store.cloudUser) && !accessLoading && !accessEval.active);

  if (shouldShowWelcome || shouldShowGated) {
    const isPreviewOnly = previewGate !== null;
    return (
      <div className="relative">
        {(isPreviewOnly || manualUpgradeOpen) && (
          <div className="fixed top-3 right-3 z-50">
            <button
              type="button"
              onClick={() => {
                setPreviewGate(null);
                setManualUpgradeOpen(false);
              }}
              className="h-9 px-3.5 rounded-full text-[12px] font-semibold text-[#FFFDF9] press"
              style={{ background: 'var(--ink)', boxShadow: '0 6px 16px rgba(23,34,26,0.28)' }}
            >
              {isPreviewOnly ? '← Exit Preview' : '← Back to App'}
            </button>
          </div>
        )}
        <AuthGateView
          mode={shouldShowWelcome ? 'welcome' : 'gated'}
          firebaseReady={store.firebaseReady}
          saasConfig={saasConfig}
          accessRequest={
            previewGate === 'gated'
              ? {
                  uid: 'preview-user',
                  email: 'farmer@gmail.com',
                  displayName: 'Demo Farm Owner',
                  farmName: farmName,
                  phone: '9848012345',
                  status: 'pending',
                  plan: 'trial',
                  createdAt: new Date().toISOString(),
                  expiresAtMs: Date.now() - 1000,
                  updatedAt: new Date().toISOString()
                }
              : accessRequest
          }
          evaluation={
            previewGate === 'gated'
              ? { active: false, reason: 'expired', daysLeft: 0 }
              : manualUpgradeOpen
                ? { active: false, reason: 'expired', daysLeft: accessEval.daysLeft }
                : accessEval
          }
          userEmail={store.cloudUser?.email || 'farmer@gmail.com'}
          userName={store.cloudUser?.displayName || farmName}
          signingIn={signingIn}
          onSignInGoogle={handleGoogleSignIn}
          onEnterDemo={() => {
            setPreviewGate(null);
            setManualUpgradeOpen(false);
            setDemoMode(true);
          }}
          onSubmitPaymentProof={async (input) => {
            if (previewGate === 'gated' || !store.cloudUser) {
              store.showToast('Preview mode: UTR proof saved (connect Firebase for live approval)');
              return;
            }
            await submitOwnerPaymentProof(store.cloudUser.uid, input);
          }}
          onSignOut={async () => {
            setPreviewGate(null);
            setManualUpgradeOpen(false);
            await store.disconnectGoogleCloud();
          }}
          onShowToast={(msg) => store.showToast(msg)}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex justify-center" style={{ background: 'var(--canvas)' }}>
      {/* Mobile-first App Column */}
      <div
        className="w-full max-w-[460px] min-h-screen flex flex-col relative sm:border-x sm:border-[var(--hairline)]"
        style={{ background: 'var(--canvas)' }}
      >
        {/* Clean Single-Farm Sticky Top Header */}
        <header
          className="sticky top-0 z-30 px-4 py-2.5 border-b"
          style={{
            background: 'rgba(247, 242, 232, 0.94)',
            backdropFilter: 'blur(16px)',
            WebkitBackdropFilter: 'blur(16px)',
            borderColor: 'rgba(230, 220, 200, 0.85)'
          }}
        >
          <div className="flex items-center justify-between gap-2 min-h-[42px]">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => {
                  if (isAdmin) setAdminOpen(true);
                  else setTab('today');
                }}
                className="relative w-9 h-9 rounded-[11px] flex items-center justify-center shrink-0 font-serif-display text-[14px] font-bold text-[#FFFDF9] press"
                style={{
                  background: 'linear-gradient(155deg, #243428 0%, #17221A 100%)',
                  boxShadow: '0 2px 8px rgba(23,34,26,0.22)'
                }}
                title={isAdmin ? 'Open Founder Console' : farmName}
              >
                {farmInitials}
                {isAdmin && (
                  <span
                    className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-[#F7F2E8]"
                    style={{ background: 'var(--emerald)' }}
                  />
                )}
              </button>
              <div className="leading-tight min-w-0">
                <button
                  type="button"
                  onClick={openDateProfilePicker}
                  className="font-serif-display text-[18px] font-bold tracking-tight text-[var(--ink)] truncate block text-left hover:opacity-80 press"
                  title="Tap to change Farm Name or Date"
                >
                  {farmName}
                </button>
                <button
                  type="button"
                  onClick={openDateProfilePicker}
                  className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--ink-soft)] hover:text-[var(--ink)] press"
                  title="Tap to change Date or Morning / Evening"
                >
                  {isMorning ? (
                    <Sun className="w-3.5 h-3.5 text-[#D98E12]" />
                  ) : (
                    <Moon className="w-3.5 h-3.5 text-[var(--buffalo)]" />
                  )}
                  <span className="truncate">
                    {formatDateShort(store.activeDate)} · {isMorning ? 'Morning' : 'Evening'}
                  </span>
                  <ChevronDown className="w-3 h-3 opacity-60 shrink-0" />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                data-tour="header-sheet"
                onClick={() => setSheetModal({ open: true, kind: 'customers', method: 'link' })}
                className="h-9 px-3 rounded-full text-[12px] font-semibold inline-flex items-center gap-1.5 press"
                style={{
                  background: 'var(--porcelain)',
                  border: '1px solid var(--hairline)',
                  color: 'var(--emerald)'
                }}
                title="Import Customers & Sheet Sync"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Sheet</span>
              </button>

              <button
                onClick={() => setDemosSheetOpen(true)}
                className="w-9 h-9 rounded-full flex items-center justify-center press"
                style={{
                  background: 'var(--porcelain)',
                  border: '1px solid var(--hairline)',
                  color: 'var(--ink-soft)'
                }}
                title="Interactive Guides (10 Demos)"
                aria-label="Interactive Guides"
              >
                <HelpCircle className="w-4 h-4" />
              </button>

              <button
                onClick={() => {
                  markAuditSeen();
                  setSettingsSheet({ open: true, tab: 'audit' });
                }}
                className="relative w-9 h-9 rounded-full flex items-center justify-center press"
                style={{
                  background: 'var(--porcelain)',
                  border: '1px solid var(--hairline)',
                  color: 'var(--ink-soft)'
                }}
                title="Activity History & Undo"
                aria-label="Activity History"
              >
                <History className="w-4 h-4" />
                {unseenAuditCount > 0 && (
                  <span
                    className="absolute -top-0.5 -right-0.5 min-w-[17px] h-[17px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center tabular"
                    style={{ background: 'var(--gold)', color: 'var(--ink)' }}
                  >
                    {unseenAuditCount}
                  </span>
                )}
              </button>

              <button
                onClick={() => setSettingsSheet({ open: true, tab: 'settings' })}
                className="w-9 h-9 rounded-full flex items-center justify-center press"
                style={{
                  background: 'var(--porcelain)',
                  border: '1px solid var(--hairline)',
                  color: 'var(--ink-soft)'
                }}
                title="Settings"
                aria-label="Settings"
              >
                <Settings className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>

        {/* 1-Tap PWA Install Banner (auto-hides once installed) */}
        <InstallAppBanner
          showBanner={pwa.showBanner}
          canNativeInstall={pwa.canNativeInstall}
          isIOS={pwa.isIOS}
          isAndroid={pwa.isAndroid}
          isInAppBrowser={pwa.isInAppBrowser}
          guideOpen={pwa.guideOpen}
          onCloseGuide={() => pwa.setGuideOpen(false)}
          onDismissBanner={pwa.dismissBanner}
          onTriggerInstall={async () => {
            const outcome = await pwa.triggerInstall();
            if (outcome === 'accepted') store.showToast('MS Farms app installed! ✓');
          }}
        />

        {/* Demo Mode or Active Trial Countdown Pill */}
        {store.firebaseReady && !store.cloudUser && demoMode && (
          <div className="px-4 pt-2.5">
            <div className="s-tint-gold px-3.5 py-2 flex items-center justify-between gap-2 text-[12px]">
              <span className="font-medium text-[var(--ink)]">Live Demo Mode (sample data)</span>
              <button
                type="button"
                onClick={() => setDemoMode(false)}
                className="px-2.5 py-1 rounded-lg font-semibold text-[#FFFDF9] press"
                style={{ background: 'var(--ink)' }}
              >
                Start Free Trial
              </button>
            </div>
          </div>
        )}

        {/* Active Non-Today Date Banner so owner always knows which date is selected */}
        {isViewingPastOrFuture && (
          <div className="px-4 pt-2.5">
            <div className="s-tint-gold px-3.5 py-2 flex items-center justify-between gap-2 text-[12px]">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--gold-deep)] truncate">
                <Calendar className="w-3.5 h-3.5 shrink-0" />
                Viewing {formatDateShort(store.activeDate)} · {isMorning ? 'Morning' : 'Evening'}
              </span>
              <button
                type="button"
                onClick={() => store.setActiveDate(todayISO())}
                className="px-2.5 py-1 rounded-lg font-semibold text-[#FFFDF9] inline-flex items-center gap-1 shrink-0 press"
                style={{ background: 'var(--ink)' }}
              >
                <RotateCcw className="w-3 h-3" />
                Today
              </button>
            </div>
          </div>
        )}

        {store.firebaseReady && store.cloudUser && accessEval.reason === 'trial' && (
          <div className="px-4 pt-2.5">
            <div className="s-tint-gold px-3.5 py-2 flex items-center justify-between gap-2 text-[12px]">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--gold-deep)]">
                <Clock className="w-3.5 h-3.5" />
                Free Trial · {accessEval.daysLeft} day{accessEval.daysLeft === 1 ? '' : 's'} left
              </span>
              <button
                type="button"
                onClick={() => setManualUpgradeOpen(true)}
                className="px-2.5 py-1 rounded-lg font-semibold text-[#FFFDF9] press"
                style={{ background: 'var(--emerald)' }}
              >
                Upgrade (₹{saasConfig.monthlyPrice})
              </button>
            </div>
          </div>
        )}

        {/* Active Screen */}
        <main className="flex-1 px-4 pt-3.5 pb-[108px]">
          {tab === 'today' && (
            <TodayView
              data={store.data}
              activeDate={store.activeDate}
              setActiveDate={store.setActiveDate}
              activeSession={store.activeSession}
              onNavigateTab={(t, sub) => {
                if (t === 'herd' && sub) setHerdInitialSubTab(sub as HerdSubTab);
                if (t === 'money' && sub) setMoneyInitialSubTab(sub as MoneySubTab);
                setTab(t);
              }}
              onOpenAI={(mode) => setAiSheet({ open: true, mode })}
              onOpenYieldLog={() => setYieldModalOpen(true)}
              onOpenSheetSync={(method) => setSheetModal({ open: true, kind: 'customers', method: method || 'link' })}
              onOpenDemos={() => setDemosSheetOpen(true)}
              onRestoreCustomer={(cid) => store.restoreDeliveryRegular(cid)}
              onCloseSession={() => store.closeAndAdvanceSession()}
            />
          )}

          {tab === 'deliveries' && (
            <DeliveriesView
              data={store.data}
              activeDate={store.activeDate}
              activeSession={store.activeSession}
              onAdjustQty={(cid, delta) => store.adjustDeliveryQty(cid, delta)}
              onToggleOff={(cid) => store.toggleDeliveryOff(cid)}
              onRestoreRegular={(cid) => store.restoreDeliveryRegular(cid)}
              onAddCustomer={store.addCustomer}
              onUpdateCustomer={store.updateCustomer}
              onDeleteCustomer={store.deleteCustomer}
              onOpenSheetSync={() => setSheetModal({ open: true, kind: 'customers' })}
            />
          )}

          {tab === 'herd' && (
            <HerdView
              data={store.data}
              activeDate={store.activeDate}
              initialSubTab={herdInitialSubTab}
              onSubTabHandled={() => setHerdInitialSubTab(undefined)}
              onLogVaccine={store.logVaccine}
              onLogBatchSchedule={store.logBatchSchedule}
              onRescheduleAnimal={store.rescheduleAnimalProtocol}
              onAddAnimal={store.addAnimal}
              onUpdateAnimal={store.updateAnimal}
              onDeleteAnimal={store.deleteAnimal}
              onUpdateBreeding={store.updateAnimalBreeding}
              onUpdateAlertLeadDays={(days) => {
                store.updateSettings({ alertLeadDays: days });
                store.showToast(`Reminder alert window set to ${days} days before due date`);
              }}
              onAddMedicine={store.addMedicine}
              onUpdateMedicine={store.updateMedicine}
              onDeleteMedicine={store.deleteMedicine}
              onOpenSheetSync={() => setSheetModal({ open: true, kind: 'medicines' })}
            />
          )}

          {tab === 'money' && (
            <MoneyView
              data={store.data}
              activeDate={store.activeDate}
              activeSession={store.activeSession}
              initialSubTab={moneyInitialSubTab}
              onSubTabHandled={() => setMoneyInitialSubTab(undefined)}
              onAddExpense={store.addExpense}
              onDeleteExpense={store.deleteExpense}
              onAddExtraIncome={store.addExtraIncome}
              onDeleteExtraIncome={store.deleteExtraIncome}
              onRecordPayment={store.recordPayment}
              onClearMonthPayments={store.clearMonthPayments}
              onMarkBillSent={store.markBillSent}
              onDeleteSavedSheet={(sheetId, jumpToEdit) => {
                store.deleteSavedSheet(sheetId, Boolean(jumpToEdit));
                if (jumpToEdit) setTab('today');
              }}
              onShowToast={(msg) => store.showToast(msg)}
            />
          )}
        </main>

        {/* Floating Undo Toast */}
        {store.toast && (
          <div className="fixed inset-x-0 bottom-[90px] z-[80] flex justify-center px-3.5 pointer-events-none">
            <div
              className="w-full max-w-[432px] rounded-2xl px-4 py-3 flex items-center justify-between gap-2.5 text-[#FFFDF9] pointer-events-auto anim-in"
              style={{ background: 'var(--ink)', boxShadow: '0 14px 32px rgba(23,34,26,0.34)' }}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="w-5 h-5 rounded-full flex items-center justify-center shrink-0"
                  style={{ background: 'var(--emerald)' }}
                >
                  <Check className="w-3 h-3" strokeWidth={2.6} />
                </span>
                <span className="text-[13px] font-medium truncate">{store.toast.message}</span>
              </div>
              {(store.toast.auditId || store.toast.undoFn) && (
                <button
                  onClick={() => {
                    if (store.toast?.undoFn) store.toast.undoFn();
                    else if (store.toast?.auditId) store.undoAudit(store.toast.auditId);
                  }}
                  className="px-3 py-1.5 rounded-full text-[12px] font-bold shrink-0 press"
                  style={{ background: 'var(--gold)', color: 'var(--ink)' }}
                >
                  Undo
                </button>
              )}
            </div>
          </div>
        )}

        {/* Fixed 4-Tab Bottom Navigation + Central AI Voice Orb */}
        <nav
          className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[460px] min-h-[72px] px-2 pt-1.5 pb-[max(8px,env(safe-area-inset-bottom))] grid grid-cols-[1fr_1fr_76px_1fr_1fr] items-center z-30 border-t"
          style={{
            background: 'rgba(255, 253, 249, 0.96)',
            backdropFilter: 'blur(18px)',
            WebkitBackdropFilter: 'blur(18px)',
            borderColor: 'var(--hairline)',
            boxShadow: '0 -4px 20px rgba(28, 38, 30, 0.04)'
          }}
        >
          <NavBtn active={tab === 'today'} label="Today" onClick={() => setTab('today')}>
            <Home className="w-5 h-5" strokeWidth={1.7} />
          </NavBtn>

          <NavBtn active={tab === 'deliveries'} label="Deliveries" tourId="nav-deliveries" onClick={() => setTab('deliveries')}>
            <Milk className="w-5 h-5" strokeWidth={1.7} />
          </NavBtn>

          <div className="relative flex justify-center items-center h-full">
            <span
              className="absolute -top-6 w-[62px] h-[62px] rounded-full border-[1.5px] pointer-events-none orb-ripple"
              style={{ borderColor: 'rgba(229,163,43,0.42)' }}
            />
            <span
              className="absolute -top-6 w-[62px] h-[62px] rounded-full border-[1.5px] pointer-events-none orb-ripple-delay"
              style={{ borderColor: 'rgba(229,163,43,0.42)' }}
            />
            <button
              data-tour="nav-ai-orb"
              onClick={() => setAiSheet({ open: true, mode: 'voice' })}
              className="absolute -top-6 w-[62px] h-[62px] rounded-full flex items-center justify-center text-[#FFFDF9] orb-breathe transition-transform active:scale-90"
              style={{
                border: '4px solid var(--porcelain)',
                background: 'radial-gradient(circle at 32% 28%, #F8CB6A 0%, #E5A32B 55%, #C67F10 100%)',
                boxShadow: 'var(--shadow-orb)'
              }}
              title="Speak, Type, or Scan Bill"
            >
              <Mic className="w-6 h-6" strokeWidth={2} />
            </button>
          </div>

          <NavBtn active={tab === 'herd'} label="Herd" onClick={() => setTab('herd')}>
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M5 9c-1.5-2-2-4-1-5 1.5 0 3 1.2 4 2.5h8c1-1.3 2.5-2.5 4-2.5 1 1 .5 3-1 5" />
              <rect x="5" y="9" width="14" height="10" rx="4.5" />
              <circle cx="9.2" cy="13.5" r="1" fill="currentColor" />
              <circle cx="14.8" cy="13.5" r="1" fill="currentColor" />
              <path d="M9.5 17h5" />
            </svg>
          </NavBtn>

          <NavBtn active={tab === 'money'} label="Money" onClick={() => setTab('money')}>
            <IndianRupee className="w-5 h-5" strokeWidth={1.7} />
          </NavBtn>
        </nav>

        {/* Modals & Sheets */}
        <AISheet
          open={aiSheet.open}
          initialMode={aiSheet.mode}
          data={store.data}
          activeDate={store.activeDate}
          activeSession={store.activeSession}
          shedFilter="all"
          onClose={() => setAiSheet((s) => ({ ...s, open: false }))}
          onCommit={store.commitAIDraft}
          onAddCustomer={store.addCustomer}
          onAddAnimal={store.addAnimal}
          onUpdateSettings={store.updateSettings}
          onShowToast={(msg) => store.showToast(msg)}
        />

        <SettingsAuditSheet
          open={settingsSheet.open}
          initialTab={settingsSheet.tab}
          data={store.data}
          cloudUser={store.cloudUser}
          firebaseReady={store.firebaseReady}
          syncStatus={store.syncStatus}
          isAppInstalled={pwa.isInstalled}
          canNativeInstall={pwa.canNativeInstall}
          isAdmin={isAdmin}
          onInstallApp={async () => {
            setSettingsSheet((s) => ({ ...s, open: false }));
            const outcome = await pwa.triggerInstall();
            if (outcome === 'accepted') store.showToast('MS Farms app installed! ✓');
          }}
          onOpenAdminPanel={() => {
            setSettingsSheet((s) => ({ ...s, open: false }));
            setAdminOpen(true);
          }}
          onPreviewAuthGate={(mode) => {
            setSettingsSheet((s) => ({ ...s, open: false }));
            setPreviewGate(mode);
          }}
          onClose={() => setSettingsSheet((s) => ({ ...s, open: false }))}
          onUpdateSettings={store.updateSettings}
          onUndoAudit={store.undoAudit}
          onMarkAuditSeen={markAuditSeen}
          onResetDemo={store.resetToDemoData}
          onResetClean={store.resetToCleanFarm}
          onClearSelective={store.clearSelectiveData}
          onImportJson={store.importJsonBackup}
          onConnectCloud={store.connectGoogleCloud}
          onDisconnectCloud={store.disconnectGoogleCloud}
          onOpenSheetSync={() => {
            setSettingsSheet((s) => ({ ...s, open: false }));
            setSheetModal({ open: true, kind: 'customers', method: 'link' });
          }}
          onOpenDemos={() => {
            setSettingsSheet((s) => ({ ...s, open: false }));
            setDemosSheetOpen(true);
          }}
          onShowToast={(msg) => store.showToast(msg)}
        />

        <VoiceGuideCatalogSheet
          open={demosSheetOpen}
          guides={GUIDED_DEMOS}
          categories={GUIDE_CATEGORIES}
          defaultMode={guideMode}
          onDefaultModeChange={setGuideMode}
          onClose={() => setDemosSheetOpen(false)}
          onSelectGuide={(guide, chosenMode) => {
            setGuideMode(chosenMode);
            applyTourStep(guide, 0);
          }}
        />

        <VoiceGuidePlayer
          guide={activeTour?.guide || null}
          stepIndex={activeTour?.stepIndex || 0}
          mode={guideMode}
          modalOpen={sheetModal.open || aiSheet.open || yieldModalOpen || settingsSheet.open || datePickerOpen}
          onModeChange={setGuideMode}
          onStepChange={(idx) => {
            if (activeTour) applyTourStep(activeTour.guide, idx);
          }}
          onClose={exitTour}
        />

        {/* Quick Header Calendar, Session & Farm Name Modal */}
        <ModalSheet
          open={datePickerOpen}
          onClose={() => setDatePickerOpen(false)}
          title="Farm Name, Date & Session"
          subtitle="Pick any calendar date, switch Morning/Evening, or rename your farm"
          footer={
            <button
              type="button"
              onClick={() => {
                const clean = headerFarmDraft.trim() || 'MS Farms';
                if (clean !== farmName) {
                  store.updateSettings({ farmName: clean });
                  store.showToast(`Farm name updated to ${clean} ✓`);
                }
                setDatePickerOpen(false);
              }}
              className="w-full h-11 rounded-[12px] text-[14.5px] font-semibold text-[#FFFDF9] press"
              style={{ background: 'var(--emerald)' }}
            >
              Done
            </button>
          }
        >
          <div className="space-y-4">
            {/* Farm Profile Name */}
            <div className="s-card p-3.5 space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-faint)] block">
                Your Dairy / Farm Name
              </label>
              <input
                type="text"
                maxLength={80}
                value={headerFarmDraft}
                placeholder="MS Farms"
                onChange={(e) => setHeaderFarmDraft(e.target.value)}
                className="ms-input text-[15px] font-semibold"
              />
              <div className="text-[11.5px] text-[var(--ink-soft)]">
                Shown in the app header, WhatsApp bills &amp; exported sheets.
              </div>
            </div>

            {/* Calendar Date Picker + Quick Jumps */}
            <div className="s-card p-3.5 space-y-2.5">
              <label className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-faint)] block">
                Ledger Calendar Date
              </label>
              <input
                type="date"
                value={store.activeDate}
                onChange={(e) => {
                  if (e.target.value) store.setActiveDate(e.target.value);
                }}
                className="ms-input text-[15px] font-semibold tabular"
              />
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => store.setActiveDate(addDaysISO(todayISO(), -1))}
                  className="h-9 rounded-[10px] text-[12.5px] font-semibold press"
                  style={{
                    background: store.activeDate === addDaysISO(todayISO(), -1) ? 'var(--ink)' : 'var(--canvas-deep)',
                    color: store.activeDate === addDaysISO(todayISO(), -1) ? '#FFFDF9' : 'var(--ink)'
                  }}
                >
                  Yesterday
                </button>
                <button
                  type="button"
                  onClick={() => store.setActiveDate(todayISO())}
                  className="h-9 rounded-[10px] text-[12.5px] font-semibold press"
                  style={{
                    background: store.activeDate === todayISO() ? 'var(--emerald)' : 'var(--canvas-deep)',
                    color: store.activeDate === todayISO() ? '#FFFDF9' : 'var(--ink)'
                  }}
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => store.setActiveDate(addDaysISO(todayISO(), 1))}
                  className="h-9 rounded-[10px] text-[12.5px] font-semibold press"
                  style={{
                    background: store.activeDate === addDaysISO(todayISO(), 1) ? 'var(--ink)' : 'var(--canvas-deep)',
                    color: store.activeDate === addDaysISO(todayISO(), 1) ? '#FFFDF9' : 'var(--ink)'
                  }}
                >
                  Tomorrow
                </button>
              </div>
            </div>

            {/* Session Toggle */}
            <div className="s-card p-3.5 space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-faint)]">
                Delivery Session
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => store.setActiveSession('morning')}
                  className="h-11 rounded-[12px] text-[13.5px] font-semibold inline-flex items-center justify-center gap-1.5 press"
                  style={{
                    background: isMorning ? 'var(--gold-wash)' : 'var(--canvas)',
                    border: `1.5px solid ${isMorning ? 'var(--gold)' : 'var(--hairline)'}`,
                    color: isMorning ? 'var(--gold-deep)' : 'var(--ink-soft)'
                  }}
                >
                  <Sun className="w-4 h-4" />
                  Morning
                </button>
                <button
                  type="button"
                  onClick={() => store.setActiveSession('evening')}
                  className="h-11 rounded-[12px] text-[13.5px] font-semibold inline-flex items-center justify-center gap-1.5 press"
                  style={{
                    background: !isMorning ? 'var(--buffalo-wash)' : 'var(--canvas)',
                    border: `1.5px solid ${!isMorning ? 'var(--buffalo)' : 'var(--hairline)'}`,
                    color: !isMorning ? 'var(--buffalo)' : 'var(--ink-soft)'
                  }}
                >
                  <Moon className="w-4 h-4" />
                  Evening
                </button>
              </div>
            </div>
          </div>
        </ModalSheet>

        <AdminPanelSheet
          open={adminOpen}
          isLiveCloud={store.firebaseReady && isAdmin}
          currentAdminEmail={store.cloudUser?.email || 'founder@gmail.com'}
          saasConfig={saasConfig}
          onConfigUpdated={setSaasConfig}
          onClose={() => setAdminOpen(false)}
          onShowToast={(msg) => store.showToast(msg)}
        />

        <YieldLogModal
          open={yieldModalOpen}
          data={store.data}
          activeDate={store.activeDate}
          activeSession={store.activeSession}
          onClose={() => setYieldModalOpen(false)}
          onSave={(b, c) => store.setMilkYield(b, c)}
        />

        <PasteImportSheet
          open={sheetModal.open}
          kind={sheetModal.kind}
          initialMethod={sheetModal.method || 'link'}
          existingCustomerCount={store.data.customers.length}
          sheetUrl={store.data.settings.googleSheetUrl || accessRequest?.assignedSheetUrl || ''}
          lastSync={store.data.settings.googleSheetLastSync || ''}
          masterSheetCopyUrl={saasConfig.masterSheetCopyUrl}
          geminiApiKey={store.data.settings.geminiApiKey}
          onSaveSheetUrl={(url) => store.updateSettings({ googleSheetUrl: url })}
          onClose={() => setSheetModal((s) => ({ ...s, open: false }))}
          onImportCustomers={(items, mode) => {
            store.upsertCustomersBatch(items, mode);
            setTab('deliveries');
          }}
          onImportMedicines={store.upsertMedicinesBatch}
        />
      </div>
    </div>
  );
}

const NavBtn: React.FC<{
  active: boolean;
  label: string;
  tourId?: string;
  onClick: () => void;
  children: React.ReactNode;
}> = ({ active, label, tourId, onClick, children }) => (
  <button
    data-tour={tourId}
    onClick={onClick}
    className="flex flex-col items-center justify-center gap-0.5 py-1 transition-transform active:scale-90"
    style={{ color: active ? 'var(--ink)' : 'var(--ink-faint)' }}
  >
    {children}
    <span
      className="text-[11px]"
      style={{
        color: active ? 'var(--gold-deep)' : 'var(--ink-faint)',
        fontWeight: active ? 600 : 500
      }}
    >
      {label}
    </span>
    <span
      className="w-1 h-1 rounded-full transition-all duration-200"
      style={{
        background: 'var(--gold)',
        opacity: active ? 1 : 0,
        transform: active ? 'scale(1)' : 'scale(0)'
      }}
    />
  </button>
);
