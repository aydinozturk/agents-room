// scripts/install-client.sh kayıt testleri: sahte /api/enroll sunucusu + geçici HOME ile.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const INSTALLER = resolve(import.meta.dirname, '../../scripts/install-client.sh');
const skip = process.platform === 'win32' ? 'bash yok' : false;

let tmp: string;
let api: Server;
let base: string;
let enrollBody = '';

before(async () => {
  tmp = mkdtempSync(join(tmpdir(), 'ar-install-'));
  api = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      if (req.url === '/api/enroll') enrollBody = raw;
      res.setHeader('Connection', 'close');
      res.setHeader('content-type', 'application/json');
      res.end('{"token":"ar_test"}');
    });
  });
  await new Promise<void>((r) => api.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(api.address() as AddressInfo).port}`;
});

after(() => {
  api.close();
  api.closeAllConnections();
  rmSync(tmp, { recursive: true, force: true });
});

/** Betiği geçici HOME ile çalıştırır (codex: CLI kurulu olmasa da yalnız dosya yazar) ve kayıt gövdesini döndürür. */
async function enroll(...extra: string[]): Promise<{ capabilities: string[] }> {
  enrollBody = '';
  const home = mkdtempSync(join(tmp, 'home-'));
  const { AGENTS_ROOM_TOKEN: _token, ...env } = process.env;
  const child = spawn('bash', [INSTALLER, '--client', 'codex', '--url', base, '--enroll-secret', 's', '--name', 'a1', ...extra], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...env, HOME: home },
  });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  const code = await new Promise((r) => child.on('close', r));
  assert.equal(code, 0, out);
  assert.match(readFileSync(join(home, '.config/agents-room/env'), 'utf8'), /AGENTS_ROOM_TOKEN=ar_test/);
  return JSON.parse(enrollBody);
}

test('--caps verilmezse kayıt boş yetenek listesiyle gider', { skip }, async () => {
  assert.deepEqual((await enroll()).capabilities, []);
});

test('--caps virgülle ayrılmış yetenekleri diziye çevirir', { skip }, async () => {
  assert.deepEqual((await enroll('--caps', 'typescript')).capabilities, ['typescript']);
  assert.deepEqual((await enroll('--caps', 'planning,review')).capabilities, ['planning', 'review']);
});
