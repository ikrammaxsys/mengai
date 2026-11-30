import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import type { SavedPainting } from '../../shared/painting.js';
import { normalizePlayerName } from './persistence.js';

interface StoredPainting extends SavedPainting {
  imageData: string;
}

interface PaintingData {
  version: 1;
  rooms: Record<string, Record<string, StoredPainting[]>>;
}

export const DEFAULT_PAINTING_DATA_FILE = fileURLToPath(new URL('../data/painting-data.json', import.meta.url));

export class JsonPaintingStore {
  private data: PaintingData = { version: 1, rooms: {} };
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(private readonly filePath = process.env.PAINTING_DATA_FILE || DEFAULT_PAINTING_DATA_FILE) {}

  async load(): Promise<void> {
    let raw: string;
    try {
      raw = await readFile(this.filePath, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw error;
    }

    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' ||
        (parsed as PaintingData).version !== 1 ||
        !(parsed as PaintingData).rooms ||
        typeof (parsed as PaintingData).rooms !== 'object') {
      throw new Error(`Unsupported or invalid painting data file: ${this.filePath}`);
    }
    this.data = parsed as PaintingData;
  }

  list(roomId: string, playerName: string): SavedPainting[] {
    const paintings = this.data.rooms[roomId]?.[normalizePlayerName(playerName)] ?? [];
    return paintings.map(({ imageData: _imageData, ...painting }) => ({ ...painting }));
  }

  get(roomId: string, playerName: string, paintingId: string): SavedPainting | null {
    const painting = this.data.rooms[roomId]?.[normalizePlayerName(playerName)]
      ?.find((item) => item.id === paintingId);
    if (!painting) return null;
    const { imageData: _imageData, ...metadata } = painting;
    return { ...metadata };
  }

  getImageData(paintingId: string): string | null {
    for (const players of Object.values(this.data.rooms)) {
      for (const paintings of Object.values(players)) {
        const painting = paintings.find((item) => item.id === paintingId);
        if (painting) return painting.imageData;
      }
    }
    return null;
  }

  save(roomId: string, playerName: string, title: string, imageData: string): Promise<SavedPainting> {
    const id = randomUUID();
    const painting: StoredPainting = {
      id,
      title: title.trim().slice(0, 50) || 'Untitled',
      author: playerName,
      imageUrl: `/api/paintings/${id}.png`,
      savedAt: Date.now(),
      imageData,
    };
    const playerKey = normalizePlayerName(playerName);

    const operation = this.writeQueue.then(async () => {
      const room = this.data.rooms[roomId] ??= {};
      const paintings = room[playerKey] ??= [];
      paintings.push(painting);
      try {
        await mkdir(dirname(this.filePath), { recursive: true });
        const temporaryPath = `${this.filePath}.${process.pid}.tmp`;
        await writeFile(temporaryPath, JSON.stringify(this.data, null, 2), 'utf8');
        await rename(temporaryPath, this.filePath);
      } catch (error) {
        const index = paintings.findIndex((item) => item.id === id);
        if (index >= 0) paintings.splice(index, 1);
        if (paintings.length === 0) delete room[playerKey];
        if (Object.keys(room).length === 0) delete this.data.rooms[roomId];
        throw error;
      }
      const { imageData: _imageData, ...metadata } = painting;
      return { ...metadata };
    });
    this.writeQueue = operation.then(() => undefined, () => undefined);
    return operation;
  }

  async flush(): Promise<void> {
    await this.writeQueue;
  }
}
