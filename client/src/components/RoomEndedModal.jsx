import React from 'react';
import { AlertOctagon, Radio } from 'lucide-react';

function RoomEndedModal({ open, reason, message, onAcknowledge }) {
  if (!open) return null;

  const isDisconnect = reason === 'host_disconnected';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="room-ended-heading"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 3000,
        backgroundColor: 'rgba(0, 0, 0, 0.84)',
        backdropFilter: 'blur(10px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '420px',
          backgroundColor: '#181818',
          border: '1px solid rgba(229, 9, 20, 0.45)',
          borderRadius: '12px',
          padding: '32px 28px',
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.85)',
          textAlign: 'center',
          animation: 'fadeIn 0.25s ease',
        }}
      >
        <div
          style={{
            width: '56px',
            height: '56px',
            borderRadius: '50%',
            backgroundColor: 'rgba(229, 9, 20, 0.16)',
            border: '1px solid rgba(229, 9, 20, 0.4)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 16px auto',
          }}
        >
          {isDisconnect ? (
            <Radio size={28} color="#E50914" />
          ) : (
            <AlertOctagon size={28} color="#E50914" />
          )}
        </div>

        <h2
          id="room-ended-heading"
          style={{
            fontSize: '1.3rem',
            fontWeight: 800,
            color: '#ffffff',
            marginBottom: '10px',
          }}
        >
          Listening Session Ended
        </h2>

        <p
          style={{
            fontSize: '0.94rem',
            color: '#d4d4d4',
            lineHeight: 1.55,
            marginBottom: '24px',
          }}
        >
          {message || 'This listening session has been closed.'}
        </p>

        <button
          type="button"
          autoFocus
          onClick={onAcknowledge}
          style={{
            width: '100%',
            backgroundColor: '#E50914',
            color: '#ffffff',
            borderRadius: '6px',
            padding: '12px 20px',
            fontSize: '0.94rem',
            fontWeight: 700,
            boxShadow: '0 6px 20px rgba(229, 9, 20, 0.35)',
          }}
        >
          OK, Got it
        </button>
      </div>
    </div>
  );
}

export default RoomEndedModal;
