// ───── 레벨링: 퀘스트를 통과해야 다음 공부가 열린다 ─────
// 각 내용은 퀘스트의 어느 스테이지와 함께 열리는지 적어 둔다.
// 그 스테이지가 열리면(= 바로 앞 스테이지를 통과하면) 한자·동사·문법·카드·퀴즈가 함께 열린다.
const UNLOCK_AT = {
  kanji: { 1: 'e1', 2: 'e2', 3: 'e3', 4: 'e4', 5: 'e5', 6: 'e6', 7: 'm1', 8: 'm2', 9: 'm3', 10: 'h1', 11: 'h2', 12: 'h3' },
  verb: { elem: 'e1', mid: 'm1', high: 'h1' },
  grammar: { N5: 'e1', N4: 'e5', N3: 'm2', N2: 'h2', N1: 'h3' },
}
const HK_SET_GRADE = { jukuji: 10, yoji: 11, nandoku: 12 }

function stageIndex(id) { return STAGES.findIndex(s => s.id === id) }
function stageCleared(id) { return (progress.stages[id] || 0) > 0 }
function clearedCount() { return STAGES.filter(s => stageCleared(s.id)).length }
function totalStars() { return STAGES.reduce((n, s) => n + (progress.stages[s.id] || 0), 0) }
// 성적: 다 맞히면 수, 하나 틀리면 우, 통과하면 미
function gradeOf(n) { return ['', '미', '우', '수'][n] || '' }
function gradeCount(n) { return STAGES.filter(s => (progress.stages[s.id] || 0) === n).length }
// 받침에 따라 을/를
function eulReul(w) { const c = String(w).trim().slice(-1).charCodeAt(0); return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? '을' : '를' }

function isOpen(kind, key) {
  const at = UNLOCK_AT[kind] && UNLOCK_AT[kind][key]
  if (!at) return true
  const i = stageIndex(at)
  return i <= 0 || stageCleared(STAGES[i - 1].id)
}

// "초등학교 3학년을 통과하면 열려요"
function unlockHint(kind, key, short = false) {
  const prev = STAGES[stageIndex(UNLOCK_AT[kind][key]) - 1]
  const school = schoolOf(prev.school).name
  if (short) return `${{ elem: '초등', mid: '중학', high: '고등' }[prev.school]} ${prev.name} 통과`
  return `${school} ${prev.name}${eulReul(prev.name)} 통과하면 열려요`
}

// 한자 학년 하나를 부르는 이름과 크기 (새로 열림 목록용)
function kanjiPackLabel(g) {
  if (g >= 10) return `고등 ${HK_SETS[HK_GRADE[g]]} ${highList(g).length}개`
  return `${g <= 6 ? `초등 ${g}학년` : `중${g - 6}`} 한자 ${kanjiList(g).length}자`
}

// 이 스테이지가 열릴 때 함께 열리는 것들
function unlocksAt(stageId) {
  const out = []
  for (const [g, id] of Object.entries(UNLOCK_AT.kanji)) if (id === stageId) out.push({ kind: 'kanji', label: kanjiPackLabel(Number(g)) })
  for (const [lv, id] of Object.entries(UNLOCK_AT.verb)) if (id === stageId) out.push({ kind: 'verb', label: `${VERB_LEVELS[lv]} 동사 ${WORDS.filter(w => verbLevel(w) === lv).length}개` })
  for (const [lv, id] of Object.entries(UNLOCK_AT.grammar)) if (id === stageId) out.push({ kind: 'grammar', label: `${lv} 문법 ${GRAMMAR.filter(g => g.level === lv).length}개` })
  return out
}

// 레벨과 칭호: 지금 도전 중인 학년이 곧 내 학년
function playerLevel() { return clearedCount() + 1 }
function rankName() {
  if (STAGES.every(s => stageCleared(s.id))) return '고등학교 졸업생'
  const st = STAGES[currentStageIndex()]
  return `${schoolOf(st.school).name} ${st.boss ? '졸업반' : st.name}`
}

// ───── 고양이 친구들: 퀘스트 스테이지를 처음 통과하면 한 마리씩 친구가 된다 ─────
// at: 이 스테이지를 통과하면 친구가 됨 (미케는 처음부터)
const CATS = [
  { id: 'mike', name: '미케', jp: 'ミケ', mean: '삼색', kind: '삼색 고양이', at: null },
  { id: 'kuro', name: '쿠로', jp: 'クロ', mean: '검정', kind: '검은 고양이', at: 'e1' },
  { id: 'shiro', name: '시로', jp: 'シロ', mean: '하양', kind: '흰 고양이', at: 'e2' },
  { id: 'mikan', name: '미캉', jp: 'ミカン', mean: '귤', kind: '치즈냥이', at: 'e3' },
  { id: 'moka', name: '모카', jp: 'モカ', mean: '모카 커피', kind: '샴고양이', at: 'e4' },
  { id: 'hachi', name: '하치', jp: 'ハチ', mean: '팔(八) 자 무늬', kind: '턱시도 고양이', at: 'e6' },
  { id: 'gin', name: '긴', jp: 'ギン', mean: '은', kind: '러시안 블루', at: 'ef' },
  { id: 'tora', name: '토라', jp: 'トラ', mean: '호랑이', kind: '고등어 태비', at: 'm2' },
  { id: 'maru', name: '마루', jp: 'マル', mean: '동그라미', kind: '스코티시 폴드', at: 'mf' },
  { id: 'sabi', name: '사비', jp: 'サビ', mean: '녹슨 빛 무늬', kind: '카오스 고양이', at: 'h2' },
  { id: 'mofu', name: '모후', jp: 'モフ', mean: '복슬복슬', kind: '메인쿤', at: 'hf' },
]
function catById(id) { return CATS.find(c => c.id === id) || CATS[0] }
function catOpen(c) { return !c.at || stageCleared(c.at) }
function buddy() { const c = catById(progress.buddy); return catOpen(c) ? c : CATS[0] }
// 지금 다니는 학교에 맞는 옷: 초등(란도셀) → 중학(교복) → 고등(블레이저)
function outfit() { return progress.graduated.includes('mid') ? 'high' : progress.graduated.includes('elem') ? 'mid' : 'elem' }
function catImage(c, o = outfit()) {
  if (o !== 'elem' && IMAGES[`cat-${c.id}-${o}`]) return IMAGES[`cat-${c.id}-${o}`]
  return c.id === 'mike' ? IMAGES.mascot : IMAGES['cat-' + c.id]
}
// "초등학교 3학년 통과"
function catHint(c) { const st = STAGES[stageIndex(c.at)]; return `${schoolOf(st.school).name} ${st.name} 통과` }
// 반 친구마다 자주 헷갈리는 것 하나 (이름의 뜻과 이어진다)
const CAT_ROLE = {
  mike: { label: '읽기가 여러 개', say: '읽는 법이 여러 개면 늘 고민돼' },
  kuro: { label: '탁음', say: '탁음으로 읽어야 할지 자꾸 헷갈려' },
  shiro: { label: '장음', say: '길게 읽는 소리를 자꾸 놓쳐' },
  mikan: { label: '작은 っ', say: '통통 뛰다가 멈출 데서 못 멈춰' },
  moka: { label: '닮은 한자', say: '생김새가 닮으면 섞여 보여' },
  hachi: { label: '숫자와 날짜', say: '이름이 8인데 날짜에는 약해' },
  gin: { label: '음독과 훈독', say: '음독이랑 훈독 중 뭘 쓸지 늘 고민돼' },
  tora: { label: '특수 읽기', say: '통째로 읽는 낱말은 만만치 않아' },
  maru: { label: '조사', say: '조사가 나올 때마다 헷갈려' },
  sabi: { label: '닮은 문법', say: '뜻이 비슷하면… 자신이 없어' },
  mofu: { label: '의성어', say: '소리를 흉내 낸 말은 다 폭신하게 들려' },
}
const KIND_KANA = x => /^[ぁ-ゖー]+$/.test(x)
const kindPlain = h => String(h).replace(/<rt>.*?<\/rt>/g, '').replace(/<[^>]+>/g, '').trim()
const KIND_JOSA = /^(は|が|を|に|で|へ|と|も|や|の|から|まで|より|だけ|しか|か|ね|よ|ほど|でも|けど|のに|ので|し|なら|とき)$/
// 탁음·장음·작은 っ만 다른 두 읽기인지
function kindNear(a, b) {
  const clear = x => x.normalize('NFD').replace(/[゙゚]/g, '')
  const short = x => x.replace(/([おこそとのほもよろごぞどぼぽょゅうくすつぬふむゆるぐずぶぷ])う/g, '$1').replace(/([えけせてねへめれげぜでべぺ])い/g, '$1').replace(/([あかさたなはまやらわがざだばぱゃ])あ/g, '$1').replace(/([いきしちにひみりぎじびぴ])い/g, '$1').replace(/([おこそとのほもよろごぞどぼぽょ])お/g, '$1')
  const small = (x, y) => [...x].some((c, i) => c === 'っ' && x.slice(0, i) === y.slice(0, i) && (x.slice(i + 1) === y.slice(i) || ('つくちき'.includes(y[i]) && x.slice(i + 1) === y.slice(i + 1))))
  if (clear(a) === clear(b)) return 'kuro'
  if (short(a) === short(b)) return 'shiro'
  if (small(clear(a), clear(b)) || small(clear(b), clear(a))) return 'mikan'
  return clear(short(a)) === clear(short(b)) ? 'kuro' : null
}
// 소리가 조금만 다른 오답인지 확인한다 (숫자·날짜도 포함)
function kindSmall(q, i) {
  const c = q.choices && q.choices[i], okC = q.choices && q.choices.find(x => x.ok)
  if (!c || !okC || c.ok || /^(t[wmb]|fk|hg|g[abcfjo]|om|m|nw):/.test(q.key || '')) return false
  const a = kindPlain(okC.html), b = kindPlain(c.html)
  return KIND_KANA(a) && KIND_KANA(b) && !!kindNear(a, b)
}
// 통째로 읽는 낱말 (상용한자표 부표)
let KIND_SP = null
function kindSpecial() { return KIND_SP || (KIND_SP = new Set(((typeof HIGH_KANJI !== 'undefined' && HIGH_KANJI.jukuji) || []).map(e => e[0]))) }
// 틀린 답이 어떤 종류의 헷갈림인지 → 그 종류를 맡은 고양이
function errKind(q, i) {
  const k = q.key || '', c = q.choices && q.choices[i], okC = q.choices && q.choices.find(x => x.ok)
  if (/^g[jo]:/.test(k)) return null   // 활용 꼴과 순서는 맡은 고양이가 없다
  if (/^g[abcf]:/.test(k)) {
    const g = GRAMMAR.find(x => x.id === k.split(':')[1])
    return (g && g.theme === '조사') || (q.choices || []).every(x => KIND_JOSA.test(kindPlain(x.html))) ? 'maru' : 'sabi'
  }
  if (!c || !okC) return null
  if (/^n[mw]:/.test(k)) return 'hachi'
  if (/^om:/.test(k)) return 'mofu'
  if (/^m:/.test(k)) return 'moka'
  const a = kindPlain(okC.html), b = kindPlain(c.html)
  if (!KIND_KANA(a) || !KIND_KANA(b) || /^(t[wmb]|fk|hg):/.test(k)) return null
  const w = kindPlain(q.head || '')
  if (!/[一-龥]/.test(w)) return null
  const near = kindNear(a, b)
  if (near) return near
  if (kindSpecial().has(w)) return 'tora'
  const sa = readSegs(w, a), sb = readSegs(w, b)
  if (sa && sb && sa.some((g, n) => sb[n] && g.t !== sb[n].t)) return 'gin'
  return sa && sb ? 'mike' : null
}
function catCard(c) {
  const open = catOpen(c), on = buddy().id === c.id
  return `<button class="catcard${open ? '' : ' locked'}${on ? ' on' : ''}" ${open ? `data-act="setBuddy" data-id="${c.id}"` : 'disabled'} aria-label="${open ? `${c.name} 단짝으로` : `잠김 · ${catHint(c)}`}">
    <img src="${catImage(c)}" alt="" width="400" height="400">
    ${on ? '<span class="buddytag">단짝</span>' : ''}
    <b>${open ? c.name : '???'}</b><small>${open ? CAT_ROLE[c.id].label : catHint(c)}</small></button>`
}

// ───── 배지 ─────
// mark: 도장에 새길 한자 한 글자
const BADGES = [
  { id: 'first', mark: '始', name: '첫걸음', desc: '첫 학기 통과', ok: () => clearedCount() >= 1 },
  { id: 'perfect', mark: '満', name: '만점', desc: '한 칸 만점 받기', ok: () => Object.values(progress.stages).includes(3) },
  { id: 'combo10', mark: '連', name: '내리 열 문제', desc: '10문제 내리 정답', ok: () => (progress.bestCombo || 0) >= 10 },
  { id: 'streak3', mark: '五', name: '한 주 5일', desc: '한 주에 5일 공부하기', ok: () => completedStudyWeeks() >= 1 },
  { id: 'streak7', mark: '四', name: '네 주 목표', desc: '한 주 5일 목표를 네 번 채우기', ok: () => completedStudyWeeks() >= 4 },
  { id: 'kanji100', mark: '百', name: '한자 100자', desc: '한자 100자 보기', ok: () => progress.seenKanji.filter(c => KANJI[c]).length >= 100 },
  { id: 'kanji1000', mark: '千', name: '한자 1000자', desc: '한자 1000자 보기', ok: () => progress.seenKanji.filter(c => KANJI[c]).length >= 1000 },
  { id: 'star20', mark: '秀', name: '수 10개', desc: '성적 수 10번 받기', ok: () => gradeCount(3) >= 10 },
  { id: 'talk1', mark: '話', name: '첫 대화', desc: '회화 도장 1개', ok: () => Object.keys(progress.talkStamps || {}).length >= 1 },
  { id: 'talk10', mark: '旅', name: '여행 준비', desc: '회화 도장 10개', ok: () => Object.keys(progress.talkStamps || {}).length >= 10 },
  { id: 'talkall', mark: '達', name: '회화 달인', desc: '회화 도장 전부', ok: () => typeof TALK !== 'undefined' && Object.keys(progress.talkStamps || {}).length >= TALK.length },
  { id: 'ono50', mark: '音', name: '소리 수집가', desc: '의성어 50개 보기', ok: () => typeof seenCount === 'function' && seenCount('ono') >= 50 },
  { id: 'onoall', mark: '響', name: '의성어 도감 완성', desc: '의성어 전부 보기', ok: () => typeof ONO !== 'undefined' && seenCount('ono') >= ONO.length },
  { id: 'master30', mark: '極', name: '다 익힘 30', desc: '30개 다 익히기', ok: () => Object.values(progress.master || {}).filter(v => v === 3).length >= 30 },
  { id: 'chest7', mark: '花', name: '모범생', desc: '선생님 도장 7개', ok: () => (progress.chests || 0) >= 7 },
  { id: 'mockpass', mark: '合', name: '합격선 돌파', desc: '실력 체크 합격선', ok: () => Object.entries(progress.mock || {}).some(([l, s]) => s >= ({ N5: 80, N4: 90, N3: 95, N2: 90, N1: 100 })[l]) },
  { id: 'elem', mark: '小', name: '초등 졸업', desc: '초등학교 졸업 시험 통과', ok: () => progress.graduated.includes('elem') },
  { id: 'mid', mark: '中', name: '중학 졸업', desc: '중학교 졸업 시험 통과', ok: () => progress.graduated.includes('mid') },
  { id: 'high', mark: '高', name: '고등 졸업', desc: '고등학교 졸업 시험 통과', ok: () => progress.graduated.includes('high') },
  { id: 'allstars', mark: '輝', name: '전 과목 수', desc: '모든 칸에서 수 받기', ok: () => gradeCount(3) === STAGES.length },
]
function earnedBadges() { return BADGES.filter(b => progress.badges.includes(b.id)) }
// 새로 딴 배지를 기록하고 돌려준다
function checkBadges() {
  const fresh = BADGES.filter(b => !progress.badges.includes(b.id) && b.ok())
  for (const b of fresh) progress.badges.push(b.id)
  return fresh
}
function badgeHTML(b, on, isNew) {
  return `<div class="badge${on ? ' on' : ''}${isNew ? ' new' : ''}">
    <span class="bmark" lang="ja">${on ? b.mark : LOCK}</span>
    <b>${b.name}</b><small>${b.desc}</small></div>`
}

// 잠긴 화면: 무엇이 기다리는지 보여 주고 퀘스트로 보낸다
function lockedPanel(title, hint) {
  return `<div class="panel lockpanel">
    ${mascot('think')}
    <div><b>${LOCK}${title}</b><p>${hint}</p>
    <button class="btn pri" data-act="questContinue">수업 하러 가기</button></div></div>`
}

// "새로 열렸어요" + "새 상장" (퀴즈 결과 화면)
function rewardsHTML(qz) {
  const un = qz.unlocked || [], bs = qz.newBadges || []
  if (!un.length && !bs.length && !qz.newCat) return ''
  const c = qz.newCat
  return `<div class="rewards">
    ${c ? `<div class="newcat"><div class="eyebrow">새 친구가 생겼어요</div>
      <img src="${catImage(c)}" alt="${c.name}" width="400" height="400">
      <b>${c.name} <span lang="ja">${c.jp}</span></b><small>${c.kind}</small><p class="catsay">「${CAT_ROLE[c.id].say}」</p>
      ${buddy().id === c.id ? '<span class="buddytag">단짝</span>' : `<button class="btn" data-act="setBuddy" data-id="${c.id}">단짝으로 정하기</button>`}</div>` : ''}
    ${un.length ? `<div class="newopen"><div class="eyebrow">새로 열렸어요</div>
      <ul>${un.map((u, i) => `<li style="--d:${600 + i * 180}ms"><span class="ktag ${u.kind}">${{ stage: '학기', kanji: '한자', verb: '동사', grammar: '문법', cat: '친구' }[u.kind]}</span>${u.label}</li>`).join('')}</ul></div>` : ''}
    ${bs.length ? `<div class="newbadges"><div class="eyebrow">새 상장</div><div class="badges">${bs.map(b => badgeHTML(b, true, true)).join('')}</div></div>` : ''}
  </div>`
}
