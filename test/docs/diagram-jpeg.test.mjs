import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, mkdir, writeFile, readFile, rm, cp, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import jpeg from 'jpeg-js';
import { hash, validateJPEG, validateJPEGBundle } from '../../scripts/docs/diagram-jpeg.mjs';
import { compileDiagram, validateDiagramPair } from '../../scripts/docs/diagram-renderer.mjs';
import { diagramAssets, preflightDiagrams } from '../../scripts/docs/diagram-assets.mjs';
import { uploadDiagrams } from '../../scripts/docs/push-da.mjs';
import { renderDocument } from '../../scripts/docs/markdown-to-da-html.mjs';
const spec = {
  version: 2,
  type: 'architecture',
  style: 'helix-docs-v1',
  title: 'Request flow',
  claim: 'Client sends a request.',
  alt: 'Client sends a request to the service.',
  caption: 'Request flow.',
  mode: 'static',
  nodes: [{
    id: 'client',
    label: 'Client',
    kind: 'component',
    column: 0,
    row: 0,
    focal: true
  }, {
    id: 'service',
    label: 'Service',
    kind: 'component',
    column: 1,
    row: 0,
    focal: false
  }],
  edges: [{
    from: 'client',
    to: 'service',
    label: 'Request',
    kind: 'call'
  }],
  events: []
};
const canonical = value => Buffer.from(JSON.stringify(value, null, 2) + '\n');
const image = (color, width = 32, height = 16) => jpeg.encode({
  width,
  height,
  data: Buffer.from(Array(width * height).fill([...color, 255]).flat())
}, 95).data;
function fixture(light = image([255, 255, 255]), dark = image([32, 36, 43])) {
  const images = {
    light,
    dark
  };
  const bundle = {
    version: 3,
    spec: structuredClone(spec),
    images: Object.fromEntries(Object.entries(images).map(([theme, bytes]) => [theme, {
      path: `docs/diagrams/fixture-${theme}-${hash(bytes)}.jpg`,
      sha256: hash(bytes),
      ...validateJPEG(bytes)
    }]))
  };
  const bytes = canonical(bundle);
  return {
    bundle,
    bytes,
    specPath: `docs/diagrams/fixture-${hash(bytes)}.diagram.json`,
    images
  };
}
const markdown = f => `| Diagram |\n| --- |\n| ![${spec.alt}](/${f.bundle.images.light.path}) |\n| ![${spec.alt}](/${f.bundle.images.dark.path}) |\n\n${spec.caption}\n`;
test('v3 canonical bundle checks actual JPEG bytes, dimensions, metadata, hash, and public-only spec', () => {
  const f = fixture();
  assert.equal(validateJPEGBundle(f.bytes, f.specPath, f.images).version, 3);
  assert.throws(() => validateJPEG(Buffer.from('<svg>not a JPEG</svg>')), /JPEG/);
  assert.throws(() => validateJPEG(f.images.light.subarray(0, -2)), /JPEG/);
  assert.throws(() => validateJPEG(Buffer.from([255, 216, 255, 217])), /decodable/);
  assert.throws(() => validateJPEG(Buffer.alloc(20 * 1024 * 1024 + 1)), /size/);
  assert.throws(() => validateJPEG(image([0, 0, 0], 8193, 1)), /bounds/);
  assert.throws(() => validateJPEGBundle(f.bytes, f.specPath.replace(hash(f.bytes), '0'.repeat(64)), f.images), /identity/);
  const metadata = Buffer.concat([f.images.light.subarray(0, 2), Buffer.from([255, 225, 0, 8, 69, 120, 105, 102, 0, 0]), f.images.light.subarray(2)]);
  assert.throws(() => validateJPEG(metadata), /metadata/);
  assert.throws(() => validateJPEGBundle(f.bytes, f.specPath, {
    ...f.images,
    dark: f.images.light
  }), /hash/);
  assert.throws(() => validateJPEGBundle(Buffer.from(f.bytes.toString().trim()), f.specPath, f.images), /canonical/);
  assert.throws(() => validateJPEGBundle(f.bytes, f.specPath.replace(/fixture/, 'other'), f.images), /identity/);
  const reject = mutate => {
    const changed = structuredClone(f.bundle);
    mutate(changed);
    const bytes = canonical(changed);
    assert.throws(() => validateJPEGBundle(bytes, `docs/diagrams/fixture-${hash(bytes)}.diagram.json`, f.images));
  };
  reject(b => {
    b.evidence = [{
      repositoryId: 'private'
    }];
  });
  reject(b => {
    b.spec.nodes[0].code = 'private source';
  });
  reject(b => {
    b.images.light.path = '../private.jpg';
  });
  reject(b => {
    delete b.images.dark;
  });
  reject(b => {
    b.images.dark.width = 3;
  });
  reject(b => {
    b.images.dark.sha256 = '0'.repeat(64);
  });
  const different = fixture(image([255, 255, 255]), image([0, 0, 0], 16, 16));
  assert.throws(() => validateJPEGBundle(different.bytes, different.specPath, different.images), /pair dimensions/);
  const v2 = compileDiagram(spec);
  assert.equal(validateDiagramPair(canonical(spec).toString(), v2).version, 2);
});
test('fixture build stages exact bytes, only public bundle files, canonical two-row block, upload MIME/options and fail-closed preflight', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'site-jpeg-'));
  try {
    const f = fixture();
    await mkdir(path.join(root, 'docs/diagrams'), {
      recursive: true
    });
    for (const [theme, bytes] of Object.entries(f.images)) await writeFile(path.join(root, f.bundle.images[theme].path), bytes);
    await writeFile(path.join(root, f.specPath), f.bytes);
    await writeFile(path.join(root, 'docs/diagrams/private-evidence.json'), '{"code":"never stage"}');
    const md = markdown(f);
    await writeFile(path.join(root, 'docs/fixture.md'), `---\ntitle: Fixture\n---\n${md}`);
    assert.equal((await diagramAssets(md, root)).length, 1);
    for (const invalid of [md.replace(/-dark-/, '-light-'), md.replace('Client sends a request to the service.', 'Different alt.'), md.split('\n').slice(0, 3).join('\n'), `![${spec.alt}](/${f.bundle.images.light.path})`]) await assert.rejects(() => diagramAssets(invalid, root));
    await cp(new URL('../../scripts/docs/', import.meta.url), path.join(root, 'scripts/docs'), {
      recursive: true
    });
    await symlink(path.resolve('node_modules'), path.join(root, 'node_modules'));
    execFileSync(process.execPath, ['scripts/docs/markdown-to-da-html.mjs'], {
      cwd: root
    });
    const manifest = JSON.parse(await readFile(path.join(root, '.da/manifest.json')));
    assert.equal(manifest.diagrams.length, 1);
    const html = await readFile(path.join(root, '.da/fixture.html'), 'utf8');
    assert.match(html, /<div class="diagram">\n  <div>\n    <div><img/);
    assert.equal((html.match(/<img /g) || []).length, 2);
    assert.ok(html.indexOf('-light-') < html.indexOf('-dark-'));
    assert.match(html, /<p>Request flow\.<\/p>/);
    assert.doesNotMatch(html, /evidence|repositoryId|<svg/);
    assert.doesNotMatch(renderDocument('| Name | Value |\n| --- | --- |\n| A | B |', {}), /class="diagram"/);
    const assets = await preflightDiagrams(manifest, root, true);
    assert.equal(assets.length, 2);
    for (const [i, theme] of ['light', 'dark'].entries()) {
      assert.deepEqual(assets[i].bytes, f.images[theme]);
      assert.deepEqual(await readFile(path.join(root, '.da', f.bundle.images[theme].path)), f.images[theme]);
    }
    assert.deepEqual(await readFile(path.join(root, '.da', f.specPath)), f.bytes);
    await assert.rejects(() => readFile(path.join(root, '.da/docs/diagrams/private-evidence.json')), /ENOENT/);
    const calls = [];
    const send = async (url, options) => calls.push({
      url,
      ...options
    });
    await uploadDiagrams(assets, 'test', send);
    assert.deepEqual(calls.map(c => c.method), ['PUT', 'POST', 'POST', 'PUT', 'POST', 'POST']);
    for (const i of [0, 3]) assert.equal(calls[i].headers['Content-Type'], 'image/jpeg');
    assert.deepEqual(calls[0].body, f.images.light);
    calls.length = 0;
    await uploadDiagrams(assets, 'test', send, {
      preview: false,
      publish: false
    });
    assert.deepEqual(calls.map(c => c.method), ['PUT', 'PUT']);
    await assert.rejects(() => preflightDiagrams(manifest, root, false), /--publish/);
    await assert.rejects(() => preflightDiagrams(manifest, root, true, false), /--no-preview/);
    for (const altered of [html.replace(/-dark-/g, '-light-'), html.replace(/<img[^>]*-dark-[^>]*>/, ''), html.replace(/alt="Client/, 'alt="Changed')]) {
      await writeFile(path.join(root, '.da/fixture.html'), altered);
      await assert.rejects(() => preflightDiagrams(manifest, root, true), /pair|paired/);
    }
    await writeFile(path.join(root, '.da/fixture.html'), html);
    await writeFile(path.join(root, '.da', f.bundle.images.dark.path), f.images.light);
    await assert.rejects(() => preflightDiagrams(manifest, root, true), /hash/);
  } finally {
    await rm(root, {
      recursive: true,
      force: true
    });
  }
});
