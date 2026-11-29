const audio = document.getElementById('audio');
const playlistEl = document.getElementById('playlist');
const playBtn = document.getElementById('playBtn');
const playIcon = document.getElementById('playIcon');
const prevBtn = document.getElementById('prevBtn');
const nextBtn = document.getElementById('nextBtn');
const seek = document.getElementById('seek');
const volume = document.getElementById('volume');
const curTime = document.getElementById('curTime');
const durTime = document.getElementById('durTime');
const npTitle = document.getElementById('npTitle');
const npArtist = document.getElementById('npArtist');
const liveDot = document.getElementById('liveDot');
const liveLabel = document.getElementById('liveLabel');
const cover = document.getElementById('cover');
const recentList = document.getElementById('recentList');
const recentToggleBtn = document.getElementById('recentToggleBtn');
const recentPanel = document.getElementById('recentPanel');
const playlistToggleBtn = document.getElementById('playlistToggleBtn');
const playlistPanel = document.getElementById('playlistPanel');
const likeBtn = document.getElementById('likeBtn');
const dislikeBtn = document.getElementById('dislikeBtn');
const upNext = document.getElementById('upNext');
const upNextTitle = document.getElementById('upNextTitle');
const upNextArtist = document.getElementById('upNextArtist');

const PLAY_ICON = '<path d="M8 5v14l11-7z"/>';
const PAUSE_ICON = '<path d="M7 5h4v14H7zM13 5h4v14h-4z"/>';

let coverIndex = null;
let tracks = [];
let currentIndex = -1;
let seeking = false;
let votes = {};

function formatTime(seconds) {
  if (!isFinite(seconds) || seconds < 0) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function renderPlaylist() {
  if (!tracks.length) {
    playlistEl.innerHTML = '<div class="empty">Nenhuma faixa encontrada.</div>';
    return;
  }
  playlistEl.innerHTML = tracks.map(t => `
    <div class="track${t.index === currentIndex ? ' active' : ''}" data-index="${t.index}">
      <span class="num">${t.index + 1}</span>
      <span class="meta">
        <div class="t-title">${escapeHtml(t.title)}</div>
        <div class="t-artist">${escapeHtml(t.artist || '')}</div>
      </span>
      <span class="dur">${formatTime(t.duration)}</span>
    </div>
  `).join('');

  playlistEl.querySelectorAll('.track').forEach(el => {
    el.addEventListener('click', () => loadTrack(Number(el.dataset.index), true));
  });
}

function loadCover(index) {
  if (index === coverIndex) return;
  coverIndex = index;
  cover.classList.remove('has-cover');
  cover.style.backgroundImage = '';
  if (index === null) return;

  const img = new Image();
  img.onload = () => {
    if (coverIndex !== index) return;
    cover.style.backgroundImage = `url(/cover/${index})`;
    cover.classList.add('has-cover');
  };
  img.src = `/cover/${index}`;
}

function renderLiveIndicator(playing) {
  liveDot.classList.toggle('on', Boolean(playing));
  liveLabel.textContent = playing ? 'ao vivo' : 'pausado';
}

function reportNowPlaying(playing) {
  if (currentIndex === -1) return;
  fetch('/api/now-playing', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ index: currentIndex, playing }),
  })
    .then(res => res.json())
    .then(data => renderLiveIndicator(data.playing))
    .then(refreshRecent)
    .catch(() => { });
}

function formatPlayedAt(playedAt) {
  const d = new Date(playedAt.replace(' ', 'T') + 'Z');
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function renderRecent(rows) {
  if (!rows.length) {
    recentList.innerHTML = '<div class="empty">Nada tocado ainda.</div>';
    return;
  }
  recentList.innerHTML = rows.map(r => `
    <div class="track" data-index="${r.track_index}">
      <span class="meta">
        <div class="t-title">${escapeHtml(r.title)}</div>
        <div class="t-artist">${escapeHtml(r.artist || '')}</div>
      </span>
      <span class="dur">${formatPlayedAt(r.played_at)}</span>
    </div>
  `).join('');

  recentList.querySelectorAll('.track').forEach(el => {
    el.addEventListener('click', () => loadTrack(Number(el.dataset.index), true));
  });
}

function refreshRecent() {
  fetch('/api/history?limit=5')
    .then(res => res.json())
    .then(renderRecent)
    .catch(() => { });
}

function updateVoteButtons() {
  const v = votes[currentIndex];
  likeBtn.classList.toggle('active', v === 1);
  dislikeBtn.classList.toggle('active', v === -1);
  likeBtn.disabled = currentIndex === -1;
  dislikeBtn.disabled = currentIndex === -1;
}

function castVote(value) {
  if (currentIndex === -1 || votes[currentIndex] === value) return;
  fetch(`/api/tracks/${currentIndex}/vote`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ vote: value }),
  })
    .then(res => res.json())
    .then(data => {
      votes[currentIndex] = data.vote;
      updateVoteButtons();
    })
    .catch(() => { });
}

function refreshVotes() {
  fetch('/api/votes')
    .then(res => res.json())
    .then(data => {
      votes = data;
      updateVoteButtons();
    })
    .catch(() => { });
}

likeBtn.addEventListener('click', () => castVote(1));
dislikeBtn.addEventListener('click', () => castVote(-1));

function updateUpNext() {
  if (!tracks.length || currentIndex === -1) {
    upNext.style.display = 'none';
    return;
  }
  const next = tracks[(currentIndex + 1) % tracks.length];
  upNextTitle.textContent = next.title;
  upNextArtist.textContent = next.artist || '';
  upNext.style.display = 'flex';
}

function loadTrack(index, autoplay) {
  const track = tracks[index];
  if (!track) return;
  currentIndex = index;
  audio.src = `/audio/${index}`;
  npTitle.textContent = track.title;
  npArtist.textContent = track.artist || '';
  loadCover(index);
  renderPlaylist();
  updateVoteButtons();
  updateUpNext();
  if (autoplay) audio.play().catch(() => { });
}

playBtn.addEventListener('click', () => {
  if (currentIndex === -1) return loadTrack(0, true);
  if (audio.paused) audio.play(); else audio.pause();
});

prevBtn.addEventListener('click', () => {
  if (!tracks.length) return;
  const next = (currentIndex - 1 + tracks.length) % tracks.length;
  loadTrack(next, true);
});

nextBtn.addEventListener('click', () => {
  if (!tracks.length) return;
  const next = (currentIndex + 1) % tracks.length;
  loadTrack(next, true);
});

audio.addEventListener('play', () => {
  playIcon.outerHTML = `<svg id="playIcon" viewBox="0 0 24 24" fill="currentColor">${PAUSE_ICON}</svg>`;
  renderLiveIndicator(true);
  reportNowPlaying(true);
});
audio.addEventListener('pause', () => {
  document.getElementById('playIcon').outerHTML = `<svg id="playIcon" viewBox="0 0 24 24" fill="currentColor">${PLAY_ICON}</svg>`;
  renderLiveIndicator(false);
  reportNowPlaying(false);
});
audio.addEventListener('ended', () => nextBtn.click());

function updateSeekFill() {
  const max = Number(seek.max) || 0;
  const pct = max > 0 ? (Number(seek.value) / max) * 100 : 0;
  seek.style.background = `linear-gradient(to right, var(--accent-solid) ${pct}%, var(--track-bg) ${pct}%)`;
}

audio.addEventListener('loadedmetadata', () => {
  seek.max = audio.duration || 0;
  durTime.textContent = formatTime(audio.duration);
  updateSeekFill();
});

audio.addEventListener('timeupdate', () => {
  if (seeking) return;
  seek.value = audio.currentTime;
  curTime.textContent = formatTime(audio.currentTime);
  updateSeekFill();
});

seek.addEventListener('input', () => { seeking = true; updateSeekFill(); });
seek.addEventListener('change', () => {
  audio.currentTime = Number(seek.value);
  seeking = false;
});

volume.addEventListener('input', () => { audio.volume = Number(volume.value); });

recentToggleBtn.addEventListener('click', () => {
  const isOpen = recentPanel.classList.toggle('open');
  recentToggleBtn.classList.toggle('open', isOpen);
});

playlistToggleBtn.addEventListener('click', () => {
  const isOpen = playlistPanel.classList.toggle('open');
  playlistToggleBtn.classList.toggle('open', isOpen);
});

fetch('/api/playlist')
  .then(res => res.json())
  .then(data => {
    tracks = data;
    renderPlaylist();
    updateUpNext();
  })
  .catch(() => {
    playlistEl.innerHTML = '<div class="empty">Erro ao carregar a playlist.</div>';
  });

fetch('/api/now-playing')
  .then(res => res.json())
  .then(data => renderLiveIndicator(data.playing))
  .catch(() => { });

updateSeekFill();
refreshRecent();
refreshVotes();
setInterval(refreshRecent, 5000);
