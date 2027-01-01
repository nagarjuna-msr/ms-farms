import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  FileSpreadsheet,
  MessageCircle,
  Plus,
  Trash2
} from 'lucide-react';
import type { AccessRequest, AdminRecord, SaasConfig } from '../types';
import {
  addAdminEmail,
  adminUpdateFarmAccess,
  evaluateAccess,
  listAdminRecords,
  removeAdminEmail,
  saveSaasConfig,
  subscribeAllAccessRequests
} from '../services/saasService';
import { ModalSheet } from './ModalSheet';
import { ChipRail, UnderlineTabs } from './UIPrimitives';

interface AdminPanelSheetProps {
  open: boolean;
  isLiveCloud: boolean;
  currentAdminEmail: string;
  saasConfig: SaasConfig;
  onConfigUpdated: (cfg: SaasConfig) => void;
  onClose: () => void;
  onShowToast: (msg: string) => void;
}

const DAY_MS = 24 * 60 * 60 * 1000;
type FarmFilter = 'all' | 'pending' | 'trial' | 'approved' | 'expired';

function formatExpiry(req: AccessRequest): string {
  if (req.plan === 'lifetime' && req.status === 'approved') return 'Lifetime';
  if (!req.expiresAtMs) return 'Not active';
  return new Date(req.expiresAtMs).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
}

export const AdminPanelSheet: React.FC<AdminPanelSheetProps> = ({
  open,
  isLiveCloud,
  currentAdminEmail,
  saasConfig,
  onConfigUpdated,
  onClose,
  onShowToast
}) => {
  const [tab, setTab] = useState<'farms' | 'pricing'>('farms');
  const [filter, setFilter] = useState<FarmFilter>('all');
  const [requests, setRequests] = useState<AccessRequest[]>([]);
  const [sheetDrafts, setSheetDrafts] = useState<Record<string, string>>({});
  const [savingUid, setSavingUid] = useState<string | null>(null);

  const [cfgDraft, setCfgDraft] = useState<SaasConfig>(saasConfig);
  const [savingCfg, setSavingCfg] = useState(false);

  const [admins, setAdmins] = useState<AdminRecord[]>([]);
  const [newAdminEmail, setNewAdminEmail] = useState('');

  useEffect(() => {
    if (!open) return;
    setCfgDraft(saasConfig);
    const unsub = subscribeAllAccessRequests((list) => {
      setRequests(list);
    });
    if (isLiveCloud) {
      listAdminRecords()
        .then(setAdmins)
        .catch(() => setAdmins([]));
    }
    return unsub;
  }, [open, saasConfig, isLiveCloud]);

  const counts = useMemo(() => {
    let pending = 0;
    let trial = 0;
    let approved = 0;
    let expired = 0;
    for (const r of requests) {
      const ev = evaluateAccess(r, false);
      if (ev.reason === 'pending') pending++;
      else if (ev.reason === 'trial') trial++;
      else if (ev.reason === 'approved') approved++;
      else expired++;
    }
    return { pending, trial, approved, expired, all: requests.length };
  }, [requests]);

  const filteredRequests = useMemo(() => {
    return requests.filter((r) => {
      const ev = evaluateAccess(r, false);
      if (filter === 'all') return true;
      if (filter === 'pending') return ev.reason === 'pending';
      if (filter === 'trial') return ev.reason === 'trial';
      if (filter === 'approved') return ev.reason === 'approved';
      return ev.reason === 'expired' || ev.reason === 'suspended';
    });
  }, [requests, filter]);

  const handleQuickAction = async (
    req: AccessRequest,
    kind: 'approve30' | 'approve90' | 'approve365' | 'lifetime' | 'suspend'
  ) => {
    setSavingUid(req.uid);
    try {
      const baseMs = Math.max(Date.now(), req.expiresAtMs || 0);
      if (kind === 'suspend') {
        await adminUpdateFarmAccess(req.uid, { status: 'suspended' });
        onShowToast(`Paused ${req.farmName}`);
      } else if (kind === 'lifetime') {
        await adminUpdateFarmAccess(req.uid, {
          status: 'approved',
          plan: 'lifetime',
          expiresAtMs: Date.now() + 3650 * DAY_MS
        });
        onShowToast(`Approved ${req.farmName} (Lifetime) ✓`);
      } else {
        const addDays = kind === 'approve365' ? 365 : kind === 'approve90' ? 90 : 30;
        const plan = kind === 'approve365' ? 'yearly' : 'monthly';
        await adminUpdateFarmAccess(req.uid, {
          status: 'approved',
          plan,
          expiresAtMs: baseMs + addDays * DAY_MS
        });
        onShowToast(`Approved ${req.farmName} (+${addDays} days) ✓`);
      }
      if (!isLiveCloud) {
        subscribeAllAccessRequests(setRequests)();
      }
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Update failed');
    } finally {
      setSavingUid(null);
    }
  };

  const handleSaveSheetForFarm = async (req: AccessRequest) => {
    const url = (sheetDrafts[req.uid] ?? req.assignedSheetUrl ?? '').trim();
    setSavingUid(req.uid);
    try {
      await adminUpdateFarmAccess(req.uid, { assignedSheetUrl: url });
      onShowToast(`Sheet linked for ${req.farmName} ✓`);
      if (!isLiveCloud) subscribeAllAccessRequests(setRequests)();
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Could not save sheet URL');
    } finally {
      setSavingUid(null);
    }
  };

  const handleSaveConfig = async () => {
    setSavingCfg(true);
    try {
      await saveSaasConfig(cfgDraft);
      onConfigUpdated(cfgDraft);
      onShowToast('Live pricing & setup updated ✓');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Could not save config');
    } finally {
      setSavingCfg(false);
    }
  };

  const handleAddAdmin = async () => {
    const email = newAdminEmail.trim().toLowerCase();
    if (!email || !email.includes('@')) {
      onShowToast('Enter a valid Gmail address');
      return;
    }
    try {
      await addAdminEmail(email, currentAdminEmail || 'founder');
      setNewAdminEmail('');
      setAdmins(await listAdminRecords());
      onShowToast(`Added admin: ${email}`);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Could not add admin');
    }
  };

  return (
    <ModalSheet
      open={open}
      onClose={onClose}
      title="Founder Console"
      subtitle={isLiveCloud ? currentAdminEmail : 'Demo Preview Mode'}
      maxHeightClass="h-[92dvh]"
      footer={
        tab === 'pricing' ? (
          <button
            type="button"
            disabled={savingCfg}
            onClick={() => void handleSaveConfig()}
            className="w-full h-11 rounded-[12px] text-[14.5px] font-semibold text-[#FFFDF9] press disabled:opacity-60"
            style={{ background: '#18241C' }}
          >
            {savingCfg ? 'Saving...' : 'Save Live Settings'}
          </button>
        ) : undefined
      }
    >
      <div className="space-y-4">
        {/* Clean 3-Column Monochrome KPI Strip */}
        <div
          className="rounded-2xl grid grid-cols-3 divide-x text-center py-3"
          style={{
            background: 'var(--porcelain)',
            border: '1px solid var(--hairline)'
          }}
        >
          <div className="px-2">
            <div className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-faint)]">
              Farms
            </div>
            <div className="font-serif-display text-[22px] font-semibold tabular text-[var(--ink)] mt-0.5">
              {counts.all}
            </div>
          </div>
          <div className="px-2" style={{ borderColor: 'var(--hairline)' }}>
            <div className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-faint)]">
              Pending
            </div>
            <div
              className="font-serif-display text-[22px] font-semibold tabular mt-0.5"
              style={{ color: counts.pending > 0 ? 'var(--clay)' : 'var(--ink)' }}
            >
              {counts.pending}
            </div>
          </div>
          <div className="px-2" style={{ borderColor: 'var(--hairline)' }}>
            <div className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-faint)]">
              Active
            </div>
            <div className="font-serif-display text-[22px] font-semibold tabular text-[var(--emerald)] mt-0.5">
              {counts.approved + counts.trial}
            </div>
          </div>
        </div>

        <UnderlineTabs
          items={[
            { id: 'farms', label: 'Farms & Access', count: counts.all },
            { id: 'pricing', label: 'Plans & Setup' }
          ]}
          activeId={tab}
          onChange={setTab}
        />

        {tab === 'farms' ? (
          <div className="space-y-3.5">
            <ChipRail
              items={[
                { id: 'all', label: 'All', count: counts.all },
                { id: 'pending', label: 'Pending', count: counts.pending, tone: counts.pending > 0 ? 'danger' : 'default' },
                { id: 'trial', label: 'Trial', count: counts.trial },
                { id: 'approved', label: 'Paid', count: counts.approved },
                { id: 'expired', label: 'Paused / Expired', count: counts.expired }
              ]}
              activeId={filter}
              onChange={(id) => setFilter(id as FarmFilter)}
            />

            {filteredRequests.length === 0 ? (
              <div className="s-card p-7 text-center text-[13px] text-[var(--ink-soft)]">
                No farms in this view yet.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredRequests.map((req) => {
                  const ev = evaluateAccess(req, false);
                  const isBusy = savingUid === req.uid;
                  const sheetVal = sheetDrafts[req.uid] ?? req.assignedSheetUrl ?? '';
                  const waPhone = req.phone.replace(/\D/g, '');
                  const dotColor =
                    ev.reason === 'approved'
                      ? 'var(--emerald)'
                      : ev.reason === 'trial'
                        ? '#C88918'
                        : ev.reason === 'pending'
                          ? 'var(--clay)'
                          : 'var(--ink-faint)';
                  const statusLabel =
                    ev.reason === 'approved'
                      ? req.plan === 'lifetime'
                        ? 'Lifetime'
                        : `Active · ${ev.daysLeft}d`
                      : ev.reason === 'trial'
                        ? `Trial · ${ev.daysLeft}d`
                        : ev.reason === 'pending'
                          ? 'Pending'
                          : ev.reason === 'suspended'
                            ? 'Paused'
                            : 'Expired';

                  return (
                    <div key={req.uid} className="s-card p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[15px] font-semibold text-[var(--ink)] truncate">{req.farmName}</div>
                          <div className="text-[12px] text-[var(--ink-soft)] truncate">
                            {req.displayName} · {req.email}
                          </div>
                          <div className="text-[11.5px] text-[var(--ink-faint)] mt-0.5 tabular">
                            {req.phone ? `${req.phone} · ` : ''}Valid till {formatExpiry(req)}
                          </div>
                        </div>

                        <span
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-semibold shrink-0"
                          style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)', color: 'var(--ink)' }}
                        >
                          <span className="w-1.5 h-1.5 rounded-full" style={{ background: dotColor }} />
                          {statusLabel}
                        </span>
                      </div>

                      {/* Payment Proof Bar */}
                      {req.paymentUtr && (
                        <div
                          className="rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-[12px]"
                          style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)' }}
                        >
                          <div className="min-w-0">
                            <span className="text-[var(--ink-soft)]">UTR </span>
                            <span className="font-semibold tabular text-[var(--ink)]">{req.paymentUtr}</span>
                            {req.paymentNote && (
                              <div className="text-[11px] text-[var(--ink-faint)] truncate">{req.paymentNote}</div>
                            )}
                          </div>
                          {waPhone && (
                            <a
                              href={`https://wa.me/${waPhone.length === 10 ? `91${waPhone}` : waPhone}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 press"
                              style={{ background: 'var(--emerald-wash)', color: 'var(--emerald)' }}
                              title="Message on WhatsApp"
                            >
                              <MessageCircle className="w-4 h-4" />
                            </a>
                          )}
                        </div>
                      )}

                      {/* Dedicated Sheet Link Assignment */}
                      <div className="flex items-center gap-1.5">
                        <div className="relative flex-1">
                          <FileSpreadsheet className="w-3.5 h-3.5 text-[var(--ink-faint)] absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            value={sheetVal}
                            onChange={(e) => setSheetDrafts((prev) => ({ ...prev, [req.uid]: e.target.value }))}
                            placeholder="Dedicated Google Sheet URL (optional)"
                            className="w-full h-9 pl-8 pr-3 rounded-[10px] text-[12px] outline-none"
                            style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)', color: 'var(--ink)' }}
                          />
                        </div>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleSaveSheetForFarm(req)}
                          className="h-9 px-3 rounded-[10px] text-[12px] font-semibold press shrink-0"
                          style={{ background: 'var(--canvas-deep)', color: 'var(--ink)' }}
                        >
                          Save
                        </button>
                      </div>

                      {/* Quiet Action Bar */}
                      <div className="flex items-center gap-1.5 pt-1 border-t border-[var(--hairline)]">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleQuickAction(req, 'approve30')}
                          className="h-8 px-3 rounded-[9px] text-[12px] font-semibold text-[#FFFDF9] press disabled:opacity-50"
                          style={{ background: 'var(--emerald)' }}
                        >
                          +30d
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleQuickAction(req, 'approve365')}
                          className="h-8 px-2.5 rounded-[9px] text-[12px] font-semibold press disabled:opacity-50"
                          style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)', color: 'var(--ink)' }}
                        >
                          +1 Yr
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleQuickAction(req, 'lifetime')}
                          className="h-8 px-2.5 rounded-[9px] text-[12px] font-semibold press disabled:opacity-50"
                          style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)', color: 'var(--ink)' }}
                        >
                          Lifetime
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleQuickAction(req, 'suspend')}
                          className="h-8 px-2.5 rounded-[9px] text-[12px] font-semibold press disabled:opacity-50 ml-auto"
                          style={{ color: 'var(--clay)' }}
                        >
                          Pause
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {/* Variable Pricing */}
            <div className="s-card p-4 space-y-3.5">
              <div className="text-[13px] font-semibold text-[var(--ink)]">Subscription Pricing</div>
              <div className="grid grid-cols-3 gap-2">
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-[var(--ink-faint)]">Monthly (₹)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={cfgDraft.monthlyPrice ? String(cfgDraft.monthlyPrice) : ''}
                    placeholder="0"
                    onChange={(e) => {
                      const clean = e.target.value.replace(/\D/g, '');
                      setCfgDraft({ ...cfgDraft, monthlyPrice: clean ? Math.min(99999, Number(clean)) : 0 });
                    }}
                    className="ms-input tabular font-semibold"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-[var(--ink-faint)]">Yearly (₹)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={cfgDraft.yearlyPrice ? String(cfgDraft.yearlyPrice) : ''}
                    placeholder="0"
                    onChange={(e) => {
                      const clean = e.target.value.replace(/\D/g, '');
                      setCfgDraft({ ...cfgDraft, yearlyPrice: clean ? Math.min(999999, Number(clean)) : 0 });
                    }}
                    className="ms-input tabular font-semibold"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-[var(--ink-faint)]">Trial Days</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={cfgDraft.trialDays ? String(cfgDraft.trialDays) : ''}
                    placeholder="0"
                    onChange={(e) => {
                      const clean = e.target.value.replace(/\D/g, '');
                      setCfgDraft({ ...cfgDraft, trialDays: clean ? Math.min(365, Number(clean)) : 0 });
                    }}
                    className="ms-input tabular font-semibold"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-[var(--hairline)] flex items-center justify-between gap-3">
                <div>
                  <div className="text-[13px] font-semibold text-[var(--ink)]">Manual Approval First</div>
                  <div className="text-[11.5px] text-[var(--ink-soft)]">
                    {cfgDraft.requirePreApproval
                      ? 'New users wait for your approval'
                      : `New users start instant ${cfgDraft.trialDays}-day trial`}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setCfgDraft({ ...cfgDraft, requirePreApproval: !cfgDraft.requirePreApproval })}
                  className="px-3.5 h-9 rounded-full text-[12px] font-semibold shrink-0 press"
                  style={{
                    background: cfgDraft.requirePreApproval ? '#18241C' : 'var(--canvas-deep)',
                    color: cfgDraft.requirePreApproval ? '#FFFDF9' : 'var(--ink)'
                  }}
                >
                  {cfgDraft.requirePreApproval ? 'Manual On' : 'Instant Trial'}
                </button>
              </div>
            </div>

            {/* UPI & WhatsApp */}
            <div className="s-card p-4 space-y-3">
              <div className="text-[13px] font-semibold text-[var(--ink)]">Payment &amp; Support</div>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-[var(--ink-faint)]">Founder UPI ID</label>
                  <input
                    value={cfgDraft.upiId}
                    onChange={(e) => setCfgDraft({ ...cfgDraft, upiId: e.target.value })}
                    placeholder="msfarms@ybl"
                    className="ms-input"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-[var(--ink-faint)]">Payee Name</label>
                  <input
                    value={cfgDraft.upiPayeeName}
                    onChange={(e) => setCfgDraft({ ...cfgDraft, upiPayeeName: e.target.value })}
                    placeholder="MS Farms"
                    className="ms-input"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[var(--ink-faint)]">Support WhatsApp Number</label>
                <input
                  type="tel"
                  value={cfgDraft.supportWhatsApp}
                  onChange={(e) => setCfgDraft({ ...cfgDraft, supportWhatsApp: e.target.value })}
                  placeholder="919848012345"
                  className="ms-input tabular"
                />
              </div>
            </div>

            {/* Starter Google Sheet Template */}
            <div className="s-card p-4 space-y-2">
              <div className="text-[13px] font-semibold text-[var(--ink)]">Master Starter Google Sheet URL</div>
              <p className="text-[12px] text-[var(--ink-soft)] leading-relaxed">
                Optional Google Sheet template link ending in <code className="text-[11px]">/copy</code>. New farms tap 1 button to get their own copy.
              </p>
              <input
                value={cfgDraft.masterSheetCopyUrl}
                onChange={(e) => setCfgDraft({ ...cfgDraft, masterSheetCopyUrl: e.target.value })}
                placeholder="https://docs.google.com/spreadsheets/d/.../copy"
                className="ms-input text-[12.5px]"
              />
            </div>

            {/* Admin Team */}
            {isLiveCloud && (
              <div className="s-card p-4 space-y-3">
                <div className="text-[13px] font-semibold text-[var(--ink)]">Admin Team</div>
                <div className="flex gap-2">
                  <input
                    type="email"
                    value={newAdminEmail}
                    onChange={(e) => setNewAdminEmail(e.target.value)}
                    placeholder="Add admin Gmail..."
                    className="ms-input flex-1"
                  />
                  <button
                    type="button"
                    onClick={() => void handleAddAdmin()}
                    className="h-11 px-3.5 rounded-[12px] text-[13px] font-semibold text-[#FFFDF9] inline-flex items-center gap-1 press"
                    style={{ background: '#18241C' }}
                  >
                    <Plus className="w-4 h-4" />
                    Add
                  </button>
                </div>
                {admins.length > 0 && (
                  <div className="space-y-1.5">
                    {admins.map((a) => (
                      <div
                        key={a.email}
                        className="px-3 py-2 rounded-xl flex items-center justify-between text-[12.5px]"
                        style={{ background: 'var(--canvas)' }}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Check className="w-3.5 h-3.5 text-[var(--emerald)] shrink-0" />
                          <span className="font-medium text-[var(--ink)] truncate">{a.email}</span>
                        </div>
                        {a.email !== currentAdminEmail.toLowerCase() && (
                          <button
                            type="button"
                            onClick={async () => {
                              await removeAdminEmail(a.email);
                              setAdmins(await listAdminRecords());
                              onShowToast(`Removed admin ${a.email}`);
                            }}
                            className="text-[var(--clay)] p-1 press"
                            aria-label="Remove admin"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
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
