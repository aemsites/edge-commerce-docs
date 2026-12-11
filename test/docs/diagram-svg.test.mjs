import test from 'node:test';
import assert from 'node:assert/strict';
import { validateDiagram, compileDiagram } from '../../scripts/docs/diagram-renderer.mjs';
const spec = {
  version: 4,
  type: 'svg',
  style: 'helix-docs-v1',
  mode: 'static',
  title: 'Sources',
  claim: '',
  alt: 'Source systems',
  caption: '',
  footer: '',
  width: 900,
  height: 300,
  body: '<rect x="20" y="20" width="340" height="68"/><text x="40" y="60">PIM &amp; ERP</text>'
};
test('editable SVG site uses matching static XML validation and escaping', () => {
  assert.equal(validateDiagram(spec).version, 4);
  assert.match(compileDiagram(spec), /PIM &amp; ERP/);
  for (const body of ['<script/>', '<image href="https://example.com"/>', '<rect onclick="x"/>', '<!DOCTYPE svg><text>x</text>', '<text>&unknown;</text>']) assert.throws(() => validateDiagram({
    ...spec,
    body
  }));
});
