const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ffmpegPath = require('ffmpeg-static');
const { keyFor } = require('./trackKey');

const CACHE_DIR = path.join(__dirname, 'data', 'audio-cache');
fs.mkdirSync(CACHE_DIR, { recursive: true });

const pending = new Map();

function cachePathFor(sourcePath) {
  return path.join(CACHE_DIR, `${keyFor(sourcePath)}.flac`);
}

function transcodeToFlac(sourcePath) {
  const destPath = cachePathFor(sourcePath);
  if (fs.existsSync(destPath)) return Promise.resolve(destPath);
  if (pending.has(destPath)) return pending.get(destPath);

  const tmpPath = `${destPath}.${process.pid}.tmp`;
  const promise = new Promise((resolve, reject) => {
    const ff = spawn(ffmpegPath, ['-y', '-i', sourcePath, '-vn', '-c:a', 'flac', '-f', 'flac', tmpPath]);
    let stderr = '';
    ff.stderr.on('data', (chunk) => { stderr += chunk; });
    ff.on('error', reject);
    ff.on('close', (code) => {
      if (code !== 0) {
        fs.rm(tmpPath, { force: true }, () => {});
        return reject(new Error(`ffmpeg exited with code ${code}: ${stderr.slice(-500)}`));
      }
      fs.rename(tmpPath, destPath, (err) => (err ? reject(err) : resolve(destPath)));
    });
  }).finally(() => pending.delete(destPath));

  pending.set(destPath, promise);
  return promise;
}

module.exports = { transcodeToFlac };