// Profile avatar and cover images.
//
// Still images are re-encoded on a canvas (avatar: center-cropped square;
// cover: downscaled, framed later). Animated images (GIF, animated WEBP and
// APNG) keep their original bytes, because a canvas only sees the first frame.
// The format is detected from the file bytes, not the extension or MIME type:
// "GIFs" downloaded from the web are often WEBP files in disguise.

// Animated avatars may be large; animated covers stay small (they are wide
// and shown on every call tile).
export const MAX_ANIMATED_AVATAR_BYTES = 10 * 1024 * 1024;
export const MAX_ANIMATED_COVER_BYTES = 1024 * 1024;
export const MAX_STILL_PROFILE_SOURCE_BYTES = 20 * 1024 * 1024;
export const PROFILE_AVATAR_SIZE = 256;
export const PROFILE_AVATAR_STILL_SIZE = 96;
const COVER_MAX_WIDTH = 1920;
const COVER_MAX_HEIGHT = 1080;
const MAX_COVER_STILL_CHARS = 2_500_000;

export const DEFAULT_COVER_FRAME = Object.freeze({ x: 50, y: 50, zoom: 1 });
export const MIN_COVER_ZOOM = 1;
export const MAX_COVER_ZOOM = 4;

const ascii = (bytes, start, length) => String.fromCharCode(...bytes.subarray(start, start + length));

function isAnimatedPng(bytes) {
  // Chunks follow the 8-byte signature: length(4) type(4) data crc(4).
  // An APNG declares acTL before the first IDAT.
  let offset = 8;
  while (offset + 8 <= bytes.length) {
    const length = ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
    const type = ascii(bytes, offset + 4, 4);
    if (type === 'acTL') return true;
    if (type === 'IDAT' || type === 'IEND') return false;
    offset += 12 + length;
  }
  return false;
}

function isAnimatedWebp(bytes) {
  // Extended WEBP: "VP8X" chunk at offset 12, flags byte at 20, bit 1 = animation.
  return bytes.length > 21 && ascii(bytes, 12, 4) === 'VP8X' && (bytes[20] & 0x02) !== 0;
}

// Returns { mime, animated } or null when the bytes are not a supported image.
export function sniffProfileImage(bytes) {
  if (!bytes || bytes.length < 12) return null;
  if (ascii(bytes, 0, 4) === 'GIF8') return { mime: 'image/gif', animated: true };
  if (bytes[0] === 0x89 && ascii(bytes, 1, 3) === 'PNG') return { mime: 'image/png', animated: isAnimatedPng(bytes) };
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') return { mime: 'image/webp', animated: isAnimatedWebp(bytes) };
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { mime: 'image/jpeg', animated: false };
  return null;
}

// Still avatars are always stored as JPEG, so any other type is animated.
export function isAnimatedImageDataUrl(value) {
  return /^data:image\/(gif|webp|png);/.test(String(value || ''));
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function normalizeCoverFrame(value) {
  const x = Number(value?.x);
  const y = Number(value?.y);
  const zoom = Number(value?.zoom);
  return {
    x: Number.isFinite(x) ? Math.round(clamp(x, 0, 100) * 10) / 10 : DEFAULT_COVER_FRAME.x,
    y: Number.isFinite(y) ? Math.round(clamp(y, 0, 100) * 10) / 10 : DEFAULT_COVER_FRAME.y,
    zoom: Number.isFinite(zoom) ? Math.round(clamp(zoom, MIN_COVER_ZOOM, MAX_COVER_ZOOM) * 100) / 100 : DEFAULT_COVER_FRAME.zoom,
  };
}

// The frame is a focal point plus zoom, so it fits any box aspect ratio: the
// 3:1 profile banner and the call tiles show the same part of the image.
export function coverFrameStyle(value) {
  const frame = normalizeCoverFrame(value);
  return {
    objectFit: 'cover',
    objectPosition: `${frame.x}% ${frame.y}%`,
    transform: frame.zoom === 1 ? undefined : `scale(${frame.zoom})`,
    transformOrigin: `${frame.x}% ${frame.y}%`,
  };
}

// With object-fit: cover, object-position p and scale(z) around the same p,
// the image's left edge sits at -p * overflow, where overflow is the rendered
// width minus the box width. Dragging by dx therefore moves p by -dx/overflow.
export function panCoverFrame(value, dx, dy, { boxWidth, boxHeight, imageWidth, imageHeight }) {
  const frame = normalizeCoverFrame(value);
  if (!boxWidth || !boxHeight || !imageWidth || !imageHeight) return frame;
  const coverScale = Math.max(boxWidth / imageWidth, boxHeight / imageHeight) * frame.zoom;
  const overflowX = imageWidth * coverScale - boxWidth;
  const overflowY = imageHeight * coverScale - boxHeight;
  return normalizeCoverFrame({
    ...frame,
    x: overflowX > 0.5 ? frame.x - (dx / overflowX) * 100 : frame.x,
    y: overflowY > 0.5 ? frame.y - (dy / overflowY) * 100 : frame.y,
  });
}

function profileImageError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function bytesToDataUrl(bytes, mime) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(profileImageError('invalid-image', 'Não foi possível ler essa imagem.'));
    reader.readAsDataURL(new Blob([bytes], { type: mime }));
  });
}

function loadImage(bytes, mime) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(new Blob([bytes], { type: mime }));
    const image = new Image();
    image.onload = () => { URL.revokeObjectURL(objectUrl); resolve(image); };
    image.onerror = () => { URL.revokeObjectURL(objectUrl); reject(profileImageError('invalid-image', 'Não foi possível abrir essa imagem.')); };
    image.src = objectUrl;
  });
}

function renderImage(image, width, height, quality, crop) {
  let sw = image.naturalWidth;
  let sh = image.naturalHeight;
  if (crop) {
    const targetRatio = width / height;
    if (sw / sh > targetRatio) sw = sh * targetRatio;
    else sh = sw / targetRatio;
  }
  const sx = (image.naturalWidth - sw) / 2;
  const sy = (image.naturalHeight - sh) / 2;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  context.fillStyle = '#c0c0c0';
  context.fillRect(0, 0, width, height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, sx, sy, sw, sh, 0, 0, width, height);
  return canvas.toDataURL('image/jpeg', quality);
}

async function readProfileFile(file, maxAnimatedBytes, animatedLimitMessage) {
  if (!file) throw profileImageError('invalid-type', 'Nenhum arquivo foi escolhido.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const info = sniffProfileImage(bytes);
  if (!info) throw profileImageError('invalid-type', 'Escolha uma imagem PNG, JPG, WEBP ou GIF.');
  if (info.animated && bytes.length > maxAnimatedBytes) throw profileImageError('animated-too-large', animatedLimitMessage);
  if (!info.animated && bytes.length > MAX_STILL_PROFILE_SOURCE_BYTES) throw profileImageError('too-large', 'Escolha uma imagem de até 20 MB.');
  const image = await loadImage(bytes, info.mime);
  return { bytes, info, image };
}

// Returns { avatar, still }: `avatar` is shown on the profile and in calls;
// `still` is a small static frame embedded in every chat message.
export async function prepareProfileAvatar(file) {
  const { bytes, info, image } = await readProfileFile(file, MAX_ANIMATED_AVATAR_BYTES, 'GIFs de foto de perfil podem ter até 10 MB.');
  const still = renderImage(image, PROFILE_AVATAR_STILL_SIZE, PROFILE_AVATAR_STILL_SIZE, 0.8, true);
  if (info.animated) return { avatar: await bytesToDataUrl(bytes, info.mime), still, animated: true };
  return { avatar: renderImage(image, PROFILE_AVATAR_SIZE, PROFILE_AVATAR_SIZE, 0.85, true), still, animated: false };
}

// The cover keeps its whole picture; the framing is chosen in the editor.
export async function prepareProfileCover(file) {
  const { bytes, info, image } = await readProfileFile(file, MAX_ANIMATED_COVER_BYTES, 'GIFs de capa podem ter até 1 MB.');
  if (info.animated) return { cover: await bytesToDataUrl(bytes, info.mime), animated: true };
  let scale = Math.min(1, COVER_MAX_WIDTH / image.naturalWidth, COVER_MAX_HEIGHT / image.naturalHeight);
  let cover = '';
  for (const quality of [0.85, 0.75, 0.65]) {
    cover = renderImage(image, Math.round(image.naturalWidth * scale), Math.round(image.naturalHeight * scale), quality, false);
    if (cover.length <= MAX_COVER_STILL_CHARS) break;
    scale *= 0.8;
  }
  return { cover, animated: false };
}

// Own avatars can reach ~14 MB as data URLs, past the localStorage
// quota, so they live in IndexedDB.
const PROFILE_DB_NAME = 'jump-profile';
const PROFILE_STORE = 'images';
let profileDbPromise = null;

function openProfileDb() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (!profileDbPromise) {
    profileDbPromise = new Promise((resolve) => {
      const request = indexedDB.open(PROFILE_DB_NAME, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(PROFILE_STORE)) request.result.createObjectStore(PROFILE_STORE);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    });
  }
  return profileDbPromise;
}

export async function readStoredProfileImages() {
  const db = await openProfileDb();
  if (!db) return null;
  return new Promise((resolve) => {
    const result = {};
    const transaction = db.transaction(PROFILE_STORE, 'readonly');
    const store = transaction.objectStore(PROFILE_STORE);
    for (const key of ['avatar', 'still', 'cover']) {
      const request = store.get(key);
      request.onsuccess = () => { if (typeof request.result === 'string') result[key] = request.result; };
    }
    transaction.oncomplete = () => resolve(result);
    transaction.onerror = () => resolve(null);
  });
}

// `values` maps avatar/still/cover to a data URL; an empty string deletes it.
export async function writeStoredProfileImages(values) {
  const db = await openProfileDb();
  if (!db) return false;
  return new Promise((resolve) => {
    const transaction = db.transaction(PROFILE_STORE, 'readwrite');
    const store = transaction.objectStore(PROFILE_STORE);
    for (const [key, value] of Object.entries(values)) {
      if (value) store.put(value, key);
      else store.delete(key);
    }
    transaction.oncomplete = () => resolve(true);
    transaction.onerror = () => resolve(false);
    transaction.onabort = () => resolve(false);
  });
}
