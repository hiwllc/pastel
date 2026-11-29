const fs = require('fs');
const path = require('path');

const PLAYLIST_PATH = process.env.PLAYLIST_PATH || path.join(__dirname, 'thisishowwefeel.m3u8');

function parsePlaylist(playlistPath = PLAYLIST_PATH) {
  const raw = fs.readFileSync(playlistPath, 'utf8');
  const lines = raw.split(/\r?\n/);

  const tracks = [];
  let pending = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed === '#EXTM3U') continue;

    if (trimmed.startsWith('#EXTINF:')) {
      const match = trimmed.match(/^#EXTINF:(-?\d+(?:\.\d+)?)\s*,\s*(.*)$/);
      if (match) {
        pending = { duration: Number(match[1]), label: match[2] };
      }
      continue;
    }

    if (trimmed.startsWith('#')) continue;

    const [artist, ...titleParts] = (pending?.label ?? '').split(' - ');
    tracks.push({
      index: tracks.length,
      duration: pending?.duration ?? null,
      artist: titleParts.length ? artist.trim() : null,
      title: titleParts.length ? titleParts.join(' - ').trim() : (pending?.label ?? path.basename(trimmed)),
      file: trimmed,
    });
    pending = null;
  }

  return tracks;
}

module.exports = { parsePlaylist, PLAYLIST_PATH };
