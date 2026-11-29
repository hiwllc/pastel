require('dotenv').config();
const fs = require('fs');
const express = require('express');
const db = require('./db');
const { parsePlaylist } = require('./playlist');
const { transcodeToFlac } = require('./transcode');
const { extractCover } = require('./cover');
const { keyFor } = require('./trackKey');

const app = express();
app.use(express.json());
app.use(express.static('public'));

let nowPlaying = { index: null, title: null, artist: null, playing: false, updatedAt: null };

app.get('/api/now-playing', (req, res) => {
  res.json(nowPlaying);
});

app.post('/api/now-playing', (req, res) => {
  const { index, playing } = req.body;
  const tracks = parsePlaylist();
  const track = tracks[Number(index)];
  if (!track) return res.status(400).json({ error: 'invalid track index' });

  if (playing && track.index !== nowPlaying.index) {
    db.prepare('INSERT INTO play_history (track_index, title, artist) VALUES (?, ?, ?)')
      .run(track.index, track.title, track.artist);
  }

  nowPlaying = {
    index: track.index,
    title: track.title,
    artist: track.artist,
    playing: Boolean(playing),
    updatedAt: new Date().toISOString(),
  };
  res.json(nowPlaying);
});

app.get('/api/history', (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 50, 200);
  const rows = db.prepare('SELECT track_index, title, artist, played_at FROM play_history ORDER BY id DESC LIMIT ?').all(limit);
  res.json(rows);
});

app.get('/api/votes', (req, res) => {
  const tracks = parsePlaylist();
  const rows = db.prepare('SELECT track_key, vote FROM track_votes').all();
  const voteByKey = new Map(rows.map((r) => [r.track_key, r.vote]));

  const votes = {};
  for (const track of tracks) {
    const vote = voteByKey.get(keyFor(track.file));
    if (vote !== undefined) votes[track.index] = vote;
  }
  res.json(votes);
});

app.post('/api/tracks/:index/vote', (req, res) => {
  const { vote } = req.body;
  if (vote !== 1 && vote !== -1) return res.status(400).json({ error: 'vote must be 1 or -1' });

  const tracks = parsePlaylist();
  const track = tracks[Number(req.params.index)];
  if (!track) return res.status(404).json({ error: 'track not found' });

  const trackKey = keyFor(track.file);
  db.prepare(`
    INSERT INTO track_votes (track_key, title, artist, vote)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(track_key) DO UPDATE SET vote = excluded.vote, voted_at = datetime('now')
  `).run(trackKey, track.title, track.artist, vote);

  res.json({ vote });
});

app.get('/cover/:index', async (req, res) => {
  const tracks = parsePlaylist();
  const track = tracks[Number(req.params.index)];
  if (!track) return res.status(404).json({ error: 'track not found' });

  const coverPath = await extractCover(track.file);
  if (!coverPath) return res.status(404).json({ error: 'no cover art' });

  res.set('Cache-Control', 'public, max-age=31536000, immutable');
  res.type('image/jpeg');
  fs.createReadStream(coverPath).pipe(res);
});

app.get('/api/playlist', (req, res) => {
  try {
    const tracks = parsePlaylist().map(({ file, ...track }) => track);
    res.json(tracks);
  } catch (err) {
    res.status(500).json({ error: 'failed to read playlist' });
  }
});

app.get('/audio/:index', async (req, res) => {
  const tracks = parsePlaylist();
  const track = tracks[Number(req.params.index)];
  if (!track) return res.status(404).json({ error: 'track not found' });

  let flacPath;
  try {
    flacPath = await transcodeToFlac(track.file);
  } catch (err) {
    console.error('transcode failed:', err.message);
    return res.status(500).json({ error: 'failed to transcode audio' });
  }

  fs.stat(flacPath, (err, stat) => {
    if (err) return res.status(404).json({ error: 'audio file not found' });

    const contentType = 'audio/flac';
    const range = req.headers.range;

    if (!range) {
      res.writeHead(200, {
        'Content-Type': contentType,
        'Content-Length': stat.size,
        'Accept-Ranges': 'bytes',
      });
      fs.createReadStream(flacPath).pipe(res);
      return;
    }

    const match = range.match(/bytes=(\d*)-(\d*)/);
    const start = match[1] ? Number(match[1]) : 0;
    const end = match[2] ? Number(match[2]) : stat.size - 1;

    if (start >= stat.size || end >= stat.size || start > end) {
      res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
      return res.end();
    }

    res.writeHead(206, {
      'Content-Type': contentType,
      'Content-Length': end - start + 1,
      'Content-Range': `bytes ${start}-${end}/${stat.size}`,
      'Accept-Ranges': 'bytes',
    });
    fs.createReadStream(flacPath, { start, end }).pipe(res);
  });
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.get('/api/items', (req, res) => {
  const items = db.prepare('SELECT * FROM items ORDER BY id DESC').all();
  res.json(items);
});

app.post('/api/items', (req, res) => {
  const { name } = req.body;
  if (!name) return res.status(400).json({ error: 'name is required' });
  const result = db.prepare('INSERT INTO items (name) VALUES (?)').run(name);
  const item = db.prepare('SELECT * FROM items WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json(item);
});

const port = process.env.PORT || 3000;
app.listen(port, () => {
  console.log(`Server running at http://localhost:${port}`);
});
