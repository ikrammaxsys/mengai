import { resolve } from 'node:path';
import { stat } from 'node:fs/promises';
import type { Pool } from 'pg';

export interface MusicRegistration {
  videoId: string;
  title: string;
  durationSeconds: number;
}

export function parseMusicRegistration(value: unknown): MusicRegistration {
  if (!value || typeof value !== 'object') throw new Error('Invalid track.');
  const track = value as Record<string, unknown>;
  if (typeof track.videoId !== 'string' || !/^[A-Za-z0-9_-]{11}$/.test(track.videoId)
    || typeof track.title !== 'string' || !track.title.trim() || track.title.trim().length > 500
    || typeof track.durationSeconds !== 'number' || !Number.isSafeInteger(track.durationSeconds)
    || track.durationSeconds < 1 || track.durationSeconds > 360) throw new Error('Invalid track.');
  return { videoId: track.videoId, title: track.title.trim(), durationSeconds: track.durationSeconds };
}

export class MusicCatalog {
  constructor(private readonly database: Pool, private readonly directory: string) {}

  file(videoId: string): string {
    if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) throw new Error('Invalid video ID.');
    return resolve(this.directory, `${videoId}.mp3`);
  }

  async register(track: MusicRegistration): Promise<void> {
    const file = await stat(this.file(track.videoId));
    if (!file.isFile() || file.size === 0) throw new Error('Completed audio file is missing.');
    await this.database.query(`INSERT INTO music_tracks
      (video_id,title,source_url,playback_url,storage_key,duration_seconds,byte_length)
      VALUES ($1,$2,$3,$4,$5,$6,$7)
      ON CONFLICT(video_id) DO UPDATE SET title=EXCLUDED.title,
      duration_seconds=EXCLUDED.duration_seconds,byte_length=EXCLUDED.byte_length`, [
      track.videoId, track.title, `https://www.youtube.com/watch?v=${track.videoId}`,
      `/api/jukebox/stream/${track.videoId}.mp3`, `${track.videoId}.mp3`, track.durationSeconds, file.size,
    ]);
  }

  async recordMissing(videoId: string, title: string): Promise<void> {
    const track = parseMusicRegistration({ videoId, title, durationSeconds: 1 });
    await this.database.query(`INSERT INTO music_tracks
      (video_id,title,source_url,playback_url,storage_key,duration_seconds,byte_length)
      VALUES($1,$2,$3,$4,$5,0,0) ON CONFLICT(video_id) DO NOTHING`, [track.videoId, track.title,
      `https://www.youtube.com/watch?v=${track.videoId}`, `/api/jukebox/stream/${track.videoId}.mp3`, `${track.videoId}.mp3`]);
  }

  async list() {
    const result = await this.database.query<{
      id: string; title: string; durationSeconds: number; playbackUrl: string;
    }>(`SELECT video_id AS id,title,duration_seconds AS "durationSeconds",
      playback_url AS "playbackUrl" FROM music_tracks WHERE byte_length > 0 AND duration_seconds > 0 ORDER BY title,video_id`);
    const available = await Promise.all(result.rows.map(async (track) => {
      try {
        const file = await stat(this.file(track.id));
        return file.isFile() && file.size > 0 ? track : null;
      } catch { return null; }
    }));
    return available.filter((track) => track !== null);
  }

  async entries(): Promise<Array<{ id: string; title: string }>> {
    return (await this.database.query<{ id: string; title: string }>('SELECT video_id AS id,title FROM music_tracks ORDER BY title,video_id')).rows;
  }
}
