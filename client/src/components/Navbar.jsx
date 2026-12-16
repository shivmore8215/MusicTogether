import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ChevronDown,
  Crown,
  Disc3,
  Headphones,
  LogOut,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';

function Navbar({ compact = false, roomRole = null, onBeforeLeave = null }) {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { connected, reconnecting } = useSocket();
  const [logoutHovered, setLogoutHovered] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const accountMenuRef = useRef(null);

  const displayName = user?.name || 'Guest';
  const initial = displayName.charAt(0).toUpperCase();

  useEffect(() => {
    if (!accountOpen) return undefined;
    const handleClickOutside = (e) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target)) {
        setAccountOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [accountOpen]);

  const handleGoHome = () => {
    if (typeof onBeforeLeave === 'function') {
      const handledNavigation = onBeforeLeave('home');
      if (handledNavigation === true) return;
    }
    navigate('/home');
  };

  const handleLogout = () => {
    setAccountOpen(false);
    if (typeof onBeforeLeave === 'function') {
      onBeforeLeave('logout');
    }
    logout();
    navigate('/');
  };

  return (
    <nav
      style={{
        position: compact ? 'relative' : 'fixed',
        top: 0,
        left: 0,
        right: 0,
        height: compact ? '50px' : '64px',
        flexShrink: 0,
        padding: compact ? '0 2%' : '0 4%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        background: compact
          ? '#0f0f13'
          : 'linear-gradient(180deg, rgba(11,11,14,0.94) 0%, rgba(18,18,22,0.82) 72%, transparent 100%)',
        backdropFilter: 'blur(12px)',
        borderBottom: '1px solid rgba(255, 255, 255, 0.07)',
        zIndex: 1000,
      }}
    >
      <button
        type="button"
        onClick={handleGoHome}
        style={{
          background: 'transparent',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          padding: 0,
          flexShrink: 0,
        }}
      >
        <Disc3 size={compact ? 20 : 23} color="#E50914" />
        <span
          style={{
            fontSize: compact ? 'clamp(0.86rem, 3.2vw, 1.05rem)' : 'clamp(0.95rem, 4vw, 1.25rem)',
            fontWeight: 900,
            letterSpacing: '1.2px',
            color: '#E50914',
            whiteSpace: 'nowrap',
          }}
        >
          MUSICTOGETHER
        </span>
      </button>

      <div style={{ display: 'flex', alignItems: 'center', gap: compact ? '8px' : '12px', minWidth: 0 }}>
        {/* Live Connection Indicator */}
        <div
          title={
            connected
              ? 'Real-time sync connected'
              : reconnecting
                ? 'Reconnecting to server...'
                : 'Connecting to server'
          }
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '5px',
            padding: '4px 9px',
            borderRadius: '9999px',
            backgroundColor: 'rgba(255, 255, 255, 0.05)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            fontSize: '0.67rem',
            fontWeight: 700,
            color: connected ? '#46d369' : '#f5c518',
            flexShrink: 0,
          }}
        >
          <span
            style={{
              width: '7px',
              height: '7px',
              borderRadius: '50%',
              backgroundColor: connected ? '#46d369' : '#f5c518',
            }}
          />
          <span className="mt-hide-sm">
            {connected ? 'LIVE SYNC' : reconnecting ? 'RECONNECTING' : 'CONNECTING'}
          </span>
        </div>

        {/* User Avatar, Name & Session Info Popover */}
        <div ref={accountMenuRef} style={{ position: 'relative' }}>
          <button
            type="button"
            onClick={() => setAccountOpen((prev) => !prev)}
            aria-expanded={accountOpen}
            aria-label="Account and session information"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '3px 8px 3px 4px',
              borderRadius: '8px',
              backgroundColor: accountOpen ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.03)',
              border: '1px solid rgba(255,255,255,0.08)',
              minWidth: 0,
            }}
          >
            {user?.avatar ? (
              <img
                src={user.avatar}
                alt={displayName}
                referrerPolicy="no-referrer"
                style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: '6px',
                  objectFit: 'cover',
                  border: '1px solid rgba(255,255,255,0.2)',
                  flexShrink: 0,
                }}
              />
            ) : (
              <div
                style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: '6px',
                  backgroundColor: '#E50914',
                  color: '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 800,
                  fontSize: '0.82rem',
                  flexShrink: 0,
                }}
              >
                {initial}
              </div>
            )}

            <div
              className="mt-hide-sm"
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                lineHeight: 1.15,
                minWidth: 0,
              }}
            >
              <span
                style={{
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  color: '#fff',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  maxWidth: '130px',
                }}
              >
                {displayName}
              </span>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '3px',
                  fontSize: '0.64rem',
                  color: '#848491',
                }}
              >
                <ShieldCheck size={10} color={user?.provider === 'google' ? '#46d369' : '#848491'} />
                {user?.provider === 'google' ? 'Google Verified' : 'Session Active'}
              </span>
            </div>

            <ChevronDown size={13} color="#848491" className="mt-hide-sm" />
          </button>

          {accountOpen && (
            <div
              style={{
                position: 'absolute',
                top: 'calc(100% + 8px)',
                right: 0,
                width: '235px',
                backgroundColor: '#18181f',
                border: '1px solid rgba(255, 255, 255, 0.14)',
                borderRadius: '10px',
                padding: '12px',
                boxShadow: '0 16px 40px rgba(0, 0, 0, 0.72)',
                zIndex: 1200,
                animation: 'fadeIn 0.15s ease',
              }}
            >
              <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#fff', marginBottom: '2px' }}>
                {displayName}
              </div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px',
                  fontSize: '0.7rem',
                  color: '#9ca3af',
                  marginBottom: '8px',
                }}
              >
                <UserCheck size={11} color="#46d369" />
                <span>
                  {user?.provider === 'google' ? 'Google OAuth Account' : 'Guest Persistent Session'}
                </span>
              </div>

              {roomRole && (
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: '3px 8px',
                    borderRadius: '9999px',
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    backgroundColor:
                      roomRole === 'Host' ? 'rgba(229, 9, 20, 0.16)' : 'rgba(255, 255, 255, 0.08)',
                    color: roomRole === 'Host' ? '#ff6b6b' : '#d4d4d8',
                    marginBottom: '10px',
                  }}
                >
                  {roomRole === 'Host' ? <Crown size={11} /> : <Headphones size={11} />}
                  <span>Room Role: {roomRole}</span>
                </div>
              )}

              <div
                style={{
                  fontSize: '0.68rem',
                  color: '#71717a',
                  paddingTop: '8px',
                  borderTop: '1px solid rgba(255,255,255,0.08)',
                }}
              >
                Connection: <strong style={{ color: connected ? '#46d369' : '#f5c518' }}>{connected ? 'Live' : 'Reconnecting'}</strong>
              </div>
            </div>
          )}
        </div>

        {/* Direct Sign Out */}
        <button
          type="button"
          onClick={handleLogout}
          title="Sign Out"
          aria-label="Sign Out"
          onMouseEnter={() => setLogoutHovered(true)}
          onMouseLeave={() => setLogoutHovered(false)}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            backgroundColor: logoutHovered ? 'rgba(229, 9, 20, 0.16)' : 'transparent',
            border: logoutHovered
              ? '1px solid #E50914'
              : '1px solid rgba(255, 255, 255, 0.14)',
            color: logoutHovered ? '#ffffff' : '#b8b8c2',
            padding: '6px 10px',
            borderRadius: '7px',
            fontSize: '0.76rem',
            fontWeight: 600,
            flexShrink: 0,
          }}
        >
          <LogOut size={14} />
          <span className="mt-hide-sm">Sign Out</span>
        </button>
      </div>
    </nav>
  );
}

export default Navbar;
