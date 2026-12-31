import React, { useState } from 'react';
import {
  Check,
  FileSpreadsheet,
  History,
  Home,
  IndianRupee,
  Mic,
  Milk,
  Moon,
  Settings,
  Sun
} from 'lucide-react';
import type { TabId } from './types';
import { useFarmStore } from './store/useFarmStore';
import { TodayView } from './components/TodayView';
import { DeliveriesView } from './components/DeliveriesView';
import { HerdView, type HerdSubTab } from './components/HerdView';
import { MoneyView, type MoneySubTab } from './components/MoneyView';
import { AISheet } from './components/AISheet';
import { SettingsAuditSheet } from './components/SettingsAuditSheet';
import { YieldLogModal } from './components/YieldLogModal';
import { PasteImportSheet, type ImportEntityKind } from './components/PasteImportSheet';
import { formatDateShort } from './utils/farmMath';

export default function App() {
  const store = useFarmStore();
  const [tab, setTab] = useState<TabId>('today');
  const [herdInitialSubTab, setHerdInitialSubTab] = useState<HerdSubTab | undefined>(undefined);
  const [moneyInitialSubTab, setMoneyInitialSubTab] = useState<MoneySubTab | undefined>(undefined);

  const [aiSheet, setAiSheet] = useState<{ open: boolean; mode: 'voice' | 'text' | 'camera' }>({
    open: false,
    mode: 'voice'
  });
  const [settingsSheet, setSettingsSheet] = useState<{ open: boolean; tab: 'settings' | 'audit' }>({
    open: false,
    tab: 'settings'
  });
  const [yieldModalOpen, setYieldModalOpen] = useState(false);
  const [sheetModal, setSheetModal] = useState<{ open: boolean; kind: ImportEntityKind }>({
    open: false,
    kind: 'customers'
  });

  const isMorning = store.activeSession === 'morning';
  const farmName = store.data.settings.farmName || 'MS Farms';

  return (
    <div className="min-h-screen flex justify-center" style={{ background: 'var(--canvas)' }}>
      {/* Mobile-first App Column */}
      <div
        className="w-full max-w-[460px] min-h-screen flex flex-col relative sm:border-x sm:border-[var(--hairline)]"
        style={{ background: 'var(--canvas)' }}
      >
        {/* Clean Single-Farm Sticky Top Header */}
        <header
          className="sticky top-0 z-30 px-4 py-3 border-b"
          style={{
            background: 'rgba(247, 242, 232, 0.92)',
            backdropFilter: 'blur(16px)',
            WebkitBackdropFilter: 'blur(16px)',
            borderColor: 'rgba(230, 220, 200, 0.85)'
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 font-serif-display text-sm font-bold text-[#FFFDF9]"
                style={{
                  background: 'linear-gradient(145deg, #27382B 0%, #17221A 100%)',
                  boxShadow: '0 2px 6px rgba(30,42,33,0.2)'
                }}
              >
                MS
              </div>
              <div className="leading-tight min-w-0">
                <div className="font-serif-display text-[17px] font-bold tracking-tight text-[var(--ink)] truncate">
                  {farmName}
                </div>
                <button
                  onClick={() => store.setActiveSession(isMorning ? 'evening' : 'morning')}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--ink-soft)] hover:text-[var(--ink)]"
                  title="Tap to switch Morning / Evening"
                >
                  {isMorning ? (
                    <Sun className="w-3 h-3 text-[#D98E12]" />
                  ) : (
                    <Moon className="w-3 h-3 text-[var(--buffalo)]" />
                  )}
                  <span className="truncate">
                    {formatDateShort(store.activeDate)} · {isMorning ? 'Morning' : 'Evening'}
                  </span>
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                onClick={() => setSheetModal({ open: true, kind: 'customers' })}
                className="h-8 px-2.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1 transition-transform active:scale-95"
                style={{
                  background: 'var(--porcelain)',
                  border: '1px solid var(--hairline)',
                  color: 'var(--emerald)'
                }}
                title="Google Sheet Sync"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Sheet</span>
              </button>

              <button
                onClick={() => setSettingsSheet({ open: true, tab: 'audit' })}
                className="relative w-8 h-8 rounded-full flex items-center justify-center transition-transform active:scale-90"
                style={{
                  background: 'var(--porcelain)',
                  border: '1px solid var(--hairline)',
                  color: 'var(--ink-soft)'
                }}
                title="Activity History & Undo"
              >
                <History className="w-4 h-4" />
                {store.data.audit.length > 0 && (
                  <span
                    className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full text-[10px] font-bold flex items-center justify-center tabular"
                    style={{ background: 'var(--gold)', color: 'var(--ink)' }}
                  >
                    {store.data.audit.length}
                  </span>
                )}
              </button>

              <button
                onClick={() => setSettingsSheet({ open: true, tab: 'settings' })}
                className="w-8 h-8 rounded-full flex items-center justify-center transition-transform active:scale-90"
                style={{
                  background: 'var(--porcelain)',
                  border: '1px solid var(--hairline)',
                  color: 'var(--ink-soft)'
                }}
                title="Settings"
              >
                <Settings className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>

        {/* Active Screen */}
        <main className="flex-1 px-4 pt-3 pb-28">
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
              onOpenSheetSync={() => setSheetModal({ open: true, kind: 'customers' })}
            />
          )}

          {tab === 'herd' && (
            <HerdView
              data={store.data}
              initialSubTab={herdInitialSubTab}
              onSubTabHandled={() => setHerdInitialSubTab(undefined)}
              onLogVaccine={store.logVaccine}
              onLogBatchSchedule={store.logBatchSchedule}
              onRescheduleAnimal={store.rescheduleAnimalProtocol}
              onAddAnimal={store.addAnimal}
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
              onShowToast={(msg) => store.showToast(msg)}
            />
          )}
        </main>

        {/* Floating Undo Toast */}
        {store.toast && (
          <div className="fixed left-1/2 -translate-x-1/2 bottom-[86px] w-[calc(100%-28px)] max-w-[432px] z-40 anim-in">
            <div
              className="rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-[#FFFDF9]"
              style={{ background: 'var(--ink)', boxShadow: '0 12px 28px rgba(30,42,33,0.32)' }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-5 h-5 rounded-full flex items-center justify-center shrink-0"
                  style={{ background: 'var(--emerald)' }}
                >
                  <Check className="w-3 h-3" strokeWidth={2.6} />
                </span>
                <span className="text-xs font-medium truncate">{store.toast.message}</span>
              </div>
              {store.toast.auditId && (
                <button
                  onClick={() => store.undoAudit(store.toast!.auditId!)}
                  className="px-2.5 py-1 rounded-full text-xs font-bold shrink-0"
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
          className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[460px] h-[74px] px-2 pb-2 grid grid-cols-[1fr_1fr_76px_1fr_1fr] items-center z-30 border-t"
          style={{
            background: 'rgba(255, 253, 249, 0.94)',
            backdropFilter: 'blur(18px)',
            WebkitBackdropFilter: 'blur(18px)',
            borderColor: 'var(--hairline)'
          }}
        >
          <NavBtn active={tab === 'today'} label="Today" onClick={() => setTab('today')}>
            <Home className="w-5 h-5" strokeWidth={1.7} />
          </NavBtn>

          <NavBtn active={tab === 'deliveries'} label="Deliveries" onClick={() => setTab('deliveries')}>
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
          onClose={() => setSettingsSheet((s) => ({ ...s, open: false }))}
          onUpdateSettings={store.updateSettings}
          onUndoAudit={store.undoAudit}
          onResetDemo={store.resetToDemoData}
          onResetClean={store.resetToCleanFarm}
          onImportJson={store.importJsonBackup}
          onConnectCloud={store.connectGoogleCloud}
          onDisconnectCloud={store.disconnectGoogleCloud}
          onOpenSheetSync={() => {
            setSettingsSheet((s) => ({ ...s, open: false }));
            setSheetModal({ open: true, kind: 'customers' });
          }}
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
          sheetUrl={store.data.settings.googleSheetUrl || ''}
          lastSync={store.data.settings.googleSheetLastSync || ''}
          onSaveSheetUrl={(url) => store.updateSettings({ googleSheetUrl: url })}
          onClose={() => setSheetModal((s) => ({ ...s, open: false }))}
          onImportCustomers={store.upsertCustomersBatch}
          onImportMedicines={store.upsertMedicinesBatch}
        />
      </div>
    </div>
  );
}

const NavBtn: React.FC<{
  active: boolean;
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}> = ({ active, label, onClick, children }) => (
  <button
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
