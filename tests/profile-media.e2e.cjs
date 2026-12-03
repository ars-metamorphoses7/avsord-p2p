// Profile photo crop, animated avatars (GIF/WEBP, up to 10 MB), cover image
// with user framing, persistence across restarts, seen by a second client.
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
  for (let i = 0; i < 150; i++) { if (await fn()) return; await wait(100); }
  throw new Error(`Timed out: ${label}`);
}
const run = (w, code) => w.webContents.executeJavaScript(code);
const shot = async (w, name) => { await wait(300); writeFileSync(path.join(data, `${name}.png`), (await w.capturePage()).toPNG()); };

// 200x200, 4 frames (red, green, blue, yellow), 150 ms each.
const ANIMATED_GIF = 'R0lGODlhyADIAIEAAP8AAAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQADwAAACwAAAAAyADIAAAI/wABCBxIsKDBgwgTKlzIsKHDhxAjSpxIsaLFixgzatzIsaPHjyBDihxJsqTJkyhTqlzJsqXLlzBjypxJs6bNmzhz6tzJs6fPn0CDCh1KtKjRo0iTKl3KtKnTp1CjSp1KtarVq1izat3KtavXr2DDih1LtqzZs2jTql3Ltq3bt3Djyp1Lt67du3jz6t3Lt6/fv4ADCx5MuLDhw4gTK17MuLHjx5AjS55MubLly5gza97MubPnz6BDix5NurTp06hTq17NurXr17Bjy55Nu7bt27hz697Nu7fv38CDCx9OvLjx48iTK1/OvLnz59CjS59Ovbr169iza9/Ovbv37+DDi0YfT768+fPo06tfz769+/fw48ufT7++/fv48+vfz7+///8ABijggAQWaOCBCCao4IIMNujggxBGKOGEFFZo4YUYZqhhWAEBACH5BAEPAAEALAAAAADIAMgAgQD/AAAAAAAAAAAAAAj/AAEIHEiwoMGDCBMqXMiwocOHECNKnEixosWLGDNq3Mixo8ePIEOKHEmypMmTKFOqXMmypcuXMGPKnEmzps2bOHPq3Mmzp8+fQIMKHUq0qNGjSJMqXcq0qdOnUKNKnUq1qtWrWLNq3cq1q9evYMOKHUu2rNmzaNOqXcu2rdu3cOPKnUu3rt27ePPq3cu3r9+/gAMLHky4sOHDiBMrXsy4sePHkCNLnky5suXLmDNr3sy5s+fPoEOLHk26tOnTqFOrXs26tevXsGPLnk27tu3buHPr3s27t+/fwIMLH068uPHjyJMrX868ufPn0KNLn069uvXr2LNr3869u/fv4MOLRh9Pvrz58+jTq1/Pvr379/Djy59Pv779+/jz69/Pv7///wAGKOCABBZo4IEIJqjgggw26OCDEEYo4YQUVmjhhRhmqGFYAQEAIfkEAQ8AAQAsAAAAAMgAyACBAAD/AAAAAAAAAAAACP8AAQgcSLCgwYMIEypcyLChw4cQI0qcSLGixYsYM2rcyLGjx48gQ4ocSbKkyZMoU6pcybKly5cwY8qcSbOmzZs4c+rcybOnz59AgwodSrSo0aNIkypdyrSp06dQo0qdSrWq1atYs2rdyrWr169gw4odS7as2bNo06pdy7at27dw48qdS7eu3bt48+rdy7ev37+AAwseTLiw4cOIEytezLix48eQI0ueTLmy5cuYM2vezLmz58+gQ4seTbq06dOoU6tezbq169ewY8ueTbu27du4c+vezbu379/AgwsfTry48ePIkytfzry58+fQo0ufTr269evYs2vfzr279+/gw4tGH0++vPnz6NOrX8++vfv38OPLn0+/vv37+PPr38+/v///AAYo4IAEFmjggQgmqOCCDDbo4IMQRijhhBRWaOGFGGaoYVgBAQAh+QQBDwABACwAAAAAyADIAIH//wAAAAAAAAAAAAAI/wABCBxIsKDBgwgTKlzIsKHDhxAjSpxIsaLFixgzatzIsaPHjyBDihxJsqTJkyhTqlzJsqXLlzBjypxJs6bNmzhz6tzJs6fPn0CDCh1KtKjRo0iTKl3KtKnTp1CjSp1KtarVq1izat3KtavXr2DDih1LtqzZs2jTql3Ltq3bt3Djyp1Lt67du3jz6t3Lt6/fv4ADCx5MuLDhw4gTK17MuLHjx5AjS55MubLly5gza97MubPnz6BDix5NurTp06hTq17NurXr17Bjy55Nu7bt27hz697Nu7fv38CDCx9OvLjx48iTK1/OvLnz59CjS59Ovbr169iza9/Ovbv37+DDi0YfT768+fPo06tfz769+/fw48ufT7++/fv48+vfz7+///8ABijggAQWaOCBCCao4IIMNujggxBGKOGEFFZo4YUYZqhhWAEBADs=';
const ANIMATED_WEBP = 'UklGRsIDAABXRUJQVlA4WAoAAAACAAAAxwAAxwAAQU5JTQYAAAAAAAAAAABBTk1G5AAAAAAAAAAAAMcAAMcAAJYAAAJWUDggzAAAADATAJ0BKsgAyAA+bTaaSaQjIqEgSACADYlpbt/wL0C8AfoBI+00B+AALlAey993jyLrvbLctZhgDMorymaJKuPHu5azDAGZRXlM0SVcePdy1mGAMyivKZokq48e7lrMMAZlFeUzRJVx493LWYYAzKK8pmiSrjx7uWswwBmUV5TNElXHj3ctZhgDMorymaJKuPHu5azDAGZRXlM0SVcePdx0AAD+8KIv//kFywuuRr//8gP+QH/ID/+PxaS9A991CLqEXUIuoRdL8QIAAEFOTUbgAAAAAAAAAAAAxwAAxwAAlgAAAFZQOCDIAAAA1BIAnQEqyADIAD5tNJNJggQAANiWlu3/AvQLwB+AEl7TQH4AfgAC90HsOdVn6eqZyp2KUWV8vCC0ZWRyLCw5sUosr5eEFoysjkWFhzYpRZXy8ILRlZHIsLDmxSiyvl4QWjKyORYWHNilFlfLwgtGVkciwsObFKLK+XhBaMrI5FhYc2KUWV8vCC0ZWRyLCw5sUosr5eEFoysjkWFhzYZAAP7l1H//taA4NV/mf///ffCiO3X+gepn3wbweMVSKiEX0adan3NCgABBTk1G3AAAAAAAAAAAAMcAAMcAAJYAAABWUDggxAAAAFQSAJ0BKsgAyAA+bTSTSYIEAADYlpbt/wL0C8AfoBI+00AC1Snrj3g75Zx743JSoYclKhhyUqGHJSoYclKhhyUqGHJSoYclKhhyUqGHJSoYclKhhyUqGHJSoYclKhhyUqGHJSoYclKhhyUqGHJSoYclKhhyUqGHJSoYclKhhyUqGHJSoYclKhhyUqGHJSoYclKhhyUqGHJSoWgAAP75Ji//+QH/+QH/+QH/8gP/+IXeyGY/DelExnnAf5KAF4LX3pEAAABBTk1G3gAAAAAAAAAAAMcAAMcAAJYAAABWUDggxgAAAFQSAJ0BKsgAyAA+bTSTSYIEAADYlpbt/wL0C8AfoBI+00AC1sHsOdVn6eqZyp2KUWV8vCC0ZWRyLCw5sUosr5eEFoysjkWFhzYpRZXy8ILRlZHIsLDmxSiyvl4QWjKyORYWHNilFlfLwgtGVkciwsObFKLK+XhBaMrI5FhYc2KUWV8vCC0ZWRyLCw5sUosr5eEFoysjkWFhzYZAAP74d+//+Rx/+Rx/+Rx/8jj/9SMMXXRzoRmz+Ql7OAHdStShoR42exCgAA==';

// Builds a File inside the renderer and feeds it to the profile dialog's
// file input (0 = avatar, 1 = cover). `padTo` grows a GIF with comment blocks
// so it is past the old 512 KB limit while staying a valid animated GIF.
const upload = (inputIndex, source, { padTo = 0, name = 'file' } = {}) => `(async () => {
  let file;
  const decode = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  if (${JSON.stringify(source)} === 'gif') {
    let bytes = decode(${JSON.stringify(gif())});
    if (${padTo} > bytes.length) {
      const gctSize = (bytes[10] & 0x80) ? 3 * (2 ** ((bytes[10] & 0x07) + 1)) : 0;
      const at = 13 + gctSize;
      const blocks = Math.ceil((${padTo} - bytes.length) / 256);
      const padding = new Uint8Array(blocks * 256 + 3);
      padding[0] = 0x21; padding[1] = 0xfe;
      for (let i = 0; i < blocks; i++) padding[2 + i * 256] = 255;
      padding[padding.length - 1] = 0;
      const out = new Uint8Array(bytes.length + padding.length);
      out.set(bytes.subarray(0, at)); out.set(padding, at); out.set(bytes.subarray(at), at + padding.length);
      bytes = out;
    }
    file = new File([bytes], '${name}.gif', { type: 'image/gif' });
  } else if (${JSON.stringify(source)} === 'webp-as-gif') {
    // Animated WEBP saved with a .gif name, as web "GIF" downloads often are.
    file = new File([decode(${JSON.stringify(webp())})], '${name}.gif', { type: 'image/gif' });
  } else {
    const canvas = document.createElement('canvas');
    canvas.width = 800; canvas.height = 300;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#d00'; ctx.fillRect(0, 0, 400, 300);
    ctx.fillStyle = '#00d'; ctx.fillRect(400, 0, 400, 300);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    file = new File([blob], '${name}.png', { type: 'image/png' });
  }
  const input = document.querySelectorAll('.profile-settings-dialog input[type=file]')[${inputIndex}];
  const transfer = new DataTransfer();
  transfer.items.add(file);
  input.files = transfer.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  return file.size;
})()`;
function gif() { return ANIMATED_GIF; }
function webp() { return ANIMATED_WEBP; }

const imageSize = (src) => `new Promise((resolve) => { const i = new Image(); i.onload = () => resolve([i.naturalWidth, i.naturalHeight]); i.src = ${src}; })`;

// Counts distinct on-screen colors at the center of an element over ~1.4 s,
// from real captures: an animated avatar shows several, a still one shows 1.
async function screenColors(w, selector) {
  const point = await run(w, `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, vw: innerWidth }; })()`);
  assert(point, `${selector} on screen`);
  const seen = new Set();
  for (let t = 0; t < 12; t++) {
    const image = await w.capturePage();
    const { width } = image.getSize();
    const scale = width / point.vw;
    const offset = (Math.round(point.y * scale) * width + Math.round(point.x * scale)) * 4;
    seen.add(image.toBitmap().subarray(offset, offset + 3).join(','));
    await wait(120);
  }
  return seen.size;
}

const openProfile = async (w) => {
  await run(w, "document.querySelector('.profile-avatar-button').click()");
  await until(() => run(w, "!!document.querySelector('.profile-settings-dialog')"), 'profile dialog');
};
const avatarSrc = (w, selector) => run(w, `document.querySelector(${JSON.stringify(selector)})?.src || ''`);

app.whenReady().then(async () => {
  server = spawn(process.execPath, ['server.mjs'], { cwd: root, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', PORT: String(port), HOST: '127.0.0.1', JUMP_DATA_DIR: data }, windowsHide: true, stdio: 'ignore' });
  await until(async () => { try { return (await fetch(`http://127.0.0.1:${port}/health`)).ok; } catch { return false; } }, 'server');
  const windows = [];
  for (let i = 0; i < 2; i++) {
    const w = new BrowserWindow({ show: true, x: 0, y: 0, width: 1440, height: 920, webPreferences: { partition: `persist:profile-test-${port}-${i}`, backgroundThrottling: false } });
    w.webContents.session.setPermissionRequestHandler((_a, _b, cb) => cb(true));
    await w.loadURL(`http://127.0.0.1:${port}/?room=profile-test`);
    await until(() => run(w, "!!document.querySelector('.room-name-heading')"), 'room');
    windows.push(w);
  }
  const [a, b] = windows;
  await wait(800);
  await openProfile(a);

  // 1. A wide still image is center-cropped to a square.
  await run(a, upload(0, 'png'));
  await until(async () => (await avatarSrc(a, '.profile-settings-avatar-button img')).startsWith('data:image/jpeg'), 'jpeg avatar');
  assert.deepEqual(await run(a, imageSize("document.querySelector('.profile-settings-avatar-button img').src")), [256, 256]);
  console.log('PASS foto cortada no quadrado 256x256');

  // 2. A 2 MB animated GIF (past the old 512 KB limit) stays animated, here and for the peer.
  const gifSize = await run(a, upload(0, 'gif', { padTo: 2 * 1024 * 1024 }));
  assert(gifSize > 2 * 1024 * 1024, 'padded GIF is over 2 MB');
  await until(async () => (await avatarSrc(a, '.profile-settings-avatar-button img')).startsWith('data:image/gif'), 'gif avatar');
  assert(await screenColors(a, '.profile-settings-avatar-button img') > 1, 'GIF animates in the profile dialog');
  await until(async () => (await avatarSrc(b, '.directory-item-icon .avatar img')).startsWith('data:image/gif'), 'peer gets gif');
  assert(await screenColors(b, '.directory-item-icon .avatar img') > 1, 'GIF animates for the peer');
  console.log(`PASS GIF animado de ${(gifSize / 1048576).toFixed(1)} MB anima no perfil e para o outro participante`);

  // 3. An animated WEBP named .gif is kept animated instead of flattened to JPEG.
  await run(a, upload(0, 'webp-as-gif'));
  await until(async () => (await avatarSrc(a, '.profile-settings-avatar-button img')).startsWith('data:image/webp'), 'webp avatar');
  assert(await screenColors(a, '.profile-settings-avatar-button img') > 1, 'WEBP animates');
  console.log('PASS WEBP animado (salvo como .gif) continua animado');

  // 4. Over 10 MB is refused with a message inside the profile dialog.
  await run(a, upload(0, 'gif', { padTo: 10 * 1024 * 1024 + 4096 }));
  await until(() => run(a, "document.querySelector('.profile-image-notice.is-error')?.textContent.includes('10 MB')"), 'size error in dialog');
  console.log('PASS GIF acima de 10 MB recusado com aviso dentro do diálogo');

  // 5. Cover: the framing editor opens, dragging moves the focal point, zoom applies.
  await run(a, upload(0, 'gif'));
  await until(async () => (await avatarSrc(a, '.profile-settings-avatar-button img')).startsWith('data:image/gif'), 'gif avatar again');
  await run(a, upload(1, 'png'));
  await until(() => run(a, "!!document.querySelector('.cover-editor-frame img')"), 'cover editor');
  await until(() => run(a, "document.querySelector('.cover-editor-frame img').naturalWidth > 0"), 'cover loaded');
  await run(a, `(() => { const s = document.querySelector('.cover-editor-zoom input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(s, '2'); s.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  const box = await run(a, "(() => { const r = document.querySelector('.cover-editor-frame').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()");
  a.webContents.sendInputEvent({ type: 'mouseMove', x: box.x, y: box.y });
  a.webContents.sendInputEvent({ type: 'mouseDown', x: box.x, y: box.y, button: 'left', clickCount: 1 });
  for (let step = 1; step <= 6; step++) { a.webContents.sendInputEvent({ type: 'mouseMove', x: box.x + step * 15, y: box.y, button: 'left', modifiers: ['leftButtonDown'] }); await wait(30); }
  a.webContents.sendInputEvent({ type: 'mouseUp', x: box.x + 90, y: box.y, button: 'left', clickCount: 1 });
  await wait(200);
  const editorPosition = await run(a, "document.querySelector('.cover-editor-frame img').style.objectPosition");
  assert(/^\d+(\.\d+)?% 50%$/.test(editorPosition) && parseFloat(editorPosition) < 50, `dragging right moves focus left (${editorPosition})`);
  await shot(a, 'cover-editor');
  await run(a, "[...document.querySelectorAll('.cover-editor-dialog button')].find((b) => b.textContent.includes('Salvar')).click()");
  await until(() => run(a, "!document.querySelector('.cover-editor-dialog') && !!document.querySelector('.profile-settings-cover img')"), 'cover saved');
  assert.equal(await run(a, "document.querySelector('.profile-settings-cover img').style.objectPosition"), editorPosition);
  assert.equal(await run(a, "document.querySelector('.profile-settings-cover img').style.transform"), 'scale(2)');
  await shot(a, 'profile-dialog');
  console.log(`PASS editor de capa: arrastar e zoom aplicados (${editorPosition}, 200%)`);

  // 6. "Ajustar" reopens the editor; position grid, zoom buttons, arrow keys,
  // Centralizar/Restaurar work; Escape cancels only the editor.
  await run(a, "[...document.querySelectorAll('.profile-settings-cover-actions button')].find((b) => b.textContent.includes('Ajustar')).click()");
  await until(() => run(a, "!!document.querySelector('.cover-editor-dialog')"), 'editor reopened');
  const editorImage = "document.querySelector('.cover-editor-frame img').style";
  const clickEditor = (selector) => run(a, `document.querySelector('.cover-editor-dialog ${selector}').click()`);
  const clickEditorText = (text) => run(a, `[...document.querySelectorAll('.cover-editor-dialog button')].find((b) => b.textContent.trim() === ${JSON.stringify(text)}).click()`);
  assert.equal(await run(a, `${editorImage}.objectPosition`), editorPosition, 'editor opens on the saved framing');
  await clickEditor('[aria-label="Base"]');
  await wait(50);
  assert.equal(await run(a, `${editorImage}.objectPosition`), '50% 100%');
  assert(await run(a, "document.querySelector('[aria-label=\"Base\"]').classList.contains('is-selected')"), 'preset shows as selected');
  await clickEditor('[aria-label="Canto superior direito"]');
  await wait(50);
  assert.equal(await run(a, `${editorImage}.objectPosition`), '100% 0%');
  await run(a, "document.querySelector('.cover-editor-frame').focus()");
  for (const key of ['Left', 'Down']) { a.webContents.sendInputEvent({ type: 'keyDown', keyCode: key }); a.webContents.sendInputEvent({ type: 'keyUp', keyCode: key }); }
  await wait(100);
  assert.equal(await run(a, `${editorImage}.objectPosition`), '100% 0%', 'arrows clamp at the edge');
  for (const key of ['Right', 'Up']) { a.webContents.sendInputEvent({ type: 'keyDown', keyCode: key }); a.webContents.sendInputEvent({ type: 'keyUp', keyCode: key }); }
  await wait(100);
  assert.equal(await run(a, `${editorImage}.objectPosition`), '98% 2%', 'arrow keys nudge by 2%');
  await clickEditorText('Centralizar');
  await wait(50);
  assert.equal(await run(a, `${editorImage}.objectPosition`), '50% 50%');
  assert.equal(await run(a, `${editorImage}.transform`), 'scale(2)', 'Centralizar keeps the zoom');
  await clickEditor('[aria-label="Aumentar zoom"]');
  await wait(50);
  assert.equal(await run(a, `${editorImage}.transform`), 'scale(2.3)');
  await clickEditorText('Restaurar');
  await wait(50);
  assert.equal(await run(a, `${editorImage}.objectPosition`), '50% 50%');
  assert.equal(await run(a, `${editorImage}.transform`), '', 'Restaurar resets the zoom');
  assert(await run(a, "document.querySelector('[aria-label=\"Diminuir zoom\"]').disabled"), 'zoom out disabled at 100%');
  await shot(a, 'cover-editor-controls');
  a.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
  a.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
  await until(() => run(a, "!document.querySelector('.cover-editor-dialog')"), 'editor closed');
  assert(await run(a, "!!document.querySelector('.profile-settings-dialog')"), 'profile dialog stays open');
  assert.equal(await run(a, "document.querySelector('.profile-settings-cover img').style.objectPosition"), editorPosition, 'cancel keeps the saved framing');
  console.log('PASS editor: grade de posições, zoom −/+, setas, Centralizar, Restaurar; Esc cancela sem alterar');

  // 6b. Animated covers stay limited to 1 MB (only avatars go up to 10 MB).
  await run(a, upload(1, 'gif', { padTo: 2 * 1024 * 1024 }));
  await until(() => run(a, "document.querySelector('.profile-image-notice.is-error')?.textContent.includes('1 MB')"), 'cover gif limit');
  assert(await run(a, "!document.querySelector('.cover-editor-dialog')"), 'editor does not open for a refused file');
  console.log('PASS GIF de capa acima de 1 MB recusado (limite de 10 MB só na foto de perfil)');
  await run(a, "document.querySelector('[aria-label=\"Fechar configurações do perfil\"]').click()");

  // 7. A status change must not wipe the avatar or cover the peer already has.
  await openProfile(a);
  await run(a, "[...document.querySelectorAll('.profile-status-option')].find((b) => b.textContent.includes('Não perturbe')).click()");
  await run(a, "document.querySelector('[aria-label=\"Fechar configurações do perfil\"]').click()");
  await wait(600);
  assert((await avatarSrc(b, '.directory-item-icon .avatar img')).startsWith('data:image/gif'), 'peer keeps avatar after status change');

  // 8. In a call the framed cover replaces the default background for the peer.
  for (const w of windows) {
    await run(w, "document.querySelector('.stage-card') || document.querySelector('.call-header-button').click()");
    await until(() => run(w, "!!document.querySelector('.join-call-button')"), 'join button');
    await run(w, "document.querySelector('.join-call-button').click()");
    await until(() => run(w, "!!document.querySelector('.leave-button')"), 'in call');
  }
  await until(() => run(b, "document.querySelectorAll('.call-stream-card').length === 2"), 'two tiles');
  await until(() => run(b, "document.querySelector('.call-stream-card.has-cover .call-stream-cover')?.style.objectPosition === " + JSON.stringify(editorPosition)), 'peer tile cover framing');
  assert((await avatarSrc(b, '.call-stream-card.has-cover .avatar img')).startsWith('data:image/gif'), 'peer tile keeps the GIF avatar');
  await shot(b, 'call-cover');
  console.log('PASS capa enquadrada no card da chamada; mudar status não apaga a imagem do outro lado');

  // 9. Images survive a restart (IndexedDB, past the localStorage quota).
  await a.webContents.reload();
  await until(() => run(a, "!!document.querySelector('.room-name-heading')"), 'room after reload');
  await until(async () => (await avatarSrc(a, '.profile-avatar-button img')).startsWith('data:image/gif'), 'gif avatar after reload');
  await openProfile(a);
  await until(() => run(a, `document.querySelector('.profile-settings-cover img')?.style.objectPosition === ${JSON.stringify(editorPosition)}`), 'cover after reload');
  console.log('PASS avatar GIF e capa enquadrada continuam depois de reabrir o app');

  console.log(`PASS: profile media. Screenshots: ${data}`);
  app.exit(0);
}).catch(error => { console.error(error); app.exit(1); });
app.on('quit', () => server?.kill());
