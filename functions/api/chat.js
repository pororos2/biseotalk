// POST /api/chat — 노이님 메시지를 D1에 저장하고, 골라진 멤버(피클이·뮤즈)가 답장한다.
//   본문: { text, target } 또는 { texts: [..], target }  target: '' (자동) | 'all' | 'pickle' | 'muse'
//   texts 는 카톡처럼 톡톡 보낸 여러 마디를 한 번에 넘길 때 쓴다 — 각 마디를 따로 저장하고 답장은 한 번에 만든다.
//   응답: { ok, user, users: [], replies: [], planned: [], failures: [], need_key, notice }
// 답장은 순서대로 만들어 D1 messages 에 저장되므로 새로고침해도 대화가 그대로 남는다.
// 여러 명이 답할 때는 한꺼번에 만들어, 뒤 순번이 시간에 걸려 빠지지 않게 한다(2026-12-10).
// 🤝 회의 요청("뮤즈랑 회의해서 … 짜와")은 모델에게 맡기지 않고 서버가 에이전트 방에 진짜 자동 회의를
//   열고(_lib/meeting-bridge.js) 소소(피클) 말풍선으로 안내한다. 진행 상황 질문은 실제 턴 상태를 답한다(2026-12-12).
import { guard, ok, readJson, requireSameOrigin, HttpError } from '../_lib/http.js';
import { insertMessage, listMessages } from '../_lib/messages.js';
import {
  USER_NAME,
  buildContents,
  isGreeting,
  isRoomCall,
  planReplyMembers,
  systemPrompt,
} from '../_lib/personas.js';
import { friendlyGeminiError, getGeminiKey } from '../_lib/gemini.js';
import { activeMembers } from '../_lib/members.js';
import { callMemberModel } from '../_lib/providers.js';
import { extractUrls, linksContext, readLinks } from '../_lib/links.js';
import { getMediaBase64, getMediaMeta } from '../_lib/media.js';
import {
  CHAT_SENDER,
  detectMeetingIntent,
  meetingStatusText,
  openMeetingForChat,
} from '../_lib/meeting-bridge.js';

const MAX_TEXT = 2000;
// 카톡처럼 짧게 답하라고 시켜도 모델이 길게 쓰는 경우가 있어 저장 길이도 묶어 둔다.
const MAX_REPLY = 900;
// Cloudflare Pages Function 실행 한도(30초)를 넘기지 않도록 답장 전체에 쓰는 시간을 묶는다. 링크 읽기(최대 5초)는 따로 뺐다.
const REPLY_BUDGET_MS = 18000;
const CONTEXT_LIMIT = 18;
// 한 번에 묶어 보낼 수 있는 마디 수 (연속 전송 대비)
const MAX_BATCH = 10;

const NO_KEY_NOTICE =
  'Gemini 키가 아직 없어서 답을 못 만들어요. 오른쪽 위 ☰ → ⚙️ 채팅방 설정 → Gemini 키 관리에서 AIza… 또는 AQ.… 키를 넣어 주시면 바로 답할게요. (aistudio.google.com 에서 카드 없이 무료 발급) 남겨 주신 말은 톡방에 저장해 두었어요.';
const ALL_RESTING_NOTICE =
  '지금은 모든 비서가 쉬는 중이에요. ☰ → ⚙️ 채팅방 설정 → 비서 멤버 관리에서 참여를 켜 주시면 바로 답할게요. 남겨 주신 말은 저장해 두었어요.';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function cleanReply(text, member) {
  let body = String(text || '').trim();
  // 모델이 "피클이: ..." 처럼 이름을 앞에 붙이는 경우를 걷어 낸다.
  const prefix = new RegExp(`^\\s*\\[?\\s*${member.name}\\s*\\]?\\s*[:：]\\s*`);
  body = body.replace(prefix, '').trim();
  if (body.length > MAX_REPLY) body = body.slice(0, MAX_REPLY).trim();
  return body;
}

// 목록을 부탁한 말인지 — 부탁했으면 불릿을 그대로 둔다.
function wantsList(text) {
  return /정리|목록|리스트|비교|단계|순서|스크립트|문구|항목|체크|몇\s*가지/.test(String(text || ''));
}

// 목록을 부탁하지 않았는데 불릿으로 늘어놓은 답은 마커만 지우고 대화체 한 문단으로 잇는다.
// (문장을 버리지는 않는다 — 정리가 필요한 답을 잘라 먹지 않도록.)
function softenReply(body, { allowList }) {
  if (allowList) return body;
  const bullet = /^(?:[-*•·‣–]|\d+[.)])\s*/;
  const lines = body.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length < 2) return body;
  if (!lines.some((line) => bullet.test(line))) return body;
  return lines
    .map((line) => line.replace(bullet, '').trim())
    .filter(Boolean)
    .join(' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

// 한 번 더 해 볼 만한 실패(일시적인 막힘)만 골라 낸다. 한도 초과(429)는 바로 다시 쏘지 않는다.
function worthRetry(result) {
  const code = String((result && result.code) || '').toUpperCase();
  return (
    code === 'UNAVAILABLE' ||
    code === 'INTERNAL' ||
    code === 'DEADLINE_EXCEEDED' ||
    code === 'OVERLOADED' ||
    code === 'EMPTY_REPLY' ||
    code === 'HTTP_0' ||
    code === 'HTTP_500' ||
    code === 'HTTP_502' ||
    code === 'HTTP_503' ||
    code === 'HTTP_504'
  );
}

// 방금 보낸 링크를 이어서 물을 때("직접 열어봐")도 그 링크를 다시 읽어 준다.
const FOLLOWUP_HINT = /(링크|열어|읽어|내용|요약|보여|봐줘)/;

function urlsInPlay(text, history) {
  const own = extractUrls(text);
  if (own.length) return own;
  if (!FOLLOWUP_HINT.test(text)) return [];
  const rows = (history || []).slice(-9, -1).reverse();
  for (const item of rows) {
    if (!item || item.sender !== USER_NAME) continue;
    const found = extractUrls(item.body || '');
    if (found.length) return found;
  }
  return [];
}

export const onRequestPost = guard(async ({ request, env }) => {
  if (!env.DB) throw new HttpError(500, 'no_db', 'D1 바인딩(DB)이 없습니다.');
  requireSameOrigin(request);

  const payload = await readJson(request);
  const target = String(payload.target || '').trim().toLowerCase();

  // 카톡처럼 톡톡 보낸 마디들 — 문자열이거나 { text, media_id } 형태로 온다.
  const rawTexts = Array.isArray(payload.texts)
    ? payload.texts
    : [{ text: payload.text, media_id: payload.media_id }];
  const entries = rawTexts
    .map((value) => {
      if (typeof value === 'string') return { text: value.trim(), mediaId: '' };
      const src = value || {};
      return {
        text: String(src.text == null ? '' : src.text).trim(),
        mediaId: String(src.media_id || src.mediaId || '').trim().slice(0, 64),
      };
    })
    .filter((entry) => entry.text || entry.mediaId)
    .slice(0, MAX_BATCH);
  if (!entries.length) throw new HttpError(400, 'empty_text', '보낼 말을 적어 주세요.');
  if (entries.some((entry) => entry.text.length > MAX_TEXT)) {
    throw new HttpError(400, 'too_long', `한 번에 ${MAX_TEXT}자까지 보낼 수 있어요.`);
  }

  const users = [];
  for (const entry of entries) {
    users.push(
      await insertMessage(env, {
        kind: 'message',
        sender: USER_NAME,
        body: entry.text,
        mediaId: entry.mediaId,
      }),
    );
  }
  const user = users[users.length - 1];
  // 멤버를 고르고 답장을 만들 때는 이번에 보낸 마디들을 한 덩어리로 본다.
  const text = entries.map((entry) => entry.text).filter(Boolean).join('\n');
  const mediaIds = entries.map((entry) => entry.mediaId).filter(Boolean).slice(-2);

  // 🤝 회의 요청은 모델에게 맡기지 않고 서버가 실제 에이전트 방 회의를 연다(2026-12-12).
  //    예전에는 Gemini 가 "회의 중이에요"라고 말만 하고 muse_chat_items 에는 아무것도 없었다.
  //    사진·영상에 붙인 짧은 말은 회의 요청으로 보지 않는다.
  const intent = mediaIds.length ? { action: 'none' } : detectMeetingIntent(text);
  if (intent.action === 'create' || intent.action === 'status') {
    let opened = null;
    let body = '';
    if (intent.action === 'create') {
      opened = await openMeetingForChat(env, { text, turns: intent.turns, topic: intent.topic });
      body = opened.reply;
    } else {
      body = await meetingStatusText(env);
    }
    if (body) {
      const saved = await insertMessage(env, { kind: 'message', sender: CHAT_SENDER, body });
      return ok({
        user,
        users,
        replies: [saved],
        planned: [],
        failures: [],
        need_key: false,
        notice: null,
        meeting_reply: true,
        meeting: opened ? opened.meeting : null,
        meeting_created: !!(opened && opened.created),
      });
    }
  }

  // 지금 답할 수 있는 멤버(기본 3명 + 초대한 비서 중 '참여 ON'만)
  const pool = await activeMembers(env);
  const key = await getGeminiKey(env);
  const members = planReplyMembers(text || '사진 보냈어', target, pool);
  const planned = members.map((m) => ({ key: m.key, name: m.name, tone: m.tone }));

  const allNeedSharedKey = members.length > 0 && members.every((m) => (m.provider || 'gemini') === 'gemini' && !m.custom);
  if (!pool.length || (!key && allNeedSharedKey)) {
    return ok({
      user,
      users,
      replies: [],
      planned,
      failures: [],
      need_key: !pool.length ? false : true,
      notice: pool.length
        ? { sender: '소소 (피클)', tone: 'pickle', body: NO_KEY_NOTICE }
        : { sender: '소소 (피클)', tone: 'pickle', body: ALL_RESTING_NOTICE },
    });
  }

  const everyone = members.length > 1;
  const greeting = everyone && isGreeting(text);
  const roomCall = everyone && (isRoomCall(text) || greeting || target === 'all');

  // 노이님이 붙인 링크는 서버가 대신 열어 본문을 읽는다 — 멤버들이 "링크를 열 수 없다"고 하지 않게.
  const history = await listMessages(env);
  const urls = urlsInPlay(text, history);
  const links = urls.length ? await readLinks(urls) : [];
  const linkBlock = links.length ? linksContext(links) : '';

  // 노이님이 붙인 사진·영상 — 사진은 inlineData 로 그대로, 영상은 서버가 뽑은 장면 이미지들로 보낸다.
  const mediaParts = [];
  const mediaNotes = [];
  for (const mediaId of mediaIds) {
    const meta = await getMediaMeta(env, mediaId);
    if (!meta) continue;
    if (meta.kind === 'image') {
      const base64 = await getMediaBase64(env, mediaId);
      if (base64) {
        mediaParts.push({ inlineData: { mimeType: meta.mime || 'image/jpeg', data: base64 } });
        mediaNotes.push(
          `노이님이 사진을 하나 붙였다(위 이미지${meta.width && meta.height ? ` · ${meta.width}×${meta.height}` : ''}). 사진에 실제로 보이는 것만 보고 답한다.`,
        );
      }
    } else {
      let frames = 0;
      const usable = (meta.thumbs || []).filter(
        (thumb) => typeof thumb === 'string' && thumb.length > 3000,
      );
      for (const thumb of usable.slice(0, 3)) {
        const matched = /^data:(image\/[a-z+]+);base64,([\s\S]+)$/i.exec(String(thumb));
        if (!matched) continue;
        mediaParts.push({ inlineData: { mimeType: matched[1], data: matched[2] } });
        frames += 1;
      }
      // 장면을 제대로 못 뽑았으면(새까만 프레임) 8MB 이하일 때 영상 자체를 넘긴다.
      let sentVideo = false;
      if (!frames && Number(meta.byte_size) > 0 && Number(meta.byte_size) <= 8 * 1024 * 1024) {
        const base64 = await getMediaBase64(env, mediaId);
        if (base64) {
          mediaParts.push({ inlineData: { mimeType: meta.mime || 'video/mp4', data: base64 } });
          sentVideo = true;
        }
      }
      mediaNotes.push(
        sentVideo
          ? `노이님이 영상(${meta.duration ? Math.round(meta.duration) + '초' : '짧은 영상'})을 붙였다. 위 영상 파일을 직접 보고 장면을 파악해 답한다.`
          : `노이님이 영상(${meta.duration ? Math.round(meta.duration) + '초' : '짧은 영상'})을 붙였다.${frames ? ` 바로 위 이미지 ${frames}장은 그 영상의 장면들이다 — 장면에 보이는 것만 근거로 답한다.` : ' 장면 이미지는 없다. 영상을 볼 수 없다고 하지 말고, 어떤 장면인지 짧게 물어 다시 보내 달라고 하되 큰일처럼 말하지 않는다.'}`,
      );
    }
  }
  const mediaBlock = mediaNotes.join('\n');

  const deadline = Date.now() + REPLY_BUDGET_MS;

  // 멤버별로 한 번에 만들어 둔다 — 순서대로 부르면 앞 답장이 느릴 때 뒤 멤버가 빠진다.
  const askOne = async (member) => {
    const memberPrompt = !everyone
      ? ''
      : greeting
        ? `노이님이 방 전체에 인사만 건넸다. '${member.name}'인 너도 한 문장으로 짧게 인사로 받아 준다.`
        : `노이님이 방 전체(셋)에게 말을 걸었다. '${member.name}'인 네가 지금 답한다. 다른 둘도 함께 답하니, 네 역할에서 할 말 한 가지만 카톡처럼 1~2문장으로 짧게 보탠다.`;
    const extraUserText = [linkBlock, mediaBlock, memberPrompt].filter(Boolean).join('\n\n');
    const contents = buildContents(history, { limit: CONTEXT_LIMIT, extraUserText, extraUserParts: mediaParts });
    const system = systemPrompt(member, { roomCall, greeting });

    let last = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (attempt > 0 && deadline - Date.now() < 6000) break;
      last = await callMemberModel(env, member, { system, contents, maxTokens: 400, deadline });
      if (last && last.ok) return { member, result: last };
      if (!worthRetry(last)) break;
      await sleep(400);
    }
    return { member, result: last };
  };

  const settled = await Promise.all(members.map((member) => askOne(member)));

  // 저장은 멤버 순서대로 — 대화에 늘 피클이 → 뮤즈 차례로 남게 한다.
  const replies = [];
  const failures = [];
  const allowList = wantsList(text);

  for (const { member, result } of settled) {
    if (!result || !result.ok) {
      failures.push({
        name: member.name,
        message: (result && result.message) || friendlyGeminiError(result && result.code),
      });
      continue;
    }
    const body = softenReply(cleanReply(result.text, member), { allowList });
    if (!body) {
      failures.push({ name: member.name, message: '빈 답이 와서 남기지 않았어요.' });
      continue;
    }
    const saved = await insertMessage(env, { kind: 'message', sender: member.sender || member.name, body });
    replies.push(saved);
  }

  const needKey = failures.some((f) => /키/.test(f.message)) && replies.length === 0;
  return ok({
    user,
    users,
    replies,
    planned,
    failures,
    need_key: needKey,
    notice: needKey
      ? { sender: '소소 (피클)', tone: 'pickle', body: failures[0].message || NO_KEY_NOTICE }
      : null,
  });
});
