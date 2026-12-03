// ───── 소리표: 한국 한자음 → 일본 음독 ─────
// 상용한자의 실제 낱말에서 글자마다 가장 많이 쓰인 음독을 세어, "화 → か (10자 중 7자)"를 만든다. 손으로 쓴 규칙이 아니라 앱의 자료에서 센 값이다
// 앱 예문이 특수한 낱말에 치우쳐 대표 소리가 어긋나는 글자, 뜻풀이에 한국 소리가 둘인 글자는 바로잡는다
const HS_ON = { 工: 'こう', 登: 'とう', 納: 'のう', 九: 'きゅう', 男: 'だん', 漁: 'ぎょ', 井: 'せい', 勢: 'せい', 豆: 'とう', 形: 'けい', 滋: 'じ', 鋳: 'ちゅう', 寿: 'じゅ' }
// 훈독으로만(또는 거의 훈독으로) 쓰여 음독을 배울 까닭이 없는 글자: 표·비율·문제에서 뺀다
const HS_KUN = new Set('岡届茨箱尻杉駒鹿瀬嵐滝堀梨脇坂婿株弥謎箸穂繰皿崎埼潟熊栃畑咲芋柿丼貝姫桜泣掛娘詰刈込峠畝枠匂袋靴鍋鎌釜鶴蜂股肘膝頬頰扱戻肌宛乞唄漬釣枕餌顎沼隅霜但坪浦頃桑伺払沖僕誰貼鍵爪蚊繭苗卸垣塚据桁棚岬俺侍芝且又虹串裾袖宵餅矢巣麦藍麓玉')
// 한자음이 둘인 글자의 두 번째 소리 (찾기에서만 쓴다)
const HS_KO2 = { 画: '획', 車: '거', 易: '이', 更: '경', 悪: '오', 楽: '락', 塞: '새', 見: '현', 識: '지', 難: '란', 論: '논', 諾: '락', 炎: '렴', 隷: '예', 省: '생', 復: '부', 覆: '부', 状: '장', 糖: '탕', 亀: '균', 不: '부', 北: '배', 殺: '쇄', 説: '세', 便: '변', 茶: '다', 率: '솔', 洞: '통', 布: '보', 切: '체', 降: '항', 暴: '폭', 宅: '댁' }
const HS_KO = { 楽: '악', 易: '역', 率: '률', 茶: '차', 覆: '복' }
let HS = null
function hsTable() {
  if (HS) return HS
  const use = {}, T = {}
  for (const k in KANJI) for (const [w, r] of KANJI[k].examples) {
    const s = readSegs(w, r)
    if (s) for (const g of s) if (g.t === 'on') { const u = use[g.c] = use[g.c] || {}; (u[g.base] = u[g.base] || new Set()).add(w) }
  }
  for (const c in KANJI) {
    if (HS_KUN.has(c)) continue
    const h = HS_KO[c] || koSound(c), u = use[c], on = HS_ON[c] ? HS_ON[c] : u ? Object.entries(u).sort((a, b) => b[1].size - a[1].size)[0][0] : KANJI[c].on[0] ? hira(KANJI[c].on[0]) : ''
    if (!h || !on) continue
    const t = T[h] = T[h] || { h, n: 0, by: {} }
    t.n++; (t.by[on] = t.by[on] || []).push(c)
  }
  const cnt = (c, on) => use[c] && use[c][on] ? use[c][on].size : 0
  for (const t of Object.values(T)) {
    t.list = Object.entries(t.by).map(([on, cs]) => ({ on, cs: cs.sort((a, b) => (KANJI[a].grade > 6) - (KANJI[b].grade > 6) || cnt(b, on) - cnt(a, on) || KANJI[a].grade - KANJI[b].grade) })).sort((a, b) => b.cs.length - a.cs.length || b.cs.filter(c => KANJI[c].grade <= 6).length - a.cs.filter(c => KANJI[c].grade <= 6).length || KANJI[a.cs[0]].grade - KANJI[b.cs[0]].grade)
    t.on = t.list[0].on; t.k = t.list[0].cs.length
    // 글자가 넷 이상이고 열에 일곱은 맞으며, 초등 한자 가운데서도 가장 많은 소리여야 '대부분'이라고 말한다
    const easy = t.list.map(x => x.cs.filter(c => KANJI[c].grade <= 6).length)
    t.firm = t.n >= 4 && t.k / t.n >= 0.7 && easy[0] === Math.max(...easy)
  }
  return (HS = T)
}
const HS_V = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ'
const hsVowel = h => HS_V[Math.floor((h.charCodeAt(0) - 0xac00) % 588 / 28)]
const hsKey = h => hsVowel(h) + koFinal(h)
// 묶음: f 어떤 음절인지, ok 규칙대로인지 (비율을 세는 데 쓴다), tip 한 줄 설명
const HS_GROUPS = [
  { id: 'h', name: 'ㅎ → か행', f: h => koInitial(h) === 'ㅎ', ok: o => /^[か-ご]/.test(o), tip: 'ㅎ으로 시작하는 한자는 일본어에서 か행이나 が행으로 읽는 경우가 많아요.' },
  { id: 'ga', name: 'ㅇ → が행', f: h => '어언업오외월악아억응'.includes(h), ok: o => /^[がぎぐげご]/.test(o), tip: '우리말에서는 소리 없는 ㅇ인데 일본어에서는 が행인 글자가 많아요. 어 → ご·ぎょ, 언 → げん, 업 → ぎょう. 의(義)·은(銀)·안(顔)·원(元)에도 있어요.' },
  { id: 'a', name: '가·산·화 → あ', f: h => ['ㅏ', 'ㅘ', 'ㅏㄴ', 'ㅘㄴ', 'ㅏㅁ'].includes(hsKey(h)) && !'사자차'.includes(h), ok: o => /^.?ん?$/.test(o) && /[かがさざただなはばまらわあ]/.test(o[0]), tip: 'ㅏ는 그대로 あ, ㅘ는 ㅗ 소리가 빠지고 あ만 남아요. 화 → か, 관 → かん. 사·자·차는 따로예요.' },
  { id: 'sa', name: '사·자·차 → し·しゃ', f: h => '사자차'.includes(h), ok: o => /^(し|しゃ|じ|じゃ)$/.test(o), tip: 'ㅅ·ㅈ·ㅊ 뒤의 ㅏ는 あ가 아니라 し나 しゃ가 되는 글자가 많아요. 사 → し, 자 → し·じ. さ로 읽는 글자(査·差)도 있어요.' },
  { id: 'en', name: '선·견·원 → えん', f: h => ['ㅓㄴ', 'ㅕㄴ', 'ㅝㄴ'].includes(hsKey(h)), ok: o => /^[えけげせぜてでねへべめれ]ん$/.test(o), tip: '받침 ㄴ 앞의 ㅓ·ㅕ·ㅝ는 대개 え에 대응해요. 선 → せん, 견 → けん. 원은 えん(円·園)과 げん(元·原)으로 갈려요.' },
  { id: 'ou', name: '강·공·등 → おう', f: h => ['ㅏㅇ', 'ㅘㅇ', 'ㅗㅇ', 'ㅡㅇ'].includes(hsKey(h)), ok: o => /[おこごそぞとどのほぼもよろょ]う$/.test(o), tip: '받침 ㅇ이 う로 바뀌면서 앞 모음은 お로 모여요. 강 → こう, 등 → とう.' },
  { id: 'ei', name: '영·성·명 → えい', f: h => ['ㅕㅇ', 'ㅓㅇ'].includes(hsKey(h)), ok: o => /^[えけげせぜてでねへべめれ]い$/.test(o), tip: '영·성·명은 えい로 길게 끌어요. 다만 경·정에는 きょう(京·競)·じょう(定·情)로 읽는 글자도 많아요.' },
  { id: 'ae', name: '대·회 → あい', f: h => ['ㅐ', 'ㅚ'].includes(hsKey(h)), ok: o => /^.い$/.test(o) && /[かがさざただなはばまらわあ]/.test(o[0]), tip: '한국 한자음의 ㅐ와 ㅚ에 일본어 あい가 대응하는 경우가 많아요. 애 → あい, 회 → かい.' },
  { id: 'eo', name: '거·어·서 → お·ょ', f: h => ['ㅓ', 'ㅕ'].includes(hsKey(h)), ok: o => /^(.?ょ|よ|ご|こ|お|そ|と|ろ)$/.test(o), tip: '받침 없는 ㅓ와 ㅕ는 짧은 お나 ょ가 돼요. 거 → きょ, 서 → しょ. 서·저에는 せい·てい로 읽는 글자도 있어요.' },
  { id: 'i', name: '기·의·위 → い', f: h => ['ㅣ', 'ㅢ', 'ㅟ', 'ㅣㄴ', 'ㅣㅁ'].includes(hsKey(h)), ok: o => /^[いきぎしじちぢにひびみり]ん?$/.test(o), tip: 'ㅣ·ㅢ·ㅟ는 い로 읽는 경우가 많아요. 기 → き, 위 → い, 신 → しん.' },
  { id: 'jc', name: 'ㅈ·ㅊ → さ행·た행', f: h => 'ㅈㅊ'.includes(koInitial(h)), ok: o => /^[さ-ぞた-ど]/.test(o), tip: 'ㅈ과 ㅊ은 さ행과 た행으로 갈라졌어요. 지는 し(指)·ち(地), 주는 しゅ(主)·ちゅう(注). 어느 소리로 읽는지는 글자마다 익혀야 해요.' },
  { id: 'r', name: 'ㄹ → ら행', f: h => koInitial(h) === 'ㄹ', ok: o => /^[ら-ろ]/.test(o), tip: '우리말에서 「요리」의 요(料), 「여행」의 여(旅)도 본래 ㄹ이에요. 일본어는 ら행으로 남아 있어요.' },
  { id: 'b', name: 'ㅂ·ㅍ → は행', f: h => 'ㅂㅍ'.includes(koInitial(h)), ok: o => /^[はひふへほばびぶべぼ]/.test(o), tip: 'ㅂ과 ㅍ은 구별 없이 は행(가끔 ば행)이 돼요. 편 → へん, 방 → ほう.' },
  { id: 'm', name: 'ㅁ → ま행·ば행', f: h => koInitial(h) === 'ㅁ', ok: o => /^[ま-もばびぶべぼ]/.test(o), tip: 'ㅁ은 ま행과 ば행으로 갈라졌어요. 면 → めん, 망 → ぼう.' },
]
const hsGroup = id => HS_GROUPS.find(g => g.id === id)
function hsRate(g) {
  let n = 0, k = 0
  for (const t of Object.values(hsTable())) if (g.f(t.h)) for (const x of t.list) { n += x.cs.length; if (g.ok(x.on)) k += x.cs.length }
  return { n, k, p: Math.round(k / n * 1000) / 10 }
}
// 배우기 화면에 보일 음절: 확실한 것이 적은 묶음은 글자가 많은 음절을 그대로 보여 준다
const hsShow = g => { const l = hsFirm(g); return l.length >= 4 ? l : Object.values(hsTable()).filter(t => t.n >= 2 && g.f(t.h) && t.list.some(x => g.ok(x.on))).sort((a, b) => b.n - a.n) }
const hsFirm = g => Object.values(hsTable()).filter(t => t.firm && g.f(t.h) && g.ok(t.on)).sort((a, b) => b.k - a.k)
// 글자 문제 "hs:화": 화(化·花·火)는 대부분 어떤 소리인가. 오답은 그 음절에서 한 번도 쓰이지 않는 소리만
function makeHansoriQuestion(key) {
  const t = hsTable()[key.slice(3)]
  if (!t || !t.firm) return null
  const used = new Set(t.list.map(x => x.on)), on = onSounds(), a = t.on, out = []
  for (const c of t.list.flatMap(x => x.cs)) for (const o of KANJI[c].on) used.add(hira(o))
  const add = x => { if (x && x !== a && !/^[ぢづ]/.test(x) && !used.has(x) && on.has(x) && !/っ/.test(x) && !ODD_ON.includes(x) && !out.includes(x)) out.push(x) }
  // 우리말 소리를 그대로 옮긴 것(화 → は행, 와), 청탁이 다른 것, 장단·끝소리가 다른 것
  const raw = { ㅎ: 'はひふへほ', ㅂ: 'ばびぶべぼ', ㅍ: 'ばびぶべぼ', ㅁ: 'まみむめも', ㄱ: 'がぎぐげご', ㄷ: 'だでど', ㅌ: 'だでど', ㅅ: 'ざじずぜぞ', ㅈ: 'ざじずぜぞ', ㅊ: 'さしすせそ', ㄹ: 'なにぬねの', ㅇ: 'わやがぎげご', ㄴ: 'なにねの' }[koInitial(t.h)] || ''
  // 첫소리만 바꾸고 모음은 그대로 둔다 (화 → か·は·が)
  const dan = 'あいうえお'.split('').findIndex((_, i) => ['あかがさざただなはばまやらわ', 'いきぎしじちにひびみり', 'うくぐすずつぬふぶむゆる', 'えけげせぜてでねへべめれ', 'おこごそぞとどのほぼもよろ'][i].includes(a[0])), row = ['あかがさざただなはばまやらわ', 'いきぎしじちにひびみり', 'うくぐすずつぬふぶむゆる', 'えけげせぜてでねへべめれ', 'おこごそぞとどのほぼもよろ'][dan] || ''
  for (const x of shuffle([...raw].filter(x => row.includes(x)))) add(x + a.slice(1))
  const v = VOICE_ON[a[0]] || VOICE_OFF[a[0]]; if (v) add(v + a.slice(1))
  for (const e of shuffle(['ん', 'う', 'い', 'つ', 'く', ''])) add((a.length > 1 ? a.replace(/[んういつくき]$/, '') : a) + e)
  for (const x of shuffle([...row])) if (a.length > 1) add(x + a.slice(1))
  for (const x of shuffle([...on])) if (a.length > 1 && x.length === a.length && x.slice(1) === a.slice(1)) add(x)
  // 첫소리 × 끝소리 2×2를 만들 수 있으면 그것을 쓴다
  const ok = x => x && x !== a && !/^[ぢづ]/.test(x) && !used.has(x) && on.has(x) && !/っ/.test(x)
  for (const h of shuffle([...new Set([...raw, VOICE_ON[a[0]] || VOICE_OFF[a[0]] || ''])].filter(x => x && row.includes(x) && x !== a[0]))) for (const e of shuffle(['ん', 'う', 'い', 'つ', 'く', ''])) {
    const t = a.replace(/[んういつくき]$/, '') + e, c = [h + a.slice(1), t, h + t.slice(1)]
    if (a.length > 1 && t.length && new Set([a, ...c]).size === 4 && c.every(ok)) { out.splice(0, out.length, ...c); break }
  }
  // 한 글자 소리(し·ふ·ひ)는 같은 첫소리로 시작하는 다른 소리로 채운다
  if (a.length === 1) {
    // 첫소리 × 모음 2×2: 네 보기가 서로 똑같이 닮아 짜임새로는 고를 수 없다. 우리말 소리를 그대로 옮긴 행을 먼저 쓴다
    const L = ['かきくけこ', 'さしすせそ', 'たちつてと', 'なにぬねの', 'はひふへほ', 'まみむめも', 'らりるれろ', 'あいうえお', ...(VOICE_OFF[a] ? ['がぎぐげご', 'ざじずぜぞ', 'だぢづでど', 'ばびぶべぼ'] : [])], r = L.find(l => l.includes(a)) || '', c = r.indexOf(a), kr = x => x && !/[ぢづ]/.test(x) && !used.has(x) && !ODD_ON.includes(x)
    const first = shuffle(L.filter(l => l !== r && [...l].some(x => raw.includes(x) || raw.includes(VOICE_ON[x] || '-'))))
    out.length = 0
    for (const strict of [true, false]) for (const l of [...first, ...shuffle(L.filter(x => x !== r && !first.includes(x)))]) for (const k of shuffle([0, 1, 2, 3, 4])) {
      const t = [l[c], r[k], l[k]]
      if (!out.length && k !== c && t.every(kr) && (!strict || t.filter(x => on.has(x)).length === 3)) out.push(...t)
    }
  }
  if (out.length < 3) return null
  const cs = t.list[0].cs.slice(0, 4), ex = t.list.slice(1, 3).map(x => `${hsKH(x.cs.slice(0, 2), t.h)} → <span lang="ja">${x.on}</span>`).join('<br>')
  const why = `<span class="hgwhy">${t.h} → <span lang="ja">${a}</span> · ${t.n}자 중 ${t.k}자<br>${hsKH(cs, t.h)}${ex ? `<br>벗어나는 글자<br>${ex}` : ''}</span>`
  return { key, mode: 'kanji', head: `<div class="gq ko">${t.h}</div>`, prompt: `대부분 어떤 소리일까요 <span class="dim">· <span lang="ja">${cs.join('·')}</span></span>`,
    choices: shuffle([a, ...out.slice(0, 3)].map(html => ({ html, ok: html === a }))), right: why, wrong: why,
    review: `<span class="jp">${hsKH(cs, t.h)}</span><span class="dim">${t.h} → <span lang="ja">${a}</span></span>` }
}
// 낱말 문제: 두 글자가 모두 소리표대로 읽히고, 한 글자는 이 묶음에 드는 낱말
let HS_WORDS = null
function hsWords(g) {
  if (!HS_WORDS) {
    const T = hsTable(), seen = new Set()
    HS_WORDS = []
    for (const c in KANJI) KANJI[c].examples.forEach(([w, r], i) => {
      const a = [...w]
      if (a.length !== 2 || seen.has(w) || a.some(x => !KANJI[x])) return
      seen.add(w)
      const h = a.map(x => HS_KO[x] || koSound(x)), sg = readSegs(w, r)
      if (h.some(x => !x) || !sg || sg.length !== 2 || sg.some(g => g.t !== 'on' || g.act !== g.base) || readsOf(w).size > 1) return
      HS_WORDS.push({ w, h, on: sg.map(g => g.base), grade: Math.max(...a.map(x => KANJI[x].grade)), key: `r:${c}:${i}` })
    })
  }
  // 한 글자는 이 묶음의 규칙대로, 다른 글자는 그 음절에서 가장 많은 소리로 읽히는 낱말
  const T = hsTable(), top = (h, o) => T[h] && T[h].on === o && T[h].n > 1
  return HS_WORDS.filter(x => [0, 1].some(i => g.f(x.h[i]) && g.ok(x.on[i]) && top(x.h[1 - i], x.on[1 - i])) && koWord(x.h) !== '대변')
}
// 갈라지는 소리 "hg:원:げん": 元·原·源은 えん·げん·いん 가운데 어떤 소리인가. 오답이 같은 음절의 진짜 다른 소리라 가장 헷갈린다
function hsSplitSource(key) {
  const [, h, on] = key.split(':'), t = hsTable()[h], x = t && t.list.find(y => y.on === on)
  if (!x || key === 'hg:이:じ') return null
  const cs = x.cs.slice(0, 4), own = new Set(cs.flatMap(c => KANJI[c].on.map(hira)))
  const usable = y => y && y !== on && !own.has(y) && !ODD_ON.includes(y) && !/^[ぢづ]|っ/.test(y)
  const keep = t.list.map(y => y.on).filter(usable).slice(0, 3)
  return keep.length ? { h, on, t, x, cs, keep, usable } : null
}
function makeSplitQuestion(key) {
  const source = hsSplitSource(key)
  if (!source) return null
  const { h, on, t, x, cs, keep, usable } = source, out = []
  const add = y => { if (usable(y) && !out.includes(y)) out.push(y) }
  // 진짜 다른 소리를 먼저 쓰고, 모자란 칸은 정답과 다른 소리 양쪽에서 조금씩 바꿔 채운다 (정답만 가운데에 놓이지 않게 여러 벌 중에서 고른다)
  const kin = b => [...onSounds()].filter(y => y !== b && ((b.length > 1 && y.slice(1) === b.slice(1)) || (y[0] === b[0] && Math.abs(y.length - b.length) < 2) || y === (VOICE_ON[b[0]] || VOICE_OFF[b[0]] || b[0]) + b.slice(1)))
  const like = (y, l) => l.reduce((n, z) => n + [...y].filter((c, i) => z[i] === c).length, 0), sets = []
  for (let n = 0; n < 24; n++) {
    out.length = 0; out.push(...keep)
    for (let m = 0; out.length < 3 && m < 60; m++) { const b = Math.random() < 0.35 ? on : keep[m % keep.length], k = kin(b); add(k[Math.floor(Math.random() * k.length)]) }
    if (out.length < 3) break
    const l = [on, ...out]; sets.push({ l: [...out], lead: out.filter(y => like(y, l) >= like(on, l)).length })
  }
  if (sets.length) {
    const want = Math.floor(Math.random() * 4)
    sets.sort((a, b) => Math.abs(a.lead - want) - Math.abs(b.lead - want))
    out.length = 0; out.push(...sets[0].l)
  } else {
    for (const y of shuffle([...onSounds()])) { add(y); if (out.length >= 3) break }
  }
  if (out.length < 3) return null
  const others = t.list.filter(y => y !== x).slice(0, 3).map(y => `${hsKH(y.cs.slice(0, 2), h)} → <span lang="ja">${y.on}</span>`).join('<br>')
  const why = `<span class="hgwhy"><b class="hgans" lang="ja">${cs.join('·')} → ${on}</b><br>${hsKH(cs, h)}<br>같은 「${h}」인데 다른 글자<br>${others}</span>`
  return { key, mode: 'kanji', head: `<div class="gq hgq" lang="ja">${cs.join('·')}</div>`, prompt: `어떤 소리일까요 <span class="dim">· 한자음 ${h}</span>`,
    choices: shuffle([on, ...out.slice(0, 3)].map(html => ({ html, ok: html === on }))), right: why, wrong: why,
    review: `<span class="jp">${hsKH(cs, h)}</span><span class="dim">${h} → <span lang="ja">${on}</span></span>` }
}
// 소리가 갈라지는 음절: 초등 한자가 든 소리가 둘 이상
const hsSplits = g => Object.values(hsTable()).filter(t => !g || g.f(t.h)).flatMap(t => { const l = t.list.filter(x => x.cs.some(c => KANJI[c].grade <= 6)); return l.length >= 2 ? l.slice(0, 4).map(x => `hg:${t.h}:${x.on}`).filter(hsSplitSource) : [] })
function buildHansori(id) {
  const g = hsGroup(id), met = metKanji()
  const firm = (g ? hsFirm(g) : Object.values(hsTable()).filter(t => t.firm)).map(t => 'hs:' + t.h)
  // 확실한 소리 4 · 갈라지는 소리 2 · 처음 보는 낱말 4. 모자라면 서로 채운다
  const firmQ = shuffle(firm).map(makeHansoriQuestion).filter(Boolean), splitQ = shuffle(hsSplits(g)).map(makeSplitQuestion).filter(Boolean)
  const a = [...firmQ.slice(0, 4), ...splitQ.slice(0, 6 - Math.min(4, firmQ.length))]
  const ws = shuffle(g ? hsWords(g) : HS_GROUPS.flatMap(x => hsWords(x)).filter((x, i, l) => l.indexOf(x) === i)), words = [...ws.filter(x => !met.has(x.w[0])), ...ws].filter((x, i, l) => l.indexOf(x) === i).slice(0, 10 - a.length)
  return [...a, ...words.map(x => {
    const q = questionFromKey(x.key); if (!q) return null
    q.prompt = `읽는 법은 <span class="dim">· 한자음 ${koWord(x.h)}</span>`
    q.wrong = `${x.h[0]} → <span lang="ja">${x.on[0]}</span>, ${x.h[1]} → <span lang="ja">${x.on[1]}</span><br>${q.wrong}`
    return q
  }).filter(Boolean)]
}
// 화면: 묶음 목록 + 음절 찾기
// 글자마다 뜻과 한자음(훈음)을 아래에 적는다. 훈음이 둘이면 이 음절의 것
// 옥편의 첫 훈이 옛말이거나 일본어에서 쓰는 뜻과 다른 글자는 요즘 말로 적는다
const HS_MEAN = Object.fromEntries('乾마를 건|劇연극 극|覆덮을 복|黄누런 황|裁재단할 재|汰걸러낼 태|沢윤기 택|城성 성|申말씀드릴 신|戸집 호|部부분 부|山산 산|方방향 방|昔옛 석|旧옛 구|補보탤 보|繕고칠 선|潤윤택할 윤|滋영양 자|烈세찰 렬|列줄 렬|羅늘어설 라|再다시 재|精정밀할 정|条조목 조|宙하늘 주|丁장정 정|張펼 장|陳늘어놓을 진|稼돈 벌 가|干말릴 간|褐갈색 갈|景경치 경|雇고용할 고|昆벌레 곤|缶깡통 관|菌세균 균|肯수긍할 긍|奇기이할 기|良좋을 량|零영 령|廊복도 랑|料재료 료|寮기숙사 료|厘단위 리|魅매혹할 매|勃일어날 발|婦부인 부|雰기운 분|床침상 상|鮮싱싱할 선|摂섭취할 섭|遂이룰 수|案생각 안|闇어둠 암|詣참배할 예|曜요일 요|容담을 용|踊춤출 용|優뛰어날 우|原본디 원|喩비유할 유|逸벗어날 일|荘별장 장|丈길이 장|績실적 적|箋쪽지 전|錠알약 정|済끝낼 제|提내놓을 제|槽통 조|仲사이 중|震흔들릴 진|珍드물 진|摯진지할 지|札표 찰|捗나아갈 척|畳다다미 첩|諦포기할 체|催개최할 최|椎등뼈 추|枢중심 추|衝부딪칠 충|駄쓸데없을 태|舗가게 포|俵가마니 표|彼그 피|匹마리 필|荷짐 하|割나눌 할|軒처마 헌|協도울 협|洪큰물 홍|慌허둥댈 황|賄뇌물 회|効효과 효|携지닐 휴|薫향기 훈|彙모을 휘|講강의할 강|綱밧줄 강|紀연대 기|維유지할 유|簡간략할 간|架걸칠 가|距떨어질 거|欠빠질 결|境경계 경|界세계 계|域구역 역|階층계 계|陛궁전의 섬돌 폐|庫창고 고|倉창고 창|拐유괴할 괴|欧유럽 구|圏범위 권|女여자 녀|媛여인 원|者사람 자|令명령할 령|毎매번 매|盲눈멀 맹|武무사 무|鉢사발 발|髪머리털 발|府관청 부|署관청 서|史역사 사|常항상 상|庸평범할 용|世세상 세|所곳 소|処처리할 처|叔작은아버지 숙|祖조상 조|市도시 시|薪땔나무 신|胃위 위|共함께 공|同같을 동|副둘째 부|亜버금갈 아|次다음 차|等등급 등|例본보기 례|迭번갈아들 질|逓전할 체|弔조문할 조|兆조 조|鐘종 종|侵침범할 침|薦추천할 천|賀축하할 하|祝축하할 축|版판 판|板널빤지 판|虎호랑이 호|政정치 정|電전기 전|河강 하|秒초 초|酢식초 초|茶차 차|楽노래 악|汽증기 기|病병들 병|郡행정구역 군|州주 주|県현 현|儀예식 의|擬흉내 낼 의|因원인 인|著지을 저|典책 전|程정도 정|情마음 정|際때 제|制제도 제|宗으뜸 종|準기준 준|准승인할 준|職직업 직|徴표시 징|着닿을 착|創만들 창|采풍채 채|脊등뼈 척|軸축 축|総모두 총|趣멋 취|湯끓인 물 탕|透비칠 투|膨부풀 팽|婆할머니 파|布천 포|披펼 피|漢한나라 한|限한정할 한|諧어울릴 해|該해당할 해|弦활줄 현|号번호 호|宣알릴 선|設세울 설|施시행할 시|式의식 식|和화목할 화|団모일 단|勇용감할 용|始처음 시|己자기 기|果열매 과|紡실 뽑을 방|桟널빤지를 댄 다리 잔'.split('|').map(t => [t[0], t.slice(1)]))
Object.assign(HS_MEAN, {
  硝: '초석 초', '画획': '그을 획', '車거': '수레 거', '悪오': '미워할 오', '見현': '나타날 현',
  '識지': '기록할 지', '難란': '어려울 란', '論논': '논할 논', '諾락': '허락할 락', '炎렴': '불꽃 렴',
  '隷예': '종 예', '省생': '덜 생', '復부': '다시 부', '糖탕': '엿 탕', '不부': '아닐 부',
  '北배': '패할 배', '殺쇄': '덜 쇄', '説세': '달랠 세', '便변': '똥오줌 변', '洞통': '꿰뚫을 통',
  '布보': '펼 보', '切체': '모두 체', '降항': '항복할 항', '宅댁': '집 댁',
})
function hsMean(c, h) {
  const fix = HS_MEAN[c + h] || HS_MEAN[c]
  if (fix && fix.endsWith(' ' + h)) return fix
  const l = KANJI[c].meaning.split(/[·,\/]/).map(x => x.replace(/\(.*?\)/g, '').trim())
  return l.find(x => x.endsWith(' ' + h)) || l[0]
}
// 한자 옆에 우리 훈음(날 일)을 붙인다
const hsKH = (cs, h) => cs.map(c => `<span class="nw"><span lang="ja">${c}</span> <small>${hsMean(c, h)}</small></span>`).join(' · ')
const hsChips = (cs, h, n) => `<span class="hschips">${cs.slice(0, n).map(c => `<span class="hschip"><span lang="ja">${c}</span><small>${hsMean(c, h)}</small></span>`).join('')}</span>`
function hsCard(t) {
  const row = (x, i) => `<span lang="ja">${x.on}</span> <small>${x.cs.length}자</small> ${hsChips(x.cs, t.h, i ? 4 : 8)}${x.cs.length > (i ? 4 : 8) ? `<small class="hsmore">외 ${x.cs.length - (i ? 4 : 8)}자</small>` : ''}`
  return `<div class="hscard"><b>${t.h}</b><div><p class="hsmain">${row(t.list[0], 0)}</p>${t.list.slice(1, 3).map(x => `<p>${row(x, 1)}</p>`).join('')}${t.list.length > 3 ? `<p class="hsrest">그 밖의 소리<br>${t.list.slice(3).map(x => `<span lang="ja">${x.on}</span> ${hsKH(x.cs.slice(0, 2), t.h)}`).join('<br>')}</p>` : ''}</div><em>${t.n > 1 ? `${t.n}자 중 ${t.k}자` : ''}</em></div>`
}
function hsFind(q, found) {
  const T = hsTable(), hs = [...new Set([...(q || '')].filter(c => /[가-힣]/.test(c)))].slice(0, 4)
  if (!hs.length) return '<p class="hint hsnone">한글로 입력해 주세요. 예: 화학</p>'
  const alt = h => { const l = [h]; const i = koInitial(h), put = n => { const x = String.fromCharCode(h.charCodeAt(0) + n * 588); if (T[x]) l.push(x) }; const y = 'ㅣㅑㅕㅛㅠㅖ'.includes(hsVowel(h)); if (i === 'ㅇ' && y) { put(-6); put(-9) } if (i === 'ㄴ' && !y) put(3); return l }   // 요 → 료, 노 → 로 (두음법칙)
  return hs.map((h, i) => (i || found ? [h] : alt(h)).filter(x => T[x]).map(x => (x !== h ? `<p class="hint hsalt">낱말 첫머리의 「${h}」${koFinal(h) && koFinal(h) !== 'ㄹ' ? '은' : koFinal(h) ? '은' : '는'} 본래 「${x}」일 수도 있어요</p>` : '') + hsCard(T[x])).join('') || `<p class="hint">「${h}」${'ㄹ'.includes(koFinal(h)) ? '로' : '으로'} 읽는 상용한자가 없어요</p>`).join('')
}
// 찾기에 쓰는 생활 낱말
const HS_DICT = '化学 かがく 화학|飲食 いんしょく 음식을 먹고 마심|美容室 びようしつ 미용실|食堂 しょくどう 식당|地下鉄 ちかてつ 지하철|運転 うんてん 운전|無料 むりょう 무료|有料 ゆうりょう 유료|注意 ちゅうい 주의|準備 じゅんび 준비|交通 こうつう 교통|新聞 しんぶん 신문|記憶 きおく 기억|感動 かんどう 감동|感謝 かんしゃ 감사|計画 けいかく 계획|契約 けいやく 계약|結婚 けっこん 결혼|離婚 りこん 이혼|警察 けいさつ 경찰|健康 けんこう 건강|関心 かんしん 관심|観光 かんこう 관광|教室 きょうしつ 교실|教育 きょういく 교육|国家 こっか 국가|国民 こくみん 국민|外国 がいこく 외국|気分 きぶん 기분|内容 ないよう 내용|努力 どりょく 노력|能力 のうりょく 능력|大統領 だいとうりょう 대통령|道路 どうろ 도로|都市 とし 도시|独立 どくりつ 독립|動物 どうぶつ 동물|植物 しょくぶつ 식물|料理 りょうり 요리|利用 りよう 이용|理由 りゆう 이유|満足 まんぞく 만족|文化 ぶんか 문화|文学 ぶんがく 문학|問題 もんだい 문제|物理 ぶつり 물리|民族 みんぞく 민족|博物館 はくぶつかん 박물관|美術館 びじゅつかん 미술관|発音 はつおん 발음|発展 はってん 발전|方法 ほうほう 방법|法律 ほうりつ 법률|変化 へんか 변화|保険 ほけん 보험|複雑 ふくざつ 복잡|部分 ぶぶん 부분|不安 ふあん 불안|秘密 ひみつ 비밀|社会 しゃかい 사회|生活 せいかつ 생활|選択 せんたく 선택|選手 せんしゅ 선수|世界 せかい 세계|歳月 さいげつ 세월|消費 しょうひ 소비|小説 しょうせつ 소설|数学 すうがく 수학|習慣 しゅうかん 습관|市場 しじょう 시장|試験 しけん 시험|新鮮 しんせん 신선|心理 しんり 심리|安全 あんぜん 안전|愛情 あいじょう 애정|野球 やきゅう 야구|薬局 やっきょく 약국|英語 えいご 영어|永遠 えいえん 영원|映画 えいが 영화|予約 よやく 예약|温度 おんど 온도|完全 かんぜん 완전|料金 りょうきん 요금|宇宙 うちゅう 우주|運動 うんどう 운동|原因 げんいん 원인|危険 きけん 위험|音楽 おんがく 음악|意味 いみ 의미|医師 いし 의사|人生 じんせい 인생|日本 にほん 일본|自動車 じどうしゃ 자동차|自由 じゆう 자유|作家 さっか 작가|雑誌 ざっし 잡지|財産 ざいさん 재산|全国 ぜんこく 전국|電気 でんき 전기|伝統 でんとう 전통|政治 せいじ 정치|情報 じょうほう 정보|正確 せいかく 정확|政府 せいふ 정부|制度 せいど 제도|条件 じょうけん 조건|調査 ちょうさ 조사|存在 そんざい 존재|種類 しゅるい 종류|住所 じゅうしょ 주소|主人公 しゅじんこう 주인공|重要 じゅうよう 중요|中国 ちゅうごく 중국|韓国 かんこく 한국|増加 ぞうか 증가|減少 げんしょう 감소|地図 ちず 지도|地球 ちきゅう 지구|知識 ちしき 지식|直接 ちょくせつ 직접|間接 かんせつ 간접|質問 しつもん 질문|参加 さんか 참가|責任 せきにん 책임|体育 たいいく 체육|最近 さいきん 최근|最高 さいこう 최고|祝賀 しゅくが 축하|出発 しゅっぱつ 출발|到着 とうちゃく 도착|出席 しゅっせき 출석|歯科 しか 치과|親切 しんせつ 친절|太陽 たいよう 태양|特別 とくべつ 특별|判断 はんだん 판단|平和 へいわ 평화|表現 ひょうげん 표현|学生 がくせい 학생|学習 がくしゅう 학습|漢字 かんじ 한자|幸福 こうふく 행복|現金 げんきん 현금|現実 げんじつ 현실|兄弟 きょうだい 형제|湖水 こすい 호수|火山 かざん 화산|環境 かんきょう 환경|歓迎 かんげい 환영|会議 かいぎ 회의|効果 こうか 효과|希望 きぼう 희망|図書館 としょかん 도서관|教科書 きょうかしょ 교과서|記者 きしゃ 기자|歌手 かしゅ 가수|価格 かかく 가격|家具 かぐ 가구|感情 かんじょう 감정|個人 こじん 개인|競争 きょうそう 경쟁|高速道路 こうそくどうろ 고속도로|公園 こうえん 공원|科学 かがく 과학|科目 かもく 과목|果実 かじつ 과실, 열매|約束 やくそく 약속|余裕 よゆう 여유|旅館 りょかん 여관|歴史 れきし 역사|連絡 れんらく 연락|研究 けんきゅう 연구|流行 りゅうこう 유행|遊園地 ゆうえんち 유원지|米国 べいこく 미국|男子 だんし 남자|理論 りろん 이론|論理 ろんり 논리|論文 ろんぶん 논문|世論 よろん 여론|陸地 りくち 육지|飲料 いんりょう 음료|原料 げんりょう 원료|設立 せつりつ 설립|賃金 ちんぎん 임금|良心 りょうしん 양심|診療 しんりょう 진료|敗北 はいぼく 패배|比率 ひりつ 비율|能率 のうりつ 능률|勤労 きんろう 근로|往来 おうらい 왕래|男女 だんじょ 남녀|不正 ふせい 부정|不足 ふそく 부족|省略 しょうりゃく 생략|楽園 らくえん 낙원|茶道 さどう 다도|復興 ふっこう 부흥|不動産 ふどうさん 부동산|修学旅行 しゅうがくりょこう 수학여행|社長 しゃちょう 사장|注文 ちゅうもん 주문|地方 ちほう 지방|技術 ぎじゅつ 기술|資格 しかく 자격|商品 しょうひん 상품|公務員 こうむいん 공무원|故郷 こきょう 고향|課長 かちょう 과장|市長 しちょう 시장(도시의 장)|社員 しゃいん 사원|自信 じしん 자신|事情 じじょう 사정|絵画 かいが 회화(그림)|結局 けっきょく 결국|中心 ちゅうしん 중심|恩師 おんし 은사|公開 こうかい 공개|謝罪 しゃざい 사죄|熱中 ねっちゅう 열중|長期 ちょうき 장기|家事 かじ 가사|発想 はっそう 발상|中傷 ちゅうしょう 중상|機内 きない 기내|死者 ししゃ 사자|事態 じたい 사태|処分 しょぶん 처분|退却 たいきゃく 퇴각|事前 じぜん 사전|現状 げんじょう 현재 상태|口調 くちょう 말투|終電 しゅうでん 막차|大事 だいじ 소중함|人数 にんずう 사람 수|相違 そうい 서로 다름|二色 にしょく 두 가지 색|同社 どうしゃ 같은 회사|火事 かじ 불, 화재|一円 いちえん 1엔|高配 こうはい 배려 (인사말)|大役 たいやく 큰 역할|食材 しょくざい 식재료|実家 じっか 친정, 본가|最中 さいちゅう 한창|留守番 るすばん 집 보기|本番 ほんばん 실전|昨夜 さくや 어젯밤|納豆 なっとう 낫토|毎晩 まいばん 매일 밤|先日 せんじつ 지난번|調子 ちょうし 상태|親友 しんゆう 친한 친구|光栄 こうえい 영광|恐縮 きょうしゅく 송구|所存 しょぞん 생각|精一杯 せいいっぱい 힘껏|新宿 しんじゅく 신주쿠|佐藤 さとう 사토(성)|好天 こうてん 맑은 날씨|速度 そくど 속도|出勤 しゅっきん 출근|専攻 せんこう 전공|大学院 だいがくいん 대학원|不合格 ふごうかく 불합격|地理 ちり 지리|不幸 ふこう 불행|百貨店 ひゃっかてん 백화점|間食 かんしょく 간식|転覆 てんぷく 전복|一週間 いっしゅうかん 일주일|包装 ほうそう 포장|現場 げんば 현장|構造 こうぞう 구조|救助 きゅうじょ 구조|終戦 しゅうせん 종전|上位 じょうい 상위|動詞 どうし 동사|一員 いちいん 일원|退勤 たいきん 퇴근|一気 いっき 단숨|動画 どうが 동영상|来場 らいじょう 행사장에 옴|一本 いっぽん 한 자루|講義 こうぎ 강의|空間 くうかん 공간|勤務 きんむ 근무|急行 きゅうこう 급행|機会 きかい 기회|当番 とうばん 당번|独身 どくしん 독신|動作 どうさ 동작|登録 とうろく 등록|法則 ほうそく 법칙|産業 さんぎょう 산업|性質 せいしつ 성질|勝利 しょうり 승리|言語 げんご 언어|進行 しんこう 진행|形式 けいしき 형식|差別 さべつ 차별|保健 ほけん 보건|支持 しじ 지지|代替 だいたい 대체|列挙 れっきょ 열거|発現 はつげん 발현|巨匠 きょしょう 거장|大使 たいし 대사|企画 きかく 기획|復活 ふっかつ 부활'
// 글자마다 나눌 수 없거나 우리말과 다른 낱말을 쓰는 것: 뜻으로도 찾는다
const HS_PLAIN = '日本 にほん 일본|今日 きょう 오늘|明日 あした 내일|昨日 きのう 어제|大人 おとな 어른|友達 ともだち 친구|誕生日 たんじょうび 생일|返事 へんじ 대답|お金 おかね 돈|値段 ねだん 값|切手 きって 우표|掃除 そうじ 청소|洗濯 せんたく 빨래|勉強 べんきょう 공부|恋人 こいびと 애인|郵便局 ゆうびんきょく 우체국|天気 てんき 날씨|手紙 てがみ 편지|食べ物 たべもの 음식|飲み物 のみもの 음료수|薬 くすり 약|病気 びょうき 병|風邪 かぜ 감기|お母さん おかあさん 어머니|お父さん おとうさん 아버지|兄 あに 형, 오빠|姉 あね 누나, 언니|日本語 にほんご 일본어|妹 いもうと 여동생|弟 おとうと 남동생|奥さん おくさん 부인|子供 こども 아이|名前 なまえ 이름|仕事 しごと 일|買い物 かいもの 쇼핑|食事 しょくじ 식사|切符 きっぷ 표|駅 えき 역|空 そら 하늘|雨 あめ 비|雪 ゆき 눈|春 はる 봄|夏 なつ 여름|秋 あき 가을|冬 ふゆ 겨울|朝 あさ 아침|昼 ひる 점심, 낮|夜 よる 밤|毎日 まいにち 매일|来週 らいしゅう 다음 주|先週 せんしゅう 지난주|最後 さいご 마지막|宿題 しゅくだい 숙제|授業 じゅぎょう 수업|小学校 しょうがっこう 초등학교|大学生 だいがくせい 대학생|銀行 ぎんこう 은행|本屋 ほんや 서점|台所 だいどころ 부엌|部屋 へや 방|建物 たてもの 건물|荷物 にもつ 짐|飛行機 ひこうき 비행기|電車 でんしゃ 전철|交通費 こうつうひ 교통비|給料 きゅうりょう 월급|残業 ざんぎょう 야근|出張 しゅっちょう 출장|割引 わりびき 할인|領収書 りょうしゅうしょ 영수증|財布 さいふ 지갑|眼鏡 めがね 안경|靴 くつ 신발|服 ふく 옷|野菜 やさい 채소|果物 くだもの 과일|牛肉 ぎゅうにく 소고기|豚肉 ぶたにく 돼지고기|鶏肉 とりにく 닭고기|卵 たまご 달걀|水 みず 물|酒 さけ 술'
let HS_KOW = null
// 한 낱말을 우리말로 적을 수 있는 꼴들: 한자음이 둘인 글자, 낱말 가운데의 두음법칙(수학 + 여행)까지
// 두 번째 한자음은 실제로 그렇게 읽는 낱말에만 붙인다 (車는 자전거에서만 거)
const HS_ALT = new Set('砂糖 自転車 計画 企画 企画書 区画 画期的 敗北 省略 楽園 娯楽 茶道 茶褐色 喫茶店 復興 復活 年賀状 表彰状 逮捕状 推薦状 挨拶状 標識 困難 許諾 議論 簡易 変更 更迭 更迭人事 肺炎 亀裂 憎悪 嫌悪 好悪 奴隷 謁見 要塞 一切 洞察 布施 暴露 降伏 降参 遊説 相殺'.split(' '))
function hsSpell(a, h) {
  const alt = HS_ALT.has(a.join('')), two = (c, i) => c === '不' ? 'ㄷㅈ'.includes(koInitial(h[i + 1] || '아')) : alt && HS_KO2[c]
  const opt = a.reduce((l, c, i) => l.flatMap(p => [...new Set([h[i], two(c, i) ? HS_KO2[c] : h[i]])].map(x => [...p, x])), [[]])
  const one = l => l.length < 2 ? l[0] : koWord(l.slice(0, 2)) + l.slice(2).join('')
  const cuts = l => l.length < 4 ? [] : [2, ...(l.length > 4 ? [3] : [])].map(i => one(l.slice(0, i)) + one(l.slice(i)))
  return opt.flatMap(l => [one(l), ...cuts(l)].map(k => [k, l]))
}
function hsWordsBy(q) {
  if (!HS_KOW) {
    HS_KOW = {}
    const seen = new Set()
    const src = [...NOUNS.filter(n => /^[一-龥]+$/.test(n.kanji)).map(n => [n.kanji, n.reading, n.meaning]), ...HS_DICT.split('|').map(t => { const a = t.split(' '); return [a[0], a[1], a.slice(2).join(' ')] }), ...Object.values(KANJI).flatMap(k => k.examples)]
    src.unshift(...friendList().map(f => [f[0], f[1], f[2]]))
    const all = JSON.stringify([GRAMMAR, TALK])
    for (const t of all.matchAll(/\{([一-龥]{2,4})\|([ぁ-ん]+)\}/g)) src.push([t[1], t[2], ''])
    const put = (k, v) => { const l = HS_KOW[k] = HS_KOW[k] || []; if (!l.some(y => y.w === v.w)) l.push(v) }
    const byM = (m, v) => { for (const k of (m || '').replace(/\([^)]*\)/g, '').split(/[,·\/]/)) if (/^[가-힣]{1,6}$/.test(k.trim())) put(k.trim(), v) }
    const plain = new Set()
    for (const t of HS_PLAIN.split('|')) { const b = t.split(' ');plain.add(b[0]); src.unshift([b[0], b[1], b.slice(2).join(' ')]) }
    for (const [w, x, m] of src) {
      const a = [...w]
      if (seen.has(w) || (!plain.has(w) && (a.length < 2 || a.some(y => !KANJI[y])))) continue
      seen.add(w)
      const all = a.every(y => KANJI[y]), sg = all && readSegs(w, x), h = all && a.map(y => HS_KO[y] || koSound(y))
      if (!sg || w.includes('丼') || sg.some(g => g.t !== 'on') || h.some(y => !y)) { byM(m, { w, x, m, parts: [] }); continue }
      if (a.length < 2) continue
      const sp = hsSpell(a, h), ms = (m || '').split(/[,·\/(]/)[0].trim(), l = (sp.find(([k]) => k === ms) || sp[0])[1], v = { w, x, m, parts: sg.map((g, i) => [a[i], l[i], g.act]) }
      for (const [k, l2] of sp) put(k, { ...v, parts: sg.map((g, i) => [a[i], l2[i], g.act]) })
      byM(m, v)
    }
  }
  // 뜻이 바로 그 말인 것 먼저
  const same = y => (y.m || '').split(/[,·(]/).some(z => z.trim() === q)
  const hit = HS_KOW[q] || []
  // 뜻이 바로 그 말이면서 한자음도 맞는 것 → 뜻이 맞는 것 → 한자음만 맞는 것
  const spell = y => y.parts.length && hsSpell([...y.w], y.parts.map(p => p[1])).some(([k]) => k === q)
  const rank = y => (same(y) ? 4 : 0) + (spell(y) ? 2 : 0) + (y.m ? 1 : 0)
  // 뜻으로 찾은 낱말도 끝 글자의 한자음을 넣은 말에 맞춘다 (상장, 설탕)
  const fit = y => { const p = y.parts, e = p.length && HS_KO2[p[p.length - 1][0]]; return e && q.endsWith(e) && HS_ALT.has(y.w) && !spell(y) ? { ...y, parts: p.map((z, i) => i === p.length - 1 ? [z[0], e, z[2]] : z) } : y }
  return hit.map(y => fit({ ...y, m: y.m || q })).sort((a, b) => rank(b) - rank(a))
}
function hsWordCard(x) {
  const fr = friendList().find(f => f[0] === x.w)
  return `<div class="hsword"><p lang="ja"><ruby>${x.w}<rt>${x.x}</rt></ruby></p><div>${x.m ? `<b>${x.m}</b>` : ''}<small>${x.parts.length ? x.parts.map(([c, h, o]) => `<span class="nw"><span lang="ja">${c}</span> ${hsMean(c, h)} → <span lang="ja">${o}</span></span>`).join(' · ') : '한자음으로 옮길 수 없는 말이에요'}</small>${x.q && x.parts.length && x.m && !fr && !hsSpell([...x.w], x.parts.map(p => p[1])).some(([k]) => k === x.q) ? `<small>한자음으로는 「${koWord(x.parts.slice(0, 2).map(p => p[1])) + x.parts.slice(2).map(p => p[1]).join('')}」</small>` : ''}${fr ? `<small class="hsfr">우리말과 뜻이 달라요 · ${jaTag(fr[7])}</small>` : ''}</div></div>`
}
// 낱말이 있으면 낱말부터, 그다음 글자마다
function hsResult(q) {
  if (/^[ㄱ-ㅣ\s]*$/.test(q || '')) q = state.hsLast || '화학'   // 낱자만 있을 때는 앞의 결과를 그대로 둔다
  const typed = /[가-힣]/.test(state.hsq || '') || !!state.hsLast || /[^ㄱ-ㅣ\s]/.test(state.hsq || '')
  q = (q || '').replace(/[ㄱ-ㅣ]+$/, '').trim()
  if (/[가-힣]/.test(state.hsq || '')) state.hsLast = q
  const w = hsWordsBy((q || '').trim()), starts = !w.length && (q || '').trim().length >= 2 ? Object.keys(HS_KOW || {}).filter(k => k.startsWith(q.trim())).slice(0, 3).flatMap(k => HS_KOW[k]) : []
  const cards = [...w, ...starts].slice(0, 5).map(x => hsWordCard({ ...x, q: w.length ? q : '' })).join('')
  if (!typed) return cards
  return cards + (!cards && /[가-힣]{2}/.test(q) ? '<p class="hint hsalt">앱에 없는 낱말이거나 한자어가 아닐 수 있어요</p>' : '') + hsFind(q, w.length > 0)
}
// 오늘의 소리: 날마다 확실한 음절 하나
function hsToday() {
  const l = Object.values(hsTable()).filter(t => t.firm && t.k >= 4 && t.list[0].cs.filter(c => KANJI[c].grade <= 6).length >= 2).sort((a, b) => a.h < b.h ? -1 : 1), d = todayStr()
  return l[[...d].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 100003, 5) % l.length]
}
const hsBest = id => (progress.hsBest || {})[id] || 0
const HS_PARTS = [['첫소리', ['h', 'ga', 'jc', 'r', 'b', 'm']], ['가운뎃소리', ['a', 'sa', 'en', 'ou', 'ei', 'ae', 'eo', 'i']]]
const HS_ORDER = HS_PARTS.flatMap(x => x[1])
// 다음에 익힐 공식
const hsNext = () => hsGroup(HS_ORDER.find(id => hsBest(id) < 8) || HS_ORDER[0])
// 「강 → こう」「し(指)」 같은 짝은 줄 끝에서 갈라지지 않게 묶는다
const jaTie = t => t.replace(/[가-힣](?:\([一-龥]+\))?(?:·[가-힣](?:\([一-龥]+\))?)+(?=[은는이가에의,. ]|$)|[ぁ-ゖ]+\([一-龥·]+\)(?:·[ぁ-ゖ]+\([一-龥·]+\))+|[ㄱ-ㅎ](?:·[ㄱ-ㅎ])+|[가-힣]\([一-龥]+\)(?: [ぁ-ゖ]+)?|[가-힣ㄱ-ㅣ·]+ → [ぁ-ゖ·]+|[ぁ-ゖ]+ \+ [ぁ-ゖ]+ → [ぁ-ゖ]+|[가-힣]\([一-龥·]+\)도|[ぁ-ゖ一-龥]+(?:·[ぁ-ゖ一-龥]+)*(?:\([ぁ-ゖ一-龥· 가-힣]+\))?[가-힣]{0,2}/g, x => `<span class="nw">${jaTag(x)}</span>`)
const jaTag = t => t.replace(/([ぁ-ゖー一-龥]+)/g, '<span lang="ja">$1</span>')
const hsTip = tip => jaTie(tip).replace(/<span lang="ja">([一-龥])<\/span>/g, (tag, c) => KANJI[c] ? hsKH([c], HS_KO[c] || koSound(c)) : tag)
function soriView() {
  const tab = state.soriTab || 'find', done = HS_GROUPS.filter(g => hsBest(g.id) >= 8).length, rules = Object.values(progress.rules || {}).filter(x => x.post !== undefined).length
  const t = hsToday()
  const head = `<div class="ghero sorihero">${mascot('cheer')}<div><h1>발음 공식</h1><p>아는 한자음으로 일본어를 읽어요<br><b class="num">${done + rules}</b> / ${HS_GROUPS.length + SOUND.length}개 익힘</p></div></div>
    <div class="seg seg3">${[['find', '찾기'], ['learn', '배우기'], ['table', '공식표']].map(([k, n]) => `<button class="${tab === k ? 'on' : ''}" data-act="soriTab" data-tab="${k}">${n}</button>`).join('')}</div>`
  if (tab === 'find') return head + `
    <div class="panel hstoday"><div class="eyebrow">오늘의 공식</div><p class="hsbig">${t.h} <i aria-hidden="true">→</i> <span lang="ja">${t.on}</span></p>
      <p class="hssub">${hsChips(t.list[0].cs, t.h, t.k >= 8 ? 8 : 4)}</p><p class="hint">${t.n}자 중 ${t.k}자가 이 소리예요${t.list[1] ? `. ${hsKH(t.list[1].cs.slice(0, 3), t.h)} 등은 <span lang="ja">${t.list[1].on}</span>` : ''}</p>
      <div class="actions"><button class="btn pri" data-act="hsAll">공식 10문제</button></div></div>
    <div class="panel hsfind"><div class="soundhead"><h2>한국 소리로 찾기</h2><p>아는 한자음이나 낱말을 한글로 입력해 보세요. 화, 원, 화학, 약속…</p></div>
      <input id="hsq" type="text" inputmode="text" maxlength="6" placeholder="예: 화학" aria-label="한글로 한자음이나 낱말" value="${state.hsq || ''}"><div id="hsout">${hsResult(state.hsq)}</div></div>`
  if (tab === 'table') {
    const ini = state.soriIni || 'ㄱ', INI = ['ㄱ', 'ㄴ', 'ㄷ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅅ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅌ', 'ㅍ', 'ㅎ'], same = { ㄲ: 'ㄱ', ㅆ: 'ㅅ', ㅋ: 'ㄱ' }
    const list = Object.values(hsTable()).filter(x => (same[koInitial(x.h)] || koInitial(x.h)) === ini && (x.n > 1 || x.list[0].cs.some(c => KANJI[c].grade <= 6))).sort((a, b) => a.h < b.h ? -1 : 1), pick = hsTable()[state.soriPick]
    return head + `<div class="soriini">${INI.map(x => `<button class="${x === ini ? 'on' : ''}" data-act="soriIni" data-ini="${x}">${x}</button>`).join('')}</div>
      <p class="chnote sorinote">빨간 칸은 대부분 그 소리로 읽어요. 누르면 글자가 나와요</p>
      <div class="sorigrid">${list.map(x => `<button class="${x.firm ? 'firm' : ''}${pick === x ? ' on' : ''}" data-act="soriPick" data-h="${x.h}"><b>${x.h}</b><span lang="ja">${x.on}${!x.firm && x.list.length > 1 ? '<i>·' + x.list[1].on + '</i>' : ''}</span></button>${pick === x ? `<div class="soripick">${hsCard(x)}</div>` : ''}`).join('')}</div>`
  }
  const row = g => { const b = hsBest(g.id), x = hsRate(g); return `<button class="merow" data-act="hsOpen" data-id="${g.id}"><span><b><span class="fno">공식 ${HS_ORDER.indexOf(g.id) + 1}</span>${jaTag(g.name)}</b><small>${hsShow(g).slice(0, 2).map(y => `${y.h} <span lang="ja">${y.on}</span>`).join(' · ')} · ${x.p}%가 이 공식대로</small></span>${b ? `<em class="${b >= 8 ? 'ok' : ''}">${b >= 8 ? '익힘' : b + ' / 10'}</em>` : ''}<i aria-hidden="true">›</i></button>` }
  const nx = hsNext()
  return head + `<div class="panel"><div class="actions"><button class="btn pri" data-act="hsOpen" data-id="${nx.id}">공식 ${HS_ORDER.indexOf(nx.id) + 1} 배우기</button><button class="btn" data-act="hsAll">섞어 10문제</button></div></div>` + HS_PARTS.map(([n, ids]) => `<div class="panel melist"><div class="hd">${n}</div>${ids.map(id => row(hsGroup(id))).join('')}</div>`).join('') + `
    <div class="panel melist"><div class="hd">받침</div><button class="merow" data-act="startSound"><span><b>받침 공식</b><small>ㄴ·ㅁ <span lang="ja">ん</span> · ㄹ <span lang="ja">つ</span> · ㄱ <span lang="ja">く</span> · ㅇ·ㅂ 길게</small></span><em>${rules} / ${SOUND.length}</em><i aria-hidden="true">›</i></button></div>
    <div class="panel melist"><div class="hd">조심할 것</div><button class="merow" data-act="startFriend"><span><b>닮은 한자어, 다른 뜻</b><small>글자는 같은데 뜻이 다른 낱말</small></span><em>${friendList().filter(x => progress.learnedKanji.includes('fk:' + x[0])).length} / ${friendList().length}</em><i aria-hidden="true">›</i></button></div>
    <p class="chnote soundnote">실제 낱말을 바탕으로, 각 상용한자에서 가장 자주 쓰이는 음독을 골랐어요. 훈독에는 통하지 않아요</p>`
}
// 홈 카드
function soriCardHTML() {
  const t = hsToday()
  return `<div class="panel soricard"><div class="eyebrow">오늘의 공식</div><p class="hsbig">${t.h} <i aria-hidden="true">→</i> <span lang="ja">${t.on}</span></p><p class="hssub">${hsChips(t.list[0].cs, t.h, 4)}</p><div class="actions"><button class="btn" data-act="hsAll">공식 10문제</button></div></div>`
}
function hsLearnView() {
  const g = hsGroup(state.hsId), r = hsRate(g), firm = hsShow(g).slice(0, 10)
  const odd = Object.values(hsTable()).filter(t => g.f(t.h)).flatMap(t => t.list.filter(x => !g.ok(x.on)).flatMap(x => x.cs.filter(c => KANJI[c].grade <= 4).map(c => [c, t.h, x.on]))).slice(0, 8)
  const okFirst = t => [...t.list].sort((a, b) => g.ok(b.on) - g.ok(a.on))
  const rows = firm.map(t => `<div class="sndrow hsrow"><span>${t.h}</span>${hsChips(okFirst(t)[0].cs, t.h, 4)}<span class="sndwhy">${t.k / t.n >= 0.7 && okFirst(t)[0] === t.list[0] ? `<span lang="ja">${t.on}</span> ${t.n}자 중 ${t.k}자` : okFirst(t).slice(0, 2).map(x => `<span class="nw"><span lang="ja">${x.on}</span> ${x.cs.length}자</span>`).join(" · ")}</span></div>`)
  return `<div class="panel hslearn"><div class="soundhead"><p>${hsTip(g.tip)}</p><p class="hsrate">이 공식대로 읽는 글자 · ${r.n}자 중 ${r.k}자 (${r.p}%)</p></div>
    <div class="sndlist">${rows.slice(0, 6).join('')}</div>${rows.length > 6 ? `${state.hsMore === state.hsId ? `<div class="hsmorerow"><div class="sndlist">${rows.slice(6).join('')}</div></div>` : ''}<button class="hsmorebtn" data-act="hsMoreRow">${state.hsMore === state.hsId ? '접기' : `음절 ${rows.length - 6}개 더 보기`}</button>` : ''}
    ${odd.length ? `<p class="chnote soundnote">벗어나는 글자 ${odd.map(([c, h, o]) => `<span class="nw">· <span lang="ja">${c}</span> <small>${hsMean(c, h)}</small> → <span lang="ja">${o}</span></span>`).join(' ')}</p>` : ''}
    <div class="actions hsgo"><button class="btn pri" data-act="hsRun">10문제 풀기</button></div></div>`
}
