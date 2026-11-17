import * as http from 'node:http';
import type { Socket } from 'node:net';

type Daemon = { port: number; token: string };
type Reply = { status: number; body: string; socket: Socket };

function request(
  daemon: Daemon, agent: http.Agent, method: 'GET' | 'POST',
  body: (() => string) | undefined, expectedSocket?: Socket,
): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const fail = () => reject(new Error('Private input connection failed'));
    const req = http.request({ host: '127.0.0.1', port: daemon.port, method, path: '/private-input', agent,
      headers: { Authorization: `Bearer ${daemon.token}`, 'Content-Type': 'application/json' } }, res => {
      const socket = res.socket;
      let text = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { text += chunk; if (text.length > 4096) req.destroy(); });
      res.on('end', () => resolve({ status: res.statusCode || 0, body: text, socket }));
      res.on('error', fail);
    });
    req.on('error', fail);
    req.setTimeout(10_000, () => req.destroy());
    req.on('socket', socket => {
      if (expectedSocket && (socket !== expectedSocket || socket.destroyed)) {
        req.destroy();
        return;
      }
      try { req.end(body?.()); } catch { req.destroy(); }
    });
  });
}

export async function sendPrivateInput(
  daemon: Daemon, tabId: number, selector: string, url: string, readInput: () => string,
): Promise<void> {
  const agent = new http.Agent({ keepAlive: true, maxSockets: 1, maxFreeSockets: 1 });
  try {
    const handshake = await request(daemon, agent, 'GET', undefined);
    if (handshake.status !== 200) throw new Error('Private input unavailable');
    const capability = JSON.parse(handshake.body);
    if (capability?.version !== 1 || typeof capability.instanceId !== 'string' || !capability.instanceId) {
      throw new Error('Private input unavailable');
    }
    const result = await request(daemon, agent, 'POST', () => {
      const value = readInput();
      if (!value) throw new Error('Private input is empty');
      return JSON.stringify({ instanceId: capability.instanceId, tabId, selector, url, value });
    }, handshake.socket);
    if (result.status !== 200 || JSON.parse(result.body)?.status !== 'filled') {
      throw new Error('Private input failed');
    }
  } catch {
    throw new Error('Private input unavailable or failed; no automatic retry');
  } finally {
    agent.destroy();
  }
}
