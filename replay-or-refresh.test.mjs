// A runnable teaching example: node --test replay-or-refresh.test.mjs
// One synthetic, already-authorized stream. Versions are consecutive and
// immutable. "head" and retained events come from the same captured view.
import assert from 'node:assert/strict';
import test from 'node:test';

function recover(cursor, head, retained) {
  if (cursor > head) return { mode: 'snapshot' };
  const pending = new Map();
  for (const { version, delta } of retained) {
    if (version <= cursor || version > head) continue;
    if (pending.has(version) && pending.get(version) !== delta) {
      return { mode: 'snapshot' };
    }
    pending.set(version, delta);
  }
  // An interior hole and an expired prefix both require full replacement.
  if (pending.size !== head - cursor) return { mode: 'snapshot' };
  return {
    mode: 'replay',
    deltas: [...pending].sort(([a], [b]) => a - b).map(([, delta]) => delta),
    through: head,
  };
}

const event = (version, delta) => ({ version, delta });

test('replays only missing versions in order, ignoring repeated delivery', () => {
  const result = recover(4, 6, [event(6, 2), event(4, 9), event(5, 5), event(5, 5)]);
  assert.deepEqual(result, { mode: 'replay', deltas: [5, 2], through: 6 });
  assert.equal(10 + result.deltas.reduce((sum, delta) => sum + delta, 0), 17);
});

test('replaces state when retention erased the first missed version', () => {
  assert.deepEqual(recover(4, 6, [event(6, 2)]), { mode: 'snapshot' });
});

test('does not advance past an interior gap', () => {
  assert.deepEqual(recover(4, 7, [event(5, 5), event(7, 8)]), { mode: 'snapshot' });
});

test('refuses contradictory payloads for the same version', () => {
  assert.deepEqual(recover(4, 5, [event(5, 5), event(5, 9)]), { mode: 'snapshot' });
});

test('already caught up is a replay with no deltas', () => {
  assert.deepEqual(recover(6, 6, [event(6, 2)]), { mode: 'replay', deltas: [], through: 6 });
});

test('a server behind the cursor cannot confirm recovery', () => {
  assert.deepEqual(recover(7, 6, []), { mode: 'snapshot' });
});

// Real adapter boundary: take an atomic snapshot plus cursor; durably apply
// state and cursor together, then resume live delivery from that cursor. Do
// not collapse replay or snapshot success into a transport-connected flag.
