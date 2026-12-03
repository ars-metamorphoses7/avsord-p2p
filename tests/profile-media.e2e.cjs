// Profile photo crop, GIF avatar and cover image, seen by a second client.
const { app, BrowserWindow } = require('electron');
const { spawn } = require('node:child_process');
const { mkdtempSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const port = 25000 + Math.floor(Math.random() * 1000);
const data = mkdtempSync(path.join(tmpdir(), 'jump-profile-test-'));
let server;
app.commandLine.appendSwitch('use-fake-ui-for-media-stream');
app.commandLine.appendSwitch('use-fake-device-for-media-stream');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(fn, label = 'condition') {
  for (let i = 0; i < 100; i++) { if (await fn()) return; await wait(100); }
  throw new Error(`Timed out: ${label}`);
}
const run = (w, code) => w.webContents.executeJavaScript(code);
const shot = async (w, name) => { await wait(300); writeFileSync(path.join(data, `${name}.png`), (await w.capturePage()).toPNG()); };

// 2x1 animated-format GIF (header is what matters for the data URL type).
const TINY_GIF = 'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

// Builds a File inside the renderer and feeds it to the given file input.
const upload = (inputIndex, source) => `(async () => {
  let file;
  if (${JSON.stringify(source)} === 'gif') {
    const bytes = Uint8Array.from(atob(${JSON.stringify(TINY_GIF)}), (c) => c.charCodeAt(0));
    file = new File([bytes], 'avatar.gif', { type: 'image/gif' });
  } else {
    const canvas = document.createElement('canvas');
    canvas.width = 800; canvas.height = 300;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#d00'; ctx.fillRect(0, 0, 400, 300);
    ctx.fillStyle = '#00d'; ctx.fillRect(400, 0, 400, 300);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    file = new File([blob], 'wide.png', { type: 'image/png' });
  }
  const input = document.querySelectorAll('.profile-settings-dialog input[type=file]')[${inputIndex}];
  const transfer = new DataTransfer();
  transfer.items.add(file);
  input.files = transfer.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
})()`;

const imageSize = (src) => `new Promise((resolve) => { const i = new Image(); i.onload = () => resolve([i.naturalWidth, i.naturalHeight]); i.src = ${src}; })`;

app.whenReady().then(async () => {
  server = spawn(process.execPath, ['server.mjs'], { cwd: root, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', PORT: String(port), HOST: '127.0.0.1', JUMP_DATA_DIR: data }, windowsHide: true, stdio: 'ignore' });
  await until(async () => { try { return (await fetch(`http://127.0.0.1:${port}/health`)).ok; } catch { return false; } }, 'server');
  const windows = [];
  for (let i = 0; i < 2; i++) {
    const w = new BrowserWindow({ show: true, x: -3000, y: 0, width: 1440, height: 920, webPreferences: { partition: `profile-test-${i}`, backgroundThrottling: false } });
    w.webContents.session.setPermissionRequestHandler((_a, _b, cb) => cb(true));
    await w.loadURL(`http://127.0.0.1:${port}/?room=profile-test`);
    await until(() => run(w, "!!document.querySelector('.room-name-heading')"), 'room');
    windows.push(w);
  }
  const [a, b] = windows;
  await wait(800);

  await run(a, "document.querySelector('.profile-avatar-button').click()");
  await until(() => run(a, "!!document.querySelector('.profile-settings-dialog')"), 'profile dialog');

  // 1. A wide still image is center-cropped to a square.
  await run(a, upload(0, 'png'));
  await until(() => run(a, "(localStorage.getItem('jump-avatar') || '').startsWith('data:image/jpeg')"), 'jpeg avatar');
  const size = await run(a, imageSize("localStorage.getItem('jump-avatar')"));
  assert.deepEqual(size, [256, 256], 'avatar is cropped to 256x256');
  console.log('PASS foto cortada no quadrado 256x256');

  // 2. A GIF is kept as GIF; chat messages get a static frame.
  await run(a, upload(0, 'gif'));
  await until(() => run(a, "(localStorage.getItem('jump-avatar') || '').startsWith('data:image/gif')"), 'gif avatar');
  assert(await run(a, "(localStorage.getItem('jump-avatar-still') || '').startsWith('data:image/jpeg')"), 'static frame stored');
  await until(() => run(b, "[...document.querySelectorAll('.avatar img')].some((img) => img.src.startsWith('data:image/gif'))"), 'peer sees gif');
  console.log('PASS GIF de perfil aceito e visível para o outro participante');

  // 3. Cover image: stored as 3:1 and shown on the profile.
  await run(a, upload(1, 'png'));
  await until(() => run(a, "!!document.querySelector('.profile-settings-cover img')"), 'cover preview');
  const coverSize = await run(a, imageSize("localStorage.getItem('jump-cover')"));
  assert.deepEqual(coverSize, [960, 320], 'cover is cropped to 960x320');
  await shot(a, 'profile-dialog');
  console.log('PASS capa cortada em 960x320 e visível no perfil');
  await run(a, "document.querySelector('[aria-label=\"Fechar configurações do perfil\"]').click()");

  // 4. In a call the cover replaces the default stage background for the peer.
  for (const w of windows) {
    await run(w, "document.querySelector('.stage-card') || document.querySelector('.call-header-button').click()");
    await until(() => run(w, "!!document.querySelector('.join-call-button')"), 'join button');
    await run(w, "document.querySelector('.join-call-button').click()");
    await until(() => run(w, "!!document.querySelector('.leave-button')"), 'in call');
  }
  await until(() => run(b, "document.querySelectorAll('.call-stream-card').length === 2"), 'two tiles');
  await until(() => run(b, "document.querySelectorAll('.call-stream-card.has-cover .call-stream-cover').length === 1"), 'peer tile cover');
  await shot(b, 'call-cover');
  console.log('PASS capa substitui o fundo verde no card da chamada');

  console.log(`PASS: profile media. Screenshots: ${data}`);
  app.exit(0);
}).catch(error => { console.error(error); app.exit(1); });
app.on('quit', () => server?.kill());
