import assert from 'node:assert/strict';
import { parseMusicRegistration } from '../server/src/database/musicCatalog.js';

assert.deepEqual(parseMusicRegistration({ videoId: 'abcdefghijk', title: ' Song ', durationSeconds: 120 }),
  { videoId: 'abcdefghijk', title: 'Song', durationSeconds: 120 });
for (const videoId of ['../outside', '', 'abcdefghijk/../../secret']) {
  assert.throws(() => parseMusicRegistration({ videoId, title: 'Song', durationSeconds: 120 }));
}
for (const durationSeconds of [-1, 0, 361, 1.5, Infinity, '120']) {
  assert.throws(() => parseMusicRegistration({ videoId: 'abcdefghijk', title: 'Song', durationSeconds }));
}
assert.throws(() => parseMusicRegistration({ videoId: 'abcdefghijk', title: ' ', durationSeconds: 120 }));
console.log('Music catalog input validation passed.');
