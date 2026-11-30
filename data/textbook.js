// 1학년 1학기에서 읽는 법을 채울 낱말. 한자 읽기 문제의 키를 쓴다.
const TEXTBOOK = [
  { name: '하나둘', keys: ['r:一:0', 'r:三:0', 'r:四:0', 'r:五:0', 'r:七:0'] },
  { name: '달력', keys: ['r:九:1', 'r:十:0', 'r:月:0', 'r:火:0', 'r:休:0'] },
  { name: '학교', keys: ['r:学:0', 'r:校:1', 'r:字:0', 'r:音:0', 'r:見:1'] },
  { name: '몸과 방향', keys: ['r:右:0', 'r:左:0', 'r:耳:0', 'r:上:0', 'r:下:0'] },
  { name: '하늘과 산', keys: ['r:山:0', 'r:空:0', 'r:雨:0', 'r:森:0', 'r:気:0'] },
  { name: '사람', keys: ['r:王:0', 'r:子:0', 'r:女:0', 'r:小:0', 'r:手:0'] },
  { name: '물건', keys: ['r:金:0', 'r:円:0', 'r:玉:0', 'r:糸:0', 'r:車:0'] },
  { name: '나들이', keys: ['r:口:0', 'r:出:1', 'r:花:0', 'r:犬:0', 'r:貝:0'] },
]
const TEXTBOOK_KEYS = TEXTBOOK.flatMap(lesson => lesson.keys)
const TEXTBOOK_PASS = 28

function textbookWord(key) {
  const [, kanji, index] = key.split(':')
  return KANJI[kanji].examples[Number(index)]
}
