import test from 'node:test';
import assert from 'node:assert/strict';
import { coverFrameStyle, isAnimatedImageDataUrl, normalizeCoverFrame, panCoverFrame, sniffProfileImage } from '../src/media/profileImages.js';

const bytes = (...parts) => Uint8Array.from(parts.flatMap((part) => (typeof part === 'string' ? [...part].map((c) => c.charCodeAt(0)) : part)));
const pngChunk = (type) => [0, 0, 0, 0, ...[...type].map((c) => c.charCodeAt(0)), 0, 0, 0, 0];

test('detects GIF by content, whatever the file name says', () => {
  assert.deepEqual(sniffProfileImage(bytes('GIF89a', [0, 0, 0, 0, 0, 0])), { mime: 'image/gif', animated: true });
});

test('tells animated WEBP apart from a still one', () => {
  const header = (flags) => bytes('RIFF', [0, 0, 0, 0], 'WEBP', 'VP8X', [10, 0, 0, 0, flags, 0, 0, 0]);
  assert.deepEqual(sniffProfileImage(header(0x02)), { mime: 'image/webp', animated: true });
  assert.deepEqual(sniffProfileImage(header(0x00)), { mime: 'image/webp', animated: false });
  assert.equal(sniffProfileImage(bytes('RIFF', [0, 0, 0, 0], 'WEBP', 'VP8 ', [0, 0, 0, 0]))?.animated, false);
});

test('tells APNG apart from a still PNG', () => {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  assert.equal(sniffProfileImage(bytes(signature, pngChunk('IHDR'), pngChunk('acTL'), pngChunk('IDAT'))).animated, true);
  assert.equal(sniffProfileImage(bytes(signature, pngChunk('IHDR'), pngChunk('IDAT'), pngChunk('acTL'))).animated, false);
});

test('recognises JPEG and rejects unknown data', () => {
  assert.deepEqual(sniffProfileImage(bytes([0xff, 0xd8, 0xff, 0xe0], [0, 0, 0, 0, 0, 0, 0, 0])), { mime: 'image/jpeg', animated: false });
  assert.equal(sniffProfileImage(bytes('not an image at all')), null);
});

test('only non-JPEG data URLs count as animated avatars', () => {
  assert.equal(isAnimatedImageDataUrl('data:image/gif;base64,AAA'), true);
  assert.equal(isAnimatedImageDataUrl('data:image/webp;base64,AAA'), true);
  assert.equal(isAnimatedImageDataUrl('data:image/jpeg;base64,AAA'), false);
  assert.equal(isAnimatedImageDataUrl(''), false);
});

test('cover frame is clamped and defaults to the center', () => {
  assert.deepEqual(normalizeCoverFrame(null), { x: 50, y: 50, zoom: 1 });
  assert.deepEqual(normalizeCoverFrame({ x: -20, y: 140, zoom: 9 }), { x: 0, y: 100, zoom: 4 });
  assert.deepEqual(coverFrameStyle({ x: 25, y: 75, zoom: 2 }), { objectFit: 'cover', objectPosition: '25% 75%', transform: 'scale(2)', transformOrigin: '25% 75%' });
});

test('dragging moves the focal point by the exact overflow ratio', () => {
  // 2000x1000 image in a 300x100 box: cover scale 0.15 → 300x150, 50 px of vertical overflow.
  const metrics = { boxWidth: 300, boxHeight: 100, imageWidth: 2000, imageHeight: 1000 };
  assert.deepEqual(panCoverFrame({ x: 50, y: 50, zoom: 1 }, 0, 25, metrics), { x: 50, y: 0, zoom: 1 });
  assert.deepEqual(panCoverFrame({ x: 50, y: 50, zoom: 1 }, 0, -10, metrics), { x: 50, y: 70, zoom: 1 });
  // No horizontal overflow at zoom 1, so horizontal drags do nothing...
  assert.equal(panCoverFrame({ x: 50, y: 50, zoom: 1 }, 40, 0, metrics).x, 50);
  // ...until zooming in: at 2x the image is 600 px wide, 300 px of overflow.
  assert.equal(panCoverFrame({ x: 50, y: 50, zoom: 2 }, 30, 0, metrics).x, 40);
});
