import 'dotenv/config';
import { copyFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { DEFAULT_GAME_DATA_FILE, JsonGameDataStore } from '../server/src/persistence.js';

const [room, name] = process.argv.slice(2).map((argument) => argument.trim());
const key = process.env.MENGAI_MIGRATION_SAVE_KEY;
if (!room || room.length > 24 || Object.hasOwn(Object.prototype, room) || room === 'prototype'
  || !name || name.length > 16 || Object.hasOwn(Object.prototype, name.toLowerCase()) || name.toLowerCase() === 'prototype'
  || !key || !/^[A-Za-z0-9_-]{43}$/.test(key)) {
  throw new Error('Pass a valid room and verified display name. Supply a 43-character save key through MENGAI_MIGRATION_SAVE_KEY.');
}

const file = process.env.GAME_DATA_FILE || DEFAULT_GAME_DATA_FILE;
const store = new JsonGameDataStore(file);
const timestamp = Date.now();
for (const source of [file, store.shopFilePath]) {
  try {
    await copyFile(source, `${source}.before-save-key-${timestamp}.bak`, constants.COPYFILE_EXCL);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}
await store.load();
await store.provisionSave(room, name, key);
console.log('Save key provisioned. Deliver the key privately to the verified player.');
