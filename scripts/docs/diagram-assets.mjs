import { readFile, readdir, lstat, realpath } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { diagramPath, diagramReferences, validateDiagramPair } from './diagram-renderer.mjs';
import { validateJPEGBundle } from './diagram-jpeg.mjs';
export async function normalFile(root, relative) {
  if (typeof relative !== 'string' || !relative || relative.startsWith('/') || /[\\%?#:\x00-\x1f]/.test(relative) || relative.split('/').some(p => !p || p === '.' || p === '..')) throw Error('Unsafe publication file path.');
  const base = await realpath(root);
  let at = base;
  for (const part of relative.split('/')) {
    at = path.join(at, part);
    if ((await lstat(at)).isSymbolicLink()) throw Error('Publication assets cannot use symlinks.');
  }
  const info = await lstat(at);
  if (!info.isFile()) throw Error('Expected normal publication file.');
  if (/docs\/diagrams\//.test(relative) && info.size > (relative.endsWith('.jpg') ? 20 * 1024 * 1024 : relative.endsWith('.diagram.json') ? 512 * 1024 : 32768)) throw Error('Diagram asset exceeds size bounds.');
  return readFile(at);
}
// Sidecars and review evidence are local validation inputs, never page content.
function rejectSidecarReferences(content) {
  if (/docs\/diagrams\/[^\s<>"')]*\.json\b/i.test(content)) {
    throw Error('Diagram sidecars and evidence must not appear in public content.');
  }
}
export async function diagramAssets(markdown, root) {
  rejectSidecarReferences(markdown);
  const refs = diagramReferences(markdown);
  const assets = [];
  for (const ref of refs) {
    const specPath = ref.path.replace(/\.svg$/, '.diagram.json');
    const [spec, svg] = await Promise.all([normalFile(root, specPath), normalFile(root, ref.path)]);
    const value = validateDiagramPair(spec.toString('utf8'), svg.toString('utf8'));
    if (!ref.path.endsWith(`-${createHash('sha256').update(svg).digest('hex')}.svg`)) throw Error('Diagram filename must be content-addressed.');
    if (ref.alt !== value.alt) throw Error('Diagram alt differs from storyboard.');
    assets.push({
      path: ref.path,
      specPath,
      svg,
      spec
    });
  }
  // Local diagram references have one canonical Markdown shape. Unsupported forms fail closed.
  if ((markdown.match(/docs\/diagrams\/[^\s)"']+\.svg/g) || []).length !== refs.length) throw Error('Unsupported diagram reference syntax.');
  const pairPattern = /^\| Diagram \|\r?\n\| --- \|\r?\n\| !\[([^\]\n]+)\]\(\/(docs\/diagrams\/[^)\n]+-light-[a-f0-9]{64}\.jpg)\) \|\r?\n\| !\[([^\]\n]+)\]\(\/(docs\/diagrams\/[^)\n]+-dark-[a-f0-9]{64}\.jpg)\) \|$/gm;
  let count = 0;
  for (const match of markdown.matchAll(pairPattern)) {
    const [, alt, light, darkAlt, dark] = match;
    if (alt !== darkAlt || !diagramPath(light) || !diagramPath(dark)) throw Error('Invalid Diagram block pair.');
    const slug = light.replace(/^docs\/diagrams\//, '').replace(/-light-[a-f0-9]{64}\.jpg$/, '');
    const candidates = (await readdir(path.join(root, 'docs/diagrams'))).filter(name => name.startsWith(slug + '-') && /^[a-z][a-z0-9-]*-[a-f0-9]{64}\.diagram\.json$/.test(name));
    const found = [];
    for (const name of candidates) {
      const specPath = 'docs/diagrams/' + name;
      const spec = await normalFile(root, specPath);
      const value = JSON.parse(spec.toString('utf8'));
      if (spec.length > (value.version === 3 && value.spec?.version === 4 ? 512 * 1024 : 32768)) throw Error('Diagram sidecar too large.');
      if (value.version !== 3 || value.images?.light?.path !== light || value.images?.dark?.path !== dark) continue;
      const [lightBytes, darkBytes] = await Promise.all([normalFile(root, light), normalFile(root, dark)]);
      validateJPEGBundle(spec, specPath, {
        light: lightBytes,
        dark: darkBytes
      });
      if (alt !== value.spec.alt) throw Error('Diagram alt differs from storyboard.');
      found.push({
        version: 3,
        specPath,
        spec,
        images: value.images,
        files: [{
          path: light,
          bytes: lightBytes
        }, {
          path: dark,
          bytes: darkBytes
        }, {
          path: specPath,
          bytes: spec
        }]
      });
    }
    if (found.length !== 1) throw Error('JPEG pair needs one matching content-addressed sidecar.');
    assets.push(found[0]);
    count += 2;
  }
  if ((markdown.match(/docs\/diagrams\/[^\s)"']+\.jpg/g) || []).length !== count) throw Error('Unsupported JPEG Diagram reference syntax.');
  return assets;
}
export function publicDiagramURL(assetPath) {
  if (!diagramPath(assetPath) || !/\.(svg|jpg)$/.test(assetPath)) throw Error('Invalid public diagram path.');
  return `https://main--edge-commerce-docs--aemsites.aem.live/${assetPath}`;
}
export async function preflightDiagrams(manifest, root, publish, preview = true) {
  const assets = manifest.diagrams || [];
  if (!Array.isArray(assets) || assets.length > 200) throw Error('Invalid diagram manifest.');
  if (assets.length && (!publish || !preview)) throw Error('Diagram publication requires --publish without --no-preview so live image URLs exist before page preview. No writes performed.');
  const result = [];
  const jpegPairs = [];
  for (const a of assets) {
    if (a.version === 3) {
      if (!diagramPath(a.specPath) || a.spec !== '.da/' + a.specPath) throw Error('Unsafe JPEG manifest.');
      const spec = await normalFile(root, a.spec);
      const value = JSON.parse(spec.toString('utf8'));
      if (value.version !== 3 || JSON.stringify(a.images) !== JSON.stringify(value.images)) throw Error('JPEG manifest differs from sidecar.');
      const images = {};
      for (const theme of ['light', 'dark']) {
        if (!diagramPath(value.images?.[theme]?.path)) throw Error('Unsafe JPEG manifest.');
        images[theme] = await normalFile(root, '.da/' + value.images[theme].path);
      }
      validateJPEGBundle(spec, a.specPath, images);
      jpegPairs.push(value);
      for (const theme of ['light', 'dark']) result.push({
        path: value.images[theme].path,
        bytes: images[theme],
        mime: 'image/jpeg'
      });
      continue;
    }
    if (!diagramPath(a.path) || a.specPath !== a.path.replace(/\.svg$/, '.diagram.json') || a.svg !== `.da/${a.path}` || a.spec !== `.da/${a.specPath}`) throw Error('Unsafe diagram manifest.');
    const [spec, svg] = await Promise.all([normalFile(root, a.spec), normalFile(root, a.svg)]);
    validateDiagramPair(spec.toString('utf8'), svg.toString('utf8'));
    if (!a.path.endsWith(`-${createHash('sha256').update(svg).digest('hex')}.svg`)) throw Error('Diagram filename must be content-addressed.');
    result.push({
      ...a,
      bytes: svg
    });
  }
  for (const p of manifest.pages) {
    const bytes = await normalFile(root, p.html);
    if (typeof p.sourcePath !== 'string' || typeof p.previewPath !== 'string' || /(?:^|\/)\.\.(?:\/|$)|[\\%?#:\x00-\x1f]/.test(p.sourcePath + p.previewPath)) throw Error('Unsafe page publication path.');
    const html = bytes.toString('utf8');
    rejectSidecarReferences(html);
    const urls = [...html.matchAll(/<img\b[^>]*\bsrc="([^"]*docs\/diagrams\/[^\"]+)"/g)].map(m => m[1]);
    const blocks = [...html.matchAll(/<div class="diagram">\s*<div>\s*<div>(<img\b[^>]+>)<\/div>\s*<\/div>\s*<div>\s*<div>(<img\b[^>]+>)<\/div>\s*<\/div>\s*<\/div>/g)];
    let pairedImages = 0;
    for (const block of blocks) {
      const tags = [block[1], block[2]];
      const paths = tags.map(tag => tag.match(/\bsrc="([^"]+)"/)?.[1]);
      const alts = tags.map(tag => tag.match(/\balt="([^"]+)"/)?.[1]);
      const escapeAlt = alt => alt.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      if (!alts[0] || alts[0] !== alts[1] || !jpegPairs.some(pair => paths[0] === publicDiagramURL(pair.images.light.path) && paths[1] === publicDiagramURL(pair.images.dark.path) && (alts[0] === escapeAlt(pair.spec.alt) || alts[0] === pair.spec.alt))) throw Error('Page Diagram pair differs from validated bundle.');
      pairedImages += 2;
    }
    if (pairedImages !== urls.filter(url => url.endsWith('.jpg')).length || blocks.length !== (html.match(/<div class="diagram">/g) || []).length) throw Error('Page JPEGs require canonical paired Diagram blocks.');
    for (const url of urls) if (!result.some(a => publicDiagramURL(a.path) === url)) throw Error('Page diagram missing from validated manifest.');
  }
  return result;
}
