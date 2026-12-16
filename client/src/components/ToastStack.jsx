import React from 'react';
import { CircleCheck, CircleX, Info, X } from 'lucide-react';

const TONE_STYLES = {
  success: {
    bg: 'rgba(18, 28, 22, 0.94)',
    border: 'rgba(70, 211, 105, 0.4)',
    color: '#46d369',
    Icon: CircleCheck,
  },
  error: {
    bg: 'rgba(32, 16, 18, 0.95)',
    border: 'rgba(229, 9, 20, 0.5)',
    color: '#ff6b6b',
    Icon: CircleX,
  },
  info: {
    bg: 'rgba(20, 24, 32, 0.95)',
    border: 'rgba(56, 189, 248, 0.38)',
    color: '#38bdf8',
    Icon: Info,
  },
};

function ToastStack({ toasts, onDismiss }) {
  if (!toasts?.length) return null;

  return (
    <div
      aria-live="polite"
      style={{
        position: 'fixed',
        top: '64px',
        right: '18px',
        zIndex: 2500,
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
        maxWidth: '340px',
        width: 'calc(100vw - 36px)',
        pointerEvents: 'none',
      }}
    >
      {toasts.map((toast) => {
        const tone = TONE_STYLES[toast.type] || TONE_STYLES.info;
        const ToneIcon = tone.Icon;
        return (
          <div
            key={toast.id}
            style={{
              pointerEvents: 'auto',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
              padding: '10px 12px',
              borderRadius: '10px',
              backgroundColor: tone.bg,
              border: `1px solid ${tone.border}`,
              boxShadow: '0 14px 32px rgba(0, 0, 0, 0.65)',
              backdropFilter: 'blur(10px)',
              animation: 'fadeIn 0.18s ease',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
              <ToneIcon size={15} color={tone.color} style={{ flexShrink: 0 }} />
              <span
                style={{
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  color: '#f4f4f6',
                  lineHeight: 1.35,
                }}
              >
                {toast.message}
              </span>
            </div>

            <button
              type="button"
              title="Dismiss notification"
              aria-label="Dismiss notification"
              onClick={() => onDismiss(toast.id)}
              style={{
                background: 'transparent',
                color: '#9ca3af',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <X size={13} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export default ToastStack;
