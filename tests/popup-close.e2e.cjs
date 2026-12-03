// Opens every pop-up and closes it with a *real* mouse click on its X button
// (sendInputEvent goes through hit-testing, unlike element.click()).
const { app, BrowserWindow } = require('electron');
const { spawn } = require('node:child_process');
const { mkdtempSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const port = 24000 + Math.floor(Math.random() * 1000);
const data = mkdtempSync(path.join(tmpdir(), 'jump-popup-test-'));
let server;
app.commandLine.appendSwitch('use-fake-ui-for-media-stream');
app.commandLine.appendSwitch('use-fake-device-for-media-stream');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(fn, label = 'condition') {
  for (let i = 0; i < 60; i++) { if (await fn()) return; await wait(100); }
  throw new Error(`Timed out: ${label}`);
}
const run = (w, code) => w.webContents.executeJavaScript(code);
const q = (selector) => JSON.stringify(selector);

async function realClick(w, selector) {
  const point = await run(w, `(() => {
    const el = document.querySelector(${q(selector)});
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2);
    const hit = document.elementFromPoint(x, y);
    return { x, y, hit: hit ? (hit === el || el.contains(hit) ? 'self' : (hit.className || hit.tagName)) : 'none' };
  })()`);
  if (!point) return { ok: false, reason: 'close button not found' };
  for (const type of ['mouseMove', 'mouseDown', 'mouseUp']) {
    w.webContents.sendInputEvent({ type, x: point.x, y: point.y, button: 'left', clickCount: 1 });
    await wait(30);
  }
  return { ok: true, hit: point.hit };
}

async function check(w, name, { open, dialog, close }) {
  await run(w, open);
  await until(() => run(w, `!!document.querySelector(${q(dialog)})`), `${name} open`);
  await wait(200);
  const click = await realClick(w, close);
  await wait(300);
  const closed = await run(w, `!document.querySelector(${q(dialog)})`);
  const result = closed ? 'PASS' : 'FAIL';
  console.log(`${result} ${name}${click.ok ? ` (hit: ${click.hit})` : ` (${click.reason})`}`);
  if (!closed) {
    await run(w, `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    await wait(200);
  }
  return closed;
}

app.whenReady().then(async () => {
  server = spawn(process.execPath, ['server.mjs'], { cwd: root, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', PORT: String(port), HOST: '127.0.0.1', JUMP_DATA_DIR: data }, windowsHide: true, stdio: 'ignore' });
  await until(async () => { try { return (await fetch(`http://127.0.0.1:${port}/health`)).ok; } catch { return false; } }, 'server');
  const w = new BrowserWindow({ show: true, x: -3000, y: 0, width: 1440, height: 920, webPreferences: { partition: 'popup-test', backgroundThrottling: false } });
  w.webContents.session.setPermissionRequestHandler((_a, _b, cb) => cb(true));
  await w.loadURL(`http://127.0.0.1:${port}/?room=popup-test`);
  await until(() => run(w, "!!document.querySelector('.room-name-heading')"), 'room');
  await wait(500);

  const click = (selector) => `document.querySelector(${q(selector)}).click()`;
  const cases = [
    ['perfil', { open: click('.profile-avatar-button'), dialog: '.profile-settings-dialog', close: '[aria-label="Fechar configurações do perfil"]' }],
    ['configurações', { open: click('[aria-label="Configurações"]'), dialog: '.app-settings-dialog', close: '[aria-label="Fechar configurações"]' }],
    ['ajuda', { open: click('[aria-label="Ajuda"]'), dialog: '#help-dialog-title', close: '[aria-label="Fechar ajuda"]' }],
    ['info da sala', { open: click('[aria-label="Informações da sala"]'), dialog: '.room-info-dialog', close: '[aria-label="Fechar informações"]' }],
    ['servidores', { open: click('.servers-open-button'), dialog: '.servers-dialog', close: '[aria-label="Fechar servidores"]' }],
  ];
  let failures = 0;
  for (const [name, spec] of cases) {
    try { if (!(await check(w, name, spec))) failures += 1; } catch (error) { failures += 1; console.log(`FAIL ${name}: ${error.message}`); }
  }

  // Call-only pop-ups.
  try {
    await run(w, click('.call-header-button'));
    await until(() => run(w, "!!document.querySelector('.join-call-button')"), 'join button');
    await run(w, click('.join-call-button'));
    await until(() => run(w, "!!document.querySelector('.leave-button')"), 'in call');
    await wait(500);
    const callCases = [
      ['dispositivos de áudio', { open: click('[aria-label="Configurar dispositivos de áudio"]'), dialog: '.device-settings-popover', close: '[aria-label="Fechar configurações de áudio"]' }],
      ['janela da chamada', { open: "document.querySelector('.stage-card') || document.querySelector('.call-header-button').click()", dialog: '.stage-card', close: '[aria-label="Fechar janela da chamada"]' }],
    ];
    for (const [name, spec] of callCases) {
      try { if (!(await check(w, name, spec))) failures += 1; } catch (error) { failures += 1; console.log(`FAIL ${name}: ${error.message}`); }
    }
    // Escape closes the audio-device popover too.
    await run(w, "document.querySelector('.stage-card') || document.querySelector('.call-header-button').click()");
    await until(() => run(w, "!!document.querySelector('[aria-label=\"Configurar dispositivos de áudio\"]')"), 'device button');
    await run(w, click('[aria-label="Configurar dispositivos de áudio"]'));
    await until(() => run(w, "!!document.querySelector('.device-settings-popover')"), 'device popover');
    w.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
    w.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
    await wait(300);
    if (await run(w, "!document.querySelector('.device-settings-popover')")) console.log('PASS dispositivos de áudio (Esc)');
    else { failures += 1; console.log('FAIL dispositivos de áudio (Esc)'); }
  } catch (error) { failures += 1; console.log(`FAIL chamada: ${error.message}`); }

  // Call window X on the empty "Conexão de rede" card (before joining).
  try {
    const w2 = new BrowserWindow({ show: true, x: -3000, y: 0, width: 1440, height: 920, webPreferences: { partition: 'popup-test-2', backgroundThrottling: false } });
    await w2.loadURL(`http://127.0.0.1:${port}/?room=popup-empty`);
    await until(() => run(w2, "!!document.querySelector('.room-name-heading')"), 'room 2');
    const ok = await check(w2, 'conexão de rede', { open: "document.querySelector('.stage-card') || document.querySelector('.call-header-button').click()", dialog: '.dialup-state', close: '[aria-label="Fechar conexão de rede"]' });
    if (!ok) failures += 1;
    w2.destroy();
  } catch (error) { failures += 1; console.log(`FAIL conexão de rede: ${error.message}`); }

  console.log(failures ? `${failures} pop-up(s) did not close` : 'PASS: all pop-ups closed with the X button');
  app.exit(failures ? 1 : 0);
}).catch(error => { console.error(error); app.exit(1); });
app.on('quit', () => server?.kill());
