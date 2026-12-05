// 오프라인용 서비스 워커: 앱 파일을 폰에 저장해 두고 인터넷 없이도 연다.
// 인터넷이 될 때는 항상 새 파일을 받고, 그 사본을 저장해 둔다.
const VERSION = 'v142'
const CACHE = `nihongo-${VERSION}`
const FONT_CACHE = 'nihongo-fonts-1'   // 글꼴은 버전이 바뀌어도 지우지 않는다
const IMG_CACHE = 'nihongo-img-2'   // 그림을 바꾸면 숫자를 올린다
const AUDIO_CACHE = 'nihongo-audio-10'   // 소리 파일을 바꾸면 숫자를 올린다
const FILES = [
  './',
  './index.html',
  './sw.js',
  './fonts/jua.css',
  './fonts/jua/latin.woff2',
  './style.css',
  './plain.css',
  './app.js',
  './quiz.js',
  './hansori.js',
  './data/nuance.js',
  './level.js',
  './conjugate.js',
  './data/words.js',
  './data/adjectives.js',
  './data/nouns.js',
  './data/kanji.js',
  './data/textbook.js',
  './data/highkanji.js',
  './data/grammar.js', './data/grammarq.js',
  './data/talk.js',
  './data/ono.js', './data/talkq.js', './data/verbpairs.js', './data/friends.js',
  './data/numbers.js',
  './manifest.webmanifest',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/favicon-16.png',
  './icons/favicon-32.png',
  './icons/favicon-48.png',
  './icons/favicon.ico',
  './icons/mark.png',
  './images/home.webp',
  './images/home-summer.webp',
  './images/home-autumn.webp',
  './images/home-winter.webp',
  './images/op-board.webp',
  './images/op-title.webp',
  './images/op-neko.webp',
  './images/op-mike.webp',
  './images/kanji.webp',
  './images/quiz.webp',
  './images/mascot.webp',
  './images/mascot-think.webp',
  './images/mascot-cheer.webp',
  './images/mascot-sad.webp',
  './images/mascot-party.webp',
  './images/cat-kuro.webp',
  './images/cat-shiro.webp',
  './images/cat-mikan.webp',
  './images/cat-moka.webp',
  './images/cat-hachi.webp',
  './images/cat-gin.webp',
  './images/cat-tora.webp',
  './images/cat-maru.webp',
  './images/cat-sabi.webp',
  './images/cat-mofu.webp',
  './images/cat-kuro-think.webp',
  './images/cat-kuro-cheer.webp',
  './images/cat-kuro-sad.webp',
  './images/cat-kuro-party.webp',
  './images/cat-shiro-think.webp',
  './images/cat-shiro-cheer.webp',
  './images/cat-shiro-sad.webp',
  './images/cat-shiro-party.webp',
  './images/cat-mikan-think.webp',
  './images/cat-mikan-cheer.webp',
  './images/cat-mikan-sad.webp',
  './images/cat-mikan-party.webp',
  './images/cat-moka-think.webp',
  './images/cat-moka-cheer.webp',
  './images/cat-moka-sad.webp',
  './images/cat-moka-party.webp',
  './images/cat-hachi-think.webp',
  './images/cat-hachi-cheer.webp',
  './images/cat-hachi-sad.webp',
  './images/cat-hachi-party.webp',
  './images/cat-gin-think.webp',
  './images/cat-gin-cheer.webp',
  './images/cat-gin-sad.webp',
  './images/cat-gin-party.webp',
  './images/cat-tora-think.webp',
  './images/cat-tora-cheer.webp',
  './images/cat-tora-sad.webp',
  './images/cat-tora-party.webp',
  './images/cat-maru-think.webp',
  './images/cat-maru-cheer.webp',
  './images/cat-maru-sad.webp',
  './images/cat-maru-party.webp',
  './images/cat-sabi-think.webp',
  './images/cat-sabi-cheer.webp',
  './images/cat-sabi-sad.webp',
  './images/cat-sabi-party.webp',
  './images/cat-mofu-think.webp',
  './images/cat-mofu-cheer.webp',
  './images/cat-mofu-sad.webp',
  './images/cat-mofu-party.webp',
  './images/cat-mike-mid.webp',
  './images/cat-mike-mid-think.webp',
  './images/cat-mike-mid-cheer.webp',
  './images/cat-mike-mid-sad.webp',
  './images/cat-mike-mid-party.webp',
  './images/cat-mike-high.webp',
  './images/cat-mike-high-think.webp',
  './images/cat-mike-high-cheer.webp',
  './images/cat-mike-high-sad.webp',
  './images/cat-mike-high-party.webp',
  './images/cat-kuro-mid.webp',
  './images/cat-kuro-mid-think.webp',
  './images/cat-kuro-mid-cheer.webp',
  './images/cat-kuro-mid-sad.webp',
  './images/cat-kuro-mid-party.webp',
  './images/cat-kuro-high.webp',
  './images/cat-kuro-high-think.webp',
  './images/cat-kuro-high-cheer.webp',
  './images/cat-kuro-high-sad.webp',
  './images/cat-kuro-high-party.webp',
  './images/cat-shiro-mid.webp',
  './images/cat-shiro-mid-think.webp',
  './images/cat-shiro-mid-cheer.webp',
  './images/cat-shiro-mid-sad.webp',
  './images/cat-shiro-mid-party.webp',
  './images/cat-shiro-high.webp',
  './images/cat-shiro-high-think.webp',
  './images/cat-shiro-high-cheer.webp',
  './images/cat-shiro-high-sad.webp',
  './images/cat-shiro-high-party.webp',
  './images/cat-mikan-mid.webp',
  './images/cat-mikan-mid-think.webp',
  './images/cat-mikan-mid-cheer.webp',
  './images/cat-mikan-mid-sad.webp',
  './images/cat-mikan-mid-party.webp',
  './images/cat-mikan-high.webp',
  './images/cat-mikan-high-think.webp',
  './images/cat-mikan-high-cheer.webp',
  './images/cat-mikan-high-sad.webp',
  './images/cat-mikan-high-party.webp',
  './images/cat-moka-mid.webp',
  './images/cat-moka-mid-think.webp',
  './images/cat-moka-mid-cheer.webp',
  './images/cat-moka-mid-sad.webp',
  './images/cat-moka-mid-party.webp',
  './images/cat-moka-high.webp',
  './images/cat-moka-high-think.webp',
  './images/cat-moka-high-cheer.webp',
  './images/cat-moka-high-sad.webp',
  './images/cat-moka-high-party.webp',
  './images/cat-hachi-mid.webp',
  './images/cat-hachi-mid-think.webp',
  './images/cat-hachi-mid-cheer.webp',
  './images/cat-hachi-mid-sad.webp',
  './images/cat-hachi-mid-party.webp',
  './images/cat-hachi-high.webp',
  './images/cat-hachi-high-think.webp',
  './images/cat-hachi-high-cheer.webp',
  './images/cat-hachi-high-sad.webp',
  './images/cat-hachi-high-party.webp',
  './images/cat-gin-mid.webp',
  './images/cat-gin-mid-think.webp',
  './images/cat-gin-mid-cheer.webp',
  './images/cat-gin-mid-sad.webp',
  './images/cat-gin-mid-party.webp',
  './images/cat-gin-high.webp',
  './images/cat-gin-high-think.webp',
  './images/cat-gin-high-cheer.webp',
  './images/cat-gin-high-sad.webp',
  './images/cat-gin-high-party.webp',
  './images/cat-tora-mid.webp',
  './images/cat-tora-mid-think.webp',
  './images/cat-tora-mid-cheer.webp',
  './images/cat-tora-mid-sad.webp',
  './images/cat-tora-mid-party.webp',
  './images/cat-tora-high.webp',
  './images/cat-tora-high-think.webp',
  './images/cat-tora-high-cheer.webp',
  './images/cat-tora-high-sad.webp',
  './images/cat-tora-high-party.webp',
  './images/cat-maru-mid.webp',
  './images/cat-maru-mid-think.webp',
  './images/cat-maru-mid-cheer.webp',
  './images/cat-maru-mid-sad.webp',
  './images/cat-maru-mid-party.webp',
  './images/cat-maru-high.webp',
  './images/cat-maru-high-think.webp',
  './images/cat-maru-high-cheer.webp',
  './images/cat-maru-high-sad.webp',
  './images/cat-maru-high-party.webp',
  './images/cat-sabi-mid.webp',
  './images/cat-sabi-mid-think.webp',
  './images/cat-sabi-mid-cheer.webp',
  './images/cat-sabi-mid-sad.webp',
  './images/cat-sabi-mid-party.webp',
  './images/cat-sabi-high.webp',
  './images/cat-sabi-high-think.webp',
  './images/cat-sabi-high-cheer.webp',
  './images/cat-sabi-high-sad.webp',
  './images/cat-sabi-high-party.webp',
  './images/cat-mofu-mid.webp',
  './images/cat-mofu-mid-think.webp',
  './images/cat-mofu-mid-cheer.webp',
  './images/cat-mofu-mid-sad.webp',
  './images/cat-mofu-mid-party.webp',
  './images/cat-mofu-high.webp',
  './images/cat-mofu-high-think.webp',
  './images/cat-mofu-high-cheer.webp',
  './images/cat-mofu-high-sad.webp',
  './images/cat-mofu-high-party.webp',
  './audio/bgm-drifting-piano.mp3',
  './audio/bgm-good-times.mp3',
  './audio/bgm-break-time.mp3',
  './audio/sfx-tap.wav',
  './audio/sfx-paper.wav',
  './audio/sfx-stamp.wav',
  './audio/sfx-start.wav',
  './audio/sfx-correct.wav',
  './audio/sfx-incorrect.wav',
  './audio/sfx-streak.wav',
  './audio/sfx-streak-big.wav',
  './audio/sfx-swoosh.wav',
  './audio/sfx-done.wav',
  './audio/sfx-gradeup.wav',
]

// 학생증 화면도 이 파일을 읽는다. 오프라인 처리는 서비스 워커에서만 등록한다.
if (typeof self !== 'undefined' && typeof window === 'undefined') {
  self.addEventListener('install', event => {
    const keep = (name, dir) => caches.open(name).then(c => Promise.all(FILES.filter(f => f.includes(dir)).map(f => c.match(f).then(hit => hit || c.add(new Request(f, { cache: 'reload' }))))))
    event.waitUntil(Promise.all([
      caches.open(CACHE).then(c => c.addAll(FILES.filter(f => !f.includes('/audio/') && !f.includes('/images/')).map(f => new Request(f, { cache: 'reload' })))),
      keep(AUDIO_CACHE, '/audio/'), keep(IMG_CACHE, '/images/')
    ]).then(() => self.skipWaiting()))
  })

  self.addEventListener('activate', event => {
    event.waitUntil(
      caches.keys()
        .then(keys => Promise.all(keys.filter(k => k.startsWith('nihongo-') && k !== CACHE && k !== FONT_CACHE && k !== AUDIO_CACHE && k !== IMG_CACHE).map(k => caches.delete(k))))
        .then(() => self.clients.claim())
    )
  })

  function save(event, res) {
    if (res.ok || res.type === 'opaque') {
      const copy = res.clone()
      event.waitUntil(caches.open(CACHE).then(cache => cache.put(event.request, copy)).catch(() => {}))
    }
    return res
  }

  // 앱 파일: 인터넷이 되면 새 파일을 받아 저장하고, 안 되면(비행기 안) 저장해 둔 파일을 쓴다
  // 웹 글꼴: 저장해 둔 것을 먼저 쓴다
  self.addEventListener('fetch', event => {
    const req = event.request
    if (req.method !== 'GET') return
    const url = new URL(req.url)
    const sameOrigin = url.origin === self.location.origin
    // 글꼴 조각은 바뀌지 않으니 저장해 둔 것을 바로 쓴다 (앱을 열 때 글자가 바뀌어 보이지 않게)
    if (sameOrigin && url.pathname.includes('/fonts/') && url.pathname.endsWith('.woff2')) {
      event.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => { if (res.ok) { const c = res.clone(); caches.open(FONT_CACHE).then(f => f.put(req, c)) } return res })))
      return
    }
    const media = url.pathname.includes('/audio/') ? AUDIO_CACHE : url.pathname.includes('/images/') ? IMG_CACHE : ''
    if (sameOrigin && media) {
      event.respondWith(caches.open(media).then(c => c.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(res => { if (res.ok && res.status === 200) c.put(req, res.clone()); return res }))))
      return
    }
    if (sameOrigin) {
      event.respondWith(
        fetch(req, { cache: 'no-cache' }).then(res => save(event, res))
          .catch(async () => {
            const hit = await caches.match(req, { ignoreSearch: true })
            if (hit) return hit
            if (req.mode === 'navigate') return (await caches.match('./index.html')) || Response.error()
            return Response.error()
          })
      )
    } else {
      event.respondWith(
        caches.match(req).then(hit => hit || fetch(req).then(res => save(event, res)))
      )
    }
  })
}
