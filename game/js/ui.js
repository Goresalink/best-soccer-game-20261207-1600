// Kampung Cup — HUD and overlays: scoreboard, clock, stamina, banners,
// title screen and the full-time result sheet. Talks to the DOM only;
// the canvas game never touches these elements.

import { MATCH_SECONDS } from './config.js';

const $ = (id) => document.getElementById(id);

export const ui = {
  setScore(home, away) {
    $('homeScore').textContent = String(home);
    $('awayScore').textContent = String(away);
  },
  setClock(elapsedSeconds) {
    // 180 real seconds stand in for 90 match minutes.
    const minutes = Math.floor((elapsedSeconds / MATCH_SECONDS) * 90);
    const secs = Math.floor(((elapsedSeconds / MATCH_SECONDS) * 90 - minutes) * 60);
    $('clock').textContent = `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  },
  setHalf(half) {
    $('half').textContent = half === 1 ? '1ST' : half === 2 ? '2ND' : 'FT';
  },
  setStamina(v) {
    const fill = $('staminaFill');
    fill.style.width = `${Math.max(0, Math.min(100, v))}%`;
    fill.style.background =
      v > 50 ? 'linear-gradient(90deg,#37d67a,#ffd75e)'
      : v > 25 ? 'linear-gradient(90deg,#ffd75e,#ff9a3d)'
      : 'linear-gradient(90deg,#ff6b6b,#ff3d3d)';
  },
  setStats(shotsHome, shotsAway, possHomePct) {
    $('shots').textContent = `Tembakan ${shotsHome}-${shotsAway}`;
    $('poss').textContent = `Penguasaan ${possHomePct}%-${100 - possHomePct}%`;
  },
  setMessage(text) {
    $('msg').textContent = text;
  },
  banner(html, ms = 1600) {
    const b = $('banner');
    b.innerHTML = html;
    b.classList.remove('hidden');
    clearTimeout(this._bannerTimer);
    this._bannerTimer = setTimeout(() => b.classList.add('hidden'), ms);
  },
  hideBanner() {
    $('banner').classList.add('hidden');
    clearTimeout(this._bannerTimer);
  },
  showTitle(onStart) {
    const o = $('overlay');
    o.classList.remove('hidden');
    o.innerHTML = `
      <h1>⚽ KAMPUNG CUP</h1>
      <h2>Sepak bola jalanan 5 lawan 5 — Kampung FC vs Rimba Utd</h2>
      <div class="big">Menang 2 × 45 menit. Cetak gol lebih banyak!</div>
      <div class="keys">
        <b>WASD / Panah</b> — gerak &nbsp;•&nbsp; <b>Spasi</b> — tendang (tahan untuk tendangan keras)<br>
        <b>X</b> — oper ke teman &nbsp;•&nbsp; <b>C</b> — tekel geser &nbsp;•&nbsp; <b>Shift</b> — lari (pakai stamina)<br>
        <b>Klik mouse</b> — tendang ke arah kursor &nbsp;•&nbsp; <b>M</b> — bisu
      </div>
      <button id="startBtn">▶ &nbsp;MULAI PERTANDINGAN</button>`;
    $('startBtn').addEventListener('click', onStart);
  },
  showHalfTime(home, away, onResume) {
    const o = $('overlay');
    o.classList.remove('hidden');
    o.innerHTML = `
      <h1>⏱ BABAK PERTAMA SELESAI</h1>
      <div class="big">Kampung FC ${home} — ${away} Rimba Utd</div>
      <h2>Istirahat sebentar, ganti sisi, lanjut babak kedua!</h2>
      <button id="resumeBtn">▶ &nbsp;LANJUT BABAK KEDUA</button>`;
    $('resumeBtn').addEventListener('click', onResume);
  },
  showFullTime(result) {
    const o = $('overlay');
    o.classList.remove('hidden');
    const verdict = result.home > result.away
      ? '🏆 KAMPUNG FC MENANG!'
      : result.home < result.away
        ? '😤 RIMBA UTD MENANG — balas dendam lain kali!'
        : '🤝 SERI! Pertandingan sengit sampai akhir.';
    o.innerHTML = `
      <h1>${verdict}</h1>
      <div class="big">Kampung FC ${result.home} — ${result.away} Rimba Utd</div>
      <h2>Tembakan ${result.shotsHome}-${result.shotsAway} &nbsp;•&nbsp;
          Penguasaan ${result.possHome}%-${100 - result.possHome}% &nbsp;•&nbsp;
          Pelanggaran ${result.foulsHome}-${result.foulsAway}</h2>
      <button id="againBtn">↻ &nbsp;MAIN LAGI</button>`;
    $('againBtn').addEventListener('click', () => window.location.reload());
  },
  hideOverlay() {
    $('overlay').classList.add('hidden');
  },
};
