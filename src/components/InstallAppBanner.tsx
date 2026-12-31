import React, { useState } from 'react';
import { Check, Copy, Download, ExternalLink, MoreVertical, Share, Smartphone, X } from 'lucide-react';
import { ModalSheet } from './ModalSheet';

interface InstallAppBannerProps {
  showBanner: boolean;
  canNativeInstall: boolean;
  isIOS: boolean;
  isAndroid: boolean;
  isInAppBrowser: boolean;
  guideOpen: boolean;
  onCloseGuide: () => void;
  onDismissBanner: () => void;
  onTriggerInstall: () => void;
}

export const InstallAppBanner: React.FC<InstallAppBannerProps> = ({
  showBanner,
  canNativeInstall,
  isIOS,
  isAndroid,
  isInAppBrowser,
  guideOpen,
  onCloseGuide,
  onDismissBanner,
  onTriggerInstall
}) => {
  const [copiedLink, setCopiedLink] = useState(false);

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <>
      {showBanner && (
        <div className="px-4 pt-3">
          <div
            className="s-tint-emerald px-3.5 py-2.5 flex items-center justify-between gap-2.5"
            style={{ boxShadow: '0 2px 8px rgba(31, 122, 82, 0.08)' }}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-[#FFFDF9]"
                style={{ background: 'var(--emerald)' }}
              >
                <Smartphone className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[13px] font-semibold text-[var(--ink)] truncate">
                  Install MS Farms App
                </div>
                <div className="text-[11.5px] text-[var(--ink-soft)] truncate">
                  {canNativeInstall
                    ? '1-tap Home Screen · Works offline'
                    : isInAppBrowser
                      ? 'Open in Chrome / Safari to install'
                      : 'Add to Home Screen · Full-screen app'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onTriggerInstall}
                className="h-9 px-3.5 rounded-xl text-[12.5px] font-semibold text-[#FFFDF9] inline-flex items-center gap-1.5 press"
                style={{ background: 'var(--emerald)', boxShadow: '0 4px 10px rgba(31,122,82,0.22)' }}
              >
                <Download className="w-3.5 h-3.5" />
                Install
              </button>
              <button
                type="button"
                onClick={onDismissBanner}
                className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--ink-faint)] hover:text-[var(--ink)] press"
                aria-label="Dismiss install banner"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      <ModalSheet
        open={guideOpen}
        onClose={onCloseGuide}
        title="Install MS Farms App"
        subtitle="Add to your phone Home Screen in 2 quick taps"
        footer={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleCopyUrl}
              className="flex-1 h-11 rounded-[12px] text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 press"
              style={{ background: 'var(--canvas-deep)', color: 'var(--ink)' }}
            >
              {copiedLink ? <Check className="w-4 h-4 text-[var(--emerald)]" /> : <Copy className="w-4 h-4" />}
              {copiedLink ? 'Link Copied' : 'Copy App Link'}
            </button>
            <button
              type="button"
              onClick={onCloseGuide}
              className="flex-1 h-11 rounded-[12px] text-[13px] font-semibold text-[#FFFDF9] press"
              style={{ background: 'var(--emerald)' }}
            >
              Got It
            </button>
          </div>
        }
      >
        <div className="space-y-3.5">
          {isInAppBrowser && (
            <div className="s-tint-gold p-3.5 space-y-1">
              <div className="text-[13px] font-semibold text-[var(--ink)] flex items-center gap-1.5">
                <ExternalLink className="w-4 h-4 text-[var(--gold-deep)] shrink-0" />
                Opened inside WhatsApp / In-App Browser?
              </div>
              <p className="text-[12.5px] text-[var(--ink-soft)] leading-relaxed">
                WhatsApp&apos;s built-in browser hides the Install button. Tap the{' '}
                <strong className="text-[var(--ink)]">⋮ menu</strong> at the top-right and choose{' '}
                <strong className="text-[var(--ink)]">&ldquo;Open in Chrome&rdquo;</strong> (or Safari on iPhone) first.
              </p>
            </div>
          )}

          {isIOS ? (
            <div className="s-card p-4 space-y-3">
              <div className="text-[13px] font-semibold text-[var(--ink)]">iPhone / iPad (Safari)</div>
              <div className="space-y-2.5 text-[13px] text-[var(--ink-soft)]">
                <div className="flex items-start gap-2.5">
                  <span className="w-6 h-6 rounded-full bg-[var(--canvas-deep)] text-[var(--ink)] text-[12px] font-bold flex items-center justify-center shrink-0">
                    1
                  </span>
                  <span>
                    Tap the <strong className="text-[var(--ink)] inline-flex items-center gap-0.5"><Share className="w-3.5 h-3.5 inline" /> Share</strong> button at the bottom of Safari.
                  </span>
                </div>
                <div className="flex items-start gap-2.5">
                  <span className="w-6 h-6 rounded-full bg-[var(--canvas-deep)] text-[var(--ink)] text-[12px] font-bold flex items-center justify-center shrink-0">
                    2
                  </span>
                  <span>
                    Scroll down and tap <strong className="text-[var(--ink)]">&ldquo;Add to Home Screen&rdquo;</strong>, then tap <strong className="text-[var(--ink)]">Add</strong>.
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="s-card p-4 space-y-3">
              <div className="text-[13px] font-semibold text-[var(--ink)]">
                {isAndroid ? 'Android (Google Chrome)' : 'Chrome / Edge Browser'}
              </div>
              <div className="space-y-2.5 text-[13px] text-[var(--ink-soft)]">
                <div className="flex items-start gap-2.5">
                  <span className="w-6 h-6 rounded-full bg-[var(--canvas-deep)] text-[var(--ink)] text-[12px] font-bold flex items-center justify-center shrink-0">
                    1
                  </span>
                  <span>
                    Tap the <strong className="text-[var(--ink)] inline-flex items-center gap-0.5"><MoreVertical className="w-3.5 h-3.5 inline" /> menu</strong> (top-right corner of Chrome).
                  </span>
                </div>
                <div className="flex items-start gap-2.5">
                  <span className="w-6 h-6 rounded-full bg-[var(--canvas-deep)] text-[var(--ink)] text-[12px] font-bold flex items-center justify-center shrink-0">
                    2
                  </span>
                  <span>
                    Tap <strong className="text-[var(--ink)]">&ldquo;Install app&rdquo;</strong> or{' '}
                    <strong className="text-[var(--ink)]">&ldquo;Add to Home screen&rdquo;</strong> and confirm.
                  </span>
                </div>
              </div>
            </div>
          )}

          <div className="text-[12px] text-[var(--ink-faint)] px-1">
            Once installed, MS Farms opens full-screen from your Home Screen and works even with weak farm internet.
          </div>
        </div>
      </ModalSheet>
    </>
  );
};
