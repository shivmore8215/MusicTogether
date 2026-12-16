import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Play,
  Plus,
  Trash2,
  Hash,
  Crown,
  Radio,
  ArrowRight,
  UserPlus,
} from 'lucide-react';
import Navbar from '../components/Navbar';
import InviteModal from '../components/InviteModal';
import { useAuth } from '../context/AuthContext';
import { API_BASE } from '../utils/config';

function parseRoomCodeInput(raw) {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  try {
    if (/^https?:\/\//i.test(trimmed)) {
      const url = new URL(trimmed);
      const parts = url.pathname.split('/').filter(Boolean);
      const idx = parts.findIndex((p) => p.toLowerCase() === 'room');
      if (idx !== -1 && parts[idx + 1]) {
        return parts[idx + 1].trim().toUpperCase();
      }
    }
  } catch {
    // Fall back to direct code
  }
  return trimmed.toUpperCase();
}

function Home() {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [roomName, setRoomName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [rooms, setRooms] = useState([]);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [hoveredCard, setHoveredCard] = useState(null);
  const [inviteRoom, setInviteRoom] = useState(null);

  useEffect(() => {
    if (!user) {
      navigate('/', { replace: true });
      return;
    }

    let active = true;
    setLoadingRooms(true);
    fetch(`${API_BASE}/api/rooms?ownerId=${encodeURIComponent(user.userId)}`)
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        if (active && Array.isArray(data)) {
          setRooms(data);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingRooms(false);
      });

    return () => {
      active = false;
    };
  }, [user, navigate]);

  const handleCreateRoom = async (e) => {
    e.preventDefault();
    if (!roomName.trim() || !user) return;

    try {
      setErrorMsg('');
      setCreating(true);
      const res = await fetch(`${API_BASE}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: roomName.trim(),
          ownerId: user.userId,
          ownerName: user.name,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not create room.');
      }
      setRooms((prev) => [data, ...prev]);
      setRoomName('');
      navigate(`/room/${data.roomId}`, { state: { roomData: data } });
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setCreating(false);
    }
  };

  const handleJoinByCode = async (e) => {
    e.preventDefault();
    const code = parseRoomCodeInput(joinCode);
    if (!code) return;

    try {
      setErrorMsg('');
      setJoining(true);
      const res = await fetch(`${API_BASE}/api/rooms/${encodeURIComponent(code)}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'No active room found for that Room ID.');
      }
      navigate(`/room/${data.roomId}`, { state: { roomData: data } });
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setJoining(false);
    }
  };

  const handleDeleteRoom = async (e, roomId) => {
    e.stopPropagation();
    if (!user) return;
    try {
      const res = await fetch(`${API_BASE}/api/rooms/${encodeURIComponent(roomId)}`, {
        method: 'DELETE',
        headers: { 'x-user-id': user.userId },
      });
      if (res.ok) {
        setRooms((prev) => prev.filter((r) => r.roomId !== roomId));
      }
    } catch {
      // Ignore network hiccup
    }
  };

  const handleOpenInvite = (e, room) => {
    e.stopPropagation();
    setInviteRoom(room);
  };

  if (!user) return null;

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#141414', color: '#fff' }}>
      <Navbar />

      {/* ─── Netflix-Style Hero Billboard ─── */}
      <section
        style={{
          paddingTop: '110px',
          paddingBottom: '48px',
          paddingLeft: '4%',
          paddingRight: '4%',
          background:
            'radial-gradient(ellipse at 15% 0%, rgba(229, 9, 20, 0.22) 0%, rgba(20, 20, 20, 0.92) 55%, #141414 100%)',
          borderBottom: '1px solid rgba(255, 255, 255, 0.06)',
        }}
      >
        <div style={{ maxWidth: '1260px', margin: '0 auto' }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: '5px 12px',
              borderRadius: '9999px',
              backgroundColor: 'rgba(229, 9, 20, 0.14)',
              border: '1px solid rgba(229, 9, 20, 0.35)',
              color: '#ff6b6b',
              fontSize: '0.72rem',
              fontWeight: 700,
              letterSpacing: '1.2px',
              marginBottom: '16px',
            }}
          >
            <Radio size={13} />
            SYNCHRONIZED LISTEN PARTY
          </div>

          <h1
            style={{
              fontSize: 'clamp(2rem, 4vw, 3.1rem)',
              fontWeight: 900,
              letterSpacing: '-0.03em',
              lineHeight: 1.08,
              marginBottom: '14px',
            }}
          >
            Welcome back, {user.name}.
          </h1>
          <p
            style={{
              fontSize: '1.02rem',
              color: '#b3b3b3',
              maxWidth: '640px',
              lineHeight: 1.55,
              marginBottom: '32px',
            }}
          >
            Start a room as the <strong style={{ color: '#fff' }}>Host</strong> to control YouTube
            and audio streams, or enter a <strong style={{ color: '#fff' }}>Room Code</strong> to
            join friends as a synchronized Listener.
          </p>

          {/* Create & Join Action Panels */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
              gap: '18px',
            }}
          >
            {/* Create Room */}
            <form
              onSubmit={handleCreateRoom}
              style={{
                backgroundColor: 'rgba(24, 24, 24, 0.9)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                borderRadius: '10px',
                padding: '20px',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Crown size={16} color="#E50914" />
                <span style={{ fontSize: '0.88rem', fontWeight: 700, color: '#fff' }}>
                  Create & Host a Room
                </span>
              </div>
              <div style={{ display: 'flex', gap: '10px' }}>
                <input
                  type="text"
                  placeholder="Session title (e.g. Late Night Lo-Fi)"
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  maxLength={48}
                  style={{
                    flex: 1,
                    backgroundColor: '#2b2b2b',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: '6px',
                    padding: '12px 14px',
                    color: '#fff',
                    fontSize: '0.9rem',
                    outline: 'none',
                  }}
                />
                <button
                  type="submit"
                  disabled={creating || !roomName.trim()}
                  style={{
                    backgroundColor: roomName.trim() ? '#E50914' : '#333',
                    color: '#fff',
                    borderRadius: '6px',
                    padding: '12px 18px',
                    fontWeight: 700,
                    fontSize: '0.88rem',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <Plus size={17} />
                  {creating ? 'Creating...' : 'Create'}
                </button>
              </div>
            </form>

            {/* Join by Code */}
            <form
              onSubmit={handleJoinByCode}
              style={{
                backgroundColor: 'rgba(24, 24, 24, 0.9)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                borderRadius: '10px',
                padding: '20px',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Hash size={16} color="#46d369" />
                <span style={{ fontSize: '0.88rem', fontWeight: 700, color: '#fff' }}>
                  Join as Listener with Code
                </span>
              </div>
              <div style={{ display: 'flex', gap: '10px' }}>
                <input
                  type="text"
                  placeholder="Paste Room ID or invite link"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value)}
                  maxLength={160}
                  style={{
                    flex: 1,
                    backgroundColor: '#2b2b2b',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: '6px',
                    padding: '12px 14px',
                    color: '#fff',
                    fontSize: '0.9rem',
                    outline: 'none',
                  }}
                />
                <button
                  type="submit"
                  disabled={joining || !joinCode.trim()}
                  style={{
                    backgroundColor: joinCode.trim() ? '#ffffff' : '#333',
                    color: joinCode.trim() ? '#141414' : '#808080',
                    borderRadius: '6px',
                    padding: '12px 18px',
                    fontWeight: 700,
                    fontSize: '0.88rem',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {joining ? 'Joining...' : 'Join'}
                  <ArrowRight size={16} />
                </button>
              </div>
            </form>
          </div>

          {errorMsg && (
            <div
              style={{
                marginTop: '16px',
                padding: '12px 16px',
                borderRadius: '6px',
                backgroundColor: 'rgba(229, 9, 20, 0.15)',
                border: '1px solid rgba(229, 9, 20, 0.38)',
                color: '#ff8080',
                fontSize: '0.86rem',
                fontWeight: 500,
              }}
            >
              {errorMsg}
            </div>
          )}
        </div>
      </section>

      {/* ─── Hosted Sessions Grid (16:9 Netflix Cards) ─── */}
      <main style={{ maxWidth: '1260px', margin: '0 auto', padding: '36px 4% 64px 4%' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '20px',
          }}
        >
          <h2 style={{ fontSize: '1.25rem', fontWeight: 700, color: '#fff' }}>
            Your Hosted Sessions
          </h2>
          <span style={{ fontSize: '0.8rem', color: '#808080' }}>
            {rooms.length} {rooms.length === 1 ? 'room' : 'rooms'}
          </span>
        </div>

        {loadingRooms ? (
          <div style={{ color: '#808080', fontSize: '0.9rem', padding: '32px 0' }}>
            Loading your rooms...
          </div>
        ) : rooms.length === 0 ? (
          <div
            style={{
              backgroundColor: '#181818',
              border: '1px dashed rgba(255, 255, 255, 0.12)',
              borderRadius: '10px',
              padding: '48px 24px',
              textAlign: 'center',
              color: '#808080',
            }}
          >
            <p style={{ fontSize: '1rem', fontWeight: 600, color: '#b3b3b3', marginBottom: '6px' }}>
              No hosted rooms yet
            </p>
            <p style={{ fontSize: '0.85rem' }}>
              Create a room above to unlock host playback controls and share a room code.
            </p>
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
              gap: '20px',
            }}
          >
            {rooms.map((room, index) => {
              const isHovered = hoveredCard === room.roomId;
              return (
                <div
                  key={room.roomId}
                  onClick={() => navigate(`/room/${room.roomId}`, { state: { roomData: room } })}
                  onMouseEnter={() => setHoveredCard(room.roomId)}
                  onMouseLeave={() => setHoveredCard(null)}
                  style={{
                    position: 'relative',
                    aspectRatio: '16 / 9',
                    borderRadius: '8px',
                    overflow: 'hidden',
                    cursor: 'pointer',
                    background:
                      'linear-gradient(135deg, #261215 0%, #1a1a1a 50%, #111111 100%)',
                    border: isHovered
                      ? '1px solid rgba(229, 9, 20, 0.7)'
                      : '1px solid rgba(255, 255, 255, 0.08)',
                    transform: isHovered ? 'scale(1.03)' : 'scale(1)',
                    boxShadow: isHovered
                      ? '0 16px 36px rgba(0, 0, 0, 0.75)'
                      : '0 6px 18px rgba(0, 0, 0, 0.45)',
                    transition: 'transform 220ms ease, border-color 220ms ease, box-shadow 220ms ease',
                    animation: `fadeIn 0.35s ease ${index * 0.04}s both`,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    padding: '16px',
                  }}
                >
                  {/* Top Row: Host badge + actions */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        padding: '4px 9px',
                        borderRadius: '4px',
                        backgroundColor: 'rgba(229, 9, 20, 0.9)',
                        color: '#fff',
                        fontSize: '0.68rem',
                        fontWeight: 800,
                        letterSpacing: '0.7px',
                      }}
                    >
                      <Crown size={11} />
                      HOST
                    </span>

                    <div style={{ display: 'flex', gap: '8px', zIndex: 3 }}>
                      <button
                        type="button"
                        title="Invite friends"
                        onClick={(e) => handleOpenInvite(e, room)}
                        style={{
                          height: '30px',
                          padding: '0 10px',
                          borderRadius: '9999px',
                          backgroundColor: 'rgba(20, 20, 20, 0.85)',
                          border: '1px solid rgba(255, 255, 255, 0.25)',
                          color: '#fff',
                          fontSize: '0.72rem',
                          fontWeight: 600,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                        }}
                      >
                        <UserPlus size={12} />
                        <span>Invite</span>
                      </button>
                      <button
                        type="button"
                        title="Delete Room"
                        aria-label={`Delete ${room.name}`}
                        onClick={(e) => handleDeleteRoom(e, room.roomId)}
                        style={{
                          width: '30px',
                          height: '30px',
                          borderRadius: '50%',
                          backgroundColor: 'rgba(20, 20, 20, 0.85)',
                          border: '1px solid rgba(255, 255, 255, 0.25)',
                          color: '#b3b3b3',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  {/* Hover Center Play Overlay */}
                  {isHovered && (
                    <div
                      style={{
                        position: 'absolute',
                        top: '50%',
                        left: '50%',
                        transform: 'translate(-50%, -50%)',
                        width: '50px',
                        height: '50px',
                        borderRadius: '50%',
                        backgroundColor: 'rgba(229, 9, 20, 0.92)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        boxShadow: '0 8px 24px rgba(229, 9, 20, 0.5)',
                        pointerEvents: 'none',
                      }}
                    >
                      <Play size={22} fill="#fff" color="#fff" style={{ marginLeft: '3px' }} />
                    </div>
                  )}

                  {/* Bottom Metadata */}
                  <div>
                    <div
                      style={{
                        fontSize: '1.08rem',
                        fontWeight: 700,
                        color: '#fff',
                        marginBottom: '6px',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {room.name}
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        fontSize: '0.75rem',
                        color: '#b3b3b3',
                      }}
                    >
                      <span
                        style={{
                          color: '#46d369',
                          fontWeight: 600,
                        }}
                      >
                        Active Session
                      </span>
                      <span
                        style={{
                          color: '#808080',
                          maxWidth: '58%',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {room.playbackState?.mediaTitle
                          ? room.playbackState.mediaTitle
                          : 'Ready to stream'}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      <InviteModal
        open={Boolean(inviteRoom)}
        roomId={inviteRoom?.roomId}
        roomName={inviteRoom?.name}
        onClose={() => setInviteRoom(null)}
      />
    </div>
  );
}

export default Home;
