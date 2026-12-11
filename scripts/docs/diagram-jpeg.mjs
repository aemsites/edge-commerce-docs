// Binary-only validation for the public v3 bundle. Never re-render saved JPEG bytes.
import { createHash } from 'node:crypto';
import jpeg from 'jpeg-js';
import { diagramPath, validateDiagram } from './diagram-renderer.mjs';

export const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const exact = (value, names) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)
      || Object.keys(value).sort().join() !== [...names].sort().join()) {
    throw Error('Diagram bundle: unknown or missing public fields.');
  }
};

export function validateJPEG(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 4 || bytes.length > 20 * 1024 * 1024
      || bytes.readUInt16BE(0) !== 0xffd8 || bytes.readUInt16BE(bytes.length - 2) !== 0xffd9) {
    throw Error('Invalid JPEG magic or size.');
  }
  // Walk marker boundaries, including stuffed entropy bytes and progressive scans.
  // Only the fixed JFIF header is permitted. EXIF, comments, ICC and other payloads
  // can carry private metadata and must not enter this public format.
  let at = 2;
  while (at < bytes.length) {
    if (bytes[at++] !== 0xff) continue;
    while (bytes[at] === 0xff) at += 1;
    const marker = bytes[at++];
    if (marker === 0 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (marker === 0xd9) {
      if (at !== bytes.length) throw Error('JPEG trailing bytes.');
      break;
    }
    const length = bytes.readUInt16BE(at);
    if (length < 2 || at + length > bytes.length) throw Error('Invalid JPEG segment.');
    if (marker === 0xfe || (marker >= 0xe1 && marker <= 0xef)) throw Error('JPEG private metadata forbidden.');
    if (marker === 0xe0 && (length !== 16 || bytes.subarray(at + 2, at + 7).toString('ascii') !== 'JFIF\0'
        || bytes[at + 14] !== 0 || bytes[at + 15] !== 0)) throw Error('JPEG metadata forbidden.');
    at += length;
  }
  let image;
  try {
    image = jpeg.decode(bytes, { useTArray: true, tolerantDecoding: false, maxResolutionInMP: 32, maxMemoryUsageInMB: 256 });
  } catch {
    throw Error('JPEG is not decodable within image bounds.');
  }
  if (!image.width || !image.height || image.width > 8192 || image.height > 8192) throw Error('JPEG dimensions out of bounds.');
  return { width: image.width, height: image.height };
}

export function validateJPEGBundle(specBytes, specPath, images) {
  if (specBytes.length > 512 * 1024 || !diagramPath(specPath)) throw Error('Invalid diagram sidecar path or size.');
  const value = JSON.parse(specBytes.toString('utf8'));
  exact(value, ['version', 'spec', 'images']);
  if (value.version !== 3 || ![2, 4].includes(value.spec?.version)) throw Error('JPEG bundle requires version 3 and static v2/v4 spec.');
  validateDiagram(value.spec);
  exact(value.images, ['light', 'dark']);
  const canonical = Buffer.from(`${JSON.stringify(value, null, 2)}\n`);
  if (!specBytes.equals(canonical) || !specPath.endsWith(`-${hash(specBytes)}.diagram.json`)) throw Error('Diagram sidecar identity/canonical bytes differ.');
  const slug = specPath.replace(/^docs\/diagrams\//, '').replace(/-[a-f0-9]{64}\.diagram\.json$/, '');
  for (const theme of ['light', 'dark']) {
    const item = value.images[theme];
    exact(item, ['path', 'sha256', 'width', 'height']);
    if (!/^[a-f0-9]{64}$/.test(item.sha256) || !diagramPath(item.path)
        || item.path !== `docs/diagrams/${slug}-${theme}-${item.sha256}.jpg`
        || ![item.width, item.height].every((n) => Number.isInteger(n) && n > 0)) throw Error('Invalid JPEG bundle image identity.');
    const bytes = images[theme];
    if (hash(bytes) !== item.sha256) throw Error('JPEG hash differs from sidecar.');
    const dimensions = validateJPEG(bytes);
    if (dimensions.width !== item.width || dimensions.height !== item.height) throw Error('JPEG dimensions differ from sidecar.');
  }
  if (value.images.light.width !== value.images.dark.width || value.images.light.height !== value.images.dark.height) throw Error('JPEG pair dimensions differ.');
  return value;
}
