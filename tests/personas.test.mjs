// personas.js 자체 점검 — `node tests/personas.test.mjs`
// (프로젝트에 package.json 이 없어 .js 를 ESM 으로 바로 import 할 수 없어, 소스를 data URL 로 읽어 검사한다.)
//
// 2026-12-11 사용자 결정으로 키링이(몽이)는 방에서 내보냈다 — 지금 방은 피클이·뮤즈 둘이다.
// 키링이의 정의는 지난 말풍선 표시용으로만 남고(planReplyMembers 는 절대 고르지 않는다), 아래 기대값도 둘 기준이다.
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../functions/_lib/personas.js', import.meta.url), 'utf8');
const mod = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const { planReplyMembers, parseMentions, buildContents, systemPrompt, isRoomCall, isGreeting, MEMBERS, ACTIVE_MEMBERS } = mod;

const ALL = ['피클이', '뮤즈'];

const cases = [
  // 방 전체를 부르는 말 — '전체' 칩 없이도 둘이 다 답한다.
  ['애들아 안녕', '', ALL],
  ['얘들아 뭐해', '', ALL],
  ['애들 뭐 먹을래', '', ALL],
  ['다들 잘 지냈어?', '', ALL],
  ['모두 모여봐', '', ALL],
  ['여러분 오늘 뭐 하지', '', ALL],
  ['전체 회의 시작하자', '', ALL],
  ['셋 다 대답해줘', '', ALL],
  ['다 같이 의논하자', '', ALL],
  ['팀원들 불러줘', '', ALL],
  // 인사만 건넨 말
  ['안녕', '', ALL],
  ['하이', '', ALL],
  ['반가워', '', ALL],
  ['애들아 안녕!', '', ALL],
  // 한 사람을 부른 경우 · 방 전체 호출이 아닌 경우
  ['안녕 소소야', '', ['피클이']],
  ['전체적으로 분위기 어때', '', ['피클이']],
  ['하이닉스 주가 알려줘', '', ['피클이']],
  ['@피클이 오늘 일정 정리해줘', '', ['피클이']],
  ['@뮤즈 이 향수 어때?', '', ['뮤즈']],
  ['소소 오늘 뭐 할까', '', ['피클이']],
  ['비비야 요즘 인스타 트렌드 알려줘', '', ['뮤즈']],
  ['소소가 정리해줄래', '', ['피클이']],
  ['소소한 얘기인데 비비큐 갈까', '', ['피클이']],
  ['향수 최저가 비교해줘', '', ['뮤즈']],
  ['정리해줘', '', ['피클이']],
  ['전화로 문의하고 향수도 비교해줘', '', ['뮤즈']],
  ['뭐든 좋아', 'all', ALL],
  ['뭐든 좋아', 'muse', ['뮤즈']],
  ['뭐든 좋아', 'pickle', ['피클이']],
  // 내보낸 멤버는 어떤 경로로도 답하지 않는다
  ['@키링이 구독 해지 전화 스크립트 짜줘', '', ['피클이']],
  ['몽이한테 물어볼게', '', ['피클이']],
  ['@피클이 그리고 @몽이 둘 다', '', ['피클이']],
  ['뭐든 좋아', 'keyring', ['피클이']],
];

let failed = 0;
for (const [text, target, expected] of cases) {
  const got = planReplyMembers(text, target).map((m) => m.name);
  const pass = got.join(',') === expected.join(',');
  if (!pass) failed += 1;
  console.log(`${pass ? '✓' : '✗'} "${text}" (${target || 'auto'}) → ${got.join(', ') || '(없음)'}`);
}

// 멤버 목록 자체 — 활성 2명, 키링이는 retired 로만 남는다
const activeOk = ACTIVE_MEMBERS.length === 2
  && ACTIVE_MEMBERS.some((m) => m.key === 'pickle')
  && ACTIVE_MEMBERS.some((m) => m.key === 'muse')
  && !ACTIVE_MEMBERS.some((m) => m.key === 'keyring');
console.log(`${activeOk ? '✓' : '✗'} 활성 멤버 ${ACTIVE_MEMBERS.map((m) => m.name).join(', ')} (${ACTIVE_MEMBERS.length}명)`);
if (!activeOk) failed += 1;

const retiredOk = MEMBERS.some((m) => m.key === 'keyring' && m.retired === true);
console.log(`${retiredOk ? '✓' : '✗'} 키링이는 retired 로만 남음`);
if (!retiredOk) failed += 1;

const neverKeyring = ['애들아 안녕', '안녕', '@키링이', '몽이 불러', '전화 문의', '뭐든 좋아']
  .every((text) => !planReplyMembers(text, 'all').some((m) => m.key === 'keyring'));
console.log(`${neverKeyring ? '✓' : '✗'} 어떤 말에도 키링이가 답하지 않음`);
if (!neverKeyring) failed += 1;

const roomFlags = [
  ['애들아 안녕', true, true],
  ['다들 뭐해', true, false],
  ['안녕', false, true],
  ['소소 오늘 뭐 할까', false, false],
  ['전체적으로 분위기 어때', false, false],
];
for (const [text, room, greet] of roomFlags) {
  const pass = isRoomCall(text) === room && isGreeting(text) === greet;
  if (!pass) failed += 1;
  console.log(`${pass ? '✓' : '✗'} "${text}" → 방전체호출 ${isRoomCall(text)} · 인사 ${isGreeting(text)}`);
}

const mentionNames = parseMentions('@피클이 그리고 @뮤즈 둘 다').map((m) => m.name).join(',');
console.log(`${mentionNames === '피클이,뮤즈' ? '✓' : '✗'} 멘션 두 명 → ${mentionNames || '(없음)'}`);
if (mentionNames !== '피클이,뮤즈') failed += 1;

const ghostMention = parseMentions('@몽이 @키링이').length;
console.log(`${ghostMention === 0 ? '✓' : '✗'} 내보낸 멤버 멘션은 잡히지 않음 (${ghostMention}건)`);
if (ghostMention !== 0) failed += 1;

const contents = buildContents(
  [
    { kind: 'agenda', sender: '노이님', title: '강릉 숙소', body: '' },
    { kind: 'message', sender: '피클이', body: '확인해 볼게요' },
    { kind: 'message', sender: '노이님', body: '@뮤즈 향수도' },
  ],
  { limit: 18 },
);
const okShape = contents[0].role === 'user' && contents.some((t) => t.role === 'model') && contents.at(-1).role === 'user';
console.log(`${okShape ? '✓' : '✗'} contents 첫 턴 user · 마지막 user · 멤버 답장 포함 (${contents.length}턴)`);
if (!okShape) failed += 1;

const prompt = systemPrompt({ key: 'pickle', name: '피클이', nick: '소소', role: '메인 비서', lines: ['규칙'] });
const okPrompt = prompt.includes('소소') && prompt.includes('피클이');
console.log(`${okPrompt ? '✓' : '✗'} 시스템 프롬프트에 이름·닉네임 포함`);
if (!okPrompt) failed += 1;

console.log(failed ? `\n${failed}개 실패` : '\n전부 통과');
process.exit(failed ? 1 : 0);
