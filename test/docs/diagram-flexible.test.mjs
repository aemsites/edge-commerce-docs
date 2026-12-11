import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compileDiagram, validateDiagram } from '../../scripts/docs/diagram-renderer.mjs';
const spec = {
  version: 2,
  type: 'architecture',
  style: 'helix-docs-v1',
  title: 'Ingestion',
  claim: 'Sources feed the service.',
  alt: 'Sources feed the service.',
  caption: 'Source flow.',
  mode: 'static',
  rowGap: 48,
  nodes: [{
    id: 'pim',
    label: 'PIM\nProduct Information Management',
    kind: 'external',
    column: 0,
    row: 0,
    focal: false
  }, {
    id: 'erp',
    label: 'ERP (Enterprise Resource Planning)',
    kind: 'component',
    column: 1,
    row: 0,
    focal: true
  }],
  edges: [{
    from: 'pim',
    to: 'erp',
    label: 'Products',
    kind: 'call'
  }],
  events: []
};
test('flexible public diagram contract supports wrapped names and bounded spacing', () => {
  assert.deepEqual(validateDiagram(spec), spec);
  const svg = compileDiagram(spec);
  assert.match(svg, /Product Information/);
  assert.match(svg, /Management/);
  assert.match(svg, /font-size="16"/);
  assert.throws(() => validateDiagram({
    ...spec,
    rowGap: 47
  }), /rowGap/);
  assert.throws(() => validateDiagram({
    ...spec,
    rowGap: '48'
  }), /rowGap/);
  assert.throws(() => compileDiagram({
    ...spec,
    nodes: spec.nodes.map(n => ({
      ...n,
      label: '<script>'
    }))
  }), /plain text/);
});
