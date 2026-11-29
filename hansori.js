// ───── 소리표: 한국 한자음 → 일본 음독 ─────
// 상용한자의 실제 낱말에서 글자마다 가장 많이 쓰인 음독을 세어, "화 → か (10자 중 7자)"를 만든다. 손으로 쓴 규칙이 아니라 앱의 자료에서 센 값이다
// 앱 예문이 특수한 낱말에 치우쳐 대표 소리가 어긋나는 글자, 뜻풀이에 한국 소리가 둘인 글자는 바로잡는다
const HS_ON = { 工: 'こう', 登: 'とう', 納: 'のう', 九: 'きゅう', 男: 'だん', 漁: 'ぎょ', 井: 'せい' }
const HS_KO = { 楽: '악', 易: '역', 率: '률', 茶: '차' }
let HS = null
function hsTable() {
  if (HS) return HS
  const use = {}, T = {}
  for (const k in KANJI) for (const [w, r] of KANJI[k].examples) {
    const s = readSegs(w, r)
    if (s) for (const g of s) if (g.t === 'on') { const u = use[g.c] = use[g.c] || {}; (u[g.base] = u[g.base] || new Set()).add(w) }
  }
  for (const c in KANJI) {
    const h = HS_KO[c] || koSound(c), u = use[c], on = HS_ON[c] ? HS_ON[c] : u ? Object.entries(u).sort((a, b) => b[1].size - a[1].size)[0][0] : KANJI[c].on[0] ? hira(KANJI[c].on[0]) : ''
    if (!h || !on) continue
    const t = T[h] = T[h] || { h, n: 0, by: {} }
    t.n++; (t.by[on] = t.by[on] || []).push(c)
  }
  for (const t of Object.values(T)) {
    t.list = Object.entries(t.by).map(([on, cs]) => ({ on, cs: cs.sort((a, b) => KANJI[a].grade - KANJI[b].grade) })).sort((a, b) => b.cs.length - a.cs.length || b.cs.filter(c => KANJI[c].grade <= 6).length - a.cs.filter(c => KANJI[c].grade <= 6).length || KANJI[a.cs[0]].grade - KANJI[b.cs[0]].grade)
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
  { id: 'h', name: 'ㅎ → か행', f: h => koInitial(h) === 'ㅎ', ok: o => /^[か-ご]/.test(o), tip: 'ㅎ으로 시작하는 한자는 일본어에서 か행이 돼요. は행이 아니에요.' },
  { id: 'ga', name: 'ㅇ → が행', f: h => '어언업오외월악아억응'.includes(h), ok: o => /^[がぎぐげご]/.test(o), tip: '우리말에서는 소리 없는 ㅇ인데 일본어에서는 が행인 글자가 많아요. 어 → ご·ぎょ, 언 → げん, 업 → ぎょう. 의(義)·은(銀)·안(顔)·원(元)에도 있어요.' },
  { id: 'a', name: 'ㅏ·ㅘ → あ 소리', f: h => ['ㅏ', 'ㅘ', 'ㅏㄴ', 'ㅘㄴ', 'ㅏㅁ'].includes(hsKey(h)) && !'사자차'.includes(h), ok: o => /^.?ん?$/.test(o) && /[かがさざただなはばまらわあ]/.test(o[0]), tip: 'ㅏ는 그대로 あ, ㅘ는 ㅗ 소리가 빠지고 あ만 남아요. 화 → か, 관 → かん. 사·자·차는 따로예요.' },
  { id: 'sa', name: '사·자·차 → し·しゃ', f: h => '사자차'.includes(h), ok: o => /^(し|しゃ|じ|じゃ)$/.test(o), tip: 'ㅅ·ㅈ·ㅊ 뒤의 ㅏ는 あ가 아니라 し나 しゃ가 되는 글자가 많아요. 사 → し, 자 → し·じ. さ로 읽는 글자(査·差)도 있어요.' },
  { id: 'en', name: 'ㅓ·ㅕ·ㅝ + ㄴ → えん', f: h => ['ㅓㄴ', 'ㅕㄴ', 'ㅝㄴ'].includes(hsKey(h)), ok: o => /^[えけげせぜてでねへべめれ]ん$/.test(o), tip: '받침 ㄴ 앞의 ㅓ·ㅕ·ㅝ는 え가 돼요. 선 → せん, 견 → けん. 원은 えん(円·園)과 げん(元·原)으로 갈려요.' },
  { id: 'ou', name: 'ㅏㅇ·ㅘㅇ·ㅗㅇ·ㅡㅇ → おう', f: h => ['ㅏㅇ', 'ㅘㅇ', 'ㅗㅇ', 'ㅡㅇ'].includes(hsKey(h)), ok: o => /[おこごそぞとどのほぼもよろょ]う$/.test(o), tip: '받침 ㅇ이 う로 바뀌면서 앞 모음은 お로 모여요. 강 → こう, 등 → とう.' },
  { id: 'ei', name: 'ㅕㅇ·ㅓㅇ → えい', f: h => ['ㅕㅇ', 'ㅓㅇ'].includes(hsKey(h)), ok: o => /^[えけげせぜてでねへべめれ]い$/.test(o), tip: '영·성·명은 えい로 길게 끌어요. 다만 경·정에는 きょう(京·競)·じょう(定·情)로 읽는 글자도 많아요.' },
  { id: 'ae', name: 'ㅐ·ㅚ → あい', f: h => ['ㅐ', 'ㅚ'].includes(hsKey(h)), ok: o => /^.い$/.test(o) && /[かがさざただなはばまらわあ]/.test(o[0]), tip: 'ㅐ와 ㅚ는 あい로 벌어져요. 애 → あい, 회 → かい.' },
  { id: 'eo', name: '받침 없는 ㅓ·ㅕ → お·ょ', f: h => ['ㅓ', 'ㅕ'].includes(hsKey(h)), ok: o => /^(.?ょ|よ|ご|こ|お|そ|と|ろ)$/.test(o), tip: '받침 없는 ㅓ와 ㅕ는 짧은 お나 ょ가 돼요. 거 → きょ, 서 → しょ. 서·저에는 せい·てい로 읽는 글자도 있어요.' },
  { id: 'i', name: 'ㅣ·ㅢ·ㅟ → い', f: h => ['ㅣ', 'ㅢ', 'ㅟ', 'ㅣㄴ', 'ㅣㅁ'].includes(hsKey(h)), ok: o => /^[いきぎしじちぢにひびみり]ん?$/.test(o), tip: 'ㅣ·ㅢ·ㅟ는 모두 い 하나로 모여요. 기 → き, 위 → い, 신 → しん.' },
  { id: 'jc', name: 'ㅈ·ㅊ → さ행·た행', f: h => 'ㅈㅊ'.includes(koInitial(h)), ok: o => /^[さ-ぞた-ど]/.test(o), tip: 'ㅈ과 ㅊ은 さ행과 た행으로 갈라졌어요. 지는 し(指)·ち(地), 주는 しゅ(主)·ちゅう(注). 글자마다 외워야 하는 자리예요.' },
  { id: 'r', name: 'ㄹ → ら행', f: h => koInitial(h) === 'ㄹ', ok: o => /^[ら-ろ]/.test(o), tip: '우리말에서 「요리」의 요(料 료), 「여행」의 여(旅 려)도 본래 ㄹ이에요. 일본어는 ら행으로 남아 있어요.' },
  { id: 'b', name: 'ㅂ·ㅍ → は행', f: h => 'ㅂㅍ'.includes(koInitial(h)), ok: o => /^[はひふへほばびぶべぼ]/.test(o), tip: 'ㅂ과 ㅍ은 구별 없이 は행(가끔 ば행)이 돼요. 편 → へん, 방 → ほう.' },
  { id: 'm', name: 'ㅁ → ま행·ば행', f: h => koInitial(h) === 'ㅁ', ok: o => /^[ま-もばびぶべぼ]/.test(o), tip: 'ㅁ은 ま행과 ば행으로 갈라졌어요. 면 → めん, 망 → ぼう.' },
]
const hsGroup = id => HS_GROUPS.find(g => g.id === id)
function hsRate(g) {
  let n = 0, k = 0
  for (const t of Object.values(hsTable())) if (g.f(t.h)) for (const x of t.list) { n += x.cs.length; if (g.ok(x.on)) k += x.cs.length }
  return { n, k, p: Math.round(k / n * 100) }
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
  const add = x => { if (x && x !== a && !/^[ぢづ]/.test(x) && !used.has(x) && on.has(x) && !ODD_ON.includes(x) && !out.includes(x)) out.push(x) }
  // 우리말 소리를 그대로 옮긴 것(화 → は행, 와), 청탁이 다른 것, 장단·끝소리가 다른 것
  const raw = { ㅎ: 'はひふへほ', ㅂ: 'ばびぶべぼ', ㅍ: 'ばびぶべぼ', ㅁ: 'まみむめも', ㄱ: 'がぎぐげご', ㄷ: 'だでど', ㅌ: 'だでど', ㅅ: 'ざじずぜぞ', ㅈ: 'ざじずぜぞ', ㅊ: 'さしすせそ', ㄹ: 'なにぬねの', ㅇ: 'わやがぎげご', ㄴ: 'なにねの' }[koInitial(t.h)] || ''
  // 첫소리만 바꾸고 모음은 그대로 둔다 (화 → か·は·が)
  const dan = 'あいうえお'.split('').findIndex((_, i) => ['あかがさざただなはばまやらわ', 'いきぎしじちにひびみり', 'うくぐすずつぬふぶむゆる', 'えけげせぜてでねへべめれ', 'おこごそぞとどのほぼもよろ'][i].includes(a[0])), row = ['あかがさざただなはばまやらわ', 'いきぎしじちにひびみり', 'うくぐすずつぬふぶむゆる', 'えけげせぜてでねへべめれ', 'おこごそぞとどのほぼもよろ'][dan] || ''
  for (const x of shuffle([...raw].filter(x => row.includes(x)))) add(x + a.slice(1))
  const v = VOICE_ON[a[0]] || VOICE_OFF[a[0]]; if (v) add(v + a.slice(1))
  for (const e of shuffle(['ん', 'う', 'い', 'つ', 'く', ''])) add(a.replace(/[んういつくき]$/, '') + e)
  for (const x of shuffle([...row])) add(x + a.slice(1))
  for (const x of shuffle([...on])) if (x.length === a.length && x.slice(1) === a.slice(1)) add(x)
  // 첫소리 × 끝소리 2×2를 만들 수 있으면 그것을 쓴다
  const ok = x => x && x !== a && !/^[ぢづ]/.test(x) && !used.has(x) && on.has(x)
  for (const h of shuffle([...new Set([...raw, ...row])].filter(x => row.includes(x) && x !== a[0]))) for (const e of shuffle(['ん', 'う', 'い', 'つ', 'く', ''])) {
    const t = a.replace(/[んういつくき]$/, '') + e, c = [h + a.slice(1), t, h + t.slice(1)]
    if (a.length > 1 && t.length && new Set([a, ...c]).size === 4 && c.every(ok)) { out.splice(0, out.length, ...c); break }
  }
  if (out.length < 3) return null
  const cs = t.list[0].cs.slice(0, 4).join('·'), ex = t.list.slice(1, 3).map(x => `${x.cs.slice(0, 2).join('·')} ${x.on}`).join(', ')
  const why = `${t.h} → <span lang="ja">${a}</span> · ${t.n}자 중 ${t.k}자${ex ? ` · 벗어나는 글자 <span lang="ja">${ex}</span>` : ''}`
  return { key, mode: 'kanji', head: `<div class="gq ko">${t.h}</div>`, prompt: `대부분 어떤 소리일까요 <span class="dim">· <span lang="ja">${cs}</span></span>`,
    choices: shuffle([a, ...out.slice(0, 3)].map(html => ({ html, ok: html === a }))), right: why, wrong: why,
    review: `<span class="jp" lang="ja">${cs}</span><span class="dim">${t.h} → ${a}</span>` }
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
function buildHansori(id) {
  const g = hsGroup(id), met = metKanji()
  const a = shuffle(hsFirm(g).slice(0, 24)).map(t => makeHansoriQuestion('hs:' + t.h)).filter(Boolean).slice(0, 5)
  const ws = shuffle(hsWords(g)), words = [...ws.filter(x => !met.has(x.w[0])), ...ws].filter((x, i, l) => l.indexOf(x) === i).slice(0, 10 - a.length)
  return [...a, ...words.map(x => {
    const q = questionFromKey(x.key); if (!q) return null
    q.prompt = `읽는 법은 <span class="dim">· 한자음 ${koWord(x.h)}</span>`
    q.wrong = `${x.h[0]} → <span lang="ja">${x.on[0]}</span>, ${x.h[1]} → <span lang="ja">${x.on[1]}</span><br>${q.wrong}`
    return q
  }).filter(Boolean)]
}
// 화면: 묶음 목록 + 음절 찾기
function hsCard(t) {
  const row = x => `<span lang="ja">${x.on}</span> <small>${x.cs.length}자</small> <span class="hscs" lang="ja">${x.cs.slice(0, 8).join(' ')}</span>`
  return `<div class="hscard"><b>${t.h}</b><div><p class="hsmain">${row(t.list[0])}</p>${t.list.slice(1, 4).map(x => `<p>${row(x)}</p>`).join('')}</div><em>${t.k > 1 ? Math.round(t.k / t.n * 100) + "%" : ""}</em></div>`
}
function hsFind(q) {
  const T = hsTable(), hs = [...new Set([...(q || '')].filter(c => /[가-힣]/.test(c)))].slice(0, 4)
  if (!hs.length) return ''
  const alt = h => { const l = [h]; const i = koInitial(h), put = n => { const x = String.fromCharCode(h.charCodeAt(0) + n * 588); if (T[x]) l.push(x) }; const y = 'ㅣㅑㅕㅛㅠㅖ'.includes(hsVowel(h)); if (i === 'ㅇ' && y) { put(-6); put(-9) } if (i === 'ㄴ' && !y) put(3); return l }   // 요 → 료, 노 → 로 (두음법칙)
  return hs.map(h => alt(h).filter(x => T[x]).map(x => hsCard(T[x])).join('') || `<p class="hint">「${h}」로 읽는 상용한자가 없어요</p>`).join('')
}
function hsListView() {
  const rows = HS_GROUPS.map(g => { const r = hsRate(g), ex = hsShow(g).slice(0, 3).map(t => `${t.h} <span lang="ja">${t.on}</span>`).join(' · ')
    return `<button class="merow" data-act="hsOpen" data-id="${g.id}"><span><b>${g.name.replace(/([ぁ-ゖ]+)/g, '<span lang="ja">$1</span>')}</b><small>${r.n}자 중 ${r.k}자 (${r.p}%) · ${ex}</small></span><i aria-hidden="true">›</i></button>` }).join('')
  return `<div class="panel hsfind"><div class="soundhead"><h2>한국 소리로 찾기</h2><p>아는 한자음을 넣어 보세요. 화, 원, 등 같은 글자나 「화학」 같은 낱말도 돼요</p></div>
    <input id="hsq" type="text" inputmode="text" maxlength="6" placeholder="예: 화" aria-label="한국 한자음" value="${state.hsq || ''}"><div id="hsout">${hsFind(state.hsq || '화')}</div></div>
    <div class="panel melist"><div class="hd">이렇게 옮겨져요</div>${rows}</div>
    <p class="chnote soundnote">상용한자의 실제 낱말에서 글자마다 가장 많이 쓰인 음독을 세었어요. 훈독에는 통하지 않아요</p>`
}
function hsLearnView() {
  const g = hsGroup(state.hsId), r = hsRate(g), firm = hsShow(g).slice(0, 10)
  const odd = Object.values(hsTable()).filter(t => g.f(t.h)).flatMap(t => t.list.filter(x => !g.ok(x.on)).flatMap(x => x.cs.filter(c => KANJI[c].grade <= 4).map(c => [c, t.h, x.on]))).slice(0, 8)
  return `<div class="panel"><div class="soundhead"><h2>${g.name.replace(/([ぁ-ゖ]+)/g, '<span lang="ja">$1</span>')}</h2><p>${g.tip.replace(/([ぁ-ゖ一-龥]+)/g, '<span lang="ja">$1</span>')}</p><p class="hsrate">${r.n}자 중 ${r.k}자, ${r.p}%</p></div>
    <div class="sndlist">${firm.map(t => `<div class="sndrow"><span>${t.h}</span><span lang="ja">${t.list[0].cs.slice(0, 5).join(' ')}</span><span class="sndwhy">${t.k / t.n >= 0.7 ? `<span lang="ja">${t.on}</span> ${t.k}/${t.n}` : t.list.slice(0, 2).map(x => `<span lang="ja">${x.on}</span> ${x.cs.length}`).join(" · ")}</span></div>`).join('')}</div>
    ${odd.length ? `<p class="chnote soundnote">벗어나는 글자 · ${odd.map(([c, h, o]) => `<span lang="ja">${c}</span> ${h} <span lang="ja">${o}</span>`).join(' · ')}</p>` : ''}
    <div class="actions"><button class="btn pri" data-act="hsRun">10문제 풀기</button></div></div>`
}
