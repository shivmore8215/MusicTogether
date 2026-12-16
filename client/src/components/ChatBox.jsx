import React, { useEffect, useRef, useState } from 'react';
import { Crown, MessageCircle, SendHorizontal, TriangleAlert } from 'lucide-react';

function ChatBox({ roomId, user, ownerId, socket, disabled = false }) {
  const [messages, setMessages] = useState([]);
  const [inputValue, setInputValue] = useState('');
  const [focused, setFocused] = useState(false);
  const [deliveryError, setDeliveryError] = useState('');
  const messagesEndRef = useRef(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    if (!socket) return undefined;

    const handleChatHistory = (history) => {
      if (Array.isArray(history)) {
        setMessages(history);
      }
    };

    const handleReceiveMessage = (data) => {
      setMessages((prev) => [
        ...prev,
        {
          id: `rx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          userId: data.userId,
          username: data.username,
          avatar: data.avatar || null,
          message: data.message,
          time: data.time,
        },
      ]);
    };

    const handleSystemEvent = (text) => {
      setMessages((prev) => [
        ...prev,
        {
          id: `sys_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          isSystem: true,
          message: text,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    };

    const handleUserJoined = (data) => {
      if (data?.username && !data.silent) {
        handleSystemEvent(`${data.username} joined the room`);
      }
    };

    const handleUserLeft = (data) => {
      if (data?.username) {
        handleSystemEvent(`${data.username} left the room`);
      }
    };

    const handleConnect = () => {
      setDeliveryError('');
    };

    socket.on('connect', handleConnect);
    socket.on('chat_history', handleChatHistory);
    socket.on('receive_message', handleReceiveMessage);
    socket.on('user_joined', handleUserJoined);
    socket.on('user_left', handleUserLeft);

    return () => {
      socket.off('connect', handleConnect);
      socket.off('chat_history', handleChatHistory);
      socket.off('receive_message', handleReceiveMessage);
      socket.off('user_joined', handleUserJoined);
      socket.off('user_left', handleUserLeft);
    };
  }, [socket]);

  const handleSend = (e) => {
    e.preventDefault();
    const trimmed = inputValue.trim();
    if (!trimmed || !user || disabled) return;

    if (!socket || !socket.connected) {
      setDeliveryError('Connection lost. Wait for reconnection before sending.');
      return;
    }

    setDeliveryError('');
    const localId = `tx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const payload = {
      roomId,
      userId: user.userId,
      username: user.name,
      avatar: user.avatar || null,
      message: trimmed,
    };

    setMessages((prev) => [...prev, { ...payload, id: localId, time, pending: true }]);
    setInputValue('');

    let settled = false;
    const timeoutId = setTimeout(() => {
      if (settled) return;
      settled = true;
      setMessages((prev) =>
        prev.map((m) => (m.id === localId ? { ...m, pending: false, failed: true } : m))
      );
      setDeliveryError('Message delivery timed out. Please try again.');
    }, 5000);

    socket.emit('send_message', payload, (ack) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      if (ack?.ok) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === localId ? { ...m, time: ack.time || m.time, pending: false } : m
          )
        );
      } else {
        setMessages((prev) =>
          prev.map((m) => (m.id === localId ? { ...m, pending: false, failed: true } : m))
        );
        setDeliveryError(ack?.error || 'Failed to deliver message.');
      }
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      {/* Scrollable Messages */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          padding: '12px 14px',
          display: 'flex',
          flexDirection: 'column',
          gap: '11px',
        }}
      >
        {messages.length === 0 && (
          <div
            style={{
              margin: 'auto',
              textAlign: 'center',
              color: '#6b6b6b',
              fontSize: '0.84rem',
              padding: '24px 12px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <MessageCircle size={26} color="#5a5a66" />
            <span>No messages yet. Say hello to start the conversation!</span>
          </div>
        )}

        {messages.map((msg, idx) => {
          if (msg.isSystem) {
            return (
              <div
                key={msg.id || `sys_${idx}`}
                style={{
                  textAlign: 'center',
                  fontSize: '0.72rem',
                  color: '#808080',
                  padding: '2px 10px',
                }}
              >
                {msg.message}
              </div>
            );
          }

          const isMe = msg.userId === user?.userId;
          const isHostMsg = ownerId && msg.userId === ownerId;
          const avatarInitial = (msg.username || '?').charAt(0).toUpperCase();

          return (
            <div
              key={msg.id || `${msg.userId}_${idx}`}
              style={{
                display: 'flex',
                flexDirection: isMe ? 'row-reverse' : 'row',
                alignItems: 'flex-end',
                gap: '8px',
              }}
            >
              {msg.avatar ? (
                <img
                  src={msg.avatar}
                  alt={msg.username}
                  referrerPolicy="no-referrer"
                  style={{
                    width: '26px',
                    height: '26px',
                    borderRadius: '50%',
                    objectFit: 'cover',
                    flexShrink: 0,
                    border: '1px solid rgba(255,255,255,0.14)',
                  }}
                />
              ) : (
                <div
                  style={{
                    width: '26px',
                    height: '26px',
                    borderRadius: '50%',
                    backgroundColor: isMe ? '#E50914' : '#2f2f2f',
                    color: '#fff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '0.68rem',
                    fontWeight: 800,
                    flexShrink: 0,
                  }}
                >
                  {avatarInitial}
                </div>
              )}

              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: isMe ? 'flex-end' : 'flex-start',
                  maxWidth: '80%',
                  minWidth: 0,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    marginBottom: '3px',
                    padding: '0 2px',
                  }}
                >
                  <span
                    style={{
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      color: isMe ? '#ff7a80' : '#d4d4d4',
                    }}
                  >
                    {isMe ? `${msg.username} (You)` : msg.username}
                  </span>
                  {isHostMsg && (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '3px',
                        fontSize: '0.6rem',
                        fontWeight: 800,
                        color: '#f5c518',
                        backgroundColor: 'rgba(245, 197, 24, 0.14)',
                        padding: '1px 5px',
                        borderRadius: '4px',
                      }}
                    >
                      <Crown size={9} />
                      HOST
                    </span>
                  )}
                  {msg.time && (
                    <span style={{ fontSize: '0.64rem', color: '#6b6b6b' }}>{msg.time}</span>
                  )}
                </div>

                <div
                  style={{
                    padding: '9px 13px',
                    borderRadius: isMe ? '14px 14px 4px 14px' : '14px 14px 14px 4px',
                    backgroundColor: msg.failed
                      ? 'rgba(229, 9, 20, 0.28)'
                      : isMe
                        ? '#E50914'
                        : '#262626',
                    border: msg.failed
                      ? '1px solid rgba(255, 107, 107, 0.5)'
                      : isMe
                        ? 'none'
                        : '1px solid rgba(255, 255, 255, 0.06)',
                    color: '#ffffff',
                    fontSize: '0.86rem',
                    lineHeight: 1.4,
                    wordBreak: 'break-word',
                    opacity: msg.pending ? 0.72 : 1,
                  }}
                >
                  {msg.message}
                </div>

                {msg.failed && (
                  <span style={{ fontSize: '0.66rem', color: '#ff8080', marginTop: '3px' }}>
                    Failed to send
                  </span>
                )}
              </div>
            </div>
          );
        })}
        <div ref={messagesEndRef} />
      </div>

      {/* Delivery Error Banner */}
      {deliveryError && (
        <div
          style={{
            margin: '0 12px 8px 12px',
            padding: '7px 10px',
            borderRadius: '6px',
            backgroundColor: 'rgba(229, 9, 20, 0.14)',
            border: '1px solid rgba(229, 9, 20, 0.35)',
            color: '#ff8080',
            fontSize: '0.74rem',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
          }}
        >
          <TriangleAlert size={13} style={{ flexShrink: 0 }} />
          <span>{deliveryError}</span>
        </div>
      )}

      {/* Floating Pill Input */}
      <form
        onSubmit={handleSend}
        style={{
          padding: '10px 12px',
          borderTop: '1px solid rgba(255, 255, 255, 0.08)',
          backgroundColor: '#161616',
          flexShrink: 0,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            backgroundColor: '#2a2a2a',
            borderRadius: '9999px',
            padding: '4px 6px 4px 14px',
            border: focused
              ? '1px solid rgba(229, 9, 20, 0.7)'
              : '1px solid rgba(255, 255, 255, 0.08)',
            transition: 'border-color 150ms ease',
          }}
        >
          <input
            type="text"
            value={inputValue}
            disabled={disabled}
            onChange={(e) => setInputValue(e.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            placeholder={disabled ? 'Room ended' : 'Send a message...'}
            maxLength={500}
            style={{
              flex: 1,
              backgroundColor: 'transparent',
              border: 'none',
              outline: 'none',
              color: '#fff',
              fontSize: '0.86rem',
              padding: '7px 0',
            }}
          />
          <button
            type="submit"
            disabled={disabled || !inputValue.trim()}
            title="Send message"
            aria-label="Send message"
            style={{
              width: '34px',
              height: '34px',
              borderRadius: '50%',
              backgroundColor: !disabled && inputValue.trim() ? '#E50914' : 'transparent',
              color: !disabled && inputValue.trim() ? '#fff' : '#6b6b6b',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <SendHorizontal
              size={16}
              style={{ marginLeft: !disabled && inputValue.trim() ? '2px' : 0 }}
            />
          </button>
        </div>
      </form>
    </div>
  );
}

export default ChatBox;
