import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Disc3, ArrowRight, ShieldCheck, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, serverConfig, loginAsGuest, loginWithGoogle } = useAuth();

  const [displayName, setDisplayName] = useState('');
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const googleBtnRef = useRef(null);
  const redirectPath = location.state?.from || '/home';

  useEffect(() => {
    if (user) {
      navigate(redirectPath, { replace: true });
    }
  }, [user, navigate, redirectPath]);

  useEffect(() => {
    const clientId = serverConfig.googleClientId;
    if (!clientId || !googleBtnRef.current) return;

    let cancelled = false;

    const initializeGoogleButton = () => {
      if (cancelled || !window.google?.accounts?.id || !googleBtnRef.current) return;
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: async (response) => {
          try {
            setError('');
            setSubmitting(true);
            await loginWithGoogle(response.credential);
            navigate(redirectPath, { replace: true });
          } catch (err) {
            setError(err.message || 'Google sign-in failed.');
          } finally {
            setSubmitting(false);
          }
        },
      });

      googleBtnRef.current.innerHTML = '';
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: 'filled_black',
        size: 'large',
        width: 332,
        text: 'continue_with',
        shape: 'rectangular',
      });
    };

    if (window.google?.accounts?.id) {
      initializeGoogleButton();
      return () => {
        cancelled = true;
      };
    }

    const existingScript = document.querySelector('script[data-google-gsi="true"]');
    if (existingScript) {
      existingScript.addEventListener('load', initializeGoogleButton);
      return () => {
        cancelled = true;
        existingScript.removeEventListener('load', initializeGoogleButton);
      };
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.dataset.googleGsi = 'true';
    script.addEventListener('load', initializeGoogleButton);
    document.body.appendChild(script);

    return () => {
      cancelled = true;
      script.removeEventListener('load', initializeGoogleButton);
    };
  }, [serverConfig.googleClientId, loginWithGoogle, navigate, redirectPath]);

  const handleGuestSubmit = async (e) => {
    e.preventDefault();
    if (!displayName.trim()) {
      setError('Please enter a display name to continue.');
      return;
    }

    try {
      setError('');
      setSubmitting(true);
      await loginAsGuest(displayName);
      navigate(redirectPath, { replace: true });
    } catch (err) {
      setError(err.message || 'Could not start session.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        padding: '24px',
        backgroundColor: '#141414',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      {/* Subtle Cinema Backdrop */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'radial-gradient(ellipse at 50% 0%, rgba(229, 9, 20, 0.16) 0%, rgba(20, 20, 20, 0.95) 58%, #141414 100%)',
          pointerEvents: 'none',
        }}
      />

      <div
        style={{
          position: 'relative',
          zIndex: 1,
          width: '100%',
          maxWidth: '430px',
          backgroundColor: 'rgba(24, 24, 24, 0.96)',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: '12px',
          padding: '44px 40px',
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.75)',
          animation: 'fadeIn 0.45s ease',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '10px',
            marginBottom: '8px',
          }}
        >
          <Disc3 size={30} color="#E50914" />
          <span
            style={{
              fontSize: '1.85rem',
              fontWeight: 900,
              letterSpacing: '2px',
              color: '#E50914',
            }}
          >
            MUSICTOGETHER
          </span>
        </div>

        <p
          style={{
            textAlign: 'center',
            fontSize: '0.88rem',
            color: '#b3b3b3',
            marginBottom: '30px',
            lineHeight: 1.5,
          }}
        >
          Host synchronized watch & listen rooms with zero name conflicts.
        </p>

        {serverConfig.googleClientId && (
          <div style={{ marginBottom: '22px' }}>
            <div
              ref={googleBtnRef}
              style={{
                display: 'flex',
                justifyContent: 'center',
                minHeight: '44px',
              }}
            />
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                marginTop: '20px',
                color: '#808080',
                fontSize: '0.75rem',
              }}
            >
              <span style={{ flex: 1, height: '1px', backgroundColor: 'rgba(255,255,255,0.1)' }} />
              <span>OR QUICK SESSION</span>
              <span style={{ flex: 1, height: '1px', backgroundColor: 'rgba(255,255,255,0.1)' }} />
            </div>
          </div>
        )}

        <form onSubmit={handleGuestSubmit} style={{ display: 'flex', flexDirection: 'column' }}>
          <label
            htmlFor="display-name-input"
            style={{
              fontSize: '0.8rem',
              fontWeight: 600,
              color: '#b3b3b3',
              marginBottom: '8px',
            }}
          >
            Display Name
          </label>
          <input
            id="display-name-input"
            type="text"
            placeholder="Enter your name"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            maxLength={32}
            style={{
              backgroundColor: '#2b2b2b',
              border: focused ? '1px solid #E50914' : '1px solid rgba(255,255,255,0.08)',
              borderRadius: '6px',
              padding: '14px 16px',
              color: '#ffffff',
              fontSize: '0.96rem',
              outline: 'none',
            }}
          />

          {error && (
            <div
              style={{
                marginTop: '12px',
                padding: '10px 12px',
                borderRadius: '6px',
                backgroundColor: 'rgba(229, 9, 20, 0.14)',
                border: '1px solid rgba(229, 9, 20, 0.35)',
                color: '#ff6b6b',
                fontSize: '0.8rem',
              }}
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
            style={{
              marginTop: '20px',
              width: '100%',
              padding: '14px 18px',
              borderRadius: '6px',
              backgroundColor: hovered ? '#F40612' : '#E50914',
              color: '#ffffff',
              fontSize: '0.98rem',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              transform: hovered && !submitting ? 'translateY(-1px)' : 'none',
              boxShadow: hovered ? '0 8px 24px rgba(229, 9, 20, 0.35)' : 'none',
            }}
          >
            {submitting ? 'Entering...' : 'Enter Studio'}
            <ArrowRight size={18} />
          </button>
        </form>

        <div
          style={{
            marginTop: '24px',
            paddingTop: '18px',
            borderTop: '1px solid rgba(255, 255, 255, 0.06)',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
            fontSize: '0.75rem',
            color: '#808080',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <ShieldCheck size={14} color="#46d369" />
            <span>
              {serverConfig.googleClientId
                ? 'Google OAuth active — verified account identity.'
                : 'Unique UUID identity automatically secures host & chat attribution.'}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Sparkles size={14} color="#f5c518" />
            <span>Room creators host playback; invited friends join as Listeners.</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default Login;
