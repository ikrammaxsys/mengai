CREATE TABLE IF NOT EXISTS schema_migrations (
  version integer PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS music_tracks (
  video_id text PRIMARY KEY CHECK (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 500),
  source_url text NOT NULL,
  playback_url text NOT NULL,
  storage_key text NOT NULL UNIQUE,
  duration_seconds integer NOT NULL CHECK (duration_seconds > 0),
  byte_length bigint NOT NULL CHECK (byte_length > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO schema_migrations(version) VALUES (1) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS game_rooms (room_id text PRIMARY KEY, cooking jsonb);
CREATE TABLE IF NOT EXISTS game_players (
  room_id text NOT NULL REFERENCES game_rooms(room_id), player_name text NOT NULL,
  attributes jsonb NOT NULL, PRIMARY KEY(room_id,player_name)
);
CREATE TABLE IF NOT EXISTS player_economy (
  room_id text NOT NULL, player_name text NOT NULL, data jsonb NOT NULL,
  PRIMARY KEY(room_id,player_name), FOREIGN KEY(room_id,player_name) REFERENCES game_players(room_id,player_name)
);
CREATE TABLE IF NOT EXISTS player_inventory (
  room_id text NOT NULL, player_name text NOT NULL, catch_id text NOT NULL, data jsonb NOT NULL,
  PRIMARY KEY(room_id,player_name,catch_id), FOREIGN KEY(room_id,player_name) REFERENCES game_players(room_id,player_name)
);
CREATE TABLE IF NOT EXISTS catch_history (
  room_id text NOT NULL REFERENCES game_rooms(room_id), catch_id text NOT NULL, data jsonb NOT NULL,
  PRIMARY KEY(room_id,catch_id)
);
CREATE TABLE IF NOT EXISTS api_operations (
  operation_id uuid PRIMARY KEY, fingerprint text NOT NULL, result jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS paintings (
  id uuid PRIMARY KEY, room_id text NOT NULL, player_name text NOT NULL,
  title text NOT NULL, author text NOT NULL, saved_at bigint NOT NULL,
  storage_key text NOT NULL UNIQUE
);
CREATE INDEX IF NOT EXISTS paintings_owner ON paintings(room_id,player_name,saved_at);
INSERT INTO schema_migrations(version) VALUES (2) ON CONFLICT DO NOTHING;
ALTER TABLE music_tracks DROP CONSTRAINT IF EXISTS music_tracks_duration_seconds_check;
ALTER TABLE music_tracks ADD CONSTRAINT music_tracks_duration_seconds_check CHECK (duration_seconds >= 0);
ALTER TABLE music_tracks DROP CONSTRAINT IF EXISTS music_tracks_byte_length_check;
ALTER TABLE music_tracks ADD CONSTRAINT music_tracks_byte_length_check CHECK (byte_length >= 0);
INSERT INTO schema_migrations(version) VALUES (3) ON CONFLICT DO NOTHING;

ALTER TABLE catch_history ADD COLUMN IF NOT EXISTS caught_at timestamptz
  GENERATED ALWAYS AS (to_timestamp((data->>'timestamp')::double precision / 1000.0)) STORED;
CREATE INDEX IF NOT EXISTS catch_history_caught_at ON catch_history(room_id,caught_at);
INSERT INTO schema_migrations(version) VALUES (4) ON CONFLICT DO NOTHING;
