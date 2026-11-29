const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ffmpegPath = require('ffmpeg-static');
const { keyFor } = require('./trackKey');

const CACHE_DIR = path.join(__dirname, 'data', 'audio-cache');
fs.mkdirSync(CACHE_DIR, { recursive: true });

const pending = new Map();

function cachePathFor(sourcePath) {
  return path.join(CACHE_DIR, `${keyFor(sourcePath)}.jpg`);
}

function noCoverMarkerFor(sourcePath) {
  return `${cachePathFor(sourcePath)}.nocover`;
}

function extractCover(sourcePath) {
  const destPath = cachePathFor(sourcePath);
  const markerPath = noCoverMarkerFor(sourcePath);
  if (fs.existsSync(destPath)) return Promise.resolve(destPath);
  if (fs.existsSync(markerPath)) return Promise.resolve(null);
  if (pending.has(destPath)) return pending.get(destPath);

  const tmpPath = `${destPath}.${process.pid}.tmp`;
  const promise = new Promise((resolve) => {
    const ff = spawn(ffmpegPath, ['-y', '-i', sourcePath, '-an', '-c:v', 'copy', '-update', '1', '-frames:v', '1', '-f', 'image2', tmpPath]);
    ff.on('error', () => resolve(null));
    ff.on('close', (code) => {
      fs.stat(tmpPath, (err, stat) => {
        if (code !== 0 || err || !stat.size) {
          fs.rm(tmpPath, { force: true }, () => {});
          fs.writeFile(markerPath, '', () => resolve(null));
          return;
        }
        fs.rename(tmpPath, destPath, (renameErr) => resolve(renameErr ? null : destPath));
      });
    });
  }).finally(() => pending.delete(destPath));

  pending.set(destPath, promise);
  return promise;
}

module.exports = { extractCover };
