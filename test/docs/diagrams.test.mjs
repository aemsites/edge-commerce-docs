import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { mkdtemp, mkdir, writeFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { compileDiagram, validateDiagram } from '../../scripts/docs/diagram-renderer.mjs';
import { diagramAssets, publicDiagramURL, preflightDiagrams } from '../../scripts/docs/diagram-assets.mjs';
import { renderDocument } from '../../scripts/docs/markdown-to-da-html.mjs';
import { uploadDiagrams } from '../../scripts/docs/push-da.mjs';
const spec = {
  version: 1,
  title: 'REQUEST FLOW',
  claim: 'The client sends a request.',
  alt: 'The client sends a request to the service.',
  caption: 'Request flow.',
  mode: 'animated',
  nodes: [{
    id: 'client',
    label: 'Client'
  }, {
    id: 'service',
    label: 'Service'
  }],
  edges: [{
    from: 'client',
    to: 'service',
    label: 'Request'
  }],
  events: [{
    edge: 0,
    meaning: 'Send request'
  }]
};
test('source SVG preview/live precede pages, URLs are absolute, manifest and pair tampering fail before network', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'diagram-pipeline-'));
  try {
    const svg = compileDiagram(spec),
      stem = 'flow-' + createHash('sha256').update(svg).digest('hex'),
      asset = {
        path: `docs/diagrams/${stem}.svg`,
        specPath: `docs/diagrams/${stem}.diagram.json`,
        svg: `.da/docs/diagrams/${stem}.svg`,
        spec: `.da/docs/diagrams/${stem}.diagram.json`
      };
    for (const base of ['docs/diagrams', '.da/docs/diagrams']) {
      await mkdir(path.join(root, base), {
        recursive: true
      });
      await writeFile(path.join(root, base, stem + '.svg'), svg);
      await writeFile(path.join(root, base, stem + '.diagram.json'), JSON.stringify(spec, null, 2) + '\n');
    }
    const md = `![${spec.alt}](/${asset.path})`;
    const plain = "Client's (first) request / response + retry - 50%.";
    const plainHTML = renderDocument(`![${plain}](/${asset.path})\n\n${plain}\n`, {
      title: 'Fixture'
    });
    assert.equal((plainHTML.match(/<img /g) || []).length, 1);
    assert.ok(plainHTML.includes(`alt="${plain.replaceAll("'", '&#39;')}"`) || plainHTML.includes(`alt="${plain}"`));
    assert.ok(plainHTML.includes(`<p>${plain.replaceAll("'", '&#39;')}</p>`));
    for (const bad of ['a [b', 'tail\\\\', '<img src=//evil/image>', '![x](https://evil/image)', 'a\u202eb']) for (const field of ['alt', 'caption']) assert.throws(() => validateDiagram({
      ...spec,
      [field]: bad
    }));
    assert.equal((await diagramAssets(md, root)).length, 1);
    assert.equal((await diagramAssets('Ordinary page', root)).length, 0);
    const html = renderDocument(md, {
      title: 'Fixture'
    });
    assert.ok(html.includes(`src="${publicDiagramURL(asset.path)}"`));
    assert.doesNotMatch(html, /<svg|<style|repositoryId/);
    await writeFile(path.join(root, '.da/page.html'), html);
    const manifest = {
      pages: [{
        html: '.da/page.html',
        sourcePath: 'page.html',
        previewPath: 'page'
      }],
      diagrams: [asset]
    };
    await assert.rejects(() => preflightDiagrams(manifest, root, false), /--publish/);
    await assert.rejects(() => preflightDiagrams(manifest, root, true, false), /--no-preview/);
    await assert.rejects(() => preflightDiagrams(manifest, root, false, false), /--publish/);
    assert.deepEqual(await preflightDiagrams({
      pages: []
    }, root, false, false), []);
    const changed = {
      ...spec,
      claim: 'A changed public meaning needs a new asset.'
    };
    assert.notEqual(createHash('sha256').update(compileDiagram(changed)).digest('hex'), createHash('sha256').update(svg).digest('hex'));
    const prepared = await preflightDiagrams(manifest, root, true),
      calls = [];
    await uploadDiagrams(prepared, 'fixture-token', async (url, options) => calls.push({
      url,
      ...options
    }));
    assert.deepEqual(calls.map(c => c.method), ['PUT', 'POST', 'POST']);
    assert.match(calls[0].url, /\/source\/docs\/diagrams\/flow-[a-f0-9]{64}.svg$/);
    assert.match(calls[1].url, /\/preview\//);
    assert.match(calls[2].url, /\/live\//);
    assert.equal(calls[0].body.toString(), svg);
    await writeFile(path.join(root, asset.svg), svg.replace('Client', 'Tampered'));
    await assert.rejects(() => preflightDiagrams(manifest, root, true), /canonical/);
    assert.equal(calls.length, 3);
    await assert.rejects(() => preflightDiagrams({
      ...manifest,
      diagrams: [{
        ...asset,
        svg: '../secret'
      }]
    }, root, true));
    await assert.rejects(() => diagramAssets('<img src="/docs/diagrams/flow.svg">', root), /Unsupported/);
    await rm(path.join(root, asset.path));
    await symlink(path.join(root, '.da/page.html'), path.join(root, asset.path));
    await assert.rejects(() => diagramAssets(md, root), /symlink/);
  } finally {
    await rm(root, {
      recursive: true,
      force: true
    });
  }
});
