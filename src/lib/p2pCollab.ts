import Peer, { DataConnection } from 'peerjs';

export type CollabSocketLike = WebSocket | P2pGuestSocket;

interface RawEnvelope {
  __heRaw: string;
}

interface ChunkEnvelope {
  __heChunkId: string;
  idx: number;
  total: number;
  part: string;
}

const CHUNK_SIZE = 12_000;

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

function createPeerInstance(customId?: string): Peer {
  const opts = {
    debug: 0,
    config: { iceServers: ICE_SERVERS },
  };
  return customId ? new Peer(customId, opts) : new Peer(opts);
}

function sendChunked(conn: DataConnection, payload: string): void {
  if (!conn.open) return;
  if (payload.length <= CHUNK_SIZE) {
    const msg: RawEnvelope = { __heRaw: payload };
    conn.send(msg);
    return;
  }
  const chunkId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const total = Math.ceil(payload.length / CHUNK_SIZE);
  for (let idx = 0; idx < total; idx++) {
    const msg: ChunkEnvelope = {
      __heChunkId: chunkId,
      idx,
      total,
      part: payload.slice(idx * CHUNK_SIZE, (idx + 1) * CHUNK_SIZE),
    };
    conn.send(msg);
  }
}

function createEnvelopeDecoder(onMessage: (text: string) => void) {
  const pending = new Map<string, { parts: string[]; count: number; total: number; createdAt: number }>();

  return (raw: unknown) => {
    if (typeof raw === 'string') {
      onMessage(raw);
      return;
    }
    if (!raw || typeof raw !== 'object') return;
    const obj = raw as Partial<RawEnvelope & ChunkEnvelope>;
    if (typeof obj.__heRaw === 'string') {
      onMessage(obj.__heRaw);
      return;
    }
    if (
      typeof obj.__heChunkId === 'string' &&
      typeof obj.idx === 'number' &&
      typeof obj.total === 'number' &&
      typeof obj.part === 'string' &&
      obj.total > 0 &&
      obj.total <= 2048 &&
      obj.idx >= 0 &&
      obj.idx < obj.total
    ) {
      const now = Date.now();
      for (const [key, entry] of pending) {
        if (now - entry.createdAt > 30_000) pending.delete(key);
      }
      let bucket = pending.get(obj.__heChunkId);
      if (!bucket) {
        bucket = {
          parts: new Array<string>(obj.total),
          count: 0,
          total: obj.total,
          createdAt: now,
        };
        pending.set(obj.__heChunkId, bucket);
      }
      if (bucket.parts[obj.idx] === undefined) {
        bucket.parts[obj.idx] = obj.part;
        bucket.count += 1;
      }
      if (bucket.count >= bucket.total) {
        pending.delete(obj.__heChunkId);
        onMessage(bucket.parts.join(''));
      }
    }
  };
}

/**
 * Host-side bridge: registers a public WebRTC signaling ID and pipes every remote
 * guest DataChannel directly into a dedicated local /ws/collab WebSocket on the host.
 */
export class P2pHostBridge {
  private peer: Peer | null = null;
  private destroyed = false;
  private activeLinks = new Set<{ conn: DataConnection; ws: WebSocket }>();
  private peerId: string | null = null;

  constructor(
    private localWsUrl: string,
    private onStatus?: (state: 'connecting' | 'ready' | 'error', peerId: string | null, err?: string) => void
  ) {}

  start(): Promise<string> {
    this.onStatus?.('connecting', null);
    return new Promise((resolve, reject) => {
      if (this.destroyed) {
        reject(new Error('Bridge destroyed'));
        return;
      }
      const randSuffix = Math.random().toString(36).slice(2, 8);
      const id = `helium-${Date.now().toString(36)}-${randSuffix}`;
      const peer = createPeerInstance(id);
      this.peer = peer;

      let settled = false;
      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          const msg = 'Timed out connecting to global P2P signaling.';
          this.onStatus?.('error', null, msg);
          reject(new Error(msg));
        }
      }, 12_000);

      peer.on('open', (assignedId) => {
        if (this.destroyed) return;
        this.peerId = assignedId;
        this.onStatus?.('ready', assignedId);
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve(assignedId);
        }
      });

      peer.on('disconnected', () => {
        if (!this.destroyed && peer && !peer.destroyed) {
          window.setTimeout(() => {
            if (!this.destroyed && !peer.destroyed && peer.disconnected) {
              try {
                peer.reconnect();
              } catch {
                // ignore reconnect failures
              }
            }
          }, 1500);
        }
      });

      peer.on('error', (err) => {
        const msg = err?.message || 'P2P signaling error';
        this.onStatus?.('error', this.peerId, msg);
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          reject(new Error(msg));
        }
      });

      peer.on('connection', (conn) => {
        if (this.destroyed) {
          conn.close();
          return;
        }
        this.attachGuestConnection(conn);
      });
    });
  }

  private attachGuestConnection(conn: DataConnection): void {
    const localWs = new WebSocket(this.localWsUrl);
    const link = { conn, ws: localWs };
    this.activeLinks.add(link);

    const bufferedToHost: string[] = [];
    const decodeFromGuest = createEnvelopeDecoder((text) => {
      if (localWs.readyState === WebSocket.OPEN) {
        localWs.send(text);
      } else if (localWs.readyState === WebSocket.CONNECTING) {
        bufferedToHost.push(text);
      }
    });

    const cleanup = () => {
      this.activeLinks.delete(link);
      try {
        if (conn.open) conn.close();
      } catch {
        // ignore
      }
      try {
        if (localWs.readyState === WebSocket.OPEN || localWs.readyState === WebSocket.CONNECTING) {
          localWs.close();
        }
      } catch {
        // ignore
      }
    };

    localWs.onopen = () => {
      while (bufferedToHost.length > 0) {
        const next = bufferedToHost.shift();
        if (next !== undefined) localWs.send(next);
      }
    };

    localWs.onmessage = (ev) => {
      if (typeof ev.data === 'string' && conn.open) {
        sendChunked(conn, ev.data);
      }
    };

    localWs.onclose = cleanup;
    localWs.onerror = cleanup;

    conn.on('data', decodeFromGuest);
    conn.on('close', cleanup);
    conn.on('error', cleanup);
  }

  getPeerId(): string | null {
    return this.peerId;
  }

  destroy(): void {
    this.destroyed = true;
    for (const link of this.activeLinks) {
      try {
        link.conn.close();
      } catch {
        // ignore
      }
      try {
        link.ws.close();
      } catch {
        // ignore
      }
    }
    this.activeLinks.clear();
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }
    this.peerId = null;
  }
}

/**
 * Guest-side WebSocket-compatible transport backed by a WebRTC DataChannel
 * directly to the host's P2pHostBridge.
 */
export class P2pGuestSocket {
  readyState = 0; // CONNECTING
  onopen: ((ev?: unknown) => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onclose: ((ev?: unknown) => void) | null = null;
  onerror: ((ev?: unknown) => void) | null = null;

  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private closed = false;
  private pendingSends: string[] = [];
  private connectTimer: number | null = null;

  constructor(
    hostPeerId: string,
    private onDiagnosticError?: (message: string) => void
  ) {
    const peer = createPeerInstance();
    this.peer = peer;

    this.connectTimer = window.setTimeout(() => {
      if (this.readyState === 0 && !this.closed) {
        this.fail(
          'Could not connect directly to the host PC (their session may have ended or a strict firewall blocked P2P).'
        );
      }
    }, 15_000);

    peer.on('open', () => {
      if (this.closed) return;
      const conn = peer.connect(hostPeerId, { reliable: true, serialization: 'json' });
      this.conn = conn;

      const decode = createEnvelopeDecoder((text) => {
        if (!this.closed) {
          this.onmessage?.({ data: text });
        }
      });

      conn.on('open', () => {
        if (this.closed) return;
        if (this.connectTimer) {
          window.clearTimeout(this.connectTimer);
          this.connectTimer = null;
        }
        this.readyState = 1; // OPEN
        while (this.pendingSends.length > 0) {
          const item = this.pendingSends.shift();
          if (item !== undefined) sendChunked(conn, item);
        }
        this.onopen?.();
      });

      conn.on('data', decode);

      conn.on('close', () => {
        if (!this.closed) {
          this.readyState = 3;
          this.closed = true;
          this.cleanup();
          this.onclose?.();
        }
      });

      conn.on('error', (err) => {
        this.fail(err?.message || 'Peer connection error');
      });
    });

    peer.on('error', (err) => {
      const msg =
        err?.type === 'peer-unavailable'
          ? 'Host session is offline or that invite link has expired.'
          : err?.message || 'Failed to connect to host peer.';
      this.fail(msg);
    });
  }

  private fail(message: string): void {
    if (this.closed) return;
    this.onDiagnosticError?.(message);
    this.readyState = 3;
    this.closed = true;
    this.cleanup();
    this.onerror?.(new Error(message));
    this.onclose?.();
  }

  send(data: string): void {
    if (this.closed || this.readyState === 3) return;
    if (this.readyState === 1 && this.conn?.open) {
      sendChunked(this.conn, data);
    } else {
      this.pendingSends.push(data);
    }
  }

  close(): void {
    if (this.closed) return;
    this.readyState = 3;
    this.closed = true;
    this.cleanup();
    this.onclose?.();
  }

  private cleanup(): void {
    if (this.connectTimer) {
      window.clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
    try {
      this.conn?.close();
    } catch {
      // ignore
    }
    try {
      this.peer?.destroy();
    } catch {
      // ignore
    }
    this.conn = null;
    this.peer = null;
    this.pendingSends = [];
  }
}
