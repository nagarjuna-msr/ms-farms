import React, { useState } from 'react';
import {
  Camera,
  Check,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  LogOut,
  MessageCircle,
  Mic,
  Milk,
  Play,
  ShieldCheck,
  Sparkles,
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
  const [farmName, setFarmName] = useState(accessRequest?.farmName || `${userName?.split(' ')[0] || 'My'} Dairy Farm`);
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
      onShowToast('Enter a valid UPI Reference / UTR number (12 digits)');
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
      onShowToast('Request & payment reference submitted! Founder will approve shortly.');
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
      `Hi, I signed up for *MS Farms*!`,
      `Farm: ${farmName}`,
      `Email: ${userEmail || 'N/A'}`,
      phone ? `Phone: ${phone}` : '',
      `Plan: ${selectedPlan === 'yearly' ? `Yearly (₹${saasConfig.yearlyPrice})` : `Monthly (₹${saasConfig.monthlyPrice})`}`,
      utr.trim() ? `UPI UTR: ${utr.trim()}` : 'Please approve my farm account.'
    ]
      .filter(Boolean)
      .join('\n');
    const url = waNum
      ? `https://wa.me/${waNum}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  if (mode === 'welcome') {
    return (
      <div className="min-h-screen flex justify-center" style={{ background: 'var(--canvas)' }}>
        <div className="w-full max-w-[460px] min-h-screen px-5 py-7 flex flex-col justify-between gap-6">
          <div className="space-y-5 anim-in">
            {/* Dark Espresso Hero Brand Card */}
            <div className="s-hero p-6 space-y-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div
                    className="w-11 h-11 rounded-[14px] flex items-center justify-center font-serif-display text-[17px] font-bold text-[#1B2A20]"
                    style={{ background: 'linear-gradient(145deg, #F8CB6A 0%, #E5A32B 100%)' }}
                  >
                    MS
                  </div>
                  <div>
                    <div className="font-serif-display text-[22px] font-bold tracking-tight text-[#FFFDF9] leading-none">
                      MS Farms
                    </div>
                    <div className="text-[12px] text-white/70 mt-1">Smart Indian Dairy Ledger</div>
                  </div>
                </div>
                <span
                  className="px-2.5 py-1 rounded-full text-[11px] font-semibold"
                  style={{ background: 'rgba(229,163,43,0.18)', color: '#F8CB6A', border: '1px solid rgba(229,163,43,0.35)' }}
                >
                  {saasConfig.trialDays}-Day Free Trial
                </span>
              </div>

              <div className="space-y-2">
                <h1 className="font-serif-display text-[26px] font-semibold leading-[1.2] text-[#FFFDF9]">
                  Run your entire dairy farm from one phone.
                </h1>
                <p className="text-[13.5px] text-white/75 leading-relaxed">
                  Daily morning &amp; evening milk sheets, auto WhatsApp billing, deworming reminders, 16 vet medicines, and Telugu Voice AI.
                </p>
              </div>

              <div
                className="rounded-2xl px-3.5 py-2.5 flex items-center justify-between text-[12.5px]"
                style={{ background: 'rgba(255,255,255,0.07)', border: '1px solid rgba(255,255,255,0.12)' }}
              >
                <span className="text-white/75">Simple farm pricing</span>
                <span className="font-semibold text-[#F8CB6A] tabular">
                  ₹{saasConfig.monthlyPrice}/mo · ₹{saasConfig.yearlyPrice}/yr
                </span>
              </div>
            </div>

            {/* 4 Key Value Cards */}
            <div className="grid grid-cols-2 gap-2.5">
              <FeatureTile
                icon={<Milk className="w-4 h-4 text-[var(--emerald)]" />}
                title="Milk & Bills"
                desc="75+ homes in seconds & 1-tap WhatsApp queue"
              />
              <FeatureTile
                icon={<Syringe className="w-4 h-4 text-[var(--clay)]" />}
                title="Herd & Meds"
                desc="16 vet medicines + auto calf/mother alerts"
              />
              <FeatureTile
                icon={<Mic className="w-4 h-4 text-[var(--gold-deep)]" />}
                title="Telugu Voice AI"
                desc="Speak naturally to log milk, expenses & dues"
              />
              <FeatureTile
                icon={<Camera className="w-4 h-4 text-[var(--buffalo)]" />}
                title="Sheet & Photo Import"
                desc="Import Google Sheet or snap notebook page"
              />
            </div>

            {/* Primary Auth CTAs */}
            <div className="space-y-2.5 pt-1">
              {firebaseReady ? (
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={() => void onSignInGoogle()}
                  className="w-full h-12 rounded-[14px] text-[15px] font-semibold text-[#FFFDF9] flex items-center justify-center gap-2.5 press disabled:opacity-60"
                  style={{ background: 'var(--emerald)', boxShadow: '0 8px 20px rgba(31,122,82,0.28)' }}
                >
                  <ShieldCheck className="w-5 h-5" />
                  {signingIn
                    ? 'Signing in...'
                    : saasConfig.requirePreApproval
                      ? 'Continue with Google · Request Access'
                      : `Continue with Google · ${saasConfig.trialDays}-Day Free Trial`}
                </button>
              ) : (
                <div className="s-tint-gold p-3.5 text-[12.5px] text-[var(--ink-soft)] leading-relaxed">
                  <strong className="text-[var(--ink)]">Cloud Login Setup Pending:</strong> Connect your Firebase project in Settings to activate multi-farm Google Sign-In &amp; Cloud Sync. You can explore everything right now in Live Demo!
                </div>
              )}

              <button
                type="button"
                onClick={onEnterDemo}
                className="w-full h-12 rounded-[14px] text-[14.5px] font-semibold text-[var(--ink)] flex items-center justify-center gap-2 press"
                style={{
                  background: 'var(--porcelain)',
                  border: '1.5px solid var(--hairline)',
                  boxShadow: 'var(--shadow-card)'
                }}
              >
                <Play className="w-4 h-4 text-[var(--gold-deep)]" />
                Try Live Demo (75 Sample Customers)
              </button>
            </div>
          </div>

          <div className="text-center text-[11.5px] text-[var(--ink-faint)] pb-2">
            Offline-first PWA · Private per-farm cloud backup · Works on Android &amp; iPhone
          </div>
        </div>
      </div>
    );
  }

  // ==================== GATED STATE (PENDING / EXPIRED / SUSPENDED) ====================
  const hasSubmittedProof = Boolean(accessRequest?.paymentUtr && accessRequest?.paymentSubmittedAt);
  const statusHeading =
    evaluation.reason === 'suspended'
      ? 'Account Paused'
      : evaluation.reason === 'expired'
        ? 'Your Free Trial / Plan Ended'
        : 'Waiting for Founder Approval';

  const statusSubtitle =
    evaluation.reason === 'suspended'
      ? accessRequest?.adminNote || 'Your farm access is currently paused. Contact support on WhatsApp to reactivate.'
      : evaluation.reason === 'expired'
        ? 'All your farm records are safely stored. Renew below via UPI to continue immediately.'
        : 'Pay via UPI below or request trial approval — once approved, your app unlocks automatically!';

  return (
    <div className="min-h-screen flex justify-center" style={{ background: 'var(--canvas)' }}>
      <div className="w-full max-w-[460px] min-h-screen px-4 py-6 space-y-4 anim-in">
        {/* Top Bar */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div
              className="w-9 h-9 rounded-[11px] flex items-center justify-center font-serif-display text-[14px] font-bold text-[#FFFDF9]"
              style={{ background: 'var(--ink)' }}
            >
              MS
            </div>
            <div>
              <div className="font-serif-display text-[17px] font-bold text-[var(--ink)]">MS Farms</div>
              <div className="text-[11.5px] text-[var(--ink-soft)] truncate max-w-[200px]">{userEmail}</div>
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

        {/* Status Card */}
        <div className="s-hero p-5 space-y-2.5">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold"
            style={{ background: 'rgba(229,163,43,0.2)', color: '#F8CB6A' }}
          >
            <Clock className="w-3.5 h-3.5" />
            {evaluation.reason === 'pending'
              ? 'Approval Pending'
              : evaluation.reason === 'expired'
                ? 'Renewal Required'
                : 'Paused'}
          </div>
          <h2 className="font-serif-display text-[22px] font-bold text-[#FFFDF9] leading-snug">
            {statusHeading}
          </h2>
          <p className="text-[13px] text-white/75 leading-relaxed">{statusSubtitle}</p>
        </div>

        {/* Already Submitted Proof Banner */}
        {hasSubmittedProof && (
          <div className="s-tint-emerald p-4 space-y-1">
            <div className="text-[13px] font-semibold text-[var(--emerald)] flex items-center gap-1.5">
              <Check className="w-4 h-4" />
              Payment Reference Received — Verifying
            </div>
            <div className="text-[12.5px] text-[var(--ink-soft)]">
              UTR: <strong className="text-[var(--ink)] tabular">{accessRequest?.paymentUtr}</strong> ·{' '}
              {accessRequest?.paymentNote || 'Plan activation requested'}. This page unlocks automatically the moment it is approved.
            </div>
          </div>
        )}

        {/* Variable Plan Picker */}
        <div className="s-card p-4 space-y-3.5">
          <div className="flex items-center justify-between">
            <div className="text-[13px] font-semibold text-[var(--ink)] flex items-center gap-1.5">
              <CreditCard className="w-4 h-4 text-[var(--emerald)]" />
              Choose Plan (UPI Zero-Fee)
            </div>
            <span className="text-[11px] font-semibold text-[var(--ink-faint)]">Instant Unlock</span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setSelectedPlan('monthly')}
              className="p-3 rounded-2xl text-left transition-all press"
              style={{
                background: selectedPlan === 'monthly' ? 'var(--emerald-wash)' : 'var(--canvas)',
                border: selectedPlan === 'monthly' ? '2px solid var(--emerald)' : '1px solid var(--hairline)'
              }}
            >
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--ink-soft)]">Monthly</div>
              <div className="font-serif-display text-[22px] font-bold text-[var(--ink)] tabular mt-0.5">
                ₹{saasConfig.monthlyPrice}
              </div>
              <div className="text-[11px] text-[var(--ink-faint)]">30 days full access</div>
            </button>

            <button
              type="button"
              onClick={() => setSelectedPlan('yearly')}
              className="p-3 rounded-2xl text-left transition-all relative press"
              style={{
                background: selectedPlan === 'yearly' ? 'var(--emerald-wash)' : 'var(--canvas)',
                border: selectedPlan === 'yearly' ? '2px solid var(--emerald)' : '1px solid var(--hairline)'
              }}
            >
              {yearlySavingsPct > 0 && (
                <span
                  className="absolute -top-2 right-2 px-2 py-0.5 rounded-full text-[10px] font-bold"
                  style={{ background: 'var(--gold)', color: 'var(--ink)' }}
                >
                  Save {yearlySavingsPct}%
                </span>
              )}
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--ink-soft)]">Yearly</div>
              <div className="font-serif-display text-[22px] font-bold text-[var(--ink)] tabular mt-0.5">
                ₹{saasConfig.yearlyPrice}
              </div>
              <div className="text-[11px] text-[var(--ink-faint)]">365 days full access</div>
            </button>
          </div>

          {/* UPI QR + Copy + 1-Tap Pay */}
          {saasConfig.upiId && (
            <div className="rounded-2xl p-3.5 space-y-3 text-center" style={{ background: 'var(--canvas)', border: '1px solid var(--hairline)' }}>
              <img
                src={buildUpiQrImageUrl(upiUri)}
                alt="UPI QR Code"
                className="w-[164px] h-[164px] mx-auto rounded-xl bg-white p-1.5 border border-[var(--hairline)]"
              />
              <div className="space-y-1">
                <div className="text-[12px] text-[var(--ink-soft)]">
                  Scan QR with PhonePe / GPay / Paytm or pay to:
                </div>
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--porcelain)] border border-[var(--hairline)]">
                  <span className="text-[13px] font-bold text-[var(--ink)]">{saasConfig.upiId}</span>
                  <button
                    type="button"
                    onClick={handleCopyUpi}
                    className="text-[var(--emerald)] inline-flex items-center gap-0.5 text-[11.5px] font-semibold press"
                  >
                    {copiedUpi ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedUpi ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>

              <a
                href={upiUri}
                className="w-full h-11 rounded-xl text-[13.5px] font-semibold text-[#FFFDF9] inline-flex items-center justify-center gap-2 press"
                style={{ background: 'var(--ink)' }}
              >
                <ExternalLink className="w-4 h-4 text-[#F8CB6A]" />
                Pay ₹{selectedAmount} via UPI App (Mobile)
              </a>
            </div>
          )}
        </div>

        {/* Submit Details + UTR Proof */}
        <form onSubmit={handleSubmitProof} className="s-card p-4 space-y-3">
          <div className="text-[13px] font-semibold text-[var(--ink)] flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-[var(--gold-deep)]" />
            Submit Farm Details &amp; UTR for Fast Approval
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="text-[11px] font-semibold uppercase tracking-wide text-[var(--ink-faint)]">
                Farm Name
              </label>
              <input
                required
                value={farmName}
                onChange={(e) => setFarmName(e.target.value)}
                placeholder="Sri Lakshmi Dairy"
                className="ms-input"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-semibold uppercase tracking-wide text-[var(--ink-faint)]">
                WhatsApp Number
              </label>
              <input
                required
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="98480 12345"
                className="ms-input"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-semibold uppercase tracking-wide text-[var(--ink-faint)]">
              UPI Transaction / UTR Number (12 digits)
            </label>
            <input
              value={utr}
              onChange={(e) => setUtr(e.target.value)}
              placeholder="e.g. 412895632014 (optional for trial request)"
              className="ms-input tabular"
            />
          </div>

          <div className="flex gap-2 pt-1">
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 h-11 rounded-[12px] text-[13.5px] font-semibold text-[#FFFDF9] press disabled:opacity-60"
              style={{ background: 'var(--emerald)' }}
            >
              {submitting ? 'Submitting...' : 'Submit for Approval'}
            </button>
            <button
              type="button"
              onClick={openWhatsAppFounder}
              className="h-11 px-3.5 rounded-[12px] text-[13px] font-semibold inline-flex items-center gap-1.5 press"
              style={{ background: 'var(--emerald-wash)', color: 'var(--emerald)' }}
              title="Send on WhatsApp"
            >
              <MessageCircle className="w-4 h-4" />
              WhatsApp
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

const FeatureTile: React.FC<{ icon: React.ReactNode; title: string; desc: string }> = ({ icon, title, desc }) => (
  <div className="s-card p-3.5 space-y-1.5">
    <div className="w-8 h-8 rounded-xl bg-[var(--canvas)] flex items-center justify-center">{icon}</div>
    <div className="text-[13px] font-semibold text-[var(--ink)]">{title}</div>
    <div className="text-[11.5px] text-[var(--ink-soft)] leading-snug">{desc}</div>
  </div>
);
