import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
test('existing initializer follows system changes until an explicit body or stored preference', async () => {
  const source = await readFile(new URL('../../scripts/scripts.js', import.meta.url), 'utf8');
  const initializer = source.slice(source.indexOf('function setColorScheme()'), source.indexOf('export async function loadPage()'));
  const setup = (initial = [], stored = null) => {
    const classes = new Set(initial);
    const listeners = [];
    let choice = stored;
    runInNewContext(initializer + '\nsetColorScheme();', {
      document: {
        body: {
          classList: {
            contains: value => classes.has(value),
            add: value => classes.add(value),
            remove: value => classes.delete(value)
          }
        }
      },
      matchMedia: () => ({
        matches: false,
        addEventListener: (type, fn) => listeners.push(fn)
      }),
      localStorage: {
        getItem: () => choice
      }
    });
    return {
      classes,
      listeners,
      store: value => {
        choice = value;
      }
    };
  };
  const state = setup();
  assert.ok(state.classes.has('light-theme'));
  state.listeners[0]({
    matches: true
  });
  assert.deepEqual([...state.classes], ['dark-theme']);
  state.listeners[0]({
    matches: false
  });
  assert.deepEqual([...state.classes], ['light-theme']);
  state.store('light-theme');
  state.listeners[0]({
    matches: true
  });
  assert.deepEqual([...state.classes], ['light-theme']);
  const override = setup();
  override.classes.delete('light-theme');
  override.classes.add('dark-theme');
  override.listeners[0]({
    matches: false
  });
  assert.deepEqual([...override.classes], ['dark-theme']);
  assert.equal(setup(['dark-theme']).listeners.length, 0);
});
