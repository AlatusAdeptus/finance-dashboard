import { test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { renderIconPng, buildIco } from '../scripts/make-icon.js';

const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function chunks(png) {
  const out = [];
  let off = 8;
  while (off < png.length) {
    const len = png.readUInt32BE(off);
    out.push({ type: png.toString('ascii', off + 4, off + 8), data: png.subarray(off + 8, off + 8 + len) });
    off += 12 + len;
  }
  return out;
}

test('renderIconPng returns a PNG of the requested size', () => {
  const png = renderIconPng(32);
  assert.deepEqual(png.subarray(0, 8), SIG);
  assert.equal(png.readUInt32BE(16), 32);
  assert.equal(png.readUInt32BE(20), 32);
  assert.deepEqual(chunks(png).map((c) => c.type), ['IHDR', 'IDAT', 'IEND']);
});

test('PNG decodes to the right number of bytes', () => {
  for (const size of [16, 48]) {
    const idat = Buffer.concat(chunks(renderIconPng(size)).filter((c) => c.type === 'IDAT').map((c) => c.data));
    assert.equal(zlib.inflateSync(idat).length, size * (size * 4 + 1));
  }
});

test('PNG chunks have correct CRCs', () => {
  const png = renderIconPng(16);
  let off = 8;
  while (off < png.length) {
    const len = png.readUInt32BE(off);
    const crc = png.readUInt32BE(off + 8 + len);
    assert.equal(zlib.crc32(png.subarray(off + 4, off + 8 + len)) >>> 0, crc);
    off += 12 + len;
  }
});

test('buildIco has a valid header and entries', () => {
  const a = renderIconPng(16);
  const b = renderIconPng(256);
  const ico = buildIco([{ size: 16, png: a }, { size: 256, png: b }]);
  assert.deepEqual([...ico.subarray(0, 6)], [0, 0, 1, 0, 2, 0]);
  assert.equal(ico[6], 16);
  assert.equal(ico[6 + 16], 0);
  const off1 = ico.readUInt32LE(6 + 12);
  assert.equal(off1, 6 + 16 * 2);
  assert.equal(ico.readUInt32LE(6 + 8), a.length);
  assert.deepEqual(ico.subarray(off1, off1 + 8), SIG);
  const off2 = ico.readUInt32LE(6 + 16 + 12);
  assert.equal(off2, off1 + a.length);
  assert.equal(ico.length, off2 + b.length);
});
