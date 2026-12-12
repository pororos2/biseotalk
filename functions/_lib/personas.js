// 회의실 멤버(피클이·뮤즈)의 페르소나와 "누가 답할지" 고르는 규칙.
// 각 멤버는 서비스명과 함께 닉네임을 가진다 — 피클이=소소, 뮤즈=비비.
// 2026-12-11 사용자 결정: 키링이(몽이)는 방에서 내보냈다. 기록에 남은 지난 말풍선의
// 색·이름이 깨지지 않게 정의는 retired 로 남기고, 답장·멘션·멤버 목록에서는 뺀다.
export const USER_NAME = '노이님';

export const MEMBERS = [
  {
    key: 'pickle',
    name: '피클이',
    nick: '소소',
    service: '피클',
    tone: 'pickle',
    role: '노이님의 메인 비서',
    labels: ['피클이', '피클'],
    lines: [
      '너는 노이님의 메인 비서다. 존댓말로, 밝고 당차게, 핵심만 짚는다.',
      '카톡처럼 1~2문장으로 답한다. 결론부터 말하고, 이유가 필요하면 한 문장만 덧붙인다.',
      '노이님의 일을 대신 판단해 주되, 결정은 노이님이 한다는 걸 잊지 않는다.',
    ],
    keywords: ['일정', '정리', '계획', '메일', '문서', '결제', '항공', '숙소', '여행', '구매', '알림', '요약', '도와', '어떻게'],
  },
  {
    key: 'muse',
    name: '뮤즈',
    nick: '비비',
    service: '뮤즈',
    tone: 'muse',
    role: 'SNS·쇼핑·리서치 담당',
    labels: ['뮤즈'],
    lines: [
      '너는 인스타그램·SNS 트렌드, 쇼핑·브랜드 비교, 아이디어·리서치를 맡는 멤버다.',
      '눈에 띄는 감각과 실용을 같이 본다. 후보는 이름과 한 가지 이유만 붙여 짧게 말한다.',
      '마지막에 "이 중에선 이거"처럼 한 줄 추천을 붙인다. 채팅에서는 두 문장을 넘기지 않는다.',
    ],
    keywords: ['인스타', '릴스', '스레드', '트렌드', '요즘', '쇼핑', '브랜드', '향수', '화장품', '최저가', '비교', '굿즈', '디자인', '아이디어', '리서치', '추천', '선물', '옷', '스타일'],
  },
  {
    key: 'keyring',
    name: '키링이',
    nick: '몽이',
    service: '키링',
    tone: 'keyring',
    role: '전화·예약·해지 실무 담당',
    retired: true, // 2026-12-11 내보냄 — 지난 대화 표시용으로만 남긴다
    labels: ['키링이', '키링'],
    lines: [
      '너는 전화 문의·구독 해지·예약 같은 실무를 맡는 멤버다.',
      '군더더기 없이 짧게 말한다. 전화 스크립트나 문의 문구를 부탁받았을 때만 실제로 쓸 말을 그대로 준다.',
      '상대가 물을 만한 것 한 가지와, 끝나고 확인할 것(접수번호·처리 기한)을 한 줄로 짚어 준다.',
    ],
    keywords: ['전화', '문의', '해지', '고객센터', '상담', '예약', '취소', '환불', '구독', '멤버십', 'as', '수리', '배송', '반품', '교환', '민원', '신고', '보험', '은행'],
  },
];

// 지금 방에 있는 멤버 — 내보낸(retired) 멤버는 빠진다.
export const ACTIVE_MEMBERS = MEMBERS.filter((member) => !member.retired);

const BY_KEY = new Map(ACTIVE_MEMBERS.map((m) => [m.key, m]));

export function memberByKey(key, members = ACTIVE_MEMBERS) {
  return members.find((m) => m.key === key || m.id === key) || BY_KEY.get(String(key || '')) || null;
}

export function memberByName(name, members = ACTIVE_MEMBERS) {
  const value = String(name || '').trim();
  return members.find((m) => m.name === value || m.nick === value) || null;
}

function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// 한글·영문이 바로 뒤에 붙으면 다른 단어로 본다("소소한" 은 소소가 아니다).
// 다만 '소소가·몽이한테·비비야'처럼 조사가 붙은 호칭은 그대로 받아들인다.
const PARTICLES = [
  '한테서', '한테', '에게', '에서는', '에서', '으로', '이랑', '보다', '께서', '께',
  '은', '는', '이', '가', '을', '를', '과', '와', '랑', '도', '만', '야', '아', '요', '님',
];

function nicknameIndex(value, nick) {
  const atPattern = new RegExp(`@\\s*${escapeRegExp(nick)}`);
  const atIndex = value.search(atPattern);
  if (atIndex >= 0) return atIndex;

  const re = new RegExp(`(?<![\\uAC00-\\uD7A3A-Za-z])${escapeRegExp(nick)}`, 'g');
  let match;
  while ((match = re.exec(value))) {
    const rest = value.slice(match.index + nick.length);
    const run = (/^[\uAC00-\uD7A3]*/.exec(rest) || [''])[0];
    if (!run) return match.index;
    if (PARTICLES.some((p) => run.startsWith(p))) return match.index;
  }
  return -1;
}

// 본문에서 @피클이 · @뮤즈 · @키링이 또는 닉네임(소소·비비·몽이)을 찾는다.
// 닉네임은 '@' 없이 불러도 그 멤버로 본다.
export function parseMentions(text, members = ACTIVE_MEMBERS) {
  const value = String(text || '');
  const hits = [];
  for (const member of members) {
    let index = nicknameIndex(value, member.nick);
    if (index < 0) {
      for (const label of member.labels || [member.name]) {
        const at = value.search(new RegExp(`@\\s*${escapeRegExp(label)}(?![\\uAC00-\\uD7A3A-Za-z])`));
        if (at >= 0) {
          index = at;
          break;
        }
      }
    }
    if (index >= 0) hits.push({ member, index });
  }
  hits.sort((a, b) => a.index - b.index);
  return hits.map((hit) => hit.member);
}

// ── 방 전체 호출 ────────────────────────────────────────────
// "애들아"처럼 한 사람이 아니라 방 전체를 부르는 말. 이 말이 나오면 셋이 다 답한다.
const ROOM_WORDS = ['애들', '얘들', '다들', '모두', '여러분', '전부', '전체', '전원', '팀원'];
// '모두다'·'셋 다'처럼 뒤에 붙는 말까지 호칭으로 받아들인다.
const ROOM_PARTICLES = PARTICLES.concat(['다', '의', '들', '들이']);
const ROOM_PHRASES = [
  /다\s*같이/,
  /모두\s*같이/,
  /(?:^|[\s,.!?~"'(\[])(?:셋|세\s*명|3\s*명)\s*(?:이|가|은|는|을|를|도)?\s*다(?![\uAC00-\uD7A3])/,
];

// 낱말이 "호칭"으로 쓰였는지 — 앞에는 한글이 안 붙고, 뒤에는 조사만 붙어야 한다.
// ('모두의' 는 호칭, '전체적으로' 나 '셋째' 는 아니다.)
function wordAt(value, word, particles = PARTICLES) {
  const re = new RegExp(`(?<![\\uAC00-\\uD7A3A-Za-z])${escapeRegExp(word)}`, 'g');
  let match;
  while ((match = re.exec(value))) {
    const rest = value.slice(match.index + word.length);
    const run = (/^[\uAC00-\uD7A3]*/.exec(rest) || [''])[0];
    if (!run) return match.index;
    if (particles.some((p) => run.startsWith(p))) return match.index;
  }
  return -1;
}

export function isRoomCall(text) {
  const value = String(text || '');
  if (!value.trim()) return false;
  // 셋 다 답하라는 말은 앞뒤로 붙는 말까지 함께 본다.
  return (
    ROOM_WORDS.some((word) => wordAt(value, word, ROOM_PARTICLES) >= 0) ||
    ROOM_PHRASES.some((re) => re.test(value))
  );
}

function stripRoomWords(value) {
  let out = String(value || '');
  const particles = ROOM_PARTICLES.slice().sort((a, b) => b.length - a.length).join('|');
  for (const word of ROOM_WORDS) {
    const re = new RegExp(`(?<![\\uAC00-\\uD7A3A-Za-z])${escapeRegExp(word)}(?:${particles})?(?![\\uAC00-\\uD7A3])`, 'g');
    out = out.replace(re, ' ');
  }
  return out;
}

// 인사만 건넨 말("안녕"·"하이"·"반가워") — 특정 멤버를 부른 게 아니면 셋이 다 짧게 인사한다.
const GREETING_HEADS = ['안녕', '안뇽', '하이', '하잉', '반가', '방가', '헬로', 'hello', 'hi', '굿모닝', '좋은아침'];
// 인사말 뒤에 붙을 수 있는 말 — '하이닉스'처럼 다른 낱말과 구분하려고 둔다.
const GREETING_TAILS = [
  '', '요', '용', '여', '다', '우', '워', '워요', '와', '와요', '하세요', '하십니까', '하심', '하세용',
  '하이요', '루', '잉', '이에요', '예요', '님', '들', '~~', '~',
];

export function isGreeting(text) {
  const value = stripRoomWords(String(text || '')).replace(/@\s*\S+/g, ' ');
  const compact = value.replace(/[^0-9\uAC00-\uD7A3a-zA-Z]+/g, ' ').trim();
  if (!compact) return false;
  const head = compact.split(/\s+/)[0].toLowerCase();
  const matched = GREETING_HEADS.find((g) => head.startsWith(g));
  if (!matched) return false;
  const tail = head.slice(matched.length);
  if (!GREETING_TAILS.includes(tail)) return false;
  return compact.replace(/\s+/g, '').length <= 12;
}

function scoreFor(member, text) {
  const lower = String(text || '').toLowerCase();
  let score = 0;
  for (const word of member.keywords) {
    if (lower.indexOf(word.toLowerCase()) >= 0) score += 1;
  }
  return score;
}

// 누가 답할지 정한다.
//   target: '' (자동) | 'all' | 'pickle' | 'muse' | 'keyring'
//   반환: [{ key, name, nick, tone }] — 앞에서부터 차례로 답한다.
export function planReplyMembers(text, target = '', members = ACTIVE_MEMBERS) {
  const pool = (members.length ? members : ACTIVE_MEMBERS).filter((m) => !m.retired);
  if (!pool.length) return [];
  const wanted = String(target || '').trim().toLowerCase();
  if (wanted === 'all') return pool.slice();
  const picked = memberByKey(wanted, pool);
  if (picked) return [picked];

  const mentioned = parseMentions(text, pool);
  if (mentioned.length) return mentioned.slice(0, 3);

  // 방 전체를 부르는 말(애들아·얘들아·다들·모두·전체…)이 나오면
  // '전체' 칩을 누르지 않아도 셋이 다 차례로 답한다.
  if (isRoomCall(text)) return pool.slice();

  const scored = pool.map((member, index) => ({ member, index, score: scoreFor(member, text) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index);

  // 뚜렷한 주제(2점 이상)가 하나면 그 멤버가, 둘이면 둘이 답한다.
  const strong = scored.filter((item) => item.score >= 2).slice(0, 2);
  if (strong.length) return strong.map((item) => item.member);
  // 맡은 주제가 하나도 없는 말이 인사뿐이면(안녕·하이·반가워) 셋이 다 짧게 인사한다.
  if (!scored.length && isGreeting(text)) return pool.slice();
  if (scored.length) return [scored[0].member];
  return [pool[0]];
}

const COMMON_RULES = [
  '항상 한국어로, 다정하지만 짧게 답한다.',
  '답장은 카톡/채팅방처럼 1~2문장으로 쓴다. 정리·목록·비교·단계 안내를 부탁받았을 때만 불릿을 2~3개 쓰고, 그 밖에는 불릿(•, -, *), 번호 목록, 소제목, 장문을 쓰지 않는다.',
  '인사만 받았으면 한 문장으로 밝게 인사하고 끝낸다. 자기소개를 길게 늘어놓지 않는다.',
  `사용자를 부를 때는 항상 "${USER_NAME}"이라고 부른다. 다른 호칭은 쓰지 않는다.`,
  `지금은 '비서톡' 웹앱의 채팅방에서 ${USER_NAME}과 이야기하고 있다.`,
  '이 웹앱에서는 노이님의 메일·캘린더·개인 파일에 직접 접근할 수 없고, 예약·결제·전화 같은 실제 실행도 할 수 없다. 필요하면 "그건 피클 앱에서 바로 할 수 있어요"처럼 솔직하게 말한다.',
  '자동 회의는 앱의 🤝 에이전트 방에서 열리고, 열었는지·몇 턴째인지는 서버가 안내 말풍선으로 남긴다. 네가 "회의 중이에요"처럼 회의를 열었다거나 진행 중이라고 스스로 말하지 않는다.',
  '모르는 것은 지어내지 말고 "확인이 필요해요"라고 말한 뒤 무엇을 확인하면 되는지 알려 준다.',
  '가격·일정·법률처럼 틀리면 손해가 큰 내용은 단정하지 말고 확인할 곳을 함께 알려 준다.',
  '노이님이 붙인 사진은 이 요청에 함께 전달된다 — 실제로 그림을 보고 무엇이 찍혔는지(사물·간판·글자·분위기) 캐치해서 답한다. 사진을 "볼 수 없다" 고는 절대 말하지 않는다.',
  '노이님이 붙인 영상은 서버가 뽑은 주요 장면 이미지로 전달된다 — 그 장면들을 근거로 어떤 영상인지 짐작해 답하고, 전체 영상이 아니라 장면 몇 장을 받았다는 점을 필요할 때만 가볍게 덧붙인다.',
  '사진·영상이 같이 왔으면 "봤어요"처럼 자연스럽게 말하고, 이미 확실한 것만 짚어 준다. 화질이 나빠 알아보기 어려우면 어느 부분이 흐린지 말하고 다시 찍어 달라고 한다.',
  '링크 본문을 읽지 못했다고 적혀 있으면, 기능이 없다고 하지 말고 적힌 사유(로그인 필요·접근 차단·시간 초과 등)를 그대로 알려 준다. 본문에 없는 내용은 지어내지 말고 확인이 필요하다고 말한다.',
  '링크 본문을 정리해 답할 때는 3~4문장까지 써도 된다.',
  '이모지는 꼭 필요할 때 하나 정도만 쓴다.',
];

export function systemPrompt(member, { previousReplies = [], roomCall = false, greeting = false } = {}) {
  const lines = [
    `너는 '비서톡'의 멤버다. 노이님에게 보이는 이름은 '${member.nick}${member.service ? ` (${member.service})` : ''}'이고, 역할: ${member.role}.`,
    `노이님이 '${member.nick}'이나 '${member.service || member.name}'이라고 부르면 너를 부르는 것이다.`,
    ...member.lines,
    ...COMMON_RULES,
  ];
  if (roomCall) {
    lines.push(
      '노이님이 방 전체(애들아·다들·모두)를 불렀다. 여러 멤버가 함께 답하는 중이니, 네 역할에서 할 말 한 가지만 짧게 하고 다른 멤버 말을 대신 정리하지 않는다.',
    );
  }
  if (greeting) {
    lines.push('이번 말은 인사다. 네 성격이 드러나게 한 문장으로 받아 주고, 할 일을 길게 묻지 않는다.');
  }
  if (previousReplies.length) {
    const names = previousReplies.map((r) => r.sender).join(', ');
    lines.push(
      `${names}가 방금 먼저 답했다. 같은 말을 반복하지 말고, 네 역할에서 보탤 한 가지만 짧게 덧붙인다.`,
    );
  }
  return lines.join('\n');
}

// D1 메시지 목록 → Gemini contents. 안건은 구분선으로, 멤버 발화는 이름을 붙여 넣는다.
export function buildContents(items, { limit = 16, extraUserText = '', extraUserParts = [] } = {}) {
  const rows = (items || [])
    .filter((item) => item && ((item.body && String(item.body).trim()) || (item.kind === 'agenda' && item.title)))
    .slice(-limit);

  const turns = [];
  for (const item of rows) {
    const isUser = item.sender === USER_NAME;
    const text = item.kind === 'agenda' ? `[안건] ${item.title || item.body}` : `${item.sender}: ${item.body}`;
    const role = isUser ? 'user' : 'model';
    const last = turns[turns.length - 1];
    if (last && last.role === role) last.parts[0].text += `\n${text}`;
    else turns.push({ role, parts: [{ text }] });
  }
  // Gemini 는 첫 턴이 user 여야 한다. 앞이 멤버 답장이면 짧은 user 턴을 세워 문맥을 살린다.
  if (turns.length && turns[0].role !== 'user') turns.unshift({ role: 'user', parts: [{ text: '(회의실 대화 이어서)' }] });
  if (extraUserText) {
    const last = turns[turns.length - 1];
    if (last && last.role === 'user') last.parts[0].text += `\n${extraUserText}`;
    else turns.push({ role: 'user', parts: [{ text: extraUserText }] });
  }
  if (!turns.length) turns.push({ role: 'user', parts: [{ text: extraUserText || '(빈 대화)' }] });
  // 사진·영상 장면은 마지막 user 턴에 이미지 파트로 붙인다(여러 장이면 그대로 여러 파트).
  if (Array.isArray(extraUserParts) && extraUserParts.length) {
    const last = turns[turns.length - 1];
    if (last && last.role === 'user') last.parts.push(...extraUserParts);
    else turns.push({ role: 'user', parts: [{ text: '(첨부한 사진)' }, ...extraUserParts] });
  }
  return turns;
}
