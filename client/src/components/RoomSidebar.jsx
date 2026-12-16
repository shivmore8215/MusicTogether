import React, { useEffect, useState } from 'react';
import { Crown, Headphones, ListMusic, MessageCircle, Users, VolumeX } from 'lucide-react';
import ChatBox from './ChatBox';
import ParticipantDetailsPanel from './ParticipantDetailsPanel';
import QueuePanel from './QueuePanel';

function RoomSidebar({
  participants,
  onlineCount,
  loadingParticipants,
  roomId,
  user,
  ownerId,
  socket,
  isRoomClosed,
  isOwner,
  currentTrack,
  queueState,
  onPlayQueueItem,
  onReorderQueue,
  onRemoveQueueItem,
  onApproveSuggestion,
  onDismissSuggestion,
  onPlayTrackNow,
  onSetPlaybackMode,
}) {
  const [activeTab, setActiveTab] = useState('chat'); // 'listeners' | 'chat' | 'queue'
  const [selectedUserId, setSelectedUserId] = useState(null);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (!socket) return undefined;
    const handleNewMsg = () => {
      if (activeTab !== 'chat') {
        setUnreadCount((c) => c + 1);
      }
    };
    socket.on('receive_message', handleNewMsg);
    return () => {
      socket.off('receive_message', handleNewMsg);
    };
  }, [socket, activeTab]);

  const handleSwitchTab = (tab) => {
    setActiveTab(tab);
    if (tab === 'chat') {
      setUnreadCount(0);
    }
  };

  const selectedParticipant = selectedUserId
    ? participants.find((p) => p.userId === selectedUserId) || null
    : null;

  const queueList = queueState?.queue || [];
  const suggestionList = queueState?.suggestions || [];
  const queueBadgeCount = queueList.length + suggestionList.length;

  return (
    <div className="mt-sidebar-col">
      <div
        className="mt-chat-col"
        style={{
          display: 'flex',
          flexDirection: 'column',
          height: '100%',
        }}
      >
        {/* Top Switchable Tabs: Listeners | Chat | Queue */}
        <div
          role="tablist"
          aria-label="Room sidebar sections"
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr 1fr',
            gap: '6px',
            padding: '8px',
            backgroundColor: '#121216',
            borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
            flexShrink: 0,
          }}
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'listeners'}
            onClick={() => handleSwitchTab('listeners')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '5px',
              padding: '7px 6px',
              borderRadius: '7px',
              fontSize: '0.76rem',
              fontWeight: 700,
              backgroundColor: activeTab === 'listeners' ? '#E50914' : 'rgba(255, 255, 255, 0.05)',
              color: activeTab === 'listeners' ? '#ffffff' : '#b8b8c2',
            }}
          >
            <Users size={13} />
            <span>Listeners ({onlineCount})</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'chat'}
            onClick={() => handleSwitchTab('chat')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '5px',
              padding: '7px 6px',
              borderRadius: '7px',
              fontSize: '0.76rem',
              fontWeight: 700,
              backgroundColor: activeTab === 'chat' ? '#E50914' : 'rgba(255, 255, 255, 0.05)',
              color: activeTab === 'chat' ? '#ffffff' : '#b8b8c2',
            }}
          >
            <MessageCircle size={13} />
            <span>Chat</span>
            {unreadCount > 0 && activeTab !== 'chat' && (
              <span
                style={{
                  minWidth: '16px',
                  height: '16px',
                  padding: '0 4px',
                  borderRadius: '9999px',
                  backgroundColor: '#E50914',
                  color: '#fff',
                  fontSize: '0.64rem',
                  fontWeight: 800,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'queue'}
            onClick={() => handleSwitchTab('queue')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '5px',
              padding: '7px 6px',
              borderRadius: '7px',
              fontSize: '0.76rem',
              fontWeight: 700,
              backgroundColor: activeTab === 'queue' ? '#E50914' : 'rgba(255, 255, 255, 0.05)',
              color: activeTab === 'queue' ? '#ffffff' : '#b8b8c2',
            }}
          >
            <ListMusic size={13} />
            <span>Queue</span>
            {queueBadgeCount > 0 && (
              <span
                style={{
                  minWidth: '16px',
                  height: '16px',
                  padding: '0 4px',
                  borderRadius: '9999px',
                  backgroundColor:
                    activeTab === 'queue'
                      ? 'rgba(0, 0, 0, 0.35)'
                      : suggestionList.length > 0
                        ? '#f5c518'
                        : 'rgba(255, 255, 255, 0.14)',
                  color:
                    activeTab === 'queue'
                      ? '#fff'
                      : suggestionList.length > 0
                        ? '#111'
                        : '#fff',
                  fontSize: '0.64rem',
                  fontWeight: 800,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {queueBadgeCount}
              </span>
            )}
          </button>
        </div>

        {/* Listeners Tab View */}
        <div
          style={{
            display: activeTab === 'listeners' ? 'flex' : 'none',
            flex: 1,
            minHeight: 0,
            flexDirection: 'column',
            padding: '12px',
            gap: '10px',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
            }}
          >
            {loadingParticipants ? (
              <div style={{ color: '#848491', fontSize: '0.84rem', padding: '18px', textAlign: 'center' }}>
                Loading participants...
              </div>
            ) : participants.length === 0 ? (
              <div style={{ color: '#848491', fontSize: '0.84rem', padding: '18px', textAlign: 'center' }}>
                No participants connected yet.
              </div>
            ) : (
              participants.map((p) => {
                const isMe = p.userId === user?.userId;
                const isSelected = selectedUserId === p.userId;

                return (
                  <button
                    key={p.userId}
                    type="button"
                    className="mt-card-hover"
                    onClick={() => setSelectedUserId(p.userId)}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px',
                      padding: '9px 11px',
                      borderRadius: '8px',
                      textAlign: 'left',
                      backgroundColor: isSelected
                        ? 'rgba(229, 9, 20, 0.14)'
                        : 'rgba(255, 255, 255, 0.04)',
                      border: isSelected
                        ? '1px solid rgba(229, 9, 20, 0.45)'
                        : '1px solid rgba(255, 255, 255, 0.06)',
                      opacity: p.online ? 1 : 0.65,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                      <div style={{ position: 'relative', flexShrink: 0 }}>
                        {p.avatar ? (
                          <img
                            src={p.avatar}
                            alt={p.username}
                            referrerPolicy="no-referrer"
                            style={{
                              width: '32px',
                              height: '32px',
                              borderRadius: '50%',
                              objectFit: 'cover',
                            }}
                          />
                        ) : (
                          <div
                            style={{
                              width: '32px',
                              height: '32px',
                              borderRadius: '50%',
                              backgroundColor: p.isOwner ? '#E50914' : '#333',
                              color: '#fff',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: '0.82rem',
                              fontWeight: 800,
                            }}
                          >
                            {p.username.charAt(0).toUpperCase()}
                          </div>
                        )}
                        <span
                          style={{
                            position: 'absolute',
                            right: -1,
                            bottom: -1,
                            width: '9px',
                            height: '9px',
                            borderRadius: '50%',
                            backgroundColor: p.online ? '#46d369' : '#666',
                            border: '2px solid #18181d',
                          }}
                        />
                      </div>

                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: '0.84rem',
                            fontWeight: 600,
                            color: '#fff',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {p.username}
                          {isMe ? ' (You)' : ''}
                        </div>
                        <div style={{ fontSize: '0.68rem', color: p.online ? '#46d369' : '#848491' }}>
                          {p.online ? 'Online' : 'Offline'}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                      {p.isMuted && <VolumeX size={13} color="#f5c518" title="Muted locally" />}
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          padding: '3px 8px',
                          borderRadius: '9999px',
                          fontSize: '0.66rem',
                          fontWeight: 800,
                          backgroundColor: p.isOwner
                            ? 'rgba(229, 9, 20, 0.16)'
                            : 'rgba(255, 255, 255, 0.08)',
                          color: p.isOwner ? '#ff6b6b' : '#b8b8c2',
                        }}
                      >
                        {p.isOwner ? <Crown size={10} /> : <Headphones size={10} />}
                        {p.isOwner ? 'Host' : 'Listener'}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {selectedUserId && (
            <ParticipantDetailsPanel
              participant={selectedParticipant}
              loading={loadingParticipants && !selectedParticipant}
              onClose={() => setSelectedUserId(null)}
            />
          )}
        </div>

        {/* Chat Tab View (kept mounted to preserve message history, scroll, and draft) */}
        <div
          style={{
            display: activeTab === 'chat' ? 'flex' : 'none',
            flex: 1,
            minHeight: 0,
            flexDirection: 'column',
          }}
        >
          <ChatBox
            roomId={roomId}
            user={user}
            ownerId={ownerId}
            socket={socket}
            disabled={isRoomClosed}
          />
        </div>

        {/* Queue Tab View */}
        <div
          style={{
            display: activeTab === 'queue' ? 'flex' : 'none',
            flex: 1,
            minHeight: 0,
            flexDirection: 'column',
          }}
        >
          <QueuePanel
            currentTrack={currentTrack}
            queue={queueList}
            suggestions={suggestionList}
            history={queueState?.history || []}
            playbackMode={queueState?.playbackMode || { repeat: 'off', shuffle: false }}
            isOwner={isOwner}
            onPlayQueueItem={onPlayQueueItem}
            onReorderQueue={onReorderQueue}
            onRemoveQueueItem={onRemoveQueueItem}
            onApproveSuggestion={onApproveSuggestion}
            onDismissSuggestion={onDismissSuggestion}
            onPlayTrackNow={onPlayTrackNow}
            onSetPlaybackMode={onSetPlaybackMode}
          />
        </div>
      </div>
    </div>
  );
}

export default RoomSidebar;
