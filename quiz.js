// 퀴즈: 10문제. 지난번에 틀린 문제가 먼저 나온다.
// 문제 모양 (두 종류 공통):
//   { key, head: 위에 보여줄 HTML, prompt: 질문, choices: [{ html, ok }], right: 맞혔을 때 한마디, wrong: 틀렸을 때 설명, review: 결과 화면 한 줄 }
const QUIZ_SIZE = 10

function shuffle(list) {
  const a = list.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function wordById(id) { return WORDS.find(w => w.id === id) }

const PRACTICE_REGISTER = { polite: '정중체', plain: '보통체' }
const PRACTICE_REASONS = {
  dictionaryMasu: 'ます 계열 어미는 정중체에서 쓰고, 붙이기 전에 동사 끝을 바꿔요.',
  stackedMasu: '보통체 과거나 부정으로 끝난 동사에 ます를 덧붙이지 않아요.',
  dictionaryPlain: '동사 끝을 보통체에 맞게 바꾼 뒤 た나 ない 계열 어미를 붙여요.',
  godanNegative: '1그룹은 끝을 あ단으로 바꿔 ない나 なかった를 붙여요.',
  aruNegative: 'ある의 보통체 부정은 ない, 과거 부정은 なかった예요.',
  ichidanNegative: '2그룹은 끝의 る를 빼고 ない나 なかった를 붙여요.',
  uNegative: '1그룹에서 う로 끝나면 あ 대신 わ로 바꿔 ない나 なかった를 붙여요.',
  godanPast: '1그룹의 보통체 과거는 동사 끝에 맞춰 った·いた·いだ·んだ·した로 바꿔요.',
  ikuPast: '行く의 보통체 과거는 行った(いった)예요.',
  iCopula: 'い형용사에는 だ나 だった를 붙이지 않고 형용사 끝을 바꿔요.',
  iEnding: 'い형용사는 과거나 부정을 만들 때 끝의 い를 빼고 해당 어미를 붙여요.',
  naAsI: 'な형용사에는 い형용사 어미를 붙이지 않아요. な형용사에 맞는 끝말을 붙여요.',
  naBeforeEnding: 'な형용사의 な는 명사를 꾸밀 때 붙여요. 문장을 끝낼 때는 だ나 です 계열 어미를 붙여요.',
}

function practiceFormLabel(word, form) {
  return word.type ? FORM_LABEL[form].replace('현재·미래', '현재') : FORM_LABEL[form]
}

function practiceMeaning(meaning) {
  return meaning.replace(/(^|,\s*)\(([^()]+)\)\s*/g, '$1$2 ').replace(/\s*\(([^()]+)\)/g, '·$1')
}

function practiceReason(word, error, register, form, right) {
  if (word.group === 3) {
    const answer = right.kanji === right.reading ? right.kanji : `${right.kanji}(${right.reading})`
    const label = form === 'negative' ? '부정' : practiceFormLabel(word, form)
    return `${word.kanji}의 ${PRACTICE_REGISTER[register]} ${label}은 ${answer}예요.`
  }
  const reason = PRACTICE_REASONS[error.type]
  if (error.type === 'iEnding' && isIiAdjective(word)) return `${reason} いい 계열은 よ에서 시작해요.`
  const godanNegative = word.group === 1 && (form === 'negative' || form === 'pastNegative')
    && (error.type === 'godanNegative' || error.type === 'dictionaryPlain')
  if (godanNegative && word.reading.endsWith('う')) return `${PRACTICE_REASONS.godanNegative} う는 わ로 바뀌어요.`
  if (godanNegative && word.reading.endsWith('る') && word.reading !== 'ある') return `${PRACTICE_REASONS.godanNegative} ${word.kanji}는 る로 끝나도 1그룹이에요.`
  return reason
}

function practiceAlternativeNegative(text) {
  return /(?:くありません(?:でした)?|(?:じゃ|では)(?:な(?:い|かった)です|ありません(?:でした)?)|ではな(?:い|かった))$/.test(text)
}

function practiceMistakes(word, form, register) {
  const errors = []
  const add = (type, stem, ending, ambiguity) => errors.push({ ...inflected(stem, ending), type, ambiguity })
  if (word.type === 'i') {
    const polite = register === 'polite'
    const ending = (polite ? ADJ_ENDINGS : PLAIN_ADJ_ENDINGS).i[form]
    if (form !== 'present') add('iEnding', word.ruby, ending)
    const copula = PLAIN_ADJ_ENDINGS.na[form]
    if (copula.startsWith('じゃ')) {
      add('iCopula', word.ruby, copula + (polite ? 'です' : ''), '확인하거나 되묻는 말로 읽힐 수 있어 제외')
    }
    // だです는 정중체 어미와 보통체 종결어미를 겹쳐 붙인 보기다.
    const positive = form === 'past' || form === 'pastNegative' ? ['だった', 'だ'] : ['だ', 'だった']
    for (const suffix of positive) add('iCopula', word.ruby, suffix + (polite ? 'です' : ''))
    if (!polite) add('iCopula', word.ruby, positive[0] + 'です')
  } else if (word.type === 'na') {
    const endings = (register === 'polite' ? ADJ_ENDINGS : PLAIN_ADJ_ENDINGS).i
    for (const other of [form, 'past', 'negative', 'pastNegative']) {
      add('naAsI', word.ruby, endings[other])
    }
    const copula = (register === 'polite' ? ADJ_ENDINGS : PLAIN_ADJ_ENDINGS).na
    for (const other of new Set([form, 'present', 'past'])) add('naBeforeEnding', word.ruby, 'な' + copula[other])
  } else {
    const last = word.reading.slice(-1)
    const stem = trimKana(word.ruby, 1)
    if (register === 'plain' && (form === 'negative' || form === 'pastNegative')) {
      const suffix = form === 'negative' ? 'ない' : 'なかった'
      if (last === 'う') add('uNegative', stem, 'あ' + suffix)
      if (word.group === 1) add(word.reading === 'ある' ? 'aruNegative' : 'godanNegative', stem, suffix)
      if (word.group === 2) add('ichidanNegative', stem, 'ら' + suffix)
      add('dictionaryPlain', word.ruby, suffix)
    }
    if (register === 'plain' && form === 'past') {
      if (word.group === 1) {
        const type = word.reading === 'いく' ? 'ikuPast' : 'godanPast'
        const correct = conjugate(word, form, register).ending
        const endings = word.reading === 'いく' ? ['いた', 'きた'] : [I_ROW[last] + 'た', 'った']
        for (const ending of new Set(endings)) {
          if (ending !== correct) add(type, stem, ending)
        }
      }
      const ambiguity = last === 'う' ? 'う동사 사전형에 た를 붙인 꼴은 방언 과거 표현과 겹칠 수 있어 제외' : undefined
      add('dictionaryPlain', word.ruby, 'た', ambiguity)
    }
    // 활용한 어간 대신 사전형을 남기는 실수. 우선 질문과 같은 칸의 어미를 쓴다.
    for (const other of new Set([form, ...FORMS])) {
      errors.push({ ...commonMistake(word, other), type: 'dictionaryMasu' })
    }
    for (const plain of ['past', 'negative']) {
      add('stackedMasu', conjugate(word, plain, 'plain').pairs, ENDINGS[form])
    }
  }
  return errors
}

// 검토에서 다른 낱말과 겹친 활용 연습 후보. 표기만 저장하고 사전은 검사용으로만 쓴다.
const PRACTICE_REJECTED_CHOICES = new Set([
  'あない', 'いらない', 'いらなかった', 'きれいかった', 'しないました', 'しないます', 'しないません',
  'しないませんでした', 'できらない', 'できらなかった', 'ないました', 'ないます', 'ないません', 'ないませんでした',
  'もらない', 'もらなかった', '上がない', '上手い', '上手いです', '上手かった', '上手かったです',
  '上手くない', '上手くないです', '上手くなかった', '上手くなかったです', '下手い', '下手いです', '下手かった',
  '下手かったです', '下手くない', '下手くないです', '下手くなかった', '下手くなかったです', '会ない', '住った',
  '倒った', '出った', '出るた', '分かない', '分かなかった', '勝つた', '勝つない',
  '勝つなかった', '勝つました', '勝つます', '勝つません', '勝つませんでした', '勝ない', '取ない',
  '叱ない', '叱なかった', '合ない', '吹くました', '吹くます', '吹ない', '呼った',
  '咲った', '咲ない', '回ない', '回なかった', '困ない', '困なかった', '図ない',
  '図なかった', '壊った', '壊ない', '壊なかった', '売らないました', '売らないます', '売らないません',
  '売らないませんでした', '変い', '好きくない', '好きくないです', '好きくなかった', '好きくなかったです', '守ない',
  '守なかった', '座ない', '座なかった', '引った', '引ない', '引なかった', '戦いた',
  '戦ない', '戦なかった', '払いた', '払ない', '払なかった', '抱った', '押った',
  '捨てらない', '捨てらなかった', '曲がない', '曲がなかった', '書くない', '書ない', '歌ない',
  '歌なかった', '止まない', '止まなかった', '沸かない', '沸かなかった', '泣くない', '泣くなかった',
  '洗ない', '洗なかった', '消すた', '消った', '消ない', '減らった', '満たない',
  '満たなかった', '滑ない', '滑なかった', '焦ない', '焦なかった', '焼った', '焼ない',
  '焼なかった', '特別い', '生きらない', '生きらなかった', '省った', '着きた', '着った',
  '磨った', '稼ない', '稼なかった', '立ない', '笑ない', '笑なかった', '終わない',
  '終わなかった', '続った', '置くない', '置った', '脱った', '行くた', '行くない',
  '行くなかった', '訳ない', '訳なかった', '話った', '読った', '買ない', '貸ない',
  '退った', '送ない', '選った', '選ない', '選なかった', '選ぶた', '閉めらない',
  '閉めらなかった', '開きた', '開くた', '開ない', '降ない', '隠った', '隠ない',
  '青いだ', '飛ない',
])

function practiceReading(text) {
  return text.normalize('NFKC').replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60))
}

function practiceLexicon() {
  const spelling = new Map()
  const reading = new Map()
  function add(kanji, kana, source) {
    const entry = { kanji, kana, source }
    if (kanji) spelling.set(kanji.normalize('NFKC'), entry)
    if (kana) reading.set(practiceReading(kana), entry)
  }
  for (const word of [...WORDS, ...ADJECTIVES, ...NOUNS]) add(word.kanji, word.reading, word.meaning)
  for (const card of Object.values(KANJI)) {
    for (const [kanji, kana, meaning] of card.examples) add(kanji, kana, meaning)
    for (const kana of card.kun) add('', kana.replace(/[()]/g, ''), '한자 훈독')
  }
  for (const [kanji, kana, meaning] of Object.values(HIGH_KANJI).flat()) add(kanji, kana, meaning)
  for (const { w, r, m } of NUMBERS) add(w, r, m)
  for (const word of ONO) add(word.word, word.word, word.meaning || '의성어·의태어')
  for (const word of [...WORDS, ...ADJECTIVES]) {
    for (const register of Object.keys(PRACTICE_REGISTER)) {
      for (const form of FORMS) {
        const result = (word.type ? adjForm : conjugate)(word, form, register)
        add(result.kanji, result.reading, `${word.kanji}의 ${PRACTICE_REGISTER[register]} ${practiceFormLabel(word, form)}`)
      }
    }
  }
  // 같은 표기·읽기의 다른 낱말, 약어 또는 별도 동사의 활용도 제외한다.
  add('切ない', 'せつない', '애절하다')
  add('切なかった', 'せつなかった', '切ない의 과거')
  add('行ない', 'おこない', '행동·행실')
  add('要さない', 'ようさない', '要す의 부정')
  add('要さなかった', 'ようさなかった', '要す의 과거 부정')
  return { spelling, reading }
}

function conjugationPracticePool({ verbs = WORDS.filter(word => opened('verb', verbLevel(word))), onExcluded } = {}) {
  const lexicon = practiceLexicon()
  const questions = []
  for (const word of [...verbs, ...ADJECTIVES]) {
    const formOf = word.type ? adjForm : conjugate
    const kind = word.type ? 'adjective' : 'verb'
    for (const register of Object.keys(PRACTICE_REGISTER)) {
      for (const [index, form] of FORMS.entries()) {
        const right = formOf(word, form, register)
        let other = FORMS[index % 2 === 0 ? index + 1 : index - 1]
        let contrast = formOf(word, other, register)
        if (practiceAlternativeNegative(contrast.kanji)) {
          onExcluded?.({ word, kind, register, form, error: contrast, reason: '맞는 부정 표현과 끝이 겹쳐 다른 칸 보기에서 제외' })
          other = FORMS[index - 2] // 정중체 な형용사의 부정형은 보기에서 빼고, 같은 시점의 긍정을 보여 준다.
          contrast = formOf(word, other, register)
        }
        const mistakes = []
        const seenSpelling = new Set([right.kanji, contrast.kanji])
        const seenReading = new Set([practiceReading(right.reading), practiceReading(contrast.reading)])
        for (const error of practiceMistakes(word, form, register)) {
          const kana = practiceReading(error.reading)
          if (seenSpelling.has(error.kanji) || seenReading.has(kana)) continue
          seenSpelling.add(error.kanji)
          seenReading.add(kana)
          const match = lexicon.spelling.get(error.kanji.normalize('NFKC')) || lexicon.reading.get(kana)
          const reason = error.ambiguity || (practiceAlternativeNegative(error.kanji) ? '맞는 부정 표현과 끝이 겹쳐 제외' : '')
            || (match ? `${match.kanji || match.kana}(${match.kana})와 표기 또는 읽기가 겹침 · ${match.source}` : '')
            || (PRACTICE_REJECTED_CHOICES.has(error.kanji) ? '검토에서 다른 낱말이나 그 활용과 겹쳐 제외' : '')
          if (reason) onExcluded?.({ word, kind, register, form, error, reason })
          else mistakes.push({ ...error, ok: false, reason: practiceReason(word, error, register, form, right) })
        }
        if (mistakes.length < 2 || right.kanji === contrast.kanji || right.reading === contrast.reading) {
          onExcluded?.({ word, kind, register, form, reason: '서로 다른 보기 네 개를 만들 수 없어 이 칸은 출제하지 않음' })
          continue
        }
        const label = practiceFormLabel(word, form), meaning = practiceMeaning(word.meaning)
        questions.push({
          key: `practice:${kind}:${word.id}:${register}:${form}`, kind, word, register, form,
          label, meaning, prompt: `${word.kanji}(${meaning}) · ${PRACTICE_REGISTER[register]} · ${label}`,
          choices: shuffle([
            { ...right, ok: true },
            { ...contrast, ok: false, type: 'otherForm', reason: `이 보기는 ${practiceFormLabel(word, other)} 칸에 들어가요.` },
            ...mistakes.slice(0, 2),
          ]),
        })
      }
    }
  }
  return questions
}

const KARA_REASONS = {
  verbDa: '동사에는 だ를 붙이지 않고 보통체 뒤에 바로 から를 이어요.',
  verbPast: '사전형에 た를 덧붙이지 않아요. 동사 끝을 바꿔 보통체 과거를 만들어요.',
  godanPast: '이 1그룹 동사의 보통체 과거는 끝이 った로 바뀌어요.',
  kPast: '歩く의 보통체 과거는 歩いた(あるいた)예요.',
  ikuPast: '行く의 보통체 과거는 行った(いった)예요. 오늘 할 일을 말하는 이 문장에는 사전형 行く가 들어가요.',
  ikuKatta: '동사에는 かった를 붙이지 않아요. 오늘 할 일을 말하니 사전형 行く를 써요.',
  verbNegative: '동사의 부정형은 사전형에 ない를 그대로 붙여 만들지 않아요.',
  godanNegative: '이 1그룹 동사는 끝의 る를 ら로 바꾼 뒤 ない를 붙여요.',
  negativeAsAdj: '동사의 부정에는 い형용사 어미 くない를 쓰지 않아요.',
  ichidanPast: '이 2그룹 동사의 과거는 끝의 る를 빼고 た를 붙여요.',
  ichidanNegativePast: '이 2그룹 동사의 과거 부정은 끝의 る를 빼고 なかった를 붙여요.',
  negativePast: 'ない의 과거는 끝의 い를 빼고 かった를 붙인 なかった예요.',
  iDa: 'い형용사는 だ 없이 보통체 뒤에 바로 から를 이어요.',
  iPast: 'い형용사의 과거는 끝의 い를 빼고 かった를 붙여요.',
  iPastCopula: 'い형용사에는 だった를 쓰지 않고, 끝의 い를 빼고 かった를 붙여요.',
  iNegative: 'い형용사의 부정은 끝의 い를 빼고 くない를 붙여요.',
  iNegativeCopula: 'い형용사의 부정은 じゃない 대신 くない로 만들어요.',
  iiChange: 'いい를 바꿀 때는 よ에서 시작해요. 이 문장은 현재 긍정이므로 いい를 써요.',
  naBefore: 'な형용사에서 な는 명사 앞에 쓰고, 이유를 말할 때는 だから로 이어요.',
  naAsI: 'な형용사에는 い형용사 어미를 붙이지 않아요. 이 문장은 だから로 이어요.',
  extraDa: '이유를 말하는 だから에는 だ를 한 번만 써요.',
  nounNa: '명사로 이유를 말할 때는 な가 아니라 だ를 붙여 だから로 이어요.',
  nounNi: '명사로 이유를 말할 때는 に 없이 だから로 이어요.',
}

// 문장, 정답, 한국어 뜻, [오답, 이유] 세 쌍. ＿ 바로 뒤에 から가 이미 있다.
const KARA_PRACTICE = [
  ['もうすぐ{雨|あめ}が＿から、{傘|かさ}を{持|も}って{行|い}きます。', '{降|ふ}る', '곧 비가 올 테니 우산을 가져갑니다.', [
    ['{降|ふ}りくない', 'negativeAsAdj'], ['{降|ふ}るた', 'verbPast'], ['{降|ふ}るない', 'verbNegative'],
  ]],
  ['{今日|きょう}は{図書館|としょかん}に＿から、{本|ほん}を{返|かえ}せます。', '{行|い}く', '오늘은 도서관에 가니까 책을 반납할 수 있습니다.', [
    ['{行|い}くだ', 'verbDa'], ['{行|い}くった', 'ikuPast'], ['{行|い}くかった', 'ikuKatta'],
  ]],
  ['{宿題|しゅくだい}がもう＿から、{少|すこ}し{休|やす}みます。', '{終|お}わった', '숙제가 이미 끝났으니까 잠깐 쉽니다.', [
    ['{終|お}わりた', 'godanPast'], ['{終|お}わるた', 'verbPast'], ['{終|お}わらた', 'godanPast'],
  ]],
  ['{昨日|きのう}はたくさん＿から、{今日|きょう}は{足|あし}が{痛|いた}いです。', '{歩|ある}いた', '어제 많이 걸었으니까 오늘은 다리가 아픕니다.', [
    ['{歩|ある}きた', 'kPast'], ['{歩|ある}くた', 'verbPast'], ['{歩|ある}くった', 'kPast'],
  ]],
  ['このバスは{学校|がっこう}の{前|まえ}に＿から、{次|つぎ}のバスに{乗|の}ります。', '{止|と}まらない', '이 버스는 학교 앞에 서지 않으니까 다음 버스를 탑니다.', [
    ['{止|と}まるない', 'verbNegative'], ['{止|と}まりない', 'godanNegative'], ['{止|と}まらくない', 'negativeAsAdj'],
  ]],
  ['この{漢字|かんじ}の{読|よ}み{方|かた}が＿から、{先生|せんせい}に{聞|き}きます。', '{分|わ}からない', '이 한자를 어떻게 읽는지 모르니까 선생님께 물어봅니다.', [
    ['{分|わ}かるない', 'verbNegative'], ['{分|わ}かりない', 'godanNegative'], ['{分|わ}からくない', 'negativeAsAdj'],
  ]],
  ['{今朝|けさ}は{朝|あさ}ご{飯|はん}を＿から、おなかがすいています。', '{食|た}べなかった', '오늘 아침에 밥을 먹지 않았으니까 배가 고픕니다.', [
    ['{食|た}べるなかった', 'ichidanNegativePast'], ['{食|た}べらなかった', 'ichidanNegativePast'], ['{食|た}べないかった', 'negativePast'],
  ]],
  ['{昨日|きのう}はノートを{家|いえ}に＿から、{今日|きょう}はかばんに{入|い}れました。', '{忘|わす}れた', '어제 공책을 집에 두고 왔으니까 오늘은 가방에 넣었습니다.', [
    ['{忘|わす}れるた', 'verbPast'], ['{忘|わす}れった', 'ichidanPast'], ['{忘|わす}れらた', 'ichidanPast'],
  ]],
  ['{今日|きょう}は{外|そと}が＿から、{家|いえ}で{勉強|べんきょう}します。', '{寒|さむ}い', '오늘은 밖이 추우니까 집에서 공부합니다.', [
    ['{寒|さむ}いだ', 'iDa'], ['{寒|さむ}いかった', 'iPast'], ['{寒|さむ}いくない', 'iNegative'],
  ]],
  ['このスープは＿から、{子|こ}どもでもすぐ{飲|の}めます。', '{熱|あつ}くない', '이 수프는 뜨겁지 않으니까 아이도 바로 마실 수 있습니다.', [
    ['{熱|あつ}いくない', 'iNegative'], ['{熱|あつ}くじゃない', 'iNegativeCopula'], ['{熱|あつ}くないだ', 'iDa'],
  ]],
  ['{昨日|きのう}の{練習|れんしゅう}は＿から、{家|いえ}でもう{一度|いちど}{復習|ふくしゅう}しました。', '{難|むずか}しかった', '어제 연습은 어려웠으니까 집에서 한 번 더 복습했습니다.', [
    ['{難|むずか}しいかった', 'iPast'], ['{難|むずか}しだった', 'iPastCopula'], ['{難|むずか}しくた', 'iPast'],
  ]],
  ['{今日|きょう}は{天気|てんき}が＿から、{公園|こうえん}を{散歩|さんぽ}します。', 'いい', '오늘은 날씨가 좋으니까 공원을 산책합니다.', [
    ['いいだ', 'iDa'], ['いいかった', 'iiChange'], ['いいくて', 'iiChange'],
  ]],
  ['この{部屋|へや}は＿から、{本|ほん}を{読|よ}むのにいいです。', '{静|しず}かだ', '이 방은 조용하니까 책 읽기에 좋습니다.', [
    ['{静|しず}かな', 'naBefore'], ['{静|しず}かくて', 'naAsI'], ['{静|しず}かだだ', 'extraDa'],
  ]],
  ['{明日|あした}の{午後|ごご}は＿から、{一緒|いっしょ}に{勉強|べんきょう}できます。', 'ひまだ', '내일 오후에는 시간이 있으니까 같이 공부할 수 있습니다.', [
    ['ひまな', 'naBefore'], ['ひまくて', 'naAsI'], ['ひまだだ', 'extraDa'],
  ]],
  ['この{道|みち}は{夜|よる}になると＿から、{明|あか}るい{道|みち}を{通|とお}ります。', '{危険|きけん}だ', '이 길은 밤이 되면 위험하니까 밝은 길로 다닙니다.', [
    ['{危険|きけん}な', 'naBefore'], ['{危険|きけん}くて', 'naAsI'], ['{危険|きけん}だだ', 'extraDa'],
  ]],
  ['この{説明|せつめい}は＿から、みんなで{確認|かくにん}しましょう。', '{大切|たいせつ}だ', '이 설명은 중요하니까 다 같이 확인합시다.', [
    ['{大切|たいせつ}な', 'naBefore'], ['{大切|たいせつ}くて', 'naAsI'], ['{大切|たいせつ}だだ', 'extraDa'],
  ]],
  ['{私|わたし}は{今週|こんしゅう}の＿から、{黒板|こくばん}を{消|け}します。', '{当番|とうばん}だ', '저는 이번 주 당번이니까 칠판을 지웁니다.', [
    ['{当番|とうばん}な', 'nounNa'], ['{当番|とうばん}にだ', 'nounNi'], ['{当番|とうばん}だだ', 'extraDa'],
  ]],
  ['{明日|あした}は{学校|がっこう}が＿から、{家|いえ}で{本|ほん}を{読|よ}みます。', '{休|やす}みだ', '내일은 학교가 쉬는 날이니까 집에서 책을 읽습니다.', [
    ['{休|やす}みな', 'nounNa'], ['{休|やす}みにだ', 'nounNi'], ['{休|やす}みだだ', 'extraDa'],
  ]],
  ['{今日|きょう}は{妹|いもうと}の＿から、{家|いえ}でケーキを{食|た}べます。', '{誕生日|たんじょうび}だ', '오늘은 여동생 생일이니까 집에서 케이크를 먹습니다.', [
    ['{誕生日|たんじょうび}な', 'nounNa'], ['{誕生日|たんじょうび}にだ', 'nounNi'], ['{誕生日|たんじょうび}だだ', 'extraDa'],
  ]],
  ['{田中|たなか}さんは＿から、{本|ほん}の{整理|せいり}を{手伝|てつだ}います。', '{図書委員|としょいいん}だ', '다나카 씨는 도서위원이니까 책 정리를 돕습니다.', [
    ['{図書委員|としょいいん}な', 'nounNa'], ['{図書委員|としょいいん}にだ', 'nounNi'], ['{図書委員|としょいいん}だだ', 'extraDa'],
  ]],
]

function karaPracticeQuestions() {
  return shuffle(KARA_PRACTICE.map(([sentence, answer, meaning, wrong]) => ({
    sentence, meaning,
    choices: shuffle([{ text: answer, ok: true }, ...wrong.map(([text, type]) => ({ text, ok: false, reason: KARA_REASONS[type] }))]),
  })))
}

// 레벨링(level.js)이 있으면 잠긴 내용은 '전체' 퀴즈에서 뺀다
function opened(kind, key) { return typeof isOpen !== 'function' || isOpen(kind, key) }

// 틀린 문제 먼저, 나머지는 무작위로 채운다
function pickKeys(wrongKeys, allKeys) {
  const valid = new Set(allKeys)
  const keys = shuffle(wrongKeys.filter(k => valid.has(k))).slice(0, QUIZ_SIZE)
  // 최근에 푼 문제는 뒤로 미룬다 (학년이 바뀌어도 같은 문제가 또 나오지 않게)
  const recent = typeof recentKeys === 'function' ? recentKeys() : new Set()
  const mixed = shuffle(allKeys)
  for (const k of [...mixed.filter(k => !recent.has(k)), ...mixed.filter(k => recent.has(k))]) {
    if (keys.length >= QUIZ_SIZE) break
    if (!keys.includes(k)) keys.push(k)
  }
  return shuffle(keys)
}

// ───── 동사 변화 퀴즈 ─────
// 오답은 모두 실제로 쓰는 꼴만: 다른 시제·부정, 가능(~할 수 있다), 사역(~하게 하다), 희망(~하고 싶다)
// 자연 현상·상태처럼 마음대로 할 수 없는 동사는 가능·사역이 어색해서 시제·부정 네 꼴로만 낸다
const NO_WILL = new Set(('kuru wakaru aru iru naru dekiru hajimaru owaru shiru mieru kikoeru kureru tomaru aku todoku umareru shinu chigau au_2 kawaru ochiru okureru komaru tsukareru hareru furu fuku saku naru_2 '
  + 'fueru kowareru wareru nareru taoreru moeru hieru nureru tariru kanjiru machigaeru awateru akogareru kimaru tsuzuku heru naoru atsumaru katazuku okoru okoru_2 niau suberu nokoru mayou korobu odoroku nayamu kanashimu yorokobu '
  + 'shippai chikoku kinchou nyuuin anshin kandou shinpai goukaku sotsugyou seikou keiken yureru tomadou katayoru otoru kotonaru itaru sokonau kuzureru midareru sugureru ochiiru kutsugaeru kagiru yomigaeru aseru heru_2 katamuku tomonau semaru yousuru eikyousuru haneisuru osoreru otozureru oyobosu kenensuru wasureru ushinau otosu makeru hanareru').split(' '))
const E_ROW = { う: 'え', く: 'け', ぐ: 'げ', す: 'せ', つ: 'て', ぬ: 'ね', ぶ: 'べ', む: 'め', る: 'れ' }
// kind: can 가능 · make 사역 · want 희망
function verbVariant(word, kind, form) {
  const pairs = word.ruby.map(p => p.slice()), last = pairs[pairs.length - 1]
  if (kind === 'want') {
    const end = { present: 'たいです', past: 'たかったです', negative: 'たくないです', pastNegative: 'たくなかったです' }[form]
    const out = [...masuStem(word), [end, '']]
    return { pairs: out, ...pairsToText(out) }
  }
  if (word.group === 3) last[0] = last[0].slice(0, -2) + (kind === 'can' ? 'でき' : 'させ')
  else if (word.group === 2) last[0] = last[0].slice(0, -1) + (kind === 'can' ? 'られ' : 'させ')
  else { const e = last[0].slice(-1); last[0] = last[0].slice(0, -1) + (kind === 'can' ? E_ROW[e] : A_ROW[e] + 'せ') }
  const out = [...pairs, [ENDINGS[form], '']]
  return { pairs: out, ...pairsToText(out) }
}
function verbChoices(word, form) {
  const answer = conjugate(word, form), rest = FORMS.filter(f => f !== form)
  if (NO_WILL.has(word.id) || (word.group === 3 && !word.reading.endsWith('する'))) return { answer, others: shuffle(rest).slice(0, 3).map(f => conjugate(word, f)), note: '' }
  const can = verbVariant(word, 'can', form)
  // 開く의 가능형 開ける처럼 다른 동사와 글자가 같아지면 가능형은 쓰지 않는다
  const base = can.kanji.slice(0, -ENDINGS[form].length) + 'る'
  const pick = WORDS.some(w => w.kanji === base) ? ['make', 'want'] : ['can', Math.random() < 0.5 ? 'make' : 'want']
  // 시제만 다르거나 부정만 다른 꼴 하나
  const flip = { present: ['past', 'negative'], past: ['present', 'pastNegative'], negative: ['present', 'pastNegative'], pastNegative: ['past', 'negative'] }[form]
  const vs = pick.map(k => [k, verbVariant(word, k, form)])
  const KO = { can: '~할 수 있다', make: '~하게 하다', want: '~하고 싶다' }
  return { answer, others: [conjugate(word, flip[Math.random() < 0.5 ? 0 : 1]), ...vs.map(v => v[1])], note: vs.map(([k, v]) => `${v.kanji}: ${KO[k]}의 꼴`).join(' · ') }
}
// ───── 새 동사 문제 (열쇠 "kaku:te") ─────
// te·ta 음편 · pot·pas·cau 가능·수동·사역 · read 읽기(중·고등) · "vp_tomaru:i|t" 자동사/타동사 짝
// 예전 열쇠("kaku:past")는 쪽지 시험에 남아 있을 때만 쓴다
// 수동(~당하다)으로 묻기 어색한 자동사
const INTRANS = new Set('行く 帰る 泳ぐ 歩く 走る 座る 住む 遊ぶ 着く 通う 立つ 休む 死ぬ 泣く 働く 登る 乗る 急ぐ 頑張る 踊る 勝つ 戦う 回る 会う 転ぶ 怒る 渡る 通る 曲がる 戻る 上がる 飛ぶ 動く 並ぶ 引っ越す 謝る 入る 笑う'.split(' '))
const TE_BAD = { う: ['いて', 'んで', 'いで'], つ: ['ちて', 'いて', 'んで'], る: ['いて', 'んで', 'て'], む: ['って', 'みて', 'いで'], ぶ: ['って', 'いて', 'びて'], ぬ: ['って', 'いて', 'にて'], く: ['って', 'きて', 'んで'], ぐ: ['いて', 'って', 'んで'], す: ['って', 'いて', 'しって'] }
const TE_RULE = { う: 'う·つ·る → って', つ: 'う·つ·る → って', る: 'う·つ·る → って', む: 'む·ぶ·ぬ → んで', ぶ: 'む·ぶ·ぬ → んで', ぬ: 'む·ぶ·ぬ → んで', く: 'く → いて', ぐ: 'ぐ → いで (탁음)', す: 'す → して' }
const VERB_KIND = { pot: ['~할 수 있다 (가능)', w => E_ROW[w] ], pas: ['~되다·~당하다 (수동)', w => A_ROW[w] + 'れ'], cau: ['~하게 하다 (사역)', w => A_ROW[w] + 'せ'], cp: ['시켜서 억지로 ~하다 (사역수동)', w => A_ROW[w] + 'せられ'] }
const pairById = id => (typeof VERB_PAIRS === 'undefined' ? [] : VERB_PAIRS).find(p => p[0] === id)
function makeVerbNew(key) {
  const [id, form] = key.split(':')
  if (id.startsWith('vp_')) {
    const [, n, vi, vt, koI, koT] = pairById(id.slice(3)), self = form === 'i'
    const s = (p, v) => furi(`${n}${p}${v}`), ok = self ? s('が', vi) : s('を', vt), ko = self ? koI : koT
    const why = '스스로 그렇게 되면 が + 자동사, 누가 그렇게 하면 を + 타동사'
    return { key, head: `<div class="gq ko">${ko}</div>`, prompt: '일본어로는', right: why,
      choices: shuffle([s('が', vi), s('を', vt), s('を', vi), s('が', vt)].map(html => ({ html, ok: html === ok }))),
      wrong: `<span lang="ja">${ok}</span> = ${ko} · ${why}`, review: `<span class="jp" lang="ja">${ok}</span><span class="dim">${ko}</span>` }
  }
  const w = wordById(id), end = w.reading.slice(-1)
  const tail = t => [...w.ruby.map(p => p.slice()).map((p, i, l) => i === l.length - 1 ? [p[0].slice(0, -1), p[1]] : p).filter(p => p[0]), [t, '']]
  const html = t => rubyHTML(tail(t))
  if (form === 'read') return { key, head: wordCells(w.kanji), prompt: `읽는 법은 <span class="dim">· ${w.meaning}</span>`,
    choices: readChoices(w.kanji, w.reading, [WORDS.filter(x => verbLevel(x) === verbLevel(w)).map(x => [x.kanji, x.reading]), Object.values(KANJI).flatMap(k => k.examples)]),
    right: `${w.kanji} = ${w.meaning}`, wrong: `${w.kanji} = ${w.reading} (${w.meaning})`,
    review: `<span class="jp" lang="ja">${rubyHTML(w.ruby)}</span><span class="dim">${w.meaning}</span>` }
  if (form === 'te' || form === 'ta') {
    const go = w.kanji === '行く', ok = go ? 'って' : TE_ENDS[end], to = t => form === 'te' ? t : taFromTe(t)
    // 다른 동사의 실제 꼴(頼って·探って)이 되는 것은 다른 틀린 꼴로 바꾼다
    const stem = w.kanji.slice(0, -1), real = new Set(WORDS.map(x => x.group === 1 && x.kanji !== w.kanji ? x.kanji.slice(0, -1) + TE_ENDS[x.kanji.slice(-1)] : x.group === 2 ? x.kanji.slice(0, -1) + 'て' : '')), cand = go ? ['いて', 'きて', 'んで'] : [...TE_BAD[end], 'いて', 'んで', 'いで', 'して']
    const REAL_TE = ['頼って', '探って', '返って', '鳴いて', '笑んで']
    const bad = [...new Set(cand)].filter(x => x !== ok && !real.has(stem + x) && !REAL_TE.includes(stem + x)).slice(0, 3)
    const rule = go ? '行く만 예외로 って' : `1그룹 ${TE_RULE[end]}`
    return { key, head: masuRow(w.ruby, { size: 'sm' }), prompt: `${form === 'te' ? 'て형(~하고, ~해서)' : 'た형(~했다)'}은 <span class="dim">· ${w.meaning}</span>`,
      choices: shuffle([ok, ...bad].map(t => ({ html: html(to(t)), ok: t === ok }))),
      right: rule, wrong: `<span lang="ja">${html(to(ok))}</span> · ${rule}`, review: `<span class="jp" lang="ja">${html(to(ok))}</span><span class="dim">${w.meaning}</span>` }
  }
  // 가능형만 짧아서 드러나지 않게, 가능 문제에는 ます형과 れ를 잘못 끼운 꼴을 섞는다
  // 틀린 꼴: re 書けれます · cre 書かせれます · rev 書かれさせます · sa 書かさせられます · csa 書かさせます · ki 書きられます
  const A = A_ROW[end], E = E_ROW[end], su = end === 'す'
  const BAD = { re: [E + 'れ', '가능형에는 れ를 더 넣지 않아요'], cre: [A + 'せれ', '사역수동은 せられ예요'], rev: [A + 'れさせ', '사역(せ) 뒤에 수동(られ)이 와요'], sa: [A + (su ? 'せれら' : 'させられ'), su ? '순서가 せられ예요' : '1그룹 사역에는 さ를 더 넣지 않아요'], cs2: su ? [E + 'れ', '사역의 さ와 ら가 모두 빠졌어요'] : [A + 'させれ', 'さ를 더 넣고 ら를 뺐어요'], cs1: su ? [E + 'られ', '사역의 さ가 빠졌어요'] : [A + 'させられ', '1그룹 사역에는 さ를 더 넣지 않아요'], csa: [A + (su ? 'れせ' : 'させ'), '1그룹 사역은 あ단 + せ예요'], ki: [I_ROW[end] + 'られ', '2그룹처럼 만든 꼴이에요'] }
  const SET = { pot: ['pot', 're', 'ki', 'cau'], pas: ['pas', 'cau', 'pot', 'csa'], cau: ['cau', 'csa', 'pas', 'rev'], cp: ['cp', 'cre', 'cs1', 'cs2'] }[form]
  const all = SET.map(k => ({ k, html: html((BAD[k] ? BAD[k][0] : VERB_KIND[k][1](end)) + 'ます') })), me = all.find(x => x.k === form)
  return { key, head: masuRow(w.ruby, { size: 'sm' }), prompt: `${VERB_KIND[form][0]} 꼴은 <span class="dim">· ${w.meaning}</span>`,
    choices: shuffle(all.map(x => ({ html: x.html, ok: x === me, why: x === me ? '' : BAD[x.k] ? BAD[x.k][1] : `고른 것은 ${VERB_KIND[x.k][0]}` }))),
    right: VERB_KIND[form][0], wrong: `<span lang="ja">${me.html}</span> = ${VERB_KIND[form][0]}`,
    review: `<span class="jp" lang="ja">${me.html}</span><span class="dim">${VERB_KIND[form][0]}</span>` }
}
function makeVerbQuestion(key) {
  const [id, form] = key.split(':')
  if (!FORMS.includes(form)) return makeVerbNew(key)
  const word = wordById(id)
  // 현재 긍정이면 절반은 "먹을 겁니다"(미래)로 묻는다
  const future = form === 'present' && Math.random() < 0.5
  const prompt = future ? word.fut : word.ko[FORMS.indexOf(form)]

  const { answer, others, note } = verbChoices(word, form)
  const choices = [answer, ...others].map(c => ({ html: rubyHTML(c.pairs), ok: c === answer }))
  const futureTip = future ? '미래(“~할 겁니다”)도 ます형을 그대로 써요' : ''
  return {
    key,
    head: masuRow(word.ruby, { size: 'sm' }),
    prompt: `“${prompt}”는`,
    choices: shuffle(choices),
    right: futureTip,
    wrong: [note || ruleText(word, form).replace(/\.$/, ''), note ? '' : futureTip].filter(Boolean).join(' · '),
    review: `<span class="jp" lang="ja">${rubyHTML(answer.pairs)}</span><span class="dim">${prompt}</span>`,
  }
}

// 동사 수준: elem 초등, mid 중학, high 고등
const VERB_LEVELS = { elem: '초등', mid: '중학', high: '고등' }
function verbLevel(w) { return w.level || 'elem' }
function verbKeys(level, verbAll) {
  const use = lv => level === 'all' ? opened('verb', lv) : lv === level
  const kinds = w => {
    const lv = verbLevel(w), out = []
    if (lv !== 'elem') out.push('read')
    if (lv === 'elem' && w.group === 1 && /[\u4e00-\u9fff]/.test(w.kanji)) out.push('te', 'ta')
    // 開く의 가능형 開ける처럼 다른 동사와 글자가 같아지면 빼고, 마음대로 할 수 없는 동사도 뺀다
    if (lv !== 'high' && w.group === 1 && !NO_WILL.has(w.id) && !WORDS.some(x => x.kanji === w.kanji.slice(0, -1) + E_ROW[w.kanji.slice(-1)] + 'る')) out.push('pot', 'cau', 'cp', ...(INTRANS.has(w.kanji) ? [] : ['pas']))
    return out.map(f => `${w.id}:${f}`)
  }
  const pairs = (typeof VERB_PAIRS === 'undefined' ? [] : VERB_PAIRS).filter(p => use(p[6])).flatMap(p => [`vp_${p[0]}:i`, `vp_${p[0]}:t`])
  // 갈래마다 고르게 나오도록, 많은 갈래에서는 덜어 낸다
  const all = WORDS.filter(w => use(verbLevel(w))).flatMap(kinds), by = {}
  for (const k of [...all, ...pairs]) { const f = k.startsWith('vp_') ? 'pair' : /:t[ea]$/.test(k) ? 'te' : k.endsWith(':read') ? 'read' : 'kind'; (by[f] = by[f] || []).push(k) }
  return verbAll ? Object.values(by).flat() : (n => Object.values(by).flatMap(l => shuffle(l).slice(0, n)))(Math.max(40, Math.min(...Object.values(by).map(l => l.length))))
}
function buildVerbQuiz(wrongKeys, level = 'all') {
  return pickKeys(wrongKeys, verbKeys(level)).map(makeVerbQuestion)
}

// ───── 퀘스트: 초등학교 → 중학교 → 고등학교 ─────
// 스테이지마다 10문제를 여러 종류에서 섞어 낸다. part: { t: 'kanji'|'verb'|'grammar', n, ... }
const SCHOOLS = [
  { id: 'elem', name: '초등학교', mark: '小', color: 'pink', reward: '졸업장 · 중학 한자 1110자 · 중학 동사 · N4 문법',
    stages: [
      { id: 'e1', name: '1학년', parts: [{ t: 'kanji', grades: [1], n: 5 }, { t: 'num', groups: ['tsu', 'nin'], n: 2 }, { t: 'verb', level: 'elem', n: 1 }, { t: 'grammar', levels: ['N5'], n: 2 }] },
      { id: 'e2', name: '2학년', parts: [{ t: 'kanji', grades: [2], n: 4 }, { t: 'num', groups: ['ka'], n: 2 }, { t: 'verb', level: 'elem', n: 2 }, { t: 'grammar', levels: ['N5'], n: 2 }] },
      { id: 'e3', name: '3학년', parts: [{ t: 'kanji', grades: [3], n: 4 }, { t: 'num', groups: ['gatsu', 'ji'], n: 2 }, { t: 'verb', level: 'elem', n: 2 }, { t: 'grammar', levels: ['N5'], n: 2 }] },
      { id: 'e4', name: '4학년', parts: [{ t: 'kanji', grades: [4], n: 3 }, { t: 'num', groups: ['hon', 'hiki'], n: 2 }, { t: 'verb', level: 'elem', n: 2 }, { t: 'grammar', levels: ['N5'], n: 3 }] },
      { id: 'e5', name: '5학년', parts: [{ t: 'kanji', grades: [5], n: 3 }, { t: 'num', groups: ['kai', 'big'], n: 2 }, { t: 'verb', level: 'elem', n: 2 }, { t: 'grammar', levels: ['N4'], n: 3 }] },
      { id: 'e6', name: '6학년', parts: [{ t: 'kanji', grades: [6], n: 3 }, { t: 'num', groups: ['etc', 'ka', 'hon'], n: 2 }, { t: 'verb', level: 'elem', n: 2 }, { t: 'grammar', levels: ['N4'], n: 3 }] },
      { id: 'ef', name: '졸업 시험', boss: true, parts: [{ t: 'kanji', grades: [1, 2, 3, 4, 5, 6], n: 7 }, { t: 'num', groups: 'all', n: 4 }, { t: 'verb', level: 'elem', n: 3 }, { t: 'grammar', levels: ['N5', 'N4'], n: 6 }] },
    ] },
  { id: 'mid', name: '중학교', mark: '中', color: 'sky', reward: '졸업장 · 고등 한자 · 고등 동사 · N2 문법',
    stages: [
      { id: 'm1', name: '1학년', parts: [{ t: 'kanji', grades: [7], n: 4 }, { t: 'verb', level: 'mid', n: 3 }, { t: 'grammar', levels: ['N4'], n: 3 }] },
      { id: 'm2', name: '2학년', parts: [{ t: 'kanji', grades: [8], n: 4 }, { t: 'verb', level: 'mid', n: 3 }, { t: 'grammar', levels: ['N4', 'N3'], n: 3 }] },
      { id: 'm3', name: '3학년', parts: [{ t: 'kanji', grades: [9], n: 4 }, { t: 'verb', level: 'mid', n: 3 }, { t: 'grammar', levels: ['N3'], n: 3 }] },
      { id: 'mf', name: '졸업 시험', boss: true, parts: [{ t: 'kanji', grades: [7, 8, 9], n: 8 }, { t: 'verb', level: 'mid', n: 6 }, { t: 'grammar', levels: ['N4', 'N3'], n: 6 }] },
    ] },
  { id: 'high', name: '고등학교', mark: '高', color: 'leaf', reward: '졸업장 · 문법 다 익히기',
    stages: [
      // 고등학교 한자: 새 한자 대신 특수 읽기(숙자훈) → 사자숙어 → 틀리기 쉬운 읽기
      { id: 'h1', name: '1학년', parts: [{ t: 'hkanji', sets: ['jukuji'], n: 4 }, { t: 'verb', level: 'high', n: 3 }, { t: 'grammar', levels: ['N3'], n: 3 }] },
      { id: 'h2', name: '2학년', parts: [{ t: 'hkanji', sets: ['yoji'], n: 4 }, { t: 'verb', level: 'high', n: 3 }, { t: 'grammar', levels: ['N2'], n: 3 }] },
      { id: 'h3', name: '3학년', parts: [{ t: 'hkanji', sets: ['nandoku'], n: 4 }, { t: 'verb', level: 'high', n: 3 }, { t: 'grammar', levels: ['N2', 'N1'], n: 3 }] },
      { id: 'hf', name: '졸업 시험', boss: true, parts: [{ t: 'hkanji', sets: ['jukuji', 'yoji', 'nandoku'], n: 8 }, { t: 'verb', level: 'high', n: 6 }, { t: 'grammar', levels: ['N2', 'N1'], n: 6 }] },
    ] },
]
// 학년마다 1학기·2학기 두 칸: 1학기는 원래 id(e1), 2학기는 id에 s를 붙인다(e1s).
// 그 학년 한자(고등은 특별한 읽기 낱말)를 앞 절반·뒤 절반으로 나눠 배우고, 숫자 읽기 묶음도 나눈다.
function splitPart(p, term) {
  if (p.t === 'kanji' || p.t === 'hkanji') return { ...p, half: term - 1 }
  if (p.t === 'num' && Array.isArray(p.groups) && p.groups.length > 1) {
    const m = Math.ceil(p.groups.length / 2)
    return { ...p, groups: term === 1 ? p.groups.slice(0, m) : p.groups.slice(m) }
  }
  return p
}
for (const sc of SCHOOLS) sc.stages = sc.stages.flatMap(st => st.boss ? [st] : [1, 2].map(term => ({
  ...st, id: term === 1 ? st.id : st.id + 's', grade: st.name, term, name: `${st.name} ${term}학기`,
  parts: st.parts.map(p => splitPart(p, term)),
})))
const STAGES = SCHOOLS.flatMap(s => s.stages.map(st => ({ ...st, school: s.id })))
const PASS = 8   // 10문제 중 8개 이상이면 통과 (졸업 시험 20문제는 16개)
function stageSize(st) { return st.parts.reduce((n, p) => n + p.n, 0) }
function passNeed(st) { return Math.ceil(stageSize(st) * PASS / 10) }

// 한자 학년 이름: 1~6 = 초등, 7~9 = 중1~중3 (중학 한자는 자주 쓰는 순으로 세 묶음)
// 10~12 = 고1~고3 (특수 읽기 · 사자숙어 · 틀리기 쉬운 읽기 단어 목록)
const HK_GRADE = { 10: 'jukuji', 11: 'yoji', 12: 'nandoku' }
function gradeName(g) { return g <= 6 ? `${g}학년` : g <= 9 ? `중${g - 6}` : `고${g - 9}` }
function gradeLong(g) { return g <= 6 ? `초등 ${g}학년` : g <= 9 ? `중학 한자 (중${g - 6})` : `고등 ${HK_SETS[HK_GRADE[g]]}` }
function highList(g) { return typeof HIGH_KANJI === 'undefined' ? [] : HIGH_KANJI[HK_GRADE[g]] || [] }

// ───── 고등 한자: 숙자훈 · 사자숙어 · 틀리기 쉬운 읽기 ─────
// 문제 키 "hk:yoji:12:r" (읽기 고르기), "hk:yoji:12:m" (뜻 고르기)
const HK_SETS = { jukuji: '특수 읽기', yoji: '사자숙어', nandoku: '틀리기 쉬운 읽기' }
// 고1 특수 읽기에서 문제로 내지 않는 것: 이미 아는 기초 낱말과 거의 쓰지 않는 말 (카드에서는 볼 수 있다)
const HK_SKIP = new Set('明日 大人 田舎 笑顔 叔父 叔母 風邪 昨日 今日 果物 今朝 景色 今年 上手 一日 手伝う 時計 友達 兄さん 姉さん 博士 二十日 一人 二人 二日 下手 部屋 真面目 真っ赤 真っ青 土産 息子 眼鏡 八百屋 一昨日 一昨年 明後日 二十歳 五月 海女 お神酒 神楽 居士 早乙女 桟敷 早苗 数寄屋 稚児 築山 伝馬船 投網 十重二十重 祝詞 大和魂 清水寺 清水 読経 蚊帳 太刀'.split(' '))
function highKanjiKeys(sets) {
  if (typeof HIGH_KANJI === 'undefined') return []
  return sets.flatMap(s => (HIGH_KANJI[s] || []).flatMap((e, i) => s === 'jukuji' && HK_SKIP.has(e[0]) ? [] : hkWordOk(s, i) ? [`hk:${s}:${i}:r`, `hk:${s}:${i}:m`] : [`hk:${s}:${i}:r`]))
}
function hkLists(s, w) { return [HIGH_KANJI[s], Object.values(HIGH_KANJI).flat(), shapeList(w)] }
const HK_OK = {}
function hkWordOk(s, i) {
  const k = s + ':' + i, e = HIGH_KANJI[s][Number(i)]
  if (!(k in HK_OK)) HK_OK[k] = [...e[0]].length > 1 && hasMisses(e[0], e[1], hkLists(s, e[0]).flat().filter(x => wordShape(x[0]) === wordShape(e[0])))
  return HK_OK[k]
}
function makeHighKanjiQuestion(key) {
  let [, s, i, type] = key.split(':')
  if (type === 'm' && !hkWordOk(s, i)) type = 'r'
  const list = HIGH_KANJI[s]
  const [w, r, m] = list[Number(i)]
  const tag = ` <span class="gqlv">${HK_SETS[s]}</span>`
  const review = `<span class="jp" lang="ja"><ruby>${w}<rt>${r}</rt></ruby></span><span class="dim">${m}</span>`
  const right = `${w}(${r}) = ${m}`
  if (type === 'r') {
    return { key, review, right, wrong: right, mode: 'kanji',
      head: wordCells(w), prompt: `읽는 법은 <span class="dim">· ${m}</span>${tag}`,
      choices: readChoices(w, r, [...[list, Object.values(HIGH_KANJI).flat()].map(l => l.filter(e => !HK_SKIP.has(e[0]))), Object.keys(KANJI).flatMap(x => KANJI[x].examples)]) }
  }
  // 읽기를 보여 주고 그렇게 읽는 낱말 고르기 (한국어 뜻 고르기는 쓰지 않는다)
  const others = wordMisses(w, r, hkLists(s, w))
  return { key, review, right, wrong: right, mode: 'kanji',
    head: `<div class="gq" lang="ja">「${r}」</div>`, prompt: `이렇게 읽는 낱말은${tag}`,
    choices: shuffle([w, ...others].map(x => ({ html: x, ok: x === w }))) }
}

// 한 번이라도 맞힌 한자·고등 낱말
function metKanji() {
  if (typeof progress === 'undefined') return new Set()
  return new Set((progress.learnedKanji || []).map(k => k.startsWith('hk:') ? k.split(':').slice(1, 3).join(':') : k.split(':')[1]))
}
// 그 학기(칸)에 든 한자: { n 전체, met 맞혀 본 것 }
function termKanji(st) {
  const all = new Set()
  for (const part of st.parts) {
    if (part.t === 'kanji') {
      let pool = Object.keys(KANJI).filter(c => part.grades.includes(KANJI[c].grade))
      if (part.half != null && part.grades.length === 1) { const m = Math.ceil(pool.length / 2); pool = part.half ? pool.slice(m) : pool.slice(0, m) }
      pool.forEach(c => all.add(c))
    } else if (part.t === 'hkanji') {
      const ids = [...new Set(highKanjiKeys(part.sets).map(k => k.split(':').slice(1, 3).join(':')))], m = Math.ceil(ids.length / 2)
      ids.filter((_, i) => part.half == null || (i >= m) === !!part.half).forEach(x => all.add(x))
    }
  }
  return all
}
function termMet(st) {
  const all = termKanji(st), met = metKanji()
  return { n: all.size, met: [...all].filter(x => met.has(x)).length }
}
function partQuestions(part, wrong) {
  let keys = [], make
  if (part.t === 'hkanji') {
    keys = highKanjiKeys(part.sets)
    if (part.half != null) { const ids = [...new Set(keys.map(k => k.split(':').slice(0, 3).join(':')))], m = Math.ceil(ids.length / 2); keys = keys.filter(k => ids.indexOf(k.split(':').slice(0, 3).join(':')) >= m === !!part.half) }
    if (keys.length) return pickKeys(wrong.kanji, keys).slice(0, part.n).map(makeHighKanjiQuestion)
    part = { t: 'kanji', grades: [7, 8, 9], n: part.n }   // 데이터가 없을 때
  }
  if (part.t === 'kanji') {
    const maxGrade = Math.max(...part.grades)
    let pool = Object.keys(KANJI).filter(c => part.grades.includes(KANJI[c].grade))
    if (!pool.length) pool = Object.keys(KANJI).filter(c => KANJI[c].grade >= 4 && KANJI[c].grade <= 6)   // 중학 한자가 아직 없을 때
    if (part.half != null && part.grades.length === 1) { const m = Math.ceil(pool.length / 2); pool = part.half ? pool.slice(m) : pool.slice(0, m) }
    keys = meaningKeys(pool).concat(pool.flatMap(c => readIndexes(c, maxGrade).map(i => `r:${c}:${i}`)))
    make = k => { const q = k.startsWith('r:') ? makeReadQuestion(k, pool) : makeMeaningQuestion(k, pool); q.mode = 'kanji'; return q }
    // 통과할 때까지 되도록 새 한자를 만나도록, 아직 맞힌 적 없는 한자를 먼저 낸다
    const met = metKanji(), fresh = keys.filter(k => !met.has(k.split(':')[1]))
    return pickKeys(wrong.kanji, fresh.length >= part.n * 2 ? [...fresh, ...wrong.kanji.filter(k => keys.includes(k))] : keys).slice(0, part.n).map(make)
  }
  if (part.t === 'num') return pickKeys(wrong.kanji, numKeys(part.groups)).slice(0, part.n).map(makeNumQuestion)
  if (part.t === 'verb') {
    keys = verbKeys(part.level)
    if (!keys.length) keys = verbKeys('elem')   // 아직 그 수준 동사가 없으면 초등 동사로
    return pickKeys(wrong.verb, keys).slice(0, part.n).map(k => { const q = makeVerbQuestion(k); q.mode = 'verb'; return q })
  }
  const pool = GRAMMAR.filter(g => part.levels.includes(g.level))
  keys = pool.flatMap(grammarKeys)
  return pickKeys(wrong.grammar, keys).slice(0, part.n).map(k => { const q = makeGrammarQuestion(k); q.mode = 'grammar'; return q })
}

function buildStageQuiz(stage, wrong) {
  return shuffle(stage.parts.flatMap(p => partQuestions(p, wrong)))
}

// ───── 한자 퀴즈 ─────
// 읽기 문제 키 "r:学:0" (한자, 예문 번호), 뜻 문제 키 "m:学"
const O_ROW = 'おこごそぞとどのほぼぽもよょろ'
const VOICE = { か:'が', き:'ぎ', く:'ぐ', け:'げ', こ:'ご', さ:'ざ', し:'じ', す:'ず', せ:'ぜ', そ:'ぞ', た:'だ', ち:'ぢ', つ:'づ', て:'で', と:'ど', は:'ば', ひ:'び', ふ:'ぶ', へ:'べ', ほ:'ぼ' }

// 초보가 헷갈리는 읽기: 장음 빼기/넣기, っ 빼기, 탁음 바꾸기
function nearMisses(r) {
  const out = new Set()
  for (let i = 1; i < r.length; i++) {
    if (r[i] === 'う' && O_ROW.includes(r[i - 1])) out.add(r.slice(0, i) + r.slice(i + 1))
    if (r[i] === 'っ') out.add(r.slice(0, i) + r.slice(i + 1))
  }
  for (let i = 0; i < r.length; i++) {
    const v = VOICE[r[i]]
    if (v) out.add(r.slice(0, i) + v + r.slice(i + 1))
    const back = Object.keys(VOICE).find(k => VOICE[k] === r[i])
    if (back) out.add(r.slice(0, i) + back + r.slice(i + 1))
  }
  for (let i = 0; i < r.length; i++) {
    if (O_ROW.includes(r[i]) && r[i + 1] !== 'う') out.add(r.slice(0, i + 1) + 'う' + r.slice(i + 1))
  }
  out.delete(r)
  return [...out]
}

// 한자 칸만 있는 단어 (후리가나 없음)
function wordCells(w) {
  return `<div class="masu-row sm plain" lang="ja">${[...w].map(ch => `<span class="masu${/\p{Script=Han}/u.test(ch) ? '' : ' kana'}">${ch}</span>`).join('')}</div>`
}

function readingsText(k) {
  return [k.on.length ? `음독 ${k.on.join('、')}` : '', k.kun.length ? `훈독 ${k.kun.join('、')}` : ''].filter(Boolean).join(' · ')
}

// ───── 읽기 보기: 정답에서 헷갈릴 곳 두 군데를 골라 2×2로 만든다 ─────
// (한 군데만 바꾼 오답 셋을 쓰면, 내용을 몰라도 다른 보기들과 가장 닮은 것이 정답이 된다)
const VOICE_ON = { か:'が', き:'ぎ', く:'ぐ', け:'げ', こ:'ご', さ:'ざ', し:'じ', す:'ず', せ:'ぜ', そ:'ぞ', た:'だ', て:'で', と:'ど', は:'ば', ひ:'び', ふ:'ぶ', へ:'べ', ほ:'ぼ' }
const VOICE_OFF = Object.fromEntries(Object.entries(VOICE_ON).map(([a, b]) => [b, a]))
const HALF = { は:'ぱ', ひ:'ぴ', ふ:'ぷ', へ:'ぺ', ほ:'ぽ' }
// 외래 단위 따위의 특수 음독은 보기로 쓰지 않는다
const ODD_ON = ['だあす', 'だあ', 'めえと', 'せんと', 'まあ', 'たい゜', 'えとる']
// 글자마다 앱의 낱말에서 실제로 쓰인 음독
let USED_ON = null
function usedOn(c) {
  if (!USED_ON) {
    USED_ON = {}
    for (const k in KANJI) for (const [w, x] of KANJI[k].examples) { const s = readSegs(w, x); if (s) for (const g of s) if (g.t === 'on') (USED_ON[g.c] = USED_ON[g.c] || new Set()).add(g.base) }
  }
  return USED_ON[c] || new Set()
}
const SEG_CANDS = {}
function segCands(c) {
  if (SEG_CANDS[c]) return SEG_CANDS[c]
  const k = KANJI[c], out = []
  const add = (x, t) => { if (x && !out.some(y => y.x === x)) out.push({ x, t }) }
  for (const o of k.on) add(hira(o), 'on')
  for (const q of k.kun) { const [head, tail] = q.replace(/^-|-$/g, '').split(/[.．（(]/); add(head, 'kun'); if (tail) add(head + tail.replace(/[)）]/g, ''), 'kun') }
  return (SEG_CANDS[c] = out)
}
// 낱말을 글자마다의 소리로 나눈다: 学校 がっこう → 学 がく(がっ) + 校 こう. 나눌 수 없는 특수 읽기는 null
function readSegs(w, r) {
  const ch = [...w], out = []
  const go = (i, at) => {
    if (i === ch.length) return at === r.length
    const c = ch[i] === '々' ? ch[i - 1] : ch[i]
    if (!/[\p{Script=Han}]/u.test(c)) { if (r[at] !== ch[i]) return false; out.push({ c, act: ch[i], t: 'kana' }); if (go(i + 1, at + 1)) return true; out.pop(); return false }
    if (!KANJI[c]) return false
    for (const { x, t } of segCands(c)) {
      const heads = [x]
      if (i > 0) { if (VOICE_ON[x[0]]) heads.push(VOICE_ON[x[0]] + x.slice(1)); if (x[0] === 'ち') heads.push('ぢ' + x.slice(1)); if (x[0] === 'つ') heads.push('づ' + x.slice(1)); if (HALF[x[0]]) heads.push(HALF[x[0]] + x.slice(1)) }
      for (const h of heads) for (const a of /[つちくき]$/.test(h) && h.length > 1 ? [h, h.slice(0, -1) + 'っ'] : [h]) {
        if (!r.startsWith(a, at)) continue
        out.push({ c, base: x, act: a, t })
        if (go(i + 1, at + a.length)) return true
        out.pop()
      }
    }
    return false
  }
  return go(0, 0) ? out : null
}
const O_U_ROW = 'おこごそぞとどのほぼぽもよょろうくぐすずつぬふぶぷむゆゅる', EDAN_ROW = 'えけげせぜてでねへべぺめれ'
// 한 글자의 소리를 바꿀 수 있는 곳들. k: 바꾼 종류, to: 바꾼 소리, why: 왜 그 소리가 아닌지
function segEdits(segs, i) {
  const g = segs[i], next = segs[i + 1], out = [], on0 = onSounds(), UNP = { ぱ: 'は', ぴ: 'ひ', ぷ: 'ふ', ぺ: 'へ', ぽ: 'ほ' }, on = { has: x => on0.has(x) || (UNP[x[0]] && on0.has(UNP[x[0]] + x.slice(1))) }
  const okuri = segs.some(x => x.t === 'kana')
  if (g.t === 'kana') return out
  const put = (k, to, w, why) => { if (to && to !== g.act) out.push({ i, k, to, w, why }) }
  const a = g.act
  if (g.t === 'on') {
    for (const { x, t } of segCands(g.c)) if (t === 'on' && x !== g.base && usedOn(g.c).has(x) && x.length <= 3 && !ODD_ON.includes(x) && !x.endsWith('っ') && x[0] !== 'ぢ' && x[0] !== 'づ') put('alt', x, 3, `${g.c}: 여기서는 ${a}`)
    if (a.endsWith('う') && O_U_ROW.includes(a[a.length - 2]) && a.length > 1 && on.has(a.slice(0, -1))) put('long', a.slice(0, -1), 3, `${g.c}: 길게 ${a}`)
    if (a.endsWith('い') && EDAN_ROW.includes(a[a.length - 2]) && on.has(a.slice(0, -1))) put('long', a.slice(0, -1), 3, `${g.c}: 길게 ${a}`)
    if (O_U_ROW.includes(a[a.length - 1]) && a !== 'う' && on.has(a + 'う')) put('long', a + 'う', 2.5, `${g.c}: 짧게 ${a}`)
    if (EDAN_ROW.includes(a[a.length - 1]) && on.has(a + 'い')) put('long', a + 'い', 1.5, `${g.c}: 짧게 ${a}`)
    if (a.endsWith('っ')) put('small', a.slice(0, -1) + g.base[g.base.length - 1], 4, `${g.c}: ${g.base} → ${a} (뒷소리 앞에서 っ)`)
    if (/[つちくき]$/.test(a) && a.length > 1 && next && /^[かきくけこさしすせそたちつてと]/.test(next.act) && !(/[くき]$/.test(a) && !/^[かきくけこ]/.test(next.act))) put('small', a.slice(0, -1) + 'っ', 2, `${g.c}: 여기서는 ${a} 그대로`)
    // 받침을 잘못 옮긴 소리 (れん ↔ れつ)
    if (UNP[a[0]] && i > 0 && segs[i - 1].act.endsWith('ん')) { put('pa', UNP[a[0]] + a.slice(1), 3, `${g.c}: 반탁음 ${a}`); if (VOICE_ON[UNP[a[0]]]) put('pa', VOICE_ON[UNP[a[0]]] + a.slice(1), 2, `${g.c}: 반탁음 ${a}`) }
    if (a.length > 1 && !a.endsWith('っ') && !okuri) for (const e of ['ん', 'う', 'い', 'つ', 'く', 'き']) { const x = a.slice(0, -1) + e; if (x !== a && /[んういつくき]$/.test(a) && on.has(x) && !(a.endsWith('ん') === false && /[うい]/.test(a[a.length - 1]) && /[うい]/.test(e) && a[a.length - 1] === e)) !(/[つちくき]/.test(e) && next && /^[かきくけこさしすせそたちつてとはひふへほぱぴぷぺぽ]/.test(next.act)) && put('end', x, 0.5, `${g.c}: 여기서는 ${a}`) }
    const v = VOICE_ON[a[0]] || VOICE_OFF[a[0]], core = a.endsWith('っ') ? g.base.slice(1) : a.slice(1)
    if (v && on.has(v + core)) put('voice', v + a.slice(1), 1.5, VOICE_ON[a[0]] ? `${g.c}: 탁음이 아닌 ${a}` : `${g.c}: 탁음으로 ${a}`)
  } else if (segs.every(x => x.t !== 'kana') && segs.length > 1) {
    // 훈독으로 읽는 글자를 음독으로 (手首 しゅくび)
    for (const { x, t } of segCands(g.c)) if (t === 'on' && x !== a && usedOn(g.c).has(x) && x.length <= 3 && !ODD_ON.includes(x) && !x.endsWith('っ') && !/[ぢづ]/.test(x[0])) put('alt', x, 1.2, `${g.c}: 여기서는 훈독 ${a}`)
  }
  if (g.t === 'kun' && i > 0 && segs[i - 1].t !== 'kana' && !/[ぢづ]/.test(a[0])) {
    if (VOICE_ON[a[0]] && !kanaTail(segs.map(x => x.c).join('')).endsWith('い') && !/[がぎぐげござじずぜぞだぢづでどばびぶべぼ]/.test(a.slice(1))) put('ren', VOICE_ON[a[0]] + a.slice(1), 2.5, `${g.c}: 탁음이 되지 않고 ${a}`)
    else if (VOICE_OFF[a[0]] && g.base[0] === VOICE_OFF[a[0]]) put('ren', VOICE_OFF[a[0]] + a.slice(1), 4, `${g.c}: ${g.base} → ${a} (앞말에 붙어 탁음)`)
  }
  return out
}
// 두 군데를 함께 바꾼 소리. 같은 글자 안이면 첫소리(탁음)와 끝소리(장음·っ)만 함께 바꿀 수 있다
function joinEdits(segs, a, b) {
  const act = segs.map(g => g.act)
  if (a && b && a.i === b.i) {
    const [v, e] = a.k === 'voice' ? [a, b] : [b, a]
    if (v.k !== 'voice' || !['long', 'small'].includes(e.k)) return null
    act[v.i] = v.to[0] + e.to.slice(1)
    if (e.k === 'long' && !onSounds().has(act[v.i])) return null
  } else for (const x of [a, b]) if (x) act[x.i] = x.to
  // っ는 か·さ·た·ぱ행 앞에만, 반탁음은 っ·ん 뒤에만
  for (let i = 0; i < act.length; i++) {
    if (/っ$/.test(act[i]) && !/^[かきくけこさしすせそたちつてとぱぴぷぺぽ]/.test(act[i + 1] || '')) return null
    // っ를 풀면 ぱ행도 본래 は행으로 돌아간다 (しっぱい → しつはい)
    if (/^[ぱぴぷぺぽ]/.test(act[i]) && !/[っん]$/.test(act[i - 1] || '')) act[i] = { ぱ: 'は', ぴ: 'ひ', ぷ: 'ふ', ぺ: 'へ', ぽ: 'ほ' }[act[i][0]] + act[i].slice(1)
  }
  return act.join('')
}
function readGrid(w, r) {
  const segs = readSegs(w, r)
  if (!segs) return null
  const ed = segs.flatMap((_, i) => segEdits(segs, i)), bad = readsOf(w), tail = kanaTail(w)
  const fair = x => x && x !== r && !bad.has(x) && x.endsWith(tail)
  const one = ed.filter(e => fair(joinEdits(segs, e, null)))
  const pairs = []
  // 특수 읽기가 아닌 낱말인데 두 군데를 못 고르면, 한 글자의 소리만 셋으로 바꾼다
  const single = () => {
    for (let k = segs.length - 1; k >= 0; k--) {
      const c = shuffle(one.filter(e => e.i === k)).map(e => [joinEdits(segs, e, null), e.why]).filter((x, n, l) => l.findIndex(y => y[0] === x[0]) === n)
      if (c.length >= 3) return c.slice(0, 3)
    }
    return null
  }
  for (let i = 0; i < one.length; i++) for (let j = i + 1; j < one.length; j++) {
    const A = joinEdits(segs, one[i], null), B = joinEdits(segs, null, one[j]), C = joinEdits(segs, one[i], one[j])
    if (one[i].k === 'end' && one[j].k === 'end') continue
    if (fair(C) && new Set([r, A, B, C]).size === 4) pairs.push({ w: one[i].w * one[j].w * (one[i].k === one[j].k ? 0.8 : 1), c: [[A, one[i].why], [B, one[j].why], [C, one[i].why + ' / ' + one[j].why]] })
  }
  if (!pairs.length) {
    const i = segs.findIndex((g, k) => g.t === 'on' && g.act.endsWith('っ') && segs[k + 1] && /^[ぱぴぷぺぽ]/.test(segs[k + 1].act))
    if (i >= 0) {
      const g = segs[i], put = t => segs.map((x, k) => k === i ? t : k === i + 1 && !/[っん]$/.test(t) ? { ぱ: 'は', ぴ: 'ひ', ぷ: 'ふ', ぺ: 'へ', ぽ: 'ほ' }[x.act[0]] + x.act.slice(1) : x.act).join('')
      const s = g.act.slice(0, -1), c = [[put(s + g.base.slice(-1)), `${g.c}: ${g.base} → ${g.act} (뒷소리 앞에서 っ)`], [put(s), `${g.c}: ${g.base} → ${g.act}`], [put(s + 'ん'), `${g.c}: ${g.base} → ${g.act}`]].filter(x => fair(x[0]))
      if (c.length === 3 && new Set(c.map(x => x[0])).size === 3) return c
    }
    return single()
  }
  let t = Math.random() * pairs.reduce((n, p) => n + p.w * p.w, 0)
  return (pairs.find(p => (t -= p.w * p.w) <= 0) || pairs[0]).c
}
// 2×2로 만들 수 없는 낱말(훈독·특수 읽기): 실제로 있는 읽기만 쓴다. 보기끼리도 서로 닮게 이어 고른다
function readNear(w, r, lists) {
  const bad = readsOf(w), tail = kanaTail(w), shape = wordShape(w), picks = []
  const fair = x => x !== r && !bad.has(x) && !picks.includes(x)
  const tiers = list => [
    list.filter(e => wordShape(e[0]) === shape && e[1].length === r.length),
    list.filter(e => kanaTail(e[0]) === tail && Math.abs(e[1].length - r.length) <= 1),
    list.filter(e => tail && e[1].endsWith(tail.slice(-1)) && kanaTail(e[0]) && Math.abs(e[1].length - r.length) <= 1),
    list.filter(e => tail && e[1].endsWith(tail.slice(-1)) && Math.abs(e[1].length - r.length) <= 1),
    list.filter(e => tail && e[1].endsWith(tail.slice(-1)) && Math.abs(e[1].length - r.length) <= 3),
  ]
  for (const t of [0, 1, 2, 3, 4]) for (const list of lists) {
    const pool = [...new Set(tiers(list)[t].map(e => e[1]))]
    while (picks.length < 3) {
      // 첫째는 정답과, 다음부터는 바로 앞에 고른 보기와 닮은 것
      const from = picks.length ? picks[picks.length - 1] : r, ok = pool.filter(x => fair(x) && x.endsWith(tail ? tail.slice(-1) : ''))
      if (!ok.length) break
      picks.push(shuffle(shuffle(ok).sort((a, b) => soundLike(b, from) - soundLike(a, from)).slice(0, 5))[0])
    }
    if (picks.length >= 3) return picks
  }
  return picks
}
let ON_WORDS = null
function readLike(w, r) {
  if (!ON_WORDS) ON_WORDS = Object.values(KANJI).flatMap(k => k.examples).filter(([x, y]) => { const s = !kanaTail(x) && readSegs(x, y); return s && s.every(g => g.t === 'on') })
  const bad = readsOf(w), n = [...w].length, picks = []
  for (const [d, head] of [[0, 1], [1, 1], [0, 0], [1, 0], [2, 0]]) {
    const pool = [...new Set(ON_WORDS.filter(e => [...e[0]].length === n && Math.abs(e[1].length - r.length) <= d).map(e => e[1]))].filter(x => x !== r && !bad.has(x) && (x[0] === r[0] || (!head && x[x.length - 1] === r[r.length - 1])))
    while (picks.length < 3) {
      const from = picks.length === 2 ? picks[1] : r, ok = pool.filter(x => !picks.includes(x))
      if (!ok.length) break
      picks.push(shuffle(shuffle(ok).sort((a, b) => soundLike(b, from) - soundLike(a, from)).slice(0, 4))[0])
    }
    if (picks.length >= 3) break
  }
  return picks
}
// 고른 읽기가 다른 낱말의 읽기이거나, 그 글자를 다른 낱말에서 읽는 소리이면 알려 준다
let RN_WORD = null, RN_CHAR = null
const RN_MEAN = { 司会: '진행', 舗装: '도로 포장', 家紋: '집안의 문장', 禁錮: '금고형', 駒: '장기의 말', 藻: '수초', 散る: '꽃이 지다', 差す: '우산을 쓰다', 俵: '가마니', 朕: '황제의 자칭', 但し: '다만', 欄: '칸', 茨城県: '이바라키현' }
const kanaRo = x => /[んン]$/.test(x) ? '으로' : '로'
const koIga = x => { const c = x[x.length - 1]; return /[가-힣]/.test(c) ? ((c.charCodeAt(0) - 0xac00) % 28 ? '이' : '가') : /[2459]/.test(c) ? '가' : /\d/.test(c) ? '이' : '가' }
function readNote(w, r, html, why) {
  if (!RN_WORD) {
    RN_WORD = {}; RN_CHAR = {}
    // 기본 낱말을 먼저, 그다음 쉬운 학년의 한자부터 넣어 흔한 낱말이 설명에 나오게 한다
    const src = [...[...WORDS, ...ADJECTIVES, ...NOUNS].map(n => [n.kanji, n.reading, n.meaning]), ...Object.values(KANJI).slice().sort((a, b) => a.grade - b.grade).flatMap(k => k.examples), ...Object.values(HIGH_KANJI).flat().filter(e => !HK_SKIP.has(e[0]))], seen = new Set()
    for (const [a, b, m] of src) {
      if (seen.has(a + b) || !/[一-龥]/.test(a)) continue
      seen.add(a + b)
      const mm = RN_MEAN[a] || String(m).replace(/\([^)]*\)/g, ' ').split(/[,·]/)[0].replace(/\s+/g, ' ').trim()
      if (mm && mm.length <= 9) (RN_WORD[b] = RN_WORD[b] || []).push([a, mm])
      const sg = readSegs(a, b)
      if (sg && a.length <= 3) for (const g of sg) if (g.t !== 'kana' && (g.act === undefined || g.act === g.base)) (RN_CHAR[g.c + g.base] = RN_CHAR[g.c + g.base] || []).push([a, b])
    }
  }
  const J = t => `<span lang="ja">${t}</span>`, own = readsOf(w), head = why ? why + '<br>' : ''
  const hit = (RN_WORD[html] || []).find(([a]) => a !== w && !own.has(html))
  if (hit) return { nu: 3, why: `${head}${J(html)}${kanaRo(html)} 읽는 낱말에는 ${J(hit[0])}(${hit[1]})${koIga(hit[1])} 있어요<br>` }
  const a = readSegs(w, r), b = readSegs(w, html)
  if (a && b) for (let i = 0; i < b.length; i++) if (a[i] && b[i].t !== 'kana' && b[i].base !== a[i].base) {
    const ex = (RN_CHAR[b[i].c + b[i].base] || []).find(([x]) => x !== w)
    if (ex) return { nu: 3, why: `${head}${J(b[i].c)}의 소리가 ${J(b[i].base)}인 낱말에는 ${J(`<ruby>${ex[0]}<rt>${ex[1]}</rt></ruby>`)} 등이 있어요<br>` }
  }
  return { why }
}
function readChoices(w, r, lists) {
  const grid = readGrid(w, r)
  // 信じる·感じる: 앞 한자의 소리만 바꾼다
  if (!grid && /^[\u4e00-\u9fff]じる$/.test(w)) { const b = r.slice(0, -2), o = shuffle([...onSounds()].filter(x => x !== b && x.length === b.length && (x[0] === b[0] || x.slice(1) === b.slice(1)) && !/[ぢづ]/.test(x))); if (o.length >= 3) return shuffle([{ html: r, ok: true }, ...o.slice(0, 3).map(x => ({ html: x + 'じる', ok: false, why: '' }))]) }
  if (!grid && w.length >= 3 && w.endsWith('する')) return readChoices(w.slice(0, -2), r.slice(0, -2), [Object.values(KANJI).flatMap(k => k.examples)]).map(x => ({ ...x, html: x.html + 'する' }))
  // 음독 낱말은 앱 전체에서 소리가 닮은 음독 낱말을 고른다
  const segs = grid ? null : readSegs(w, r), onWord = segs && segs.every(g => g.t === 'on')
  // 특수 읽기는 다른 특수 읽기끼리
  if (!grid && !segs && !kanaTail(w) && typeof HIGH_KANJI !== 'undefined') lists = [HIGH_KANJI.jukuji.filter(e => HK_SKIP.has(e[0]) === HK_SKIP.has(w)), HIGH_KANJI.jukuji, ...lists]
  let near = grid ? [] : onWord ? readLike(w, r) : readNear(w, r, lists)
  if (!grid && near.length < 3) near = [...new Set([...near, ...readNear(w, r, lists)])].slice(0, 3)
  const bad = grid || near.map(x => [x, ''])
  return shuffle([{ html: r, ok: true }, ...bad.map(([html, why]) => ({ html, ok: false, ...readNote(w, r, html, why) }))])
}

function makeReadQuestion(key, pool) {
  const [, c, i] = key.split(':')
  const k = KANJI[c]
  const [w, r, m] = k.examples[Number(i)]
  const of = p => p.flatMap(x => KANJI[x].examples)
  return {
    key,
    head: wordCells(w),
    prompt: `읽는 법은 <span class="dim">· ${m}</span>`,
    choices: readChoices(w, r, [of(pool), of(Object.keys(KANJI).filter(x => KANJI[x].grade <= k.grade)), of(Object.keys(KANJI))]),
    right: `${c} ${k.meaning}`,
    wrong: `${w} = ${r} · ${c}: ${readingsText(k)}`,
    review: `<span class="jp" lang="ja"><ruby>${w}<rt>${r}</rt></ruby></span><span class="dim">${m}</span>`,
  }
}

// ───── 낱말 보기 고르는 규칙 ─────
// 낱말 모양: 한자는 漢으로 바꾸고 가나는 그대로 둔다 (斬る → 漢る, 余韻 → 漢漢)
function wordShape(w) { return w.replace(/[\p{Script=Han}々]/gu, '漢') }
function kanaTail(w) { return (w.match(/[ぁ-ゖ]+$/) || [''])[0] }
function hira(s) { return s.replace(/[ァ-ヶ]/g, x => String.fromCharCode(x.charCodeAt(0) - 96)) }
// 앱에 실린 낱말의 모든 읽기. 같은 낱말의 다른 바른 읽기가 오답으로 나오지 않게 한다
// 앱에 실린 읽기 말고도 맞는 읽기. 오답으로 내지 않는다
const ALT_READS = '退く しりぞく のく どく ひく|避ける さける よける|脅かす おびやかす おどかす|怒る おこる いかる|開く あく ひらく|抱く だく いだく|温める あたためる ぬくめる|竹林 ちくりん たけばやし|山道 さんどう やまみち|大声 たいせい|春雨 しゅんう はるさめ|海辺 かいへん|親子 しんし|夕日 せきじつ|朝日 ちょうじつ|右手 うしゅ|左手 さしゅ|川岸 せんがん|雪山 せつざん|石橋 せっきょう|砂浜 さひん|北国 ほっこく きたぐに|南国 なんごく|古里 ふるさと|毛皮 もうひ|木陰 こかげ|月日 つきひ がっぴ|身体 からだ しんたい|憧憬の念 どうけいのねん|無頓着 むとんじゃく|分泌 ぶんぴ|執着 しゅうじゃく|唯一 ゆいつ|堪能 かんのう|寄贈 きそう|荘厳 しょうごん|音声 おんじょう|顧客 こかく|貪欲 とんよく|登山 とうざん|妄言 ぼうげん|妄想 もうぞう ぼうそう|大衆 だいしゅ|示唆 じさ|頭蓋骨 とうがいこつ|頭痛 とうつう|逐一 ちくいつ|嫡子 てきし|嫡出 てきしゅつ|静寂 じょうじゃく しじま|疫病 やくびょう|自然 しねん|田畑 たばた でんぱた|川沿い かわそい|人形 ひとがた|拍手 かしわで|無事 ぶじ|冥土 めいど|唯一無二 ゆいつむに ゆいいつむじ|貫通 かんつう|音色 おんしょく|文章 もんじょう|不便 ふべん|水仙 すいせん|三階 さんかい さんがい|何階 なんがい なんかい|女人 にょにん|木琴 もっきん|小川 おがわ|一軒 いっけん|内臓 ないぞう|神妙 しんみょう|端数 はしたかず|生命 しょうみょう|発心 ほっしん|依存 いそん|免れる まぬがれる|既存 きぞん|現存 げんぞん げんそん|共存 きょうそん きょうぞん|残存 ざんそん ざんぞん|併存 へいそん へいぞん|生存 せいぞん せいそん|所存 しょぞん|女王 じょうおう|本当 ほんと|面倒 めんど|早急 そうきゅう さっきゅう|重複 ちょうふく じゅうふく|貼付 ちょうふ てんぷ|出生 しゅっしょう しゅっせい|固執 こしつ こしゅう|発足 ほっそく はっそく|世論 よろん せろん|白夜 びゃくや はくや|情緒 じょうちょ じょうしょ|施策 しさく せさく|施工 しこう せこう|研究所 けんきゅうしょ けんきゅうじょ|事務所 じむしょ じむじょ|保健所 ほけんじょ ほけんしょ|刑務所 けいむしょ けいむじょ|日本 にほん にっぽん|明日 あした あす みょうにち|昨日 きのう さくじつ|今日 きょう こんにち|一日 いちにち ついたち いちじつ|今年 ことし こんねん|私 わたし わたくし|家 いえ うち|行く いく ゆく|言う いう ゆう|良い よい いい|寂しい さびしい さみしい|宝物 たからもの ほうもつ|市場 いちば しじょう|工場 こうじょう こうば|色紙 いろがみ しきし|上手 じょうず うわて かみて|下手 へた したて しもて|人気 にんき ひとけ じんき|風車 ふうしゃ かざぐるま|生物 せいぶつ なまもの いきもの|草原 そうげん くさはら|牧場 ぼくじょう まきば|国境 こっきょう くにざかい|年月 ねんげつ としつき|父母 ふぼ ちちはは|梅雨 つゆ ばいう|紅葉 こうよう もみじ|博士 はかせ はくし|最中 さいちゅう さなか もなか|側 がわ かわ そば|頬 ほお ほほ|他 た ほか|何 なに なん|毎月 まいつき まいげつ|毎年 まいとし まいねん|七日 なのか なぬか|建立 こんりゅう けんりつ|大勢 おおぜい たいせい たいぜい|大事 だいじ おおごと|一時 いちじ いっとき ひととき|一目 ひとめ いちもく|一行 いちぎょう いっこう|寒気 かんき さむけ|分別 ふんべつ ぶんべつ|末期 まっき まつご|変化 へんか へんげ|利益 りえき りやく|礼拝 れいはい らいはい|工夫 くふう こうふ|見物 けんぶつ みもの|心中 しんちゅう しんじゅう|後世 こうせい ごせ|遺言 ゆいごん いごん いげん|女性 じょせい にょしょう|人間 にんげん じんかん|平等 びょうどう|十分 じゅうぶん じゅっぷん じっぷん|中立 ちゅうりつ|大会 たいかい|大豆 だいず|作業 さぎょう さくぎょう|作用 さよう|競売 きょうばい けいばい|兄弟 きょうだい けいてい|強力 きょうりょく ごうりき|自然 しぜん じねん|西方 せいほう さいほう|東西 とうざい|気配 けはい|音色 ねいろ おんしょく|初日 しょにち はつひ|足跡 あしあと そくせき|水車 すいしゃ みずぐるま|細目 さいもく ほそめ|故郷 こきょう ふるさと|一昨日 おととい いっさくじつ|明後日 あさって みょうごにち|昨夜 さくや ゆうべ|今夜 こんや|十 じゅう とお|南風 なんぷう みなみかぜ|北風 きたかぜ ほくふう|戸外 こがい|川原 かわら|代替 だいたい だいがえ|続柄 つづきがら ぞくがら|奥義 おうぎ おくぎ|口腔 こうくう こうこう|難しい むずかしい むつかしい|捕らえる とらえる|礼賛 らいさん れいさん|憧憬 しょうけい どうけい|漏洩 ろうえい ろうせつ|消耗 しょうもう しょうこう|攪拌 かくはん|貪欲 どんよく たんよく|稟議 りんぎ ひんぎ|端数 はすう|荷重 かじゅう におも|身代 しんだい みのしろ|大家 おおや たいか たいけ|人力 じんりき じんりょく|人事 じんじ ひとごと|日数 にっすう ひかず|人数 にんずう にんず|名字 みょうじ|分 ぶん ふん|金星 きんせい きんぼし|金色 きんいろ こんじき きんしょく|銀行 ぎんこう|地方 ちほう じかた|生地 きじ せいち|正直 しょうじき|直筆 じきひつ ちょくひつ|大地 だいち|大人 おとな たいじん だいにん|小人 こびと しょうにん しょうじん|入会 にゅうかい|黄金 おうごん こがね|白衣 はくい びゃくえ|作法 さほう さくほう|法律 ほうりつ|定石 じょうせき|不足 ふそく|文書 ぶんしょ もんじょ|文字 もじ もんじ|留守 るす|自重 じちょう じじゅう|重体 じゅうたい|世間 せけん|出納 すいとう|納得 なっとく|反物 たんもの|本望 ほんもう ほんぼう|悪寒 おかん|出端 でばな|相殺 そうさい そうさつ|御用達 ごようたし ごようたつ|重宝 ちょうほう じゅうほう|吹聴 ふいちょう|遊説 ゆうぜい|掲示 けいじ|口伝 くでん|今生 こんじょう|経緯 けいい いきさつ|柔和 にゅうわ|法度 はっと|白髪 しらが はくはつ|風邪 かぜ ふうじゃ|一言 ひとこと いちごん いちげん|眼鏡 めがね がんきょう|清水 しみず せいすい きよみず|三昧 ざんまい さんまい|傷痕 きずあと しょうこん|洗濯機 せんたくき せんたっき|仮名 かな かめい かみょう けみょう|主客転倒 しゅかくてんとう しゅきゃくてんとう|出納 すいとう しゅつのう|声色 こわいろ せいしょく|貨物 かもつ かぶつ|左右 さゆう さう|偽物 にせもの ぎぶつ|木綿 もめん もくめん|田舎 いなか でんしゃ|雑魚 ざこ ざつぎょ|仲人 なこうど ちゅうにん|足跡 あしあと そくせき|宝物 たからもの ほうもつ|草木 くさき そうもく|山林 さんりん|年月 としつき ねんげつ|夫婦 ふうふ めおと|生地 きじ せいち|初夏 しょか はつなつ|寒空 さむぞら|大雪 おおゆき たいせつ|大雨 おおあめ たいう|小雨 こさめ しょうう|長雨 ながあめ|白雪 しらゆき はくせつ|白波 しらなみ はくは|白玉 しらたま はくぎょく|黒雲 くろくも こくうん|草花 くさばな そうか|落葉 おちば らくよう|火花 ひばな|水辺 みずべ すいへん|海風 うみかぜ かいふう|潮風 しおかぜ|古本 ふるほん|新手 あらて|空手 からて|空き地 あきち|人里 ひとざと|人影 ひとかげ じんえい|人質 ひとじち|手足 てあし しゅそく|手前 てまえ|手数 てすう てかず|手本 てほん|頭上 ずじょう|目前 もくぜん|口元 くちもと|心地 ここち|神業 かみわざ|鬼神 きじん きしん|石段 いしだん|石垣 いしがき|波風 なみかぜ|幼子 おさなご|若者 わかもの|旅人 たびびと りょじん|商人 しょうにん あきんど|職人 しょくにん|村人 むらびと|病人 びょうにん|本人 ほんにん|罪人 ざいにん つみびと|名残 なごり|毛糸 けいと|生糸 きいと|金具 かなぐ|金物 かなもの|本物 ほんもの|品物 しなもの|獲物 えもの|着物 きもの|果物 くだもの|食物 しょくもつ たべもの|作物 さくもつ|建物 たてもの|荷物 にもつ|書物 しょもつ|見本 みほん|見学 けんがく|花見 はなみ|月見 つきみ|湖水 こすい|泉水 せんすい|悪口 わるくち わるぐち あっこう|夕立 ゆうだち|夕焼け ゆうやけ|若葉 わかば|青葉 あおば|木立 こだち|木陰 こかげ|毎朝 まいあさ まいちょう|便宜 べんぎ びんぎ|千差万別 せんさばんべつ せんさまんべつ|洗面所 せんめんじょ せんめんしょ|黄色 きいろ おうしょく こうしょく|端緒 たんしょ たんちょ|十中八九 じっちゅうはっく じゅっちゅうはっく じゅうちゅうはっく|一日千秋 いちじつせんしゅう いちにちせんしゅう|風体 ふうてい ふうたい|博物館 はくぶつかん はくぶっかん|桟橋 さんばし さんきょう|銀色 ぎんいろ ぎんしょく|紺色 こんいろ こんしょく|朱色 しゅいろ しゅしょく|万歳 ばんざい まんざい|百姓 ひゃくしょう ひゃくせい|禅寺 ぜんでら ぜんじ|言質 げんち げんしつ|示威 じい しい|気配 けはい きはい|大尉 たいい だいい|合併 がっぺい ごうへい|合点 がってん がてん|毎晩 まいばん|毎夕 まいゆう|日本人 にっぽんじん|行き先 ゆきさき|注ぐ つぐ|日本製 にっぽんせい|絹糸 けんし|私立 わたくしりつ|翌年 よくとし|被る こうむる|描く かく|荒野 あれの|別棟 べっとう|洞穴 どうけつ|昆布 こぶ|上唇 じょうしん|逝く いく|湧水 わきみず|棺 ひつぎ|斑 ぶち|訃音 ふおん'
let READS = null
function readsOf(w) {
  if (!READS) {
    READS = new Map()
    const add = (x, r) => { if (!READS.has(x)) READS.set(x, new Set()); READS.get(x).add(r) }
    if (typeof WORDS !== 'undefined') for (const w of WORDS) add(w.kanji, w.reading)
    for (const row of ALT_READS.split('|')) { const [x, ...rs] = row.split(' '); rs.forEach(v => add(x, v)) }
    for (const c in KANJI) {
      for (const e of KANJI[c].examples) add(e[0], e[1])
      for (const r of KANJI[c].on) add(c, hira(r))
      for (const r of KANJI[c].kun) {
        const [head, tail] = r.replace(/^-|-$/g, '').split(/[.．（(]/)
        if (!tail) add(c, head)
      }
    }
    if (typeof HIGH_KANJI !== 'undefined') for (const l of Object.values(HIGH_KANJI)) for (const e of l) add(e[0], e[1])
  }
  return READS.get(w) || new Set()
}
// 소리가 얼마나 비슷한지: 첫소리·끝소리·겹치는 글자·길이
function soundLike(a, b) {
  let n = (a[0] === b[0] ? 2 : 0) + (a[a.length - 1] === b[b.length - 1] ? 2 : 0) - Math.abs(a.length - b.length) * 2
  for (const ch of new Set(a)) if (b.includes(ch)) n++
  return n
}
// 읽기 r을 보고 낱말 w를 고르는 문제의 오답: 모양이 같고(오쿠리가나까지) 소리가 비슷한 낱말 3개
function wordMisses(w, r, lists) {
  const out = []
  for (const list of lists) {
    const seen = new Set()
    const ok = list.filter(e => e[0] !== w && !out.includes(e[0]) && !seen.has(e[0]) && seen.add(e[0]) && e[1] !== r && !readsOf(e[0]).has(r) && wordShape(e[0]) === wordShape(w))
    const best = shuffle(ok).sort((a, b) => soundLike(b[1], r) - soundLike(a[1], r)).slice(0, 6)
    for (const e of shuffle(best)) if (out.length < 3) out.push(e[0])
    if (out.length >= 3) break
  }
  return out
}
// 한자 하나를 음독으로만 읽는 말(韻 いん)은 같은 소리 한자가 너무 많아 소리만으로 물을 수 없다
function bareOn(c, e) { return [...e[0]].length === 1 && KANJI[c].on.some(o => hira(o) === e[1]) }
// 낱말을 모양별로 한 번만 나눠 둔다 (낱말마다 전체를 훑으면 졸업 시험을 여는 데 몇 초가 걸린다)
// g: 그 낱말에 든 한자 가운데 가장 높은 학년
let SHAPES = null
function shapeList(w) {
  if (!SHAPES) {
    SHAPES = new Map()
    const seen = new Set()
    for (const c in KANJI) for (const e of KANJI[c].examples) {
      const id = e[0] + '/' + e[1]
      if (seen.has(id)) continue
      seen.add(id)
      const sh = wordShape(e[0]), g = Math.max(...[...e[0]].map(ch => KANJI[ch] ? KANJI[ch].grade : 0))
      if (!SHAPES.has(sh)) SHAPES.set(sh, [])
      SHAPES.get(sh).push([e[0], e[1], g])
    }
  }
  return SHAPES.get(wordShape(w)) || []
}
// 오답이 될 낱말이 3개 이상 있는지만 빠르게 본다
function hasMisses(w, r, list) {
  const got = new Set()
  for (const e of list) {
    if (e[0] !== w && e[1] !== r && !readsOf(e[0]).has(r)) got.add(e[0])
    if (got.size >= 3) return true
  }
  return false
}
const M_PICK = {}
function meaningPick(c) {
  if (c in M_PICK) return M_PICK[c]
  const g = KANJI[c].grade, fit = w => [...w].every(ch => !KANJI[ch] || KANJI[ch].grade <= g)
  const ex = KANJI[c].examples.find(e => fit(e[0]) && !bareOn(c, e) && hasMisses(e[0], e[1], shapeList(e[0]).filter(x => x[2] <= g)))
  return (M_PICK[c] = ex ? { ex } : null)
}
function meaningKeys(pool) { return pool.filter(c => meaningPick(c)).map(c => `m:${c}`) }

// "m:六" — 한국어 뜻 대신, 읽기를 보여 주고 그렇게 읽는 낱말을 고른다.
function makeMeaningQuestion(key, pool) {
  const c = key.split(':')[1]
  const k = KANJI[c]
  const ex = k.examples
  const pick = meaningPick(c)
  if (!pick) return { ...makeReadQuestion(`r:${c}:0`, pool), key }   // 예전에 쌓인 복습 문제는 읽기 문제로 바꿔 낸다
  const [w, r, m] = pick.ex
  const list = shapeList(w).filter(x => x[2] <= k.grade)
  const picks = [w, ...wordMisses(w, r, [list.filter(x => x[2] === k.grade), list])]
  const rest = ex.filter(e => e[0] !== w).map(e => `${e[0]}(${e[1]})`).join(' · ')
  return {
    key,
    head: `<div class="gq" lang="ja">「${r}」</div>`,
    prompt: '이렇게 읽는 낱말은',
    choices: shuffle(picks.map(x => { const y = x !== w && shapeList(w).find(e => e[0] === x); return { html: x, ok: x === w, ...(y ? { nu: 2, why: `<span lang="ja">${x}</span>${/ん$/.test(y[1]) ? '은' : '는'} <span lang="ja">${y[1]}</span>${kanaRo(y[1])} 읽어요<br>` } : {}) } })),
    right: `${w} = ${r}${rest ? ` · ${rest}` : ''}`,
    wrong: `${w} = ${r} · ${c}: ${readingsText(k)}${rest ? ` · ${rest}` : ''}`,
    review: `<span class="jp" lang="ja"><ruby>${w}<rt>${r}</rt></ruby></span><span class="dim">${m}</span>`,
  }
}

// ───── 문법 퀴즈 ─────
// 문제 키: "ga:n4_temiru" 뜻 고르기, "gc:n4_temiru" 일본어 고르기, "gb:n4_temiru:0" 예문 속 문법 찾기
function grammarById(id) { return GRAMMAR.find(g => g.id === id) }

// level: 'N5'~'N1', 'all', 'saved'
function grammarPool(level, saved) {
  if (level === 'saved') return GRAMMAR.filter(g => saved.includes(g.id))
  return GRAMMAR.filter(g => level === 'all' ? opened('grammar', g.level) : g.level === level)
}

// 뜻 문제의 오답: 감수한 헷갈리는 문법(near)에서 세 개. 뜻이나 모양이 같은 것은 빼고 고른다
function grammarOthers(g) {
  const picks = [], seen = new Set([g.meaning, patName(g)])
  for (const x of shuffle((gq(g.id).near || []).map(grammarById).filter(Boolean))) {
    if (picks.length >= 3) break
    if (seen.has(x.meaning) || seen.has(patName(x))) continue
    seen.add(x.meaning); seen.add(patName(x)); picks.push(x)
  }
  return picks
}
// 보기에 보이는 이름: 한국어 괄호 설명(용도·전문 따위)은 답을 알려 주므로 뺀다
function patShow(g) { return g.pattern.replace(/\s*\([^()]*[가-힣][^()]*\)/g, '') }
function patName(g) { return gfPlain(patShow(g)) }
function gfPlain(s) { return s.replace(/\{([^{}|]+)\|[^{}|]+\}/g, '$1') }

// 문법 하나에서 나오는 문제들
//   ga 뜻 고르기 · gc 일본어 고르기 · gb 예문 속 문법 찾기   (알아보기)
//   gf 빈칸 채우기 · gj 접속 형태 · go 문장 배열            (직접 말해 보기)
// 문제마다 감수한 오답은 data/grammarq.js(GRAMMARQ)에 있다. 감수하지 않은 빈칸·뜻·형태 문제는 내지 않는다
//   gf 예문 번호별 빈칸 오답 · near 뜻 문제의 오답이 될 문법 · ga/gc 낼지 · conn 형태 오답과 한국어 뜻 · alt 배열의 다른 바른 순서
function gq(id) { return (typeof GRAMMARQ === 'undefined' ? {} : GRAMMARQ)[id] || {} }
function gfPicks(g, ei) {
  const bad = (gq(g.id).gf || {})[ei], e = g.examples[ei], ans = e && blankOf(e)
  return bad && ans ? [ans, ...bad] : null
}
function grammarKeys(g) {
  const q = gq(g.id), k = []
  if (q.ga && grammarOthers(g).length === 3) k.push(`ga:${g.id}`)
  if (q.gc && grammarOthers(g).length === 3) k.push(`gc:${g.id}`)
  g.examples.forEach((e, i) => { if (gfPicks(g, i)) k.push(`gf:${g.id}:${i}`) })
  if (g.conn && q.conn) k.push(`gj:${g.id}`)
  if (g.order && q.order !== false) k.push(`go:${g.id}`)
  return k
}
// 예문 표시: ［ ］ 표시는 지우거나(문제) 칠해서(설명) 보여 준다
function gText(s) { return furi(s.replace(/［|］/g, '')) }
function gMark(s) { return furi(s).replace(/［([^［］]*)］/, '<mark class="gmark">$1</mark>') }
function blankOf(e) { const m = e.jp.match(/［([^［］]*)］/); return m ? m[1] : null }
const plainJp = s => s.replace(/\{([^{}|]+)\|[^{}|]+\}/g, '$1')

// 배열 정답인지: 정해진 순서이거나, 뜻이 같은 다른 바른 순서(alt)이면 맞다
function gOrderOk(parts, alt, order) {
  const say = o => o.map(i => parts[i]).join('')
  return [parts.map((_, i) => i), ...alt].some(o => say(o) === say(order))
}
// 문장은 되지만 뜻이나 뉘앙스가 다른 보기의 설명 (data/nuance.js). 앞에 !가 붙은 것은 틀린 말이라 이유만 알려 준다
function nuanceOf(key, x) {
  const n = typeof NUANCE !== 'undefined' && NUANCE[key], t = n && n[x.replace(/\{([^|}]+)\|[^}]+\}/g, '$1')]
  return t ? { nu: t[0] === '!' ? 2 : 1, why: `<span class="nuance">${t.replace(/^!/, '').replace(/([ぁ-ゖァ-ヺー一-龥々〜]+)/g, '<span lang="ja">$1</span>')}</span>` } : {}
}
function makeGrammarQuestion(qkey) {
  const [type, id, ex] = qkey.split(':')
  const g = grammarById(id)
  const lvTag = ` <span class="gqlv">${g.level}</span>`
  const sim = (g.similar || []).map(grammarById).filter(Boolean)
  const diff = g.diff ? ` · ${g.diff}` : ''
  if (type === 'gf') {
    // 빈칸: 정답은 ［ ］ 속 글자, 오답은 헷갈리는 짝 → 같은 급수 순서로
    const e = g.examples[Number(ex)], ans = blankOf(e)
    const picks = gfPicks(g, Number(ex))
    if (!picks) return null   // 예전에 쌓인, 지금은 내지 않는 문제
    return {
      key: qkey,
      head: `<div class="gsent" lang="ja">${furi(e.jp.replace(/［[^［］]*］/, '<span class="blank">（　　）</span>'))}</div>`,
      prompt: `빈칸에 들어갈 말은 <span class="dim">· ${e.ko}</span>${lvTag}`,
      choices: shuffle(picks.map(x => ({ html: furi(x), ok: x === ans, ...nuanceOf(qkey, x) }))),
      right: `${furi(g.pattern)} = ${g.meaning}`,
      wrong: `${furi(g.pattern)} = ${g.meaning}${diff}`,
      review: `<span class="jp" lang="ja">${gMark(e.jp)}</span><span class="dim">${e.ko}</span>`,
      kind: 'blank',
    }
  }
  if (type === 'gj') {
    const c = g.conn, cq = gq(id).conn
    if (!cq) return null
    return {
      key: qkey,
      head: `<div class="gsent" lang="ja">${furi(c.before)}<span class="blank">（　　）</span>${furi(c.after)}</div>`,
      prompt: `알맞은 형태는 <span class="dim">· ${cq.ko}</span>${lvTag}`,
      choices: shuffle([c.ok, ...cq.bad].map(x => ({ html: furi(x), ok: x === c.ok, ...nuanceOf(qkey, x) }))),
      right: `${furi(g.pattern)} · ${g.connect}`,
      wrong: `${furi(g.pattern)} · 접속: ${g.connect}`,
      review: `<span class="jp" lang="ja">${furi(c.before)}<mark class="gmark">${furi(c.ok)}</mark>${furi(c.after)}</span><span class="dim">${cq.ko}</span>`,
    }
  }
  if (type === 'go') {
    // 배열: 조각을 눌러 순서대로 놓는다 (choices는 맞음/틀림 두 칸만 쓰고, 화면은 order로 그린다)
    const parts = g.order.jp.split(' / ')
    let mix = shuffle(parts.map((_, i) => i))
    const alt = gq(id).alt || []
    while (gOrderOk(parts, alt, mix)) mix = shuffle(mix)
    return {
      key: qkey,
      head: `<div class="gq ko">${g.order.ko}</div>`,
      prompt: `순서대로 놓아 문장을 만들어요${lvTag}`,
      order: { parts: parts.map(p => furi(p.replace(/[。、？！?!]+$/, ''))), mix, alt, plain: parts },
      choices: [{ html: '', ok: true }, { html: '', ok: false }],
      right: `${furi(g.pattern)} = ${g.meaning}`,
      wrong: `${gText(g.order.jp.replace(/ \/ /g, ''))}`,
      review: `<span class="jp" lang="ja">${gText(g.order.jp.replace(/ \/ /g, ''))}</span><span class="dim">${g.order.ko}</span>`,
    }
  }
  const plainPattern = x => x.pattern.replace(/\{([^{}|]+)\|[^{}|]+\}/g, '$1')
  if (!gq(id)[type] && type !== 'gb') return null
  const review = `<span class="jp" lang="ja">${furi(g.pattern)}</span><span class="dim">${g.meaning}</span>`
  const right = `${furi(g.pattern)} = ${g.meaning}`
  const wrong = `${furi(g.pattern)} = ${g.meaning} · ${g.explain.replace(/\.$/, '')}`
  const lv = ` <span class="gqlv">${g.level}</span>`
  if (type === 'ga') {
    const others = grammarOthers(g)
    return {
      key: qkey, review, right, wrong,
      head: `<div class="gq" lang="ja">${furi(g.pattern)}</div>`,
      prompt: '이 문법의 뜻은' + lv,
      choices: shuffle([g, ...others].map(x => ({ html: x.meaning, ok: x === g, ko: true }))),
    }
  }
  if (type === 'gc') {
    const others = grammarOthers(g)
    return {
      key: qkey, review, right, wrong,
      head: `<div class="gq ko">${g.meaning}</div>`,
      prompt: '일본어로 하면' + lv,
      choices: shuffle([g, ...others].map(x => ({ html: furi(patShow(x)), ok: x === g }))),
    }
  }
  // gb: 예문 속 문법 찾기
  const e = g.examples[Number(ex)]
  const others = grammarOthers(g)
  return {
    key: qkey, review, right: `${right} · ${e.ko}`, wrong: `${right} · ${e.ko}`,
    head: `<div class="gsent" lang="ja">${gText(e.jp)}</div>`,
    prompt: '쓰인 문법은' + lv,
    choices: shuffle([g, ...others].map(x => ({ html: furi(patShow(x)), ok: x === g }))),
  }
}

function buildGrammarQuiz(level, saved, wrongKeys) {
  const pool = grammarPool(level, saved)
  return pickKeys(wrongKeys, pool.flatMap(grammarKeys)).map(makeGrammarQuestion)
}

// grade 0 = 전체
function kanjiPool(grade) {
  return Object.keys(KANJI).filter(c => grade ? KANJI[c].grade === grade : opened('kanji', KANJI[c].grade))
}

// 학년을 골랐으면 그 학년까지 배운 한자로만 된 예문을 읽기 문제로 쓴다
const READABLE = {}
let ALL_EX = null
function readable(w, r) {
  if (!kanaTail(w)) return true
  if (!(w in READABLE)) {
    ALL_EX = ALL_EX || Object.values(KANJI).flatMap(k => k.examples)
    const tail = kanaTail(w)
    READABLE[w] = !!readGrid(w, r) || new Set(ALL_EX.filter(e => kanaTail(e[0]) === tail && Math.abs(e[1].length - r.length) <= 1 && e[1] !== r).map(e => e[1])).size >= 3
  }
  return READABLE[w]
}
function readIndexes(c, grade) {
  const ex = KANJI[c].examples
  if (!grade) grade = KANJI[c].grade   // 학년을 안 골랐으면 그 한자의 학년까지 배운 한자로만
  const fits = ex.map((e, i) => [...e[0]].every(ch => !KANJI[ch] || KANJI[ch].grade <= grade) ? i : -1).filter(i => i >= 0)
  // 오답을 제대로 만들 수 없는 낱말(子ども·貝がら)은 묻지 않는다
  const good = (fits.length ? fits : [0]).filter(i => readable(ex[i][0], ex[i][1]))
  return good.length ? good : fits.length ? fits.slice(0, 1) : [0]
}

function buildKanjiQuiz(grade, wrongKeys) {
  if (grade >= 10) return pickKeys(wrongKeys, highKanjiKeys([HK_GRADE[grade]])).map(makeHighKanjiQuestion)
  const pool = kanjiPool(grade)
  const all = meaningKeys(pool).concat(pool.flatMap(c => readIndexes(c, grade).map(i => `r:${c}:${i}`)))
  return pickKeys(wrongKeys, all).map(k => k.startsWith('r:') ? makeReadQuestion(k, pool) : makeMeaningQuestion(k, pool))
}

// ───── 실생활 회화 ─────
// 문제 키: "tw:konbini:3" 이럴 때 뭐라고 할까 · "tm:konbini:0" 들은 말 뜻 · "tb:konbini:5" 문장 조립
function talkScene(id) { return (typeof TALK === 'undefined' ? [] : TALK).find(s => s.id === id) }
function talkQ(sid, i) { return (typeof TALKQ === 'undefined' ? {} : TALKQ)[sid + ':' + i] || {} }
function talkKeys(sceneId) {
  const scenes = typeof TALK === 'undefined' ? [] : sceneId === 'all' ? TALK : TALK.filter(s => s.id === sceneId)
  return scenes.flatMap(s => s.lines.flatMap((l, i) => {
    const q = talkQ(s.id, i)
    return [q.tw && `tw:${s.id}:${i}`, q.tb && `tb:${s.id}:${i}`, q.tm && `tm:${s.id}:${i}`].filter(Boolean)
  }))
}
function makeTalkQuestion(key) {
  const [type, sid, idx] = key.split(':')
  const s = talkScene(sid), l = s.lines[Number(idx)]
  const tag = ` <span class="gqlv">${s.name}</span>`
  const review = `<span class="jp" lang="ja">${furi(l.jp)}</span><span class="dim">${l.ko}</span>`
  const right = l.note || l.ko, wrong = `<span lang="ja">${furi(l.jp)}</span> = ${l.ko}${l.note ? ' · ' + l.note : ''}`
  // 오답은 문장마다 감수한 것(data/talkq.js)만 쓴다
  const tq = talkQ(sid, idx)
  if (type === 'tw') {
    if (!tq.tw) return null
    return { key, mode: 'talk', review, right, wrong,
      head: `<div class="gq ko">${l.when.replace(/ (때|것)$/, '\u00a0$1')}</div>`, prompt: `이럴 때 뭐라고 할까요${tag}`,
      nuEnd: `맞는 말은 「${l.ko}」`,
      choices: shuffle([l.jp, ...tq.tw].map(x => ({ html: furi(x), ok: x === l.jp, ...nuanceOf(key, x) }))) }
  }
  if (type === 'tm') {
    if (!tq.tm) return null
    return { key, mode: 'talk', review, right: l.when, wrong: `<span lang="ja">${furi(l.jp)}</span> = ${l.ko}`,
      head: `<div class="gsent" lang="ja">${furi(l.jp)}</div>`, prompt: `상대가 한 말의 뜻은${tag}`,
      nuEnd: `맞는 뜻은 「${l.ko}」`,
      choices: shuffle([l.ko, ...tq.tm].map(x => ({ html: x, ok: x === l.ko, ko: true, ...nuanceOf(key, x), ...(tq.tm.includes(x) ? { nu: 2 } : {}) }))) }
  }
  const alt = tq.alt || []
  const parts = l.parts.split(' / ')
  let mix = shuffle(parts.map((_, i) => i))
  while (gOrderOk(parts, alt, mix)) mix = shuffle(mix)
  return { key, mode: 'talk', review, right, wrong,
    head: `<div class="gq ko">${l.ko}</div>`, prompt: `순서대로 놓아 문장을 완성해요 <span class="dim">· ${l.when}</span>${tag}`,
    order: { parts: parts.map(p => furi(p.replace(/[。、？！?!]+$/, ''))), mix, alt, plain: parts }, choices: [{ html: '', ok: true }, { html: '', ok: false }] }
}
function buildTalkQuiz(sceneId, wrongKeys) {
  return pickKeys(wrongKeys, talkKeys(sceneId)).map(makeTalkQuestion)
}

// ───── 의성어·의태어 ─────
// 문제 키: "om:dokidoki" 뜻 고르기 · "ow:dokidoki" 상황 보고 고르기 · "of:dokidoki" 예문 빈칸
const ONO_CATS = ['감정', '사람 모습', '날씨·자연', '소리', '움직임', '상태·촉감', '맛·식감']
function onoList() { return typeof ONO === 'undefined' ? [] : ONO }
function onoById(id) { return onoList().find(o => o.id === id) }
function onoQ(id) { return (typeof ONOQ === 'undefined' ? {} : ONOQ)[id] || {} }
function onoKeys(cat) {
  return onoList().filter(o => cat === 'all' || o.cat === cat).flatMap(o => ['om', 'ow', 'of'].filter(t => onoQ(o.id)[t]).map(t => `${t}:${o.id}`))
}
function makeOnoQuestion(key) {
  const [type, id] = key.split(':')
  const o = onoById(id)
  const tag = ` <span class="gqlv">${o.cat}</span>`
  // 오답은 감수한 헷갈리는 말(data/talkq.js의 ONOQ)에서만
  if (!onoQ(id)[type]) return null
  const pool = shuffle((onoQ(id).near || []).map(onoById).filter(Boolean))
  const pick3 = f => { const out = [], seen = new Set([f(o)]); for (const x of pool) { if (out.length >= 3) break; if (x.word === o.word) continue; if (!seen.has(f(x))) { seen.add(f(x)); out.push(f(x)) } } return out }
  const right = `${o.word} = ${o.meaning}${o.ko ? ` (${o.ko})` : ''}`
  const review = `<span class="jp" lang="ja">${o.word}</span><span class="dim">${o.meaning}${o.ko ? ` · ${o.ko}` : ''}</span>`
  const ex = `<span lang="ja">${furi(o.example.jp.replace(/［|］/g, ''))}</span> · ${o.example.ko}`
  if (type === 'om') return { key, mode: 'ono', review, right: ex, wrong: ex,
    head: `<div class="gq onoq" lang="ja">${o.word}</div>`, prompt: `무슨 뜻일까요${tag}`,
    choices: shuffle([o.meaning, ...pick3(x => x.meaning)].map(x => ({ html: x, ok: x === o.meaning, ko: true }))) }
  if (type === 'ow') return { key, mode: 'ono', review, right, wrong: right,
    head: `<div class="gq ko">${o.when}</div>`, prompt: `이럴 때 쓰는 말은${tag}`,
    choices: shuffle([o.word, ...pick3(x => x.word)].map(x => ({ html: x, ok: x === o.word }))) }
  return { key, mode: 'ono', review, right, wrong: right,
    head: `<div class="gsent" lang="ja">${furi(o.example.jp.replace(/［[^［］]*］/, '<span class="blank">（　　）</span>'))}</div>`,
    prompt: `빈칸에 알맞은 말은 <span class="dim">· ${o.example.ko}</span>${tag}`,
    choices: shuffle([o.word, ...pick3(x => x.word)].map(x => ({ html: x, ok: x === o.word }))) }
}
function buildOnoQuiz(cat, wrongKeys) { return pickKeys(wrongKeys, onoKeys(cat)).map(makeOnoQuestion) }

// ───── 숫자 읽기: 날짜·개수·조수사 ─────
// "nm:5" 낱말 → 읽기 · "nw:5" 읽기 → 낱말 (같은 묶음 낱말이 오답)
function numById(id) { return typeof NUMBERS === 'undefined' ? null : NUMBERS.find(n => n.id === id) }
function numGroup(id) { return NUMBER_GROUPS.find(g => g.id === id) }
function numKeys(groups) {
  if (typeof NUMBERS === 'undefined') return []
  return NUMBERS.filter(n => groups === 'all' || groups.includes(n.g)).flatMap(n => [`nm:${n.id}`, `nw:${n.id}`])
}
function makeNumQuestion(key) {
  const [type, id] = key.split(':')
  const n = numById(id), grp = numGroup(n.g)
  const okR = new Set([n.r, ...n.alt])
  const tag = ` <span class="gqlv">${grp.name}</span>`
  const review = `<span class="jp" lang="ja"><ruby>${n.w}<rt>${n.r}</rt></ruby></span><span class="dim">${n.m}</span>`
  const right = `${n.w} = ${n.r}${n.alt.length ? ` (${n.alt.join('·')}도 맞아요)` : ''}`
  const wrong = `${right} · ${grp.note}`
  const same = NUMBERS.filter(x => x.g === n.g && x !== n)
  if (type === 'nw') {
    // 읽기를 보고 낱말 고르기: 오답 낱말은 그 읽기로 읽히지 않는 것만
    const picks = [n.w]
    for (const x of shuffle(same)) { if (picks.length >= 4) break; if (!x.alt.includes(n.r) && x.r !== n.r && !picks.includes(x.w)) picks.push(x.w) }
    return { key, review, right, wrong, mode: 'kanji',
      head: `<div class="gq" lang="ja">「${n.r}」</div>`, prompt: `이렇게 읽는 것은${tag}`,
      choices: shuffle(picks.map(x => ({ html: x, ok: x === n.w }))) }
  }
  const picks = [n.r]
  const add = x => { if (picks.length < 4 && x && !okR.has(x) && !picks.includes(x)) picks.push(x) }
  shuffle(n.bad).forEach(add)
  shuffle(same.map(x => x.r).filter(x => Math.abs(x.length - n.r.length) <= 2)).forEach(add)
  shuffle(nearMisses(n.r).filter(x => !/[ぢづ]/.test(x))).forEach(add)
  return { key, review, right, wrong, mode: 'kanji',
    head: wordCells(n.w), prompt: `읽는 법은 <span class="dim">· ${n.m}</span>${tag}`,
    choices: shuffle(picks.map(x => x === n.r ? { html: x, ok: true } : { html: x, ok: false, ...readNote(n.w, n.r, x, '') })) }
}
function buildNumQuiz(group, wrongKeys) { return pickKeys(wrongKeys, numKeys(group === 'all' ? 'all' : [group])).map(makeNumQuestion) }

// ───── 문제 키 하나로 문제 다시 만들기 (복습·모의고사) ─────
function keyMode(k) {
  if (/^(fk|hs|hg):/.test(k)) return 'kanji'
  if (/^(r|m|hk|nm|nw):/.test(k)) return 'kanji'
  if (/^g[abcfjo]:/.test(k)) return 'grammar'
  if (/^t[wmb]:/.test(k)) return 'talk'
  if (/^o[mwf]:/.test(k)) return 'ono'
  return 'verb'
}
function questionFromKey(k) {
  try {
    const mode = keyMode(k)
    let q
    if (k.startsWith('hg:')) q = typeof makeSplitQuestion === 'function' ? makeSplitQuestion(k) : null
    else if (k.startsWith('hs:')) q = typeof makeHansoriQuestion === 'function' ? makeHansoriQuestion(k) : null
    else if (k.startsWith('fk:')) q = makeFriendQuestion(k)
    else if (k.startsWith('hk:')) q = makeHighKanjiQuestion(k)
    else if (/^n[mw]:/.test(k)) { if (!numById(k.split(':')[1])) return null; q = makeNumQuestion(k) }
    else if (mode === 'kanji') { const c = k.split(':')[1]; if (!KANJI[c]) return null; const pool = kanjiPool(KANJI[c].grade); q = k.startsWith('r:') ? makeReadQuestion(k, pool) : makeMeaningQuestion(k, pool) }
    else if (mode === 'grammar') { if (!grammarById(k.split(':')[1])) return null; q = makeGrammarQuestion(k) }
    else if (mode === 'talk') { if (!talkScene(k.split(':')[1])) return null; q = makeTalkQuestion(k) }
    else if (mode === 'ono') { if (!onoById(k.split(':')[1])) return null; q = makeOnoQuestion(k) }
    else { const id = k.split(':')[0]; if (!wordById(id) && !(id.startsWith('vp_') && pairById(id.slice(3)))) return null; q = makeVerbQuestion(k) }
    if (!q) return null
    q.mode = mode
    return q
  } catch { return null }
}
// 마스터 별을 세는 단위: 문법은 문법 하나, 한자는 글자 하나, 회화는 문장 하나
function masterItem(k) {
  if (k.startsWith('fk:')) return 'f:' + k.slice(3)
  if (/^h[sg]:/.test(k)) return 's:' + k.slice(3)
  const p = k.split(':')
  if (/^(r|m):/.test(k)) return 'k:' + p[1]
  if (k.startsWith('hk:')) return 'h:' + p[1] + ':' + p[2]
  if (/^n[mw]:/.test(k)) return 'n:' + p[1]
  if (/^g/.test(p[0])) return 'g:' + p[1]
  if (/^t/.test(p[0])) return 't:' + p[1] + ':' + p[2]
  if (/^o/.test(p[0])) return 'o:' + p[1]
  return 'v:' + p[0]
}

// ───── JLPT 모의고사: 문자 10 · 문법 15 · 표현 5 ─────
const MOCK_KANJI = { N5: [1, 2], N4: [3, 4], N3: [5, 6, 7], N2: [8, 9], N1: [9, 10, 11, 12] }
function buildMock(level) {
  const tag = (q, sec) => { q.section = sec; return q }
  const grades = MOCK_KANJI[level]
  const kk = grades.flatMap(g => g >= 10 ? highKanjiKeys([HK_GRADE[g]]).filter(k => k.endsWith(':r'))
    : kanjiPool(g).flatMap(c => readIndexes(c, g).map(i => `r:${c}:${i}`)))
  const gk = GRAMMAR.filter(g => g.level === level).flatMap(grammarKeys).filter(k => /^g[fjo]:/.test(k))
  const talkN = ['N5', 'N4'].includes(level) ? 5 : 0   // 회화 문장은 기초 수준이라 N5·N4에만
  const tk = talkKeys('all').filter(k => /^t[wm]:/.test(k))
  const qs = [
    ...shuffle(kk).slice(0, 40).map(questionFromKey).filter(Boolean).slice(0, 10).map(q => tag(q, '문자')),
    ...shuffle(gk).slice(0, 60).map(questionFromKey).filter(Boolean).slice(0, 20 - talkN).map(q => tag(q, '문법')),
    ...shuffle(tk).slice(0, 40).map(questionFromKey).filter(Boolean).slice(0, talkN).map(q => tag(q, '표현')),
  ]
  return qs
}

// ───── 한국 소리로 읽기: 한국 한자음의 받침으로 일본 음독의 끝소리를 짐작한다 ─────
const SOUND = [
  { id: 'n', f: ['ㄴ', 'ㅁ'], name: 'ㄴ · ㅁ 받침', to: 'ん', end: /ん$/ },
  { id: 'l', f: ['ㄹ'], name: 'ㄹ 받침', to: 'つ · ち', end: /[つち]$/ },
  { id: 'k', f: ['ㄱ'], name: 'ㄱ 받침', to: 'く · き', end: /[くき]$/ },
  { id: 'ng', f: ['ㅇ'], name: 'ㅇ 받침', to: '길게 (う · い)', end: /(う|[えけせてねへめれげぜでべ]い)$/ },
  { id: 'p', f: ['ㅂ'], name: 'ㅂ 받침', to: '길게 う', end: /う$/ },
  { id: 'tt', f: [], name: '두 글자의 っ', to: 'っ' },
]
const FINALS = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ']
const INITIALS = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'
function koSound(c) { const m = KANJI[c] && KANJI[c].meaning.split(/[,·\/]/)[0].trim(); const h = m ? m[m.length - 1] : ''; return /[가-힣]/.test(h) ? h : '' }
function koFinal(h) { return FINALS[(h.charCodeAt(0) - 0xac00) % 28] || '' }
function koInitial(h) { return INITIALS[Math.floor((h.charCodeAt(0) - 0xac00) / 588)] }
// 두 글자 낱말이 두 음독을 그대로 이은 것인지 (학교처럼 소리가 바뀌는 말은 っ 수업에서만)
function onParts(w, r) {
  const [a, b] = [...w], A = KANJI[a].on.map(hira), B = KANJI[b].on.map(hira)
  for (const x of A) for (const y of B) if (x + y === r) return [x, y]
  return null
}
let SOUND_WORDS = null
function soundWords() {
  if (SOUND_WORDS) return SOUND_WORDS
  const out = {}, seen = new Set()
  for (const L of SOUND) out[L.id] = { rule: [], odd: [] }
  for (const c in KANJI) KANJI[c].examples.forEach(([w, r, m], i) => {
    const a = [...w], g = Math.max(...a.map(x => KANJI[x] ? KANJI[x].grade : 99))
    if (seen.has(w) || g > 9) return
    seen.add(w)
    const it = { w, r, m, g, key: `r:${c}:${i}` }
    if (a.length !== 2) return
    const h = a.map(koSound), p = onParts(w, r)
    if (h.some(x => !x) || readsOf(w).size > 1) return
    // 不(불·부)처럼 한국 소리가 둘인 글자와, 이미 아는 숫자 낱말은 뺀다
    if (a.some(x => '不北一二三四五六七八九十百千万楽易切復殺率度悪説更画便省降塞暴識宿洞拓沈索参車茶糖宅数則刺布丹什拾契帖推狀状葉辰差衰食見貝炙覆'.includes(x))) return
    // 뜻풀이가 두 글자 한자어인데 한 글자만 소리가 다르면 (音楽 음락 ↔ 음악) 한국 소리를 잘못 안 것이다
    const k = koWord(h), ms = m.split(/[,·(]/).map(x => x.trim()).filter(x => /^[가-힣]{2}$/.test(x))
    if (ms.length && !ms.includes(k) && ms.some(x => (x[0] === k[0]) !== (x[1] === k[1]))) return
    if (p) for (const L of SOUND) for (const t of [0, 1]) {
      if (!L.f.includes(koFinal(h[t]))) continue
      ;(L.end.test(p[t]) ? out[L.id].rule : out[L.id].odd).push({ ...it, t, p, h })
    }
    const f = koFinal(h[0]), n = koInitial(h[1])
    if ((f === 'ㄱ' && 'ㄱㅎ'.includes(n)) || (f === 'ㄹ' && 'ㄱㅎㅅㅈㅊㄷㅌㅍ'.includes(n))) {
      const on = KANJI[a[0]].on.map(hira).find(x => x.length > 1 && r.startsWith(x.slice(0, -1) + 'っ'))
      if (on) { const rest = r.slice(on.length); out.tt.rule.push({ ...it, t: 0, p: [on, rest], h }) }
      else if (p) out.tt.odd.push({ ...it, t: 0, p, h })
    }
  })
  return (SOUND_WORDS = out)
}
// 일본어에 실제로 있는 음독 소리 (じょうけむ처럼 없는 소리를 보기에 넣지 않으려고)
let ON_SOUNDS = null
function onSounds() { return ON_SOUNDS || (ON_SOUNDS = new Set(Object.values(KANJI).flatMap(k => k.on.map(hira)))) }
// 한국인이 헷갈리기 쉬운 끝소리부터
const SOUND_ENDS = { n: ['う', 'つ', '', 'い', 'く', 'ち', 'き'], l: ['く', 'ん', '', 'う', 'い', 'き'], k: ['つ', 'う', 'ん', '', 'い', 'ち'], ng: ['ん', '', 'く', 'つ', 'い', 'う', 'き'], p: ['つ', '', 'ん', 'く', 'い'] }
// 보기 4개: 정답과, 그 글자의 끝소리만 다른 실제 음독 3개
function soundChoices(L, it) {
  const all = [...it.w].map(c => KANJI[c].on.map(hira)), real = new Set([...readsOf(it.w)])
  for (const x of all[0]) for (const y of all[1]) if (L.id !== 'tt') real.add(x + y)
  const bad = []
  const add = x => { if (x !== it.r && !real.has(x) && !bad.includes(x)) bad.push(x) }
  if (L.id === 'tt') {
    const [on, pRest] = it.p, s = on.slice(0, -1), H = Object.fromEntries(Object.entries(HALF).map(([x, y]) => [y, x])), rest = (H[pRest[0]] || pRest[0]) + pRest.slice(1)
    add(on + rest)
    if (onSounds().has(s)) add(s + rest)
    for (const e of ['ん', 'う', 'つ', 'く', 'ち', 'い']) if (onSounds().has(s + e) && s + e !== on) add(s + e + rest)
  } else {
    const own = it.p[it.t], head = own.slice(0, -1)
    const put = e => { if (head && onSounds().has(head + e) && head + e !== own) { const q = it.p.slice(); q[it.t] = head + e; add(q.join('')) } }
    for (const e of SOUND_ENDS[L.id]) put(e)
    // ㅂ은 끝소리를 바꾼 실제 음독이 적어, 이 글자 · 다른 글자 · 둘 다 바꾼 2×2로 만든다
    if (L.id === 'p') {
      const o = 1 - it.t, p2 = it.p[o], alt = (x, es) => x.length < 2 ? [] : es.map(e => x.slice(0, -1) + e).filter(y => y && y !== x && onSounds().has(y))
      const mine = shuffle(alt(own, SOUND_ENDS.p)), also = shuffle([...alt(p2, ['ん', 'う', 'い', 'つ', 'く', '']), ...[VOICE_ON[p2[0]], VOICE_OFF[p2[0]]].filter(Boolean).map(v => v + p2.slice(1)).filter(y => onSounds().has(y)), ...[p2 + 'う', p2 + 'ん'].filter(y => onSounds().has(y))])
      for (const x of mine) for (const y of also) {
        const a = it.p.slice(), b = it.p.slice(), c = it.p.slice(); a[it.t] = x; b[o] = y; c[it.t] = x; c[o] = y
        const t = [a, b, c].map(z => z.join(''))
        if (new Set([it.r, ...t]).size === 4 && !t.some(z => real.has(z))) return t
      }
      return null
    }
  }
  return bad.length >= 3 ? bad.slice(0, 3) : null
}
// 두음법칙: 낱말 첫소리의 ㄹ·ㄴ (력사 → 역사)
function koWord(h) {
  const code = h[0].charCodeAt(0) - 0xac00, ini = Math.floor(code / 588), v = Math.floor((code % 588) / 28), y = [2, 3, 6, 7, 12, 17, 20].includes(v)
  const to = ini === 5 ? (y ? 11 : 2) : ini === 2 && y ? 11 : ini
  // 모음이나 ㄴ 뒤의 렬·률은 열·율 (비렬 → 비열)
  const b = '렬률'.includes(h[1]) && ['', 'ㄴ'].includes(koFinal(h[0])) ? { 렬: '열', 률: '율' }[h[1]] : h[1]
  return String.fromCharCode(0xac00 + to * 588 + code % 588) + b
}
function soundWhy(L, it) {
  const c = [...it.w][it.t]
  return L.id === 'tt' ? `${[...it.w][0]} ${it.h[0]} + ${[...it.w][1]} ${it.h[1]}: ${it.p[0].slice(-1)} → っ` : `${c} ${it.h[it.t]}(${koFinal(it.h[it.t])}) → ${it.p[it.t]}`
}
function makeSoundQuestion(L, it, quiet) {
  const bad = soundChoices(L, it)
  if (!bad) return null
  return { key: it.key, mode: 'kanji', quiet, word: it.w,
    head: wordCells(it.w), prompt: `읽는 법은 <span class="dim">· ${it.m === koWord(it.h) ? it.m : `${it.m} (${koWord(it.h)})`}</span>`,
    choices: shuffle([it.r, ...bad].map(x => x === it.r ? { html: x, ok: true } : { html: x, ok: false, ...readNote(it.w, it.r, x, '') })),
    right: soundWhy(L, it), wrong: `${it.w} = ${it.r} · ${soundWhy(L, it)}`,
    review: `<span class="jp" lang="ja"><ruby>${it.w}<rt>${it.r}</rt></ruby></span><span class="dim">${it.m}</span>` }
}

function soundById(id) { return SOUND.find(x => x.id === id) }
// 쉬운 학년부터, 아직 풀어 보지 않은 낱말로 n개. 같은 한자가 겹치지 않게
function soundPick(L, n, skip) {
  const ok = shuffle(soundWords()[L.id].rule.filter(it => !skip.has(it.w) && soundChoices(L, it)))
  const easy = [...ok.filter(x => x.g <= 6), ...ok.filter(x => x.g > 6)], out = [], used = new Set()
  for (const it of easy) { const c = [...it.w][it.t]; if (out.length < n && !used.has(c) && !used.has(it.w)) { out.push(it); used.add(c); used.add(it.w) } }
  for (const it of easy) if (out.length < n && !used.has(it.w)) { out.push(it); used.add(it.w) }
  return out
}
// 규칙이 통하지 않는 문제: 훈독 낱말과 예외. 규칙을 아무 데나 쓰지 않게 처음부터 섞는다
function soundOdd(L, n) {
  const chars = new Set(soundWords()[L.id].rule.filter(x => x.g <= 6).map(x => [...x.w][x.t]))
  const kun = []
  for (const c of chars) KANJI[c].examples.forEach(([w, r], i) => {
    const base = KANJI[c].kun.map(k => k.split(/[(.（]/)[0])
    if (base.some(b => b && r.startsWith(b)) && (w === c || /^.[ぁ-ゖ]+$/.test(w)) && !KANJI[c].on.map(hira).includes(r)) kun.push({ key: `r:${c}:${i}`, note: '훈독이라 이 규칙이 통하지 않아요' })
  })
  const odd = soundWords()[L.id].odd.filter(x => x.g <= 6).map(x => ({ key: x.key, note: '규칙에서 벗어난 낱말이에요' }))
  return [...shuffle(odd).slice(0, 1), ...shuffle(kun)].slice(0, n).map(x => {
    const [, c] = x.key.split(':'), q = makeReadQuestion(x.key, kanjiPool(KANJI[c].grade))
    q.mode = 'kanji'; q.right = x.note; q.wrong = `${q.wrong.split(' · ')[0]} · ${x.note}`
    return q
  })
}

// ───── 점점 섞기: 처음 푸는 학기는 같은 종류끼리, 다음부터 점점 섞는다 ─────
// 문법은 처음부터 섞는 쪽이 오래 남아 늘 섞어 둔다. 졸업 시험도 늘 섞는다
function orderStage(list, tries) {
  if (tries >= 2) return list
  const kind = q => /^(r|m|hk):/.test(q.key) ? 0 : /^n[mw]:/.test(q.key) ? 1 : q.mode === 'verb' ? 2 : 3
  const fin = q => /^[rm]:/.test(q.key) ? koFinal(koSound(q.key.split(':')[1]) || '가') : ''
  const block = list.map((q, i) => ({ q, i })).sort((a, b) => kind(a.q) - kind(b.q) || (kind(a.q) === 0 ? fin(a.q).localeCompare(fin(b.q)) : 0) || a.i - b.i).map(x => x.q)
  if (tries === 0) return block
  const half = Math.ceil(list.length / 2)
  const head = shuffle(list).slice(0, half)
  return [...block.filter(q => head.includes(q)), ...shuffle(list.filter(q => !head.includes(q)))]
}

// ───── 닮은 한자어, 다른 뜻 (열쇠 "fk:愛人") ─────
function friendList() { return typeof FRIENDS === 'undefined' ? [] : FRIENDS }
function makeFriendQuestion(key) {
  const x = friendList().find(y => y[0] === key.slice(3))
  if (!x) return null
  const [w, r, m, trap, bad, jp, ko, note] = x, ex = `<span lang="ja">${gMark(jp)}</span> ${ko}`
  return { key, mode: 'kanji',
    head: `<div class="gq" lang="ja"><ruby>${w}<rt>${r}</rt></ruby></div>`, prompt: '일본어에서 뜻은',
    choices: shuffle([{ html: m, ok: true, ko: true }, { html: trap, ok: false, ko: true, why: '글자만 보고 짐작하기 쉬운 뜻이에요' }, ...bad.map(html => ({ html, ok: false, ko: true }))]),
    right: ex, wrong: `${w} = ${m} · ${note}<br>${ex}`,
    review: `<span class="jp" lang="ja"><ruby>${w}<rt>${r}</rt></ruby></span><span class="dim">${m}</span>` }
}
function buildFriendQuiz(wrong) { return pickKeys(wrong, friendList().map(x => 'fk:' + x[0])).map(makeFriendQuestion) }
