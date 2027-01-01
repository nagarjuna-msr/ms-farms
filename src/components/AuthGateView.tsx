import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  LogOut,
  MessageCircle,
  Milk,
  Syringe
} from 'lucide-react';
import type { AccessRequest, SaasConfig } from '../types';
import type { AccessEvaluation } from '../services/saasService';
import { buildUpiPaymentUri, buildUpiQrImageUrl } from '../services/saasService';

interface AuthGateViewProps {
  mode: 'welcome' | 'gated';
  firebaseReady: boolean;
  saasConfig: SaasConfig;
  accessRequest: AccessRequest | null;
  evaluation: AccessEvaluation;
  userEmail?: string | null;
  userName?: string | null;
  signingIn?: boolean;
  onSignInGoogle: () => Promise<void>;
  onEnterDemo: () => void;
  onSubmitPaymentProof: (input: {
    farmName: string;
    phone: string;
    paymentUtr: string;
    paymentNote: string;
  }) => Promise<void>;
  onSignOut: () => Promise<void>;
  onShowToast: (msg: string) => void;
}

const GoogleMark: React.FC = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
    <path
      fill="#FFFDF9"
      d="M21.35 11.1h-9.18v2.98h5.27c-.23 1.44-1.69 4.22-5.27 4.22-3.17 0-5.76-2.63-5.76-5.86s2.59-5.86 5.76-5.86c1.81 0 3.02.77 3.71 1.43l2.53-2.44C16.79 4.05 14.69 3.1 12.17 3.1 7.21 3.1 3.2 7.11 3.2 12.07s4.01 8.97 8.97 8.97c5.18 0 8.62-3.64 8.62-8.77 0-.59-.06-1.04-.14-1.17Z"
    />
  </svg>
);

export const AuthGateView: React.FC<AuthGateViewProps> = ({
  mode,
  firebaseReady,
  saasConfig,
  accessRequest,
  evaluation,
  userEmail,
  userName,
  signingIn = false,
  onSignInGoogle,
  onEnterDemo,
  onSubmitPaymentProof,
  onSignOut,
  onShowToast
}) => {
  const [selectedPlan, setSelectedPlan] = useState<'monthly' | 'yearly'>('monthly');
  const [farmName, setFarmName] = useState(
    accessRequest?.farmName || `${userName?.split(' ')[0] || 'My'} Dairy Farm`
  );
  const [phone, setPhone] = useState(accessRequest?.phone || '');
  const [utr, setUtr] = useState(accessRequest?.paymentUtr || '');
  const [submitting, setSubmitting] = useState(false);
  const [copiedUpi, setCopiedUpi] = useState(false);

  const selectedAmount = selectedPlan === 'yearly' ? saasConfig.yearlyPrice : saasConfig.monthlyPrice;
  const yearlySavingsPct =
    saasConfig.monthlyPrice > 0
      ? Math.max(0, Math.round((1 - saasConfig.yearlyPrice / (saasConfig.monthlyPrice * 12)) * 100))
      : 0;

  const upiUri = saasConfig.upiId
    ? buildUpiPaymentUri(
        saasConfig.upiId,
        saasConfig.upiPayeeName || 'MS Farms',
        selectedAmount,
        `MS Farms ${selectedPlan === 'yearly' ? 'Yearly' : 'Monthly'} - ${farmName}`
      )
    : '';

  const handleCopyUpi = async () => {
    if (!saasConfig.upiId) return;
    try {
      await navigator.clipboard.writeText(saasConfig.upiId);
      setCopiedUpi(true);
      onShowToast('UPI ID copied');
      setTimeout(() => setCopiedUpi(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleSubmitProof = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUtr = utr.trim();
    if (cleanUtr && cleanUtr.replace(/\D/g, '').length < 8) {
      onShowToast('Enter a valid 12-digit UPI UTR / Reference number');
      return;
    }
    setSubmitting(true);
    try {
      await onSubmitPaymentProof({
        farmName: farmName.trim() || 'My Dairy Farm',
        phone: phone.replace(/[^\d+]/g, ''),
        paymentUtr: cleanUtr,
        paymentNote: `${selectedPlan === 'yearly' ? 'Yearly' : 'Monthly'} Plan (₹${selectedAmount})`
      });
      onShowToast('Submitted! Your account unlocks automatically once approved.');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Could not submit request');
    } finally {
      setSubmitting(false);
    }
  };

  const openWhatsAppFounder = () => {
    const cleanPhone = (saasConfig.supportWhatsApp || '').replace(/\D/g, '');
    const waNum = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
    const msg = [
      `Hi, I signed up for MS Farms.`,
      `Farm: ${farmName}`,
      `Email: ${userEmail || 'N/A'}`,
      phone ? `Phone: ${phone}` : '',
      `Plan: ${selectedPlan === 'yearly' ? `Yearly (₹${saasConfig.yearlyPrice})` : `Monthly (₹${saasConfig.monthlyPrice})`}`,
      utr.trim() ? `UPI UTR: ${utr.trim()}` : 'Please approve my account.'
    ]
      .filter(Boolean)
      .join('\n');
    const url = waNum
      ? `https://wa.me/${waNum}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  // =========================================================================
  // SERENE LUXURY-MINIMALIST WELCOME / FREE TRIAL SCREEN
  // =========================================================================
  if (mode === 'welcome') {
    return (
      <div className="min-h-screen flex justify-center" style={{ background: 'var(--canvas)' }}>
        <div className="w-full max-w-[440px] min-h-screen px-6 py-8 flex flex-col justify-between anim-in">
          {/* Top Brand Mark */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div
                className="w-9 h-9 rounded-[11px] flex items-center justify-center font-serif-display text-[14px] font-bold text-[#FFFDF9]"
                style={{ background: '#18241C' }}
              >
                MS
              </div>
              <span className="font-serif-display text-[19px] font-semibold tracking-tight text-[var(--ink)]">
                MS Farms
              </span>
            </div>
            <span className="text-[12px] font-medium text-[var(--ink-soft)]">Dairy Ledger</span>
          </div>

          {/* Center Editorial Proposition + Unified Calm List */}
          <div className="space-y-7 my-auto py-8">
            <div className="space-y-3">
              <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[var(--emerald)]">
                {saasConfig.trialDays}-Day Free Trial
              </p>
              <h1 className="font-serif-display text-[30px] font-semibold leading-[1.16] tracking-[-0.015em] text-[var(--ink)]">
                A calmer ledger for your dairy farm.
              </h1>
              <p className="text-[14.5px] leading-[1.55] text-[var(--ink-soft)]">
                Daily milk deliveries, clean WhatsApp bills, and herd reminders — built for Indian dairy owners.
              </p>
            </div>

            {/* ONE Unified Porcelain Card — 3 Hairline-Divided Rows (Zero Color Noise) */}
            <div
              className="rounded-[20px] divide-y overflow-hidden"
              style={{
                background: 'var(--porcelain)',
                border: '1px solid var(--hairline)',
                boxShadow: '0 2px 12px rgba(24, 36, 28, 0.04)'
              }}
            >
              <CalmRow
                icon={<Milk className="w-[18px] h-[18px]" strokeWidth={1.7} />}
                title="Milk Sheet & WhatsApp Bills"
                desc="Manage 75+ homes and send monthly bills in minutes."
              />
              <CalmRow
                icon={<Syringe className="w-[18px] h-[18px]" strokeWidth={1.7} />}
                title="Herd Health & 16 Vet Medicines"
                desc="Automatic 1-month calf and 3-month mother deworming alerts."
              />
              <CalmRow
                icon={<FileSpreadsheet className="w-[18px] h-[18px]" strokeWidth={1.7} />}
                title="Start from Sheet or Notebook"
                desc="Import your Google Sheet or snap a register photo in 60 seconds."
              />
            </div>
          </div>

          {/* Bottom Clean Action Stack */}
          <div className="space-y-3.5 pb-2">
            {firebaseReady ? (
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void onSignInGoogle()}
                className="w-full h-[50px] rounded-[14px] text-[15px] font-semibold text-[#FFFDF9] flex items-center justify-center gap-2.5 press disabled:opacity-60"
                style={{
                  background: '#18241C',
                  boxShadow: '0 8px 20px rgba(24, 36, 28, 0.16)'
                }}
              >
                <GoogleMark />
                <span>
                  {signingIn
                    ? 'Signing in...'
                    : saasConfig.requirePreApproval
                      ? 'Continue with Google'
                      : 'Start Free Trial with Google'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onEnterDemo}
                className="w-full h-[50px] rounded-[14px] text-[15px] font-semibold text-[#FFFDF9] flex items-center justify-center gap-2 press"
                style={{
                  background: '#18241C',
                  boxShadow: '0 8px 20px rgba(24, 36, 28, 0.16)'
                }}
              >
                <span>Open MS Farms</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}

            <p className="text-center text-[12.5px] text-[var(--ink-soft)] tabular">
              Free for {saasConfig.trialDays} days · Then ₹{saasConfig.monthlyPrice}/mo or ₹{saasConfig.yearlyPrice}/yr
            </p>

            {firebaseReady && (
              <div className="pt-1 text-center">
                <button
                  type="button"
                  onClick={onEnterDemo}
                  className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[var(--ink-soft)] hover:text-[var(--ink)] py-1.5 px-3 rounded-full press"
                >
                  <span>Try Live Demo first</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // CALM PROFESSIONAL APPROVAL / UPI RENEWAL CHECKOUT SCREEN
  // =========================================================================
  const hasSubmittedProof = Boolean(accessRequest?.paymentUtr && accessRequest?.paymentSubmittedAt);
  const statusHeading =
    evaluation.reason === 'suspended'
      ? 'Account paused'
      : evaluation.reason === 'expired'
        ? 'Renew your MS Farms plan'
        : 'Activate your farm account';

  const statusSubtitle =
    evaluation.reason === 'suspended'
      ? accessRequest?.adminNote || 'Contact support on WhatsApp to reactivate your farm account.'
      : evaluation.reason === 'expired'
        ? 'All your farm records are safely backed up. Complete UPI payment below to resume immediately.'
        : 'Choose a plan and pay via UPI, or submit your farm details to request approval.';

  return (
    <div className="min-h-screen flex justify-center" style={{ background: 'var(--canvas)' }}>
      <div className="w-full max-w-[440px] min-h-screen px-5 py-6 space-y-5 anim-in">
        {/* Clean Top Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-9 h-9 rounded-[11px] flex items-center justify-center font-serif-display text-[14px] font-bold text-[#FFFDF9] shrink-0"
              style={{ background: '#18241C' }}
            >
              MS
            </div>
            <div className="min-w-0">
              <div className="font-serif-display text-[17px] font-semibold text-[var(--ink)] leading-tight">
                MS Farms
              </div>
              <div className="text-[12px] text-[var(--ink-soft)] truncate">{userEmail}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="h-9 px-3 rounded-full text-[12px] font-semibold inline-flex items-center gap-1.5 press"
            style={{ background: 'var(--porcelain)', border: '1px solid var(--hairline)', color: 'var(--ink-soft)' }}
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>

        {/* Calm Editorial Status Header */}
        <div className="space-y-1.5 pt-1">
          <div className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--emerald)]">
            <span className="w-2 h-2 rounded-full bg-[var(--emerald)]" />
            {evaluation.reason === 'pending'
              ? 'Pending Activation'
              : evaluation.reason === 'expired'
                ? 'Trial / Plan Expired'
                : 'Access Paused'}
          </div>
          <h1 className="font-serif-display text-[26px] font-semibold text-[var(--ink)] leading-tight">
            {statusHeading}
          </h1>
          <p className="text-[13.5px] text-[var(--ink-soft)] leading-relaxed">{statusSubtitle}</p>
        </div>

        {/* Persistent Submitted Confirmation */}
        {hasSubmittedProof && (
          <div
            className="rounded-2xl p-4 space-y-1"
            style={{ background: 'var(--emerald-wash)', border: '1px solid rgba(31,122,82,0.22)' }}
          >
            <div className="text-[13px] font-semibold text-[var(--emerald)] flex items-center gap-1.5">
              <Check className="w-4 h-4" />
              Payment reference received — verifying
            </div>
            <div className="text-[12.5px] text-[var(--ink-soft)]">
              UTR <strong className="text-[var(--ink)] tabular">{accessRequest?.paymentUtr}</strong> submitted. This screen unlocks automatically once approved.
            </div>
          </div>
        )}

        {/* Unified Porcelain Checkout Card */}
        <div className="s-card p-5 space-y-5">
          {/* Segmented Plan Switcher */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-[14px]" style={{ background: 'var(--canvas)' }}>
            <button
              type="button"
              onClick={() => setSelectedPlan('monthly')}
              className="py-2.5 px-3 rounded-[11px] text-left transition-all press"
              style={{
                background: selectedPlan === 'monthly' ? 'var(--porcelain)' : 'transparent',
                boxShadow: selectedPlan === 'monthly' ? '0 1px 4px rgba(24,36,28,0.08)' : 'none'
              }}
            >
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--ink-faint)]">Monthly</div>
              <div className="font-serif-display text-[20px] font-semibold text-[var(--ink)] tabular mt-0.5">
                ₹{saasConfig.monthlyPrice}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setSelectedPlan('yearly')}
              className="py-2.5 px-3 rounded-[11px] text-left transition-all press"
              style={{
                background: selectedPlan === 'yearly' ? 'var(--porcelain)' : 'transparent',
                boxShadow: selectedPlan === 'yearly' ? '0 1px 4px rgba(24,36,28,0.08)' : 'none'
              }}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--ink-faint)]">Yearly</span>
                {yearlySavingsPct > 0 && (
                  <span className="text-[10.5px] font-semibold text-[var(--emerald)]">-{yearlySavingsPct}%</span>
                )}
              </div>
              <div className="font-serif-display text-[20px] font-semibold text-[var(--ink)] tabular mt-0.5">
                ₹{saasConfig.yearlyPrice}
              </div>
            </button>
          </div>

          {/* Crisp UPI QR + Copy + Mobile Pay */}
          {saasConfig.upiId && (
            <div className="space-y-3.5 text-center">
              <img
                src={buildUpiQrImageUrl(upiUri)}
                alt="UPI QR Code"
                className="w-[168px] h-[168px] mx-auto rounded-2xl bg-white p-2 border border-[var(--hairline)]"
              />
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full" style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)' }}>
                <span className="text-[13px] font-semibold text-[var(--ink)]">{saasConfig.upiId}</span>
                <button
                  type="button"
                  onClick={handleCopyUpi}
                  className="text-[var(--emerald)] inline-flex items-center gap-1 text-[12px] font-semibold press"
                >
                  {copiedUpi ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedUpi ? 'Copied' : 'Copy'}
                </button>
              </div>
              <a
                href={upiUri}
                className="w-full h-11 rounded-[12px] text-[13.5px] font-semibold text-[#FFFDF9] inline-flex items-center justify-center gap-2 press"
                style={{ background: '#18241C' }}
              >
                <ExternalLink className="w-4 h-4" />
                Pay ₹{selectedAmount} with UPI App
              </a>
            </div>
          )}

          {/* Hairline Divider + Proof Form */}
          <form onSubmit={handleSubmitProof} className="pt-4 border-t border-[var(--hairline)] space-y-3">
            <div className="text-[13px] font-semibold text-[var(--ink)]">Confirm Your Details</div>
            <div className="grid grid-cols-2 gap-2.5">
              <input
                required
                value={farmName}
                onChange={(e) => setFarmName(e.target.value)}
                placeholder="Farm Name"
                className="ms-input"
              />
              <input
                required
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="WhatsApp Number"
                className="ms-input tabular"
              />
            </div>
            <input
              value={utr}
              onChange={(e) => setUtr(e.target.value)}
              placeholder="12-digit UPI UTR / Reference (optional for trial)"
              className="ms-input tabular"
            />
            <div className="flex gap-2 pt-1">
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 h-11 rounded-[12px] text-[14px] font-semibold text-[#FFFDF9] press disabled:opacity-60"
                style={{ background: 'var(--emerald)' }}
              >
                {submitting ? 'Submitting...' : 'Submit for Approval'}
              </button>
              <button
                type="button"
                onClick={openWhatsAppFounder}
                className="h-11 px-3.5 rounded-[12px] text-[13px] font-semibold inline-flex items-center gap-1.5 press"
                style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)', color: 'var(--ink)' }}
              >
                <MessageCircle className="w-4 h-4 text-[var(--emerald)]" />
                Help
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

const CalmRow: React.FC<{ icon: React.ReactNode; title: string; desc: string }> = ({ icon, title, desc }) => (
  <div className="px-4 py-3.5 flex items-start gap-3.5" style={{ borderColor: 'var(--hairline)' }}>
    <div className="w-9 h-9 rounded-[11px] flex items-center justify-center shrink-0 text-[var(--ink)]" style={{ background: 'var(--canvas)' }}>
      {icon}
    </div>
    <div className="min-w-0">
      <div className="text-[14px] font-semibold text-[var(--ink)] leading-snug">{title}</div>
      <div className="text-[12.5px] text-[var(--ink-soft)] mt-0.5 leading-snug">{desc}</div>
    </div>
  </div>
);
