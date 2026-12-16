import React, { useState } from 'react';
import { CircleCheck, Copy, Link2, UserPlus, X } from 'lucide-react';

async function copyTextWithFallback(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

function InviteModal({ open, roomId, roomName, onClose }) {
  const [copiedType, setCopiedType] = useState(null); // 'id' | 'link' | null
  const [copyError, setCopyError] = useState('');

  if (!open || !roomId) return null;

  const basePath = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
  const inviteUrl = `${window.location.origin}${basePath}/room/${roomId}`;

  const handleCopy = async (type, value) => {
    setCopyError('');
    const success = await copyTextWithFallback(value);
    if (success) {
      setCopiedType(type);
      setTimeout(() => setCopiedType(null), 2200);
    } else {
      setCopyError('Clipboard permission denied. Copy the value manually from above.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="invite-modal-heading"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 2500,
        backgroundColor: 'rgba(0, 0, 0, 0.78)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '420px',
          backgroundColor: '#181818',
          border: '1px solid rgba(255, 255, 255, 0.12)',
          borderRadius: '12px',
          padding: '26px 24px',
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.85)',
          animation: 'fadeIn 0.2s ease',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: '12px',
            marginBottom: '16px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div
              style={{
                width: '38px',
                height: '38px',
                borderRadius: '8px',
                backgroundColor: 'rgba(229, 9, 20, 0.14)',
                border: '1px solid rgba(229, 9, 20, 0.35)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <UserPlus size={18} color="#E50914" />
            </div>
            <div>
              <h2
                id="invite-modal-heading"
                style={{ fontSize: '1.08rem', fontWeight: 800, color: '#ffffff' }}
              >
                Invite people to your room
              </h2>
              <p style={{ fontSize: '0.8rem', color: '#8c8c8c', marginTop: '2px' }}>
                Share {roomName ? `"${roomName}"` : 'this listening session'} with friends.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            title="Close invite dialog"
            aria-label="Close invite dialog"
            style={{
              width: '30px',
              height: '30px',
              borderRadius: '50%',
              backgroundColor: 'rgba(255, 255, 255, 0.06)',
              color: '#b3b3b3',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Room ID Reveal Box (only shown inside this Invite modal) */}
        <div
          style={{
            backgroundColor: '#121212',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: '8px',
            padding: '12px 14px',
            marginBottom: '16px',
          }}
        >
          <div style={{ fontSize: '0.7rem', color: '#808080', marginBottom: '4px', fontWeight: 600 }}>
            ROOM ID
          </div>
          <div
            style={{
              fontFamily: 'monospace',
              fontSize: '1.08rem',
              fontWeight: 700,
              letterSpacing: '2px',
              color: '#ffffff',
              userSelect: 'all',
            }}
          >
            {roomId}
          </div>
          <div
            style={{
              fontSize: '0.72rem',
              color: '#808080',
              marginTop: '8px',
              wordBreak: 'break-all',
              userSelect: 'all',
            }}
          >
            {inviteUrl}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <button
            type="button"
            onClick={() => handleCopy('id', roomId)}
            style={{
              width: '100%',
              padding: '11px 16px',
              borderRadius: '6px',
              backgroundColor: copiedType === 'id' ? 'rgba(70, 211, 105, 0.16)' : '#E50914',
              border: copiedType === 'id' ? '1px solid rgba(70, 211, 105, 0.45)' : 'none',
              color: copiedType === 'id' ? '#46d369' : '#ffffff',
              fontSize: '0.88rem',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
            }}
          >
            {copiedType === 'id' ? <CircleCheck size={16} /> : <Copy size={16} />}
            {copiedType === 'id' ? 'Room ID Copied!' : 'Copy Room ID'}
          </button>

          <button
            type="button"
            onClick={() => handleCopy('link', inviteUrl)}
            style={{
              width: '100%',
              padding: '11px 16px',
              borderRadius: '6px',
              backgroundColor:
                copiedType === 'link' ? 'rgba(70, 211, 105, 0.16)' : 'rgba(255, 255, 255, 0.08)',
              border:
                copiedType === 'link'
                  ? '1px solid rgba(70, 211, 105, 0.45)'
                  : '1px solid rgba(255, 255, 255, 0.14)',
              color: copiedType === 'link' ? '#46d369' : '#ffffff',
              fontSize: '0.88rem',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
            }}
          >
            {copiedType === 'link' ? <CircleCheck size={16} /> : <Link2 size={16} />}
            {copiedType === 'link' ? 'Invite Link Copied!' : 'Copy Invite Link'}
          </button>

          <button
            type="button"
            onClick={onClose}
            style={{
              width: '100%',
              padding: '10px 16px',
              borderRadius: '6px',
              backgroundColor: 'transparent',
              border: '1px solid rgba(255, 255, 255, 0.12)',
              color: '#b3b3b3',
              fontSize: '0.84rem',
              fontWeight: 600,
            }}
          >
            Close
          </button>
        </div>

        {copyError && (
          <div
            style={{
              marginTop: '12px',
              padding: '8px 10px',
              borderRadius: '6px',
              backgroundColor: 'rgba(245, 197, 24, 0.14)',
              border: '1px solid rgba(245, 197, 24, 0.35)',
              color: '#f5c518',
              fontSize: '0.76rem',
              textAlign: 'center',
            }}
          >
            {copyError}
          </div>
        )}
      </div>
    </div>
  );
}

export default InviteModal;
