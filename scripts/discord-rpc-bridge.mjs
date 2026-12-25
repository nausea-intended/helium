#!/usr/bin/env node
/**
 * Helium → Discord Rich Presence Bridge (zero dependencies)
 *
 * Usage:
 *   DISCORD_CLIENT_ID="YOUR_APP_ID" node scripts/discord-rpc-bridge.mjs
 *
 * Connects directly to Discord Desktop's local IPC pipe on Windows, macOS, and Linux,
 * polls http://127.0.0.1:3000/api/presence, and updates your live Discord status automatically.
 */
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const CLIENT_ID = (process.env.DISCORD_CLIENT_ID || '').replace(/[^0-9]/g, '');
const PRESENCE_URL = process.env.HELIUM_PRESENCE_URL || 'http://127.0.0.1:3000/api/presence';
const POLL_MS = 4000;

if (!CLIENT_ID) {
  console.error('[helium-discord] Set DISCORD_CLIENT_ID to your Discord Application Client ID.');
  process.exit(1);
}

function getIpcPaths() {
  if (process.platform === 'win32') {
    return Array.from({ length: 10 }, (_, i) => `\\\\?\\pipe\\discord-ipc-${i}`);
  }
  const base =
    process.env.XDG_RUNTIME_DIR ||
    process.env.TMPDIR ||
    process.env.TMP ||
    process.env.TEMP ||
    os.tmpdir() ||
    '/tmp';
  const candidates = [];
  for (let i = 0; i < 10; i++) {
    candidates.push(path.join(base, `discord-ipc-${i}`));
    candidates.push(path.join('/tmp', `discord-ipc-${i}`));
  }
  return Array.from(new Set(candidates));
}

function encodePacket(op, data) {
  const payload = Buffer.from(JSON.stringify(data), 'utf8');
  const header = Buffer.alloc(8);
  header.writeInt32LE(op, 0);
  header.writeInt32LE(payload.length, 4);
  return Buffer.concat([header, payload]);
}

let socket = null;
let ready = false;
let lastHash = '';
let connecting = false;

function connectDiscord() {
  if (connecting || (socket && !socket.destroyed)) return;
  connecting = true;
  const paths = getIpcPaths();

  const tryNext = (idx) => {
    if (idx >= paths.length) {
      connecting = false;
      return;
    }
    const ipcPath = paths[idx];
    const s = net.createConnection(ipcPath);
    let settled = false;

    const fail = () => {
      if (settled) return;
      settled = true;
      s.destroy();
      tryNext(idx + 1);
    };

    s.once('error', fail);
    s.once('connect', () => {
      settled = true;
      connecting = false;
      socket = s;
      ready = false;
      lastHash = '';
      console.log('[helium-discord] Connected to Discord IPC:', ipcPath);
      s.write(encodePacket(0, { v: 1, client_id: CLIENT_ID }));

      let buf = Buffer.alloc(0);
      s.on('data', (chunk) => {
        buf = Buffer.concat([buf, chunk]);
        while (buf.length >= 8) {
          const op = buf.readInt32LE(0);
          const len = buf.readInt32LE(4);
          if (buf.length < 8 + len) break;
          const body = buf.subarray(8, 8 + len).toString('utf8');
          buf = buf.subarray(8 + len);
          if (op === 1) {
            try {
              const msg = JSON.parse(body);
              if (msg.evt === 'READY') {
                ready = true;
                console.log('[helium-discord] Ready! Syncing Helium activity automatically.');
                syncPresence().catch(() => {});
              }
            } catch {
              // ignore malformed packet
            }
          }
        }
      });

      s.on('close', () => {
        ready = false;
        socket = null;
        console.log('[helium-discord] Disconnected from Discord — will retry.');
      });
    });
  };

  tryNext(0);
}

function sendActivity(activity) {
  if (!socket || !ready || socket.destroyed) return;
  socket.write(
    encodePacket(1, {
      cmd: 'SET_ACTIVITY',
      args: { pid: process.pid, activity },
      nonce: crypto.randomUUID(),
    })
  );
}

async function syncPresence() {
  if (!socket || !ready) {
    connectDiscord();
    return;
  }
  const res = await fetch(PRESENCE_URL);
  if (!res.ok) return;
  const p = await res.json();
  if (!p.enabled) {
    if (lastHash !== 'disabled') {
      lastHash = 'disabled';
      sendActivity(null);
    }
    return;
  }

  const activity = {
    details: String(p.details || 'Editing in Helium').slice(0, 128),
    state: p.state ? String(p.state).slice(0, 128) : undefined,
    timestamps: typeof p.startTimestamp === 'number' ? { start: Math.floor(p.startTimestamp) } : undefined,
    assets: {
      large_image: 'helium-icon',
      large_text: 'Helium Code Editor',
    },
    party:
      typeof p.partySize === 'number' && p.partySize > 1
        ? {
            id: 'helium-collab',
            size: [p.partySize, Math.max(p.partySize, p.partyMax || p.partySize)],
          }
        : undefined,
  };

  const hash = JSON.stringify(activity);
  if (hash === lastHash) return;
  lastHash = hash;
  sendActivity(activity);
}

process.on('SIGINT', () => {
  try {
    if (socket && ready) sendActivity(null);
    socket?.end();
  } catch {
    // ignore
  }
  process.exit(0);
});

console.log('[helium-discord] Watching Helium at', PRESENCE_URL);
connectDiscord();
setInterval(() => {
  syncPresence().catch(() => {});
}, POLL_MS);
