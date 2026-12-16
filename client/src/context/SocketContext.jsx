import React, { createContext, useContext, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { API_BASE } from '../utils/config';

const SocketContext = createContext({
  socket: null,
  connected: false,
  reconnecting: false,
  clockOffsetMs: 0,
});

// eslint-disable-next-line react-refresh/only-export-components
export function useSocket() {
  return useContext(SocketContext);
}

export function SocketProvider({ children }) {
  const [socket, setSocket] = useState(null);
  const [connected, setConnected] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);

  useEffect(() => {
    const instance = io(API_BASE, {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
    });

    const measureClockOffset = () => {
      const clientSentAt = Date.now();
      instance.emit('sync_ping', { clientSentAt }, (reply) => {
        if (!reply?.serverTime) return;
        const rtt = Math.max(0, Date.now() - clientSentAt);
        const offset = reply.serverTime - (clientSentAt + rtt / 2);
        setClockOffsetMs(offset);
      });
    };

    instance.on('connect', () => {
      setConnected(true);
      setReconnecting(false);
      measureClockOffset();
    });

    instance.on('disconnect', (reason) => {
      setConnected(false);
      if (reason !== 'io client disconnect') {
        setReconnecting(true);
      }
    });

    instance.io.on('reconnect_attempt', () => {
      setReconnecting(true);
    });

    setSocket(instance);

    return () => {
      instance.disconnect();
    };
  }, []);

  return (
    <SocketContext.Provider value={{ socket, connected, reconnecting, clockOffsetMs }}>
      {children}
    </SocketContext.Provider>
  );
}
