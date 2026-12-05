// ───── 진도 저장 (localStorage) ─────
const STORE_KEY = 'jp-study-progress'
const EMPTY = { seen: {}, seenKanji: [], learnedForms: [], wrong: [], learnedKanji: [], wrongKanji: [], lastStudy: '', studyDays: [], today: { date: '', cards: 0, quizzes: 0, xp: 0 }, xp: 0, sound: true, music: false, savedGrammar: [], seenHigh: [], seenGrammar: [], learnedGrammar: [], wrongGrammar: [], stages: {}, graduated: [], badges: [], bestCombo: 0, musicVol: 0.6, sfxVol: 1, buddy: 'mike', track: 'all', talkSeen: [], learnedTalk: [], wrongTalk: [], talkStamps: {}, learnedOno: [], wrongOno: [], review: {}, master: {}, chests: 0, mock: {}, autoSpeak: false, placed: false, openedOn: '' }

function loadProgress() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || '{}')
    // 예전 오프닝에서 효과음과 함께 저장되던 음악을 자동으로 틀지 않는다.
    const marks = saved?.fixMarks
    const fixMarks = marks && typeof marks === 'object' && !Array.isArray(marks) ? marks : {}
    return { ...EMPTY, ...saved, fixMarks, music: !!(saved?.bgmOptIn && saved.music) }
  }
  catch { return { ...EMPTY, fixMarks: {} } }
}
function todayStr(offset = 0, at = Date.now()) {
  const d = new Date(at); d.setDate(d.getDate() + offset)
  return d.toLocaleDateString('sv-SE')   // 내 기기 날짜, "2026-11-12" 모양
}
function markStudy(date = todayStr()) {
  progress.lastStudy = date
}
function saveProgress() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(progress)) } catch { /* 저장이 막힌 브라우저 */ }
}
const progress = loadProgress()
const oldTextbookDate = progress.lastStudy || ''
// 효과음 켬/끔(sound)과 한국 소리 수업 기록(rules)이 한 칸을 쓰던 것을 나눈다
if (progress.sound && typeof progress.sound === 'object') { progress.rules = { ...progress.sound, ...progress.rules }; progress.sound = true }
if (!progress.termsMig) {
  for (const id of ['e1', 'e2', 'e3', 'e4', 'e5', 'e6', 'm1', 'm2', 'm3', 'h1', 'h2', 'h3']) if (progress.stages[id] && !progress.stages[id + 's']) progress.stages[id + 's'] = progress.stages[id]
  progress.termsMig = true
}

// 오늘 한 공부 (날짜가 바뀌면 0부터)
function todayStats(date = todayStr()) {
  if (progress.today.date !== date) progress.today = { date, cards: 0, quizzes: 0, xp: 0 }
  for (const k of ['xp', 'correct', 'scenes', 'reviews', 'stages', 'grammar', 'solved']) if (progress.today[k] === undefined) progress.today[k] = 0
  return progress.today
}
function bumpToday(key) { todayStats()[key]++; saveProgress() }

// 경험치(XP): 카드 1, 정답 10, 퀴즈 끝내기 20
function creditXP(n, stats = todayStats()) {
  stats.xp += n
  progress.xp = (progress.xp || 0) + n
}
function addXP(n) {
  creditXP(n)
  saveProgress()
  updateTop()
}

// ───── 소리 (효과음 · 배경음악) ─────
// 아이폰의 기본 Web Audio는 무음 스위치를 따를 수 있다. 지원 기기에선 기존 재생 세션 설정을 사용한다.
// 효과음은 Web Audio로 겹쳐 재생하고, 배경음악은 별도 오디오 플레이어를 쓴다.

// 소리 조각(PCM) → WAV 파일. 아이폰 사파리는 재생 중 음량을 바꿀 수 없어서, 음량을 바꾸면 그 크기로 파일을 다시 만든다.
function wavURL(pcm, rate, gain = 1) {
  const len = pcm.length, buf = new ArrayBuffer(44 + len * 2), v = new DataView(buf)
  const str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)))
  str(0, 'RIFF'); v.setUint32(4, 36 + len * 2, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true)
  v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true)
  v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, len * 2, true)
  for (let k = 0; k < len; k++) v.setInt16(44 + k * 2, Math.max(-1, Math.min(1, pcm[k] * gain)) * 32767, true)
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }))
}

const SFX_NAMES = ['tap', 'paper', 'stamp', 'start', 'correct', 'incorrect', 'streak', 'streak-big', 'swoosh', 'done', 'gradeup']
const SFX_BUFFERS = new Map(), SFX_LOADING = new Map(), sfxVoices = new Set()
let sfxContext, sfxVolume, sfxEpoch = 0

function canPlaySfx() { return !window.TEST_MUTED && progress.sound && !document.hidden }

function stopSfx() {
  sfxEpoch++
  for (const source of sfxVoices) {
    source.stop()
    source.disconnect()
  }
  sfxVoices.clear()
}

function updateSfxVolume() {
  if (sfxVolume) sfxVolume.gain.value = Number.isFinite(progress.sfxVol) ? Math.max(0, Math.min(1, progress.sfxVol)) : 1
}

async function loadSfx(decoder, name) {
  const inline = window.APP_SFX?.[name]
  const bytes = inline ? Uint8Array.from(atob(inline), c => c.charCodeAt(0)).buffer : await fetch(`audio/sfx-${name}.wav`).then(r => {
    if (!r.ok) throw new Error('효과음 파일 없음')
    return r.arrayBuffer()
  })
  const buffer = await decoder.decodeAudioData(bytes)
  SFX_BUFFERS.set(name, buffer)
  return buffer
}

// 재생 장치를 열기 전에 WAV를 풀어 둔다. 미리보기에서는 효과음 장치와 파일을 모두 건너뛴다.
function preloadSfx() {
  if (window.TEST_MUTED) return
  const Decoder = window.OfflineAudioContext || window.webkitOfflineAudioContext
  if (!Decoder) return
  try {
    const decoder = new Decoder(1, 1, 22050)
    for (const name of SFX_NAMES) SFX_LOADING.set(name, loadSfx(decoder, name).catch(() => undefined))
  } catch { /* 소리를 지원하지 않는 기기 */ }
}
preloadSfx()

function resumeSfx() {
  if (!canPlaySfx()) return
  try {
    if (!sfxContext) {
      const Context = window.AudioContext || window.webkitAudioContext
      if (!Context) return
      sfxContext = new Context({ latencyHint: 'interactive' })
      sfxVolume = sfxContext.createGain()
      updateSfxVolume()
      sfxVolume.connect(sfxContext.destination)
    }
    if (sfxContext.state !== 'running') return sfxContext.resume().catch(() => {})
  } catch { /* 다음 입력에서 다시 시도 */ }
}

function playSfx(name, rate = 1) {
  if (!canPlaySfx()) return
  const resumed = resumeSfx(), epoch = sfxEpoch
  if (!sfxVolume) return
  const start = buffer => {
    if (!buffer || !canPlaySfx() || epoch !== sfxEpoch || sfxContext.state !== 'running') return
    const source = sfxContext.createBufferSource()
    source.buffer = buffer
    source.playbackRate.value = rate
    source.connect(sfxVolume)
    source.onended = () => { if (sfxVoices.delete(source)) source.disconnect() }
    try { source.start(); sfxVoices.add(source) } catch { source.disconnect() }
  }
  const buffer = SFX_BUFFERS.get(name)
  if (buffer && sfxContext.state === 'running') start(buffer)
  else {
    const at = performance.now()
    Promise.all([resumed, buffer || SFX_LOADING.get(name)]).then(([, ready]) => {
      if (performance.now() - at <= 120) start(ready)
    })
  }
}
const SFX = Object.fromEntries(SFX_NAMES.map(name => [name, () => playSfx(name)]))

function playAnswerSfx(ok, streak) {
  const special = ok && streakSound(streak)
  if (special === 'streak') playSfx(special, correctRate(streak))
  else if (special) SFX[special]()
  else if (ok) playSfx('correct', correctRate(streak))
  else SFX.incorrect()
}
// 연속으로 맞힐수록 정답 소리가 5음계로 한 칸씩 올라간다 (6연속에서 한 옥타브, 그 뒤는 그대로)
function correctRate(streak) {
  const step = [0, 2, 4, 7, 9, 12][Math.min(Math.max(streak || 1, 1), 6) - 1]
  return Math.pow(2, step / 12)
}

function streakSound(streak) {
  return streak > 0 && streak % 10 === 0 ? 'streak-big' : streak === 3 || streak === 5 ? 'streak' : ''
}

// 배경음악은 설정에서 켜는 선택 사항이다. 예전 저장 번호는 그대로 읽는다.
// 곡을 받으면 처음에는 mp3를 그대로 틀고, 다 풀리면 음량을 곱한 WAV로 바꾼다.
// 푸는 일(OfflineAudioContext)은 소리를 내지 않으므로 무음 모드와 상관없다.
const TRACKS = {
  11: { file: 'audio/bgm-drifting-piano.mp3', name: '흐르는 피아노' },
  12: { file: 'audio/bgm-good-times.mp3', name: '좋은 시간' },
  13: { file: 'audio/bgm-break-time.mp3', name: '쉬는 시간' },
}
// 한 파일로 묶은 페이지(claude.ai 링크)에는 첫 곡만 들어 있다
const TRACK_LIST = window.APP_AUDIO ? [13] : [13, 11, 12]
const CAN_VOL = (() => { try { const a = new Audio(); a.volume = 0.5; return Math.abs(a.volume - 0.5) < 0.01 } catch { return false } })()
const needWav = () => !CAN_VOL && (progress.musicVol ?? 1) !== 1
let bgm = null, bgmURL = null, bgmRawURL = null, bgmPCM = null, bgmRate = 22050
let trackNow = -1, trackLoading = 0, bgmBuiltVol = null, bgmResumeAt = null
// progress.track: 'all' = 모든 곡 차례로(섞어서), 숫자 = 그 곡만 반복
function trackMode() { const t = progress.track ?? 'all'; return t === 'all' || !TRACK_LIST.includes(Number(t)) ? 'all' : Number(t) }
let shuffleOrder = [], bgmPlayAfter = false, bgmHush = ''
function nextTrackIndex() {
  const m = trackMode()
  if (m !== 'all') return m
  if (trackNow < 0) return TRACK_LIST[0]
  if (!shuffleOrder.length) shuffleOrder = shuffle(TRACK_LIST.filter(i => i !== trackNow))
  return shuffleOrder.shift() ?? TRACK_LIST[0]
}
// 곡 하나를 받아 준비한다 (play: 준비되면 이어서 틀지)
function loadTrack(i, play, again) {
  const job = ++trackLoading
  if (bgm) { bgm.pause(); bgm.onloadedmetadata = null; bgm.loop = false }
  if (bgmURL && bgmURL !== bgmRawURL) URL.revokeObjectURL(bgmURL)
  if (bgmRawURL) URL.revokeObjectURL(bgmRawURL)
  bgmRawURL = bgmURL = bgmPCM = bgmBuiltVol = bgmResumeAt = null
  trackNow = i; bgmPlayAfter = play
  updateNowPlaying()
  const ready = blob => {
    if (job !== trackLoading) return
    bgmRawURL = URL.createObjectURL(blob)
    rebuildBgm()
    if (!CAN_VOL) blob.arrayBuffer().then(b => decodeBgm(b, job)).catch(() => {})
  }
  if (window.APP_AUDIO) {
    try {
      const bin = atob(window.APP_AUDIO.split(',')[1]), bytes = new Uint8Array(bin.length)
      for (let k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k)
      ready(new Blob([bytes], { type: 'audio/mpeg' }))
    } catch { /* 음악 없이 */ }
    return
  }
  fetch(TRACKS[i].file).then(r => { if (!r.ok) throw 0; return r.blob() }).then(ready).catch(() => {
    if (job !== trackLoading) return
    const next = trackMode() === 'all' && !again && nextTrackIndex()
    if (next && next !== i && bgmPlayAfter && progress.music) loadTrack(next, true, true)
    else { trackNow = -1; updateNowPlaying() }
  })
}
async function decodeBgm(arrayBuf, job) {
  try {
    const AC = window.OfflineAudioContext || window.webkitOfflineAudioContext
    if (!AC) return
    const ctx = new AC(1, 1, 32000)
    const audio = await new Promise((res, rej) => { const p = ctx.decodeAudioData(arrayBuf, res, rej); if (p && p.then) p.then(res, rej) })
    if (job !== trackLoading) return
    const n = audio.length, ch = audio.numberOfChannels, mono = new Float32Array(n)
    for (let c = 0; c < ch; c++) { const d = audio.getChannelData(c); for (let i = 0; i < n; i++) mono[i] += d[i] / ch }
    bgmPCM = mono; bgmRate = audio.sampleRate
    rebuildBgm()
  } catch { /* 음량을 조절할 수 없으면 원래 크기에서만 튼다 */ }
}
// 음량에 맞는 음악 파일로 바꾸고, 듣던 곳에서 이어서 튼다
function rebuildBgm() {
  const vol = progress.musicVol ?? 1
  if (CAN_VOL && bgm) bgm.volume = vol
  if (!bgmRawURL) return
  const scaled = needWav()
  if (scaled && !bgmPCM) { if (bgm) bgm.pause(); return }
  const previous = bgmURL
  if (scaled && bgmBuiltVol !== vol) {
    bgmURL = wavURL(bgmPCM, bgmRate, vol)
    bgmBuiltVol = vol
  } else if (!scaled) { bgmURL = bgmRawURL; bgmBuiltVol = null }
  if (bgm && bgm.src !== bgmURL) {
    const at = bgmResumeAt ?? (previous && bgm.src === previous ? bgm.currentTime : 0)
    const url = bgmURL
    bgmResumeAt = at
    bgm.onloadedmetadata = () => {
      if (bgm.src !== url) return
      bgm.onloadedmetadata = null; bgmResumeAt = null
      if (at) { try { bgm.currentTime = at % (bgm.duration || 1e9) } catch { /* 처음부터 */ } }
    }
    bgm.src = url
    bgm.loop = trackMode() !== 'all'
    if (bgmPlayAfter && progress.music && !document.hidden) bgm.play().catch(() => {})
  }
  if (previous && previous !== bgmURL && previous !== bgmRawURL) URL.revokeObjectURL(previous)
}
// 곡이 끝나면: 한 곡 반복이면 처음부터, 아니면 다음 곡
function onTrackEnd() {
  if (!progress.music || document.hidden || !bgm.ended || !bgmURL || bgm.src !== bgmURL || trackMode() !== 'all') return
  loadTrack(nextTrackIndex(), true)
}
// 같은 오디오 플레이어를 계속 쓴다 (아이폰은 한 번 화면을 눌러 튼 플레이어만 나중에 저절로 틀 수 있다)
function playBgm() {
  if (!progress.music || document.hidden) return
  try {
    if (!bgm) {
      bgm = new Audio(); bgm.setAttribute('playsinline', ''); if (CAN_VOL) bgm.volume = progress.musicVol ?? 1
      bgm.addEventListener('ended', onTrackEnd)
    }
    // 기다리는 동안 소리 없는 짧은 파일을 틀어 둔다 (아이폰은 화면을 누른 순간에 한 번 틀어야 나중에 저절로 틀 수 있다)
    if (trackNow < 0) loadTrack(nextTrackIndex(), true)
    if (!bgmURL) {
      bgmPlayAfter = true
      if (!bgmHush) bgmHush = wavURL(new Float32Array(2205), 22050, 1)
      if (bgm.src !== bgmHush) { bgm.src = bgmHush; bgm.play().catch(() => {}) }
      return
    }
    bgmPlayAfter = true
    if (bgm.src !== bgmURL) rebuildBgm()
    else if (!needWav() || bgmPCM) { bgm.loop = trackMode() !== 'all'; bgm.play().catch(() => {}) }
  } catch { /* 소리를 낼 수 없는 기기 */ }
}
// 곡 고르기 / 다음 곡
function chooseTrack(mode) {
  progress.track = mode; saveProgress()
  shuffleOrder = []
  const i = mode === 'all' ? nextTrackIndex() : Number(mode)
  if (i === trackNow && bgm) { bgm.loop = !!bgmURL && bgm.src === bgmURL && mode !== 'all'; if (progress.music) playBgm(); return }
  loadTrack(i, progress.music && !!bgm)
  if (progress.music && !bgm) playBgm()
}
function skipTrack() {
  if (trackMode() !== 'all') { progress.track = 'all'; saveProgress() }
  loadTrack(nextTrackIndex(), progress.music)
  if (progress.music && !bgm) playBgm()
}
function updateNowPlaying() {
  const el = document.getElementById('nowplaying')
  if (el) {
    el.parentElement.hidden = trackNow < 0
    el.textContent = trackNow >= 0 ? TRACKS[trackNow].name : ''
  }
  const sel = document.getElementById('tracksel')
  if (sel) sel.value = String(trackMode())
}
// 첫 곡은 미리 받아 둔다 (화면을 누르면 바로 나오게)
if (progress.music) loadTrack(nextTrackIndex(), false)
function stopBgm() { bgmPlayAfter = false; if (bgm) bgm.pause() }

// 아이폰은 사용자가 화면을 누를 때만 소리를 시작할 수 있어서, 누를 때마다 배경음악이 꺼져 있으면 다시 켠다
function startAudio() {
  if (document.documentElement.classList.contains('opening')) return
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback' } catch { /* 지원 안 함 */ }
  resumeSfx()
  if (progress.music && (!bgm || bgm.paused) && !document.hidden) playBgm()
}
for (const ev of ['touchend', 'click', 'keydown']) document.addEventListener(ev, startAudio, true)
// 다른 앱으로 가면 배경음악을 멈추고, 돌아오면 다시 튼다
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { stopSfx(); stopBgm() }
  else if (progress.music && bgm) playBgm()
})

// 벚꽃잎·별 터뜨리기
const PETAL_COLORS = ['#ff8fb1', '#ffb3c8', '#ffc23c', '#35a7ff', '#4cc27a', '#ff6b95']
function confetti(x, y, n = 28) {
  return   // 색종이는 쓰지 않는다
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const box = document.createElement('div')
  box.className = 'confetti'
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, d = 80 + Math.random() * 180
    const p = document.createElement('i')
    p.style.cssText = `--x:${x}px;--y:${y}px;--s:${6 + Math.random() * 8}px;--c:${PETAL_COLORS[i % PETAL_COLORS.length]};--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d - 60}px;--rot:${Math.random() * 540 - 270}deg;animation-delay:${Math.random() * 80}ms`
    box.appendChild(p)
  }
  document.body.appendChild(box)
  setTimeout(() => box.remove(), 1400)
}
function centerOf(el) {
  const r = el.getBoundingClientRect()
  return [r.left + r.width / 2, r.top + r.height / 2]
}
const WEEK_GOAL = 5
function studyDate(at = Date.now()) { return new Date(at + 9 * 60 * 60 * 1000).toISOString().slice(0, 10) }
function shiftStudyDate(date, days) { return new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10) }
function studyWeek(date = studyDate()) {
  const weekday = (new Date(date).getUTCDay() + 6) % 7
  return { monday: shiftStudyDate(date, -weekday), remaining: 6 - weekday }
}
function weekStudyCount(monday = studyWeek().monday) {
  const goal = progress.weekGoal
  return goal?.week === monday ? goal.days?.length || 0 : 0
}
function completedStudyWeeks() { return progress.weekGoal?.met?.length || 0 }
function markStudyCompletion(date = studyDate()) {
  const { monday } = studyWeek(date)
  const goal = progress.weekGoal ||= { week: monday, days: [], met: [] }
  if (goal.week !== monday) { goal.week = monday; goal.days = [] }
  if (!goal.days.includes(date)) goal.days.push(date)
  if (goal.days.length >= WEEK_GOAL && !goal.met.includes(monday)) goal.met.push(monday)
  if (!progress.studyDays.includes(date)) {
    progress.studyDays = [...progress.studyDays, date].sort().slice(-90)
    state.stampedNow = true
  }
}
function weekStudyHTML() {
  const date = studyDate(), { monday, remaining } = studyWeek(date)
  const days = weekStudyCount(monday)
  const todayLeft = Number(progress.weekGoal?.week !== monday || !progress.weekGoal.days?.includes(date))
  const fixed = Object.values(progress.hist || {}).filter(mark => mark.f && mark.on >= monday && mark.on <= date).length
  const week = days <= WEEK_GOAL && days + remaining + todayLeft >= WEEK_GOAL ? `이번 주 ${days}/${WEEK_GOAL}일 · 2일은 쉬어도 돼요` : `이번 주 ${days}일 공부했어요`
  return `<div class="home-week"><p>${week}</p><p>${fixed ? `이번 주 고친 읽기 <b>${fixed}개</b>` : '틀린 문제가 쪽지 시험에 나오면 여기서 고쳐요'}</p></div>`
}
function monthDays() { const m = studyDate().slice(0, 7); return progress.studyDays.filter(d => d.startsWith(m)).sort() }
// 마지막으로 공부한 날부터 며칠 지났는지 (오늘 했으면 0)
function daysAway() {
  const last = progress.lastStudy || progress.studyDays.slice().sort().pop()
  return last ? Math.round((Date.parse(todayStr()) - Date.parse(last)) / 86400000) : 0
}

// 학습 지속 기록은 내보내기 대상인 진도와 분리해 이 기기에만 둔다.
const STUDY_STATS_KEY = 'jp-study-local-stats'
const SHOW_STUDY_STATS = new URLSearchParams(location.search).get('stats') === '1'
const studyStatsLog = (() => {
  try {
    const saved = JSON.parse(localStorage.getItem(STUDY_STATS_KEY) || '{}')
    if (typeof saved?.startedOn === 'string' && Array.isArray(saved.days)) return saved
  } catch { /* 저장된 기록을 읽을 수 없으면 새로 센다 */ }
  return { startedOn: studyDate(), days: [] }
})()
function recordStudyStats(due, completed = false, reviewed = 0) {
  const date = studyDate(), version = typeof VERSION === 'string' ? VERSION : '미표시'
  const earliest = shiftStudyDate(date, -119)
  const previous = studyStatsLog.days.length
  studyStatsLog.days = studyStatsLog.days.filter(day => day.date >= earliest && day.date <= date)
  let changed = previous !== studyStatsLog.days.length
  let day = studyStatsLog.days.find(row => row.date === date && row.version === version)
  if (!day) {
    day = { date, version, studied: false, lessons: 0, reviewDue: 0, reviewFinished: 0 }
    studyStatsLog.days.push(day)
    changed = true
  }
  if (completed) {
    day.studied = true
    if (!reviewed) day.lessons++
    day.reviewFinished += reviewed
    changed = true
  }
  const available = due + day.reviewFinished
  if (available > day.reviewDue) { day.reviewDue = available; changed = true }
  if (changed) { try { localStorage.setItem(STUDY_STATS_KEY, JSON.stringify(studyStatsLog)) } catch { /* 저장이 막힌 브라우저 */ } }
}
function studyStatsHTML() {
  const start = studyWeek(studyStatsLog.startedOn).monday
  const before = shiftStudyDate(start, -28), after = shiftStudyDate(start, 28)
  const weeks = new Map()
  for (const day of studyStatsLog.days) {
    const { monday } = studyWeek(day.date)
    const version = /^v\d+$/.test(day.version) ? day.version : '미표시'
    const key = `${monday}:${version}`
    if (!weeks.has(key)) weeks.set(key, { monday, version, studied: 0, lessons: 0, due: 0, finished: 0 })
    const week = weeks.get(key)
    week.studied += Number(day.studied)
    week.lessons += day.lessons
    week.due += day.reviewDue
    week.finished += day.reviewFinished
  }
  const rows = [...weeks.values()].sort((a, b) => b.monday.localeCompare(a.monday) || b.version.localeCompare(a.version, 'ko', { numeric: true }))
  const previous = rows.some(week => week.monday >= before && week.monday < start)
  return `<section class="panel study-stats"><h2 class="hd">이 기기의 학습 기록</h2>
    <p>기록 시작 주를 기준으로 앞뒤 4주를 비교해요.${previous ? '' : ' 이전 4주의 기록은 없어요.'}</p>
    <div class="study-stats-table"><table><thead><tr><th scope="col">주 시작</th><th scope="col">버전</th><th scope="col">비교</th><th scope="col">공부한 날</th><th scope="col">끝낸 수업</th><th scope="col">쪽지 시험 완료</th></tr></thead><tbody>
    ${rows.map(week => `<tr><th scope="row">${week.monday}</th><td>${week.version}</td><td>${week.monday >= before && week.monday < start ? '이전' : week.monday >= start && week.monday < after ? '이후' : '—'}</td><td>${week.studied}일</td><td>${week.lessons}회</td><td>${week.due ? `${week.finished}/${week.due}문제 · ${Math.round(week.finished / week.due * 100)}%` : '볼 문제 없음'}</td></tr>`).join('')}
    </tbody></table></div></section>`
}

// 오늘의 한자: 날마다 하나씩, 1학년 교과서 순서부터 차례로
const KANJI_ORDER = [...GRADE1_ORDER, ...Object.keys(KANJI).filter(c => KANJI[c].grade > 1).sort((a, b) => KANJI[a].grade - KANJI[b].grade)]
function dailyKanji() {
  const d = Math.round((Date.parse(todayStr()) - Date.parse('2026-11-12')) / 86400000)
  const list = KANJI_ORDER.filter(c => isOpen('kanji', KANJI[c].grade))
  const n = list.length
  return list[((d % n) + n) % n]
}

// 그림: 앱에서는 images/ 파일, 한 파일로 묶은 페이지에서는 미리 넣어 둔 데이터
const IMAGES = window.APP_IMAGES || {
  home: 'images/home.webp', kanji: 'images/kanji.webp', quiz: 'images/quiz.webp',
  'home-summer': 'images/home-summer.webp',
  'home-autumn': 'images/home-autumn.webp',
  'home-winter': 'images/home-winter.webp',
  mascot: 'images/mascot.webp', think: 'images/mascot-think.webp', cheer: 'images/mascot-cheer.webp',
  sad: 'images/mascot-sad.webp', party: 'images/mascot-party.webp',
  'op-board': 'images/op-board.webp',
  'op-title': 'images/op-title.webp',
  'op-neko': 'images/op-neko.webp',
  'op-mike': 'images/op-mike.webp',
}
// 고양이 친구들 (묶은 페이지에서는 APP_IMAGES에 이미 들어 있다)
for (const id of ['kuro', 'shiro', 'mikan', 'moka', 'hachi', 'gin', 'tora', 'maru', 'sabi', 'mofu']) {
  IMAGES['cat-' + id] = IMAGES['cat-' + id] || `images/cat-${id}.webp`
  for (const m of ['think', 'cheer', 'sad', 'party']) IMAGES[`cat-${id}-${m}`] = IMAGES[`cat-${id}-${m}`] || `images/cat-${id}-${m}.webp`
}
// 중학교·고등학교 교복 (미케 포함 11마리)
for (const id of ['mike', 'kuro', 'shiro', 'mikan', 'moka', 'hachi', 'gin', 'tora', 'maru', 'sabi', 'mofu'])
  for (const o of ['mid', 'high']) for (const m of ['', '-think', '-cheer', '-sad', '-party']) IMAGES[`cat-${id}-${o}${m}`] = IMAGES[`cat-${id}-${o}${m}`] || `images/cat-${id}-${o}${m}.webp`
// 미케 그림 (포즈가 없으면 기본 모습)
// 교복 표정 (기본 모습은 cat-이름-학교)
const uniFace = (id, o, mood) => IMAGES[`cat-${id}-${o}-${mood}`] || IMAGES[`cat-${id}-${o}`]
// 학년에 맞는 옷을 입은 고양이 그림
function catFace(c, mood) {
  const o = outfit()
  return o !== 'elem' && IMAGES[`cat-${c.id}-${o}`] ? uniFace(c.id, o, mood) : c.id === 'mike' ? (IMAGES[mood] || IMAGES.mascot) : (IMAGES[`cat-${c.id}-${mood}`] || catImage(c))
}
// 단짝을 뺀 친구 가운데 먼저 사귄 n마리 (같은 반 친구)
function mascot(mood = 'mascot', cls = 'mascot') {
  // 단짝이 미케가 아니면 그 고양이가 나온다 (표정: think 생각, cheer 정답, sad 응원, party 축하)
  const b = typeof buddy === 'function' ? buddy() : { id: 'mike', name: '미케' }
  const o = typeof outfit === 'function' ? outfit() : 'elem'
  const src = o !== 'elem' && IMAGES[`cat-${b.id}-${o}`] ? uniFace(b.id, o, mood)
    : b.id === 'mike' ? (IMAGES[mood] || IMAGES.mascot) : (IMAGES[`cat-${b.id}-${mood}`] || catImage(b))
  return src ? `<img class="${cls}${o !== 'elem' ? ' uni' : ''}" src="${src}" alt="${b.name}" width="320" height="320">` : ''
}
const pickOne = list => list[Math.floor(Math.random() * list.length)]

// ───── 공통 ─────
const app = document.getElementById('app')
const state = { view: 'home', cardType: 'verb', cardIdx: { verb: 0, adj: 0, noun: 0, high: 0, ono: 0, num: 0 }, verb: 0, kanji: null, quiz: null, grade: 1, conjMode: 'one', conjGroup: 0, quizMode: 'verb', quizGrade: 0, grammarLevel: 'N5', grammarOpen: null, quizLevel: 'N5', quizTab: 'quest', stage: null, verbQuizLevel: 'all', talkScene: null, talkQuiz: 'all', showCasual: false, onoQuiz: 'all', numQuiz: 'all', mockLevel: 'N5' }

// ───── 퀘스트 진행 ─────
function stageStars(id) { return progress.stages[id] || 0 }
function stageUnlocked(i) { return i === 0 || stageStars(STAGES[i - 1].id) > 0 }
// 지금 도전할 스테이지: 열려 있고 아직 못 깬 첫 스테이지 (다 깼으면 마지막)
function currentStageIndex() {
  const i = STAGES.findIndex((s, k) => stageUnlocked(k) && !stageStars(s.id))
  return i < 0 ? STAGES.length - 1 : i
}
function schoolOf(id) { return SCHOOLS.find(s => s.id === id) }

function textbookEntry(key) {
  return progress.book?.[key] || (progress.learnedKanji.includes(key) ? { d: oldTextbookDate } : null)
}
function textbookDue(date = todayStr()) {
  return TEXTBOOK_KEYS.filter(key => {
    const entry = textbookEntry(key)
    return entry?.d && !entry.on && entry.d < date
  })
}
function textbookQuestions(lesson) {
  const keys = TEXTBOOK[lesson].keys
  return shuffle(keys.filter(key => !textbookEntry(key)?.on)).concat(shuffle(keys.filter(key => textbookEntry(key)?.on))).map(questionFromKey)
}
function textbookFinalOpen() {
  return stageCleared('e1') || TEXTBOOK_KEYS.filter(textbookEntry).length >= TEXTBOOK_PASS
}
function recordTextbookAnswer(qz, key, date) {
  qz.bookUndo = null
  if (!TEXTBOOK_KEYS.includes(key)) return
  const saved = progress.book?.[key], before = textbookEntry(key)
  if (saved?.on || (saved && saved.d >= date)) return
  const after = { d: before?.d || date }
  if (before?.d && before.d < date) after.on = date
  const change = after.on ? 'sure' : before ? '' : 'faint'
  qz.bookUndo = { key, saved, after, change, wasLearned: progress.learnedKanji.includes(key) }
  ;(progress.book || (progress.book = {}))[key] = after
  if (change) (qz.bookChanges || (qz.bookChanges = {}))[key] = change
}
function toggleTextbookAnswer(qz, unsure) {
  if (!qz.bookUndo) return
  const { key, saved, after, change, wasLearned } = qz.bookUndo
  if (unsure) {
    if (saved) progress.book[key] = saved
    else delete progress.book[key]
    if (!wasLearned) progress.learnedKanji = progress.learnedKanji.filter(k => k !== key)
    if (change) delete qz.bookChanges[key]
  } else {
    progress.book[key] = after
    if (!wasLearned && !progress.learnedKanji.includes(key)) progress.learnedKanji.push(key)
    if (change) qz.bookChanges[key] = change
  }
}

function newQuiz() {
  // 잠긴 학년·수준·급수를 골라 두었으면 '전체'로
  if (state.quizGrade && !isOpen('kanji', state.quizGrade)) state.quizGrade = 0
  if (state.verbQuizLevel !== 'all' && !isOpen('verb', state.verbQuizLevel)) state.verbQuizLevel = 'all'
  if (LEVELS.includes(state.quizLevel) && !isOpen('grammar', state.quizLevel)) state.quizLevel = 'all'
  const wrong = { kanji: progress.wrongKanji, verb: progress.wrong, grammar: progress.wrongGrammar }
  const list = state.quizMode === 'sound' ? buildSound()
    : state.quizMode === 'stage' ? stageList(STAGES.find(s => s.id === state.stage), wrong)
    : state.quizMode === 'lesson' ? textbookQuestions(state.textbookLesson)
    : state.quizMode === 'bookreview' ? textbookDue().slice(0, 10).map(questionFromKey)
    : state.quizMode === 'kanji' ? buildKanjiQuiz(state.quizGrade, progress.wrongKanji)
    : state.quizMode === 'review' ? dueQuestions(10)
    : state.quizMode === 'mini' ? buildMini(wrong)
    : state.quizMode === 'hansori' ? (state.hsPhase === 'run' ? buildHansori(state.hsId) : [])
    : state.quizMode === 'friend' ? buildFriendQuiz(progress.wrongKanji)
    : state.quizMode === 'fix' ? buildFixQuiz()
    : state.quizMode === 'place' ? buildPlacement()
    : state.quizMode === 'mock' ? buildMock(state.mockLevel)
    : state.quizMode === 'num' ? buildNumQuiz(state.numQuiz || 'all', progress.wrongKanji)
    : state.quizMode === 'ono' ? buildOnoQuiz(state.onoQuiz || 'all', progress.wrongOno)
    : state.quizMode === 'talk' ? buildTalkQuiz(state.talkQuiz || 'all', progress.wrongTalk)
    : state.quizMode === 'grammar' ? buildGrammarQuiz(state.quizLevel, progress.savedGrammar, progress.wrongGrammar)
    : buildVerbQuiz(progress.wrong, state.verbQuizLevel)
  state.quiz = { list, i: 0, picked: null, right: 0, missed: [], combo: 0, best: 0, xp: 0, built: [], fixedSure: 0, qStart: Date.now() }
}
function stageList(st, wrong) {
  const filled = st.id === 'e1' ? TEXTBOOK_KEYS.filter(textbookEntry) : []
  const list = filled.length < TEXTBOOK_PASS ? buildStageQuiz(st, wrong) : shuffle(st.parts.flatMap(part => part.t === 'kanji'
    ? shuffle(filled).slice(0, part.n).map(questionFromKey)
    : partQuestions(part, wrong)))
  return st.boss ? list : orderStage(list, (progress.tries || {})[st.id] || 0)
}
// 2분 수업: 쪽지 시험 2문제 + 지금 학기 문제로 5문제. 마지막은 맞혀 본 적 있는 문제로 (끝이 좋으면 기억도 좋게 남는다)
// 복학(오래 쉬고 돌아옴)이면 쪽지 시험은 1문제, 학기 문제는 바로 앞 학기에서 쉽게
function buildMini(wrong) {
  const seen = new Set(), out = []
  const add = q => { if (q && !seen.has(q.key) && out.length < 5) { seen.add(q.key); out.push(q) } }
  dueQuestions(state.miniBack ? 1 : 2).forEach(add)
  const idx = currentStageIndex(), st = state.miniBack && idx > 0 ? STAGES[idx - 1] : STAGES[idx]
  buildStageQuiz(st, wrong).forEach(add)
  const ms = progress.master || {}
  const easy = out.findIndex((q, i) => i < out.length - 1 && (ms[masterItem(q.key)] || 0) >= 1)
  if (easy >= 0) out.push(out.splice(easy, 1)[0])
  return out
}

// lucide 아이콘 (16px, 선 1.5)
const ICONS = {
  left: 'm15 18-6-6 6-6', right: 'm9 18 6-6-6-6',
  lock: 'M5 11h14v10H5z M8 11V7a4 4 0 0 1 8 0v4',
}
function icon(name) {
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`
}
function schoolSoundIcon(kind) {
  const music = kind === 'music'
  const marks = music ? '<path class="school-icon-off" d="M3 3l18 18"/>'
    : '<path class="school-icon-on" d="M15.5 9a4.25 4.25 0 0 1 0 6m3-9a8.5 8.5 0 0 1 0 12"/><path class="school-icon-off" d="m16 9 5 6m0-6-5 6"/>'
  return `<svg class="school-icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#school-icon-${music ? 'music' : 'sound'}"/>${marks}</svg>`
}

// ruby 짝 → 한 줄 HTML (표, 보기, 예문용)
function rubyHTML(pairs) {
  return pairs.map(([text, reading]) => reading ? `<ruby>${text}<rt>${reading}</rt></ruby>` : text).join('')
}

// ruby 짝 → 연습장 칸 (글자 하나에 칸 하나, 후리가나는 칸 위)
function masuRow(pairs, { clickable = false, size = '' } = {}) {
  const groups = pairs.map(([text, reading]) => {
    const cells = [...text].map(ch => `<span class="masu${reading ? '' : ' kana'}">${ch}</span>`).join('')
    // 설명이 있는 한자(초등 1026자)가 들어 있을 때만 누를 수 있다
    const tap = clickable && reading && [...text].some(ch => KANJI[ch])
    const on = tap && state.kanji === text ? ' on' : ''
    const attrs = tap ? ` data-kanji="${text}" role="button" tabindex="0" aria-label="${text} 자세히"` : ''
    return `<span class="masu-group${tap ? ' kj' : ''}${on}"${attrs}><span class="furi">${reading || ''}</span><span class="cells">${cells}</span></span>`
  }).join('')
  return `<div class="masu-row ${size}" lang="ja">${groups}</div>`
}

// 빨간 펜 동그라미 (정답 표시)
function maruSVG() {
  return `<svg class="maru" viewBox="10 5 104 50" preserveAspectRatio="none" aria-hidden="true">
    <path d="M14 34 C10 14 46 5 72 7 C100 9 116 21 111 36 C106 52 66 57 40 52 C22 49 9 40 17 26" pathLength="1"/></svg>`
}

function slashSVG() {
  return '<svg class="answer-slash" viewBox="0 0 18 18" aria-hidden="true"><path d="M3 15 15 3" pathLength="1"/></svg>'
}

function answerLabel(html, correct, extraClass = '') {
  return `<span class="answer-label${extraClass}">${html}${correct ? maruSVG() : ''}</span>`
}

// 하나마루(花丸): 다 맞혔을 때 선생님이 그려 주는 꽃 동그라미
function hanamaruSVG() {
  const c = 50, R = 24, petals = 9, sx = 1.06
  let spiral = ''
  const steps = 140, turns = 2.3
  for (let s = 0; s <= steps; s++) {
    const t = s / steps
    const a = -Math.PI / 2 + t * turns * 2 * Math.PI
    const r = R * (0.1 + 0.9 * t)
    spiral += `${s ? 'L' : 'M'}${(c + r * Math.cos(a) * sx).toFixed(1)} ${(c + r * Math.sin(a)).toFixed(1)}`
  }
  const Ro = R + 4, bump = 14
  let ring = ''
  for (let i = 0; i <= petals; i++) {
    const a = -Math.PI / 2 + i * 2 * Math.PI / petals
    const x = (c + Ro * Math.cos(a) * sx).toFixed(1), y = (c + Ro * Math.sin(a)).toFixed(1)
    if (i === 0) { ring += `M${x} ${y}`; continue }
    const m = a - Math.PI / petals
    ring += `Q${(c + (Ro + bump) * Math.cos(m) * sx).toFixed(1)} ${(c + (Ro + bump) * Math.sin(m)).toFixed(1)} ${x} ${y}`
  }
  return `<svg class="hanamaru" viewBox="0 0 100 100" role="img" aria-label="하나마루">
    <path class="spiral" d="${spiral}" pathLength="1"/><path class="ring" d="${ring}" pathLength="1"/></svg>`
}

// 퀴즈를 풀고 있는 중인지 (나갈 때 물어본다)
function quizBusy() {
  const qz = state.quiz
  return state.view === 'quiz' && qz && (qz.i > 0 || qz.picked !== null || qz.built.length > 0) && qz.i < qz.list.length && (SPECIAL.includes(state.quizMode) || state.quizTab === 'free')
}
const SPECIAL = ['stage', 'review', 'mock', 'fix', 'place', 'mini', 'sound', 'friend', 'hansori', 'lesson', 'bookreview']
function showingQuest() { return state.view === 'quiz' && state.quizTab === 'quest' && !SPECIAL.includes(state.quizMode) }
function confirmQuizExit() {
  return confirm(`여기서 그만둘까요?\n${state.quizMode === 'place' ? '편입 시험은 끝까지 풀어야 기록돼요' : '지금까지 푼 문제는 기록돼요'}`)
}
// 자습실에서 여는 수업: 돌아갈 곳을 기록에 적어 둔다
function enterSub() {
  const h = history.state, again = h && h.sub
  state.subAt = { v: 'quiz', sub: 1, from: again ? h.from : state.view }
  history[again ? 'replaceState' : 'pushState'](state.subAt, '')
}
// 같은 화면 안에서 펼친 것(한자 상세, 문법 설명)도 뒤로 가기로 닫히게 기록을 쌓는다
function closePane() { if (history.state && history.state.pane) { state.skipPop = true; history.back() } }
// 다른 화면의 「문제」 단추로 여는 자유 연습: ‹와 뒤로 가기로 그 화면에 돌아온다
function openFree() { state.quizTab = 'free'; go('quiz'); if (state.view === 'quiz') history.replaceState({ v: 'quiz', free: 1 }, '') }
function openPane() {
  if (history.state && history.state.pane) return
  history.pushState({ v: state.view, pane: 1 }, '')
}
const overlayHistory = new WeakMap()
const STUDY = { study: '', sori: '발음 공식', cards: '단어·한자', conj: '단어·한자', kanji: '단어·한자', grammar: '문법', talk: '회화' }
function go(view, fromHistory) {
  if (view !== state.view && quizBusy() && !confirmQuizExit()) {
    if (fromHistory) history.pushState(state.subAt || { v: 'quiz', ...(view === 'book' ? { bookQuiz: true } : state.quizTab === 'free' ? { free: 1 } : {}) }, '')
    return
  }
  if (!fromHistory && view !== state.view) history[history.state && (history.state.sub || history.state.pane || history.state.free) ? 'replaceState' : 'pushState']({ v: view }, '')
  if (view !== state.view) state.grammarOpen = null
  state.view = view
  state.subAt = null
  if (STUDY[view] && progress.lastSubject !== view) { progress.lastSubject = view; saveProgress() }
  state.kanji = null
  if (view === 'quiz') {
    // 메뉴로 퀴즈에 오면 퀘스트 지도부터 (스테이지 중이었으면 그만둠)
    if (SPECIAL.includes(state.quizMode)) { state.quizMode = 'verb'; state.quizTab = 'quest' }
    newQuiz()
  }
  if (view === 'talk' && !fromHistory) state.talkScene = null
  render()
  if (view !== 'book') window.scrollTo(0, 0)
  // 뒤로 갈 때 브라우저가 돌려 놓은 위치 위에서 교과서의 다음 줄을 맞춘다.
  else if (fromHistory) requestAnimationFrame(scrollTextbook)
  else scrollTextbook()
}
// 휴대폰 뒤로 가기: 열린 창부터 닫고, 그다음 이전 화면으로
try { history.replaceState({ v: 'home' }, '') } catch { /* 무시 */ }
window.addEventListener('popstate', e => {
  const guide = document.getElementById('app-guide')
  if (guide?.open) { guide.close(); history.pushState(overlayHistory.get(guide), ''); return }
  const soundPanel = document.getElementById('soundpanel')
  if (soundPanel?.open) { soundPanel.close(); history.pushState(overlayHistory.get(soundPanel), ''); return }
  const overlay = document.querySelector('.rcover')
  if (overlay) { overlay.remove(); history.pushState(overlayHistory.get(overlay), ''); return }
  if (state.skipPop) { state.skipPop = false; return }
  const s = e.state || { v: 'home' }
  // 이미 나온 수업의 기록은 건너뛴다
  if (s.sub && state.view !== 'quiz') { history.back(); return }
  if (s.v === 'sori' && state.view === 'quiz' && ['sound', 'friend', 'hansori'].includes(state.quizMode)) state.soriTab = state.quizMode === 'hansori' && state.hsId === 'all' ? state.soriTab : 'learn'
  if (state.view === 'talk' && state.talkScene && s.v === 'talk' && !s.scene) { state.talkScene = null; render(); return }
  if (s.v === 'quiz' && state.view === 'quiz' && SPECIAL.includes(state.quizMode)) {
    if (quizBusy() && !confirmQuizExit()) { history.pushState(state.subAt || { v: 'quiz' }, ''); return }
    state.quizMode = 'verb'; state.quizTab = 'quest'; render(); return
  }
  if (s.v === 'quiz' && !s.free && state.view === 'quiz' && state.quizTab === 'free') {
    if (quizBusy() && !confirm('여기서 그만둘까요?\n지금까지 푼 문제는 기록돼요')) { history.pushState({ v: 'quiz', free: 1 }, ''); return }
    state.quizTab = 'quest'; newQuiz(); render(); window.scrollTo(0, 0); return
  }
  if (s.v === state.view && !s.pane && (state.view === 'kanji' || state.view === 'cards') && state.kanji) { state.kanji = null; render(); return }
  if (s.v === state.view && !s.pane && state.view === 'grammar' && state.grammarOpen) { state.grammarOpen = null; render(); return }
  if (s.pane) { state.kanji = null; state.grammarOpen = null; if (s.v === state.view) { history.back(); return } }
  go(s.v, true)
  if (s.v !== state.view) return
  if (s.free) { state.quizTab = 'free'; newQuiz(); render() }
  if (s.v === 'talk' && s.scene) { state.talkScene = s.scene; render() }
})

// 일본어 문장을 낱말 덩어리(조사·어미까지 한 덩어리)로 묶어, 덩어리 사이에서만 줄이 바뀌게 한다
const PHRASE_ATOM = /<ruby>.*?<\/ruby>|<span class="blank">.*?<\/span>|<[^>]+>|&[a-z#0-9]+;|[^]/gu
function phraseKind(a) {
  if (a.startsWith('<ruby')) return 'K'
  if (a.startsWith('<span class="blank')) return 'B'
  if (/^[一-鿿々〆]$/.test(a)) return 'K'
  if (/^[ァ-ヺー]$/.test(a)) return 'T'
  if (/^[、。，．！？!?」』）)…]$/.test(a)) return 'P'
  if (/^[「『（(]$/.test(a)) return 'O'
  if (/^[ぁ-ゖ]$/.test(a)) return 'H'
  return /^\s$/.test(a) ? 'S' : 'N'
}
function phraseChunks(html) {
  const open = [], wait = [], out = []
  let cur = '', n = 0, prev = ''
  const name = t => t.match(/^<(\w+)/)[1]
  const cut = () => {
    if (!n) return
    out.push(`<span class="bs">${cur}${[...open].reverse().map(t => `</${name(t)}>`).join('')}</span>`)
    cur = open.join(''); n = 0
  }
  const atoms = html.match(PHRASE_ATOM) || [], isTag = a => a.startsWith('<') && !a.startsWith('<ruby') && !a.startsWith('<span class="blank')
  const after = i => { do i++; while (atoms[i] && isTag(atoms[i])); return atoms[i] || '' }
  for (const [i, a] of atoms.entries()) {
    if (a.startsWith('</')) { if (open.length) { cur += a; open.pop() } continue }
    if (isTag(a)) { wait.push(a); continue }
    const nx = after(i), k = (a === 'お' || a === 'ご') && 'K'.includes(phraseKind(nx || ' ')) ? 'O' : phraseKind(a)
    const brk = n && prev !== 'O' && (
      (k === 'B' && !atoms.slice(i + 1).every(x => isTag(x) || phraseKind(x) === 'P')) || (k === 'O') || (prev === 'P' && k !== 'P') || (prev === 'S' && k !== 'S')
      || (k === 'K' && 'HBT'.includes(prev)) || (k === 'T' && 'HBK'.includes(prev))
      || (k === 'N' && 'HB'.includes(prev)) || (prev === 'W' && k !== 'P' && !/^[、も]/.test(a)))
    if (brk) cut()
    for (const t of wait.splice(0)) { cur += t; open.push(t) }
    cur += a; n++
    // 조사 を, 그리고 한자·가타카나 바로 뒤의 は·が 다음에서는 끊어도 된다 (上がる 같은 어미는 빼고)
    prev = n > 1 && (a === 'を' || ('KT'.includes(prev) && (a === 'は' || (a === 'が' && !/^[らりるれろっん]/.test(nx))))) ? 'W' : k
  }
  cut()
  return out.join('')
}
function wrapPhrases(root) {
  for (const target of root.querySelectorAll('[lang="ja"]')) {
    const el = target.querySelector(':scope > .answer-label') || target
    if (el.closest('.masu-row, .opool, .oline, .hscs, .hschips, .sndrow, .hssub, .hgq, .hgans, .hgwhy, table, .tmark, .tstamp') || el.querySelector('.bs, [lang], div, p, button, small, br')) continue
    const n = [...el.childNodes].reduce((s, x) => s + (x.nodeName === 'svg' ? 0 : x.nodeName === 'RUBY' ? x.firstChild.textContent.length : x.textContent.length), 0)
    if (n < 7) continue
    const marks = [...el.querySelectorAll(':scope > svg')]   // 정답 동그라미는 떼었다가 다시 붙인다
    marks.forEach(m => m.remove())
    el.innerHTML = phraseChunks(el.innerHTML)
    el.append(...marks)
  }
}

function renderedScreen() {
  if (state.view === 'talk') return `talk:${state.talkScene || ''}`
  if (state.view !== 'quiz') return state.view
  if (showingQuest()) return 'quiz:quest'
  const run = state.quiz
  if (run?.list.length && run.i >= run.list.length) return `result:${state.quizMode}`
  return `quiz:${state.quizMode}:${state.soundPhase || ''}:${state.hsPhase || ''}:${!!state.mockIntro}`
}

function riseView(withSound) {
  app.classList.remove('view-in')
  void app.offsetWidth
  app.classList.add('view-in')
  if (withSound) SFX.swoosh()
  clearTimeout(state.viewInTimer)
  state.viewInTimer = setTimeout(() => app.classList.remove('view-in'), 600)
}

function render() {
  if (!showingQuest()) {
    state.questCatsExpanded = false
    state.questBadgesExpanded = false
    state.questFixMarksExpanded = false
  }
  const screen = renderedScreen(), changed = screen !== state.lastView
  const oldSays = app.querySelector('.hero .says')?.textContent
  if (changed) app.classList.remove('view-in')
  const navV = state.view === 'book' ? 'quiz' : state.view in STUDY || (state.view === 'quiz' && ['hansori', 'sound', 'friend'].includes(state.quizMode)) ? 'study' : state.view
  document.querySelectorAll('.tabbar button').forEach(b => b.classList.toggle('on', b.dataset.go === navV))
  document.body.classList.toggle('quizzing', state.view === 'quiz' && !!state.quiz && state.quiz.i < state.quiz.list.length && (SPECIAL.includes(state.quizMode) || state.quizTab === 'free') && !(state.quizMode === 'mock' && state.mockIntro))
  app.dataset.view = state.view
  app.innerHTML = (STUDY[state.view] && !state.kanji && !(state.view === 'talk' && state.talkScene) ? `<button class="backstudy" data-go="study">${icon('left')}자습실</button>` : '') + VIEWS[state.view]()
  wrapPhrases(app)
  fitQuestion()
  const says = app.querySelector('.hero .says')
  if (says && says.textContent !== oldSays && state.lastView) says.classList.add('says-in')
  if (state.kanji !== state.drawnKanji || changed) app.querySelector('#kdetail')?.classList.add('detail-in')
  if (state.grammarOpen !== state.drawnGrammar || changed) app.querySelector('.gbody')?.classList.add('grammar-in')
  state.drawnKanji = state.kanji
  state.drawnGrammar = state.grammarOpen
  if (changed && state.lastView) {
    if (screen.startsWith('result:')) app.querySelectorAll('.done, .done .stat, .levelup, .talkstampwin, .newopen li, .newcat img, .fixmarks-earned .repair-stamp').forEach(el => el.classList.add('reward-in'))
    else {
      if (state.view === 'talk' && state.talkScene) app.querySelector('.tlines')?.classList.add('scene-in')
      riseView(true)
    }
  }
  state.lastView = screen
  // 한 번만 보여 줄 움직임은 그린 뒤 끈다
  if (state.view === 'home' && state.stampedNow) {
    state.stampedNow = false
    setTimeout(() => { if (state.view === 'home') SFX.stamp() }, 400)
  }
  state.slide = null
  updateTop()
}

// 위쪽 줄: 오늘 XP, 효과음 켜기/끄기
function updateTop() {
  const xp = document.getElementById('xp')
  if (xp) xp.innerHTML = `오늘 <b class="num">${todayStats().solved}</b>문제`
  for (const [act, on, name] of [['music', progress.music, '배경음악'], ['sound', progress.sound, '효과음']]) {
    document.querySelectorAll(`.soundbtn[data-act="${act}"]`).forEach(b => {
      if (!b.firstElementChild) b.innerHTML = schoolSoundIcon(act)
      b.setAttribute('aria-label', `${name} ${on ? '끄기' : '켜기'}`)
      b.setAttribute('aria-pressed', String(!!on))
      b.classList.toggle('off', !on)
    })
  }
}

function bar(label, done, total) {
  return `<div class="row prog"><div class="label">${label}<span class="num">${done} / ${total}</span></div>
    <div class="bar"><i style="width:${done / total * 100}%"></i></div></div>`
}

function lessonButtonText(stage) { return stage.boss ? '졸업 시험 보기' : '수업 계속' }

function textbookCounts() {
  const entries = TEXTBOOK_KEYS.map(textbookEntry).filter(Boolean)
  return { read: entries.length, sure: entries.filter(entry => entry.on).length }
}
function nextTextbookLesson() {
  const first = TEXTBOOK.findIndex(lesson => lesson.keys.some(key => !textbookEntry(key)))
  return first >= 0 ? first : TEXTBOOK.findIndex(lesson => lesson.keys.some(key => !textbookEntry(key)?.on))
}
function textbookRow(keys, changes = {}, action = '') {
  return `<div class="book-words">${keys.map(key => {
    const [word, reading] = textbookWord(key), entry = textbookEntry(key)
    const status = !entry ? '' : entry.on ? 'sure' : 'faint'
    const label = !entry ? '읽기 비어 있음' : entry.on ? '확실' : '미묘'
    const ink = !entry ? '' : changes[key] ? [...reading].map((c, i) => `<span style="--letter:${i}">${c}</span>`).join('') : reading
    return `<button type="button" class="book-word ${status}${changes[key] ? ' filled' : ''}" data-act="bookMeaning" data-key="${key}"><span class="book-reading" lang="ja">${ink}</span><strong lang="ja">${word}</strong><span class="book-sr">${label}</span></button>`
  }).join('')}${action}</div><p class="book-meaning" role="status"></p>`
}
function textbookView() {
  const { read, sure } = textbookCounts(), next = nextTextbookLesson(), due = Math.min(10, textbookDue().length)
  const showFinal = !due && read === TEXTBOOK_KEYS.length
  return `<button class="backstudy" data-act="bookBack">${icon('left')}성적표</button>
  <section class="book-board">
    <h1>1학년 1학기 교과서</h1><p class="book-count">읽게 된 낱말 ${read} / ${TEXTBOOK_KEYS.length} · 확실 ${sure}</p>
    ${due ? `<div class="book-actions"><button class="btn pri" data-act="bookReview">흐린 읽기 ${due}개 다시 보기</button></div>` : ''}
    ${TEXTBOOK.map((lesson, i) => {
      const title = `${i + 1}과 ${lesson.name}`, current = i === next
      const label = lesson.keys.every(key => textbookEntry(key)?.on) ? '다시' : current ? '시작' : '풀기'
      const action = `<button type="button" class="btn book-lesson-button${current ? ' pri' : ''}" data-act="bookLesson" data-lesson="${i}" aria-label="${title} ${label}">${label}</button>`
      return `<section class="book-lesson"><h2${current && i > 0 && !due && !showFinal ? ' data-book-next' : ''}>${title}</h2>
      ${textbookRow(lesson.keys, {}, action)}</section>`
    }).join('')}
    <div class="book-final">${textbookFinalOpen() ? `<button class="btn pri" data-act="startStage" data-id="e1"${showFinal ? ' data-book-final' : ''}>기말시험 보기</button>` : `<p>${TEXTBOOK_PASS}개를 채우면 기말시험을 볼 수 있어요 · ${TEXTBOOK_PASS - read}개 남음</p>`}</div>
  </section>`
}
function scrollTextbook() {
  if (state.view !== 'book') return
  const next = app.querySelector('[data-book-next]'), final = app.querySelector('[data-book-final]')
  let offset = 0
  if (next) offset = window.scrollY + next.getBoundingClientRect().top - document.querySelector('.top').getBoundingClientRect().bottom - 8
  if (final) offset = window.scrollY + final.getBoundingClientRect().bottom - document.querySelector('.tabbar').getBoundingClientRect().top + 8
  window.scrollTo({ top: offset, behavior: 'instant' })
}
function textbookResult(qz) {
  const lesson = state.quizMode === 'lesson' ? state.textbookLesson : null
  const keys = lesson === null ? qz.list.map(q => q.key) : TEXTBOOK[lesson].keys
  const changes = qz.bookChanges || {}, values = Object.values(changes)
  const faint = values.filter(value => value === 'faint').length, sure = values.filter(value => value === 'sure').length
  const message = keys.every(textbookEntry)
    ? lesson === null ? '복습할 낱말을 다 읽었네' : '이 과의 낱말을 다 읽었네'
    : '남은 건 내일 또 보자'
  return `<section class="book-board book-result">
    ${textbookRow(keys, changes)}
    ${faint ? `<p>오늘 읽게 된 낱말 ${faint}개</p>` : ''}${sure ? `<p>확실해진 낱말 ${sure}개</p>` : ''}
    <div class="book-actions">${lesson !== null && lesson + 1 < TEXTBOOK.length ? `<button class="btn pri" data-act="bookLesson" data-lesson="${lesson + 1}">다음 과</button>` : ''}
    <button class="btn" data-act="openTextbook">교과서 보기</button></div>
  </section><div class="book-companion">${mascot('mascot', 'book-cat')}<p class="says">${message}</p></div>
  ${qz.missed.length ? `<div class="panel"><div class="row">틀린 문제 ${qz.missed.length}개는 내일 쪽지 시험에 다시 나와요</div>${wrongReviewRows(qz.missed)}</div>` : ''}`
}

// ───── 홈 (진도) ─────
const HOME_CLASSROOMS = [
  ['home', '창밖에 벚꽃이 핀 봄 교실'],
  ['home-summer', '창밖에 푸른 잎이 우거진 여름 교실'],
  ['home-autumn', '창밖에 단풍이 물든 가을 교실'],
  ['home-winter', '창밖에 눈이 쌓인 겨울 교실'],
]

function homeClassroom(stageIndex) {
  // 졸업 시험은 학기로 세지 않아서 직전 학기의 교실을 보여 준다.
  const terms = STAGES.slice(0, stageIndex + 1).filter(s => s.term).length
  return HOME_CLASSROOMS[(terms - 1) % HOME_CLASSROOMS.length]
}

// 다음 목표: 지금 학기를 통과하면 무엇이 열리는지 (v125부터 성적표에 둔다)
function nextGoalHTML() {
  const stage = currentStageIndex(), nextSt = STAGES[stage]
  const textbookTerm = nextSt.id === 'e1', book = textbookTerm ? textbookCounts() : null
  const bookLine = book ? `교과서 ${book.read} / ${TEXTBOOK_KEYS.length} · 확실 ${book.sure}` : ''
  const allClear = STAGES.every(x => stageCleared(x.id))
  const after = STAGES[stage + 1]
  const prizeCat = CATS.find(c => c.at === nextSt.id)
  const prizes = after && !allClear ? [{ kind: 'stage', label: `${schoolOf(after.school).name} ${after.name}` }, ...(prizeCat ? [{ kind: 'cat', label: `새 친구 고양이` }] : []), ...unlocksAt(after.id)] : []
  return allClear ? '' : `
  <div class="panel nextgoal">
    <div class="eyebrow">다음 목표 <span class="num">· 성적표 ${clearedCount()} / ${STAGES.length}칸</span></div>
    <div class="ngmain"><span class="smark">${schoolIcon(nextSt.school)}</span>
      <div><b>${textbookTerm ? '1학년 1학기 교과서' : `${schoolOf(nextSt.school).name} ${nextSt.name} 통과하기`}</b><small>${bookLine || `${stageSize(nextSt)}문제 중 ${passNeed(nextSt)}개 이상 맞히면 통과`}</small></div></div>
    ${prizes.length ? `<div class="ngprize"><span>통과하면 열려요</span>${prizes.map(u => `<span class="ktag ${u.kind}">${u.label}</span>`).join('')}</div>` : ''}
  </div>`

}
// 화면 밝기: 자동(휴대폰 설정), 밝게, 어둡게. 처음 그리기 전 index.html에서도 같은 값을 적용한다
const THEME_NAME = { auto: '자동', light: '밝게', dark: '어둡게' }
function themePref() { try { const v = localStorage.getItem('miyo-theme'); return v === 'light' || v === 'dark' ? v : 'auto' } catch { return 'auto' } }
function applyTheme() {
  const v = themePref(), root = document.documentElement
  if (v === 'auto') root.removeAttribute('data-theme'); else root.dataset.theme = v
  const dark = v === 'dark' || (v === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#211b17' : '#fffaf0')
}
function setTheme(v) { try { if (v === 'auto') localStorage.removeItem('miyo-theme'); else localStorage.setItem('miyo-theme', v) } catch { /* 저장이 막힌 브라우저 */ } applyTheme() }
applyTheme()
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme)
function homeView() {
  const date = new Date().toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'long', timeZone: 'Asia/Seoul' })
  const t = todayStats()
  const stage = currentStageIndex()
  const nextSt = STAGES[stage]
  const [classroom, classroomAlt] = homeClassroom(stage)
  const textbookTerm = nextSt.id === 'e1', book = textbookTerm ? textbookCounts() : null
  const bookStarted = !!(book?.read || progress.bookStarted)
  const bookLine = book ? `교과서 ${book.read} / ${TEXTBOOK_KEYS.length} · 확실 ${book.sure}` : ''
  const bookButton = book ? textbookFinalOpen() ? '기말시험 보기' : `${nextTextbookLesson() + 1}과 ${bookStarted ? '계속' : '시작'}` : ''
  const allClear = STAGES.every(x => stageCleared(x.id))
  const lead = allClear ? `졸업 뒤 목표 · 다 익힌 문법 ★ ${masterCount('g:')} / ${GRAMMAR.length}`
    : `성적표 ${clearedCount()} / ${STAGES.length}칸 통과`

  const away = daysAway(), dueN = dueKeys().length
  recordStudyStats(dueN)
  const hello = !progress.placed && clearedCount() === 0 ? '편입생이구나, 어서 와' : away >= 3 ? '자리 맡아 뒀어' : dueN ? '쪽지 시험 볼까?' : '같이 공부하자'
  const fresh = !progress.placed && clearedCount() === 0
  const suggestPlacement = fresh && !bookStarted
  const main = suggestPlacement ? '<button class="btn pri" data-act="startPlace" aria-describedby="first-study-guide">수준 테스트 시작</button>' : allClear ? '<button class="btn pri" data-act="startFix">오늘의 교정 10문제</button>' : `<button class="btn pri" data-act="questContinue">${bookButton || lessonButtonText(nextSt)}</button>`
  const second = !progress.placed && clearedCount() < 3 ? '<button class="btn" data-act="startPlace">편입 시험</button>'
    : '<button class="btn" data-act="startMini">2분 수업</button>'

  return `${SHOW_STUDY_STATS ? studyStatsHTML() : ''}
  <section class="hero">
    <div class="room">
      <div class="board">
        <div class="bd-date"><span>${date}</span><span>${rankName()}</span></div>
        <h1>오늘의 공부</h1>
        <p${suggestPlacement ? ' id="first-study-guide"' : ''}>${suggestPlacement ? '12문제로 시작할 학기를 정해요' : bookLine || lead}</p>
      </div>
      <div class="classroom">
        <img class="hero-img" src="${IMAGES[classroom]}" alt="${classroomAlt}" width="1600" height="905" fetchpriority="high">
        <button class="hero-mascot${state.catHop ? ' hop' : ''}" data-act="petCat" aria-label="${buddy().name} 쓰다듬기">${mascot(state.catHop ? 'cheer' : 'mascot', '')}<span class="says">${state.catSay || hello}</span></button>
      </div>
    </div>
    <div class="desk"><div class="hero-actions${suggestPlacement ? ' first-study-actions' : ''}">${main}${suggestPlacement ? '' : second}</div>
    ${suggestPlacement ? '<button type="button" class="first-study-skip" data-act="questContinue">1학년부터 시작</button>' : ''}${weekStudyHTML()}</div>
  </section>
  ${away >= 3 ? `<div class="panel backcard"><div class="eyebrow">복학 환영</div>
    <b>다시 만나서 반가워요</b><p>앞 학기 문제로 5문제만 가볍게 풀어 봐요</p>
    <button class="btn pri" data-act="startMini" data-back="1">다시 시작 · 5문제</button></div>` : ''}
  ${dueN ? reviewCardHTML() : ''}
  ${correctionCardHTML()}
  ${missionsHTML(t)}`
}

// ───── 내 정보 · 설정 ─────
function meView() {
  const attended = monthDays(), s = attended.length
  const allK = progress.seenKanji.filter(c => KANJI[c]).length
  const kanjiQ = Object.values(KANJI).reduce((n, k) => n + 1 + k.examples.length, 0) + highKanjiKeys(Object.keys(HK_SETS)).length
  const wrong = progress.wrong.length + progress.wrongKanji.length + progress.wrongGrammar.length
  // 출석한 날만 차례로 찍는다 (빠진 날을 빈칸으로 보여 주지 않는다)
  const cells = attended.map(day => {
    const d = Number(day.slice(8))
    return `<span class="stampcell${day === todayStr() ? ' today' : ''}" title="${day}"><span class="stampday num">${d}</span><span class="stamp" lang="ja" style="--r:${((d * 37) % 21) - 10}deg">済</span></span>`
  }).join('')
  const b = buddy()
  return `
  <div class="mehead">
    <img src="${catImage(b)}" alt="${b.name}" width="400" height="400">
    <div><span class="lvchip">미묘학교 <span lang="ja">微猫学校</span></span><h1>학생증</h1>
      <p>${rankName()}<br>편입 ${enrolledText()}<br>성적 수 <b class="num">${gradeCount(3)}</b>칸 · 출석 <b class="num">${s}</b>일 · <span class="nw">단짝 ${b.name}</span></p></div>
  </div>
  ${STAGES.every(x => stageCleared(x.id)) ? gradPhotoHTML() : ''}
  <div class="panel stampcard"><div class="eyebrow">출석부 <span class="num">· 이번 달 ${s}일</span></div>${cells ? `<div class="stampgrid">${cells}</div>` : ''}
    <div class="hint">수업이나 쪽지 시험을 끝낸 날 출석 도장이 찍혀요</div></div>
  ${growthHTML(true)}
  ${soundScoreHTML()}
  <div class="panel">
    <div class="hd">전체 기록</div>
    ${bar('다 익힌 문법 ★', masterCount('g:'), GRAMMAR.length)}
    ${bar('다 익힌 한자 ★', masterCount('k:'), Object.keys(KANJI).length)}
    ${bar('본 한자', allK, Object.keys(KANJI).length)}
    ${bar('본 문법', progress.seenGrammar.filter(id => GRAMMAR.some(g => g.id === id)).length, GRAMMAR.length)}
    ${bar('동사 카드', seenCount('verb'), WORDS.length)}
    ${bar('형용사 카드', seenCount('adj'), ADJECTIVES.length)}
    ${bar('명사 카드', seenCount('noun'), NOUNS.length)}
    ${bar('의성어 도감', seenCount('ono'), ONO_CARDS.length || 150)}
    ${bar('회화 도장', Object.keys(progress.talkStamps).length, typeof TALK === 'undefined' ? 20 : TALK.length)}
    ${bar('맞힌 한자 문제', progress.learnedKanji.length, kanjiQ)}
    ${bar('맞힌 문법 문제', progress.learnedGrammar.length, GRAMMAR.reduce((n, g) => n + grammarKeys(g).length, 0))}
    ${bar('고양이 친구', CATS.filter(catOpen).length, CATS.length)}
    ${bar('상장', progress.badges.length, BADGES.length)}
    <div class="row"><div class="label">쪽지 시험에 나올 문제<span class="num${wrong ? ' key' : ''}">${wrong}개</span></div></div>
  </div>
  <div class="panel melist">
    <div class="hd">설정</div>
    <div class="merow themerow"><span><b>화면</b><small>밝게·어둡게를 고르면 휴대폰 설정과 상관없이 유지돼요</small></span>
      <div class="themepick" role="radiogroup" aria-label="화면">${Object.entries(THEME_NAME).map(([k, n]) => `<button role="radio" aria-checked="${themePref() === k}" class="${themePref() === k ? 'on' : ''}" data-act="meTheme" data-theme="${k}">${n}</button>`).join('')}</div></div>
    <button class="merow" data-act="meSound"><span><b>소리</b><small>배경음악 · 효과음 음량, 곡 고르기</small></span><i aria-hidden="true">›</i></button>
    <button class="merow" data-act="appGuide"><span><b>사용 안내</b><small>첫 공부와 아래 메뉴 둘러보기</small></span><i aria-hidden="true">›</i></button>
    <button class="merow" data-go="quiz"><span><b>고양이 친구 · 상장</b><small>성적표 아래에 있어요</small></span><i aria-hidden="true">›</i></button>
  </div>
  <div class="panel melist">
    <div class="hd">기록 보관</div>
    <p class="menote">공부 기록은 이 휴대폰 안에만 저장돼요. 휴대폰을 바꾸거나 앱을 지우기 전에 내보내 두세요.</p>
    <button class="merow" data-act="meExport"><span><b>기록 내보내기</b><small>파일로 저장하거나 보내기</small></span><i aria-hidden="true">›</i></button>
    <button class="merow" data-act="meImport"><span><b>기록 가져오기</b><small>내보낸 파일로 되살리기</small></span><i aria-hidden="true">›</i></button>
    <input type="file" id="importfile" accept=".json,application/json" hidden>
  </div>
  <div class="panel melist">
    <div class="hd">앱 정보</div>
    <div class="meinfo"><b>개인정보</b><span>회원 가입이 없고, 공부 기록을 서버로 보내지 않아요. 모든 기록은 이 기기 안에만 있어요.</span></div>
    <div class="meinfo"><b>자료 출처</b><span>한자 읽기와 학년 자료는 KANJIDIC2(EDRDG, CC BY-SA 4.0)를 바탕으로 했어요. 예문과 설명, 그림은 이 앱을 위해 새로 만들었어요.</span></div>
  </div>
  <div class="panel melist mereset">
    <button class="merow danger" data-act="meReset"><span><b>기록 초기화</b><small>모든 기록을 지우고 처음부터 시작</small></span></button>
  </div>
  <p class="mever">미묘한 일본어 · 버전 1.0.0${typeof VERSION === 'string' ? ` (${VERSION})` : ''}</p>`
}
// 기록 내보내기·가져오기
async function exportProgress() {
  const text = JSON.stringify({ app: 'nihongo-study', v: 1, at: new Date().toISOString(), progress }, null, 0)
  const name = `nihongo-record-${todayStr()}.json`
  try {
    const file = new File([text], name, { type: 'application/json' })
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: '일본어 공부 기록' }); return }
  } catch { /* 공유 취소 → 내려받기 */ }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; a.click()
}
document.addEventListener('change', async e => {
  if (e.target.id !== 'importfile' || !e.target.files[0]) return
  try {
    const data = JSON.parse(await e.target.files[0].text())
    if (!data || data.app !== 'nihongo-study' || !data.progress) throw new Error('bad')
    if (!confirm('이 파일의 기록으로 바꿀까요?\n지금 기록은 덮어써져요')) return
    localStorage.setItem(STORE_KEY, JSON.stringify(data.progress)); location.reload()
  } catch { alert('이 앱에서 내보낸 기록 파일이 아니에요') }
})

// 단어 카드 ↔ 한자 표
function wordSeg(cur) {
  return `<div class="seg"><button class="${cur === 'cards' ? 'on' : ''}" data-go="cards">단어 카드</button><button class="${cur === 'kanji' ? 'on' : ''}" data-go="kanji">한자 표</button></div>`
}

// ───── 학년별 한자 ─────
function kanjiList(grade) {
  if (grade === 1) return [...GRADE1_ORDER]
  return Object.keys(KANJI).filter(c => KANJI[c].grade === grade)
}

function kanjiGrades() {
  const g = [...new Set(Object.values(KANJI).map(k => k.grade))].sort((a, b) => a - b)
  return [...g, ...[10, 11, 12].filter(x => highList(x).length)]
}
// 학년 탭: 잠긴 학년에는 자물쇠
function gradeTabs() {
  const all = kanjiGrades(), locked = all.filter(g => !isOpen('kanji', g))
  const open = all.filter(g => isOpen('kanji', g)).map(g => `<button class="${g === state.grade ? 'on' : ''}" data-act="grade" data-grade="${g}">${gradeName(g)}</button>`).join('')
  // 잠긴 학년은 "잠긴 학년 n개" 한 칸으로: 누르면 다음에 열릴 학년의 안내가 나온다
  return open + (locked.length ? `<button class="locked${locked.includes(state.grade) ? ' on' : ''}" data-act="grade" data-grade="${locked[0]}">${LOCK}잠긴 학년 ${locked.length}개</button>` : '')
}

// 고등 한자: 단어 목록 (누르면 위에 읽기·뜻과 쓰인 한자 카드)
function highView() {
  if (!isOpen('kanji', state.grade)) return kanjiBanner('고등 한자') + `<div class="tabs">${gradeTabs()}</div>` + lockedPanel(kanjiPackLabel(state.grade), unlockHint('kanji', state.grade))
  const list = highList(state.grade)
  const seen = list.filter(e => progress.seenHigh.includes(e[0])).length
  const rows = list.map(([w, r, m]) => {
    const cls = ['hkrow', progress.seenHigh.includes(w) ? 'seen' : '', state.kanji === w ? 'on' : ''].join(' ')
    return `<button class="${cls}" data-kanji="${w}"><span class="hkw" lang="ja"><ruby>${w}<rt>${r}</rt></ruby></span><span class="hkm">${m}</span></button>`
  }).join('')
  const open = list.find(e => e[0] === state.kanji)
  const detail = open ? `<div class="panel" id="kdetail">
      <div class="hkhead"><span class="hkbig" lang="ja"><ruby>${open[0]}<rt>${open[1]}</rt></ruby></span><span class="hkm">${open[2]}</span></div>
      ${kanjiInfo(open[0])}</div>` : ''
  const tabs = gradeTabs()
  const NOTE = { 10: '단어 전체에 붙는 특수한 읽기예요. 한자 하나하나의 음으로는 읽을 수 없어요', 11: '네 글자로 된 관용 표현이에요', 12: '일본 사람도 자주 틀리는 읽기예요' }
  return `${wordSeg('kanji')}
  <section class="banner">
    <img src="${IMAGES.kanji}" alt="벚꽃 핀 학교 가는 길, 돌담 위의 빨간 책가방" width="1680" height="720">
    ${mascot('think', 'bcat')}
    <div class="banner-text"><h1>고등 한자</h1><p><span class="num">${progress.seenHigh.length} / ${[10, 11, 12].reduce((n, g) => n + highList(g).length, 0)}</span>개를 봤어요</p></div>
  </section>
  <div class="tabs">${tabs}</div>
  <div class="subbar"><p class="sub">${gradeLong(state.grade)} ${list.length}개 · 본 단어 <span class="num">${seen} / ${list.length}</span></p><button class="btn" data-act="kanjiQuiz">${gradeName(state.grade)} 한자 문제</button></div>
  ${detail}
  <div class="panel"><p class="hknote">${NOTE[state.grade]}</p><div class="hklist">${rows}</div>
    <div class="hint">단어를 누르면 읽는 법과 쓰인 한자가 나와요 · 본 단어에는 빨간 점</div></div>`
}

function kanjiBanner(title, grades = kanjiGrades().filter(g => g <= 9), showSeen = false) {
  const seg = wordSeg('kanji')
  const list = grades.flatMap(kanjiList)
  const count = showSeen ? list.filter(c => progress.seenKanji.includes(c)).length
    : grades.filter(g => isOpen('kanji', g)).reduce((n, g) => n + kanjiList(g).length, 0)
  const ratio = `<span class="num">${count} / ${list.length}</span>`
  return `${seg}<section class="banner">
    <img src="${IMAGES.kanji}" alt="벚꽃 핀 학교 가는 길, 돌담 위의 빨간 책가방" width="1680" height="720">
    ${mascot('think', 'bcat')}
    <div class="banner-text"><h1>${title}</h1><p>${showSeen ? `${ratio}자를 봤어요` : `열린 한자 ${ratio}자`}</p></div>
  </section>`
}

function kanjiView() {
  if (state.grade >= 10) return highView()
  const middle = state.grade >= 7
  const grades = kanjiGrades().filter(g => middle ? g >= 7 && g <= 9 : g <= 6)
  const title = middle ? '중학 상용 한자' : '초등 필수 한자'
  if (!isOpen('kanji', state.grade)) return kanjiBanner(title, grades) + `<div class="tabs">${gradeTabs()}</div>` + lockedPanel(kanjiPackLabel(state.grade), unlockHint('kanji', state.grade))
  const list = kanjiList(state.grade)
  const seen = list.filter(c => progress.seenKanji.includes(c)).length
  const tabs = gradeTabs()
  const sub = `${state.grade <= 6 ? `초등 ${state.grade}학년` : `중학 ${state.grade - 6}묶음 (자주 쓰는 순)`} 한자 ${list.length}자 · 본 한자 <span class="num">${seen} / ${list.length}</span>`
  const cells = list.map(c => {
    const cls = ['masu', 'kcell', progress.seenKanji.includes(c) ? 'seen' : '', state.kanji === c ? 'on' : ''].join(' ')
    return `<button class="${cls}" data-kanji="${c}" lang="ja" title="${KANJI[c].meaning}">${c}</button>`
  }).join('')
  return `${kanjiBanner(title, grades, true)}
  <div class="panel melist"><button class="merow" data-go="sori"><span><b>발음 공식</b><small>화 <span lang="ja">か</span> · 등 <span lang="ja">とう</span> · 아는 한자음으로 일본 소리 짐작하기</small></span><i aria-hidden="true">›</i></button></div>
  <div class="tabs">${tabs}</div>
  <div class="subbar"><p class="sub">${sub}</p><button class="btn" data-act="kanjiQuiz">${gradeName(state.grade)} 한자 문제</button></div>
  ${state.kanji && KANJI[state.kanji] ? `<div class="panel" id="kdetail">${kanjiInfo(state.kanji)}</div>` : ''}
  <div class="panel"><div class="kgrid">${cells}</div>
    <div class="hint">한자를 누르면 뜻과 읽는 법이 나와요 · 본 한자에는 빨간 점</div></div>`
}

// 한자 자세히: 큰 칸 + 훈독·음독·예
function kanjiInfo(text) {
  return [...text].filter(ch => KANJI[ch]).map(ch => {
    const k = KANJI[ch]
    const ex = k.examples.map(([w, r, m]) => `<span class="ex"><span lang="ja"><ruby>${w}<rt>${r}</rt></ruby></span> ${m}</span>`).join('')
    return `<div class="kinfo">
      <span class="masu xl" lang="ja">${ch}</span>
      <div>
        <div class="kname">${k.meaning}<span class="grade">${gradeLong(k.grade)}</span></div>
        <dl class="kv">
          <dt>훈독</dt><dd><span lang="ja">${k.kun.join('、') || '없음'}</span><small>일본말에서 온 읽기 · 한 글자 낱말에 자주 쓰여요</small></dd>
          <dt>음독</dt><dd><span lang="ja">${k.on.join('、')}</span><small>중국 한자음에서 온 읽기 · 한자어에서 자주 쓰여요</small></dd>
          <dt>예</dt><dd>${ex}</dd>
        </dl>
      </div></div>`
  }).join('')
}

// ───── 단어 카드 (동사 · 형용사 · 명사) ─────
const NOUN_CATS = ['학교', '집', '음식', '몸', '자연·날씨', '시간', '사람·가족', '장소·마을', '동물·식물', '물건·놀이', '교통', '일·기타']
// 명사는 주제 순서로 모아 둔다
const NOUN_LIST = NOUNS.slice().sort((a, b) => NOUN_CATS.indexOf(a.cat) - NOUN_CATS.indexOf(b.cat))
// 고등 한자 단어 카드: 앞뒤의 같은 가나는 후리가나에서 빼고 칸만 그린다 (お巡りさん → お / 巡:まわ / りさん)
function splitRuby(w, r) {
  let a = 0, b = 0
  while (a < w.length - 1 && w[a] === r[a] && !/\p{Script=Han}/u.test(w[a])) a++
  while (b < w.length - a - 1 && w[w.length - 1 - b] === r[r.length - 1 - b] && !/\p{Script=Han}/u.test(w[w.length - 1 - b])) b++
  return [[w.slice(0, a), ''], [w.slice(a, w.length - b), r.slice(a, r.length - b)], [w.slice(w.length - b), '']].filter(p => p[0])
}
const HIGH_CARDS = typeof HIGH_KANJI === 'undefined' ? [] : Object.keys(HK_SETS).flatMap(s => (HIGH_KANJI[s] || []).map(([w, r, m], i) => (
  { id: `${s}:${i}`, set: s, kanji: w, reading: r, meaning: m, ruby: splitRuby(w, r), cat: HK_SETS[s] })))
// 의성어·의태어 카드: 가나 칸으로 보여 준다
const ONO_CARDS = (typeof ONO === 'undefined' ? [] : ONO).map(o => ({ ...o, kanji: o.word, reading: o.word, ruby: [[o.word, '']] }))
const NUM_CARDS = (typeof NUMBERS === 'undefined' ? [] : NUMBERS).map(n => ({ id: n.id, kanji: n.w, reading: n.r, ruby: [[n.w, n.r]], meaning: n.m, cat: numGroup(n.g).name, g: n.g, note: numGroup(n.g).note }))
const CARD_TYPES = {
  verb: { label: '동사', list: WORDS, prefix: '' },
  adj: { label: '형용사', list: ADJECTIVES, prefix: 'a:' },
  noun: { label: '명사', list: NOUN_LIST, prefix: 'n:' },
  high: { label: '고등 한자', list: HIGH_CARDS, prefix: 'h:' },
  ono: { label: '의성어', list: ONO_CARDS, prefix: 'o:' },
  num: { label: '숫자', list: NUM_CARDS, prefix: 'nu:' },
}
function cardOpen(type, x) {
  return type === 'verb' ? isOpen('verb', verbLevel(x)) : type === 'high' ? isOpen('kanji', HK_SET_GRADE[x.set]) : true
}
function openCards(type) { return CARD_TYPES[type].list.filter(x => cardOpen(type, x)) }
function cardList() { return openCards(state.cardType) }
function cardIndex() { return Math.min(state.cardIdx[state.cardType], Math.max(0, cardList().length - 1)) }
function seenKey(type, id) { return CARD_TYPES[type].prefix + id }
function seenCount(type) { return CARD_TYPES[type].list.filter(x => progress.seen[seenKey(type, x.id)]).length }

function optionText(x) {
  return `${x.kanji}${x.kanji !== x.reading ? ` (${x.reading})` : ''} · ${x.meaning}`
}
// 동사 목록은 초등/중학/고등으로 묶어 보여 준다
function verbOptions(selected) {
  return Object.entries(VERB_LEVELS).map(([lv, name]) => {
    const items = WORDS.map((x, i) => [x, i]).filter(([x]) => verbLevel(x) === lv)
    if (items.length && !isOpen('verb', lv)) return `<optgroup label="${name} 동사 ${items.length}개 · ${unlockHint('verb', lv, true)}" disabled></optgroup>`
    return items.length ? `<optgroup label="${name} 동사 ${items.length}개">${items.map(([x, i]) => `<option value="${i}" ${i === selected ? 'selected' : ''}>${optionText(x)}</option>`).join('')}</optgroup>` : ''
  }).join('')
}
function cardOptions() {
  const list = cardList(), sel = cardIndex()
  if (state.cardType === 'verb') return verbOptions(sel)
  if (state.cardType === 'num') return NUMBER_GROUPS.map(g => {
    const items = list.map((x, i) => [x, i]).filter(([x]) => x.g === g.id)
    return items.length ? `<optgroup label="${g.name} ${items.length}개">${items.map(([x, i]) => `<option value="${i}" ${i === sel ? 'selected' : ''}>${x.kanji} (${x.reading}) · ${x.meaning}</option>`).join('')}</optgroup>` : ''
  }).join('')
  if (state.cardType === 'ono') return ONO_CATS.map(c => {
    const items = list.map((x, i) => [x, i]).filter(([x]) => x.cat === c)
    return items.length ? `<optgroup label="${c} ${items.length}개">${items.map(([x, i]) => `<option value="${i}" ${i === sel ? 'selected' : ''}>${x.word} · ${x.meaning}</option>`).join('')}</optgroup>` : ''
  }).join('')
  if (state.cardType === 'high') return Object.entries(HK_SETS).map(([s, name]) => {
    const items = list.map((x, i) => [x, i]).filter(([x]) => x.set === s)
    if (!items.length) return `<optgroup label="${name} ${highList(HK_SET_GRADE[s]).length}개 · 잠김" disabled></optgroup>`
    return `<optgroup label="${name} ${items.length}개">${items.map(([x, i]) => `<option value="${i}" ${i === sel ? 'selected' : ''}>${optionText(x)}</option>`).join('')}</optgroup>`
  }).join('')
  if (state.cardType !== 'noun') return list.map((x, i) => `<option value="${i}" ${i === sel ? 'selected' : ''}>${optionText(x)}</option>`).join('')
  return NOUN_CATS.map(cat => {
    const items = list.map((x, i) => [x, i]).filter(([x]) => x.cat === cat)
    return items.length ? `<optgroup label="${cat}">${items.map(([x, i]) => `<option value="${i}" ${i === sel ? 'selected' : ''}>${optionText(x)}</option>`).join('')}</optgroup>` : ''
  }).join('')
}

// 글자 수에 맞춰 칸 크기를 고른다 (긴 가타카나 단어도 폰에 들어가게)
function cardSize(text) {
  const n = [...text].length
  return n <= 3 ? 'lg' : n <= 5 ? '' : n <= 6 ? 'sm' : 'xs'
}

function registerToggle(action, register) {
  const buttons = [['polite', '정중체'], ['plain', '보통체']].map(([value, label]) => {
    return `<button type="button" data-act="${action}" data-register="${value}" aria-pressed="${value === register}">${label}</button>`
  }).join('')
  return `<div class="conj-register" role="group" aria-label="말투 고르기">${buttons}</div>`
}

function setRegister(button, key) {
  if (button.getAttribute('aria-pressed') === 'true') return true
  state[key] = button.dataset.register
  render()
  app.querySelector(`[data-act="${button.dataset.act}"][aria-pressed="true"]`)?.focus({ preventScroll: true })
  return true
}

function conjugatedHTML({ stem, ending }) {
  return `<span class="conj-form">${rubyHTML(stem)}${stem.length ? '<wbr>' : ''}<span class="end">${ending}</span></span>`
}

// 형용사 카드: 네 가지 형태 표 (붙이는 부분은 흐리게)
function adjTable(a) {
  const register = state.adjRegister || 'polite'
  const ko = register === 'plain' ? a.koPlain : a.ko
  const cell = f => {
    return `<td><span class="jp" lang="ja">${conjugatedHTML(adjForm(a, f, register))}</span><span class="ko">${ko[FORMS.indexOf(f)]}</span></td>`
  }
  return `${registerToggle('adjRegister', register)}<table class="adjtable">
    <tr><th></th><th>긍정</th><th>부정</th></tr>
    <tr><th>현재</th>${cell('present')}${cell('negative')}</tr>
    <tr><th>과거</th>${cell('past')}${cell('pastNegative')}</tr>
  </table>
  <div class="rule"><p>${a.type === 'i'
    ? (isIiAdjective(a) ? 'いい는 예외예요. 과거와 부정에서는 よ-로 바뀌어요 (よかった, よくない)' : 'い형용사는 끝의 い를 빼고 かった·くない를 붙여요')
    : register === 'plain' ? 'な형용사는 だ·だった·じゃない·じゃなかった를 붙여요' : 'な형용사는 です·でした·じゃないです를 그대로 붙여요'}</p></div>`
}

function cardsView() {
  const type = state.cardType, list = cardList(), i = cardIndex(), w = list[i]
  const tabs = Object.entries(CARD_TYPES).map(([t, c]) => { const n = openCards(t).length
    return `<button class="${t === type ? 'on' : ''}${n ? '' : ' locked'}" data-act="cardType" data-type="${t}">${c.label}<span class="num">${n ? n : LOCK}</span></button>` }).join('')
  if (!w) return wordSeg('cards') + `<div class="tabs cardtabs">${tabs}</div>` + lockedPanel(`${CARD_TYPES[type].label} 카드 ${CARD_TYPES[type].list.length}장`, type === 'high' ? unlockHint('kanji', 10) : '')
  // 다음에 열릴 카드 묶음 안내
  const lockedN = CARD_TYPES[type].list.length - list.length
  const nextLock = lockedN && i === list.length - 1
    ? `<p class="locknote">${LOCK}다음 카드 ${lockedN}장은 ${type === 'verb' ? unlockHint('verb', Object.keys(UNLOCK_AT.verb).find(l => !isOpen('verb', l))) : unlockHint('kanji', [10, 11, 12].find(g => !isOpen('kanji', g)))}</p>` : ''
  const sub = type === 'verb' ? `${VERB_LEVELS[verbLevel(w)]} 동사 · ${GROUP_LABEL[w.group]}` : type === 'adj' ? ADJ_LABEL[w.type] : type === 'high' ? `고등 ${w.cat}` : type === 'ono' ? `${w.cat}${w.ko ? ' · ' + w.ko : ''}` : w.cat
  const hasKanji = w.ruby.some(p => p[1] && [...p[0]].some(ch => KANJI[ch]))
  const hint = [w.note ? w.note.replace(/\.$/, '') : '', hasKanji ? '한자를 누르면 음독과 훈독이 나와요' : ''].filter(Boolean).join('<br>')
  return `
  ${wordSeg('cards')}
  <div class="tabs cardtabs">${tabs}</div>
  <div class="picker">
    <select data-act="pickCard" aria-label="${CARD_TYPES[type].label} 고르기">${cardOptions()}</select>
  </div>
  <div class="panel">
    <div class="hd">${CARD_TYPES[type].label} 카드<span class="num">${i + 1} / ${list.length}</span></div>
    <div class="stage${state.slide ? ' slide-' + state.slide : ''}">${masuRow(w.ruby, { clickable: true, size: cardSize(w.kanji) })}</div>
    <div class="mean">${w.meaning}<span>${sub}</span></div>
    ${hint ? `<div class="hint">${hint}</div>` : ''}
    ${type === 'adj' ? adjTable(w) : ''}
    ${type === 'ono' ? `<div class="onobox"><div class="onouse"><b>자주 쓰는 꼴</b><span lang="ja">${furi(w.use)}</span></div>
      <div class="onoex"><span class="jp" lang="ja">${gMark(w.example.jp)}</span><span class="ko">${w.example.ko}</span>
</div>
      <p class="onowhen">${w.when}</p></div>` : ''}
    ${state.kanji ? kanjiInfo(state.kanji) : ''}
    <div class="actions">
      <button class="btn" data-act="prevCard" ${i === 0 ? 'disabled' : ''}>${icon('left')}이전</button>
      ${type === 'verb' ? '<button class="btn" data-act="showConj">변화표 보기</button>' : ''}
      ${type === 'ono' ? '<button class="btn" data-act="onoQuiz">문제 풀기</button>' : ''}
      ${type === 'num' ? '<button class="btn" data-act="numQuiz">문제 풀기</button>' : ''}
      <button class="btn pri" data-act="nextCard" ${i === list.length - 1 ? 'disabled' : ''}>다음${icon('right')}</button>
    </div>
    ${nextLock}
  </div>`
}

function markSeen() {
  const w = cardList()[cardIndex()]
  if (!w) return
  state.cardIdx[state.cardType] = cardIndex()
  const key = seenKey(state.cardType, w.id)
  markStudy()
  progress.seen[key] = (progress.seen[key] || 0) + 1
  if (state.cardType === 'high' && !progress.seenHigh.includes(w.kanji)) progress.seenHigh.push(w.kanji)   // 한자 화면의 "본 단어"와 함께 센다
  todayStats().cards++
  addXP(1)
}

// ───── 동사 변화표 ─────
function conjView() {
  const modes = [['one', '동사 하나'], ['all', '전체 표'], ['practice', '활용 연습']]
    .map(([m, label]) => `<button class="${state.conjMode === m ? 'on' : ''}" data-act="conjMode" data-mode="${m}" aria-pressed="${state.conjMode === m}">${label}</button>`).join('')
  const register = state.verbRegister || 'polite'
  const content = state.conjMode === 'practice' ? conjPracticeView() : state.conjMode === 'all' ? conjAllView(register) : conjOneView(register)
  return `<div class="seg seg3 conj-modes">${modes}</div>${content}`
}

function startConjPractice() {
  if (state.conjPracticeKind === 'kara') {
    state.conjKara = { list: karaPracticeQuestions(), index: 0, picked: null, right: 0 }
    return
  }
  const pool = shuffle(conjugationPracticePool())
  const used = new Set()
  const list = []
  for (const register of Object.keys(PRACTICE_REGISTER)) {
    for (const kind of ['verb', 'adjective']) {
      let count = kind === 'verb' ? 3 : 2
      for (const question of pool) {
        if (question.register !== register || question.kind !== kind || used.has(question.word)) continue
        used.add(question.word)
        list.push(question)
        if (--count === 0) break
      }
    }
  }
  state.conjPractice = { list: shuffle(list), index: 0, picked: null, right: 0 }
}

function currentConjPractice() {
  return state.conjPracticeKind === 'kara' ? state.conjKara : state.conjPractice
}

function conjPracticeView() {
  const kind = state.conjPracticeKind || 'form'
  const modes = [['form', '형태 고르기'], ['kara', 'から 잇기']].map(([id, label]) =>
    `<button type="button" data-act="conjPracticeKind" data-kind="${id}" aria-pressed="${kind === id}">${label}</button>`).join('')
  const tabs = `<div class="practice-submodes" role="group" aria-label="연습 고르기">${modes}</div>`
  const run = currentConjPractice()
  const question = run.list[run.index]
  const motion = run.motion
  run.motion = null
  if (!question) return `${tabs}<section class="panel conj-practice">
    <p class="practice-result" role="status">${run.list.length}문제 중 <b>${run.right}문제</b> 맞혔어요</p>
    <button class="btn pri" data-act="restartConjPractice">다시 풀기</button>
  </section>`
  const picked = run.picked === null ? null : question.choices[run.picked]
  const choices = question.choices.map((choice, i) => {
    const mark = picked && choice.ok ? ' ok' : picked === choice ? ' miss' : ''
    const label = question.sentence ? furi(choice.text) : rubyHTML(choice.pairs)
    return `<button type="button" class="practice-choice${mark}" data-act="pickConjPractice" data-index="${i}" lang="ja" ${picked ? 'disabled' : ''}>${answerLabel(label, mark === ' ok', ' practice-choice-label')}${mark === ' miss' ? slashSVG() : ''}</button>`
  }).join('')
  const feedback = (choice, visible) => `<div class="practice-feedback${visible ? '' : ' practice-placeholder'}" ${visible ? '' : 'aria-hidden="true" inert'}>
    <div${visible ? ' role="status"' : ''}><b>${choice.ok ? '정답이에요' : '정답을 확인해요'}</b>${choice.reason ? `<p>${choice.reason}</p>` : ''}</div>
    <button class="btn pri" data-act="nextConjPractice">${run.index + 1 === run.list.length ? '결과 보기' : '계속'}</button>
  </div>`
  const title = question.sentence
    ? `<span class="practice-sentence" lang="ja">${furi(question.sentence).replace('＿', '<span class="practice-gap" aria-label="빈칸">＿</span>')}</span><small>${question.meaning}</small>`
    : `<span lang="ja">${rubyHTML(question.word.ruby)}</span> (${question.meaning})<small>${PRACTICE_REGISTER[question.register]} · ${question.label}</small>`
  return `${tabs}<section class="panel conj-practice${motion ? ' practice-' + motion : ''}" aria-label="${question.sentence ? 'から 잇기' : '형태 고르기'}">
    <p class="practice-count">${streakHTML(run.streak, motion === 'scored')}${run.index + 1} / ${run.list.length}</p>
    <h2 class="practice-question" tabindex="-1">${title}</h2>
    <div class="practice-choices">${choices}</div>
    <div class="practice-feedback-slot">${question.choices.map(choice => feedback(choice, false)).join('')}${picked ? feedback(picked, true) : ''}</div>
  </section>`
}

function renderConjPractice(focus) {
  render()
  app.querySelector(focus)?.focus({ preventScroll: true })
  return true
}

// 전체 표: 열린 동사마다 네 형태를 보이고, 어미는 흐리게 그린다.
function conjAllView(register) {
  const plain = register === 'plain'
  const labels = plain ? { ...FORM_LABEL, present: '현재 긍정', negative: '현재 부정' } : FORM_LABEL
  if (state.conjLevel && state.conjLevel !== 'all' && !isOpen('verb', state.conjLevel)) state.conjLevel = 'all'
  const lvOK = w => isOpen('verb', verbLevel(w)) && (!state.conjLevel || state.conjLevel === 'all' || verbLevel(w) === state.conjLevel)
  const counts = [0, 1, 2, 3].map(g => WORDS.filter(w => lvOK(w) && (!g || w.group === g)).length)
  const levels = ['all', ...Object.keys(VERB_LEVELS)].map(l => { const open = l === 'all' || isOpen('verb', l)
    return `<button class="${(state.conjLevel || 'all') === l ? 'on' : ''}${open ? '' : ' locked'}" data-act="conjLevel" data-level="${l}" ${open ? '' : 'aria-disabled="true"'}>${open ? '' : LOCK}${l === 'all' ? '열린 동사 전체' : VERB_LEVELS[l]}<span class="num">${l === 'all' ? WORDS.filter(w => isOpen('verb', verbLevel(w))).length : WORDS.filter(w => verbLevel(w) === l).length}</span></button>` }).join('')
  const filters = levels + '<span class="fsep"></span>' + [0, 1, 2, 3].map(g => `<button class="${state.conjGroup === g ? 'on' : ''}" data-act="conjGroup" data-group="${g}">${g ? `${g}그룹` : '모든 그룹'}<span class="num">${counts[g]}</span></button>`).join('')
  const form = (w, f) => `<td data-label="${labels[f]}"><span lang="ja">${conjugatedHTML(conjugate(w, f, register))}</span>${plain ? `<span class="ko">${w.koPlain[FORMS.indexOf(f)]}</span>` : ''}</td>`
  const rows = WORDS.map((w, i) => ({ w, i })).filter(({ w }) => lvOK(w) && (!state.conjGroup || w.group === state.conjGroup))
    .map(({ w, i }) => `<tr data-verb="${i}" tabindex="0">
      <th scope="row"><span lang="ja">${rubyHTML(w.ruby)}</span><small>${w.meaning}${w.note ? ' · 예외' : ''}</small></th>
      ${FORMS.map(f => form(w, f)).join('')}</tr>`).join('')
  return `
  <div class="filters">${filters}</div><p class="locknote unlock-note" role="status"></p>
  <div class="panel">
    ${registerToggle('verbRegister', register)}
    <div class="tablewrap">
      <table class="alltable">
        <thead><tr><th>동사</th>${FORMS.map(f => `<th>${labels[f]}</th>`).join('')}</tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
    <div class="hint">줄을 누르면 그 동사의 자세한 표로 가요 · 흐린 글자는 붙이는 부분</div>
  </div>`
}

function conjOneView(register) {
  const openN = WORDS.filter(x => isOpen('verb', verbLevel(x))).length   // 동사는 쉬운 수준부터 차례로 들어 있다
  if (state.verb >= openN) state.verb = openN - 1
  const w = WORDS[state.verb]
  const plain = register === 'plain'
  const cell = f => {
    const i = FORMS.indexOf(f)
    const ko = plain ? w.koPlain[i] : f === 'present' ? `${w.ko[0]} / ${w.fut}` : w.ko[i]
    return `<td><span class="jp" lang="ja">${conjugatedHTML(conjugate(w, f, register))}</span><span class="ko">${ko}</span></td>`
  }
  const options = verbOptions(state.verb)
  const rule = plain ? '<div class="rule"><p>현재 긍정은 사전형이에요. 현재 부정은 ない, 과거 부정은 なかった로 끝나요.</p></div>' :
    `<div class="rule"><p>${ruleText(w)}</p>
      <span class="jp" lang="ja">${rubyHTML(w.ruby)} → ${rubyHTML(masuStem(w))} + ます</span></div>`
  const now = plain ? null : conjugate(w, 'present')
  return `
  <div class="picker">
    <button class="btn icon-only" data-act="prevVerb" aria-label="이전 동사" ${state.verb === 0 ? 'disabled' : ''}>${icon('left')}</button>
    <select data-act="pickVerb" aria-label="동사 고르기">${options}</select>
    <button class="btn icon-only" data-act="nextVerb" aria-label="다음 동사" ${state.verb >= openN - 1 ? 'disabled' : ''}>${icon('right')}</button>
  </div>
  <div class="panel">
    <div class="verbhead">${masuRow(w.ruby, { size: 'sm' })}<div><div class="vmean">${w.meaning}</div><div class="vgroup">${VERB_LEVELS[verbLevel(w)]} 동사 · ${GROUP_LABEL[w.group]}</div></div></div>
    ${registerToggle('verbRegister', register)}
    <table${plain ? ' class="plain-verb-table"' : ''}>
      <tr><th></th><th>긍정</th><th>부정</th></tr>
      <tr><th>${plain ? '현재' : '현재·미래'}</th>${cell('present')}${cell('negative')}</tr>
      <tr><th>과거</th>${cell('past')}${cell('pastNegative')}</tr>
    </table>
    ${rule}
    ${w.note ? `<div class="note">${w.note}</div>` : ''}
  </div>
  ${now ? `<div class="panel">
    <div class="hd">“${w.fut}”는 어떻게 말할까요</div>
    <div class="row"><span class="jp" lang="ja"><ruby>今<rt>いま</rt></ruby> ${rubyHTML(now.pairs)}</span><span class="dim">지금 ${w.ko[0]}</span></div>
    <div class="row"><span class="jp" lang="ja"><ruby>明日<rt>あした</rt></ruby> ${rubyHTML(now.pairs)}</span><span class="dim">내일 ${w.fut}</span></div>
    <div class="note">일본어에는 “~할 겁니다”만을 위한 형태가 없어요. 같은 ます형을 써도 明日(내일)처럼 미래를 나타내는 말이 있으면 미래의 일로 이해해요.</div>
  </div>` : ''}`
}

// ───── 문법 ─────
// {漢字|かんじ} → 후리가나
function furi(s) {
  return s.replace(/\{([^{}|]+)\|([^{}|]+)\}/g, '<ruby>$1<rt>$2</rt></ruby>')
}
const LEVELS = ['N5', 'N4', 'N3', 'N2', 'N1']

function grammarView() {
  const saved = progress.savedGrammar.filter(id => GRAMMAR.some(g => g.id === id))
  const lv = state.grammarLevel
  const tabs = [...LEVELS, 'saved'].map(l => {
    const n = l === 'saved' ? saved.length : GRAMMAR.filter(g => g.level === l).length
    return `<button class="${lv === l ? 'on' : ''}" data-act="grammarLevel" data-level="${l}">${l === 'saved' ? '★ 저장' : l}<span class="num">${n}</span></button>`
  }).join('')
  const ghero = `<div class="ghero">${mascot('think')}<div><h1>문법</h1><p>비슷한 표현을 비교하고, 어려운 표현은 ☆로 모아 두세요.</p></div></div>`
  const quizOpen = lv === 'saved' || isOpen('grammar', lv)
  const list = lv === 'saved' ? GRAMMAR.filter(g => saved.includes(g.id)) : GRAMMAR.filter(g => g.level === lv)
  const seen = list.filter(g => progress.seenGrammar.includes(g.id)).length
  const item = g => {
    const open = state.grammarOpen === g.id, star = saved.includes(g.id)
    const sim = (g.similar || []).map(id => GRAMMAR.find(x => x.id === id)).filter(Boolean)
    return `<div class="gitem${open ? ' open' : ''}${progress.seenGrammar.includes(g.id) ? ' seen' : ''}${(progress.master || {})['g:' + g.id] === 3 ? ' mastered' : ''}">
      <button class="ghead" data-act="grammarOpen" data-id="${g.id}" aria-expanded="${open}">
        <span class="gpattern" lang="ja">${furi(g.pattern)}</span>
        <span class="gmean">${g.meaning}</span>
        ${lv === 'saved' ? `<span class="glevel">${g.level}</span>` : ''}
      </button>
      ${open ? `<div class="gbody">
        <div class="gconnect"><b>접속</b>${g.connect}</div>
        <p class="gexplain">${g.explain}</p>
        ${g.examples.map(e => `<div class="gex"><span class="jp" lang="ja">${gMark(e.jp)}</span><span class="ko">${e.ko}</span></div>`).join('')}
        ${sim.length ? `<div class="gsim"><b>비슷한 문법 표현</b><div class="gsimlist">${sim.map(x => `<button class="gsimbtn" data-act="grammarJump" data-id="${x.id}"><span lang="ja">${furi(x.pattern)}</span><small>${x.level} · ${x.meaning}</small></button>`).join('')}</div>${g.diff ? `<p>${g.diff}</p>` : ''}</div>` : ''}
        <button class="btn gstar${star ? ' on' : ''}" data-act="grammarStar" data-id="${g.id}">${star ? '★ 저장됨' : '☆ 헷갈려요, 저장'}</button>
      </div>` : ''}
    </div>`
  }
  // 급수 화면은 주제별로 묶는다 (주제가 없는 옛 데이터는 한 묶음)
  const THEME_ORDER = ['기본 문장', '조사', '지시·존재', '활용', '시간·순서', '이유·원인', '목적·수단', '조건·가정', '역접·양보', '추측·전달', '의지·계획', '의무·허가·금지', '희망·권유·부탁', '변화·경험·시도', '비교·정도', '한정·강조', '주고받기', '경어', '상황·관점', '나열·예시']
  let items
  if (lv === 'saved' || !list.some(g => g.theme)) items = list.map(item).join('')
  else {
    const groups = THEME_ORDER.map(t => [t, list.filter(g => g.theme === t)]).filter(([, a]) => a.length)
    const rest = list.filter(g => !THEME_ORDER.includes(g.theme))
    if (rest.length) groups.push(['기타', rest])
    items = groups.map(([t, a]) => `<div class="gtheme"><b>${t}</b><span class="num">${a.filter(g => progress.seenGrammar.includes(g.id)).length} / ${a.length}</span></div>${a.map(item).join('')}`).join('')
  }
  const empty = lv === 'saved' && !list.length
    ? `<div class="gempty">${mascot('think')}<p>헷갈리는 문법에서 <b>☆ 저장</b>을 누르면 여기에 모여요</p></div>` : ''
  return `
  ${ghero}
  <div class="tabs gtabs">${tabs}</div>
  ${list.length ? `<div class="subbar"><p class="sub">${lv === 'saved' ? `저장한 문법 ${list.length}개` : `${lv} 문법 ${list.length}개 · 본 문법 <span class="num">${seen} / ${list.length}</span>`}</p>
    ${quizOpen ? `<button class="btn" data-act="grammarQuiz">${lv === 'saved' ? '저장한 문법 문제' : `${lv} 문법 문제`}</button>` : `<span class="quizlock">${LOCK}문제는 ${unlockHint('grammar', lv)}</span>`}</div>` : ''}
  <div class="panel glist">${items}${empty}</div>`
}

// ───── 단짝 고양이 ─────
// 쓰다듬으면 하는 말 (성격마다 조금씩 다르게)
const CAT_LINES = {
  mike: ['헷갈리는 건 내가 기억해 둘게', '한 교시만 하고 가자', '어제 틀린 문제부터 볼까', '같이 하면 금방이야'],
  kuro: ['흥, 오늘도 왔네', '틀린 문제는 다 적어 뒀어', '조금만 더 하면 수야'],
  shiro: ['천천히 해도 괜찮아', '느긋하게 읽어 보자', '쉬었다 가도 돼'],
  mikan: ['한 판 더 하자', '맞히면 나 점프한다', '오늘 기운 넘쳐'],
  moka: ['비슷한 표현부터 비교해 볼까', '오늘은 복습부터 어때', '차분히 하나씩'],
  hachi: ['달려 볼까', '오늘도 한 바퀴 돌자', '준비 운동은 끝났어'],
  gin: ['조용히, 꾸준히', '배운 게 하나씩 늘고 있어', '오늘도 수고했어'],
  tora: ['어려운 것도 덤벼 봐', '틀려도 다시 하면 돼', '오늘은 몇 개 맞힐까'],
  maru: ['조금만 하고 같이 쉬자', '동글동글, 오늘도 한 교시', '졸리면 문제 하나만'],
  sabi: ['저, 저기… 같이 공부할래?', '조용히 응원하고 있어', '오늘도 와 줘서 고마워'],
  mofu: ['폭신하게 시작해 보자', '천천히 와도 기다릴게', '오늘 배운 낱말, 나도 기억해 둘게'],
}
// 오늘의 교정: 날마다 헷갈리는 문법 짝 하나를 단짝이 문제로 내 준다 (홈에서 바로 풀기)
function todayCorrection() {
  const openG = id => { const x = GRAMMAR.find(y => y.id === id); return x && isOpen('grammar', x.level) ? x : null }
  const pool = []
  for (const g of GRAMMAR) {
    if (!isOpen('grammar', g.level) || !g.diff) continue
    const sims = (g.similar || []).map(openG).filter(Boolean)
    g.examples.forEach((e, ei) => { const opts = gfPicks(g, ei); if (opts) pool.push({ g, e, ei, ans: opts[0], opts, sims }) })
  }
  if (!pool.length) return null
  const d = todayStr(), seed = [...d].reduce((n, ch) => (n * 37 + ch.charCodeAt(0)) % 100019, 11)
  const c = pool[seed % pool.length], opts = c.opts.slice(0, 3)
  if (seed % 2) opts.reverse()
  return { ...c, opts, key: `gf:${c.g.id}:${c.ei}` }
}
// 오늘의 교정 해설: 화면에 나온 보기만 다룬다 (정답 문법의 뜻·설명 + 오답 이유)
function fixExplain(c) {
  if (c.key === 'gf:n5_dake:0') return "だけ는 '~만'이에요. しか는 뒤에 부정이 와야 해서 しか飲みません이 돼요. でも는 '~라도'라는 뜻이라 여기에 맞지 않아요."
  const head = `<b lang="ja">${furi(c.g.pattern)}</b> ${c.g.meaning}. ${c.g.explain}`
  const why = c.opts.filter(o => o !== c.ans).map(o => nuanceOf(c.key, o).why).filter(Boolean)
  return [head, ...why].join('<br>')
}
function correctionCardHTML() {
  const c = todayCorrection()
  if (!c) return ''
  const done = state.fixDone
  const sent = furi(c.e.jp.replace(/［[^［］]*］/, '<span class="blank">（　　）</span>'))
  const fresh = state.fixFresh
  state.fixFresh = false
  const prompts = ['빈칸에 뭐가 들어갈까?', '맞았어. 이 문장에는 그 표현이 맞아.', '정답을 확인해 봐. 내일 쪽지 시험에 나와.']
  const activePrompt = done ? (done.ok ? 1 : 2) : 0
  const btns = c.opts.map((o, i) => {
    const cls = done ? (o === c.ans ? ' ok' : i === done.i ? ' miss' : '') : ''
    return `<button class="choice fixopt${cls}" data-act="fixPick" data-i="${i}" lang="ja" ${done ? 'disabled' : ''}>${answerLabel(furi(o), cls === ' ok', ' fixopt-label')}${cls === ' miss' ? slashSVG() : ''}</button>`
  }).join('')
  return `<div class="panel fixcard${fresh ? done.ok ? ' fix-right' : ' fix-wrong' : ''}">
    <div class="fixhead">${mascot(done ? (done.ok ? 'cheer' : 'sad') : 'think', 'fixcat')}<div><div class="eyebrow">${buddy().name}의 오늘의 교정</div><div class="fixprompts">${prompts.map((prompt, i) => `<b${i === activePrompt ? '' : ' aria-hidden="true"'}>${prompt}</b>`).join('')}</div></div></div>
    <div class="gsent fixsent" lang="ja">${sent}</div><p class="fixko">${c.e.ko}</p>
    <div class="fixopts">${btns}</div>
    ${done ? `<p class="fixdiff">${fixExplain(c)}</p><div class="actions"><button class="btn pri" data-act="startFix">교정 10문제 더 풀기</button></div>` : ''}
  </div>`
}
// 교정 10문제: 헷갈리는 짝이 오답으로 나오는 빈칸 문제만, 틀렸던 것 먼저
function buildFixQuiz() {
  const keys = GRAMMAR.filter(g => isOpen('grammar', g.level) && (g.similar || []).length).flatMap(g => g.examples.map((x, i) => x.jp.includes('［') && gfPicks(g, i) ? `gf:${g.id}:${i}` : null).filter(Boolean))
  return pickKeys(progress.wrongGrammar, keys).map(k => { const q = makeGrammarQuestion(k); q.mode = 'grammar'; return q })
}
// 편입 시험(편입 시험): 단계마다 한자 1 + 문법 1, 맞힌 비율로 건너뛸 단계를 정한다
const PLACE_TIERS = [
  { kanji: 2, lv: 'N5', to: 'e3', label: '초등학교 3학년 1학기' },
  { kanji: 4, lv: 'N4', to: 'e5', label: '초등학교 5학년 1학기' },
  { kanji: 6, lv: 'N4', to: 'm1', label: '중학교 1학년 1학기' },
  { kanji: 8, lv: 'N3', to: 'm3', label: '중학교 3학년 1학기' },
  { kanji: 9, lv: 'N3', to: 'h1', label: '고등학교 1학년 1학기' },
  { kanji: 12, lv: 'N2', to: 'h3', label: '고등학교 3학년 1학기' },
]
function buildPlacement() {
  const out = []
  PLACE_TIERS.forEach((t, ti) => {
    const kk = t.kanji >= 10 ? highKanjiKeys([HK_GRADE[t.kanji]]).filter(k => k.endsWith(':r')) : kanjiPool(t.kanji).flatMap(c => readIndexes(c, t.kanji).map(i => `r:${c}:${i}`))
    const gk = GRAMMAR.filter(g => g.level === t.lv).flatMap(g => g.examples.map((x, i) => x.jp.includes('［') && gfPicks(g, i) ? `gf:${g.id}:${i}` : null).filter(Boolean))
    for (const k of [shuffle(kk)[0], shuffle(gk)[0]]) { const q = k && questionFromKey(k); if (q) { q.tier = ti; out.push(q) } }
  })
  return out
}
function applyPlacement(qz) {
  // 한 번 틀렸다고 멈추지 않는다: 거기까지 네 문제 중 세 문제꼴로 맞혔고 그 단계를 다 맞혔으면 인정, 한 단계를 다 틀리면 멈춘다
  let reached = -1, right = 0, n = 0
  for (let ti = 0; ti < PLACE_TIERS.length; ti++) {
    const qs = qz.list.filter(q => q.tier === ti), ok = qs.filter(q => !qz.missed.includes(q)).length
    right += ok; n += qs.length
    if (!qs.length || !ok) break
    if (ok === qs.length && right / n >= 0.75) reached = ti
  }
  // 배치된 학년보다 높은 단계에서 틀린 문제는 쪽지 시험에 넣지 않는다
  const over = qz.missed.filter(q => q.tier > Math.max(reached, 0))
  for (const q of over) {
    if (progress.review) delete progress.review[q.key]
    if (progress.hist) delete progress.hist[q.key]
    for (const f of ['wrong', 'wrongKanji', 'wrongGrammar']) progress[f] = progress[f].filter(k => k !== q.key)
  }
  qz.missed = qz.missed.filter(q => !over.includes(q))
  progress.placed = true
  if (reached < 0) { saveProgress(); return { label: '초등학교 1학년 1학기', skipped: 0, excluded: over.length } }
  const t = PLACE_TIERS[reached], idx = stageIndex(t.to)
  let skipped = 0
  for (let i = 0; i < idx; i++) if (!stageCleared(STAGES[i].id)) { progress.stages[STAGES[i].id] = 1; skipped++ }
  for (const sc of SCHOOLS) if (stageCleared(sc.stages[sc.stages.length - 1].id) && !progress.graduated.includes(sc.id)) progress.graduated.push(sc.id)
  checkBadges(); saveProgress()
  return { label: t.label, skipped, excluded: over.length }
}
// 편입한 날: 처음 공부한 날 (기록이 없으면 앱을 처음 연 날)
function enrolledText() {
  if (!progress.enrolled) { progress.enrolled = [...(progress.studyDays || [])].sort()[0] || todayStr(); saveProgress() }
  const [y, m, d] = progress.enrolled.split('-').map(Number); return `${y}년 ${m}월 ${d}일`
}
// 졸업 사진: 반 친구 11마리
function gradPhotoHTML() {
  return `<figure class="gradphoto"><div class="gp-scene"><img class="gp-bg" src="${IMAGES.kanji}" alt="">${CATS.map((c, i) => `<img class="gp-cat" style="--i:${i}" src="${uniFace(c.id, 'high', i % 3 === 1 ? 'cheer' : i % 3 === 2 ? 'party' : 'mascot')}" alt="${c.name}">`).join('')}</div><figcaption>미묘학교 졸업 사진</figcaption></figure>`
}
function wrongReviewRows(missed) {
  const seen = new Set(), text = document.createElement('div')
  return missed.map(q => {
    text.innerHTML = q.review || ''
    const label = text.textContent.replace(/\s+/g, ' ').trim()
    if (!label || seen.has(label)) return ''
    seen.add(label)
    return `<div class="row wrongrow">${q.review}</div>`
  }).join('')
}
function placeDoneView(qz) {
  const p = qz.place, [school, ...rest] = p.label.split(' ')
  const list = qz.missed.length ? `<div class="row">내일 쪽지 시험에는 편입할 학기까지의 ${qz.missed.length}문제가 나와요</div>${wrongReviewRows(qz.missed)}` : ''
  const excluded = p.excluded ? `<div class="row">윗학기에서 틀린 ${p.excluded}문제는 그 학년에서 배워요</div>` : ''
  return `<div class="panel">
    <div class="placedone">${mascot('cheer')}
      <small>${qz.list.length}문제 중 ${qz.right}개 정답 · 편입할 학기</small>
      <h1><span>${school}</span> <span>${rest.join(' ')}</span></h1>
      <p>${p.skipped ? `앞의 ${p.skipped}칸은 통과로 했어요<br>성적은 「미」, 다시 봐서 올릴 수 있어요` : '처음부터 차근차근 시작해요'}</p>
      <button class="btn pri" data-act="questContinue">이 학기로 편입하기</button>
      <button class="btn" data-go="home">홈으로</button>
    </div>
    ${rewardsHTML(qz)}${list}${excluded}
  </div>`
}

// ───── 오늘의 숙제 · 복습 · 모의고사 · 성적표 ─────
function finishedLessons(t) { return t.homeworkRule === 2 ? Math.max(0, t.quizzes - (t.reviews || 0)) : t.quizzes }
const MISSIONS = [
  { id: 'cards10', label: '단어 카드 10장 보기', need: 10, get: t => t.cards },
  { id: 'cards20', label: '단어 카드 20장 보기', need: 20, get: t => t.cards },
  { id: 'quiz1', label: '수업 한 번 끝내기', need: 1, get: finishedLessons },
  { id: 'quiz2', label: '수업 두 번 끝내기', need: 2, get: finishedLessons },
  { id: 'correct15', label: '정답 15개 맞히기', need: 15, get: t => t.correct },
  { id: 'correct30', label: '정답 30개 맞히기', need: 30, get: t => t.correct },
  { id: 'scene1', label: '회화 장면 하나 열어 보기', need: 1, get: t => t.scenes || 0 },
  { id: 'grammar3', label: '문법 3개 펼쳐 보기', need: 3, get: t => t.grammar },
  { id: 'stage1', label: '한 학기 통과하기', need: 1, get: t => t.stages },
  { id: 'review1', label: '오늘 쪽지 시험 보기', need: 1, get: t => t.reviews || Number(t.homeworkRule !== 2 && dueKeys().length === 0) },
]
// 처음 뽑은 오늘의 숙제를 저장해 복습 문제가 바뀌어도 그대로 보여 준다.
function todayMissions(t = todayStats()) {
  const saved = Array.isArray(t.missions) ? [...new Set(t.missions)].map(id => MISSIONS.find(m => m.id === id)).filter(Boolean).slice(0, 3) : []
  if (saved.length) return saved
  const extra = Math.floor(Date.parse(t.date) / 86400000) % 2 === 0 ? 'quiz2' : 'stage1'
  const ids = [...(dueKeys().length || t.reviews ? ['review1'] : []), 'quiz1', extra]
  t.missions = ids
  t.homeworkRule = 2
  saveProgress()
  return ids.map(id => MISSIONS.find(m => m.id === id))
}
function missionsHTML(t) {
  const ms = todayMissions(t), done = ms.filter(m => m.get(t) >= m.need).length
  const rows = ms.map(m => {
    const count = m.get(t)
    if (count >= m.need) return `<div class="goal"><span>${m.label}</span>
      <svg class="check" viewBox="0 0 24 24" role="img" aria-label="완료"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div>`
    return `<div class="goal"><span>${m.label}</span><span class="num">${count} / ${m.need}</span>
      <div class="bar" aria-hidden="true"><i style="width:${count / m.need * 100}%"></i></div></div>`
  }).join('')
  const chest = t.chest ? `<div class="chestrow open"><span class="chest" lang="ja">花</span><span>선생님 도장을 받았어요</span></div>`
    : done === ms.length ? `<div class="chestrow ready"><span class="chest shake" lang="ja">花</span><button class="btn pri" data-act="openChest">숙제 검사 받기</button></div>`
    : `<div class="chestrow"><span class="chest locked" lang="ja">花</span><span>숙제를 다 하면 선생님이 도장을 찍어 줘요</span></div>`
  return `<div class="panel goals"><div class="eyebrow">오늘의 숙제 <span class="num">· ${done} / ${ms.length}</span></div>
    ${rows}${chest}</div>`
}
// 쪽지 시험(간격 반복): 틀린 문제가 1일 · 3일 · 7일 · 30일 뒤에 돌아온다. 자신 있게 틀린 답을 먼저 낸다
function dueKeys() {
  const rv = progress.review || {}, today = todayStr()
  return reviewKeys().filter(k => rv[k].due <= today)
    .sort((a, b) => (rv[b].sure ? 1 : 0) - (rv[a].sure ? 1 : 0) || rv[a].due.localeCompare(rv[b].due))
}
function dueQuestions(limit) {
  const questions = []
  for (const key of dueKeys()) {
    const q = questionFromKey(key)
    if (q) questions.push(q)
    if (questions.length === limit) break
  }
  return questions
}
function reviewKeys() { return Object.keys(progress.review || {}).filter(keyAlive) }
// 감수에서 빠진 문제는 쪽지 시험에 내지 않는다
function keyAlive(k) {
  const p = k.split(':')
  if (/^g[abcfjo]:/.test(k)) { const g = grammarById(p[1]); return !!g && grammarKeys(g).includes(k) }
  if (/^t[wmb]:/.test(k)) return !!talkQ(p[1], p[2])[p[0]]
  if (/^o[mwf]:/.test(k)) return !!onoQ(p[1])[p[0]]
  if (p[0] === 'hg') return !!hsSplitSource(k)
  if (p[0] === 'hs') return !!hsTable()[p[1]]?.firm
  if (p[0] === 'r') return !!KANJI[p[1]]?.examples[p[2]]
  if (p[0] === 'm') return !!KANJI[p[1]]
  return true
}
const REVIEW_GAPS = [1, 3, 7, 30]   // 틀린 뒤 1일, 그다음 맞힐 때마다 3일 · 7일 · 30일
function reviewCardHTML() {
  const rv = progress.review || {}, all = reviewKeys().map(k => rv[k]), due = dueKeys().length
  const lv = [all.filter(r => r.step === 0).length, all.filter(r => r.step === 1).length, all.filter(r => r.step >= 2).length], sure = all.filter(r => r.sure).length
  if (!due) {
    const date = todayStr(1), tomorrow = all.filter(r => r.due === date).length
    return `<div class="panel challenge rvcard"><p class="rvcard-summary"><b>쪽지 시험</b> · 오늘 볼 문제 없음${tomorrow ? ` · <span>내일 ${tomorrow}문제</span>` : ''} <span>· 미묘 ${lv[0]} · 거의 ${lv[1]} · 확실 ${lv[2]}</span></p></div>`
  }
  return `<div class="panel challenge rvcard due"><div class="eyebrow">쪽지 시험${sure ? ` <span class="num">· 잘못 알던 답 ${sure}</span>` : ''}</div>
    <div class="chbig"><b class="num">${due}</b><span>오늘 볼 문제</span></div>
    <div class="memlv"><span class="w">미묘 ${lv[0]}</span><span class="m">거의 ${lv[1]}</span><span class="s">확실 ${lv[2]}</span></div>
    <button class="btn pri" data-act="startReview">쪽지 시험 보기</button>
    <p class="chnote">틀린 문제는 다음 날 다시 나와요. 맞힐 때마다 3일, 7일, 30일 뒤에 다시 나오고, 네 번째 정답으로 복습을 마쳐요</p></div>`
}
const PASS_LINE = { N5: 80, N4: 90, N3: 95, N2: 90, N1: 100 }
function mockCardHTML() {
  const btns = LEVELS.slice().reverse().map(l => { const open = isOpen('grammar', l), best = (progress.mock || {})[l]
    return `<button class="mockbtn${open ? '' : ' locked'}${best >= PASS_LINE[l] ? ' passed' : ''}" data-act="startMock" data-level="${l}" ${open ? '' : 'aria-disabled="true"'}>${open ? '' : LOCK}<b>${l}</b><small>${best != null ? best + '점' : open ? '보기' : '잠김'}</small></button>` }).join('')
  return `<div class="panel challenge"><div class="eyebrow">실력 체크 <span class="num">· 문자·문법 30문제</span></div>
    <div class="mockbtns">${btns}</div><p class="locknote unlock-note" role="status"></p><p class="chnote">문자·문법만 점검해요(독해·청해 없음) · 합격선 수준이면 合 도장</p></div>`
}
// 모의고사 점수: 180점으로 환산, 합격선과 영역 최저점(3분의 1) 모두 넘으면 합격 예상
function mockScore(qz) {
  const secs = ['문자', '문법', '표현'].map(s => { const a = qz.list.filter(q => q.section === s); return { s, n: a.length, r: a.filter(q => !qz.missed.includes(q)).length } })
  const score = Math.round(qz.right / qz.list.length * 180)
  const pass = score >= PASS_LINE[state.mockLevel] && secs.every(x => !x.n || x.r / x.n >= 1 / 3)
  return { score, pass, secs, line: PASS_LINE[state.mockLevel] }
}
function mockResultHTML(m) {
  return `<div class="mockres${m.pass ? ' pass' : ''}">
    <div class="mockscore"><b class="num">${m.score}</b><span>/ 180</span>${m.pass ? '<span class="hanko passmark" lang="ja">合</span>' : ''}</div>
    <p>${m.pass ? `문자·문법은 ${state.mockLevel} 합격선 수준이에요 (${m.line}점)` : `합격선 ${m.line}점까지 ${Math.max(0, m.line - m.score)}점 · 조금만 더`}</p>
    <p class="chnote">180점 만점으로 바꾼 점수예요 · 실제 시험의 독해·청해는 들어 있지 않아요</p>
    <div class="mocksecs">${m.secs.filter(x => x.n).map(x => `<div><span>${x.s}</span><b class="num">${x.r} / ${x.n}</b><i style="width:${x.n ? x.r / x.n * 100 : 0}%"></i></div>`).join('')}</div></div>`
}
function masterCount(prefix) { return Object.entries(progress.master || {}).filter(([k, v]) => v === 3 && k.startsWith(prefix)).length }

// 졸업 성적표: 그림으로 그려 길게 눌러 저장하거나 공유
async function showReportCard(schoolId) {
  const sc = schoolOf(schoolId) || SCHOOLS[0], stages = STAGES.filter(s => s.school === sc.id)
  // 학년마다 한 줄: 1학기 · 2학기 성적 (졸업 시험은 한 칸)
  const rows = []
  for (const st of stages) { const key = st.grade || st.name, row = rows.find(x => x.key === key); row ? row.list.push(st) : rows.push({ key, list: [st] }) }
  const marks = stages.map(st => progress.stages[st.id] || 0), done = marks.every(n => n)
  const grown = growth()
  const stats = [['성적', [3, 2, 1].map(n => `${gradeOf(n)} ${marks.filter(m => m === n).length}`).join(' · ')], ['이번 달 출석', `${monthDays().length}일`], ['고친 답', `${grown.fixed}문제`], ['상장', `${progress.badges.length}개`]]
  const L = 120, R = 960, T = 440, HEAD = 76, RH = 96, tableEnd = T + HEAD + rows.length * RH, statTop = tableEnd + 60
  const W = 1080, H = statTop + 500, c = document.createElement('canvas'); c.width = W; c.height = H
  const g = c.getContext('2d')
  const load = src => new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src })
  try { await Promise.all([document.fonts.load('700 110px "Noto Serif JP"', '成績表卒'), document.fonts.load('44px Jua', '성적표')]); await document.fonts.ready } catch { /* 글꼴 없이 */ }
  const cat = await load(catImage(buddy(), sc.id))
  const text = (t, x, y, size, color, align = 'center', font = 'Jua, sans-serif') => { g.font = `${size}px ${font}`; g.fillStyle = color; g.textAlign = align; g.fillText(t, x, y) }
  g.fillStyle = '#fff9f0'; g.fillRect(0, 0, W, H)
  g.strokeStyle = '#c9a45c'; g.lineWidth = 10; g.strokeRect(40, 40, W - 80, H - 80)
  g.strokeStyle = '#e2c88f'; g.lineWidth = 3; g.strokeRect(62, 62, W - 124, H - 124)
  g.font = '700 110px "Noto Serif JP", "Yu Mincho", serif'; g.fillStyle = '#3a2e1f'; g.textAlign = 'center'; g.fillText('成績表', W / 2, 220)
  text(`미묘학교 ${sc.name} 성적표`, W / 2, 300, 48, '#3a2e1f')
  text(done ? `${sc.name} 과정을 모두 마쳤어요` : rankName(), W / 2, 362, 34, '#7a5c2e')
  // 표
  const c1 = L + 300, mid = (c1 + R) / 2
  g.fillStyle = '#fbeed8'; g.fillRect(L, T, R - L, HEAD); g.fillRect(L, T, c1 - L, tableEnd - T)
  text('1학기', (c1 + mid) / 2, T + 50, 34, '#7a5c2e'); text('2학기', (mid + R) / 2, T + 50, 34, '#7a5c2e')
  g.strokeStyle = '#dcc08a'; g.lineWidth = 2; g.strokeRect(L, T, R - L, tableEnd - T)
  const line = (x1, y1, x2, y2) => { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke() }
  line(c1, T, c1, tableEnd)
  const MARK = { 3: '#c9365f', 2: '#8a5a00', 1: '#6f6578' }
  rows.forEach((row, i) => {
    const y = T + HEAD + i * RH
    line(L, y, R, y); if (row.list.length > 1) line(mid, y, mid, y + RH)
    text(row.key, (L + c1) / 2, y + 63, 42, '#3a2e1f')
    row.list.forEach((st, k) => {
      const n = progress.stages[st.id] || 0, x = row.list.length > 1 ? (k ? (mid + R) / 2 : (c1 + mid) / 2) : (c1 + R) / 2
      text(n ? gradeOf(n) : '·', x, y + 66, 50, n ? MARK[n] : '#b8a98e')
    })
  })
  line(mid, T, mid, T + HEAD)
  stats.forEach(([k, v], i) => { const y = statTop + 60 + i * 70; text(k, L, y, 38, '#7a5c2e', 'left'); text(v, 620, y, 40, '#3a2e1f', 'right') })
  if (cat) g.drawImage(cat, R - 300, statTop, 300, 300)
  // 도장: 졸업 시험까지 모두 통과했을 때만
  if (done) {
    g.save(); g.translate(W - 190, 200); g.rotate(-0.2)
    g.strokeStyle = '#d2402e'; g.lineWidth = 8; g.beginPath(); g.arc(0, 0, 84, 0, Math.PI * 2); g.stroke()
    g.fillStyle = '#d2402e'; g.textAlign = 'center'; g.font = '700 92px "Noto Serif JP", serif'; g.fillText('卒', 0, 33); g.restore()
  }
  text(new Date().toLocaleDateString('ko-KR'), L, H - 110, 32, '#7a5c2e', 'left'); text('미묘한 일본어', R, H - 110, 32, '#7a5c2e', 'right')
  const url = c.toDataURL('image/png')
  const el = document.createElement('div')
  el.className = 'rcover'
  overlayHistory.set(el, history.state)
  el.innerHTML = `<div class="rcbox"><img src="${url}" alt="${sc.name} 성적표"><p>그림을 길게 눌러 사진에 저장할 수 있어요</p>
    <div class="actions"><button class="btn pri" data-rc="share">공유하기</button><button class="btn" data-rc="close">닫기</button></div></div>`
  document.body.appendChild(el)
  el.addEventListener('click', async e => {
    const b = e.target.closest('[data-rc]')
    if (!b && e.target !== el) return
    if (!b || b.dataset.rc === 'close') { el.remove(); return }
    try {
      const blob = await (await fetch(url)).blob(), file = new File([blob], `seiseki-${sc.id}.png`, { type: 'image/png' })
      if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: '미묘한 일본어 성적표' })
      else { const a = document.createElement('a'); a.href = url; a.download = file.name; a.click() }
    } catch { /* 공유 취소 */ }
  })
}

// ───── 회화 ─────
function talkLineOf(key) { const [, sid, i] = key.split(':'); const s = talkScene(sid); return s && s.lines[Number(i)] }
// 문장 하나라도 퀴즈에서 맞히면 '익힘'
function talkLearned(sid, i) { return ['tw', 'tm', 'tb'].some(t => progress.learnedTalk.includes(`${t}:${sid}:${i}`)) }
function talkSeenCount(s) { return s.lines.filter((_, i) => talkLearned(s.id, i)).length }

function talkView() {
  const scenes = typeof TALK === 'undefined' ? [] : TALK
  const stamps = Object.keys(progress.talkStamps).length
  const head = `<div class="ghero thero">${mascot('mascot')}<div><h1>회화</h1><p>여행과 생활에서 바로 쓰는 문장<br>장면 시험을 통과하면 도장을 찍어요</p></div></div>`
  if (!state.talkScene || !talkScene(state.talkScene)) {
    const board = scenes.map(s => `<span class="tcell${progress.talkStamps[s.id] ? ' on' : ''}" title="${s.name}"><span class="tstamp" lang="ja">${s.mark}</span></span>`).join('')
    const cards = scenes.map(s => {
      const seen = talkSeenCount(s), st = progress.talkStamps[s.id]
      return `<button class="tscene${st ? ' stamped' : ''}" data-act="talkOpen" data-id="${s.id}">
        <span class="tmark" lang="ja">${s.mark}</span>
        <span class="tbody"><b>${s.name}</b><small>${s.desc}</small><span class="tprog"><i style="width:${seen / s.lines.length * 100}%"></i></span></span>
        ${st ? '<span class="tdone" lang="ja">済</span>' : `<span class="num tcount">${seen}/${s.lines.length}</span>`}</button>`
    }).join('')
    return `${head}
    <div class="panel tboard"><div class="eyebrow">회화 도장판 <span class="num">· ${stamps} / ${scenes.length}</span></div><div class="tgrid">${board}</div>
      <div class="hint">장면마다 시험 10문제 중 8개 이상 맞히면 도장이 찍혀요</div></div>
    <div class="subbar"><p class="sub">장면 ${scenes.length}개 · 문장 ${scenes.reduce((n, s) => n + s.lines.length, 0)}개</p><button class="btn" data-act="talkQuiz">모든 장면 문제</button></div>
    <div class="tscenes">${cards}</div>`
  }
  const s = talkScene(state.talkScene), st = progress.talkStamps[s.id]
  const lines = s.lines.map((l, i) => {
    const jp = state.showCasual && l.casual ? l.casual : l.jp
    const seen = talkLearned(s.id, i)
    return `<div class="tline ${l.who}${seen ? ' seen' : ''}">
      <div class="twho">${l.who === 'me' ? '나' : '상대'} · ${l.when}</div>
      <div class="tbubble">
        <span class="jp" lang="ja">${furi(jp)}</span>
        <span class="ko">${l.ko}</span>
        ${l.note ? `<span class="tnote">${l.note}</span>` : ''}
      </div></div>`
  }).join('')
  return `
  <div class="tdetailhead"><button class="btn icon-only" data-act="talkBack" aria-label="장면 목록으로">${icon('left')}</button>
    <span class="tmark" lang="ja">${s.mark}</span><div><b>${s.name}</b><small>${s.desc}</small></div>${st ? '<span class="tdone" lang="ja">済</span>' : ''}</div>
  <div class="subbar"><button class="btn${state.showCasual ? ' on' : ''}" data-act="talkCasual">${state.showCasual ? '존댓말로 보기' : '반말로 보기'}</button><button class="btn pri" data-act="talkQuiz">${st ? '장면 시험 다시' : '장면 시험 · 도장 받기'}</button></div>
  <div class="panel tlines">${lines}</div>
  <p class="locknote">시험에서 맞힌 문장에는 '익힘'이 표시돼요</p>`
}

// ───── 퀘스트 지도 ─────
// 학교 건물 아이콘: 초등학교 → 중학교 → 고등학교로 갈수록 커진다 (창문은 칸 색으로 비워 보이게)
const SCHOOL_ICON = {
  elem: '<svg class="schoolsvg" viewBox="0 0 24 24" aria-hidden="true"><path class="wall" d="M4 12h16v9H4z"/><path class="wall" d="M9 12V8.2L12 5l3 3.2V12z"/><path class="flag" d="M12 5V1.6"/><path class="wall" d="M12 1.6h3.2L12 3.4z"/><circle class="win" cx="12" cy="9.3" r="1.25"/><rect class="win" x="5.8" y="14" width="2.6" height="2.4" rx=".4"/><rect class="win" x="15.6" y="14" width="2.6" height="2.4" rx=".4"/><rect class="win" x="10.6" y="16.4" width="2.8" height="4.6" rx=".4"/></svg>',
  mid: '<svg class="schoolsvg" viewBox="0 0 24 24" aria-hidden="true"><path class="wall" d="M2.5 10h19v11h-19z"/><path class="wall" d="M9.2 10V6.3L12 3.5l2.8 2.8V10z"/><circle class="win" cx="12" cy="7.4" r="1.25"/><rect class="win" x="4.2" y="12" width="2.4" height="2.2" rx=".4"/><rect class="win" x="8.1" y="12" width="2.4" height="2.2" rx=".4"/><rect class="win" x="13.5" y="12" width="2.4" height="2.2" rx=".4"/><rect class="win" x="17.4" y="12" width="2.4" height="2.2" rx=".4"/><rect class="win" x="4.2" y="16" width="2.4" height="2.2" rx=".4"/><rect class="win" x="17.4" y="16" width="2.4" height="2.2" rx=".4"/><rect class="win" x="10.6" y="16.2" width="2.8" height="4.8" rx=".4"/></svg>',
  high: '<svg class="schoolsvg" viewBox="0 0 24 24" aria-hidden="true"><path class="wall" d="M1.5 9.5h21V21h-21z"/><path class="wall" d="M9.4 9.5V4h5.2v5.5z"/><path class="wall" d="M8.8 4.2 12 1.2l3.2 3z"/><circle class="win" cx="12" cy="6.4" r="1.3"/><rect class="win" x="3.2" y="11.4" width="2.2" height="2.1" rx=".4"/><rect class="win" x="6.8" y="11.4" width="2.2" height="2.1" rx=".4"/><rect class="win" x="15" y="11.4" width="2.2" height="2.1" rx=".4"/><rect class="win" x="18.6" y="11.4" width="2.2" height="2.1" rx=".4"/><rect class="win" x="3.2" y="15" width="2.2" height="2.1" rx=".4"/><rect class="win" x="6.8" y="15" width="2.2" height="2.1" rx=".4"/><rect class="win" x="15" y="15" width="2.2" height="2.1" rx=".4"/><rect class="win" x="18.6" y="15" width="2.2" height="2.1" rx=".4"/><rect class="win" x="10.5" y="15.6" width="3" height="5.4" rx=".4"/></svg>',
}
function schoolIcon(id) { return SCHOOL_ICON[id] || SCHOOL_ICON.elem }

const LOCK = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 11V7a5 5 0 0 1 10 0v4 M5 11h14v10H5z"/></svg>'
function starsHTML(n) { return n ? `<span class="gmark g${n}" aria-label="성적 ${gradeOf(n)}">${gradeOf(n)}</span>` : '' }

function questMore(action, expanded, label, remaining, unit = '개') {
  if (!remaining) return ''
  return `<button type="button" class="quest-more" data-act="${action}" aria-expanded="${expanded}"${expanded ? ` aria-label="${label} 접기"` : ''}>${expanded ? '접기' : `${label} ${remaining}${unit} · 모두 보기`}</button>`
}

function fixMarkRows(marks, earned = false) {
  return `<ul class="fixmark-list">${marks.map(([key, mark]) => {
    const label = questionFromKey(key)?.review || '예전 문제'
    return `<li class="fixmark-row${mark.sure ? ' special' : ''}">
      <span class="repair-stamp" aria-hidden="true">고침</span>
      <span class="fixmark-copy">${label}${earned ? ' <span>고쳤어요</span>' : ''}${mark.sure ? ' <small>특별 자국</small>' : ''}</span>
    </li>`
  }).join('')}</ul>`
}

function fixMarksCard() {
  const marks = Object.entries(progress.fixMarks).filter(([, mark]) => typeof mark?.on === 'string')
  const expanded = !!state.questFixMarksExpanded
  if (expanded) marks.sort((a, b) => b[1].on.localeCompare(a[1].on))
  return `<section class="panel fixmarks">
    <button class="fixmarks-toggle" data-act="questFixMarks" aria-expanded="${expanded}" aria-controls="quest-fixmarks-list">
      <b>고친 자국 <span class="num">${marks.length}개</span></b>${icon('right')}
    </button>
    <div id="quest-fixmarks-list"${expanded ? '' : ' hidden'}>${expanded ? (marks.length ? fixMarkRows(marks) : '<p class="fixmarks-empty">쪽지 시험에서 틀렸던 문제를 다른 날 두 번째로 맞히면 자국이 남아요.</p>') : ''}</div>
  </section>`
}

function questView() {
  const cur = currentStageIndex(), curSt = STAGES[cur], curSc = schoolOf(curSt.school)
  const totalStars = STAGES.reduce((n, s) => n + stageStars(s.id), 0)
  const lockedCats = CATS.filter(c => !catOpen(c))
  const visibleCats = state.questCatsExpanded ? CATS : CATS.filter(c => catOpen(c) || c === lockedCats[0])
  const received = earnedBadges()
  const lockedBadges = BADGES.filter(b => !progress.badges.includes(b.id))
  const visibleLockedBadges = state.questBadgesExpanded ? lockedBadges : lockedBadges.slice(0, 3)
  const schools = SCHOOLS.map((s, si) => {
    const first = STAGES.findIndex(x => x.school === s.id)
    const color = `--c:var(--${s.color});--cd:var(--${s.color}-d);--ct:var(--${s.color}-t)`
    if (!stageUnlocked(first)) {
      return `<section class="school locked" style="${color}">
        <div class="schoolhd"><span class="smark">${schoolIcon(s.id)}</span><div><b>${s.name}</b><small>${SCHOOLS[si - 1].name} 졸업 시험을 통과하면 열려요</small></div>${LOCK}</div>
        <div class="reward">통과하면 받는 것 · ${s.reward}</div></section>`
    }
    const done = s.stages.filter(x => stageStars(x.id)).length
    const grad = done === s.stages.length
    // 성적표 칸: 줄은 학년, 칸은 1학기·2학기. 졸업 시험은 맨 아래 한 줄
    const cell = (st) => {
      const gi = first + s.stages.indexOf(st), open = stageUnlocked(gi), stars = stageStars(st.id), here = gi === cur && !grad
      const cls = ['rcell', stars ? 'clear' : here ? 'here' : open ? 'open' : 'lock'].join(' ')
      const tm = st.boss || !open ? null : st.id === 'e1' ? { n: TEXTBOOK_KEYS.length, met: textbookCounts().read } : termMet(st)
      const metHTML = tm && tm.n ? `<small class="rmet">${tm.met} / ${tm.n}${st.school === 'high' ? '개' : '자'}</small>` : ''
      const inner = stars ? starsHTML(stars) : here ? '<span class="rgo">시작</span>' : open ? '<span class="rgo">풀기</span>' : LOCK
      const label = st.boss ? `${s.name} 졸업 시험` : `${s.name} ${st.name}${st.id === 'e1' ? ' 교과서' : ''}`
      return `<button class="${cls}" data-act="${st.id === 'e1' ? 'openTextbook' : 'startStage'}" data-id="${st.id}" ${open ? '' : 'disabled'} aria-label="${label}${stars ? ' 성적 ' + gradeOf(stars) : ''}">${st.boss ? `<span class="rboss"><span lang="ja">卒</span> 졸업 시험</span>` : ''}${inner}${metHTML}</button>`
    }
    const grades = []
    for (const st of s.stages) {
      if (st.boss) continue
      let row = grades.find(r => r.grade === st.grade)
      if (!row) grades.push(row = { grade: st.grade, terms: [] })
      row.terms[st.term - 1] = st
    }
    const boss = s.stages.find(st => st.boss)
    const rows = grades.map(r => `<div class="rrow"><span class="rgrade">${r.grade}</span>${r.terms.map(cell).join('')}</div>`).join('')
    const hereHere = !grad && curSt.school === s.id
    return `<section class="school${grad ? ' grad' : ''}" style="${color}">
      <div class="schoolhd"><span class="smark">${schoolIcon(s.id)}</span><div><b>${s.name}</b><small>${grad ? '졸업했어요' : `${done} / ${s.stages.length} 통과`}</small></div>
        ${grad ? `<button class="gradbadge" data-act="reportCard" data-school="${s.id}">졸업 · 성적표</button>` : hereHere ? `<span class="schoolcat">${mascot('mascot', '')}</span>` : ''}</div>
      <div class="rtable"><div class="rrow rhead"><span></span><span>1학기</span><span>2학기</span></div>${rows}
        ${boss ? `<div class="rrow rfinal">${cell(boss)}</div>` : ''}</div><p class="rnote">칸 아래 숫자는 그 학기에 맞힌 한자 수예요. 통과 후 다시 풀면 아직 맞히지 못한 한자가 먼저 나와요.</p></section>`
  }).join('')
  return `
  <div class="questhead">${mascot('cheer')}<div><span class="lvchip">${rankName()}</span><h1>나의 성적표</h1>
    <p>성적 수 <b class="num">${gradeCount(3)}</b> · 우 <b class="num">${gradeCount(2)}</b> · 미 <b class="num">${gradeCount(1)}</b> · <span class="nw">상장 <b class="num">${progress.badges.length}</b>/${BADGES.length}</span></p></div></div>
  <div class="questbar"><button class="btn pri" data-act="questContinue">${lessonButtonText(curSt)}</button><button class="btn" data-act="quizTab" data-tab="free">자유 연습</button></div>
  ${nextGoalHTML()}
  ${schools}
  ${dueKeys().length ? '' : reviewCardHTML()}
  ${fixMarksCard()}
  ${mockCardHTML()}
  <section class="panel catbox">
    <div class="hd">고양이 친구들<span class="num">${CATS.length - lockedCats.length} / ${CATS.length}</span></div>
    <p class="cathint">친구를 누르면 단짝이 돼요 · 이름 아래는 그 친구가 자주 헷갈리는 것</p>
    <div class="cats">${visibleCats.map(catCard).join('')}</div>
    ${questMore('questCats', state.questCatsExpanded, '아직 못 만난 친구', lockedCats.length, '명')}
  </section>
  <section class="panel badgebox">
    <div class="hd">상장<span class="num">${progress.badges.length} / ${BADGES.length}</span></div>
    <div class="badges">${received.map(b => badgeHTML(b, true)).join('')}${visibleLockedBadges.map(b => badgeHTML(b, false)).join('')}</div>
    ${questMore('questBadges', state.questBadgesExpanded, '남은 상장', lockedBadges.length)}
  </section>`
}

// 스테이지 결과 + 졸업장
function stageDoneView() {
  const qz = state.quiz, st = STAGES.find(s => s.id === state.stage), sc = schoolOf(st.school)
  const total = qz.list.length, passed = qz.stars > 0
  const nextIdx = STAGES.indexOf(STAGES.find(s => s.id === st.id)) + 1
  const next = STAGES[nextIdx]
  const diploma = qz.graduated ? `
    <div class="diploma">
      <div class="dtitle" lang="ja">卒業証書</div>
      <div class="dname">졸업장</div>
      <p>위 학생은 미묘학교 ${sc.name} 과정을<br>모두 마쳤으므로 이 졸업장을 드립니다</p>
      <div class="dfoot"><span>${new Date().toLocaleDateString('ko-KR')}</span><span class="hanko" lang="ja">卒</span></div>
    </div>
    <div class="actions"><button class="btn" data-act="reportCard" data-school="${sc.id}">성적표 저장 · 공유</button></div>` : ''
  const list = qz.missed.length
    ? `<div class="row">틀린 문제 ${qz.missed.length}개는 내일 쪽지 시험에 다시 나와요</div>${wrongReviewRows(qz.missed)}` : ''
  const nextBtn = passed && next
    ? `<button class="btn pri" data-act="startStage" data-id="${next.id}">${qz.graduated ? `${schoolOf(next.school).name} 입학하기` : `다음 · ${next.name}`}</button>`
    : passed ? '' : `<button class="btn pri" data-act="startStage" data-id="${st.id}">다시 보기</button>`
  return `
  <div class="panel">
    <div class="done${passed ? '' : ' fail'}" style="--donebg:url('${IMAGES.kanji}')">
      ${qz.right === total ? hanamaruSVG() : ''}
      ${mascot(qz.graduated ? 'party' : passed ? 'cheer' : 'sad')}
      <p>${qz.graduated ? (sc.id === 'high' ? '미묘학교 졸업을 축하해요' : `${sc.name} 졸업을 축하해요`) : passed ? `${st.name} 통과` : `${stageSize(st)}문제 중 ${passNeed(st)}개 이상 맞히면 통과예요`}</p>
      ${qz.stars ? `<div class="biggrade g${qz.stars}"><span>${gradeOf(qz.stars)}</span><small>${['', '통과', '하나 틀림', '모두 정답'][qz.stars]}</small></div>` : ''}
      <div class="stats">
        <div class="stat"><b class="num">${qz.right} / ${qz.list.length}</b><small>맞힌 문제</small></div>
        <div class="stat"><b class="num">${(qz.grown || 0) + (qz.againRight || 0)}</b><small>고친 문제</small></div>
        <div class="stat"><b class="num">${spentTime(qz)}</b><small>걸린 시간</small></div>
        ${kindStat(qz)}
      </div>
    </div>
    ${(tm => tm.n && !st.boss ? `<div class="surefixed"><b class="num">${tm.met} / ${tm.n}</b><span>이 학기 한자 가운데 맞혀 본 것</span></div>` : '')(termMet(st))}
    ${grownHTML(qz)}
    ${againHTML(qz)}
    ${qz.levelUp ? `<div class="levelup"><span class="lvbig">진급</span><span>${rankName()}</span></div>` : ''}
    ${diploma}
    ${qz.graduated && sc.id === 'high' ? gradPhotoHTML() : ''}
    ${qz.graduated && sc.id !== 'high' ? `<div class="newcat grow"><div class="eyebrow">${sc.id === 'elem' ? '중학생이 됐어요' : '고등학생이 됐어요'}</div>
      <img src="${catImage(buddy())}" alt="${buddy().name}" width="400" height="400">
      <b>${buddy().name}도 ${sc.id === 'elem' ? '중학교' : '고등학교'} 교복으로 갈아입었어요</b><small>친구들 모두 함께 자랐어요</small></div>` : ''}
    ${rewardsHTML(qz)}
    ${list}
    <div class="actions">${nextBtn}<button class="btn" data-act="toMap">성적표 보기</button></div>
  </div>`
}

// ───── 퀴즈 ─────
// 문제를 푸는 동안에는 앱 머리줄이 없으므로 소리 버튼을 문제 화면 머리에도 둔다
const soundButtons = () => '<span class="sndbtns"><button class="soundbtn" data-act="music"></button><button class="soundbtn" data-act="sound"></button></span>'
function quizHeader() {
  if (['lesson', 'bookreview'].includes(state.quizMode) || (state.quizMode === 'stage' && state.stage === 'e1')) {
    const title = state.quizMode === 'lesson' ? `${state.textbookLesson + 1}과 ${TEXTBOOK[state.textbookLesson].name}` : state.quizMode === 'bookreview' ? '흐린 읽기 다시 보기' : '기말시험'
    return `<div class="stagebar"><button class="btn icon-only" data-act="openTextbook" aria-label="교과서로">${icon('left')}</button>
      <div class="stagename"><small>1학년 1학기</small><b>${title}</b></div>${soundButtons()}</div>`
  }
  if (['review', 'mock', 'fix', 'place', 'mini', 'sound', 'friend', 'hansori'].includes(state.quizMode)) {
    const SL = state.quizMode === 'sound' ? soundById(state.soundId) : null
    const H = { sound: ['pink', '받침 공식', SL ? SL.name : `받침 공식 ${SOUND.length}개`, { pre: '먼저 풀어 보기', learn: '배우기', run: '연습하기' }[state.soundPhase] || '고르기'], review: ['mint', '틀렸던 문제', '쪽지 시험', '1·3·7·30일'], mini: ['sky', state.miniBack ? '복학 환영' : '짧게 한 번', '2분 수업', '5문제'], mock: ['pink', '', `${state.mockLevel} 실력 체크`, '문자 · 문법 30문제'],
      hansori: ['leaf', '발음 공식', hsGroup(state.hsId) ? hsGroup(state.hsId).name : '모두 섞어', { learn: '배우기', run: '10문제' }[state.hsPhase] || ''], friend: ['sun', '우리말과 다른 뜻', '닮은 한자어', '10문제'], fix: ['sky', '문법 표현 비교', '오늘의 교정', '빈칸 10문제'], place: ['sun', '미묘학교', '편입 시험', '12문제로 들어갈 학년 정하기'] }[state.quizMode]
    return `<div class="stagebar" style="--c:var(--${H[0]});--ct:var(--${H[0]}-t)">
      ${state.quizMode === 'hansori' ? `<button class="btn icon-only" data-act="hsList" aria-label="뒤로">${icon('left')}</button>` : state.quizMode === 'sound' ? `<button class="btn icon-only" data-act="${state.soundPhase === 'list' ? 'soundExit' : 'soundList'}" aria-label="뒤로">${icon('left')}</button>` : `<button class="btn icon-only" ${state.quizMode === 'friend' ? 'data-act="subExit"' : 'data-go="home"'} aria-label="${state.quizMode === 'friend' ? '발음 공식으로' : '홈으로'}">${icon('left')}</button>`}
      <div class="stagename"><small>${[H[1], H[3]].filter(Boolean).join(' · ')}</small><b>${H[2]}</b></div>${soundButtons()}</div>`
  }
  if (state.quizMode === 'stage') {
    const st = STAGES.find(s => s.id === state.stage), sc = schoolOf(st.school)
    return `<div class="stagebar" style="--c:var(--${sc.color});--ct:var(--${sc.color}-t)">
      <button class="btn icon-only" data-act="toMap" aria-label="성적표로">${icon('left')}</button>
      <div class="stagename"><small>${sc.name} · ${stageSize(st)}문제 중 ${passNeed(st)}개 이상</small><b>${st.name}</b></div>${soundButtons()}</div>`
  }
  const modes = [['verb', '동사'], ['kanji', '한자'], ['grammar', '문법'], ['talk', '회화'], ['num', '숫자'], ['ono', '의성어']]
    .map(([m, label]) => `<button class="${state.quizMode === m ? 'on' : ''}" data-act="quizMode" data-mode="${m}">${label}</button>`).join('')
  const back = `<button class="btn icon-only" data-act="quizTab" data-tab="quest" aria-label="뒤로">${icon('left')}</button>`
  // 한 줄로: [←][동사 | 한자 | 문법] + 동사는 수준, 한자는 학년, 문법은 급수 고르기
  const grades = state.quizMode === 'verb'
    ? `<select class="gradesel" data-act="verbLevelSel" aria-label="동사 수준 고르기">${['all', 'elem', 'mid', 'high'].map(l => { const lock = l !== 'all' && !isOpen('verb', l); return `<option value="${l}" ${state.verbQuizLevel === l ? 'selected' : ''}${lock ? ' disabled' : ''}>${l === 'all' ? '열린 동사 전체' : `${VERB_LEVELS[l]} 동사${lock ? ' · ' + unlockHint('verb', l, true) : ''}`}</option>` }).join('')}</select>`
    : state.quizMode === 'kanji'
    ? `<select class="gradesel" data-act="quizGradeSel" aria-label="학년 고르기">${[0, ...kanjiGrades()].map(g => { const lock = g > 0 && !isOpen('kanji', g); return `<option value="${g}" ${state.quizGrade === g ? 'selected' : ''}${lock ? ' disabled' : ''}>${g ? (g <= 6 ? `초등 ${g}학년` : g <= 9 ? `중학 ${g - 6}묶음` : gradeLong(g)) + (lock ? ' · ' + unlockHint('kanji', g, true) : '') : '열린 한자 전체'}</option>` }).join('')}</select>`
    : state.quizMode === 'num'
    ? `<select class="gradesel" data-act="numQuizSel" aria-label="묶음 고르기"><option value="all">모든 숫자 읽기</option>${NUMBER_GROUPS.map(g => `<option value="${g.id}" ${state.numQuiz === g.id ? 'selected' : ''}>${g.name}</option>`).join('')}</select>`
    : state.quizMode === 'ono'
    ? `<select class="gradesel" data-act="onoQuizSel" aria-label="분류 고르기"><option value="all">모든 의성어</option>${ONO_CATS.map(c => `<option value="${c}" ${state.onoQuiz === c ? 'selected' : ''}>${c}</option>`).join('')}</select>`
    : state.quizMode === 'talk'
    ? `<select class="gradesel" data-act="talkQuizSel" aria-label="장면 고르기"><option value="all">모든 장면</option>${(typeof TALK === 'undefined' ? [] : TALK).map(s => `<option value="${s.id}" ${state.talkQuiz === s.id ? 'selected' : ''}>${s.name}${progress.talkStamps[s.id] ? ' · 도장' : ''}</option>`).join('')}</select>`
    : state.quizMode === 'grammar'
    ? `<select class="gradesel" data-act="quizLevelSel" aria-label="급수 고르기">${[...LEVELS, 'all', 'saved'].map(l => { const lock = LEVELS.includes(l) && !isOpen('grammar', l); return `<option value="${l}" ${state.quizLevel === l ? 'selected' : ''}${lock ? ' disabled' : ''}>${l === 'all' ? '열린 급수 전체' : l === 'saved' ? `★ 저장한 문법 (${progress.savedGrammar.length})` : l + (lock ? ' · ' + unlockHint('grammar', l, true) : '')}</option>` }).join('')}</select>`
    : ''
  return `<div class="quizbar">${back}<div class="tabs">${modes}</div>${grades}${soundButtons()}</div>`
}

// 퀴즈 메뉴: 스테이지를 푸는 중이거나 자유 연습이면 문제 화면, 아니면 퀘스트 지도
function quizPage() {
  return showingQuest() ? questView() : quizView()
}

// 위쪽 진행 막대 + 연속 정답
function streakHTML(streak, fresh) {
  return `<span class="streak-slot"><span class="combo${fresh && streakSound(streak) ? ' pop' : ''}">${streak >= 2 ? `${streak}연속` : ''}</span></span>`
}

function quizTop(qz, fresh) {
  const answered = qz.picked !== null && qz.i < qz.list.length
  const pct = Math.min(100, (qz.i + (answered ? 1 : 0)) / qz.list.length * 100)
  const from = qz.barPct ?? pct
  qz.barPct = pct
  return `<div class="qtop"><div class="qbar" role="progressbar" aria-valuenow="${Math.round(pct)}" aria-valuemin="0" aria-valuemax="100"><i${pct > from ? ' class="qbar-grow"' : ''} style="--from:${from}%;--to:${pct}%"></i></div>
    ${streakHTML(qz.combo, fresh)}<span class="qcount">${qz.again ? '다시 풀기 ' : ''}${Math.min(qz.i + 1, qz.list.length)} / ${qz.list.length}</span></div>`
}

function quizView() {
  const qz = state.quiz
  if (state.quizMode === 'mock' && state.mockIntro) return quizHeader() + `<div class="panel mockintro">
    <div class="gempty">${mascot('think')}<p><b>${state.mockLevel} 실력 체크</b><br>${['N5', 'N4'].includes(state.mockLevel) ? '문자 10 · 문법 15 · 표현 5' : '문자 10 · 문법 20'}, 모두 30문제<br>10분쯤 걸려요</p>
    <ul><li>JLPT의 <b>문자·문법</b> 부분만 점검해요. <span class="nw">독해·청해는</span> 들어 있지 않아요</li><li>문제마다 바로 정답을 알려 줘요</li><li>중간에 나가면 이번 점수는 남지 않아요</li></ul>
    <button class="btn pri" data-act="mockGo">시작하기</button></div></div>`
  if (state.quizMode === 'hansori' && state.hsPhase === 'learn') return quizHeader() + hsLearnView()
  if (state.quizMode === 'sound' && state.soundPhase === 'list') return quizHeader() + soundListView()
  if (state.quizMode === 'sound' && state.soundPhase === 'learn') return quizHeader() + soundLearnView()
  if (!qz.t0) qz.t0 = Date.now()
  if (!qz.list.length && state.quizMode === 'review') return quizHeader() + `<div class="panel"><div class="gempty">${mascot('cheer')}<p>오늘 볼 쪽지 시험 문제가 없어요</p><button class="btn pri" data-go="home">홈으로</button></div></div>`
  if (!qz.list.length && state.quizMode === 'bookreview') return quizHeader() + `<div class="panel"><p>다시 볼 흐린 읽기가 없어요</p><button class="btn" data-act="openTextbook">교과서 보기</button></div>`
  if (!qz.list.length) return quizHeader() + `
  <div class="panel"><div class="gempty">${mascot('think')}<p>저장한 문법이 아직 없어요.<br><b>문법</b> 메뉴에서 헷갈리는 문법에 <b>☆ 저장</b>을 눌러 보세요</p>
    <button class="btn pri" data-go="grammar">문법 보러 가기</button></div></div>`
  if (qz.i >= qz.list.length) return quizHeader() + (state.quizMode === 'stage' ? stageDoneView() : ['lesson', 'bookreview'].includes(state.quizMode) ? textbookResult(qz) : quizDoneView())
  const q = qz.list[qz.i]
  const answered = qz.picked !== null
  const ok = answered && q.choices[qz.picked].ok
  // 방금 답한 직후 한 번만 반응 움직임을 보인다 (다시 그릴 때는 없음)
  const fresh = answered && qz.fresh === q; if (fresh) qz.fresh = null
  const entering = qz.entering; qz.entering = false
  const bubbleIn = qz.bubbleQuestion !== q || entering
  qz.bubbleQuestion = q
  const plen = c => [...c.html.replace(/<rt>.*?<\/rt>/g, '').replace(/<[^>]+>/g, '')].length
  const maxLen = Math.max(...q.choices.map(plen))
  const isKo = q.choices.some(c => c.ko)
  const oneCol = isKo ? maxLen > 12 : maxLen > 7
  const fsAll = oneCol ? (isKo ? 16 : 18) : Math.max(15, Math.min(20, Math.floor((isKo ? 160 : 128) / Math.max(maxLen, 1))))
  const buttons = q.choices.map((c, i) => {
    let cls = 'choice'
    if (answered && c.ok) cls += ' ok'
    else if (answered && i === qz.picked) cls += ' miss'
    // 글자 수에 맞춰 크기를 정해 항상 한 줄에 들어가게 한다 (폰 보기 칸 안쪽 폭 약 148px)
    if (oneCol) cls += ' wrap'
    return `<button class="${cls}" data-pick="${i}" style="--fs:${fsAll}px" ${c.ko ? '' : 'lang="ja"'} ${answered ? 'disabled' : ''}>${answerLabel(c.html, answered && c.ok)}${answered && !c.ok && i === qz.picked ? slashSVG() : ''}</button>`
  }).join('')
  // 문장 배열: 아래 조각을 눌러 위 줄에 차례로 놓고, 놓은 조각을 누르면 되돌린다
  let body = `<div class="choices${oneCol ? ' one' : ''}">${buttons}</div>`
  if (q.order) {
    const built = qz.built || (qz.built = [])
    const placed = built.map((pi, k) => `<button class="opiece" data-act="unplace" data-k="${k}" lang="ja" ${answered ? 'disabled' : ''}>${q.order.parts[pi]}</button>`).join('')
    const pool = q.order.mix.map(pi => built.includes(pi) ? `<span class="opiece ghost" aria-hidden="true">${q.order.parts[pi]}</span>`
      : `<button class="opiece" data-act="place" data-p="${pi}" lang="ja" ${answered ? 'disabled' : ''}>${q.order.parts[pi]}</button>`).join('')
    // 모두 놓았을 때의 높이를 처음부터 잡아 둔다 (놓는 동안 아래가 움직이지 않게)
    body = `<div class="oslot">${oGhosts(q.order).map(l => `<div class="oline oghost" aria-hidden="true">${l.map(pi => `<span class="opiece">${q.order.parts[pi]}</span>`).join('')}</div>`).join('')}<div class="oline${answered ? (ok ? ' ok' : ' miss') : ''}">${placed || '<span class="ohint">아래 조각을 눌러 여기에 차례로 놓아요</span>'}</div></div>
      <div class="oswap${answered ? ' oend' : ''}"><div class="otools"><div class="opool">${pool}</div>
      <button class="btn pri ocheck" data-act="checkOrder" ${built.length === q.order.parts.length && !answered ? '' : 'disabled'}>확인</button></div>@@FB@@</div>`
  }
  const mood = !answered ? 'think' : ok ? 'cheer' : 'sad'
  // 말풍선에는 질문만, 한국어 뜻(· 뒤 글)은 문제 바로 위에 따로 보여 준다 (답을 고른 뒤에도 남는다)
  const hintM = String(q.prompt || '').match(/<span class="dim">·\s*([\s\S]*?)<\/span>/)
  const hint = hintM ? hintM[1] : ''
  const promptMain = hintM ? q.prompt.replace(hintM[0], '').replace(/\s+(?=<span class="gqlv">)/, ' ') : q.prompt
  const last = qz.i === qz.list.length - 1
  const willAgain = !qz.again && !NO_AGAIN.includes(state.quizMode) && (qz.missed.length > 0)
  // 알림 칸: 맞혔을 때·틀렸을 때 설명 중 긴 쪽 크기로 자리를 미리 잡아 둔다.
  // 그래서 답을 골라도 문제·보기가 움직이지 않고, 설명은 잘리지 않고 다 보인다.
  // 맞혔지만 자신 없었을 때: 누르면 내일 쪽지 시험에 나온다 (다시 누르면 취소)
  const canUnsure = !qz.again && !NO_AGAIN.includes(state.quizMode)
  const unsureHTML = real => !canUnsure ? '' : `<button class="unsure${real && qz.unsure ? ' on' : ''}" data-act="unsure" ${real ? `aria-pressed="${!!qz.unsure}"` : 'tabindex="-1"'}>${real && qz.unsure ? '내일 쪽지 시험에 넣었어요' : '긴가민가했어요'}</button>`
  const missKind = answered && !ok ? errKind(q, qz.picked) : null, smallMiss = answered && !ok && kindSmall(q, qz.picked)
  const kindCat = missKind ? CATS.find(c => c.id === missKind) : null, kindNow = kindCat && catOpen(kindCat) ? kindCat : null
  const reviewNote = state.quizMode === 'place' ? '쪽지 시험에 나올 문제는 편입 결과에서 확인해요.'
    : qz.again || state.quizMode === 'mock' ? '내일 쪽지 시험에 나와요.' : '다시 풀기와 내일 쪽지 시험에 나와요.'
  const badNote = real => real && kindNow && !qz.again && !qz.sureWrong && !NO_AGAIN.includes(state.quizMode) ? `${kindNow.name} 「나도 여기서 헷갈렸어」` : reviewNote
  const whys = q.choices.map(c => c.why || ''), longWhy = whys.reduce((x, y) => y.length > x.length ? y : x, '')
  const anyNu = q.choices.some(c => c.nu)
  const wrongOf = i => q.choices[i].nu ? whys[i] + (q.choices[i].nu === 3 ? q.wrong : q.nuEnd || q.right) : whys[i] ? `${whys[i]}<br>${q.wrong}` : q.wrong   // 뉘앙스 설명이 있으면 그것과 뜻만 보여 준다
  const wrongText = (real, i) => real && answered ? wrongOf(qz.picked) : i !== undefined ? wrongOf(i) : longWhy && !anyNu ? `${longWhy}<br>${q.wrong}` : q.wrong
  const feedbackTitle = (good, real, i) => {
    if (good) return real && qz.sureFixed ? '전에 틀린 문제를 맞혔어요' : '정답이에요'
    const choice = q.choices[real ? qz.picked : i]
    const small = real ? smallMiss : choice && kindSmall(q, i)
    if (choice?.nu === 3 && !small) return '다른 낱말의 읽기예요'
    if (choice?.nu === 1) return '말은 되지만 뜻이 달라요'
    return small ? '읽기가 조금 달라요' : '정답을 확인해요'
  }
  const fb = (good, real, gi) => `<div class="feedback ${good ? 'good' : 'bad'}${!good && real && qz.sureWrong ? ' sure' : ''}">
    <div class="in">
      ${mascot(good ? 'cheer' : 'sad', 'fmascot')}
      <div class="ftext"><b>${feedbackTitle(good, real, gi)}${good && qz.justMastered ? '<span class="masterpop">★ 다 익힘</span>' : ''}</b><span>${String(good ? (q.right || '') : wrongText(real, gi)).replace(/~(?=[가-힣])/g, '~⁠')}</span>${good ? unsureHTML(real) : `<small class="fnote">${badNote(real)}</small>`}</div>
      <button class="btn pri" data-act="nextQ" ${real ? 'id="nextbtn"' : 'tabindex="-1"'}>${last && !willAgain ? '결과 보기' : '계속'}</button>
    </div>
  </div>`
  // 두 설명을 같은 칸에 겹쳐 두면, 칸 높이는 둘 중 더 큰 쪽이 된다
  const sheet = q.quiet ? '<p class="quietnote">정답은 다 풀고 나서 알려 드려요</p>' : `<div class="fbslot">${anyNu ? q.choices.map((c, i) => c.ok ? '' : `<div class="fbghost" aria-hidden="true" inert>${fb(false, false, i)}</div>`).join('') : `<div class="fbghost" aria-hidden="true" inert>${fb(false, false)}</div>`}<div class="fbghost" aria-hidden="true" inert>${fb(true, false)}</div>${answered ? `<div class="fbreal" role="status">${fb(ok, true)}</div>` : ''}</div>`
  return quizHeader() + quizTop(qz, fresh) + `
  <div class="panel qcard${entering ? ' next-question' : ''}${answered ? ' answered' + (ok ? ' right' : ' wrong') : ''}${fresh ? ' fresh' : ''}${qz.tightAt === q ? ' tight' + (qz.tightMore ? ' tighter' : '') + (qz.tightMost ? ' tightest' : '') : ''}${qz.smallAt === q ? ' smallch' : ''}">
    <div class="qhead" style="--qboard:url('${IMAGES.quiz}')">${kindNow ? catSwap(mascot('sad'), kindNow, 'sad') : mascot(mood)}<div class="bubble${bubbleIn && !answered ? ' bubble-in' : ''}" ${answered ? '' : 'aria-live="polite"'}><span>${promptMain}</span></div></div>
    <div class="q">${hint ? `<p class="qhint">${hint}</p>` : ''}${q.head}</div>
    ${q.order ? body.replace('@@FB@@', () => sheet) : body + sheet}
  </div>`
}

// 문제 화면을 처음 연 때부터 결과를 처음 본 때까지
function spentTime(qz) {
  if (!qz.t1) qz.t1 = Date.now()
  const s = Math.max(1, Math.round((qz.t1 - (qz.t0 || qz.t1)) / 1000))
  return s < 60 ? `${s}초` : `${Math.floor(s / 60)}분 ${s % 60}초`
}
// 이번에 가장 많이 틀린 종류 (두 번 이상)
function topKind(qz) { const a = Object.entries(qz.kinds || {}).sort((x, y) => y[1] - x[1])[0]; return a && a[1] >= 2 ? a[0] : null }
function kindStat(qz) { const k = topKind(qz); return k ? `<div class="stat"><b>${CAT_ROLE[k].label}</b><small>많이 헷갈린 것</small></div>` : '' }
function catSwap(html, c, mood) { return html.replace(/src="[^"]*"/, () => `src="${catFace(c, mood)}"`).replace(/alt="[^"]*"/, () => `alt="${c.name}"`) }
function kindMascot(qz, mood) { const c = CATS.find(x => x.id === topKind(qz)); return c && catOpen(c) ? catSwap(mascot(mood), c, mood) : mascot(mood) }
function quizDoneView() {
  const qz = state.quiz
  if (qz.place) return placeDoneView(qz)
  if (state.quizMode === 'sound') return soundDoneView(qz)
  const total = qz.list.length
  const perfect = qz.right === total
  const list = qz.missed.length
    ? `<div class="row">틀린 문제 ${qz.missed.length}개는 내일 쪽지 시험에 다시 나와요</div>
       ${wrongReviewRows(qz.missed)}`
    : ''
  return `
  <div class="panel">
    <div class="done" style="--donebg:url('${IMAGES.kanji}')">
      ${perfect ? hanamaruSVG() : ''}
      ${perfect || !topKind(qz) ? mascot(perfect ? 'party' : qz.right >= total * 0.6 ? 'cheer' : 'sad') : kindMascot(qz, qz.right >= total * 0.6 ? 'mascot' : 'sad')}
      <p>${total}문제 중 ${qz.right}개 맞혔어요</p>
      <div class="stats">
        <div class="stat"><b class="num">${(qz.grown || 0) + (qz.againRight || 0)}</b><small>고친 문제</small></div>
        <div class="stat"><b class="num">${spentTime(qz)}</b><small>걸린 시간</small></div>
        ${kindStat(qz)}
      </div>
    </div>
    ${qz.mock ? mockResultHTML(qz.mock) : ''}
    ${qz.newFixMarks?.length ? `<section class="fixmarks-earned" aria-label="이번에 받은 고친 자국">${fixMarkRows(qz.newFixMarks, true)}</section>` : ''}
    ${qz.newStamp ? `<div class="talkstampwin"><span class="tstamp big" lang="ja">${qz.newStamp.mark}</span><div><b>${qz.newStamp.name} 도장</b><small>회화 도장 ${Object.keys(progress.talkStamps).length} / ${TALK.length}</small></div></div>` : ''}
    ${state.quizMode === 'talk' && state.talkQuiz !== 'all' && !qz.newStamp && !progress.talkStamps[state.talkQuiz] ? `<p class="locknote">10문제 중 8개 이상 맞히면 회화 도장을 받아요</p>` : ''}
    ${grownHTML(qz)}
    ${againHTML(qz)}
    ${qz.fixedSure ? `<div class="surefixed"><b class="num">${qz.fixedSure}개</b><span>잘못 알던 답을 이번에 고쳤어요</span></div>` : ''}
    ${rewardsHTML(qz)}
    ${list}
    <div class="actions"><button class="btn pri" data-act="restartQuiz">${state.quizMode === 'mini' ? '5문제 더' : '다시 풀기'}</button>${['hansori', 'friend'].includes(state.quizMode) ? (state.quizMode === 'hansori' && state.hsId !== 'all' && hsBest(state.hsId) >= 8 && hsNext().id !== state.hsId && hsBest(hsNext().id) < 8 ? `<button class="btn" data-act="hsOpen" data-id="${hsNext().id}">다음 공식</button>` : '') + '<button class="btn" data-act="toSori">발음 공식으로</button>' : '<button class="btn" data-go="home">홈으로</button>'}</div>
  </div>`
}

// ───── 한국 소리로 읽기 (받침 규칙) ─────
// 규칙을 가르치면 느는지는 아직 확인되지 않았다. 그래서 배우기 전과 후에 '처음 보는 낱말'을 6개씩 풀어 비교한다
const SOUND_TEST = 6
function soundSeen() { return new Set([...progress.learnedKanji, ...progress.wrongKanji, ...(progress.recentQ || [])]) }
function buildSound() {
  const L = soundById(state.soundId)
  if (!L || !['pre', 'run'].includes(state.soundPhase)) return []
  const all = progress.rules || (progress.rules = {}), me = all[L.id], known = soundSeen()
  const skip = new Set([...soundWords()[L.id].rule.filter(x => known.has(x.key)).map(x => x.w), ...((me && me.used) || []), ...soundExamples(L).map(x => x.w)])
  if (state.soundPhase === 'pre') return soundPick(L, SOUND_TEST, skip).map(it => makeSoundQuestion(L, it, true))
  const post = soundPick(L, SOUND_TEST, skip)
  post.forEach(it => skip.add(it.w))
  const prac = soundPick(L, 6, new Set([...skip].filter(w => !known.has(w) || post.some(p => p.w === w)))).map(it => makeSoundQuestion(L, it, false))
  // 앞의 셋은 규칙대로, 그다음은 훈독·예외와 섞는다
  return [...prac.slice(0, 3), ...shuffle([...prac.slice(3), ...soundOdd(L, 2)]), ...post.map(it => makeSoundQuestion(L, it, true))]
}
// 배우는 화면의 보기: 쉬운 낱말 넷 (늘 같은 것)
function soundExamples(L) {
  const out = [], used = new Set()
  for (const it of soundWords()[L.id].rule.filter(x => x.g <= 4).sort((a, b) => a.g - b.g)) { const ch = [...it.w][it.t]; if (out.length < 4 && !used.has(ch)) { used.add(ch); out.push(it) } }
  return out
}
function pickQuiet(qz, q, i) {
  SFX.tap()
  markStudy()
  todayStats().solved++
  const ok = q.choices[i].ok
  qz.quiet = qz.quiet || { n: 0, right: 0, list: [] }
  qz.quiet.n++; if (ok) qz.quiet.right++
  qz.quiet.list.push({ q, ok })
  { const r = (progress.recentQ || []).filter(x => x !== q.key); r.push(q.key); progress.recentQ = r.slice(-400) }
  if (state.soundPhase === 'pre' && qz.i === qz.list.length - 1) {
    ;(progress.rules || (progress.rules = {}))[state.soundId] = { pre: qz.quiet.right, used: qz.quiet.list.map(x => x.q.word), date: todayStr() }
    saveProgress()
    state.soundPhase = 'learn'; newQuiz(); render(); window.scrollTo(0, 0)
    return
  }
  qz.picked = i
  saveProgress()
  if (!ACTIONS.nextQ()) render()
}
function saveSound(qz) {
  const me = (progress.rules || {})[state.soundId]
  // 처음 배운 날의 결과만 남긴다 (다시 배워도 덮어쓰지 않는다)
  if (me && me.post === undefined && qz.quiet) { me.post = qz.quiet.right; me.used = [...me.used, ...qz.quiet.list.map(x => x.q.word)]; me.n = qz.quiet.n }
}
function soundRow(L, extra) {
  const me = (progress.rules || {})[L.id]
  const sub = !me ? L.to : me.post === undefined ? `${L.to} · 배우는 중` : `${L.to} · 처음 보는 낱말 ${me.pre} → ${me.post} / ${SOUND_TEST}`
  return `<button class="merow" data-act="soundOpen" data-id="${L.id}"><span><b>${L.name}</b><small>${sub}</small></span><i aria-hidden="true">›</i></button>`
}
function soundListView() {
  return `<div class="panel"><div class="soundhead"><h2>받침을 알면 일본어 소리가 보여요</h2>
    <p>한국 한자음의 받침은 일본 음독의 끝소리와 이어져요. 처음 보는 낱말도 짐작할 수 있는지 시험해 봐요</p></div>
    <div class="melist">${SOUND.map(L => soundRow(L)).join('')}</div>
    <p class="chnote soundnote">수업마다 먼저 6문제를 풀고, 배운 뒤 다른 6문제를 풀어 얼마나 달라졌는지 보여 줘요.</p></div>`
}
const SOUND_TEXT = {
  n: ['한국어로 ㄴ이나 ㅁ 받침이면 일본어 음독은 ん으로 끝나요.', '두 받침이 일본어에서는 하나로 합쳐졌어요.'],
  l: ['한국어로 ㄹ 받침이면 일본어 음독은 つ나 ち로 끝나요.', '대부분 つ이고, 吉(きち)·質(しち)처럼 ち로 읽는 글자도 있어요.'],
  k: ['한국어로 ㄱ 받침이면 일본어 음독은 く나 き로 끝나요.', '대부분 く이고, せき·てき·れき처럼 앞이 え단이면 き예요.'],
  ng: ['한국어로 ㅇ 받침이면 일본어 음독은 길게 끌어요.', 'ん이 아니라 う나 い로 끝나요. 강은 かん이 아니라 こう예요.'],
  p: ['한국어로 ㅂ 받침이면 일본어 음독은 대부분 길게 う로 끝나요.', '십(十) じゅう, 급(急) きゅう처럼요. 입(立) りつ, 잡(雑) ざつ처럼 つ로 읽는 글자도 있어요.'],
  tt: ['앞 글자가 ㄱ 받침이고 뒤 글자가 か행(우리말 ㄱ·ㅎ)이면 く가 っ로 바뀌어요.', '앞 글자가 ㄹ 받침이고 뒤 글자가 か·さ·た·は행이면 <span class="nw">つ·ち가</span> っ로 바뀌어요. 우리말로는 ㄱ·ㅎ, ㅅ·ㅈ·ㅊ, ㄷ·ㅌ, ㅍ으로 시작하는 글자예요.', '이때 は행은 ぱ행이 돼요. 発表: はつ + ひょう → はっぴょう', '뒤 글자가 탁음이면 바뀌지 않아요. 活動 かつどう'],
}
function soundLearnView() {
  const L = soundById(state.soundId), t = SOUND_TEXT[L.id], odd = soundWords()[L.id].odd.filter(x => x.g <= 6).slice(0, 3)
  const rows = soundExamples(L).map(it => `<div class="sndrow"><span lang="ja"><ruby>${it.w}<rt>${it.r}</rt></ruby></span><span>${koWord(it.h)}</span><span class="sndwhy">${soundWhy(L, it).replace(/([ぁ-ゖ]+)/g, '<span lang="ja">$1</span>')}</span></div>`).join('')
  return `<div class="panel"><div class="soundhead"><h2>${L.name} → <span lang="ja">${L.to}</span></h2><p>${t.map(jaTie).join('<br>')}</p></div>
    <div class="sndlist">${rows}</div>
    ${odd.length ? `<p class="chnote soundnote">벗어나는 낱말 · ${odd.map(x => `<span lang="ja"><ruby>${x.w}<rt>${x.r}</rt></ruby></span> ${x.m}`).join(' · ')}</p>` : ''}
    <p class="chnote soundnote">훈독으로 읽는 낱말에는 이 규칙이 통하지 않아요. 연습에 함께 나와요</p>
    <div class="actions"><button class="btn pri" data-act="soundRun">연습하고 확인하기</button></div></div>`
}
function soundDoneView(qz) {
  const L = soundById(state.soundId), me = (progress.rules || {})[L.id] || { pre: 0 }, z = qz.quiet || { n: 0, right: 0, list: [] }
  const prac = qz.list.filter(q => !q.quiet).length
  const first = me && me.post === z.right
  const line = !me ? '' : z.right > me.pre ? '처음 보는 낱말을 더 많이 읽었어요' : z.right === me.pre ? '맞힌 낱말 수가 같아요' : '이번에는 맞힌 낱말이 줄었어요. 6문제 결과만으로 판단하기 어려워요.'
  return `<div class="panel"><div class="placedone">${mascot(z.right > me.pre ? 'cheer' : 'mascot')}
      <small>${L.name} · 처음 보는 낱말</small>
      <div class="sndscore"><div><b class="num">${me.pre}</b><small>배우기 전 / ${SOUND_TEST}</small></div><i aria-hidden="true">→</i><div><b class="num">${z.right}</b><small>배운 뒤 / ${z.n}</small></div></div>
      <p>${line}<br>연습은 ${prac}문제 중 ${qz.right}개를 맞혔어요</p>
      <button class="btn pri" data-act="soundList">다른 받침 배우기</button>
      <button class="btn" data-act="toSori">발음 공식으로</button></div>
    ${againHTML(qz)}${rewardsHTML(qz)}
    <div class="row">확인 문제의 답이에요</div>
    ${z.list.map(x => `<div class="row wrongrow">${x.q.review}<span class="dim">${x.ok ? '맞음' : '틀림'} · ${x.q.right}</span></div>`).join('')}</div>`
}
// 나의 기록: 수업을 모두 더한 결과 (규칙이 정말 도움이 됐는지)
function soundScoreHTML() {
  const a = Object.values(progress.rules || {}).filter(x => x.post !== undefined)
  if (!a.length) return ''
  const n = a.length * SOUND_TEST, pre = a.reduce((t, x) => t + x.pre, 0), post = a.reduce((t, x) => t + x.post, 0)
  return `<div class="panel growcard"><div class="eyebrow">받침 공식 <span class="num">· ${a.length} / ${SOUND.length}</span></div>
    <p class="growline">처음 보는 낱말 ${n}개 중<br>배우기 전 <b class="num">${pre}</b>개 → 배운 뒤 <b class="num">${post}</b>개</p></div>`
}

// ───── 다시 풀기: 틀린 문제를 그 수업 안에서 한 번 더 ─────
// 정답을 한 번 보는 것만으로는 금방 되돌아간다. 설명을 본 뒤 스스로 다시 맞혀 보게 한다.
// 점수·성적·쪽지 시험 날짜·마스터에는 영향을 주지 않는다. 편입 시험과 모의고사에는 없다
const NO_AGAIN = ['place', 'mock']
function startAgain(qz) {
  if (NO_AGAIN.includes(state.quizMode) || !qz.missed.length) return false
  const list = shuffle(qz.missed.map(q => questionFromKey(q.key) || q))
  qz.main = qz.list
  qz.list = list; qz.i = 0; qz.picked = null; qz.built = []; qz.combo = 0
  qz.again = true; qz.againRight = 0
  return true
}
function nextAgain(qz) {
  qz.i++; qz.picked = null; qz.built = []
  window.scrollTo(0, 0)
  if (qz.i < qz.list.length) { qz.entering = true; return }
  qz.again = false
  qz.againTotal = qz.list.length
  qz.list = qz.main; qz.i = qz.list.length
  showQuizDone(qz)
  return true
}
function showQuizDone(qz) {
  if (state.quizMode === 'hansori') { const b = progress.hsBest || (progress.hsBest = {}); b[state.hsId] = Math.max(b[state.hsId] || 0, qz.right); saveProgress() }
  render()
  const promotion = qz.levelUp && app.querySelector('.levelup.reward-in')
  if (promotion && getComputedStyle(promotion).animationName !== 'none') promotion.addEventListener('animationstart', () => SFX.gradeup(), { once: true })
  else SFX[qz.levelUp ? 'gradeup' : state.quizMode === 'review' && !qz.newFixMarks?.length ? 'done' : 'stamp']()
  if (!['lesson', 'bookreview'].includes(state.quizMode)) confetti(innerWidth / 2, innerHeight * 0.35, qz.right === qz.list.length ? 70 : 36)
  window.scrollTo({ top: 0, behavior: 'smooth' })
}
function pickAgain(qz, q, i, x, y) {
  const ok = q.choices[i].ok
  qz.combo = ok ? qz.combo + 1 : 0
  playAnswerSfx(ok, qz.combo)
  qz.sureWrong = qz.sureFixed = qz.justMastered = false
  if (ok) { qz.againRight++; recordTextbookAnswer(qz, q.key, todayStr()); if (qz.bookUndo) saveProgress() }
  qz.fresh = q
  render()
  showFeedback()
}
function againHTML(qz) {
  if (!qz.againTotal) return ''
  return `<div class="surefixed"><b class="num">${qz.againRight} / ${qz.againTotal}</b><span>${qz.againRight ? '틀린 문제를 바로 다시 맞혔어요' : '다시 푼 문제예요. 내일 또 만나요'}</span></div>`
}
// 설명이 화면 밖에 있으면(보기가 긴 문제) 그때만 설명까지 내려 준다
// 해설 자리까지 한 화면에 안 들어가는 문제는 여백을 줄인다. 답하기 전에 정하고 답한 뒤에도 그대로 둔다
// 놓는 순서에 따라 줄 수가 달라지므로 여러 순서로 깔아 가장 높은 것에 맞춘다
function oGhosts(o) {
  const n = o.parts.length, id = [...Array(n).keys()], len = i => o.parts[i].replace(/<rt>.*?<\/rt>|<[^>]+>/g, '').length
  const big = [...id].sort((a, b) => len(b) - len(a)), mixd = []
  for (let i = 0; i < n; i++) mixd.push(i % 2 ? big[n - 1 - (i >> 1)] : big[i >> 1])
  const all = l => l.length < 2 ? [l] : l.flatMap((x, i) => all([...l.slice(0, i), ...l.slice(i + 1)]).map(y => [x, ...y]))
  return n <= 5 ? all(id) : [id, [...id].reverse(), o.mix, [...o.mix].reverse(), big, mixd, [...mixd].reverse()]
}
// 화면을 돌리거나 글꼴이 늦게 실리면 다시 잰다
function refit() { const qz = state.quiz; if (state.view !== 'quiz' || !qz || qz.picked !== null) return; qz.fitAt = qz.tightAt = qz.smallAt = null; document.querySelector('.qcard')?.classList.remove('tight', 'tighter', 'tightest', 'smallch'); fitQuestion() }
addEventListener('resize', refit)
if (document.fonts && document.fonts.ready) document.fonts.ready.then(refit)
function fitQuestion() {
  const card = document.querySelector('body.quizzing .qcard'), qz = state.quiz
  const cur = qz && qz.list && qz.list[qz.i]
  if (!card || !qz || qz.picked !== null || qz.fitAt === cur) return
  qz.fitAt = cur
  // 낱말 덩어리가 한 줄에 안 들어가면 보기 글자를 조금 줄인다
  if ([...card.querySelectorAll('.choice .bs')].some(b => b.getClientRects().length && b.offsetHeight > 1.6 * parseFloat(getComputedStyle(b).lineHeight))) { qz.smallAt = cur; card.classList.add('smallch') }
  const over = () => card.getBoundingClientRect().bottom + window.scrollY + 25 > innerHeight
  if (over()) { qz.tightAt = cur; qz.tightMore = qz.tightMost = false; card.classList.add('tight') }
  // 그래도 넘치면 한 단계 더 줄인다 (답할 때 화면이 밀리지 않게)
  if (qz.tightAt === cur && over()) { qz.tightMore = true; card.classList.add('tighter') }
  if (qz.tightAt === cur && over()) { qz.tightMost = true; card.classList.add('tightest') }
}
function showFeedback() {
  const practice = state.view === 'conj'
  const real = document.querySelector(practice ? '.practice-feedback:not(.practice-placeholder)' : '.fbreal')
  const next = practice ? real?.querySelector('button') : document.getElementById('nextbtn')
  next?.focus({ preventScroll: true })
  if (!real) return
  const tabTop = practice ? document.querySelector('.tabbar')?.getBoundingClientRect().top : undefined
  const bottom = Math.min(innerHeight, tabTop ?? innerHeight)
  const slot = practice ? real.parentElement : real
  const over = slot.getBoundingClientRect().bottom + 12 - bottom
  const q = practice ? null : document.querySelector('.qcard > .q')
  const top = q ? Math.min(over, Math.max(q.getBoundingClientRect().top - 8, 0)) : over
  if (top > 0) window.scrollBy({ top, behavior: practice && matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
}
// 틀렸던 문제의 기록 { d: 마지막으로 틀린 날, f: 이제 맞히는지, on: 맞힌 날 }. 처음에는 쪽지 시험 기록에서 옮겨 온다
function histOf() {
  if (!progress.hist) {
    progress.hist = {}
    for (const [k, r] of Object.entries(progress.review || {})) if (r.step > 0 || r.fixed) progress.hist[k] = { d: '', f: 1, on: '' }; else if (!r.unsure) progress.hist[k] = { d: '', f: 0 }
  }
  return progress.hist
}
function growth() { const a = Object.values(histOf()); return { total: a.length, fixed: a.filter(x => x.f).length } }
function growthHTML(full) {
  const g = growth()
  if (g.total < 5) return ''
  const ex = !full ? '' : Object.entries(histOf()).filter(([, v]) => v.f && v.on).sort((a, b) => b[1].on.localeCompare(a[1].on)).slice(0, 5)
    .map(([k]) => questionFromKey(k)).filter(Boolean).map(q => `<div class="row wrongrow">${q.review}</div>`).join('')
  return `<div class="panel growcard"><div class="eyebrow">고친 답</div>
    <p class="growline">틀렸던 <b class="num">${g.total}</b>문제 중 <b class="num">${g.fixed}</b>문제를 이제 맞혀요</p>
    <div class="bar"><i style="width:${g.fixed / g.total * 100}%"></i></div>
    ${ex ? `<div class="growex"><small>최근에 고친 답</small>${ex}</div>` : ''}</div>`
}
function grownHTML(qz) { return qz.grown ? `<div class="surefixed"><b class="num">${qz.grown}개</b><span>전에 틀렸던 문제를 이번에 맞혔어요</span></div>` : '' }
// 평소 속도: 문제 종류(한자 읽기, 빈칸…)마다 최근 30번의 시간을 기억해, 그 가운데 값보다 빠르면 망설임 없이 고른 것으로 본다
function kindOf(key) { const p = String(key).split(':')[0]; return /^(r|m|hk|nm|nw|g[acfj]|t[wm]|o[mwf])$/.test(p) ? p : 'v' }
function isFast(key, ms, record = progress) {
  const all = record.paces || (record.paces = {}), k = kindOf(key), a = all[k] || []
  const mid = a.length >= 8 ? a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)] : 0
  if (ms < 60000) all[k] = [...a, Math.round(ms)].slice(-30)   // 오래 자리를 비운 것은 세지 않는다
  return ms < mid
}

function recentKeys() { return new Set(progress.recentQ || []) }
function collectFixMark(qz, key, old, date) {
  if (state.quizMode !== 'review' || old.step !== 1 || Object.hasOwn(progress.fixMarks, key)) return
  if (old.unsure && !old.sure && !old.wrongBefore && !progress.hist?.[key]?.d) return
  const mark = { on: date, sure: !!old.sure }
  progress.fixMarks[key] = mark
  ;(qz.newFixMarks ||= []).push([key, mark])
}
function recordQuizAnswer(qz, q, ok, fast, at) {
  const date = todayStr(0, at), stats = todayStats(date)
  stats.solved++
  if (state.quizMode === 'lesson') progress.bookStarted = true
  if (q.key) { const r = (progress.recentQ || []).filter(x => x !== q.key); r.push(q.key); progress.recentQ = r.slice(-400) }
  const m = q.mode || state.quizMode
  const learned = m === 'kanji' ? 'learnedKanji' : m === 'grammar' ? 'learnedGrammar' : m === 'talk' ? 'learnedTalk' : m === 'ono' ? 'learnedOno' : 'learnedForms'
  const wrong = m === 'kanji' ? 'wrongKanji' : m === 'grammar' ? 'wrongGrammar' : m === 'talk' ? 'wrongTalk' : m === 'ono' ? 'wrongOno' : 'wrong'
  qz.bookUndo = null
  if (ok) recordTextbookAnswer(qz, q.key, date)
  markStudy(date)
  // 쪽지 시험: 틀리면 내일, 맞히면 3일 → 7일 → 30일 뒤, 네 번 맞히면 끝
  const rv = progress.review || (progress.review = {})
  qz.sureFixed = false
  const old = rv[q.key]
  if (!ok) rv[q.key] = { step: 0, due: todayStr(1, at), sure: fast || !!(old && old.sure) }
  else if (old && old.due <= date) {
    // 잘못 알던 답은 한 번 맞혀도 표시를 지우지 않고 네 번을 다 맞힐 때까지 지켜본다
    if (old.sure && !old.fixed) { qz.sureFixed = true; qz.fixedSure = (qz.fixedSure || 0) + 1; progress.fixedSure = (progress.fixedSure || 0) + 1 }
    const r = { ...old, step: old.step + 1, fixed: !!old.sure }
    if (r.step >= REVIEW_GAPS.length) delete rv[q.key]; else rv[q.key] = { ...r, due: todayStr(REVIEW_GAPS[r.step], at) }
    collectFixMark(qz, q.key, old, date)
  }
  // 고친 답: 틀렸던 문제를 다른 날 다시 맞히면 '이제 맞히는 문제'가 된다 (같은 날 다시 푼 것은 세지 않는다)
  const H = histOf()
  const studyDay = studyDate(at)
  if (!ok) { H[q.key] = { d: studyDay, f: 0 }; const ks = Object.keys(H); if (ks.length > 1500) delete H[ks[0]] }
  else if (H[q.key] && !H[q.key].f && H[q.key].d < studyDay) { H[q.key] = { d: H[q.key].d, f: 1, on: studyDay }; qz.grown = (qz.grown || 0) + 1 }
  // 마스터 별: 같은 문법·한자·문장을 3번 연속 맞히면 금별
  const mi = masterItem(q.key), ms = progress.master || (progress.master = {})
  qz.justMastered = false
  if (ok) { const before = ms[mi] || 0; ms[mi] = Math.min(3, before + 1); if (before < 3 && ms[mi] === 3) qz.justMastered = true; stats.correct++ }
  else if ((ms[mi] || 0) < 3) ms[mi] = 0
  if (ok) {
    progress.bestCombo = Math.max(progress.bestCombo || 0, qz.best)
    if (!progress[learned].includes(q.key)) progress[learned].push(q.key)
    progress[wrong] = progress[wrong].filter(k => k !== q.key)
  } else if (!progress[wrong].includes(q.key)) progress[wrong].push(q.key)
  return stats
}
function pick(i) {
  const qz = state.quiz, q = qz.list[qz.i]
  if (qz.picked !== null || !q) return
  if (!q.quiet) SFX.tap()
  if (qz.again) {
    const b = document.querySelector(`[data-pick="${i}"]`), [bx, by] = b ? centerOf(b) : [innerWidth / 2, innerHeight / 2]
    qz.picked = i
    return pickAgain(qz, q, i, bx, by)
  }
  if (q.quiet) return pickQuiet(qz, q, i)
  qz.picked = i
  const placement = state.quizMode === 'place'
  if (placement && !qz.paces) qz.paces = { ...progress.paces }
  const ok = q.choices[i].ok, at = Date.now()
  playAnswerSfx(ok, ok ? qz.combo + 1 : 0)
  const fast = !q.order && isFast(q.key, at - (qz.qStart || at), placement ? qz : progress)
  qz.sureWrong = !ok && fast
  qz.sureFixed = false; qz.justMastered = false; qz.unsure = false; qz.undo = null
  if (ok) {
    qz.right++
    qz.combo++; qz.best = Math.max(qz.best, qz.combo)
  } else {
    qz.combo = 0
    qz.missed.push(q)
    { const k = errKind(q, i); if (k) (qz.kinds || (qz.kinds = {}))[k] = (qz.kinds[k] || 0) + 1 }
  }
  const gain = ok ? (qz.combo >= 3 ? 15 : 10) : 0
  if (placement) (qz.placeAnswers || (qz.placeAnswers = [])).push({ q, ok, fast, at, gain })
  else { recordQuizAnswer(qz, q, ok, fast, at); saveProgress() }
  qz.fresh = q
  render()
  if (ok) {
    qz.xp += gain
    if (!placement) addXP(gain)
  }
  showFeedback()
}

// ───── 이벤트 ─────
// ───── 자습실: 수업과 따로 골라서 하는 공부 ─────
function studyView() {
  const last = STUDY[progress.lastSubject] ? progress.lastSubject : '', g = hsNext(), done = HS_GROUPS.filter(x => hsBest(x.id) >= 8).length + Object.values(progress.rules || {}).filter(x => x.post !== undefined).length, seenK = progress.seenKanji.filter(c => KANJI[c]).length
  // 공책마다 같은 반 고양이가 한 마리씩 앉는다 (아직 친구가 적으면 단짝이 표정을 바꿔 앉는다)
  const all = CATS.filter(catOpen), rest = all.filter(c => c.id !== buddy().id), mates = rest.length >= 4 ? rest : all, poses = ['think', 'cheer', 'sad', 'party']; let k = 0
  const nb = () => { const i = k++; return catFace(mates[i % mates.length], i < mates.length ? 'mascot' : poses[i % 4]) }
  const card = (v, n, d, a, b) => `<button class="stcard nb-${v}" data-go="${v}"><span class="nbl"><b>${n}</b><span>${d}</span><small class="num">${v === 'cards' ? '한자 ' : ''}${a} / ${b}</small></span><img class="nbcat" src="${nb()}" alt="" width="320" height="320"></button>`
  return `<div class="ghero sorihero">${mascot('mascot')}<div><h1>자습실</h1><p>수업에서 막힌 과목을 골라 채워요</p></div></div>
  <div class="stgrid">
    ${card('sori', '발음 공식', '아는 한자음으로 읽기', done, HS_GROUPS.length + SOUND.length)}
    ${card('cards', '단어·한자', '카드와 한자 표', seenK, Object.keys(KANJI).length)}
    ${card('grammar', '문법', 'N5부터 N1까지', progress.seenGrammar.filter(id => GRAMMAR.some(x => x.id === id)).length, GRAMMAR.length)}
    ${card('talk', '회화', '장면별 대화', Object.keys(progress.talkStamps).length, TALK.length)}
  </div>
  ${soriCardHTML()}
  <div class="panel melist"><div class="hd">이어서 하기</div>
    ${last ? `<button class="merow" data-go="${last}"><span><b>${STUDY[last]}</b><small>마지막으로 보던 과목</small></span><i aria-hidden="true">›</i></button>` : ''}
    <button class="merow" data-act="hsOpen" data-id="${g.id}"><span><b><span class="fno">공식 ${HS_ORDER.indexOf(g.id) + 1}</span>${jaTag(g.name)}</b><small>다음에 익힐 발음 공식</small></span><i aria-hidden="true">›</i></button></div>`
}
const VIEWS = { study: studyView, sori: soriView, me: meView, home: homeView, kanji: kanjiView, cards: cardsView, conj: conjView, grammar: grammarView, talk: talkView, quiz: quizPage, book: textbookView }

function openTextbook() {
  if (state.view === 'quiz' && history.state?.bookQuiz) { history.back(); return }
  if (state.view === 'home') history.pushState({ v: 'quiz' }, '')
  go('book')
}
function startTextbookQuiz(mode, lesson) {
  if (state.view === 'book') history.pushState({ v: 'quiz', bookQuiz: true }, '')
  state.textbookLesson = lesson
  state.quizMode = mode; state.view = 'quiz'
  newQuiz(); render(); window.scrollTo(0, 0)
  return true
}

function startStage(id) {
  if (id === 'e1' && !textbookFinalOpen()) { openTextbook(); return }
  if (state.view !== 'quiz' || !SPECIAL.includes(state.quizMode)) history.pushState({ v: 'quiz', bookQuiz: state.view === 'book' }, '')
  state.stage = id; state.quizMode = 'stage'; state.view = 'quiz'; state.kanji = null
  newQuiz(); render(); window.scrollTo(0, 0)
}

function showUnlockHint(button, kind) {
  button.parentElement.nextElementSibling.textContent = unlockHint(kind, button.dataset.level)
  return true
}

function toggleQuestMore(button, key) {
  state[key] = !state[key]
  render()
  app.querySelector(`[data-act="${button.dataset.act}"]`).focus({ preventScroll: state[key] })
  return true
}

const ACTIONS = {
  appGuide() { showAppGuide(); return true },
  questCats(btn) { return toggleQuestMore(btn, 'questCatsExpanded') },
  questBadges(btn) { return toggleQuestMore(btn, 'questBadgesExpanded') },
  questFixMarks(btn) { return toggleQuestMore(btn, 'questFixMarksExpanded') },
  prevCard() { closePane(); state.cardIdx[state.cardType]--; state.kanji = null; state.slide = 'prev'; markSeen(); SFX.paper() },
  nextCard() { closePane(); state.cardIdx[state.cardType]++; state.kanji = null; state.slide = 'next'; markSeen(); SFX.paper() },
  sound() { setVol('sfx', progress.sound ? 0 : progress.sfxVol || 0.6, true); return true },
  music() { setVol('music', progress.music ? 0 : progress.musicVol || 0.6, true); return true },
  grammarLevel(btn) { closePane(); state.grammarLevel = btn.dataset.level; state.grammarOpen = null },
  startStage(btn) { startStage(btn.dataset.id); return true },
  questContinue() { startStage(STAGES[currentStageIndex()].id); return true },
  openTextbook() { openTextbook(); return true },
  bookBack() { history.back(); return true },
  bookLesson(btn) { return startTextbookQuiz('lesson', Number(btn.dataset.lesson)) },
  bookReview() { return startTextbookQuiz('bookreview') },
  bookMeaning(btn) { btn.closest('.book-words').nextElementSibling.textContent = textbookWord(btn.dataset.key)[2]; return true },
  toMap() { if (quizBusy() && !confirmQuizExit()) return true; state.quizMode = 'verb'; state.quizTab = 'quest'; state.view = 'quiz'; render(); window.scrollTo(0, 0); return true },
  quizTab(btn) {
    const h = history.state
    if (btn.dataset.tab === 'quest' && h && h.free) { history.back(); return true }
    if (btn.dataset.tab === 'free' && state.quizTab !== 'free' && !(h && h.free)) history.pushState({ v: 'quiz', free: 1 }, '')
    state.quizTab = btn.dataset.tab
    if (state.quizMode === 'stage') state.quizMode = 'verb'
    if (state.quizTab === 'free') newQuiz()
    window.scrollTo(0, 0)
  },
  grammarQuiz() { if (state.grammarLevel !== 'saved' && !isOpen('grammar', state.grammarLevel)) return; state.quizMode = 'grammar'; state.quizLevel = state.grammarLevel; openFree(); return true },
  grammarOpen(btn) {
    const id = btn.dataset.id
    if (state.grammarOpen === id && history.state && history.state.pane) { history.back(); return true }
    state.grammarOpen = state.grammarOpen === id ? null : id
    if (state.grammarOpen) openPane()
    if (state.grammarOpen) todayStats().grammar++
    if (state.grammarOpen && !progress.seenGrammar.includes(id)) { progress.seenGrammar.push(id); addXP(2) }
    saveProgress()
  },
  grammarJump(btn) {
    const g = GRAMMAR.find(x => x.id === btn.dataset.id)
    if (!g) return true
    state.grammarLevel = g.level; state.grammarOpen = g.id
    openPane()
    if (!progress.seenGrammar.includes(g.id)) { progress.seenGrammar.push(g.id); addXP(2) }
    render()
    const el = document.querySelector(`[data-act="grammarOpen"][data-id="${g.id}"]`)
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    return true
  },
  grammarStar(btn) {
    const id = btn.dataset.id, s = progress.savedGrammar
    progress.savedGrammar = s.includes(id) ? s.filter(x => x !== id) : [...s, id]
    saveProgress()
  },
  showConj() { state.verb = state.cardIdx.verb; state.conjMode = 'one'; go('conj'); return true },
  cardType(btn) { closePane(); state.cardType = btn.dataset.type; state.kanji = null; markSeen() },
  prevVerb() { state.verb-- },
  nextVerb() { state.verb++ },
  nextQ() {
    const qz = state.quiz
    if (qz.again) return nextAgain(qz)
    qz.i++; qz.picked = null; qz.built = []; qz.qStart = Date.now()
    qz.entering = qz.i < qz.list.length
    window.scrollTo(0, 0)
    if (qz.i >= qz.list.length && !qz.counted) {
      qz.counted = true
      let bonus = 0
      if (state.quizMode === 'stage') {
        // 별: 다 맞히면 3개, 하나 틀리면 2개, 80% 이상이면 1개(통과)
        const total = qz.list.length, tr = progress.tries || (progress.tries = {})
        tr[state.stage] = (tr[state.stage] || 0) + 1
        qz.stars = qz.right === total ? 3 : qz.right >= total - 1 ? 2 : qz.right >= Math.ceil(total * PASS / 10) ? 1 : 0
        const st = STAGES.find(s => s.id === state.stage)
        const firstClear = qz.stars > 0 && !stageCleared(st.id)
        if (qz.stars > stageStars(st.id)) progress.stages[st.id] = qz.stars
        const next = STAGES[stageIndex(st.id) + 1]
        if (firstClear && next) qz.unlocked = [{ kind: 'stage', label: `${schoolOf(next.school).name} ${next.name}` }, ...unlocksAt(next.id)]
        if (firstClear) { qz.levelUp = playerLevel(); todayStats().stages++ }
        if (firstClear) qz.newCat = CATS.find(c => c.at === st.id)
        if (qz.stars && st.boss && !progress.graduated.includes(st.school)) { progress.graduated.push(st.school); qz.graduated = true }
        bonus = qz.stars * 10 + (qz.graduated ? 100 : 0)
      }
      if (state.quizMode === 'talk' && state.talkQuiz !== 'all' && qz.right >= Math.ceil(qz.list.length * 0.8) && !progress.talkStamps[state.talkQuiz]) {
        progress.talkStamps[state.talkQuiz] = todayStr(); qz.newStamp = talkScene(state.talkQuiz); bonus += 30
      }
      if (state.quizMode === 'sound') saveSound(qz)
      if (state.quizMode === 'review') todayStats().reviews++
      if (state.quizMode === 'place') {
        if (qz.paces) progress.paces = qz.paces
        for (const { q, ok, fast, at, gain } of qz.placeAnswers || []) {
          const stats = recordQuizAnswer(qz, q, ok, fast, at)
          if (gain) creditXP(gain, stats)
        }
        qz.place = applyPlacement(qz)
      }
      if (state.quizMode === 'mock') {
        const sc = mockScore(qz); qz.mock = sc
        if (!progress.mock[state.mockLevel] || sc.score > progress.mock[state.mockLevel]) progress.mock[state.mockLevel] = sc.score
        if (sc.pass) bonus += 50
      }
      qz.xp += 20 + bonus
      bumpToday('quizzes')
      markStudyCompletion()
      recordStudyStats(dueKeys().length, true, state.quizMode === 'review' ? qz.list.length : 0)
      qz.newBadges = checkBadges()
      saveProgress()
      addXP(20 + bonus)
      // 성적은 여기서 이미 정해지고 저장됐다. 틀린 문제는 결과를 보기 전에 한 번 더 (중간에 나가도 성적은 남는다)
      if (startAgain(qz)) { qz.entering = true; render(); return true }
      showQuizDone(qz)
      return true
    }
  },
  todayKanji() { const c = dailyKanji(); state.grade = KANJI[c].grade; go('kanji'); openKanjiChar(c); return true },
  grade(btn) { closePane(); state.grade = Number(btn.dataset.grade); state.kanji = null },
  conjMode(btn) {
    state.conjMode = btn.dataset.mode
    if (state.conjMode === 'practice' && !currentConjPractice()) startConjPractice()
    render()
    app.querySelector('.conj-modes button.on')?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
    return true
  },
  conjPracticeKind(btn) {
    state.conjPracticeKind = btn.dataset.kind
    if (!currentConjPractice()) startConjPractice()
    return renderConjPractice('.practice-submodes button[aria-pressed="true"]')
  },
  pickConjPractice(btn) {
    const run = currentConjPractice(), index = Number(btn.dataset.index)
    const choice = run.list[run.index]?.choices[index]
    if (run.picked !== null || !choice) return true
    run.picked = index
    run.streak = choice.ok ? (run.streak || 0) + 1 : 0
    run.motion = 'scored'
    playAnswerSfx(choice.ok, run.streak)
    if (choice.ok) run.right++
    render()
    showFeedback()
    return true
  },
  nextConjPractice() {
    const run = currentConjPractice()
    if (run.picked === null) return true
    run.index++
    run.picked = null
    run.motion = 'next'
    window.scrollTo(0, 0)
    return renderConjPractice(run.index < run.list.length ? '.practice-question' : '[data-act="restartConjPractice"]')
  },
  restartConjPractice() {
    startConjPractice()
    window.scrollTo(0, 0)
    return renderConjPractice('.practice-question')
  },
  verbRegister(btn) { return setRegister(btn, 'verbRegister') },
  adjRegister(btn) { return setRegister(btn, 'adjRegister') },
  quizMode(btn) { state.quizMode = btn.dataset.mode; newQuiz() },
  quizGrade(btn) { state.quizGrade = Number(btn.dataset.grade); newQuiz() },
  restartQuiz() { newQuiz() },
  unsure() {
    const qz = state.quiz, q = qz && qz.list[qz.i]
    if (!q || qz.picked === null || qz.again || NO_AGAIN.includes(state.quizMode)) return true
    const rv = progress.review || (progress.review = {})
    if (qz.unsure) { if (qz.undo) rv[q.key] = qz.undo; else delete rv[q.key]; qz.undo = null }
    else {
      qz.undo = rv[q.key] ? { ...rv[q.key] } : null
      const previousWrong = qz.undo && !qz.undo.unsure ? { wrongBefore: true } : {}
      rv[q.key] = { ...qz.undo, ...previousWrong, step: 0, due: todayStr(1), unsure: true }
    }
    qz.unsure = !qz.unsure
    toggleTextbookAnswer(qz, qz.unsure)
    saveProgress()
  },
  mockGo() { state.mockIntro = false; state.quiz.qStart = Date.now(); window.scrollTo(0, 0) },
  hsList() { if (state.hsPhase === 'run' && hsGroup(state.hsId) && quizBusy() === false) { state.hsPhase = 'learn'; newQuiz(); window.scrollTo(0, 0) } else return ACTIONS.subExit() },
  // 발음 공식에서 연 수업을 나간다: 앞 화면으로 되돌아가 기록이 쌓이지 않게 한다
  subExit() { if (history.state && history.state.sub) history.back(); else go('sori'); return true },
  toSori() { if (history.state && history.state.sub && history.state.from === 'sori') history.back(); else { state.soriTab = 'learn'; go('sori') } return true },
  hsOpen(btn) { enterSub(); Object.assign(state, { quizMode: 'hansori', hsId: btn.dataset.id, hsPhase: 'learn', view: 'quiz' }); newQuiz(); render(); window.scrollTo(0, 0); return true },
  hsRun() { state.hsPhase = 'run'; newQuiz(); window.scrollTo(0, 0) },
  hsAll() { enterSub(); Object.assign(state, { quizMode: 'hansori', hsId: 'all', hsPhase: 'run', view: 'quiz' }); newQuiz(); render(); window.scrollTo(0, 0); return true },
  hsMoreRow() { state.hsMore = state.hsMore === state.hsId ? '' : state.hsId },
  soriTab(btn) { state.soriTab = btn.dataset.tab; state.soriPick = null },
  soriIni(btn) { state.soriIni = btn.dataset.ini; state.soriPick = null },
  soriPick(btn) { state.soriPick = state.soriPick === btn.dataset.h ? null : btn.dataset.h; setTimeout(() => { const p = document.querySelector('.soripick'); if (p) p.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, 30) },
  startFriend() { enterSub(); state.quizMode = 'friend'; state.view = 'quiz'; newQuiz(); render(); window.scrollTo(0, 0); return true },
  startFix() { history.pushState({ v: 'quiz' }, ''); state.quizMode = 'fix'; state.view = 'quiz'; newQuiz(); render(); window.scrollTo(0, 0); return true },
  startPlace() { history.pushState({ v: 'quiz' }, ''); state.quizMode = 'place'; state.view = 'quiz'; newQuiz(); render(); window.scrollTo(0, 0); return true },
  fixPick(btn) {
    if (state.fixDone) return true
    const c = todayCorrection(); if (!c) return true
    const i = Number(btn.dataset.i), ok = c.opts[i] === c.ans
    playAnswerSfx(ok, 0)
    state.fixDone = { i, ok }
    state.fixFresh = true
    markStudy()
    const rv = progress.review || (progress.review = {})
    if (ok) { todayStats().correct++; if (!progress.learnedGrammar.includes(c.key)) progress.learnedGrammar.push(c.key); addXP(10) }
    else { rv[c.key] = { step: 0, due: todayStr(1) }; if (!progress.wrongGrammar.includes(c.key)) progress.wrongGrammar.push(c.key) }
    saveProgress()
  },
  meExport() { exportProgress(); return true },
  meImport() { document.getElementById('importfile')?.click(); return true },
  meReset() {
    if (!confirm('모든 공부 기록을 지울까요?\n성적, 고양이 친구, 상장, 복습 기록이 모두 사라지고 되돌릴 수 없어요')) return true
    if (!confirm('정말 지울까요? 먼저 "기록 내보내기"로 저장해 두는 걸 권해요')) return true
    try { localStorage.removeItem(STORE_KEY); localStorage.removeItem(STUDY_STATS_KEY) } catch { /* 무시 */ }
    location.reload(); return true
  },
  meSound() { toggleSoundPanel(); return true },
  meTheme(btn) { setTheme(btn.dataset.theme); render(); return true },
  petCat() {
    const b = buddy(), lines = CAT_LINES[b.id] || CAT_LINES.mike
    let say; do { say = pickOne(lines) } while (lines.length > 1 && say === state.catSay)
    state.catSay = say; state.catHop = true
    render()
    clearTimeout(state.catHopTimer)
    state.catHopTimer = setTimeout(() => { state.catHop = false; if (state.view === 'home') render() }, 1400)
    return true
  },
  startSound() { enterSub(); state.quizMode = 'sound'; state.soundId = null; state.soundPhase = 'list'; state.view = 'quiz'; newQuiz(); render(); window.scrollTo(0, 0); return true },
  soundList() { if (state.quiz && state.quiz.i > 0 && state.quiz.i < state.quiz.list.length && !confirm('여기서 그만둘까요?\n지금까지 푼 문제는 기록돼요')) return true; state.soundId = null; state.soundPhase = 'list'; newQuiz(); window.scrollTo(0, 0) },
  soundExit() { return ACTIONS.subExit() },
  soundOpen(btn) {
    state.soundId = btn.dataset.id
    const p = (progress.rules || {})[state.soundId]
    state.soundPhase = p ? 'learn' : 'pre'
    newQuiz(); window.scrollTo(0, 0)
  },
  soundRun() { state.soundPhase = 'run'; newQuiz(); window.scrollTo(0, 0) },
  startMini(btn) { state.miniBack = !!(btn && btn.dataset.back); history.pushState({ v: 'quiz' }, ''); state.quizMode = 'mini'; state.view = 'quiz'; newQuiz(); render(); window.scrollTo(0, 0); return true },
  startReview() { history.pushState({ v: 'quiz' }, ''); state.quizMode = 'review'; state.view = 'quiz'; newQuiz(); render(); window.scrollTo(0, 0); return true },
  startMock(btn) { if (!isOpen('grammar', btn.dataset.level)) return showUnlockHint(btn, 'grammar'); history.pushState({ v: 'quiz' }, ''); state.mockLevel = btn.dataset.level; state.mockIntro = true; state.quizMode = 'mock'; state.view = 'quiz'; newQuiz(); render(); window.scrollTo(0, 0); return true },
  openChest(btn) {
    const t = todayStats()
    if (t.chest || todayMissions(t).some(m => m.get(t) < m.need)) return true
    const gain = 30 + Math.floor(Math.random() * 11) * 5
    t.chest = gain; progress.chests = (progress.chests || 0) + 1
    const [x, y] = centerOf(btn)
    confetti(x, y, 60); SFX.stamp(); addXP(gain)
    checkBadges(); saveProgress(); render()
    return true
  },
  reportCard(btn) { showReportCard(btn.dataset.school); return true },
  numQuiz() { const w = cardList()[cardIndex()]; state.quizMode = 'num'; state.numQuiz = w ? w.g : 'all'; openFree(); return true },
  onoQuiz() { const w = cardList()[cardIndex()]; state.quizMode = 'ono'; state.onoQuiz = w ? w.cat : 'all'; openFree(); return true },
  talkOpen(btn) { history.pushState({ v: 'talk', scene: btn.dataset.id }, ''); state.talkScene = btn.dataset.id; todayStats().scenes = (todayStats().scenes || 0) + 1; saveProgress(); window.scrollTo(0, 0) },
  talkBack() { history.back(); return true },
  talkCasual() { state.showCasual = !state.showCasual },
  talkQuiz() { state.quizMode = 'talk'; state.talkQuiz = state.talkScene || 'all'; openFree(); return true },
  place(btn) { const qz = state.quiz; if (qz.picked !== null) return true; qz.built.push(Number(btn.dataset.p)) },
  unplace(btn) { const qz = state.quiz; if (qz.picked !== null) return true; qz.built.splice(Number(btn.dataset.k), 1) },
  checkOrder() {
    const qz = state.quiz, q = qz.list[qz.i]
    if (!q || !q.order || qz.built.length !== q.order.parts.length) return true
    pick(q.order.alt ? (gOrderOk(q.order.plain, q.order.alt, qz.built) ? 0 : 1) : qz.built.every((v, i) => v === i) ? 0 : 1)
    return true
  },
  setBuddy(btn) {
    const c = catById(btn.dataset.id)
    if (!catOpen(c)) return true
    progress.buddy = c.id; saveProgress()
    render()
    const card = document.querySelector(`.catcard[data-id="${c.id}"]`) || document.querySelector('.newcat')
    if (card) { const [x, y] = centerOf(card); confetti(x, y, 24) }
    SFX.stamp()
    return true
  },
  kanjiQuiz() { if (!isOpen('kanji', state.grade)) return; state.quizMode = 'kanji'; state.quizGrade = state.grade; openFree(); return true },
  pickCard(el) { closePane(); state.cardIdx[state.cardType] = Number(el.value); state.kanji = null; markSeen() },
  conjGroup(btn) { state.conjGroup = Number(btn.dataset.group) },
  conjLevel(btn) { if (!isOpen('verb', btn.dataset.level)) return showUnlockHint(btn, 'verb'); state.conjLevel = btn.dataset.level },
}

function openVerb(row) {
  state.verb = Number(row.dataset.verb)
  state.conjMode = 'one'
  render()
  window.scrollTo(0, 0)
}

function openKanjiChar(c) { openKanji({ dataset: { kanji: c } }) }

function openKanji(el) {
  if (state.kanji === el.dataset.kanji && history.state && history.state.pane) { history.back(); return }
  state.kanji = state.kanji === el.dataset.kanji ? null : el.dataset.kanji
  if (state.kanji) {
    openPane()
    for (const ch of state.kanji) {
      if (KANJI[ch] && !progress.seenKanji.includes(ch)) progress.seenKanji.push(ch)
    }
    if (state.grade >= 10 && state.view === 'kanji' && !progress.seenHigh.includes(state.kanji)) progress.seenHigh.push(state.kanji)
    saveProgress()
  }
  render()
  const detail = document.getElementById('kdetail')
  if (detail) detail.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

document.addEventListener('click', e => {
  const button = e.target.closest('button:not(:disabled):not([aria-disabled="true"])')
  if (button && !button.closest('#opening, #app-guide, #soundpanel') &&
      !button.matches('[data-go], [data-pick], [data-act="checkOrder"], [data-act="prevCard"], [data-act="nextCard"], [data-act="sound"]')) SFX.tap()
  const goBtn = e.target.closest('[data-go]')
  if (goBtn) {
    if (goBtn.dataset.go === 'cards') { go('cards'); markSeen(); return }
    if (goBtn.dataset.go === 'quiz') state.quizTab = 'quest'   // 성적표 단추는 늘 성적표로
    return go(goBtn.dataset.go)
  }
  const act = e.target.closest('button[data-act]')
  if (act && ACTIONS[act.dataset.act]) { if (!ACTIONS[act.dataset.act](act)) render(); return }
  const choice = e.target.closest('[data-pick]')
  if (choice) return pick(Number(choice.dataset.pick))
  const kj = e.target.closest('[data-kanji]')
  if (kj) return openKanji(kj)
  const vr = e.target.closest('tr[data-verb]')
  if (vr) openVerb(vr)
})

document.addEventListener('keydown', e => {
  // 퀴즈: 1~4 키로 고르기, Enter로 계속
  if (state.view === 'quiz' && state.quiz && state.quiz.i < state.quiz.list.length && !e.target.closest?.('select')) {
    const n = Number(e.key)
    if (state.quiz.picked === null && !state.quiz.list[state.quiz.i].order && n >= 1 && n <= state.quiz.list[state.quiz.i].choices.length) { e.preventDefault(); return pick(n - 1) }
  }
  const vr = e.target.closest && e.target.closest('tr[data-verb]')
  if (vr && e.key === 'Enter') { e.preventDefault(); openVerb(vr); return }
  const kj = e.target.closest && e.target.closest('.masu-group[data-kanji]')
  if (kj && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openKanji(kj) }
})

document.addEventListener('change', e => {
  if (e.target.matches('select[data-act="pickVerb"]')) { state.verb = Number(e.target.value); render() }
  if (e.target.matches('select[data-act="pickCard"]')) { ACTIONS.pickCard(e.target); render() }
  if (e.target.matches('select[data-act="quizGradeSel"]')) { state.quizGrade = Number(e.target.value); newQuiz(); render() }
  if (e.target.matches('select[data-act="quizLevelSel"]')) { state.quizLevel = e.target.value; newQuiz(); render() }
  if (e.target.matches('select[data-act="onoQuizSel"]')) { state.onoQuiz = e.target.value; newQuiz(); render() }
  if (e.target.matches('select[data-act="numQuizSel"]')) { state.numQuiz = e.target.value; newQuiz(); render() }
  if (e.target.matches('select[data-act="talkQuizSel"]')) { state.talkQuiz = e.target.value; newQuiz(); render() }
  if (e.target.matches('select[data-act="verbLevelSel"]')) { state.verbQuizLevel = e.target.value; newQuiz(); render() }
})

// ───── 오프라인 (홈 화면에 추가해서 쓸 때) ─────
let offlineReady = false

// ───── 소리 설정: 배경음악·효과음 음량을 따로 ─────
function volNow(kind) { return kind === 'music' ? (progress.music ? progress.musicVol ?? 1 : 0) : (progress.sound ? progress.sfxVol ?? 1 : 0) }
function volRow(kind, label) {
  const v = Math.round(volNow(kind) * 100)
  return `<div class="sp-row" data-kind="${kind}">
    <button class="sp-mute${v ? '' : ' off'}" data-mute="${kind}" aria-label="${label} ${v ? '끄기' : '켜기'}">${schoolSoundIcon(kind)}</button>
    <label class="sp-name" for="vol-${kind}">${label}</label>
    <input id="vol-${kind}" type="range" min="0" max="100" step="5" value="${v}" style="--v:${v}%">
    <span class="sp-val num">${v}</span></div>`
}
function setVol(kind, v, done) {
  const on = v > 0
  if (kind === 'music') { if (on) progress.musicVol = v; progress.music = on; if (done) progress.bgmOptIn = true }
  else {
    if (on) progress.sfxVol = v
    else stopSfx()
    progress.sound = on
    updateSfxVolume()
  }
  updateTop()
  if (kind === 'music' && !on) stopBgm()
  if (kind === 'music' && on && !done && CAN_VOL && bgm) {
    bgm.volume = v
    if (bgm.paused) playBgm()
  }
  if (!done) return
  saveProgress()
  if (on) {
    if (kind === 'music') { rebuildBgm(); playBgm() }
    else SFX.tap()
  }
}
function toggleSoundPanel() {
  const old = document.getElementById('soundpanel')
  if (old?.open) { old.close(); return }
  const el = document.createElement('dialog')
  el.id = 'soundpanel'
  el.className = 'soundpanel'
  overlayHistory.set(el, history.state)
  el.setAttribute('aria-label', '소리 설정')
  const draw = () => {
    el.innerHTML = `<div class="sp-head"><b>소리 설정</b><button class="sp-close" data-close aria-label="닫기"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12 M18 6 6 18"/></svg></button></div>
      ${volRow('music', '배경음악')}
      ${TRACK_LIST.length > 1 ? `<div class="sp-track">
        <select id="tracksel" aria-label="곡 고르기"><option value="all" ${trackMode() === 'all' ? 'selected' : ''}>모든 곡 섞어 듣기</option>${TRACK_LIST.map(i => `<option value="${i}" ${trackMode() === i ? 'selected' : ''}>${TRACKS[i].name} (한 곡 반복)</option>`).join('')}</select>
        <button class="sp-next" data-skip aria-label="다음 곡"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l9 7-9 7z M18 5v14"/></svg></button></div>
        <p class="sp-now" ${trackNow < 0 ? 'hidden' : ''}>지금 · <b id="nowplaying">${trackNow >= 0 ? TRACKS[trackNow].name : ''}</b></p>` : ''}
      ${volRow('sfx', '효과음')}
      <p class="sp-note">0으로 내리면 꺼져요 · 전체 크기는 폰 음량 버튼으로</p>`
  }
  draw()
  el.addEventListener('input', e => {
    const r = e.target.closest('input[type=range]'); if (!r) return
    const row = r.closest('.sp-row'), v = Number(r.value)
    row.querySelector('.sp-val').textContent = v
    r.style.setProperty('--v', v + '%')
    setVol(row.dataset.kind, v / 100, false)
    const mute = row.querySelector('.sp-mute')
    mute.classList.toggle('off', !v)
    mute.setAttribute('aria-label', `${row.querySelector('.sp-name').textContent} ${v ? '끄기' : '켜기'}`)
  })
  el.addEventListener('change', e => {
    if (e.target.id === 'tracksel') { chooseTrack(e.target.value === 'all' ? 'all' : Number(e.target.value)); return }
    const r = e.target.closest('input[type=range]'); if (!r) return
    setVol(r.closest('.sp-row').dataset.kind, Number(r.value) / 100, true)
  })
  el.addEventListener('click', e => {
    e.stopPropagation()
    if (e.target === el) {
      const { left, right, top, bottom } = el.getBoundingClientRect()
      if (e.clientX < left || e.clientX >= right || e.clientY < top || e.clientY >= bottom) el.close()
      return
    }
    if (e.target.closest('[data-close]')) { el.close(); return }
    if (e.target.closest('[data-skip]')) { skipTrack(); SFX.tap(); return }
    const m = e.target.closest('[data-mute]')
    if (m) {
      const kind = m.dataset.mute
      setVol(kind, volNow(kind) > 0 ? 0 : (kind === 'music' ? progress.musicVol : progress.sfxVol) || 0.6, true)
      draw()
    }
  })
  el.addEventListener('close', () => el.remove())
  document.body.appendChild(el)
  el.showModal()
}

// ───── 첫 사용 안내 ─────
const APP_GUIDE = [
  { view: 'home', draw: homeView, test: true, mood: 'think', title: '수준 테스트부터 시작해요', text: '12문제로 내 학기를 정해요.<br>결과에서 <strong>「이 학기로 편입하기」</strong>를 눌러요.' },
  { view: 'home', draw: homeView, mood: 'mascot', title: '홈 · 오늘의 공부', text: '하단의 <strong>홈</strong>에서는 하던 수업을 이어 가고 오늘의 숙제와 쪽지 시험을 확인해요.' },
  { view: 'quiz', draw: questView, mood: 'cheer', title: '성적표 · 학기와 성적', text: '하단의 <strong>성적표</strong>에서는 학기별 성적을 보고, 열린 학기 칸을 눌러 수업을 시작해요.' },
  { view: 'study', draw: studyView, mood: 'party', title: '자습실 · 과목별 연습', text: '하단의 <strong>자습실</strong>에서는 발음 공식, 단어·한자, 문법, 회화를 골라 연습해요.' },
]

function maybeShowAppGuide() {
  if (!progress.guideSeen && !progress.placed && !clearedCount() && !progress.bookStarted && !progress.lastStudy) showAppGuide()
}

function showAppGuide() {
  if (document.getElementById('app-guide')) return
  const previous = document.activeElement
  const previousScroll = window.scrollY
  const tabs = [...document.querySelectorAll('.tabbar button')]
  const activeTab = tabs.find(b => b.classList.contains('on'))
  const canStart = !progress.placed && clearedCount() < 3
  const scenes = canStart ? APP_GUIDE : APP_GUIDE.slice(1)
  const cat = buddy()
  const preview = document.createElement('main')
  preview.setAttribute('aria-hidden', 'true')
  preview.inert = true
  const dialog = document.createElement('dialog')
  dialog.id = 'app-guide'
  overlayHistory.set(dialog, history.state)
  dialog.setAttribute('aria-labelledby', 'app-guide-label')
  dialog.innerHTML = `<div class="guide-shade" aria-hidden="true"></div>
    <div class="guide-spot" aria-hidden="true"></div>
    <svg class="guide-arrow" aria-hidden="true"><path pathLength="1"/><path pathLength="1"/></svg>
    <div class="guide-touch" aria-hidden="true"></div>
    <button class="guide-hit" type="button" data-guide="start" aria-label="수준 테스트 시작" hidden></button>
    <div class="guide-head"><span id="app-guide-label">사용 안내 <b></b></span><button type="button" data-guide="skip">건너뛰기 <span aria-hidden="true">×</span></button><div class="guide-progress" aria-hidden="true">${scenes.map(() => '<i></i>').join('')}</div></div>
    <section class="guide-sheet">
      <img class="guide-cat" width="320" height="320" alt="">
      <h2 tabindex="-1" aria-describedby="guide-description"></h2><p id="guide-description"></p>
      <div class="guide-controls"><button type="button" data-guide="prev">이전</button><button type="button" data-guide="next"></button></div>
    </section>`
  const sheet = dialog.querySelector('.guide-sheet')
  const mascot = sheet.querySelector('.guide-cat')
  const title = sheet.querySelector('h2')
  const hit = dialog.querySelector('.guide-hit')
  const paths = dialog.querySelectorAll('.guide-arrow path')
  const prev = dialog.querySelector('[data-guide="prev"]')
  const next = dialog.querySelector('[data-guide="next"]')
  let step = 0, target
  const position = () => {
    const frame = dialog.getBoundingClientRect(), tabBar = tabs[0].parentElement.getBoundingClientRect()
    if (scenes[step].test && target.closest('main') && target.getBoundingClientRect().bottom > tabBar.top - 8) {
      window.scrollBy(0, target.getBoundingClientRect().bottom - tabBar.top + 8)
    }
    const rect = target.getBoundingClientRect()
    const left = rect.left - frame.left - 4, right = rect.right - frame.left + 4
    const top = Math.max(0, rect.top - frame.top - 4), bottom = Math.min(frame.height, rect.bottom - frame.top + 4)
    const x = (left + right) / 2, y = (top + bottom) / 2
    const headHeight = dialog.querySelector('.guide-head').offsetHeight
    const noteTop = Math.max(headHeight + 28, top - sheet.offsetHeight - 66)
    const fromX = Math.max(sheet.offsetLeft + 22, Math.min(x - 53, sheet.offsetLeft + sheet.offsetWidth - 50))
    const fromY = noteTop + sheet.offsetHeight - 3, toY = top - 9
    for (const [key, value] of Object.entries({ left, right, top, bottom, x, y, note: noteTop })) dialog.style.setProperty(`--guide-${key}`, `${value}px`)
    paths[0].setAttribute('d', `M${fromX} ${fromY} C${fromX + 7} ${fromY + 25} ${x + 14} ${toY - 36} ${x} ${toY}`)
    paths[1].setAttribute('d', `M${x - 6} ${toY - 15} ${x} ${toY} ${x + 14} ${toY - 6}`)
    dialog.classList.toggle('guide-tight', toY - fromY < 24)
    dialog.classList.toggle('guide-cat-tight', noteTop - headHeight < mascot.offsetHeight)
  }
  const draw = () => {
    const scene = scenes[step]
    const tab = tabs.find(b => b.dataset.go === scene.view)
    tabs.forEach(b => b.classList.toggle('on', b === tab))
    if (preview.dataset.view !== scene.view) {
      preview.dataset.view = scene.view
      preview.innerHTML = scene.draw()
    }
    const test = scene.test && preview.querySelector('.desk [data-act="startPlace"]')
    target = test || tab
    hit.hidden = !test
    mascot.src = catFace(cat, scene.mood)
    title.textContent = scene.title
    sheet.querySelector('p').innerHTML = scene.text
    dialog.querySelector('.guide-head b').textContent = `${step + 1} / ${scenes.length}`
    dialog.querySelectorAll('.guide-progress i').forEach((mark, i) => mark.classList.toggle('on', i <= step))
    prev.hidden = step === 0
    next.textContent = step < scenes.length - 1 ? '다음' : canStart ? '수준 테스트 시작' : '안내 닫기'
    window.scrollTo(0, 0)
    position()
    dialog.classList.remove('guide-animate')
    void dialog.offsetWidth
    dialog.classList.add('guide-animate')
    title.focus({ preventScroll: true })
    // 포커스와 첫 화면 배치가 적용된 뒤 한 번 더 맞춘다.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!dialog.open) return
      position()
      dialog.classList.add('guide-ready')
    }))
  }
  dialog.addEventListener('click', e => {
    const button = e.target.closest('[data-guide]')
    if (!button) return
    if (button.dataset.guide === 'skip') { SFX.tap(); dialog.close(); return }
    if (button === hit || (button === next && step === scenes.length - 1)) {
      if (canStart) SFX.tap(); else SFX.paper()
      dialog.close(canStart ? 'start' : '')
      return
    }
    SFX.paper()
    step += button === prev ? -1 : 1
    draw()
  })
  const observer = new ResizeObserver(position)
  dialog.addEventListener('close', () => {
    observer.disconnect()
    window.removeEventListener('resize', position)
    dialog.remove()
    preview.remove()
    app.hidden = false
    tabs.forEach(b => b.classList.toggle('on', b === activeTab))
    progress.guideSeen = true
    saveProgress()
    if (dialog.returnValue === 'start') {
      ACTIONS.startPlace()
      app.querySelector('[aria-label="홈으로"]')?.focus({ preventScroll: true })
    } else {
      const target = previous !== document.body && previous.isConnected ? previous : app.querySelector('[data-act="startPlace"]')
      window.scrollTo(0, previousScroll)
      target?.focus({ preventScroll: true })
    }
  })
  app.after(preview)
  app.hidden = true
  document.body.appendChild(dialog)
  dialog.showModal()
  draw()
  observer.observe(sheet)
  observer.observe(preview)
  observer.observe(document.querySelector('.top'))
  observer.observe(tabs[0].parentElement)
  document.fonts.ready.then(() => { if (dialog.open) position() })
  window.addEventListener('resize', position)
}

// ───── 오프닝: 앱을 켤 때 한 번 ─────
const OPENING_TITLE_STROKES = [
  ["M9 23 L54 21 L55 78 L9 79 Z","translate(20 20) scale(2)",17,30,350],
  ["M81 7 C80 36 82 66 81 97","translate(20 20) scale(2)",17,30,390],
  ["M22 11 L79 9 L78 47 L23 49 Z","translate(238 24) scale(2)",17,30,420],
  ["M38 61 L37 84","translate(238 24) scale(2)",17,20,460],
  ["M63 60 L63 84","translate(238 24) scale(2)",17,20,480],
  ["M5 87 C34 84 66 85 96 85","translate(238 24) scale(2)",17,30,510],
  ["M25 8 L43 7","translate(456 20) scale(2)",17,20,550],
  ["M9 24 C26 22 40 22 57 22","translate(456 20) scale(2)",17,30,570],
  ["M20 46 A13 13 0 1 1 46 46 A13 13 0 1 1 20 46","translate(456 20) scale(2)",17,40,610],
  ["M77 5 L78 66","translate(456 20) scale(2)",17,20,650],
  ["M79 36 L95 35","translate(456 20) scale(2)",17,20,680],
  ["M22 70 L22 93 C42 93 64 93 86 91","translate(456 20) scale(2)",17,30,710],
  ["M11 28 A20 19 0 1 1 51 28 A20 19 0 1 1 11 28","translate(720 24) scale(2)",17,40,750],
  ["M80 5 L79 50","translate(720 24) scale(2)",17,20,790],
  ["M22 61 L80 60 L79 76 L23 77 L23 94 C44 94 64 93 85 92","translate(720 24) scale(2)",17,40,820],
  ["M24 8 L25 43 L75 42 L76 7","translate(938 20) scale(2)",17,30,870],
  ["M25 25 L75 24","translate(938 20) scale(2)",17,20,900],
  ["M50 44 L50 59","translate(938 20) scale(2)",17,20,930],
  ["M5 61 C34 58 66 59 95 59","translate(938 20) scale(2)",17,30,960],
  ["M22 74 L22 95 C42 95 62 94 83 93","translate(938 20) scale(2)",17,30,990],
  ["M6 53 A24 25 0 1 1 54 53 A24 25 0 1 1 6 53","translate(1156 24) scale(2)",17,40,1030],
  ["M82 5 C82 34 83 66 82 97","translate(1156 24) scale(2)",17,30,1070],
  ["M81 52 L62 53","translate(1156 24) scale(2)",17,20,1110],
]
const OPENING_NEKO_STROKES = [
  ["M34 5 C28 17 18 26 6 32","translate(40 190) scale(3.9)",15,50,1260],
  ["M13 9 C40 28 43 74 33 91 C31 95 26 93 20 88","translate(40 190) scale(3.9)",15,70,1330],
  ["M34 40 C27 53 17 62 5 69","translate(40 190) scale(3.9)",15,50,1410],
  ["M44 22 L97 21","translate(40 190) scale(3.9)",15,40,1480],
  ["M60 7 L61 36","translate(40 190) scale(3.9)",15,40,1540],
  ["M81 6 L80 36","translate(40 190) scale(3.9)",15,40,1600],
  ["M50 48 L52 94","translate(40 190) scale(3.9)",15,40,1660],
  ["M50 49 L93 47 L92 94","translate(40 190) scale(3.9)",15,50,1720],
  ["M71 49 L71 91","translate(40 190) scale(3.9)",15,40,1790],
  ["M52 69 L91 68","translate(40 190) scale(3.9)",15,40,1850],
  ["M53 91 L91 90","translate(40 190) scale(3.9)",15,40,1910],
  ["M26 5 C28 34 27 66 26 96","translate(90 40) scale(1.3)",30,120,2320],
  ["M7 30 L41 25 C33 44 20 62 6 78 C24 52 50 32 68 33 C90 35 93 62 84 80 C76 95 56 95 57 83 C58 72 78 74 95 93","translate(90 40) scale(1.3)",30,190,2460],
  ["M22 20 C44 13 62 13 80 20 C75 25 69 29 64 34","translate(268 40) scale(1.3)",30,120,2670],
  ["M20 60 C10 84 34 91 86 82","translate(268 40) scale(1.3)",30,90,2810],
]

function openingStrokes(strokes) {
  return strokes.map(([shape, transform, width, time, delay]) =>
    `<path d="${shape}" transform="${transform}" stroke-width="${width}" pathLength="1" style="animation-duration:${time}ms;animation-delay:${delay}ms"/>`).join('')
}

function openingDate() {
  const [year, month, day] = todayStr().split('-').map(Number)
  const kanji = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九']
  const number = n => n < 10 ? kanji[n] : (n >= 20 ? kanji[Math.floor(n / 10)] : '') + '十' + kanji[n % 10]
  const weekday = '日月火水木金土'[new Date(year, month - 1, day).getDay()]
  return `${number(month)}月${number(day)}日 ${weekday}曜日`
}

// 아이폰은 화면을 눌러야 소리가 나므로, 소리 켜고 시작할 때만 시작음과 배경음악을 튼다
function showOpening() {
  try { if (sessionStorage.getItem('opened')) { maybeShowAppGuide(); return } } catch { /* 저장 못 하면 매번 보여 준다 */ }
  const cat = buddy()
  const school = outfit()
  const picture = cat.id === 'mike' && school === 'elem' ? IMAGES['op-mike'] : catImage(cat)
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  const el = document.createElement('div')
  el.id = 'opening'
  el.setAttribute('role', 'dialog')
  el.setAttribute('aria-modal', 'true')
  el.setAttribute('aria-label', '미묘한 일본어 시작 화면')
  el.style.setProperty('--op-board-image', `url("${IMAGES['op-board']}")`)
  el.innerHTML = `
    <div class="op-writing">
      <h1 class="op-title">
        <span class="op-title-text">미묘한 일본어</span>
        <svg viewBox="0 0 1400 240" aria-hidden="true">
          <mask id="op-title-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="1400" height="240">${openingStrokes(OPENING_TITLE_STROKES)}</mask>
          <image href="${IMAGES['op-title']}" width="1400" height="240" mask="url(#op-title-mask)"/>
        </svg>
      </h1>
      <svg class="op-neko" viewBox="20 10 440 600" aria-hidden="true">
        <mask id="op-neko-mask" maskUnits="userSpaceOnUse" x="20" y="10" width="440" height="600">${openingStrokes(OPENING_NEKO_STROKES)}</mask>
        <image href="${IMAGES['op-neko']}" x="20" y="10" width="440" height="600" mask="url(#op-neko-mask)"/>
      </svg>
      <p class="op-tag"><span>뜻은 알죠.</span> <span>읽는 법만 고쳐요</span></p>
      <img class="op-mascot" data-cat="${cat.id}" data-school="${school}" src="${picture}" alt="">
    </div>
    <div class="op-tray">
      <button type="button" class="op-start" data-snd="on">효과음 켜고 시작</button>
      <button type="button" class="op-quiet" data-snd="off">조용히 시작</button>
    </div>
    <div class="op-date" lang="ja"><span>${openingDate()}</span><span>日直　${cat.jp}</span></div>`
  const title = el.querySelector('.op-title')
  title.querySelector('image').addEventListener('error', () => title.classList.add('fallback'))
  const background = [...document.querySelectorAll('body > .top, body > #app, body > .tabbar')].filter(node => !node.inert)
  background.forEach(node => { node.inert = true })
  document.documentElement.classList.add('opening')
  document.body.appendChild(el)
  const finish = () => {
    el.remove()
    background.forEach(node => { node.inert = false })
    document.documentElement.classList.remove('opening')
    riseView(false)
    app.querySelector('.hero .says')?.classList.add('says-in')
    maybeShowAppGuide()
  }
  el.addEventListener('click', e => {
    const button = e.target.closest('[data-snd]')
    if (!button || el.classList.contains('out')) return
    el.classList.add('out')
    try { sessionStorage.setItem('opened', '1') } catch { /* 무시 */ }
    const on = button.dataset.snd === 'on'
    progress.sound = on
    if (on) { SFX.start(); playBgm() }
    else { progress.music = false; stopSfx(); stopBgm() }
    updateTop()
    progress.openedOn = todayStr(); saveProgress()
    if (reducedMotion.matches) finish()
    else setTimeout(finish, 400)
  })
  el.querySelector('.op-start').focus({ preventScroll: true })
}

// 예전 기록에서 수업을 끝냈다고 확인할 수 있는 오늘만 읽어 온다.
if (!progress.weekGoal && progress.today.date === studyDate() && progress.today.quizzes > 0) markStudyCompletion()
checkBadges(); saveProgress()

// 화면을 먼저 그린다. 오프라인 준비가 실패해도 앱은 열려야 한다.
render()
showOpening()
document.addEventListener('visibilitychange', () => { if (!document.hidden) recordStudyStats(dueKeys().length) })

// claude.ai 미리보기처럼 막힌 곳에서는 serviceWorker를 읽기만 해도 오류가 나므로 전부 try 안에서 한다
try {
  if (window.isSecureContext && /^https:|^http:\/\/localhost/.test(location.href) && !window.APP_IMAGES) {
    navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => {
      offlineReady = true
      if (state.view === 'home') render()
    }).catch(() => {})
  }
} catch { /* 서비스 워커를 쓸 수 없는 곳 */ }

// 한국 소리로 찾기: 글자를 넣는 대로 아래에 보여 준다 (화면을 다시 그리지 않아 글자가 끊기지 않는다)
document.addEventListener('input', e => {
  if (e.target.id !== 'hsq') return
  state.hsq = e.target.value
  if (!state.hsq.trim()) state.hsLast = ''
  const out = document.getElementById('hsout')
  if (out) { out.innerHTML = hsResult(state.hsq); wrapPhrases(out) }
})
