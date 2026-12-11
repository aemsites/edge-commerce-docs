import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compileDiagram, validateDiagram } from '../../scripts/docs/diagram-renderer.mjs';
const spec = {
  version: 2,
  type: 'architecture',
  style: 'helix-docs-v1',
  title: 'Request',
  claim: 'The client sends a request.',
  alt: 'Client sends a request to Service.',
  caption: 'Request path.',
  mode: 'static',
  nodes: [{
    id: 'client',
    label: 'Client',
    kind: 'external',
    column: 0,
    row: 0,
    focal: false
  }, {
    id: 'service',
    label: 'Service',
    kind: 'component',
    column: 1,
    row: 0,
    focal: true
  }],
  edges: [{
    from: 'client',
    to: 'service',
    label: 'Request',
    kind: 'call'
  }],
  events: []
};
test('optional diagram text preserves legacy defaults and accessibility', () => {
  const old = compileDiagram(spec);
  assert.equal(compileDiagram({
    ...spec,
    showHeading: true,
    showFooter: true
  }), old);
  for (const showHeading of [true, false]) for (const showFooter of [true, false]) {
    const value = {
      ...spec,
      showHeading,
      showFooter
    };
    assert.deepEqual(validateDiagram(value), value);
    const svg = compileDiagram(value);
    assert.equal(svg.includes('font-family="Georgia,serif"'), showHeading);
    assert.equal(svg.includes('Dashed box: external.'), showFooter);
    assert.ok(svg.includes('<title id="dd-title">Request</title>'));
    assert.ok(svg.includes('<desc id="dd-desc">Client sends a request to Service.</desc>'));
  }
  assert.throws(() => validateDiagram({
    ...spec,
    showHeading: 'false'
  }), /boolean/);
  assert.throws(() => validateDiagram({
    ...spec,
    mystery: false
  }), /fields/);
});
