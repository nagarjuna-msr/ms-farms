import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface ModalSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  headerLeft?: React.ReactNode;
  headerRight?: React.ReactNode;
  footer?: React.ReactNode;
  hideHeader?: boolean;
  maxHeightClass?: string;
  bodyClassName?: string;
  children: React.ReactNode;
}

let activeModalCount = 0;
let savedScrollY = 0;

export function useBodyScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return;

    activeModalCount += 1;
    if (activeModalCount === 1) {
      savedScrollY = window.scrollY;
      const b = document.body.style;
      b.position = 'fixed';
      b.top = `-${savedScrollY}px`;
      b.left = '0';
      b.right = '0';
      b.overflow = 'hidden';
    }

    return () => {
      activeModalCount = Math.max(0, activeModalCount - 1);
      if (activeModalCount === 0) {
        const b = document.body.style;
        b.position = '';
        b.top = '';
        b.left = '';
        b.right = '';
        b.overflow = '';
        window.scrollTo(0, savedScrollY);
      }
    };
  }, [active]);
}

export const ModalSheet: React.FC<ModalSheetProps> = ({
  open,
  onClose,
  title,
  subtitle,
  headerLeft,
  headerRight,
  footer,
  hideHeader = false,
  maxHeightClass = 'max-h-[90dvh]',
  bodyClassName = 'px-5 py-4',
  children
}) => {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useBodyScrollLock(open);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 modal-backdrop-in"
      style={{
        background: 'rgba(20, 30, 23, 0.52)',
        backdropFilter: 'blur(4px)',
        WebkitBackdropFilter: 'blur(4px)'
      }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`w-full max-w-[460px] ${maxHeightClass} flex flex-col rounded-t-[24px] sm:rounded-[24px] overflow-hidden modal-sheet-up`}
        style={{
          background: 'var(--canvas)',
          border: '1px solid rgba(230, 220, 200, 0.95)',
          boxShadow: 'var(--shadow-sheet)'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Native Grab Handle */}
        <div className="flex justify-center pt-2.5 pb-1 shrink-0 sm:hidden">
          <div className="w-9 h-1 rounded-full" style={{ background: 'rgba(30, 42, 33, 0.16)' }} />
        </div>

        {/* Sticky Header */}
        {!hideHeader && (
          <div
            className="px-5 pt-2 sm:pt-5 pb-3.5 flex items-center justify-between gap-3 shrink-0 border-b"
            style={{ borderColor: 'var(--hairline)' }}
          >
            <div className="flex items-center gap-3 min-w-0">
              {headerLeft}
              <div className="min-w-0">
                {title && (
                  <h3 className="text-[16px] font-semibold leading-snug text-[var(--ink)] truncate">
                    {title}
                  </h3>
                )}
                {subtitle && (
                  <div className="text-[12px] text-[var(--ink-soft)] truncate mt-0.5">{subtitle}</div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {headerRight}
              <button
                type="button"
                onClick={onClose}
                className="hit-slop w-9 h-9 rounded-full flex items-center justify-center press"
                style={{ background: 'var(--canvas-deep)', color: 'var(--ink-soft)' }}
                aria-label="Close"
              >
                <X className="w-4 h-4" strokeWidth={2.2} />
              </button>
            </div>
          </div>
        )}

        {/* Scrollable Body */}
        <div className={`min-h-0 flex-1 overflow-y-auto overscroll-contain ${bodyClassName}`}>
          {children}
        </div>

        {/* Optional Sticky Footer CTA */}
        {footer && (
          <div
            className="px-5 pt-3 pb-[max(16px,env(safe-area-inset-bottom))] shrink-0 border-t"
            style={{
              background: 'var(--porcelain)',
              borderColor: 'var(--hairline)'
            }}
          >
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
