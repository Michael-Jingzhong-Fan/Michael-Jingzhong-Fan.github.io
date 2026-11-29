import http from 'node:http';
import net from 'node:net';
import { createGate } from '../../gateway/server.mjs';
import { hashPassword } from '../../gateway/security.mjs';
const pass = 'test-only-browser-site-password',
  key = 'test-only-browser-publishing-key-with-32-characters';
async function listen(server) {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return server.address().port;
}
const a = http.createServer((req, res) => {
  res.setHeader('Content-Type', 'text/html');
  res.end('<h1>Published website fixture</h1>');
});
const b = http.createServer((req, res) => {
  res.setHeader('Content-Type', 'text/html');
  res.end('<h1>Development website fixture</h1>');
});
const aPort = await listen(a),
  bPort = await listen(b);
const placeholder = net.createServer();
const port = await listen(placeholder);
await new Promise((resolve) => placeholder.close(resolve));
const base = 'http://127.0.0.1:' + port;
const gate = createGate({
  origin: base,
  passwordHash: await hashPassword(pass),
  secret: 'test-only-browser-cookie-secret-at-least-32-characters',
  adminKey: key,
  upstream: 'http://127.0.0.1:' + aPort,
  stateDir: process.argv[2],
  previewOrigin: () => 'http://127.0.0.1:' + bPort,
});
await new Promise((resolve) => gate.listen(port, '127.0.0.1', resolve));
console.log(JSON.stringify({ base }));
process.on('SIGTERM', async () => {
  for (const s of [gate, a, b]) {
    s.closeAllConnections();
    await new Promise((resolve) => s.close(resolve));
  }
  process.exit(0);
});
