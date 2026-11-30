import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { JsonPaintingStore } from '../server/src/paintingPersistence.js';

const directory = await mkdtemp(join(tmpdir(), 'mengai-painting-store-'));
const filePath = join(directory, 'painting-data.json');
const imageData = `data:image/png;base64,${Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).toString('base64')}`;

try {
  const first = new JsonPaintingStore(filePath);
  await first.load();
  const saved = await first.save('pond-one', 'River', '  Sunset  ', imageData);
  assert.equal(saved.title, 'Sunset');
  assert.equal(saved.author, 'River');
  assert.equal(saved.imageUrl, `/api/paintings/${saved.id}.png`);
  assert.deepEqual(first.list('pond-one', 'RIVER'), [saved], 'paintings are listed by normalized player name');
  assert.deepEqual(first.list('pond-two', 'River'), [], 'paintings are isolated by room');
  assert.equal(first.get('pond-one', 'river', saved.id)?.id, saved.id);
  assert.equal(first.getImageData(saved.id), imageData);

  const restarted = new JsonPaintingStore(filePath);
  await restarted.load();
  assert.deepEqual(restarted.list('pond-one', 'river'), [saved], 'saved painting metadata survives reload');
  assert.equal(restarted.getImageData(saved.id), imageData, 'PNG data survives reload');
  console.log('Painting persistence checks passed: save, room/player isolation, metadata, image data, and reload.');
} finally {
  await rm(directory, { recursive: true, force: true });
}
