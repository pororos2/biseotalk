/* 비서톡 — 실시간 채팅 화면과 D1 API 연동 */
(() => {
  'use strict';

  const DOC_URL =
    'https://docs.google.com/document/d/YOUR_DOC_ID/edit';

  // 서비스명(name) 아래에 각자의 닉네임(nick)을 함께 보여 준다 — 소소·비비로 불러도 알아듣는다.
  // 화면에는 '소소 (피클)' 처럼 닉네임을 앞에, 서비스명을 괄호로 작게 보여 준다.
  // DB 의 sender(피클이·뮤즈·키링이)는 그대로 두고 표시만 바꾼다.
  // 초대한 비서가 있으면 /api/members 가 내려주는 목록으로 바뀐다(아래 loadMembers).
  // 2026-12-11 사용자 결정: 키링이(몽이)는 방에서 내보냈다. 지금 방은 피클이·뮤즈 둘이다.
  // 지난 말풍선의 이름·색이 깨지지 않게 정의만 HISTORY_MEMBERS 에 남긴다(멤버 줄·칩·멘션에는 안 나옴).
  const BASE_MEMBERS = [
    { kind: 'base', key: 'pickle', name: '피클이', nick: '소소', service: '피클', tone: 'pickle', role: '일정·메일·행정' },
    { kind: 'base', key: 'muse', name: '뮤즈', nick: '비비', service: '뮤즈', tone: 'muse', role: 'SNS·트렌드·리서치' },
  ];
  const HISTORY_MEMBERS = [
    ...BASE_MEMBERS,
    { kind: 'base', key: 'keyring', name: '키링이', nick: '몽이', service: '키링', tone: 'keyring', role: '전화·예약·해지', retired: true },
  ];
  let MEMBERS = BASE_MEMBERS.slice();
  let MEMBERS_ALL = [];

  const AVATARS = {
    pickle:
      '<svg viewBox="0 0 36 36" width="26" height="26" aria-hidden="true"><path d="M5 12 C2 7, 8 4, 11 10" fill="#f7a8b8"/><path d="M31 12 C34 7, 28 4, 25 10" fill="#f7a8b8"/><circle cx="18" cy="20" r="11" fill="#7cd8e6"/><circle cx="14" cy="19" r="2" fill="#222"/><circle cx="22" cy="19" r="2" fill="#222"/><ellipse cx="11.5" cy="22" rx="2" ry="1.2" fill="#f59aa8"/><ellipse cx="24.5" cy="22" rx="2" ry="1.2" fill="#f59aa8"/><path d="M16 23 Q18 25 20 23" stroke="#222" stroke-width="1.4" fill="none" stroke-linecap="round"/></svg>',
    muse:
      '<img src="/assets/bibi-usagi.png" alt="비비" style="width:100%;height:100%;object-fit:cover;border-radius:50%;display:block;" />',
    keyring:
      '<svg viewBox="0 0 36 36" width="26" height="26" aria-hidden="true"><circle cx="18" cy="8" r="3" stroke="#d9922b" stroke-width="2" fill="none"/><circle cx="18" cy="20" r="10" fill="#ffb86c"/><circle cx="14.5" cy="19" r="1.8" fill="#222"/><circle cx="21.5" cy="19" r="1.8" fill="#222"/><ellipse cx="12" cy="22" rx="1.8" ry="1.1" fill="#f47d6a"/><ellipse cx="24" cy="22" rx="1.8" ry="1.1" fill="#f47d6a"/><path d="M16 23 Q18 25 20 23" stroke="#222" stroke-width="1.4" fill="none" stroke-linecap="round"/></svg>',
    other:
      '<svg viewBox="0 0 36 36" width="22" height="22" aria-hidden="true"><circle cx="18" cy="18" r="9" fill="#b8b2a8"/></svg>',
    me:
      '<svg viewBox="0 0 36 36" width="26" height="26" aria-hidden="true"><circle cx="18" cy="18" r="10" fill="#8fc7b6"/><circle cx="14.5" cy="17" r="1.8" fill="#2f4a42"/><circle cx="21.5" cy="17" r="1.8" fill="#2f4a42"/><path d="M15.5 21.5 Q18 23.5 20.5 21.5" stroke="#2f4a42" stroke-width="1.5" fill="none" stroke-linecap="round"/></svg>',
  };

  const els = {
    app: document.getElementById('app'),
    chatScroll: document.getElementById('chatScroll'),
    chatList: document.getElementById('chatList'),
    membersRow: document.getElementById('membersRow'),
    rolesPanel: document.getElementById('rolesPanel'),
    keyBtn: document.getElementById('keyBtn'),
    drawerKeyBtn: document.getElementById('drawerKeyBtn'),
    syncStatus: document.getElementById('syncStatus'),
    quickChips: document.getElementById('quickChips'),
    mentionPop: document.getElementById('mentionPop'),
    input: document.getElementById('chatInput'),
    sendBtn: document.getElementById('sendBtn'),
    composerHint: document.getElementById('composerHint'),
    plusBtn: document.getElementById('newAgendaBtn'),
    attachMenu: document.getElementById('attachMenu'),
    attachPreview: document.getElementById('attachPreview'),
    apThumb: document.getElementById('apThumb'),
    apName: document.getElementById('apName'),
    apSize: document.getElementById('apSize'),
    apRemove: document.getElementById('apRemove'),
    photoInput: document.getElementById('photoInput'),
    videoInput: document.getElementById('videoInput'),
    // 검색
    searchToggle: document.getElementById('searchToggle'),
    searchBar: document.getElementById('searchBar'),
    searchInput: document.getElementById('searchInput'),
    searchCount: document.getElementById('searchCount'),
    searchPrev: document.getElementById('searchPrev'),
    searchNext: document.getElementById('searchNext'),
    searchClose: document.getElementById('searchClose'),
    searchCalBtn: document.getElementById('searchCalBtn'),
    searchWhoBtn: document.getElementById('searchWhoBtn'),
    sbCalPanel: document.getElementById('sbCalPanel'),
    sbWhoPanel: document.getElementById('sbWhoPanel'),
    sbcPrev: document.getElementById('sbcPrev'),
    sbcNext: document.getElementById('sbcNext'),
    sbcTitle: document.getElementById('sbcTitle'),
    sbcGrid: document.getElementById('sbcGrid'),
    sbWhoRow: document.getElementById('sbWhoRow'),
    // 톡서랍
    drawerToggle: document.getElementById('drawerToggle'),
    drawer: document.getElementById('drawer'),
    drawerBackdrop: document.getElementById('drawerBackdrop'),
    drawerClose: document.getElementById('drawerClose'),
    drawerMediaRow: document.getElementById('drawerMediaRow'),
    drawerMediaCount: document.getElementById('drawerMediaCount'),
    drawerMediaStrip: document.getElementById('drawerMediaStrip'),
    drawerLinkRow: document.getElementById('drawerLinkRow'),
    drawerLinkCount: document.getElementById('drawerLinkCount'),
    drawerLinkList: document.getElementById('drawerLinkList'),
    drawerAgendaRow: document.getElementById('drawerAgendaRow'),
    drawerAgendaCount: document.getElementById('drawerAgendaCount'),
    drawerAgendaList: document.getElementById('drawerAgendaList'),
    drcMore: document.getElementById('drcMore'),
    drcPrev: document.getElementById('drcPrev'),
    drcNext: document.getElementById('drcNext'),
    drcTitle: document.getElementById('drcTitle'),
    drcGrid: document.getElementById('drcGrid'),
    drawerPeople: document.getElementById('drawerPeople'),
    drawerDocLink: document.getElementById('drawerDocLink'),
    drawerRefresh: document.getElementById('drawerRefresh'),
    settingsBtn: document.getElementById('settingsBtn'),
    setBackdrop: document.getElementById('setBackdrop'),
    setSheet: document.getElementById('setSheet'),
    setClose: document.getElementById('setClose'),
    fsOpts: document.getElementById('fsOpts'),
    fsSlider: document.getElementById('fsSlider'),
    fsValue: document.getElementById('fsValue'),
    fsPreview: document.getElementById('fsPreview'),
    fontRow: document.getElementById('fontRow'),
    fontValue: document.getElementById('fontValue'),
    thRow: document.getElementById('thRow'),
    thValue: document.getElementById('thValue'),
    setPhotoBtn: document.getElementById('setPhotoBtn'),
    setPhotoInput: document.getElementById('setPhotoInput'),
    setPhotoReset: document.getElementById('setPhotoReset'),
    setMsgCount: document.getElementById('setMsgCount'),
    setMediaCount: document.getElementById('setMediaCount'),
    setAgendaCount: document.getElementById('setAgendaCount'),
    setExportBtn: document.getElementById('setExportBtn'),
    setCleanBtn: document.getElementById('setCleanBtn'),
    setOldBtn: document.getElementById('setOldBtn'),
    setDataHint: document.getElementById('setDataHint'),
    setKeyBtn: document.getElementById('setKeyBtn'),
    setCalBtn: document.getElementById('setCalBtn'),
    // 암호 잠금
    lockToggle: document.getElementById('lockToggle'),
    lockChangeBtn: document.getElementById('lockChangeBtn'),
    lockStateValue: document.getElementById('lockStateValue'),
    lockScreen: document.getElementById('lockScreen'),
    lockDots: document.getElementById('lockDots'),
    lockMsg: document.getElementById('lockMsg'),
    lockPad: document.getElementById('lockPad'),
    lockSetup: document.getElementById('lockSetup'),
    lockSetupTitle: document.getElementById('lockSetupTitle'),
    lockSetupSub: document.getElementById('lockSetupSub'),
    lockSetupDots: document.getElementById('lockSetupDots'),
    lockSetupMsg: document.getElementById('lockSetupMsg'),
    lockSetupPad: document.getElementById('lockSetupPad'),
    lockSetupCancel: document.getElementById('lockSetupCancel'),
    memList: document.getElementById('memList'),
    addMemberBtn: document.getElementById('addMemberBtn'),
    memForm: document.getElementById('memForm'),
    memNick: document.getElementById('memNick'),
    memService: document.getElementById('memService'),
    memPersona: document.getElementById('memPersona'),
    memEmojiRow: document.getElementById('memEmojiRow'),
    memToneRow: document.getElementById('memToneRow'),
    memProvRow: document.getElementById('memProvRow'),
    memKey: document.getElementById('memKey'),
    memCancel: document.getElementById('memCancel'),
    memSave: document.getElementById('memSave'),
    // 달력
    calBackdrop: document.getElementById('calBackdrop'),
    calSheet: document.getElementById('calSheet'),
    calTitle: document.getElementById('calTitle'),
    calGrid: document.getElementById('calGrid'),
    calPrev: document.getElementById('calPrev'),
    calNext: document.getElementById('calNext'),
    calClose: document.getElementById('calClose'),
    calTodayBtn: document.getElementById('calTodayBtn'),
    calDayTitle: document.getElementById('calDayTitle'),
    calEvents: document.getElementById('calEvents'),
    calAddBtn: document.getElementById('calAddBtn'),
    calForm: document.getElementById('calForm'),
    calTitleInput: document.getElementById('calTitleInput'),
    calDateInput: document.getElementById('calDateInput'),
    calTimeInput: document.getElementById('calTimeInput'),
    calAllDayInput: document.getElementById('calAllDayInput'),
    calFormCancel: document.getElementById('calFormCancel'),
    // 시트
    newAgendaBtn: document.getElementById('newAgendaBtn'),
    sheetBackdrop: document.getElementById('sheetBackdrop'),
    sheetClose: document.getElementById('sheetClose'),
    cancelBtn: document.getElementById('cancelBtn'),
    form: document.getElementById('composerForm'),
    modeBtns: Array.from(document.querySelectorAll('.mode-btn')),
    titleField: document.getElementById('titleField'),
    titleInput: document.getElementById('agendaTitle'),
    bodyInput: document.getElementById('agendaBody'),
    submitBtn: document.getElementById('submitBtn'),
    keyBackdrop: document.getElementById('keyBackdrop'),
    keyClose: document.getElementById('keyClose'),
    keyForm: document.getElementById('keyForm'),
    keyInput: document.getElementById('keyInput'),
    keyStatus: document.getElementById('keyStatus'),
    keySaveBtn: document.getElementById('keySaveBtn'),
    keyDeleteBtn: document.getElementById('keyDeleteBtn'),
    toast: document.getElementById('toast'),
    lightbox: document.getElementById('lightbox'),
    lightboxBody: document.getElementById('lightboxBody'),
    lightboxClose: document.getElementById('lightboxClose'),
    // 에이전트 방 (피클 AI + 메타 뮤즈 자동 회의)
    loungeCard: document.getElementById('loungeCard'),
    roomSwitch: document.getElementById('roomSwitch'),
    agentRoom: document.getElementById('agentRoom'),
    agentList: document.getElementById('agentList'),
    agentControls: document.getElementById('agentControls'),
    acTurns: document.getElementById('acTurns'),
    acStatus: document.getElementById('acStatus'),
    arLive: document.getElementById('arLive'),
    // 🏡 방 관리 메뉴 (왼쪽 위 방 그림)
    roomMenuBtn: document.getElementById('roomMenuBtn'),
    roomMenu: document.getElementById('roomMenu'),
    roomMenuBackdrop: document.getElementById('roomMenuBackdrop'),
    roomMenuClose: document.getElementById('roomMenuClose'),
    rmChatCard: document.getElementById('rmChatCard'),
    rmChatNow: document.getElementById('rmChatNow'),
    rmChatDesc: document.getElementById('rmChatDesc'),
    rmClearChat: document.getElementById('rmClearChat'),
    rmClearChatConfirm: document.getElementById('rmClearChatConfirm'),
    rmClearChatYes: document.getElementById('rmClearChatYes'),
    rmAgentCard: document.getElementById('rmAgentCard'),
    rmAgentNow: document.getElementById('rmAgentNow'),
    rmAgentDesc: document.getElementById('rmAgentDesc'),
    rmMeetings: document.getElementById('rmMeetings'),
    rmAgentRefresh: document.getElementById('rmAgentRefresh'),
    rmClearAgent: document.getElementById('rmClearAgent'),
    rmClearAgentConfirm: document.getElementById('rmClearAgentConfirm'),
    rmClearAgentYes: document.getElementById('rmClearAgentYes'),
    // 🗑️ 휴지통 (방 관리 모달 안)
    rmTrashCard: document.getElementById('rmTrashCard'),
    rmTrashBadge: document.getElementById('rmTrashBadge'),
    rmTrashDesc: document.getElementById('rmTrashDesc'),
    rmTrashList: document.getElementById('rmTrashList'),
    rmTrashRefresh: document.getElementById('rmTrashRefresh'),
    rmEmptyTrash: document.getElementById('rmEmptyTrash'),
    rmEmptyTrashConfirm: document.getElementById('rmEmptyTrashConfirm'),
    rmEmptyTrashYes: document.getElementById('rmEmptyTrashYes'),
    // ☑️ 말풍선 선택 삭제 (v30)
    rmSelectChat: document.getElementById('rmSelectChat'),
    rmSelectAgent: document.getElementById('rmSelectAgent'),
    selectBar: document.getElementById('selectBar'),
    selCount: document.getElementById('selCount'),
    selHint: document.getElementById('selHint'),
    selAll: document.getElementById('selAll'),
    selCancel: document.getElementById('selCancel'),
    selDelete: document.getElementById('selDelete'),
    selConfirm: document.getElementById('selConfirm'),
    selConfirmText: document.getElementById('selConfirmText'),
    selConfirmNo: document.getElementById('selConfirmNo'),
    selConfirmYes: document.getElementById('selConfirmYes'),
  };

  const state = {
    items: [],
    roles: [],
    target: '',
    keyConfigured: null,
    keyLast4: '',
    typing: null,
    inflight: false,
    outbox: [],
    loading: false,
    loadedOnce: false,
    mode: 'agenda',
    submitting: false,
    attach: null, // { kind, blob, name, size, thumbs, width, height, duration, localUrl, mediaId, meta }
  };

  const search = { open: false, query: '', hits: [], index: 0, who: '', calCursor: new Date(), calOpen: false, whoOpen: false };
  const cal = {
    open: false,
    cursor: new Date(),
    events: [],
    selected: '',
    cache: new Map(),
    loading: false,
  };

  /* ── 작은 도우미 ─────────────────────────────────────── */
  const pad2 = (n) => String(n).padStart(2, '0');

  function memberOfTone(tone) {
    return MEMBERS.find((m) => m.tone === tone) || null;
  }

  // 기본 3명은 그린 캐릭터, 초대한 비서는 고른 이모지.
  function avatarFor(member) {
    if (!member) return AVATARS.other;
    if (member.kind === 'custom' && member.emoji) {
      return `<span class="av-emoji">${member.emoji}</span>`;
    }
    return AVATARS[member.tone] || AVATARS.other;
  }

  function memberOfName(name) {
    const value = String(name || '').trim();
    const pool = MEMBERS_ALL.length ? MEMBERS_ALL : HISTORY_MEMBERS;
    return (
      pool.find((m) => m.name === value) ||
      pool.find((m) => m.nick === value) ||
      pool.find((m) => m.service && m.service === value) ||
      pool.find((m) => m.sender && m.sender === value) ||
      null
    );
  }

  function toneOf(name) {
    const n = String(name || '').trim().toLowerCase();
    if (n.includes('노이') || n.includes('사용자')) return 'user';
    const direct = memberOfName(name);
    if (direct && direct.tone) return direct.tone;
    if (n.includes('피클') || n.includes('소소') || n.includes('pickle')) return 'pickle';
    if (n.includes('뮤즈') || n.includes('비비') || n.includes('muse')) return 'muse';
    if (n.includes('키링') || n.includes('몽이') || n.includes('keyring')) return 'keyring';
    return 'other';
  }

  function stampNow() {
    const d = new Date(Date.now() + 9 * 3600 * 1000);
    return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
  }

  function shortTime(stamp) {
    const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}:\d{2})$/.exec(String(stamp || ''));
    return m ? `${m[2]}.${m[3]} ${m[4]}` : String(stamp || '');
  }

  function kstKey(date = new Date()) {
    const d = new Date(date.getTime() + 9 * 3600 * 1000);
    return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
  }

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function bytesLabel(size) {
    const n = Number(size) || 0;
    if (n >= 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)}MB`;
    if (n >= 1024) return `${Math.round(n / 1024)}KB`;
    return `${n}B`;
  }

  // 말풍선 글 — Gemini가 붙이는 **강조** 정도만 굵게 바꾸고 나머지는 그대로 둔다.
  function appendFormatted(el, text) {
    const parts = String(text || '').split(/(\*\*[^*\n]+\*\*)/g);
    parts.forEach((part) => {
      if (!part) return;
      if (part.length > 4 && part.startsWith('**') && part.endsWith('**')) {
        const strong = document.createElement('strong');
        strong.textContent = part.slice(2, -2);
        el.appendChild(strong);
      } else {
        el.appendChild(document.createTextNode(part));
      }
    });
  }

  let toastTimer = 0;
  function toast(message, bad = false) {
    els.toast.textContent = message;
    els.toast.classList.toggle('bad', bad);
    els.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.remove('show'), bad ? 3600 : 2400);
  }

  function setSync(text) {
    els.syncStatus.textContent = text;
  }

  /* ── 이름 + 닉네임 표기 ───────────────────────────────── */
  function senderLabel(name, extraClass = '') {
    const tone = toneOf(name);
    const member = memberOfName(name);
    const label = document.createElement('div');
    label.className = `sender-label ${tone} ${extraClass}`.trim();
    const top = document.createElement('span');
    top.className = 'sl-name';
    top.textContent = member ? member.nick : name;
    label.appendChild(top);
    if (member && member.service) {
      const service = document.createElement('span');
      service.className = 'sl-nick';
      service.textContent = `(${member.service})`;
      label.appendChild(service);
    }
    return label;
  }

  /* ── 멤버 줄 · 역할 패널 · 빠른 호출 칩 ───────────────── */
  function renderMembersRow() {
    els.membersRow.replaceChildren();
    MEMBERS.forEach((member) => {
      const pill = document.createElement('span');
      pill.className = 'member-pill ' + member.tone;
      const top = document.createElement('span');
      top.className = 'mp-name';
      top.textContent = member.nick;
      const nick = document.createElement('span');
      nick.className = 'mp-nick';
      nick.textContent = `(${member.service})`;
      pill.append(top, nick);
      els.membersRow.appendChild(pill);
    });
    const me = document.createElement('span');
    me.className = 'member-pill user';
    const meName = document.createElement('span');
    meName.className = 'mp-name';
    meName.textContent = '노이님';
    const meNick = document.createElement('span');
    meNick.className = 'mp-nick';
    meNick.textContent = '나';
    me.append(meName, meNick);
    els.membersRow.appendChild(me);
  }

  function renderRoles() {
    if (!els.rolesPanel) return;
    const roles = state.roles.length ? state.roles : [];
    els.rolesPanel.replaceChildren();
    MEMBERS.forEach((member) => {
      const role = roles.find((r) => r.name === member.name) || {};
      const row = document.createElement('div');
      row.className = 'role-item';
      const name = document.createElement('span');
      name.className = 'role-name ' + member.tone;
      name.textContent = member.name;
      const nick = document.createElement('span');
      nick.className = 'role-nick ' + member.tone;
      nick.textContent = member.nick;
      const desc = document.createElement('span');
      desc.className = 'role-desc';
      desc.textContent = role.description || member.role;
      row.append(name, nick, desc);
      els.rolesPanel.appendChild(row);
    });
  }

  function renderQuickChips() {
    if (!els.quickChips) return; // 하단 칩 바는 없앴다(이름으로 부르면 그 멤버가 답한다)
    els.quickChips.replaceChildren();
    const make = (target, top, sub, toneClass) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'quick-chip' + (toneClass ? ' ' + toneClass : '') + (state.target === target ? ' active' : '');
      chip.dataset.target = target;
      chip.setAttribute('aria-pressed', state.target === target ? 'true' : 'false');
      const t = document.createElement('span');
      t.className = 'qc-top';
      t.textContent = top;
      const s = document.createElement('span');
      s.className = 'qc-sub';
      s.textContent = sub;
      chip.append(t, s);
      chip.addEventListener('click', () => {
        state.target = state.target === target ? '' : target;
        renderQuickChips();
        updatePlaceholder();
        els.input.focus({ preventScroll: true });
      });
      els.quickChips.appendChild(chip);
    };
    make('all', '전체', '셋 다');
    MEMBERS.forEach((member) => make(member.key, member.nick, `(${member.service})`, member.tone));
  }

  function updatePlaceholder() {
    if (agent.room === 'agent') {
      els.input.placeholder = agent.mode === 'meeting'
        ? `주제를 적으면 ${agent.turns}턴 회의가 열려요`
        : '메타 뮤즈에게 한 번 물어보기';
      return;
    }
    const member = MEMBERS.find((m) => m.key === state.target);
    if (state.target === 'all') els.input.placeholder = '셋 다 답장해요. 무슨 이야기 할까요?';
    else if (member) els.input.placeholder = `${member.name}(${member.nick})에게 말 걸기`;
    else els.input.placeholder = '노이님, 무슨 이야기 할까요?';
  }

  /* ── 대화 목록 ───────────────────────────────────────── */
  function attachLongPress(el, id) {
    let timer = 0;
    const start = () => {
      clearTimeout(timer);
      if (isSelecting()) return;
      timer = setTimeout(() => askDelete(id), 1000);
    };
    const stop = () => clearTimeout(timer);
    el.addEventListener('pointerdown', start);
    el.addEventListener('pointerup', stop);
    el.addEventListener('pointerleave', stop);
    el.addEventListener('pointercancel', stop);
    el.addEventListener('contextmenu', (event) => event.preventDefault());
  }

  async function askDelete(id) {
    if (isSelecting()) return;
    if (String(id).indexOf('tmp_') === 0 || String(id).indexOf('notice') === 0) return;
    if (!window.confirm('이 항목을 톡방에서 지울까요?')) return;
    try {
      const res = await fetch('/api/messages/' + encodeURIComponent(id), { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error((data && data.message) || '지우지 못했어요.');
      state.items = state.items.filter((item) => item.id !== id);
      renderChat();
      toast('지웠어요. 🗑️ 휴지통에서 되돌릴 수 있어요.');
    } catch (err) {
      toast(err && err.message ? err.message : '지우지 못했어요.', true);
    }
  }

  function openLightbox(media, url) {
    if (!els.lightbox || !url) return;
    els.lightboxBody.replaceChildren();
    if (media && media.kind === 'video') {
      const video = document.createElement('video');
      video.src = url;
      video.controls = true;
      video.playsInline = true;
      video.autoplay = true;
      video.poster = (media.thumbs && media.thumbs[0]) || '';
      els.lightboxBody.appendChild(video);
    } else {
      const img = document.createElement('img');
      img.src = url;
      img.alt = '첨부한 사진';
      els.lightboxBody.appendChild(img);
    }
    els.lightbox.hidden = false;
  }

  function closeLightbox() {
    if (!els.lightbox || els.lightbox.hidden) return;
    els.lightboxBody.replaceChildren();
    els.lightbox.hidden = true;
  }

  function mediaNode(item) {
    const media = item.media || null;
    const src = media ? media.url : item.localUrl || '';
    if (!src) return null;

    const box = document.createElement('div');
    box.className = 'bubble-media' + (item.pendingMedia ? ' media-pending' : '');

    if ((media ? media.kind : item.localKind) === 'video') {
      const video = document.createElement('video');
      video.src = src;
      video.controls = true;
      video.playsInline = true;
      video.preload = 'metadata';
      const poster = (media && media.thumbs && media.thumbs[0]) || (item.localThumbs && item.localThumbs[0]) || '';
      if (poster) video.poster = poster;
      box.appendChild(video);
    } else {
      const img = document.createElement('img');
      img.src = src;
      img.alt = '첨부한 사진';
      img.loading = 'lazy';
      img.addEventListener('click', () => openLightbox(media || { kind: 'image' }, src));
      box.appendChild(img);
    }
    return box;
  }

  function messageElement(item) {
    const tone = toneOf(item.sender);
    const isUser = tone === 'user';
    const member = memberOfName(item.sender);

    const wrap = document.createElement('div');
    wrap.className = 'msg-wrap ' + (isUser ? 'right' : 'left');
    wrap.dataset.id = item.id;

    if (!isUser) {
      const avatar = document.createElement('div');
      avatar.className = 'avatar ' + tone;
      avatar.innerHTML = avatarFor(member) || AVATARS.other;
      wrap.appendChild(avatar);
    }

    const col = document.createElement('div');
    col.className = 'msg-col';

    if (!isUser) col.appendChild(senderLabel(item.sender));

    const bubble = document.createElement('div');
    bubble.className = 'bubble ' + (isUser ? 'user' : tone);

    const media = mediaNode(item);
    if (media) {
      bubble.classList.add('has-media');
      if (!String(item.body || '').trim()) bubble.classList.add('media-only');
      bubble.appendChild(media);
    }
    if (String(item.body || '').trim()) {
      const text = document.createElement('span');
      text.className = 'bubble-text';
      appendFormatted(text, item.body || '');
      bubble.appendChild(text);
    }

    if (item.notice) {
      bubble.classList.add('notice');
      const action = document.createElement('button');
      action.type = 'button';
      action.className = 'bubble-action';
      action.textContent = '🔑 키 설정 열기';
      action.addEventListener('click', openKeySheet);
      bubble.appendChild(action);
    }
    col.appendChild(bubble);

    // ☑️ 선택 모드 — 말풍선을 누르면 골라진다(안건 본문은 안건 구분선에서 고른다)
    if (isSelecting() && selectState.room === 'chat' && item.kind !== 'agenda') {
      markSelectable(wrap, item.id, bubble);
    }

    if (item.time) {
      const time = document.createElement('div');
      time.className = 'msg-time';
      time.textContent = shortTime(item.time) + (item.failed ? ' · 전송 실패' : '');
      time.classList.toggle('bad', !!item.failed);
      if (!item.notice) {
        time.title = '꾹 누르면 삭제';
        attachLongPress(time, item.id);
      }
      col.appendChild(time);
    }

    wrap.appendChild(col);
    if (member && isUser) wrap.dataset.member = member.key;
    return wrap;
  }

  function agendaElement(item) {
    const divider = document.createElement('div');
    divider.className = 'agenda-divider';
    divider.dataset.id = item.id;
    divider.textContent = '📌 안건 · ' + (item.title || item.body || '새 안건');
    divider.title = '꾹 누르면 삭제';
    attachLongPress(divider, item.id);
    if (isSelecting() && selectState.room === 'chat') markSelectable(divider, item.id, divider);
    return divider;
  }

  function typingElement() {
    const info = state.typing || {};
    const member = info.key ? MEMBERS.find((m) => m.key === info.key) : null;
    const tone = member ? member.tone : 'other';

    const wrap = document.createElement('div');
    wrap.className = 'msg-wrap left typing';

    const avatar = document.createElement('div');
    avatar.className = 'avatar ' + tone;
    avatar.innerHTML = avatarFor(member) || AVATARS.other;
    wrap.appendChild(avatar);

    const col = document.createElement('div');
    col.className = 'msg-col';
    if (member) col.appendChild(senderLabel(member.name, 'typing-label'));

    const bubble = document.createElement('div');
    bubble.className = 'bubble ' + (member ? tone : '') + ' typing-bubble';
    for (let i = 0; i < 3; i += 1) {
      const dot = document.createElement('span');
      dot.className = 'dot';
      bubble.appendChild(dot);
    }
    const text = document.createElement('span');
    text.className = 'typing-text';
    text.textContent = info.label || '답장 쓰는 중…';
    bubble.appendChild(text);
    col.appendChild(bubble);
    wrap.appendChild(col);
    return wrap;
  }

  function hitIds() {
    if (!search.open || !search.query) return null;
    return new Set(search.hits.map((item) => item.id));
  }

  function renderChat() {
    els.chatList.replaceChildren();

    if (!state.items.length && !state.typing) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = '아직 대화가 없어요.\n아래에 말을 걸어 보세요 — @피클이(소소), @뮤즈(비비)';
      empty.style.whiteSpace = 'pre-line';
      els.chatList.appendChild(empty);
      return;
    }

    const hits = hitIds();
    const current = hits && search.hits[search.index] ? search.hits[search.index].id : '';

    state.items.forEach((item) => {
      if (item.kind === 'agenda') {
        const divider = agendaElement(item);
        if (hits && hits.has(item.id)) divider.classList.add('hit');
        if (current && current === item.id) divider.classList.add('hit-active');
        els.chatList.appendChild(divider);
        if (item.body) {
          const body = messageElement(item);
          if (hits && hits.has(item.id)) body.classList.add('hit');
          els.chatList.appendChild(body);
        }
      } else {
        const node = messageElement(item);
        if (hits && hits.has(item.id)) node.classList.add('hit');
        if (current && current === item.id) node.classList.add('hit-active');
        els.chatList.appendChild(node);
      }
    });

    if (state.typing) els.chatList.appendChild(typingElement());
  }

  /* 채팅 스크롤 기준 — 문서가 아니라 .chat-scroll 만 굴러간다(헤더·입력창은 고정). */
  function scrollRoot() {
    return els.chatScroll || document.scrollingElement || document.documentElement;
  }

  function isNearBottom() {
    const el = scrollRoot();
    if (!el) return true;
    return el.scrollHeight - el.scrollTop - el.clientHeight < 140;
  }

  function scrollBottom(smooth = false) {
    const el = scrollRoot();
    if (!el) return;
    const top = el.scrollHeight;
    try {
      el.scrollTo({ top, behavior: smooth ? 'smooth' : 'auto' });
    } catch (err) {
      el.scrollTop = top;
    }
  }

  function scrollToItem(id) {
    const node = els.chatList.querySelector(`[data-id="${id}"]`);
    if (!node) return false;
    const sc = els.chatScroll;
    if (sc) {
      // 스크롤 영역 안에서 가운데로 — 문서 스크롤을 건드리지 않는다
      const scRect = sc.getBoundingClientRect();
      const nodeRect = node.getBoundingClientRect();
      const target = sc.scrollTop + (nodeRect.top - scRect.top) - (sc.clientHeight - nodeRect.height) / 2;
      try {
        sc.scrollTo({ top: Math.max(0, target), behavior: 'smooth' });
      } catch (err) {
        sc.scrollTop = Math.max(0, target);
      }
    } else {
      try {
        node.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } catch (err) {
        node.scrollIntoView();
      }
    }
    node.classList.remove('hit-active');
    void node.offsetWidth;
    node.classList.add('hit-active');
    setTimeout(() => node.classList.remove('hit-active'), 1700);
    return true;
  }

  /* ── 불러오기 ────────────────────────────────────────── */
  function sameItems(next) {
    if (next.length !== state.items.length) return false;
    for (let i = 0; i < next.length; i += 1) {
      if (next[i].id !== state.items[i].id) return false;
    }
    return true;
  }

  async function loadMessages({ silent = false } = {}) {
    if (state.loading || state.inflight || state.outbox.length) return;
    state.loading = true;
    if (!silent) setSync('불러오는 중…');

    try {
      const res = await fetch('/api/messages?_=' + Date.now(), {
        headers: { accept: 'application/json' },
        cache: 'no-store',
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      if (!data || !data.ok) throw new Error((data && data.message) || '응답 오류');
      // 불러오는 사이에 보내기를 시작했다면 이 응답으로 화면을 갈아치우지 않는다
      // (방금 띄운 내 말풍선과 '답장 쓰는 중' 표시가 사라지기 때문).
      if (state.inflight || state.outbox.length) return;

      const items = Array.isArray(data.items) ? data.items : [];
      const changed = !sameItems(items);
      state.items = items;
      state.roles = Array.isArray(data.roles) ? data.roles : [];
      state.keyConfigured = !!data.key_configured;
      if (data.doc_url && els.drawerDocLink) els.drawerDocLink.href = data.doc_url;

      const now = new Date();
      setSync(`방금 동기화 · ${pad2(now.getHours())}:${pad2(now.getMinutes())}`);
      renderMembersRow();
      renderRoles();
      updateKeyHint();

      if (search.open && search.query) runSearch({ keepIndex: true });

      if (changed || !state.loadedOnce) {
        const stick = isNearBottom();
        renderChat();
        if (!state.loadedOnce || stick) requestAnimationFrame(() => scrollBottom(false));
      }
      state.loadedOnce = true;
    } catch (err) {
      setSync('연결 확인 필요');
      if (!state.loadedOnce) {
        els.chatList.replaceChildren();
        const box = document.createElement('div');
        box.className = 'error-state';
        box.textContent = '대화를 불러오지 못했어요. 연결을 확인한 뒤 다시 시도해 주세요.';
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.textContent = '다시 시도';
        retry.addEventListener('click', () => loadMessages());
        box.appendChild(document.createElement('br'));
        box.appendChild(retry);
        els.chatList.appendChild(box);
      } else if (!silent) {
        toast('새로고침하지 못했어요. 연결을 확인해 주세요.', true);
      }
    } finally {
      state.loading = false;
    }
  }

  /* ── 메시지 보내기 ───────────────────────────────────── */
  function updateKeyHint() {
    const missing = state.keyConfigured === false;
    els.composerHint.hidden = !missing;
    if (missing) {
      els.composerHint.textContent = '🔑 Gemini 키를 넣으면 멤버들이 답장해요 — 여기를 눌러 설정';
    }
  }

  function autoGrow() {
    const el = els.input;
    el.style.height = 'auto';
    const next = Math.min(el.scrollHeight, 110);
    el.style.height = next + 'px';
  }

  const BATCH_WAIT_MS = 700;
  let cidSeq = 0;
  let flushTimer = 0;

  function nextCid() {
    cidSeq += 1;
    return `c${Date.now()}x${cidSeq}`;
  }

  function itemIndexByCid(cid) {
    return state.items.findIndex((item) => item.cid === cid);
  }

  function scheduleFlush(delay = BATCH_WAIT_MS) {
    clearTimeout(flushTimer);
    flushTimer = 0;
    if (state.inflight || !state.outbox.length) return;
    flushTimer = setTimeout(() => {
      flushTimer = 0;
      flushBatch();
    }, delay);
  }

  function sendChat() {
    if (agent.room === 'agent') {
      sendAgent();
      return;
    }
    const text = els.input.value.trim();
    const attach = state.attach;
    if (!text && !attach) {
      toast('할 말이나 사진·영상을 붙여 주세요.', true);
      els.input.focus();
      return;
    }

    const entry = { cid: nextCid(), text, target: state.target, attach };
    const item = {
      id: 'tmp_' + entry.cid,
      cid: entry.cid,
      kind: 'message',
      sender: '노이님',
      body: text,
      time: stampNow(),
      localUrl: attach ? attach.localUrl : '',
      localKind: attach ? attach.kind : '',
      localThumbs: attach ? attach.thumbs : [],
      pendingMedia: !!attach,
    };
    state.items.push(item);
    state.outbox.push(entry);

    // 카톡처럼: 보내는 순간 입력창·첨부만 비우고 포커스는 그대로 둔다.
    // 답장을 기다리는 동안에도 바로 다음 말을 이어서 쓸 수 있다.
    els.input.value = '';
    autoGrow();
    hideMentionPop();
    clearAttach();
    if (!state.inflight && !state.typing) {
      state.typing = { key: state.target && state.target !== 'all' ? state.target : '', label: '답장 쓰는 중…' };
    }
    renderChat();
    requestAnimationFrame(() => scrollBottom(true));
    els.input.focus({ preventScroll: true });

    scheduleFlush();
  }

  async function flushBatch() {
    if (state.inflight || !state.outbox.length) return;
    const batch = state.outbox.splice(0, state.outbox.length);
    const target = batch[batch.length - 1].target;
    const lastCid = batch[batch.length - 1].cid;
    state.inflight = true;

    state.typing = { key: target && target !== 'all' ? target : '', label: '답장 쓰는 중…' };
    renderChat();
    requestAnimationFrame(() => scrollBottom(true));

    try {
      // 첨부가 있으면 먼저 올려 media_id 를 받는다(올리는 동안 말풍선엔 미리보기가 떠 있다).
      for (const entry of batch) {
        if (!entry.attach || entry.attach.mediaId) continue;
        try {
          await uploadAttachment(entry.attach);
          const idx = itemIndexByCid(entry.cid);
          if (idx >= 0) {
            state.items[idx].media = entry.attach.meta || null;
            state.items[idx].pendingMedia = false;
          }
          renderChat();
        } catch (err) {
          entry.attachFailed = true;
          if (!entry.text) {
            const idx = itemIndexByCid(entry.cid);
            if (idx >= 0) state.items[idx].failed = true;
          }
          toast(err && err.message ? err.message : '첨부를 올리지 못했어요.', true);
        }
      }

      const payloadEntries = batch
        .filter((entry) => entry.text || (entry.attach && entry.attach.mediaId))
        .map((entry) => ({ text: entry.text, media_id: entry.attach ? entry.attach.mediaId || '' : '' }));

      if (!payloadEntries.length) throw new Error('보낼 내용이 없어요.');

      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ texts: payloadEntries, target }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error((data && data.message) || '보내지 못했어요.');

      // 내 말풍선을 서버에 저장된 행으로 갈아 단다(두 번 뜨거나 사라지지 않게).
      const saved = Array.isArray(data.users) ? data.users : [];
      payloadEntries.forEach((entry, i) => {
        const batchEntry = batch.filter((b) => b.text || (b.attach && b.attach.mediaId))[i];
        const row = saved[i] || (i === payloadEntries.length - 1 ? data.user : null);
        if (!row || !batchEntry) return;
        const idx = itemIndexByCid(batchEntry.cid);
        if (idx < 0) return;
        state.items[idx] = {
          ...row,
          cid: batchEntry.cid,
          media: batchEntry.attach ? batchEntry.attach.meta || null : null,
          pendingMedia: false,
        };
      });

      // 답장은 마지막으로 보낸 말풍선 바로 밑에 붙인다.
      let insertAt = itemIndexByCid(lastCid);
      insertAt = insertAt >= 0 ? insertAt + 1 : state.items.length;
      const place = (item) => {
        if (!item || state.items.some((row) => row.id === item.id)) return;
        state.items.splice(insertAt, 0, item);
        insertAt += 1;
      };

      if (data.need_key || data.notice) {
        const notice = data.notice || {};
        place({
          id: 'notice_' + Date.now() + '_' + cidSeq,
          kind: 'message',
          sender: notice.sender || '피클이',
          body: notice.body || '키를 넣어 주세요.',
          time: stampNow(),
          notice: true,
        });
        if (data.need_key) state.keyConfigured = false;
        state.typing = null;
        renderChat();
        updateKeyHint();
        requestAnimationFrame(() => scrollBottom(true));
      }

      const replies = Array.isArray(data.replies) ? data.replies : [];
      for (const reply of replies) {
        const member = memberOfName(reply.sender);
        state.typing = { key: member ? member.key : '', label: `${reply.sender} 답장 쓰는 중…` };
        renderChat();
        scrollBottom(true);
        await sleep(360);
        state.typing = null;
        place(reply);
        renderChat();
        scrollBottom(true);
        await sleep(160);
      }

      // 회의 안내처럼 서버가 키 없이 바로 남기는 말풍선은 '키 설정됨'으로 보지 않는다.
      if (replies.length && !data.meeting_reply) {
        state.keyConfigured = true;
        updateKeyHint();
      }
      if (Array.isArray(data.failures) && data.failures.length && !data.need_key) {
        toast(data.failures[0].message || '답장을 받지 못했어요.', true);
      }
    } catch (err) {
      batch.forEach((entry) => {
        const idx = itemIndexByCid(entry.cid);
        if (idx >= 0) state.items[idx].failed = true;
      });
      toast(err && err.message ? err.message : '보내지 못했어요.', true);
    } finally {
      state.inflight = false;
      state.typing = null;
      renderChat();
      scrollBottom(true);
      if (state.outbox.length) scheduleFlush(120);
    }
  }

  /* ── 사진 · 영상 첨부 ────────────────────────────────── */
  function loadImageElement(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('사진을 읽지 못했어요.'));
      img.src = url;
    });
  }

  async function compressImage(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await loadImageElement(url);
      const maxSide = 1200;
      const ratio = Math.min(1, maxSide / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
      const w = Math.max(1, Math.round((img.naturalWidth || maxSide) * ratio));
      const h = Math.max(1, Math.round((img.naturalHeight || maxSide) * ratio));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fffdf8';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82));
      if (!blob) throw new Error('사진을 변환하지 못했어요.');
      // 말풍선 미리보기용 작은 그림
      const thumbCanvas = document.createElement('canvas');
      const tRatio = Math.min(1, 480 / Math.max(w, h));
      thumbCanvas.width = Math.max(1, Math.round(w * tRatio));
      thumbCanvas.height = Math.max(1, Math.round(h * tRatio));
      thumbCanvas.getContext('2d').drawImage(canvas, 0, 0, thumbCanvas.width, thumbCanvas.height);
      const thumb = thumbCanvas.toDataURL('image/jpeg', 0.7);
      return { blob, width: w, height: h, thumbs: [thumb], duration: 0 };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function seekVideo(video, time) {
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        video.removeEventListener('seeked', finish);
        resolve();
      };
      video.addEventListener('seeked', finish);
      try {
        video.currentTime = time;
      } catch (err) {
        finish();
      }
      setTimeout(finish, 1400);
    });
  }

  // 프레임이 아직 안 그려졌는지(거의 새까만지) 확인 — iOS·크롬 모두 첫 프레임이 검게 나오는 일이 있다.
  function frameLooksDark(video) {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 16;
      canvas.height = 16;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(video, 0, 0, 16, 16);
      const { data } = ctx.getImageData(0, 0, 16, 16);
      let sum = 0;
      for (let i = 0; i < data.length; i += 4) sum += data[i] + data[i + 1] + data[i + 2];
      return sum / ((data.length / 4) * 3) < 14;
    } catch (err) {
      return false;
    }
  }

  async function prepareVideo(file) {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.preload = 'auto';
    video.src = url;
    try {
      await new Promise((resolve) => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          resolve();
        };
        video.addEventListener('loadeddata', finish, { once: true });
        video.addEventListener('loadedmetadata', finish, { once: true });
        setTimeout(finish, 3000);
      });
      // 잠끘 재생했다 멈춰서 첫 프레임을 실제로 디코딩시킨다(안 하면 캔버스가 새까맣다).
      try {
        await video.play();
      } catch (err) {
        /* 자동재생이 막히면 그냥 진행 */
      }
      await sleep(280);
      try {
        video.pause();
      } catch (err) {
        /* 무시 */
      }
      if (video.readyState < 2) await sleep(320);

      const duration = Number(video.duration) || 0;
      const width = Number(video.videoWidth) || 0;
      const height = Number(video.videoHeight) || 0;
      const frames = [];

      const capture = () => {
        const cw = video.videoWidth || 640;
        const ch = video.videoHeight || 360;
        const scale = Math.min(1, 640 / Math.max(cw, ch));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(cw * scale));
        canvas.height = Math.max(1, Math.round(ch * scale));
        try {
          canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.7);
          if (dataUrl && dataUrl.length > 400) frames.push(dataUrl);
        } catch (err) {
          /* 프레임을 못 잡으면 넘어간다 */
        }
      };

      // ① 실제로 재생하며 프레임을 모은다 — 멈춰서 seek 만 하면 크롬이 새까만 화면을 그리는 경우가 있다.
      const playTargets = [0.15, 0.9].filter((t) => !duration || t < duration - 0.05);
      if (!playTargets.length) playTargets.push(0.05);
      try {
        await video.play();
        await new Promise((resolve) => {
          let i = 0;
          let settled = false;
          const finish = () => {
            if (settled) return;
            settled = true;
            resolve();
          };
          const tick = () => {
            if (settled) return;
            if (i >= playTargets.length || video.ended) return finish();
            if (video.currentTime >= playTargets[i]) {
              capture();
              i += 1;
            }
            if (typeof video.requestVideoFrameCallback === 'function') video.requestVideoFrameCallback(tick);
            else requestAnimationFrame(tick);
          };
          tick();
          setTimeout(finish, 3500);
        });
        try {
          video.pause();
        } catch (err) {
          /* 무시 */
        }
      } catch (err) {
        /* 자동재생이 막히면 seek 방식으로 넘어간다 */
      }

      // ② 중간·뒤쪽 장면은 멈춘 뒤 seek 해서 한 장씩 더(실패하면 위 프레임만)
      if (frames.length < 3) {
        const seeks = [duration ? duration * 0.6 : 0.5, duration ? duration - 0.1 : 0.9];
        for (const point of seeks) {
          if (frames.length >= 3) break;
          if (point <= 0) continue;
          await seekVideo(video, Math.max(0.02, point));
          await sleep(180);
          if (frameLooksDark(video)) await sleep(320);
          capture();
        }
      }

      return { blob: file, width, height, duration, thumbs: frames.slice(0, 3) };
    } finally {
      try {
        video.pause();
      } catch (err) {
        /* 무시 */
      }
      URL.revokeObjectURL(url);
    }
  }

  function clearAttach() {
    if (state.attach && state.attach.localUrl) URL.revokeObjectURL(state.attach.localUrl);
    state.attach = null;
    els.attachPreview.hidden = true;
    els.apThumb.replaceChildren();
    if (els.photoInput) els.photoInput.value = '';
    if (els.videoInput) els.videoInput.value = '';
  }

  function showAttachPreview(att) {
    els.apThumb.replaceChildren();
    if (att.kind === 'video') {
      const badge = document.createElement('div');
      badge.className = 'ap-video';
      badge.textContent = '🎬';
      els.apThumb.appendChild(badge);
      if (att.thumbs && att.thumbs[0]) els.apThumb.style.backgroundImage = `url("${att.thumbs[0]}")`;
      else els.apThumb.style.backgroundImage = '';
    } else {
      const img = document.createElement('img');
      img.src = att.localUrl;
      img.alt = '첨부 미리보기';
      els.apThumb.appendChild(img);
      els.apThumb.style.backgroundImage = '';
    }
    els.apName.textContent = att.name || (att.kind === 'video' ? '영상' : '사진');
    els.apSize.textContent = `${att.kind === 'video' ? '영상' : '사진'} · ${bytesLabel(att.size)}`;
    els.attachPreview.hidden = false;
  }

  async function pickFile(kind, file) {
    if (!file) return;
    const limit = kind === 'video' ? 12 * 1024 * 1024 : 6 * 1024 * 1024;
    if (file.size > limit) {
      toast(
        kind === 'video'
          ? '영상은 12MB까지 올릴 수 있어요. 조금 짧게 잘라 주세요.'
          : '사진은 6MB까지 올릴 수 있어요.',
        true,
      );
      return;
    }
    els.attachPreview.hidden = false;
    els.apName.textContent = '준비하는 중…';
    els.apSize.textContent = bytesLabel(file.size);
    try {
      const prepared =
        kind === 'video' ? await prepareVideo(file) : await compressImage(file);
      const att = {
        kind,
        blob: prepared.blob,
        name: file.name || (kind === 'video' ? '영상' : '사진'),
        size: prepared.blob.size,
        thumbs: prepared.thumbs || [],
        width: prepared.width || 0,
        height: prepared.height || 0,
        duration: prepared.duration || 0,
        localUrl: URL.createObjectURL(prepared.blob),
        mediaId: '',
        meta: null,
      };
      clearAttach();
      state.attach = att;
      showAttachPreview(att);
      toast(kind === 'video' ? '영상을 붙였어요 — 전송을 누르면 함께 올라가요.' : '사진을 붙였어요 — 전송을 누르면 함께 올라가요.');
    } catch (err) {
      clearAttach();
      toast(err && err.message ? err.message : '첨부를 준비하지 못했어요.', true);
    } finally {
      // 같은 파일을 다시 고를 수 있게 입력값을 비운다
      if (els.photoInput) els.photoInput.value = '';
      if (els.videoInput) els.videoInput.value = '';
    }
  }

  async function uploadAttachment(att) {
    const form = new FormData();
    form.append('kind', att.kind);
    form.append('file', att.blob, att.name || (att.kind === 'video' ? 'video.mp4' : 'photo.jpg'));
    form.append('thumbs', JSON.stringify(att.thumbs || []));
    form.append('width', String(att.width || 0));
    form.append('height', String(att.height || 0));
    form.append('duration', String(att.duration || 0));

    const res = await fetch('/api/media', { method: 'POST', body: form });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error((data && data.message) || '첨부를 올리지 못했어요.');
    att.mediaId = data.media.id;
    att.meta = data.media;
    return data.media;
  }


  /* ── @ 멘션 자동완성 ─────────────────────────────────── */
  function mentionQuery() {
    const value = els.input.value;
    const match = /(^|\s)@([^\s@]*)$/.exec(value);
    return match ? { token: match[2], start: match.index + match[1].length } : null;
  }

  function hideMentionPop() {
    if (els.mentionPop) els.mentionPop.hidden = true;
  }

  function updateMentionPop() {
    if (!els.mentionPop) return;
    const info = mentionQuery();
    if (!info) return hideMentionPop();
    const q = info.token.toLowerCase();
    const list = MEMBERS.filter(
      (member) => !q || member.nick.toLowerCase().includes(q) || String(member.service || '').toLowerCase().includes(q) || String(member.name || '').toLowerCase().includes(q),
    );
    if (!list.length) return hideMentionPop();
    els.mentionPop.replaceChildren();
    list.slice(0, 5).forEach((member) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mp-item ' + member.tone;
      const avatar = document.createElement('span');
      avatar.className = 'mp-avatar';
      avatar.innerHTML = avatarFor(member);
      const label = document.createElement('span');
      label.className = 'mp-label';
      label.textContent = member.nick;
      const sub = document.createElement('span');
      sub.className = 'mp-sub';
      sub.textContent = member.service ? `(${member.service})` : '';
      btn.append(avatar, label, sub);
      btn.addEventListener('click', () => {
        const value = els.input.value;
        els.input.value = value.slice(0, info.start) + '@' + member.nick + ' ';
        state.target = member.key;
        hideMentionPop();
        els.input.focus({ preventScroll: true });
        autoGrow();
      });
      els.mentionPop.appendChild(btn);
    });
    els.mentionPop.hidden = false;
  }

  /* ── 검색 ────────────────────────────────────────────── */
  function itemHaystack(item) {
    const member = memberOfName(item.sender);
    return [item.body, item.title, item.sender, member ? member.nick : '', member ? member.name : '']
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
  }

  function dateQueryHit(item, query) {
    const stamp = String(item.time || item.created_at || '');
    const date = stamp.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
    const q = query.trim();
    if (!q) return false;

    if (q === '오늘' || q === '어제' || q === '그저께' || q === '그제') {
      const offset = q === '오늘' ? 0 : q === '어제' ? 1 : 2;
      return date === kstKey(new Date(Date.now() - offset * 86400000));
    }
    const dayMonth = /^(\d{1,2})\s*(?:월)?\s*[./-]\s*(\d{1,2})\s*(?:일)?$/.exec(q);
    if (dayMonth) {
      return date.slice(5, 7) === pad2(dayMonth[1]) && date.slice(8, 10) === pad2(dayMonth[2]);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(q)) return date === q;
    return false;
  }

  function senderMatchesWho(item, who) {
    if (!who) return true;
    if (who === 'user') return toneOf(item.sender) === 'user';
    const member = (MEMBERS_ALL.length ? MEMBERS_ALL : MEMBERS).find((m) => m.key === who || m.id === who);
    if (!member) return false;
    const name = String(item.sender || '').trim();
    return name === member.name || name === member.nick || name === member.sender;
  }

  function computeHits() {
    const q = search.query.trim();
    const lowered = q.toLowerCase();
    if (!q && !search.who) return [];
    return state.items.filter((item) => {
      if (item.notice || String(item.id).startsWith('tmp_')) return false;
      if (!senderMatchesWho(item, search.who)) return false;
      if (!q) return true;
      if (itemHaystack(item).includes(lowered)) return true;
      return dateQueryHit(item, q);
    });
  }

  function messageDates() {
    const map = new Map();
    state.items.forEach((item) => {
      if (item.notice || String(item.id).startsWith('tmp_')) return;
      const key = String(item.time || '').slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(key)) map.set(key, (map.get(key) || 0) + 1);
    });
    return map;
  }

  function renderSearchCalendar() {
    const cursor = search.calCursor;
    const y = cursor.getFullYear();
    const m = cursor.getMonth();
    els.sbcTitle.textContent = `${y}년 ${m + 1}월`;
    const first = new Date(y, m, 1, 12);
    const gridStart = new Date(y, m, 1 - first.getDay(), 12);
    const dates = messageDates();
    const todayKey = kstKey();
    const picked = /^\d{4}-\d{2}-\d{2}$/.test(search.query.trim()) ? search.query.trim() : '';
    els.sbcGrid.replaceChildren();
    for (let i = 0; i < 42; i += 1) {
      const day = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i, 12);
      const key = localKey(day);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sbc-day';
      btn.textContent = String(day.getDate());
      if (day.getMonth() !== m) btn.classList.add('other');
      if (dates.has(key)) btn.classList.add('has');
      if (key === todayKey) btn.classList.add('today');
      if (key === picked) btn.classList.add('picked');
      btn.dataset.date = key;
      btn.title = dates.has(key) ? `${key} · ${dates.get(key)}건` : key;
      btn.addEventListener('click', () => {
        els.searchInput.value = key;
        search.query = key;
        renderSearchCalendar();
        runSearch();
        closeSearchPanels();
        if (search.hits.length) requestAnimationFrame(() => scrollToItem(search.hits[0].id));
      });
      els.sbcGrid.appendChild(btn);
    }
  }

  function renderSearchWho() {
    const list = MEMBERS_ALL.length ? MEMBERS_ALL : MEMBERS;
    els.sbWhoRow.replaceChildren();
    const make = (value, top, sub) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'sbw-chip' + (search.who === value ? ' active' : '');
      chip.textContent = top;
      if (sub) {
        const span = document.createElement('span');
        span.className = 'sbw-sub';
        span.textContent = ` ${sub}`;
        chip.appendChild(span);
      }
      chip.addEventListener('click', () => {
        search.who = search.who === value ? '' : value;
        renderSearchWho();
        runSearch();
        closeSearchPanels();
      });
      els.sbWhoRow.appendChild(chip);
    };
    make('', '전체', '');
    make('user', '노이님', '나');
    list.forEach((member) => make(member.key, member.nick, `(${member.service})`));
  }

  function closeSearchPanels() {
    search.calOpen = false;
    search.whoOpen = false;
    if (els.sbCalPanel) els.sbCalPanel.hidden = true;
    if (els.sbWhoPanel) els.sbWhoPanel.hidden = true;
    if (els.searchCalBtn) els.searchCalBtn.classList.remove('active');
    if (els.searchWhoBtn) els.searchWhoBtn.classList.remove('active');
    if (els.searchCalBtn) els.searchCalBtn.setAttribute('aria-expanded', 'false');
    if (els.searchWhoBtn) els.searchWhoBtn.setAttribute('aria-expanded', 'false');
  }

  function toggleSearchPanel(which) {
    const nextCal = which === 'cal' ? !search.calOpen : false;
    const nextWho = which === 'who' ? !search.whoOpen : false;
    closeSearchPanels();
    search.calOpen = nextCal;
    search.whoOpen = nextWho;
    if (nextCal) {
      renderSearchCalendar();
      els.sbCalPanel.hidden = false;
      els.searchCalBtn.classList.add('active');
      els.searchCalBtn.setAttribute('aria-expanded', 'true');
    }
    if (nextWho) {
      renderSearchWho();
      els.sbWhoPanel.hidden = false;
      els.searchWhoBtn.classList.add('active');
      els.searchWhoBtn.setAttribute('aria-expanded', 'true');
    }
  }

  function updateSearchCount() {
    if (!els.searchCount) return;
    if (!search.query.trim() && !search.who) {
      els.searchCount.textContent = '';
      els.searchCount.classList.remove('none');
      els.searchPrev.disabled = true;
      els.searchNext.disabled = true;
      return;
    }
    const total = search.hits.length;
    if (!total) {
      els.searchCount.textContent = '0건';
      els.searchCount.classList.add('none');
      els.searchPrev.disabled = true;
      els.searchNext.disabled = true;
      return;
    }
    els.searchCount.classList.remove('none');
    els.searchCount.textContent = `${total}건 · ${search.index + 1}/${total}`;
    els.searchPrev.disabled = total < 2;
    els.searchNext.disabled = total < 2;
  }

  function runSearch({ keepIndex = false } = {}) {
    const previousId = search.hits[search.index] ? search.hits[search.index].id : '';
    search.hits = computeHits();
    if (keepIndex && previousId) {
      const at = search.hits.findIndex((item) => item.id === previousId);
      search.index = at >= 0 ? at : 0;
    } else {
      search.index = 0;
    }
    if (search.index > search.hits.length - 1) search.index = 0;
    updateSearchCount();
    renderChat();
  }

  function jumpToHit(step) {
    if (!search.hits.length) return;
    const total = search.hits.length;
    search.index = (search.index + step + total) % total;
    updateSearchCount();
    renderChat();
    const target = search.hits[search.index];
    if (target) requestAnimationFrame(() => scrollToItem(target.id));
  }

  function openSearch() {
    search.open = true;
    search.calCursor = new Date();
    els.searchBar.hidden = false;
    els.searchToggle.classList.add('active');
    els.searchToggle.setAttribute('aria-expanded', 'true');
    setTimeout(() => els.searchInput.focus({ preventScroll: true }), 50);
  }

  function closeSearch() {
    search.open = false;
    search.query = '';
    search.who = '';
    closeSearchPanels();
    search.hits = [];
    search.index = 0;
    els.searchBar.hidden = true;
    els.searchInput.value = '';
    els.searchToggle.classList.remove('active');
    els.searchToggle.setAttribute('aria-expanded', 'false');
    updateSearchCount();
    renderChat();
  }

  /* ── ☰ 톡서랍 ────────────────────────────────────────── */
  let drawerTimer = 0;

  function openDrawer() {
    clearTimeout(drawerTimer);
    renderDrawer();
    els.drawer.hidden = false;
    els.drawerBackdrop.hidden = false;
    els.drawer.setAttribute('aria-hidden', 'false');
    els.drawerToggle.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(() => {
      els.drawer.classList.add('show');
      els.drawerBackdrop.classList.add('show');
    });
  }

  function closeDrawer() {
    els.drawer.classList.remove('show');
    els.drawerBackdrop.classList.remove('show');
    els.drawer.setAttribute('aria-hidden', 'true');
    els.drawerToggle.setAttribute('aria-expanded', 'false');
    drawerTimer = setTimeout(() => {
      els.drawer.hidden = true;
      els.drawerBackdrop.hidden = true;
    }, 260);
  }

  function collectLinks() {
    const seen = new Set();
    const out = [];
    state.items.forEach((item) => {
      const text = String(item.body || '');
      const found = text.match(/https?:\/\/[^\s<>"')]+/g) || [];
      found.forEach((url) => {
        const clean = url.replace(/[.,)]+$/, '');
        if (seen.has(clean)) return;
        seen.add(clean);
        out.push({ url: clean, sender: item.sender, time: item.time || '', id: item.id });
      });
    });
    return out.reverse();
  }

  function membersOfCategory() {
    return [
      { name: '노이님', nick: '나', service: '', role: '방장 · 최종 결정', tone: 'user', key: '' },
      ...MEMBERS.map((m) => ({ name: m.name, nick: m.nick, service: m.service, role: m.role, tone: m.tone, key: m.key, kind: m.kind, id: m.id })),
    ];
  }

  function renderDrawer() {
    // 사진·동영상
    const mediaItems = state.items.filter((item) => item.media && item.media.url);
    els.drawerMediaCount.textContent = String(mediaItems.length);
    els.drawerMediaCount.classList.toggle('zero', !mediaItems.length);
    els.drawerMediaStrip.replaceChildren();
    if (!mediaItems.length) {
      const empty = document.createElement('div');
      empty.className = 'dr-empty';
      empty.textContent = '아직 올린 사진이나 영상이 없어요.';
      els.drawerMediaStrip.appendChild(empty);
    } else {
      mediaItems.slice(-12).reverse().forEach((item) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'dr-thumb';
        const preview =
          (item.media.thumbs && item.media.thumbs[0]) || (item.media.kind === 'image' ? item.media.url : '');
        if (preview) {
          const img = document.createElement('img');
          img.src = preview;
          img.alt = '첨부 미리보기';
          img.loading = 'lazy';
          btn.appendChild(img);
        }
        if (item.media.kind === 'video') {
          const play = document.createElement('span');
          play.className = 'dr-play';
          play.textContent = '▶';
          btn.appendChild(play);
        }
        btn.addEventListener('click', () => {
          closeDrawer();
          renderChat();
          setTimeout(() => {
            if (!scrollToItem(item.id)) {
              renderChat();
              scrollToItem(item.id);
            }
          }, 120);
        });
        els.drawerMediaStrip.appendChild(btn);
      });
    }

    // 링크
    const links = collectLinks();
    els.drawerLinkCount.textContent = String(links.length);
    els.drawerLinkCount.classList.toggle('zero', !links.length);
    els.drawerLinkList.replaceChildren();
    if (!links.length) {
      const empty = document.createElement('div');
      empty.className = 'dr-empty';
      empty.textContent = '아직 공유한 링크가 없어요.';
      els.drawerLinkList.appendChild(empty);
    } else {
      links.slice(0, 6).forEach((link) => {
        const row = document.createElement('div');
        row.className = 'dr-item';
        const meta = document.createElement('span');
        meta.className = 'dr-meta';
        meta.textContent = shortTime(link.time).slice(0, 5);
        const text = document.createElement('a');
        text.className = 'dr-text';
        text.href = link.url;
        text.target = '_blank';
        text.rel = 'noopener';
        text.textContent = link.url.replace(/^https?:\/\//, '');
        row.append(meta, text);
        els.drawerLinkList.appendChild(row);
      });
    }

    // 안건
    const agendas = state.items.filter((item) => item.kind === 'agenda');
    els.drawerAgendaCount.textContent = String(agendas.length);
    els.drawerAgendaCount.classList.toggle('zero', !agendas.length);
    els.drawerAgendaList.replaceChildren();
    if (!agendas.length) {
      const empty = document.createElement('div');
      empty.className = 'dr-empty';
      empty.textContent = '아직 안건이 없어요. ＋ 로 새 안건을 올려 보세요.';
      els.drawerAgendaList.appendChild(empty);
    } else {
      agendas
        .slice()
        .reverse()
        .slice(0, 6)
        .forEach((agenda) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'dr-item';
          const meta = document.createElement('span');
          meta.className = 'dr-meta';
          meta.textContent = shortTime(agenda.time).slice(0, 5);
          const text = document.createElement('span');
          text.className = 'dr-text';
          text.textContent = '📌 ' + (agenda.title || agenda.body || '안건');
          btn.append(meta, text);
          btn.addEventListener('click', () => {
            closeDrawer();
            setTimeout(() => scrollToItem(agenda.id), 140);
          });
          els.drawerAgendaList.appendChild(btn);
        });
    }

    // 대화상대
    els.drawerPeople.replaceChildren();
    membersOfCategory().forEach((person) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'p-card ' + person.tone;
      const avatar = document.createElement('div');
      avatar.className = 'p-avatar';
      avatar.className = 'p-avatar ' + person.tone;
      avatar.innerHTML = person.tone === 'user' ? AVATARS.me : avatarFor(person) || AVATARS.other;
      const body = document.createElement('div');
      body.className = 'p-body';
      const name = document.createElement('span');
      name.className = 'p-name';
      if (person.tone === 'user') {
        name.textContent = '노이님 👑';
      } else {
        name.textContent = person.nick;
        const service = document.createElement('span');
        service.className = 'p-service';
        service.textContent = ` (${person.service})`;
        name.appendChild(service);
      }
      const role = document.createElement('span');
      role.className = 'p-role';
      role.textContent = person.role;
      body.append(name, role);
      card.append(avatar, body);
      if (person.key) {
        card.addEventListener('click', () => {
          state.target = person.key;
          renderQuickChips();
          updatePlaceholder();
          if (!els.input.value.trim()) els.input.value = `@${person.name} `;
          closeDrawer();
          setTimeout(() => {
            els.input.focus({ preventScroll: true });
            autoGrow();
          }, 220);
        });
      }
      els.drawerPeople.appendChild(card);
    });

    renderMiniCalendar();
  }

  /* ── 📅 달력 ─────────────────────────────────────────── */
  const CATEGORY_LABEL = {
    trip: '여행',
    birthday: '생일',
    health: '건강',
    legal: '일정',
    money: '돈',
    holiday: '공휴일',
    etc: '일정',
  };

  function localKey(date) {
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  }

  function parseDate(value) {
    const text = String(value || '');
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
    if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12);
    const d = new Date(text);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  function eventSpan(event) {
    const start = parseDate(event.start);
    const end = parseDate(event.end || event.start) || start;
    if (!start) return null;
    let endDate = end;
    // 00:00 에 끝나는 일정은 전날까지로 본다(종일 일정이 하루 더 붙지 않게)
    const timeMatch = /T(\d{2}):(\d{2})/.exec(String(event.end || ''));
    if (!event.all_day && timeMatch && timeMatch[1] === '00' && timeMatch[2] === '00') {
      endDate = new Date(end.getFullYear(), end.getMonth(), end.getDate() - 1, 12);
    }
    if (endDate < start) endDate = start;
    return { startKey: localKey(start), endKey: localKey(endDate) };
  }

  // 달(6주 그리드) 범위의 일정 — 큰 달력과 서랍 미니 달력이 같이 쓴다.
  function gridRange(y, m) {
    const first = new Date(y, m, 1, 12);
    const from = new Date(y, m, 1 - first.getDay(), 12);
    const to = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 42, 12);
    return { from, to };
  }

  async function ensureMonth(y, m, { force = false } = {}) {
    const cacheKey = `${y}-${pad2(m + 1)}`;
    if (!force && cal.cache.has(cacheKey)) return cal.cache.get(cacheKey);
    const { from, to } = gridRange(y, m);
    const url = `/api/calendar?from=${encodeURIComponent(`${localKey(from)}T00:00:00+09:00`)}&to=${encodeURIComponent(`${localKey(to)}T00:00:00+09:00`)}&_=${Date.now()}`;
    const res = await fetch(url, { cache: 'no-store' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error((data && data.message) || '일정을 불러오지 못했어요.');
    const events = data.events || [];
    cal.cache.set(cacheKey, events);
    return events;
  }

  let drcCursor = new Date();

  async function renderMiniCalendar() {
    if (!els.drcGrid) return;
    const y = drcCursor.getFullYear();
    const m = drcCursor.getMonth();
    if (els.drcTitle) els.drcTitle.textContent = `${y}년 ${m + 1}월`;
    let events = [];
    try {
      events = await ensureMonth(y, m);
    } catch (err) {
      events = [];
    }
    if (els.drawer.hidden) return;
    const { from } = gridRange(y, m);
    const todayKey = kstKey();
    const byDay = new Map();
    events.forEach((event) => {
      const span = eventSpan(event);
      if (!span) return;
      for (let i = 0; i < 42; i += 1) {
        const day = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i, 12);
        const key = localKey(day);
        if (key >= span.startKey && key <= span.endKey) byDay.set(key, (byDay.get(key) || 0) + 1);
      }
    });
    els.drcGrid.replaceChildren();
    for (let i = 0; i < 42; i += 1) {
      const day = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i, 12);
      const key = localKey(day);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'drc-day';
      btn.textContent = String(day.getDate());
      if (day.getMonth() !== m) btn.classList.add('other');
      if (byDay.has(key)) btn.classList.add('has');
      if (key === todayKey) btn.classList.add('today');
      if (day.getDay() === 0) btn.classList.add('sun');
      if (day.getDay() === 6) btn.classList.add('sat');
      btn.title = byDay.has(key) ? `${key} · 일정 ${byDay.get(key)}개` : key;
      btn.addEventListener('click', () => {
        closeDrawer();
        cal.cursor = new Date(day.getFullYear(), day.getMonth(), 1, 12);
        cal.selected = key;
        setTimeout(() => {
          loadCalendar().then(() => {
            if (els.calBackdrop) els.calBackdrop.hidden = false;
            els.calSheet.hidden = false;
            els.calForm.hidden = true;
            renderCalendar();
          });
        }, 200);
      });
      els.drcGrid.appendChild(btn);
    }
  }

  async function loadCalendar({ force = false } = {}) {
    const y = cal.cursor.getFullYear();
    const m = cal.cursor.getMonth();
    const cacheKey = `${y}-${pad2(m + 1)}`;
    if (!force && cal.cache.has(cacheKey)) {
      cal.events = cal.cache.get(cacheKey);
      return;
    }
    cal.loading = true;
    try {
      const events = await ensureMonth(y, m, { force });
      cal.cache.set(cacheKey, events);
      cal.events = events;
    } catch (err) {
      cal.events = cal.events || [];
      toast(err && err.message ? err.message : '일정을 불러오지 못했어요.', true);
    } finally {
      cal.loading = false;
    }
  }

  function renderCalendar() {
    const y = cal.cursor.getFullYear();
    const m = cal.cursor.getMonth();
    els.calTitle.textContent = `${y}년 ${m + 1}월`;
    const first = new Date(y, m, 1, 12);
    const gridStart = new Date(y, m, 1 - first.getDay(), 12);
    const days = [];
    for (let i = 0; i < 42; i += 1) {
      days.push(new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i, 12));
    }
    const todayKey = kstKey();
    if (!cal.selected) cal.selected = todayKey;

    els.calGrid.replaceChildren();
    for (let w = 0; w < 6; w += 1) {
      const weekDays = days.slice(w * 7, w * 7 + 7);
      const weekKeys = weekDays.map(localKey);
      const segments = [];
      cal.events.forEach((event) => {
        const span = eventSpan(event);
        if (!span) return;
        const covered = [];
        weekKeys.forEach((key, i) => {
          if (key >= span.startKey && key <= span.endKey) covered.push(i);
        });
        if (!covered.length) return;
        segments.push({
          event,
          col: covered[0],
          span: covered[covered.length - 1] - covered[0] + 1,
          startKey: span.startKey,
          endKey: span.endKey,
        });
      });
      segments.sort((a, b) => b.span - a.span || a.startKey.localeCompare(b.startKey));
      const lanes = [];
      segments.forEach((seg) => {
        let lane = 0;
        while (
          lanes[lane] &&
          lanes[lane].some((other) => !(seg.col + seg.span - 1 < other.col || seg.col > other.col + other.span - 1))
        ) {
          lane += 1;
        }
        lanes[lane] = lanes[lane] || [];
        lanes[lane].push(seg);
        seg.lane = lane;
      });

      const week = document.createElement('div');
      week.className = 'cal-week';
      week.style.minHeight = `${26 + lanes.length * 15 + 8}px`;

      const row = document.createElement('div');
      row.className = 'cal-days';
      weekDays.forEach((day) => {
        const key = localKey(day);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cal-day';
        btn.dataset.date = key;
        if (day.getMonth() !== m) btn.classList.add('other');
        if (key === todayKey) btn.classList.add('today');
        if (key === cal.selected) btn.classList.add('selected');
        if (day.getDay() === 0) btn.classList.add('sun');
        if (day.getDay() === 6) btn.classList.add('sat');
        const num = document.createElement('span');
        num.className = 'cal-num';
        num.textContent = String(day.getDate());
        btn.appendChild(num);
        btn.addEventListener('click', () => {
          cal.selected = key;
          renderCalendar();
          renderCalDetail();
        });
        row.appendChild(btn);
      });
      week.appendChild(row);

      const bars = document.createElement('div');
      bars.className = 'cal-bars';
      segments.forEach((seg) => {
        const bar = document.createElement('button');
        bar.type = 'button';
        const cat = seg.event.category || 'etc';
        bar.className = `cal-bar cat-${cat}`;
        bar.style.left = `calc(${seg.col} * (100% / 7) + 2px)`;
        bar.style.width = `calc(${seg.span} * (100% / 7) - 4px)`;
        bar.style.top = `${26 + seg.lane * 15}px`;
        if (seg.startKey < weekKeys[0]) bar.classList.add('cut-left');
        if (seg.endKey > weekKeys[6]) bar.classList.add('cut-right');
        bar.textContent = seg.event.title;
        bar.title = `${seg.event.title} · ${CATEGORY_LABEL[cat] || '일정'}`;
        bar.addEventListener('click', () => {
          cal.selected = seg.startKey < weekKeys[0] ? weekKeys[0] : seg.startKey;
          renderCalendar();
          renderCalDetail();
        });
        bars.appendChild(bar);
      });
      week.appendChild(bars);
      els.calGrid.appendChild(week);
    }
    renderCalDetail();
  }

  function renderCalDetail() {
    const key = cal.selected || kstKey();
    const date = parseDate(key);
    const weekNames = ['일', '월', '화', '수', '목', '금', '토'];
    els.calDayTitle.textContent = date
      ? `${date.getMonth() + 1}월 ${date.getDate()}일 (${weekNames[date.getDay()]})`
      : key;
    els.calEvents.replaceChildren();

    const list = cal.events
      .filter((event) => {
        const span = eventSpan(event);
        return span && key >= span.startKey && key <= span.endKey;
      })
      .sort((a, b) => String(a.start).localeCompare(String(b.start)));

    if (!list.length) {
      const empty = document.createElement('div');
      empty.className = 'cal-empty';
      empty.textContent = '이날은 일정이 없어요. 아래 ＋ 일정 추가로 적어 둘 수 있어요.';
      els.calEvents.appendChild(empty);
      return;
    }

    list.forEach((event) => {
      const row = document.createElement('div');
      row.className = 'cal-event';
      const cat = event.category || 'etc';
      const dot = document.createElement('span');
      dot.className = `ce-dot cat-${cat}`;
      const body = document.createElement('div');
      body.className = 'ce-body';
      const title = document.createElement('span');
      title.className = 'ce-title';
      title.textContent = event.title;
      const meta = document.createElement('span');
      meta.className = 'ce-meta';
      const timeText = event.all_day ? '종일' : String(event.start).slice(11, 16);
      const span = eventSpan(event);
      const multi = span && span.startKey !== span.endKey ? ` · ${span.endKey.slice(5, 7)}.${span.endKey.slice(8, 10)}까지` : '';
      meta.textContent = `${timeText}${multi}${event.location ? ' · ' + event.location : ''}`;
      body.append(title, meta);
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'ce-del';
      del.setAttribute('aria-label', '일정 지우기');
      del.textContent = '✕';
      del.addEventListener('click', async () => {
        if (!window.confirm(`'${event.title}' 일정을 지울까요?`)) return;
        try {
          const res = await fetch('/api/calendar/' + encodeURIComponent(event.id), { method: 'DELETE' });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data.ok) throw new Error((data && data.message) || '지우지 못했어요.');
          cal.cache.clear();
          await loadCalendar({ force: true });
          renderCalendar();
          toast('일정을 지웠어요.');
        } catch (err) {
          toast(err && err.message ? err.message : '지우지 못했어요.', true);
        }
      });
      row.append(dot, body, del);
      els.calEvents.appendChild(row);
    });
  }

  async function openCalendar() {
    cal.open = true;
    cal.selected = cal.selected || kstKey();
    if (els.calBackdrop) els.calBackdrop.hidden = false;
    els.calSheet.hidden = false;
    els.calForm.hidden = true;
    await loadCalendar();
    renderCalendar();
  }

  function closeCalendar() {
    cal.open = false;
    if (els.calBackdrop) els.calBackdrop.hidden = true;
    els.calSheet.hidden = true;
    els.calForm.hidden = true;
  }

  function shiftMonth(step) {
    cal.cursor = new Date(cal.cursor.getFullYear(), cal.cursor.getMonth() + step, 1, 12);
    loadCalendar().then(renderCalendar);
  }

  /* ── 새 안건 시트 ────────────────────────────────────── */
  function setMode(mode) {
    state.mode = mode === 'message' ? 'message' : 'agenda';
    const isAgenda = state.mode === 'agenda';
    els.titleField.hidden = !isAgenda;
    els.titleInput.required = isAgenda;
    els.bodyInput.placeholder = isAgenda
      ? '안건에 대해 남길 말을 적어 주세요.'
      : '톡방에 남길 이야기를 적어 주세요.';
    els.modeBtns.forEach((btn) => {
      const on = btn.dataset.mode === state.mode;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
  }

  let lastFocus = null;

  function lockBody(locked) {
    document.body.style.overflow = locked ? 'hidden' : '';
  }

  function toggleAttachMenu(open) {
    const next = typeof open === 'boolean' ? open : els.attachMenu.hidden;
    els.attachMenu.hidden = !next;
    els.plusBtn.classList.toggle('open', next);
    els.plusBtn.setAttribute('aria-expanded', next ? 'true' : 'false');
  }

  function openSheet() {
    toggleAttachMenu(false);
    lastFocus = document.activeElement;
    setMode(state.mode);
    els.sheetBackdrop.hidden = false;
    lockBody(true);
    setTimeout(() => els.titleInput.focus({ preventScroll: true }), 60);
  }

  function closeSheet() {
    els.sheetBackdrop.hidden = true;
    lockBody(false);
    if (lastFocus && typeof lastFocus.focus === 'function') {
      try { lastFocus.focus({ preventScroll: true }); } catch (err) { /* 무시 */ }
    }
  }

  function renderKeyStatus() {
    if (state.keyConfigured === null) {
      els.keyStatus.textContent = '확인하는 중…';
      return;
    }
    els.keyStatus.textContent = state.keyConfigured
      ? `✅ 키가 연결되어 있어요${state.keyLast4 ? ` · 끝자리 ${state.keyLast4}` : ''}. 멤버들이 답장할 수 있습니다.`
      : '아직 키가 없어요. 무료 Gemini 키를 넣으면 바로 답장합니다.';
    els.keyStatus.classList.toggle('off', !state.keyConfigured);
    els.keyDeleteBtn.hidden = !state.keyConfigured;
  }

  async function openKeySheet() {
    lastFocus = document.activeElement;
    els.keyBackdrop.hidden = false;
    lockBody(true);
    els.keyInput.value = '';
    renderKeyStatus();
    setTimeout(() => els.keyInput.focus({ preventScroll: true }), 60);
    try {
      const res = await fetch('/api/settings/gemini?_=' + Date.now(), { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        state.keyConfigured = !!data.configured;
        state.keyLast4 = data.last4 || '';
        renderKeyStatus();
      }
    } catch (err) {
      els.keyStatus.textContent = '키 상태를 확인하지 못했어요.';
    }
    updateKeyHint();
  }

  function closeKeySheet() {
    els.keyBackdrop.hidden = true;
    lockBody(false);
  }

  async function saveKey(event) {
    event.preventDefault();
    const key = els.keyInput.value.trim();
    if (!key) {
      toast('키를 붙여 넣어 주세요.', true);
      return;
    }
    els.keySaveBtn.disabled = true;
    els.keySaveBtn.textContent = '확인 중…';
    els.keyStatus.textContent = '키를 저장하고 연결을 확인하는 중…';
    els.keyStatus.classList.remove('off');
    try {
      const res = await fetch('/api/settings/gemini', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ api_key: key }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error((data && data.message) || '저장하지 못했어요.');
      state.keyConfigured = true;
      state.keyLast4 = data.last4 || '';
      els.keyInput.value = '';
      const check = data.check || {};
      els.keyStatus.textContent = check.connected
        ? `✅ ${check.message || '연결됐어요.'}`
        : `저장했어요 · 연결 확인: ${check.message || '확인이 필요해요'}`;
      els.keyDeleteBtn.hidden = false;
      updateKeyHint();
      toast(check.connected ? '키를 연결했어요!' : '키를 저장했어요.');
    } catch (err) {
      els.keyStatus.textContent = err && err.message ? err.message : '저장하지 못했어요.';
      els.keyStatus.classList.add('off');
      toast(err && err.message ? err.message : '저장하지 못했어요.', true);
    } finally {
      els.keySaveBtn.disabled = false;
      els.keySaveBtn.textContent = '저장';
    }
  }

  async function deleteKey() {
    if (!window.confirm('저장한 Gemini 키를 지울까요?')) return;
    try {
      const res = await fetch('/api/settings/gemini', { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error((data && data.message) || '지우지 못했어요.');
      state.keyConfigured = false;
      state.keyLast4 = '';
      els.keyDeleteBtn.hidden = true;
      renderKeyStatus();
      updateKeyHint();
      toast('키를 지웠어요.');
    } catch (err) {
      toast(err && err.message ? err.message : '지우지 못했어요.', true);
    }
  }

  async function submitAgenda(event) {
    event.preventDefault();
    if (state.submitting) return;

    const kind = state.mode;
    const title = els.titleInput.value.trim();
    const body = els.bodyInput.value.trim();

    if (kind === 'agenda' && !title && !body) {
      toast('안건 제목을 적어 주세요.', true);
      els.titleInput.focus();
      return;
    }
    if (kind === 'message' && !body) {
      toast('내용을 적어 주세요.', true);
      els.bodyInput.focus();
      return;
    }

    state.submitting = true;
    els.submitBtn.disabled = true;
    els.submitBtn.textContent = '올리는 중…';

    try {
      const res = await fetch('/api/messages', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ kind, sender: '노이님', title, body }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error((data && data.message) || '저장하지 못했어요.');

      state.items.push(data.item);
      renderChat();
      els.titleInput.value = '';
      els.bodyInput.value = '';
      closeSheet();
      setSync('방금 저장됨');
      requestAnimationFrame(() => scrollBottom(true));
      toast(data.item.kind === 'agenda' ? '새 안건을 올렸어요!' : '톡방에 남겼어요!');
    } catch (err) {
      toast(err && err.message ? err.message : '저장하지 못했어요.', true);
    } finally {
      state.submitting = false;
      els.submitBtn.disabled = false;
      els.submitBtn.textContent = '올리기';
    }
  }



  /* ── 비서 멤버 (기본 3명 + 초대한 비서) ────────────────── */
  const TONE_LABEL = { mint: '민트', lavender: '라벤더', sky: '하늘', peach: '살구', lemon: '레몬', rose: '로즈',
    pickle: '민트', muse: '라벤더', keyring: '살구', other: '기본' };
  const newMemberForm = { emoji: '🤖', tone: 'mint', provider: 'gemini' };

  function toClientMember(raw) {
    return {
      id: raw.id,
      kind: raw.kind === 'custom' ? 'custom' : 'base',
      key: raw.key || raw.id,
      name: raw.sender || raw.nick,
      nick: raw.nick,
      service: raw.service || '',
      tone: raw.tone || 'mint',
      emoji: raw.emoji || '🤖',
      role: raw.role || '',
      provider: raw.provider || 'gemini',
      key_last4: raw.key_last4 || '',
      active: raw.active !== false,
    };
  }

  async function loadMembers() {
    try {
      const res = await fetch('/api/members?_=' + Date.now(), { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok || !Array.isArray(data.members) || !data.members.length) return;
      MEMBERS_ALL = data.members.map(toClientMember);
      MEMBERS = MEMBERS_ALL.filter((member) => member.active);
      renderMembersRow();
      renderQuickChips();
      updatePlaceholder();
      renderChat();
      if (els.memList) renderMemberSettings();
      if (els.drawer && els.drawer.classList.contains('show')) renderDrawer();
    } catch (err) {
      /* 연결이 안 되면 기본 3명 그대로 */
    }
  }

  function renderMemberSettings() {
    if (!els.memList) return;
    els.memList.replaceChildren();
    const list = MEMBERS_ALL.length ? MEMBERS_ALL : MEMBERS;
    list.forEach((member) => {
      const row = document.createElement('div');
      row.className = 'mem-item';

      const avatar = document.createElement('span');
      avatar.className = 'mem-avatar ' + member.tone;
      avatar.innerHTML = avatarFor(member);

      const body = document.createElement('div');
      body.className = 'mem-body';
      const name = document.createElement('span');
      name.className = 'mem-name';
      name.textContent = member.nick;
      if (member.service) {
        const service = document.createElement('span');
        service.className = 'mem-service';
        service.textContent = ` (${member.service})`;
        name.appendChild(service);
      }
      const meta = document.createElement('span');
      meta.className = 'mem-role';
      const providerLabel = member.provider === 'gemini' ? '공용 Gemini' : member.provider === 'openai' ? 'OpenAI' : 'Anthropic';
      meta.textContent = `${member.role || member.kind === 'base' ? member.role || '비서' : '새 비서'} · ${providerLabel}${member.key_last4 ? ` · 키 …${member.key_last4}` : ''}`;
      if (!member.role) meta.textContent = `${member.kind === 'base' ? '비서' : '새 비서'} · ${providerLabel}`;
      body.append(name, meta);

      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'mem-toggle' + (member.active ? ' on' : '');
      toggle.textContent = member.active ? '참여중' : '쉬는 중';
      toggle.setAttribute('aria-pressed', member.active ? 'true' : 'false');
      toggle.addEventListener('click', () => toggleMember(member, !member.active));

      row.append(avatar, body, toggle);
      if (member.kind === 'custom') {
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'mem-del';
        del.setAttribute('aria-label', '비서 삭제');
        del.textContent = '✕';
        del.addEventListener('click', () => removeMember(member));
        row.appendChild(del);
      }
      els.memList.appendChild(row);
    });
  }

  async function toggleMember(member, active) {
    try {
      const res = await fetch('/api/members/' + encodeURIComponent(member.id), {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ active }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error((data && data.message) || '바꾸지 못했어요.');
      await loadMembers();
      toast(`${member.nick}${active ? '를 다시 불렀어요.' : '는 잠시 쉬어요.'}`);
    } catch (err) {
      toast(err && err.message ? err.message : '바꾸지 못했어요.', true);
    }
  }

  async function removeMember(member) {
    if (!window.confirm(`${member.nick} (${member.service}) 비서를 지울까요? 지금까지의 대화는 그대로 남아요.`)) return;
    try {
      const res = await fetch('/api/members/' + encodeURIComponent(member.id), { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error((data && data.message) || '지우지 못했어요.');
      await loadMembers();
      toast('비서를 지웠어요.');
    } catch (err) {
      toast(err && err.message ? err.message : '지우지 못했어요.', true);
    }
  }

  async function submitNewMember(event) {
    event.preventDefault();
    const nick = String(els.memNick.value || '').trim();
    const service = String(els.memService.value || '').trim();
    const persona = String(els.memPersona.value || '').trim();
    if (!nick) {
      toast('비서 닉네임을 적어 주세요.', true);
      els.memNick.focus();
      return;
    }
    els.memSave.disabled = true;
    els.memSave.textContent = '초대 중…';
    try {
      const res = await fetch('/api/members', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          nick,
          service,
          persona,
          role: persona.slice(0, 160),
          emoji: newMemberForm.emoji,
          tone: newMemberForm.tone,
          provider: newMemberForm.provider,
          api_key: els.memKey.value.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error((data && data.message) || '초대하지 못했어요.');
      els.memForm.hidden = true;
      els.memNick.value = '';
      els.memService.value = '';
      els.memPersona.value = '';
      els.memKey.value = '';
      await loadMembers();
      toast(`${nick} 비서를 초대했어요! @${nick} 로 불러 보세요.`);
    } catch (err) {
      toast(err && err.message ? err.message : '초대하지 못했어요.', true);
    } finally {
      els.memSave.disabled = false;
      els.memSave.textContent = '초대하기';
    }
  }

  /* ── ⚙️ 채팅방 설정 (글자 크기 · 배경 · 데이터) ───────── */
  const SETTINGS_KEY = 'bt_settings_v1';
  const FS_PRESETS = [
    { px: 10.5, label: '아주 작게' },
    { px: 11.5, label: '더 작게' },
    { px: 12.5, label: '작게' },
    { px: 13.5, label: '보통' },
    { px: 15, label: '크게' },
    { px: 17, label: '아주 크게' },
  ];
  // 글꼴 — 기본 시스템 + 구글폰트 5종 + 앱이 직접 들고 있는 웹폰트 7종 (2026-12-11 v29)
  //   v28 — 두꺼운 '통통 주아체'(Jua)를 빼고, 직접 들고 있는 웹폰트 3종을 라이트(Light) 판으로 바꿔
  //   목록 11종을 모두 얇은 글씨로 맞췄다.
  //   v29 — 얇은 손글씨 '여린 고운밤체'(카페24 고운밤 · Cafe24Oneprettynight)를 더해 12종.
  //   웹폰트는 public/fonts/ 파일이라 CDN 이나 통신 상태와 상관없이 그대로 보인다.
  const FONTS = {
    system: { label: '기본 깔끔체', family: '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", Pretendard, "Malgun Gothic", sans-serif' },
    'gowun-dodum': { label: '동글 고운돋움', family: '"Gowun Dodum", -apple-system, sans-serif' },
    gaegu: { label: '아기자기 개구체', family: 'Gaegu, -apple-system, sans-serif' },
    gamja: { label: '감성 손글씨', family: '"Gamja Flower", Gaegu, sans-serif' },
    'gowun-batang': { label: '따뜻한 고운바탕', family: '"Gowun Batang", "Apple SD Gothic Neo", serif' },
    'nanum-round': { label: '둥근 나눔라운드', family: '"NanumSquareRound", "Gowun Dodum", -apple-system, sans-serif' },
    'omyu-pretty': { label: '오뮤 다예쁨체', family: '"omyu_pretty", "Gowun Dodum", sans-serif' },
    wooju: { label: '둥근 우주체', family: '"HakgyoansimWoojuR", "Gowun Dodum", sans-serif' },
    suite: { label: '부드러운 스위트체', family: '"SUITE", "NanumSquareRound", sans-serif' },
    pretendard: { label: '깔끔 프리텐다드', family: '"Pretendard Variable", Pretendard, -apple-system, sans-serif' },
    'poor-story': { label: '서툰 손글씨', family: '"Poor Story", Gaegu, sans-serif' },
    gounbam: { label: '여린 고운밤체', family: '"Cafe24Oneprettynight", "Gowun Dodum", sans-serif' },
  };
  // v26~v27 에 있던 글씨체 중 지금 목록에 없는 것 — 저장된 설정(bt_settings_v1)이 깨지지 않게
  // 가장 비슷한 새 글씨체로 옮겨 준다. (v28 — 두꺼운 '통통 주아체'는 얇은 둥근체로)
  const FONT_ALIAS = {
    dongle: 'omyu-pretty',
    'hi-melody': 'poor-story',
    'single-day': 'suite',
    sunflower: 'nanum-round',
    stylish: 'pretendard',
    jua: 'nanum-round',
  };
  const FONT_ROW_ORDER = ['system', 'gowun-dodum', 'gaegu', 'gamja', 'gowun-batang', 'nanum-round', 'omyu-pretty', 'wooju', 'suite', 'pretendard', 'poor-story', 'gounbam'];
  // 기본(보통 13.5px)일 때의 각 요소 크기 — 고른 크기에 비례해서 함께 커지고 작아진다.
  const FS_BASE = { bubble: 13.5, title: 17.5, name: 11, nick: 9, time: 10, agenda: 11.5, quick: 10.5, meta: 10, chip: 10.5, btn: 13 };
  const THEME_LABEL = {
    cream: '포근 크림', sky: '구름 하늘', butter: '버터 레몬', sage: '세이지 민트',
    lavender: '라벤더 밀크', peach: '살구 피치', soda: '소다 블루',
    vanilla: '바닐라 크림', pistachio: '피스타치오', milktea: '밀크티',
    cloud: '구름 그레이', mint: '민트 크림', periwinkle: '페리윙클',
    lemon: '상큼 레몬', aqua: '물빛 아쿠아',
  };
  const settings = { fs: 13.5, theme: 'cream', photo: '', font: 'system' };

  const half = (value) => Math.round(value * 2) / 2;

  /* 받침에 맞춰 '로 / 으로' 를 고른다 — 글꼴 이름이 '체·움' 처럼 받침 없이 끝나면 '로'. */
  function roParticle(word) {
    const text = String(word || '').trim();
    const code = text.charCodeAt(text.length - 1) - 0xac00;
    if (!(code >= 0 && code <= 11171)) return '로';
    return code % 28 === 0 ? '로' : '으로';
  }

  function applyFontSize(px, { save = true } = {}) {
    const size = Math.min(18, Math.max(10, Number(px) || 13.5));
    const ratio = size / FS_BASE.bubble;
    const root = document.documentElement.style;
    root.setProperty('--fs-bubble', `${half(size)}px`);
    root.setProperty('--fs-title', `${half(FS_BASE.title * ratio)}px`);
    root.setProperty('--fs-name', `${half(FS_BASE.name * ratio)}px`);
    root.setProperty('--fs-nick', `${half(Math.max(8, FS_BASE.nick * ratio))}px`);
    root.setProperty('--fs-time', `${half(Math.max(8.5, FS_BASE.time * ratio))}px`);
    root.setProperty('--fs-agenda', `${half(FS_BASE.agenda * ratio)}px`);
    root.setProperty('--fs-quick', `${half(FS_BASE.quick * ratio)}px`);
    root.setProperty('--fs-meta', `${half(FS_BASE.meta * ratio)}px`);
    root.setProperty('--fs-chip', `${half(FS_BASE.chip * ratio)}px`);
    root.setProperty('--fs-btn', `${half(FS_BASE.btn * ratio)}px`);
    settings.fs = size;

    const nearest = FS_PRESETS.reduce((best, item) => (Math.abs(item.px - size) < Math.abs(best.px - size) ? item : best), FS_PRESETS[0]);
    if (els.fsValue) els.fsValue.textContent = `${nearest.label} · ${half(size)}px`;
    if (els.fsSlider && Number(els.fsSlider.value) !== size) els.fsSlider.value = String(size);
    if (els.fsOpts) {
      Array.from(els.fsOpts.querySelectorAll('.fs-opt')).forEach((btn) => {
        btn.classList.toggle('active', Number(btn.dataset.size) === nearest.px && Math.abs(size - nearest.px) < 0.26);
      });
    }
    if (save) saveSettings();
  }

  function resolveFontKey(name) {
    if (FONTS[name]) return name;
    const alias = FONT_ALIAS[name];
    return alias && FONTS[alias] ? alias : 'system';
  }

  function applyFont(name, { save = true } = {}) {
    const key = resolveFontKey(name);
    settings.font = key;
    document.documentElement.style.setProperty('--app-font', FONTS[key].family);
    if (els.fontValue) els.fontValue.textContent = FONTS[key].label;
    const row = els.fontRow;
    if (row) {
      Array.from(row.querySelectorAll('.font-opt')).forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.font === key);
        const preset = FONTS[btn.dataset.font];
        if (preset) btn.style.fontFamily = preset.family;
      });
    }
    if (save) saveSettings();
  }

  /* ── 맨 위 상태바 색을 테마와 맞춘다 ────────────────────
     iOS 홈화면 앱은 페이지 맨 위(상태바 뒤) 색을 페이지가 열릴 때 한 번 샘플하고,
     iOS 26 부터는 theme-color 메타 대신 body 배경색을 본다. 그래서
       1) body·html 배경색을 테마 색으로 맞추고
       2) theme-color 메타도 같이 바꾸고(안드로이드·구버전 iOS)
       3) 테마를 바꾼 직후 잠깐 같은 색 띠를 fixed 로 붙였다 떼어(iOS 26 다시 샘플)
     세 가지를 함께 한다. */
  function themeSurfaceColor() {
    if (document.documentElement.classList.contains('has-photo')) return '#fffaf5';
    const value = getComputedStyle(document.documentElement).getPropertyValue('--strip-bg').trim();
    return value || '#f5faff';
  }

  function nudgeStatusBarSample(color) {
    if (!document.body) return;
    const strip = document.createElement('div');
    strip.setAttribute('aria-hidden', 'true');
    strip.style.cssText = `position:fixed;top:0;left:0;right:0;height:16px;z-index:2147483647;background:${color};pointer-events:none;`;
    document.body.appendChild(strip);
    requestAnimationFrame(() => requestAnimationFrame(() => strip.remove()));
  }

  function syncStatusBarColor({ nudge = false } = {}) {
    const color = themeSurfaceColor();
    document.documentElement.style.backgroundColor = color;
    if (document.body) document.body.style.backgroundColor = color;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta && meta.getAttribute('content') !== color) meta.setAttribute('content', color);
    if (nudge) nudgeStatusBarSample(color);
  }

  function applyTheme(name, { save = true } = {}) {
    const theme = THEME_LABEL[name] ? name : 'cream';
    if (theme === 'cream') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', theme);
    settings.theme = theme;
    if (els.thValue) els.thValue.textContent = THEME_LABEL[theme];
    if (els.thRow) {
      Array.from(els.thRow.querySelectorAll('.th-swatch')).forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.theme === theme);
      });
    }
    syncStatusBarColor({ nudge: true });
    if (save) saveSettings();
  }

  function applyPhoto(dataUrl, { save = true } = {}) {
    const root = document.documentElement;
    if (dataUrl) {
      root.style.setProperty('--bg-photo', `url("${dataUrl}")`);
      root.classList.add('has-photo');
      settings.photo = dataUrl;
    } else {
      root.style.removeProperty('--bg-photo');
      root.classList.remove('has-photo');
      settings.photo = '';
    }
    syncStatusBarColor({ nudge: true });
    if (save) saveSettings();
  }

  function saveSettings() {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch (err) {
      // 사진이 너무 크면 저장 공간이 모자랄 수 있다 — 글자·테마는 살리고 알려 준다
      try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify({ fs: settings.fs, theme: settings.theme, font: settings.font }));
      } catch (err2) {
        /* 무시 */
      }
      toast('사진 배경은 이 기기에 저장하지 못했어요. 글자 크기·테마는 저장됐어요.', true);
    }
  }

  function loadSettings() {
    try {
      const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
      if (typeof raw.fs === 'number') settings.fs = Math.min(18, Math.max(10, raw.fs));
      if (THEME_LABEL[raw.theme]) settings.theme = raw.theme;
      if (typeof raw.photo === 'string' && raw.photo.startsWith('data:image/')) settings.photo = raw.photo;
      if (FONTS[raw.font]) settings.font = raw.font;
      else if (FONT_ALIAS[raw.font] && FONTS[FONT_ALIAS[raw.font]]) settings.font = FONT_ALIAS[raw.font];
    } catch (err) {
      /* 처음 열었거나 깨졌으면 기본값 */
    }
    applyFontSize(settings.fs, { save: false });
    applyFont(settings.font, { save: false });
    applyTheme(settings.theme, { save: false });
    applyPhoto(settings.photo, { save: false });
  }

  function displaySender(name) {
    const member = memberOfName(name);
    return member ? `${member.nick} (${member.service})` : String(name || '');
  }

  function updateSettingsData() {
    if (!els.setMsgCount) return;
    const messages = state.items.filter((item) => item.kind === 'message');
    const agendas = state.items.filter((item) => item.kind === 'agenda');
    const mediaItems = state.items.filter((item) => item.media && item.media.url);
    els.setMsgCount.textContent = `${messages.length}건`;
    els.setMediaCount.textContent = `${mediaItems.length}개`;
    els.setAgendaCount.textContent = `${agendas.length}개`;
  }

  function openSettings() {
    loadSettings();
    updateSettingsData();
    renderMemberSettings();
    if (els.setBackdrop) els.setBackdrop.hidden = false;
    els.setSheet.hidden = false;
  }

  function closeSettings() {
    if (els.setBackdrop) els.setBackdrop.hidden = true;
    els.setSheet.hidden = true;
  }

  /* ── 🔒 암호 잠금 (이 기기 화면 잠금) ────────────────────
     · 4자리 숫자 암호. SHA-256 해시(+랜덤 salt)로만 이 기기 localStorage 에 저장하고
       서버·API·아침 브리핑 자동 등록에는 관여하지 않는다(클라이언트 화면 잠금).
     · 앱을 열 때, 그리고 30초 넘게 다른 앱에 다녀오면 잠금 화면이 채팅 내용을 가리고 먼저 뜬다. */
  const LOCK_KEY = 'bt_lock_v1';
  const LOCK_RELOCK_MS = 30 * 1000;
  const LOCK_ACTIONS = {
    enable: { title: '🔒 암호 잠금 켜기', done: '암호 잠금을 켰어요. 앱을 열면 4자리 암호를 물어봐요.' },
    change: { title: '🔒 암호 변경', done: '암호를 바꿨어요. 다음부터 새 암호로 열려요.' },
    disable: { title: '🔓 암호 잠금 끄기', done: '암호 잠금을 껐어요.' },
  };
  const lockState = { enabled: false, salt: '', hash: '', buffer: '', pending: '', step: 'enter', action: 'enable', hiddenAt: 0 };

  function paintLockDots(container, count) {
    if (!container) return;
    Array.from(container.querySelectorAll('i')).forEach((dot, index) => {
      dot.classList.toggle('on', index < count);
    });
  }

  function shakeLockDots(container) {
    if (!container) return;
    container.classList.remove('shake');
    void container.offsetWidth;
    container.classList.add('shake');
    setTimeout(() => container.classList.remove('shake'), 470);
  }

  function randomLockSalt() {
    try {
      const bytes = new Uint8Array(16);
      window.crypto.getRandomValues(bytes);
      return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    } catch (err) {
      return `t${Date.now().toString(16)}`;
    }
  }

  async function hashLockPin(pin, salt) {
    const text = `bt-lock-v1:${salt}:${pin}`;
    try {
      const digest = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
      return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
    } catch (err) {
      // crypto.subtle 을 못 쓰는 아주 오래된 웹뷰용 대체 해시(화면 잠금 용도)
      let a = 0x811c9dc5;
      let b = 0x9e3779b9;
      for (let i = 0; i < text.length; i += 1) {
        a = Math.imul(a ^ text.charCodeAt(i), 16777619) >>> 0;
        b = Math.imul(b + text.charCodeAt(i) + i, 2654435761) >>> 0;
      }
      return `fb${a.toString(16)}${b.toString(16)}${text.length.toString(16)}`;
    }
  }

  function updateLockSettings() {
    if (els.lockToggle) {
      els.lockToggle.classList.toggle('on', lockState.enabled);
      els.lockToggle.setAttribute('aria-checked', lockState.enabled ? 'true' : 'false');
      els.lockToggle.setAttribute('aria-label', lockState.enabled ? '암호 잠금 끄기' : '암호 잠금 켜기');
    }
    if (els.lockStateValue) els.lockStateValue.textContent = lockState.enabled ? '켜짐' : '꺼짐';
    if (els.lockChangeBtn) els.lockChangeBtn.disabled = !lockState.enabled;
  }

  function readLock() {
    try {
      const raw = JSON.parse(localStorage.getItem(LOCK_KEY) || '{}') || {};
      if (raw.enabled && typeof raw.hash === 'string' && raw.hash.length >= 32) {
        lockState.enabled = true;
        lockState.hash = raw.hash;
        lockState.salt = typeof raw.salt === 'string' ? raw.salt : '';
      }
    } catch (err) {
      /* 없거나 깨졌으면 잠그지 않는다 */
    }
    // 저장된 잠금이 없는데 첫 화면 클래스만 남아 있으면 바로 풀어 준다
    if (!lockState.enabled) document.documentElement.classList.remove('locked');
    updateLockSettings();
  }

  function writeLock() {
    if (!lockState.enabled) {
      try { localStorage.removeItem(LOCK_KEY); } catch (err) { /* 무시 */ }
      return;
    }
    try {
      localStorage.setItem(LOCK_KEY, JSON.stringify({
        v: 1,
        enabled: true,
        salt: lockState.salt,
        hash: lockState.hash,
        at: new Date().toISOString(),
      }));
    } catch (err) {
      toast('암호를 이 기기에 저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요.', true);
    }
  }

  function showLockScreen() {
    if (!lockState.enabled) return;
    lockState.buffer = '';
    lockState.hiddenAt = 0;
    paintLockDots(els.lockDots, 0);
    if (els.lockMsg) els.lockMsg.textContent = '';
    if (els.setSheet && !els.setSheet.hidden) closeSettings();
    if (els.drawer && els.drawer.classList.contains('show')) closeDrawer();
    document.documentElement.classList.add('locked');
    // 잠금 동안에는 뒤의 채팅을 초점·스크린리더에서도 감춘다
    if (els.app) els.app.inert = true;
    if (document.activeElement && typeof document.activeElement.blur === 'function') document.activeElement.blur();
  }

  function hideLockScreen() {
    document.documentElement.classList.remove('locked');
    if (els.app) els.app.inert = false;
    lockState.buffer = '';
    paintLockDots(els.lockDots, 0);
    if (els.lockMsg) els.lockMsg.textContent = '';
  }

  async function submitUnlock() {
    const pin = lockState.buffer;
    lockState.buffer = '';
    const hash = await hashLockPin(pin, lockState.salt);
    if (hash === lockState.hash) {
      hideLockScreen();
      return;
    }
    paintLockDots(els.lockDots, 0);
    shakeLockDots(els.lockDots);
    if (els.lockMsg) els.lockMsg.textContent = '암호가 맞지 않아요';
  }

  function paintLockSetupStep() {
    if (!els.lockSetupSub) return;
    els.lockSetupSub.textContent =
      lockState.step === 'verify' ? '지금 쓰는 4자리 암호를 입력해 주세요'
        : lockState.step === 'confirm' ? '한 번 더 입력해 주세요' : '새 4자리 암호를 입력해 주세요';
  }

  function openLockSetup(action) {
    lockState.action = LOCK_ACTIONS[action] ? action : 'enable';
    lockState.pending = '';
    lockState.buffer = '';
    lockState.step = lockState.action === 'enable' ? 'enter' : 'verify';
    paintLockDots(els.lockSetupDots, 0);
    if (els.lockSetupMsg) els.lockSetupMsg.textContent = '';
    if (els.lockSetupTitle) els.lockSetupTitle.textContent = LOCK_ACTIONS[lockState.action].title;
    paintLockSetupStep();
    if (els.lockSetup) els.lockSetup.hidden = false;
  }

  function closeLockSetup() {
    if (els.lockSetup) els.lockSetup.hidden = true;
    lockState.buffer = '';
    lockState.pending = '';
    paintLockDots(els.lockSetupDots, 0);
    if (els.lockSetupMsg) els.lockSetupMsg.textContent = '';
  }

  async function submitLockSetup() {
    const pin = lockState.buffer;
    lockState.buffer = '';

    if (lockState.step === 'verify') {
      const hash = await hashLockPin(pin, lockState.salt);
      if (hash !== lockState.hash) {
        paintLockDots(els.lockSetupDots, 0);
        shakeLockDots(els.lockSetupDots);
        if (els.lockSetupMsg) els.lockSetupMsg.textContent = '암호가 맞지 않아요';
        return;
      }
      if (lockState.action === 'disable') {
        lockState.enabled = false;
        lockState.salt = '';
        lockState.hash = '';
        writeLock();
        updateLockSettings();
        closeLockSetup();
        toast(LOCK_ACTIONS.disable.done);
        return;
      }
      // 암호 변경 — 지금 암호 확인 뒤 새 암호 입력으로
      lockState.step = 'enter';
      lockState.pending = '';
      paintLockDots(els.lockSetupDots, 0);
      if (els.lockSetupMsg) els.lockSetupMsg.textContent = '';
      paintLockSetupStep();
      return;
    }

    if (lockState.step === 'enter') {
      lockState.pending = pin;
      lockState.step = 'confirm';
      paintLockDots(els.lockSetupDots, 0);
      if (els.lockSetupMsg) els.lockSetupMsg.textContent = '';
      paintLockSetupStep();
      return;
    }

    // 확인 입력
    if (pin !== lockState.pending) {
      lockState.pending = '';
      lockState.step = 'enter';
      paintLockDots(els.lockSetupDots, 0);
      shakeLockDots(els.lockSetupDots);
      if (els.lockSetupMsg) els.lockSetupMsg.textContent = '두 번 입력한 암호가 달라요. 처음부터 다시 입력해 주세요';
      paintLockSetupStep();
      return;
    }

    const salt = randomLockSalt();
    const hash = await hashLockPin(pin, salt);
    lockState.enabled = true;
    lockState.salt = salt;
    lockState.hash = hash;
    writeLock();
    updateLockSettings();
    closeLockSetup();
    toast(LOCK_ACTIONS[lockState.action].done);
  }

  function pressLockKey(kind, key) {
    const dots = kind === 'setup' ? els.lockSetupDots : els.lockDots;
    const msgEl = kind === 'setup' ? els.lockSetupMsg : els.lockMsg;
    if (key === 'del') {
      lockState.buffer = lockState.buffer.slice(0, -1);
      paintLockDots(dots, lockState.buffer.length);
      return;
    }
    if (!/^\d$/.test(key) || lockState.buffer.length >= 4) return;
    lockState.buffer += key;
    paintLockDots(dots, lockState.buffer.length);
    if (msgEl) msgEl.textContent = '';
    if (lockState.buffer.length === 4) {
      if (kind === 'setup') submitLockSetup();
      else submitUnlock();
    }
  }

  async function pickBackgroundPhoto(file) {
    if (!file) return;
    if (!file.type.startsWith('image/')) {

      toast('사진 파일만 배경으로 쓸 수 있어요.', true);
      return;
    }
    try {
      const url = URL.createObjectURL(file);
      const img = await loadImageElement(url);
      const maxSide = 1400;
      const ratio = Math.min(1, maxSide / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round((img.naturalWidth || maxSide) * ratio));
      canvas.height = Math.max(1, Math.round((img.naturalHeight || maxSide) * ratio));
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
      applyPhoto(dataUrl);
      toast('배경 사진을 바꿨어요!');
    } catch (err) {
      toast('사진을 배경으로 쓰지 못했어요.', true);
    } finally {
      if (els.setPhotoInput) els.setPhotoInput.value = '';
    }
  }

  function exportChat() {
    const lines = [];
    lines.push(`비서톡 대화 내보내기`);
    lines.push(`내보낸 때: ${new Date().toLocaleString('ko-KR')}`);
    lines.push(`대화 ${state.items.filter((i) => i.kind === 'message').length}건 · 안건 ${state.items.filter((i) => i.kind === 'agenda').length}개`);
    lines.push('');
    state.items.forEach((item) => {
      if (item.kind === 'agenda') {
        lines.push('');
        lines.push(`[안건] ${item.title || ''}`);
        if (item.body) lines.push(`${shortTime(item.time)} ${displaySender(item.sender)}: ${item.body}`);
        return;
      }
      const attach = item.media ? ` [첨부 ${item.media.kind === 'video' ? '영상' : '사진'} ${item.media.url}]` : '';
      lines.push(`${shortTime(item.time)} ${displaySender(item.sender)}: ${item.body || ''}${attach}`);
    });
    const text = lines.join('\n');
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `비서톡-대화-${kstKey()}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast('대화를 txt 파일로 내려받았어요.');
  }

  async function cleanMedia() {
    if (!window.confirm('어디에도 안 붙은 사진·영상 파일을 지울까요? 대화에 붙은 첨부는 그대로 남아요.')) return;
    try {
      const res = await fetch('/api/media/cleanup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error((data && data.message) || '정리하지 못했어요.');
      toast(data.removed ? `안 쓰는 첨부 ${data.removed}개를 지웠어요.` : '지울 첨부가 없어요.');
      await loadMessages();
      updateSettingsData();
    } catch (err) {
      toast(err && err.message ? err.message : '정리하지 못했어요.', true);
    }
  }

  async function deleteOldMessages() {
    const cutoff = Date.now() - 30 * 86400000;
    const old = state.items.filter((item) => {
      const when = Date.parse(item.created_at || '');
      return Number.isFinite(when) && when < cutoff;
    });
    if (!old.length) {
      toast('30일이 지난 대화가 없어요.');
      return;
    }
    if (!window.confirm(`30일이 지난 대화 ${old.length}건을 지울까요? 되돌릴 수 없어요.`)) return;
    if (!window.confirm('정말 지울까요? 내보내기(.txt)로 먼저 남겨 둘 수 있어요.')) return;
    let removed = 0;
    for (const item of old) {
      try {
        const res = await fetch('/api/messages/' + encodeURIComponent(item.id), { method: 'DELETE' });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.ok) removed += 1;
      } catch (err) {
        /* 하나 실패해도 계속 */
      }
    }
    await loadMessages();
    updateSettingsData();
    toast(`${removed}건을 지웠어요.`);
  }

  /* ── 이벤트 연결 ─────────────────────────────────────── */
  if (els.searchToggle) els.searchToggle.addEventListener('click', () => (search.open ? closeSearch() : openSearch()));
  if (els.searchClose) els.searchClose.addEventListener('click', closeSearch);
  if (els.searchInput) {
    let searchTimer = 0;
    els.searchInput.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        search.query = els.searchInput.value;
        runSearch();
        if (search.hits.length) {
          const first = search.hits[0];
          requestAnimationFrame(() => scrollToItem(first.id));
        }
      }, 160);
    });
    els.searchInput.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      jumpToHit(search.hits.length > 1 ? 1 : 0);
    });
    els.searchInput.addEventListener('search', () => {
      if (!els.searchInput.value) {
        search.query = '';
        runSearch();
      }
    });
  }
  if (els.searchCalBtn) els.searchCalBtn.addEventListener('click', () => toggleSearchPanel('cal'));
  if (els.searchWhoBtn) els.searchWhoBtn.addEventListener('click', () => toggleSearchPanel('who'));
  if (els.sbcPrev) {
    els.sbcPrev.addEventListener('click', () => {
      search.calCursor = new Date(search.calCursor.getFullYear(), search.calCursor.getMonth() - 1, 1, 12);
      renderSearchCalendar();
    });
  }
  if (els.sbcNext) {
    els.sbcNext.addEventListener('click', () => {
      search.calCursor = new Date(search.calCursor.getFullYear(), search.calCursor.getMonth() + 1, 1, 12);
      renderSearchCalendar();
    });
  }
  if (els.searchPrev) els.searchPrev.addEventListener('click', () => jumpToHit(-1));
  if (els.searchNext) els.searchNext.addEventListener('click', () => jumpToHit(1));

  if (els.drawerToggle) els.drawerToggle.addEventListener('click', () => (els.drawer.classList.contains('show') ? closeDrawer() : openDrawer()));
  if (els.drawerClose) els.drawerClose.addEventListener('click', closeDrawer);
  if (els.drawerBackdrop) els.drawerBackdrop.addEventListener('click', closeDrawer);
  if (els.drawerRefresh) {
    els.drawerRefresh.addEventListener('click', async () => {
      closeDrawer();
      await loadMessages();
      toast('새로고침했어요.');
    });
  }
  if (els.drawerMediaRow) {
    els.drawerMediaRow.addEventListener('click', () => {
      const first = state.items.filter((item) => item.media && item.media.url).slice(-1)[0];
      if (!first) {
        toast('아직 올린 사진이나 영상이 없어요.');
        return;
      }
      closeDrawer();
      setTimeout(() => scrollToItem(first.id), 140);
    });
  }
  if (els.drcPrev) {
    els.drcPrev.addEventListener('click', () => {
      drcCursor = new Date(drcCursor.getFullYear(), drcCursor.getMonth() - 1, 1, 12);
      renderMiniCalendar();
    });
  }
  if (els.drcNext) {
    els.drcNext.addEventListener('click', () => {
      drcCursor = new Date(drcCursor.getFullYear(), drcCursor.getMonth() + 1, 1, 12);
      renderMiniCalendar();
    });
  }
  if (els.drcMore) {
    els.drcMore.addEventListener('click', () => {
      closeDrawer();
      cal.cursor = new Date(drcCursor.getFullYear(), drcCursor.getMonth(), 1, 12);
      cal.selected = cal.selected || kstKey();
      setTimeout(() => openCalendar(), 180);
    });
  }

  if (els.keyBtn) els.keyBtn.addEventListener('click', openKeySheet);
  if (els.drawerKeyBtn) {
    els.drawerKeyBtn.addEventListener('click', () => {
      closeDrawer();
      setTimeout(openKeySheet, 220);
    });
  }
  if (els.keyClose) els.keyClose.addEventListener('click', closeKeySheet);
  if (els.keyBackdrop) els.keyBackdrop.addEventListener('mousedown', (event) => {
    if (event.target === els.keyBackdrop) closeKeySheet();
  });
  if (els.keyForm) els.keyForm.addEventListener('submit', saveKey);
  if (els.keyDeleteBtn) els.keyDeleteBtn.addEventListener('click', deleteKey);

  els.sendBtn.addEventListener('click', sendChat);
  els.input.addEventListener('input', () => {
    autoGrow();
    updateMentionPop();
  });
  els.input.addEventListener('blur', () => setTimeout(hideMentionPop, 120));
  els.input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      sendChat();
    }
  });
  els.composerHint.addEventListener('click', openKeySheet);

  // ＋ 메뉴 — 사진 · 영상 · 새 안건
  if (els.plusBtn) {
    els.plusBtn.addEventListener('click', () => toggleAttachMenu());
  }
  if (els.attachMenu) {
    els.attachMenu.addEventListener('click', (event) => {
      const btn = event.target.closest('.am-item');
      if (!btn) return;
      const act = btn.dataset.act;
      toggleAttachMenu(false);
      if (act === 'photo') els.photoInput.click();
      else if (act === 'video') els.videoInput.click();
      else if (act === 'agenda') openSheet();
    });
  }
  if (els.photoInput) {
    els.photoInput.addEventListener('change', () => pickFile('image', els.photoInput.files && els.photoInput.files[0]));
  }
  if (els.videoInput) {
    els.videoInput.addEventListener('change', () => pickFile('video', els.videoInput.files && els.videoInput.files[0]));
  }
  if (els.apRemove) els.apRemove.addEventListener('click', () => {
    clearAttach();
    toast('첨부를 뺐어요.');
  });

  if (els.lightboxClose) els.lightboxClose.addEventListener('click', closeLightbox);
  if (els.lightbox) {
    els.lightbox.addEventListener('click', (event) => {
      if (event.target === els.lightbox) closeLightbox();
    });
  }

  if (els.sheetClose) els.sheetClose.addEventListener('click', closeSheet);
  if (els.cancelBtn) els.cancelBtn.addEventListener('click', closeSheet);
  if (els.sheetBackdrop) els.sheetBackdrop.addEventListener('mousedown', (event) => {
    if (event.target === els.sheetBackdrop) closeSheet();
  });
  if (els.form) els.form.addEventListener('submit', submitAgenda);
  els.modeBtns.forEach((btn) => btn.addEventListener('click', () => setMode(btn.dataset.mode)));

  // 달력 조작
  if (els.calClose) els.calClose.addEventListener('click', closeCalendar);
  if (els.calBackdrop) els.calBackdrop.addEventListener('click', closeCalendar);
  if (els.calPrev) els.calPrev.addEventListener('click', () => shiftMonth(-1));
  if (els.calNext) els.calNext.addEventListener('click', () => shiftMonth(1));
  if (els.calTodayBtn) {
    els.calTodayBtn.addEventListener('click', () => {
      cal.cursor = new Date();
      cal.selected = kstKey();
      loadCalendar().then(renderCalendar);
    });
  }
  if (els.calAddBtn) {
    els.calAddBtn.addEventListener('click', () => {
      els.calForm.hidden = !els.calForm.hidden;
      if (!els.calForm.hidden) {
        els.calDateInput.value = cal.selected || kstKey();
        els.calTitleInput.value = '';
        setTimeout(() => els.calTitleInput.focus({ preventScroll: true }), 60);
      }
    });
  }
  if (els.calFormCancel) els.calFormCancel.addEventListener('click', () => { els.calForm.hidden = true; });
  if (els.calForm) {
    els.calForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const title = els.calTitleInput.value.trim();
      const date = els.calDateInput.value || cal.selected;
      const time = els.calTimeInput.value;
      const allDay = !time || els.calAllDayInput.checked;
      if (!title) {
        toast('일정 이름을 적어 주세요.', true);
        return;
      }
      if (!date) {
        toast('날짜를 골라 주세요.', true);
        return;
      }
      const start = allDay ? `${date}T00:00:00+09:00` : `${date}T${time}:00+09:00`;
      try {
        const res = await fetch('/api/calendar', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ title, start, end: start, all_day: allDay, calendar: '노이 캘린더' }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) throw new Error((data && data.message) || '일정을 저장하지 못했어요.');
        els.calForm.hidden = true;
        els.calTitleInput.value = '';
        els.calTimeInput.value = '';
        cal.cache.clear();
        cal.selected = date;
        await loadCalendar({ force: true });
        renderCalendar();
        toast('일정을 추가했어요!');
      } catch (err) {
        toast(err && err.message ? err.message : '일정을 저장하지 못했어요.', true);
      }
    });
  }



  // 비서 멤버 관리
  if (els.addMemberBtn) {
    els.addMemberBtn.addEventListener('click', () => {
      els.memForm.hidden = !els.memForm.hidden;
      if (!els.memForm.hidden) setTimeout(() => els.memNick.focus({ preventScroll: true }), 60);
    });
  }
  if (els.memCancel) els.memCancel.addEventListener('click', () => { els.memForm.hidden = true; });
  if (els.memForm) els.memForm.addEventListener('submit', submitNewMember);
  if (els.memEmojiRow) {
    els.memEmojiRow.addEventListener('click', (event) => {
      const btn = event.target.closest('.emoji-opt');
      if (!btn) return;
      newMemberForm.emoji = btn.dataset.emoji;
      Array.from(els.memEmojiRow.querySelectorAll('.emoji-opt')).forEach((b) => b.classList.toggle('active', b === btn));
    });
  }
  if (els.memToneRow) {
    els.memToneRow.addEventListener('click', (event) => {
      const btn = event.target.closest('.tone-opt');
      if (!btn) return;
      newMemberForm.tone = btn.dataset.tone;
      Array.from(els.memToneRow.querySelectorAll('.tone-opt')).forEach((b) => b.classList.toggle('active', b === btn));
    });
  }
  if (els.memProvRow) {
    els.memProvRow.addEventListener('click', (event) => {
      const btn = event.target.closest('.prov-opt');
      if (!btn) return;
      newMemberForm.provider = btn.dataset.prov;
      Array.from(els.memProvRow.querySelectorAll('.prov-opt')).forEach((b) => b.classList.toggle('active', b === btn));
      if (els.memKey) els.memKey.placeholder = newMemberForm.provider === 'gemini'
        ? '별도 API 키 (공용 Gemini면 비워도 돼요)'
        : `${newMemberForm.provider === 'openai' ? 'OpenAI' : 'Anthropic'} API 키 (필수)`;
    });
  }

  // 설정 화면
  if (els.settingsBtn) {
    els.settingsBtn.addEventListener('click', () => {
      closeDrawer();
      setTimeout(openSettings, 200);
    });
  }
  if (els.setClose) els.setClose.addEventListener('click', closeSettings);
  if (els.setBackdrop) els.setBackdrop.addEventListener('click', closeSettings);
  if (els.fsOpts) {
    els.fsOpts.addEventListener('click', (event) => {
      const btn = event.target.closest('.fs-opt');
      if (!btn) return;
      applyFontSize(Number(btn.dataset.size));
      const label = FS_PRESETS.find((item) => item.px === Number(btn.dataset.size));
      toast(`글자 크기를 ${label ? label.label : Number(btn.dataset.size) + 'px'}로 맞췄어요.`);
    });
  }
  if (els.fsSlider) {
    els.fsSlider.addEventListener('input', () => applyFontSize(Number(els.fsSlider.value)));
  }
  if (els.fontRow) {
    els.fontRow.addEventListener('click', (event) => {
      const btn = event.target.closest('.font-opt');
      if (!btn) return;
      applyFont(btn.dataset.font);
      // v29 — '체/움' 처럼 받침 없는 이름 뒤에 '(으)로'가 그대로 보이지 않게 조사를 골라 쓴다
      const picked = FONTS[btn.dataset.font] ? FONTS[btn.dataset.font].label : '기본 깔끔체';
      toast(`글꼴을 '${picked}'${roParticle(picked)} 바꿨어요.`);
    });
  }
  if (els.thRow) {
    els.thRow.addEventListener('click', (event) => {
      const btn = event.target.closest('.th-swatch');
      if (!btn) return;
      applyTheme(btn.dataset.theme);
    });
  }
  if (els.setPhotoBtn) els.setPhotoBtn.addEventListener('click', () => els.setPhotoInput.click());
  if (els.setPhotoInput) {
    els.setPhotoInput.addEventListener('change', () => pickBackgroundPhoto(els.setPhotoInput.files && els.setPhotoInput.files[0]));
  }
  if (els.setPhotoReset) {
    els.setPhotoReset.addEventListener('click', () => {
      applyPhoto('');
      applyTheme('cream');
      toast('배경을 기본 크림으로 되돌렸어요.');
    });
  }
  if (els.setExportBtn) els.setExportBtn.addEventListener('click', exportChat);
  if (els.setCleanBtn) els.setCleanBtn.addEventListener('click', cleanMedia);
  if (els.setOldBtn) els.setOldBtn.addEventListener('click', deleteOldMessages);
  if (els.setKeyBtn) {
    els.setKeyBtn.addEventListener('click', () => {
      closeSettings();
      setTimeout(openKeySheet, 200);
    });
  }
  if (els.setCalBtn) {
    els.setCalBtn.addEventListener('click', () => {
      closeSettings();
      setTimeout(openCalendar, 200);
    });
  }

  // 암호 잠금 — 설정 스위치·암호 변경·키패드
  if (els.lockToggle) {
    els.lockToggle.addEventListener('click', () => {
      if (lockState.enabled) openLockSetup('disable');
      else openLockSetup('enable');
    });
  }
  if (els.lockChangeBtn) {
    els.lockChangeBtn.addEventListener('click', () => {
      if (lockState.enabled) openLockSetup('change');
    });
  }
  if (els.lockSetupCancel) els.lockSetupCancel.addEventListener('click', closeLockSetup);
  if (els.lockSetup) {
    els.lockSetup.addEventListener('click', (event) => {
      if (event.target === els.lockSetup) closeLockSetup();
    });
  }
  [
    [els.lockPad, 'unlock'],
    [els.lockSetupPad, 'setup'],
  ].forEach(([pad, kind]) => {
    if (!pad) return;
    pad.addEventListener('click', (event) => {
      const btn = event.target.closest('.lock-key');
      if (!btn) return;
      pressLockKey(kind, btn.dataset.key);
    });
  });

  document.addEventListener('keydown', (event) => {
    const locked = document.documentElement.classList.contains('locked');
    const setupOpen = Boolean(els.lockSetup && !els.lockSetup.hidden);
    if (!locked && !setupOpen) return;
    if (/^\d$/.test(event.key)) {
      pressLockKey(setupOpen ? 'setup' : 'unlock', event.key);
      event.preventDefault();
    } else if (event.key === 'Backspace') {
      pressLockKey(setupOpen ? 'setup' : 'unlock', 'del');
      event.preventDefault();
    }
  });

  // 다른 앱에 다녀온 뒤 일정 시간이 지나면 다시 잠근다
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      lockState.hiddenAt = Date.now();
      return;
    }
    if (lockState.enabled && lockState.hiddenAt && Date.now() - lockState.hiddenAt >= LOCK_RELOCK_MS) {
      showLockScreen();
    }
    lockState.hiddenAt = 0;
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (document.documentElement.classList.contains('locked')) return;
    if (els.lockSetup && !els.lockSetup.hidden) closeLockSetup();
    else if (els.lightbox && !els.lightbox.hidden) closeLightbox();
    else if (els.setSheet && !els.setSheet.hidden) closeSettings();
    else if (els.calSheet && !els.calSheet.hidden) closeCalendar();
    else if (els.drawer && els.drawer.classList.contains('show')) closeDrawer();
    else if (!els.keyBackdrop.hidden) closeKeySheet();
    else if (!els.sheetBackdrop.hidden) closeSheet();
    else if (search.open) closeSearch();
    else if (!els.attachMenu.hidden) toggleAttachMenu(false);
  });

  // 다른 곳을 누르면 ＋ 메뉴가 닫힌다
  document.addEventListener('click', (event) => {
    if ((search.calOpen || search.whoOpen) && !els.searchBar.contains(event.target)) closeSearchPanels();
  });

  document.addEventListener('click', (event) => {
    if (els.attachMenu.hidden) return;
    if (els.attachMenu.contains(event.target) || els.plusBtn.contains(event.target)) return;
    toggleAttachMenu(false);
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      loadMessages({ silent: true });
      if (agent.room === 'agent') loadAgentFeed();
    }
  });

  setInterval(() => {
    if (document.visibilityState === 'visible' && !state.inflight && !state.outbox.length) {
      loadMessages({ silent: true });
    }
  }, 20000);

/* ══ 🤝 에이전트 방 — 피클 AI + 메타 뮤즈 자동 회의 (v22) ═══════════
   기존 비서톡 대화·일정·설정은 그대로 두고, 위 탭으로 방만 바꾼다.
   · 1회 질문  : 1턴(메타 뮤즈)만 큐에 넣는다.
   · 자동 회의 : 4·6·8턴 — 메타 뮤즈 ↔ 피클 AI 가 번갈아 답한다.
   · 28초마다 /api/agent-chat/feed 를 폴링해 새 답을 붙이고, 보여 준 답은 ack 한다.
   · 서버가 [자동 회의 n/N] 주제: 머리말을 붙여 보내므로 화면에서는 머리말을 떼고
     주제 배지 + 노이님 노란 말풍선 + 중계 배지 + 답 말풍선으로 그린다. */
const AGENT_POLL_MS = 28000;
const AGENT_TURNS = [4, 6, 8];
const AGENT_STORE = { room: 'bt_room_v1', mode: 'bt_agent_mode_v1', turns: 'bt_agent_turns_v1' };

const agent = {
  room: 'chat',
  mode: 'single',
  turns: 4,
  items: [],
  pending: 0,
  waitingFor: null,
  meeting: null,
  loading: false,
  sending: false,
  timer: 0,
  error: '',
};

function readStore(key) {
  try {
    return sessionStorage.getItem(key);
  } catch (err) {
    return null;
  }
}

function writeStore(key, value) {
  try {
    if (value === null || value === undefined) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, String(value));
  } catch (err) {
    /* 시크릿 모드 등에서 저장이 막혀도 화면은 그대로 동작한다 */
  }
}

function loadAgentPrefs() {
  const room = readStore(AGENT_STORE.room);
  if (room === 'agent' || room === 'chat') agent.room = room;
  const mode = readStore(AGENT_STORE.mode);
  if (mode === 'meeting' || mode === 'single') agent.mode = mode;
  const turns = Number(readStore(AGENT_STORE.turns));
  if (AGENT_TURNS.includes(turns)) agent.turns = turns;
}

/* ── 방 · 토글 그리기 ─────────────────────────────────── */
function setRoom(room, { save = true } = {}) {
  const next = room === 'agent' ? 'agent' : 'chat';
  const isAgent = next === 'agent';
  // 선택 중에 방을 바꾸면 선택을 먼저 끝낸다(다른 방 말풍선이 골라진 채 남지 않게)
  if (isSelecting() && selectState.room !== next) endSelect();
  agent.room = next;

  if (els.loungeCard) els.loungeCard.hidden = isAgent;
  if (els.chatList) els.chatList.hidden = isAgent;
  if (els.agentRoom) els.agentRoom.hidden = !isAgent;
  if (els.agentControls) els.agentControls.hidden = !isAgent;
  if (els.plusBtn) els.plusBtn.hidden = isAgent;
  if (isAgent && els.attachMenu) toggleAttachMenu(false);

  if (els.roomSwitch) {
    els.roomSwitch.textContent = isAgent ? '💬' : '🤝';
    els.roomSwitch.classList.toggle('active', isAgent);
    els.roomSwitch.setAttribute('aria-label', isAgent ? '비서톡으로 돌아가기' : '에이전트 방 열기');
    els.roomSwitch.title = isAgent ? '비서톡으로 돌아가기' : '에이전트 방 (피클 + 메타 뮤즈 자동 회의)';
  }

  updatePlaceholder();
  updateAgentStatus();
  if (roomMenu.open) paintRoomMenu();

  if (isAgent) {
    loadAgentFeed({ initial: true });
    startAgentPoll();
    requestAnimationFrame(() => scrollBottom(false));
  } else {
    stopAgentPoll();
    if (state.loadedOnce) requestAnimationFrame(() => scrollBottom(false));
  }
  if (save) writeStore(AGENT_STORE.room, next);
}

function setAgentMode(mode) {
  agent.mode = mode === 'meeting' ? 'meeting' : 'single';
  writeStore(AGENT_STORE.mode, agent.mode);
  paintAgentControls();
}

function setAgentTurns(turns) {
  if (!AGENT_TURNS.includes(turns)) return;
  agent.turns = turns;
  writeStore(AGENT_STORE.turns, turns);
  paintAgentControls();
}

function paintAgentControls() {
  document.querySelectorAll('.ac-tab').forEach((btn) => {
    const on = btn.dataset.agentmode === agent.mode;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  if (els.acTurns) els.acTurns.hidden = agent.mode !== 'meeting';
  document.querySelectorAll('.ac-pill').forEach((btn) => {
    const on = Number(btn.dataset.turns) === agent.turns;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-checked', on ? 'true' : 'false');
  });
  updateAgentStatus();
  updatePlaceholder();
}

function updateAgentStatus() {
  if (els.acStatus) {
    const waiting = agent.pending > 0;
    const meeting = agent.meeting;
    let text;
    if (waiting && agent.waitingFor) {
      const name = agent.waitingFor.name || '에이전트';
      text = meeting && meeting.max_turns > 1
        ? `다음 답변을 기다려요 · ${meeting.turn_index}/${meeting.max_turns}턴 ${name}`
        : `다음 답변을 기다려요 · ${name}`;
    } else if (agent.items.length) {
      text = '답이 다 도착했어요. 새 주제를 던져 보세요.';
    } else if (agent.mode === 'meeting') {
      text = `자동 회의 ${agent.turns}턴 · 메타 뮤즈가 열고 피클 AI가 확인해요`;
    } else {
      text = '다음 답변을 기다려요';
    }
    els.acStatus.textContent = text;
    els.acStatus.classList.toggle('waiting', waiting);
  }
  if (els.arLive) {
    const waiting = agent.pending > 0;
    els.arLive.textContent = waiting ? '답 오는 중' : agent.items.length ? '대기 중' : '새 회의';
    els.arLive.classList.toggle('waiting', waiting);
  }
  if (els.roomSwitch) {
    els.roomSwitch.classList.toggle('room-has-new', agent.pending > 0 && agent.room !== 'agent');
  }
}

/* ── 서버 → 화면 ──────────────────────────────────────── */
function agentParse(item) {
  const text = String(item.message || '');
  const lines = text.split(/\r?\n/);
  const head = /^\[자동 회의\s+(\d+)\s*\/\s*(\d+)\]\s*주제\s*[:：]\s*(.*)$/u.exec(lines[0] || '');
  if (!head) return { head: false, topic: item.topic || '', body: text.trim() };
  return {
    head: true,
    index: Number(head[1]),
    max: Number(head[2]),
    topic: (head[3] || '').trim() || item.topic || '',
    body: lines.slice(1).join('\n').trim(),
  };
}

function agentTopicNode(item) {
  const node = document.createElement('div');
  node.className = 'agent-topic';
  node.textContent = '📌 ' + (item.topic || '새 회의');
  return node;
}

function agentUserNode(item, parsed) {
  const wrap = document.createElement('div');
  wrap.className = 'msg-wrap right';
  const col = document.createElement('div');
  col.className = 'msg-col';

  const bubble = document.createElement('div');
  bubble.className = 'bubble agent-user';
  const text = document.createElement('span');
  text.className = 'bubble-text';
  appendFormatted(text, parsed.body || item.message || '');
  bubble.appendChild(text);
  col.appendChild(bubble);

  const time = document.createElement('div');
  time.className = 'msg-time';
  time.textContent = shortTime(item.time) + (item.local ? ' · 보내는 중' : '');
  col.appendChild(time);

  wrap.appendChild(col);
  // 한 턴의 체크 표시는 답/대기 말풍선 쪽에만 그린다(없으면 노이님 말풍선에).
  if (isSelecting() && selectState.room === 'agent') {
    const hasOther = item.status === 'pending' || (item.status === 'done' && item.reply);
    if (!hasOther) markSelectable(wrap, item.id, col);
    else markSelectable(wrap, item.id, null);
  }
  return wrap;
}

function agentBadgeNode(item, parsed) {
  const pending = item.status === 'pending';
  const last = item.max_turns > 1 && item.turn_index >= item.max_turns;
  if (item.max_turns <= 1 && !pending) return null;
  const name = (item.speaker && item.speaker.name) || (item.source === 'pickle' ? '피클 AI' : '메타 뮤즈');
  const label =
    item.max_turns > 1
      ? `🤝 회의 ${item.turn_index}/${item.max_turns} · ${name}${pending ? '에게 전달 중' : last ? ' · 마무리' : ''}`
      : `💬 ${name}에게 묻는 중`;

  const badge = document.createElement('div');
  badge.className = 'agent-badge ' + (pending ? 'pending' : 'done');
  if (pending) {
    const dot = document.createElement('span');
    dot.className = 'bdot';
    badge.appendChild(dot);
  }
  badge.appendChild(document.createTextNode(label));
  return badge;
}

function agentReplyNode(item) {
  const key = item.source === 'pickle' ? 'pickle' : 'muse';
  const wrap = document.createElement('div');
  wrap.className = 'msg-wrap left';
  wrap.dataset.id = item.id;

  const avatar = document.createElement('div');
  avatar.className = 'avatar ' + key;
  avatar.innerHTML = AVATARS[key] || AVATARS.other;
  wrap.appendChild(avatar);

  const col = document.createElement('div');
  col.className = 'msg-col';

  const label = document.createElement('div');
  label.className = 'sender-label ' + key;
  const name = document.createElement('span');
  name.className = 'sl-name';
  name.textContent = (item.speaker && item.speaker.name) || (key === 'pickle' ? '피클 AI' : '메타 뮤즈');
  label.appendChild(name);
  col.appendChild(label);

  const bubble = document.createElement('div');
  bubble.className = 'bubble ' + key;
  const text = document.createElement('span');
  text.className = 'bubble-text';
  appendFormatted(text, item.reply || '');
  bubble.appendChild(text);
  col.appendChild(bubble);

  if (isSelecting() && selectState.room === 'agent') markSelectable(wrap, item.id, bubble);

  const time = document.createElement('div');
  time.className = 'msg-time';
  time.textContent = shortTime(item.replied_time || item.time);
  col.appendChild(time);

  wrap.appendChild(col);
  return wrap;
}

function agentPendingNode(item) {
  const key = item.source === 'pickle' ? 'pickle' : 'muse';
  const name = (item.speaker && item.speaker.name) || (key === 'pickle' ? '피클 AI' : '메타 뮤즈');
  const wrap = document.createElement('div');
  wrap.className = 'msg-wrap left typing';

  const avatar = document.createElement('div');
  avatar.className = 'avatar ' + key;
  avatar.innerHTML = AVATARS[key] || AVATARS.other;
  wrap.appendChild(avatar);

  const col = document.createElement('div');
  col.className = 'msg-col';
  const label = document.createElement('div');
  label.className = 'sender-label ' + key;
  const title = document.createElement('span');
  title.className = 'sl-name';
  title.textContent = name;
  label.appendChild(title);
  col.appendChild(label);

  const bubble = document.createElement('div');
  bubble.className = 'bubble ' + key + ' typing-bubble';
  for (let i = 0; i < 3; i += 1) {
    const dot = document.createElement('span');
    dot.className = 'dot';
    bubble.appendChild(dot);
  }
  const text = document.createElement('span');
  text.className = 'typing-text';
  text.textContent = '답 쓰는 중…';
  bubble.appendChild(text);
  col.appendChild(bubble);

  if (isSelecting() && selectState.room === 'agent') markSelectable(wrap, item.id, bubble);

  wrap.appendChild(col);
  return wrap;
}

function renderAgent() {
  if (!els.agentList) return;
  const stick = isNearBottom();
  els.agentList.replaceChildren();

  if (!agent.items.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.style.whiteSpace = 'pre-line';
    empty.textContent = agent.error
      ? '에이전트 방을 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.'
      : '아직 회의가 없어요.\n아래에서 💬 1회 질문 또는 🤝 자동 회의를 고르고 주제를 보내 보세요.\n첫 답은 메타 뮤즈가, 다음 답은 피클 AI가 이어 와요.';
    els.agentList.appendChild(empty);
    if (agent.error) {
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.textContent = '다시 시도';
      retry.style.cssText =
        'margin:10px auto 0;display:block;border:1px solid #e7c3b4;background:#fff;border-radius:999px;padding:6px 13px;font-size:11.5px;font-weight:700;color:#8c4432;cursor:pointer;';
      retry.addEventListener('click', () => loadAgentFeed({ initial: true }));
      els.agentList.appendChild(retry);
    }
    return;
  }

  let meeting = '';
  agent.items.forEach((item) => {
    if (item.meeting_id && item.meeting_id !== meeting) {
      meeting = item.meeting_id;
      els.agentList.appendChild(agentTopicNode(item));
    }
    const parsed = agentParse(item);
    if (item.turn_index === 1) els.agentList.appendChild(agentUserNode(item, parsed));
    const badge = agentBadgeNode(item, parsed);
    if (badge) els.agentList.appendChild(badge);
    if (item.status === 'done' && item.reply) els.agentList.appendChild(agentReplyNode(item));
    else if (item.status === 'pending') els.agentList.appendChild(agentPendingNode(item));
  });

  if (stick) requestAnimationFrame(() => scrollBottom(false));
}

async function loadAgentFeed({ initial = false } = {}) {
  if (agent.loading) return;
  agent.loading = true;
  try {
    const res = await fetch('/api/agent-chat/feed?_=' + Date.now(), {
      headers: { accept: 'application/json' },
      cache: 'no-store',
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    if (!data || !data.ok) throw new Error((data && data.message) || '응답 오류');

    const stick = isNearBottom();
    agent.error = '';
    agent.items = Array.isArray(data.items) ? data.items : [];
    agent.pending = Number(data.pending) || 0;
    agent.waitingFor = data.waiting_for || null;
    agent.meeting = data.meeting || null;

    renderAgent();
    updateAgentStatus();
    if (initial || stick) requestAnimationFrame(() => scrollBottom(false));
    ackAgentDone();
  } catch (err) {
    agent.error = (err && err.message) || '연결 오류';
    if (!agent.items.length) renderAgent();
  } finally {
    agent.loading = false;
  }
}

async function ackAgentDone() {
  const ids = agent.items.filter((item) => item.status === 'done' && !item.acked).map((item) => item.id);
  if (!ids.length) return;
  try {
    const res = await fetch('/api/muse-chat/ack', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ids }),
    });
    if (!res.ok) return;
    const set = new Set(ids);
    agent.items.forEach((item) => {
      if (set.has(item.id)) item.acked = true;
    });
  } catch (err) {
    /* 다음 폴링에서 다시 시도한다 */
  }
}

/* ── 화면 → 서버 ──────────────────────────────────────── */
async function sendAgent() {
  const text = els.input.value.trim();
  if (!text) {
    toast('할 말을 적어 주세요.', true);
    els.input.focus();
    return;
  }
  if (agent.sending) return;

  agent.sending = true;
  els.sendBtn.disabled = true;

  const localId = 'tmp_' + Date.now();
  const maxTurns = agent.mode === 'meeting' ? agent.turns : 1;
  const optimistic = {
    id: localId,
    local: true,
    message: text,
    topic: text.slice(0, 60),
    meeting_id: localId,
    turn_index: 1,
    max_turns: maxTurns,
    turns_left: Math.max(0, maxTurns - 1),
    source: 'agent-room',
    speaker: { key: 'muse', name: '메타 뮤즈' },
    status: 'pending',
    reply: '',
    time: stampNow(),
    acked: true,
  };
  agent.items.push(optimistic);
  agent.pending = Math.max(agent.pending, 1);
  agent.waitingFor = optimistic.speaker;
  agent.meeting = { topic: optimistic.topic, turn_index: 1, max_turns: maxTurns };
  renderAgent();
  updateAgentStatus();
  requestAnimationFrame(() => scrollBottom(true));

  els.input.value = '';
  autoGrow();

  try {
    const res = await fetch('/api/muse-chat/send', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: text, mode: agent.mode, turns: maxTurns }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || !data.ok) {
      throw new Error((data && data.message) || `보내지 못했어요 (HTTP ${res.status})`);
    }
    const at = agent.items.findIndex((item) => item.id === localId);
    if (at >= 0) agent.items.splice(at, 1, data.item);
    renderAgent();
    updateAgentStatus();
    requestAnimationFrame(() => scrollBottom(true));
    toast(
      agent.mode === 'meeting'
        ? `🤝 자동 회의 ${maxTurns}턴을 열었어요 · 첫 답은 메타 뮤즈`
        : '💬 메타 뮤즈에게 물었어요',
    );
    startAgentPoll();
    loadAgentFeed();
  } catch (err) {
    const at = agent.items.findIndex((item) => item.id === localId);
    if (at >= 0) agent.items.splice(at, 1);
    agent.pending = 0;
    renderAgent();
    updateAgentStatus();
    toast((err && err.message) || '보내지 못했어요.', true);
    if (!els.input.value) els.input.value = text;
    autoGrow();
  } finally {
    agent.sending = false;
    els.sendBtn.disabled = false;
  }
}

function startAgentPoll() {
  if (agent.timer) return;
  agent.timer = setInterval(() => {
    if (agent.room !== 'agent') return;
    if (document.visibilityState !== 'visible') return;
    loadAgentFeed();
  }, AGENT_POLL_MS);
}

function stopAgentPoll() {
  if (!agent.timer) return;
  clearInterval(agent.timer);
  agent.timer = 0;
}

/* ── 🏡 방 관리 메뉴 (왼쪽 위 방 그림 → 모달) ─────────────
   · 기능 1: 💬 기본방(비서톡) 대화 전체 초기화 — messages 표만 비운다.
   · 기능 2: 🤝 에이전트 방 회의 주제 목록·주제별 삭제·전체 비우기 — muse_chat_items.
   · 기능 3: 🗑️ 휴지통 — 지운 대화·회의가 바로 사라지지 않고 여기 담긴다. ↩️ 복원 / 영구 삭제.
   지우는 일은 모두 한 번 더 확인(인앱 확인 버튼)을 받은 뒤에만 서버로 보낸다. */
const roomMenu = {
  open: false,
  meetings: [],
  loading: false,
  error: '',
  busy: false,
  trash: [],
  trashLoading: false,
  trashError: '',
};

function resetRoomMenuConfirms() {
  if (els.rmClearChatConfirm) els.rmClearChatConfirm.hidden = true;
  if (els.rmClearAgentConfirm) els.rmClearAgentConfirm.hidden = true;
  if (els.rmEmptyTrashConfirm) els.rmEmptyTrashConfirm.hidden = true;
  if (els.rmMeetings) {
    els.rmMeetings.querySelectorAll('.rmm-confirm').forEach((node) => { node.hidden = true; });
    els.rmMeetings.querySelectorAll('.rmm-row').forEach((node) => { node.hidden = false; });
  }
  if (els.rmTrashList) {
    els.rmTrashList.querySelectorAll('.rt-confirm').forEach((node) => { node.hidden = true; });
    els.rmTrashList.querySelectorAll('.rt-row').forEach((node) => { node.hidden = false; });
  }
}

function openRoomMenu() {
  if (!els.roomMenu) return;
  roomMenu.open = true;
  resetRoomMenuConfirms();
  paintRoomMenu();
  if (els.roomMenuBackdrop) els.roomMenuBackdrop.hidden = false;
  els.roomMenu.hidden = false;
  if (els.roomMenuBtn) els.roomMenuBtn.setAttribute('aria-expanded', 'true');
  els.roomMenu.scrollTop = 0;
  // 건수는 지금 화면 기준으로 바로 보여 주고, 뒤에서 한 번 더 맞춘다
  loadMessages({ silent: true }).then(() => {
    if (roomMenu.open) paintRoomMenuCounts();
  }).catch(() => {});
  loadMeetings();
  loadTrash();
  setTimeout(() => {
    if (roomMenu.open && els.roomMenuClose) els.roomMenuClose.focus({ preventScroll: true });
  }, 60);
}

function closeRoomMenu() {
  if (!els.roomMenu) return;
  roomMenu.open = false;
  if (els.roomMenuBackdrop) els.roomMenuBackdrop.hidden = true;
  els.roomMenu.hidden = true;
  if (els.roomMenuBtn) els.roomMenuBtn.setAttribute('aria-expanded', 'false');
  resetRoomMenuConfirms();
}

/* 지금 있는 방의 카드를 위로 — 두 카드는 같은 부모 안에서 순서만 바꾼다.
   🗑️ 휴지통 카드는 늘 맨 아래에 둔다. */
function paintRoomMenu() {
  const isAgent = agent.room === 'agent';
  const first = isAgent ? els.rmAgentCard : els.rmChatCard;
  const second = isAgent ? els.rmChatCard : els.rmAgentCard;
  if (first && second && first.parentNode) first.parentNode.insertBefore(first, second);
  if (els.rmTrashCard && els.rmTrashCard.parentNode) els.rmTrashCard.parentNode.appendChild(els.rmTrashCard);
  if (els.rmChatNow) els.rmChatNow.hidden = isAgent;
  if (els.rmAgentNow) els.rmAgentNow.hidden = !isAgent;
  paintRoomMenuCounts();
  paintMeetings();
  paintTrash();
}

function paintRoomMenuCounts() {
  if (!els.rmChatDesc) return;
  const bubbles = state.items.filter((item) => item.kind !== 'agenda').length;
  const agendas = state.items.length - bubbles;
  els.rmChatDesc.textContent = bubbles || agendas
    ? `말풍선 ${bubbles}건 · 안건 ${agendas}개`
    : '아직 대화가 없어요';
}

function paintMeetings() {
  if (!els.rmMeetings) return;
  const list = roomMenu.meetings;
  if (els.rmAgentDesc) {
    const waiting = list.filter((meeting) => meeting.has_pending).length;
    if (roomMenu.loading && !list.length) els.rmAgentDesc.textContent = '회의 주제를 불러오는 중…';
    else if (roomMenu.error && !list.length) els.rmAgentDesc.textContent = '주제 목록을 불러오지 못했어요 — ↻ 로 다시 시도';
    else if (!list.length) els.rmAgentDesc.textContent = '아직 회의가 없어요';
    else {
      els.rmAgentDesc.textContent =
        `회의 주제 ${list.length}개` + (waiting ? ` · 진행 중 ${waiting}개` : '');
    }
  }

  els.rmMeetings.replaceChildren();
  if (roomMenu.loading && !list.length) return;
  if (!list.length) {
    const box = document.createElement('div');
    box.className = 'rm-empty';
    box.style.whiteSpace = 'pre-line';
    box.textContent = roomMenu.error
      ? '목록을 불러오지 못했어요.\n↻ 를 눌러 다시 시도해 주세요.'
      : '아직 회의가 없어요.\n에이전트 방에서 주제를 던지면 여기에 쌓여요.';
    els.rmMeetings.appendChild(box);
    return;
  }

  list.forEach((meeting) => els.rmMeetings.appendChild(meetingRow(meeting)));
}

function meetingRow(meeting) {
  const row = document.createElement('div');
  row.className = 'rm-meeting' + (meeting.has_pending ? ' pending' : '');
  const topicText = meeting.topic || '주제 없는 회의';

  const head = document.createElement('div');
  head.className = 'rmm-row';
  const main = document.createElement('div');
  main.className = 'rmm-main';
  const topic = document.createElement('span');
  topic.className = 'rmm-topic';
  topic.textContent = topicText;
  topic.title = topicText;
  const meta = document.createElement('span');
  meta.className = 'rmm-meta';
  const parts = [`${meeting.turn_count}턴`];
  if (meeting.max_turns > 1) parts.push(`회의 ${meeting.last_turn || meeting.turn_count}/${meeting.max_turns}`);
  parts.push(meeting.has_pending ? '답 기다리는 중' : '끝남');
  if (meeting.time) parts.push(shortTime(meeting.time));
  meta.textContent = parts.join(' · ');
  main.append(topic, meta);

  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'rmm-del';
  del.textContent = '🗑';
  del.title = '이 주제 지우기';
  del.setAttribute('aria-label', `${topicText} 주제 지우기`);
  head.append(main, del);
  row.appendChild(head);

  const confirm = document.createElement('div');
  confirm.className = 'rmm-confirm';
  confirm.hidden = true;
  const text = document.createElement('p');
  text.className = 'rmm-confirm-text';
  text.textContent = `'${topicText.slice(0, 22)}' ${meeting.turn_count}턴을 지울까요?`;
  const btns = document.createElement('div');
  btns.className = 'rmm-btns';
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'rmm-btn';
  cancel.textContent = '취소';
  const yes = document.createElement('button');
  yes.type = 'button';
  yes.className = 'rmm-btn yes';
  yes.textContent = '삭제';
  btns.append(cancel, yes);
  confirm.append(text, btns);
  row.appendChild(confirm);

  del.addEventListener('click', () => {
    head.hidden = true;
    confirm.hidden = false;
    yes.focus({ preventScroll: true });
  });
  cancel.addEventListener('click', () => {
    confirm.hidden = true;
    head.hidden = false;
  });
  yes.addEventListener('click', () => deleteMeetingFromMenu(meeting, yes));
  return row;
}

async function loadMeetings() {
  if (!els.rmMeetings) return;
  roomMenu.loading = true;
  roomMenu.error = '';
  paintMeetings();
  try {
    const res = await fetch('/api/muse-chat/meetings?_=' + Date.now(), {
      headers: { accept: 'application/json' },
      cache: 'no-store',
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || !data.ok) {
      throw new Error((data && data.message) || `목록을 불러오지 못했어요 (HTTP ${res.status})`);
    }
    roomMenu.meetings = Array.isArray(data.meetings) ? data.meetings : [];
  } catch (err) {
    roomMenu.error = (err && err.message) || '연결 오류';
  } finally {
    roomMenu.loading = false;
    if (roomMenu.open) paintMeetings();
  }
}

async function deleteMeetingFromMenu(meeting, yesBtn) {
  if (roomMenu.busy) return;
  roomMenu.busy = true;
  if (yesBtn) {
    yesBtn.disabled = true;
    yesBtn.textContent = '지우는 중…';
  }
  const body = meeting.meeting_id
    ? { meeting_id: meeting.meeting_id }
    : { ids: Array.isArray(meeting.ids) ? meeting.ids : [] };
  try {
    const res = await fetch('/api/muse-chat/delete-meeting', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error((data && data.message) || `지우지 못했어요 (HTTP ${res.status})`);
    roomMenu.meetings = roomMenu.meetings.filter((item) => item !== meeting);
    paintMeetings();
    toast(`${data.removed || meeting.turn_count}턴을 지웠어요. 🗑️ 휴지통에 담아 뒀어요.`);
    loadTrash();
    if (agent.room === 'agent') loadAgentFeed({ initial: true });
  } catch (err) {
    toast((err && err.message) || '지우지 못했어요.', true);
    if (yesBtn) {
      yesBtn.disabled = false;
      yesBtn.textContent = '삭제';
    }
  } finally {
    roomMenu.busy = false;
  }
}

async function clearBasicRoom(btn) {
  if (roomMenu.busy) return;
  roomMenu.busy = true;
  const label = btn ? btn.textContent : '';
  if (btn) {
    btn.disabled = true;
    btn.textContent = '지우는 중…';
  }
  try {
    const res = await fetch('/api/chat/clear', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error((data && data.message) || `지우지 못했어요 (HTTP ${res.status})`);
    state.items = [];
    state.typing = null;
    if (search.open) closeSearch();
    renderChat();
    updateSettingsData();
    closeRoomMenu();
    toast(data.removed ? `대화 ${data.removed}건을 지웠어요. 🗑️ 휴지통에서 되돌릴 수 있어요.` : '지울 대화가 없었어요.');
  } catch (err) {
    toast((err && err.message) || '지우지 못했어요.', true);
    if (btn) {
      btn.disabled = false;
      btn.textContent = label;
    }
  } finally {
    roomMenu.busy = false;
  }
}

async function clearAgentRoom(btn) {
  if (roomMenu.busy) return;
  roomMenu.busy = true;
  const label = btn ? btn.textContent : '';
  if (btn) {
    btn.disabled = true;
    btn.textContent = '비우는 중…';
  }
  try {
    const res = await fetch('/api/muse-chat/clear', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error((data && data.message) || `비우지 못했어요 (HTTP ${res.status})`);
    roomMenu.meetings = [];
    paintMeetings();
    agent.items = [];
    agent.pending = 0;
    agent.waitingFor = null;
    agent.meeting = null;
    agent.error = '';
    renderAgent();
    updateAgentStatus();
    stopAgentPoll();
    if (agent.room === 'agent') startAgentPoll();
    closeRoomMenu();
    toast(data.removed ? `에이전트 방 ${data.removed}턴을 비웠어요. 🗑️ 휴지통에서 되돌릴 수 있어요.` : '비울 회의가 없었어요.');
  } catch (err) {
    toast((err && err.message) || '비우지 못했어요.', true);
    if (btn) {
      btn.disabled = false;
      btn.textContent = label;
    }
  } finally {
    roomMenu.busy = false;
  }
}

/* ── 🗑️ 휴지통 — 담긴 항목 목록 · ↩️ 복원 · 영구 삭제 · 비우기 ───────── */
function paintTrash() {
  if (!els.rmTrashList) return;
  const list = roomMenu.trash;
  const total = list.reduce((sum, item) => sum + (Number(item.count) || 0), 0);

  if (els.rmTrashBadge) {
    els.rmTrashBadge.hidden = !list.length;
    els.rmTrashBadge.textContent = String(list.length);
  }
  if (els.rmTrashDesc) {
    if (roomMenu.trashLoading && !list.length) els.rmTrashDesc.textContent = '휴지통을 불러오는 중…';
    else if (roomMenu.trashError && !list.length) els.rmTrashDesc.textContent = '휴지통을 불러오지 못했어요 — ↻ 로 다시 시도';
    else if (!list.length) els.rmTrashDesc.textContent = '휴지통이 비어 있어요';
    else els.rmTrashDesc.textContent = `담긴 항목 ${list.length}개 · ${total}건`;
  }

  els.rmTrashList.replaceChildren();
  if (!list.length) {
    if (roomMenu.trashLoading) return;
    const box = document.createElement('div');
    box.className = 'rm-empty';
    box.style.whiteSpace = 'pre-line';
    box.textContent = roomMenu.trashError
      ? '휴지통을 불러오지 못했어요.\n↻ 를 눌러 다시 시도해 주세요.'
      : '지운 대화·회의가 없어요.\n비우거나 지우면 여기 담겨요.';
    els.rmTrashList.appendChild(box);
    return;
  }

  list.forEach((item) => els.rmTrashList.appendChild(trashRow(item)));
}

function trashRow(item) {
  const row = document.createElement('div');
  row.className = `rm-trash ${item.source === 'muse' ? 'muse' : 'chat'}`;
  const titleText = item.title || (item.source === 'muse' ? '에이전트 방 대화' : '비서톡 대화');

  const head = document.createElement('div');
  head.className = 'rt-row';
  const main = document.createElement('div');
  main.className = 'rt-main';
  const title = document.createElement('span');
  title.className = 'rt-title';
  title.textContent = titleText;
  title.title = titleText;

  const line = document.createElement('div');
  line.className = 'rt-line';
  const tag = document.createElement('span');
  tag.className = `rt-tag ${item.source === 'muse' ? 'muse' : 'chat'}`;
  tag.textContent = item.source === 'muse' ? '🤝 에이전트 방' : '💬 비서톡';
  const meta = document.createElement('span');
  meta.className = 'rt-meta';
  const parts = [`${Number(item.count) || 0}건`];
  if (item.time) parts.push(shortTime(item.time));
  meta.textContent = parts.join(' · ');
  line.append(tag, meta);
  main.append(title, line);

  const restore = document.createElement('button');
  restore.type = 'button';
  restore.className = 'rt-restore';
  restore.textContent = '↩️';
  restore.title = '복원 — 원래 방으로 되돌리기';
  restore.setAttribute('aria-label', `${titleText} 복원`);

  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'rt-del';
  del.textContent = '🗑';
  del.title = '영구 삭제';
  del.setAttribute('aria-label', `${titleText} 영구 삭제`);

  head.append(main, restore, del);
  row.appendChild(head);

  const confirm = document.createElement('div');
  confirm.className = 'rt-confirm';
  confirm.hidden = true;
  const text = document.createElement('p');
  text.className = 'rt-confirm-text';
  text.textContent = `'${titleText.slice(0, 20)}' ${Number(item.count) || 0}건을 완전히 지울까요?`;
  const btns = document.createElement('div');
  btns.className = 'rmm-btns';
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'rmm-btn';
  cancel.textContent = '취소';
  const yes = document.createElement('button');
  yes.type = 'button';
  yes.className = 'rmm-btn yes';
  yes.textContent = '영구 삭제';
  btns.append(cancel, yes);
  confirm.append(text, btns);
  row.appendChild(confirm);

  restore.addEventListener('click', () => restoreTrashItem(item, restore));
  del.addEventListener('click', () => {
    head.hidden = true;
    confirm.hidden = false;
    yes.focus({ preventScroll: true });
  });
  cancel.addEventListener('click', () => {
    confirm.hidden = true;
    head.hidden = false;
  });
  yes.addEventListener('click', () => purgeTrashItem(item, yes));
  return row;
}

async function loadTrash() {
  if (!els.rmTrashList) return;
  roomMenu.trashLoading = true;
  roomMenu.trashError = '';
  paintTrash();
  try {
    const res = await fetch('/api/trash?_=' + Date.now(), {
      headers: { accept: 'application/json' },
      cache: 'no-store',
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || !data.ok) {
      throw new Error((data && data.message) || `휴지통을 불러오지 못했어요 (HTTP ${res.status})`);
    }
    roomMenu.trash = Array.isArray(data.items) ? data.items : [];
  } catch (err) {
    roomMenu.trashError = (err && err.message) || '연결 오류';
  } finally {
    roomMenu.trashLoading = false;
    if (roomMenu.open) paintTrash();
  }
}

function dropTrashItem(item) {
  roomMenu.trash = roomMenu.trash.filter((entry) => entry !== item);
  paintTrash();
}

async function restoreTrashItem(item, btn) {
  if (roomMenu.busy) return;
  roomMenu.busy = true;
  if (btn) {
    btn.disabled = true;
    btn.textContent = '…';
  }
  try {
    const res = await fetch('/api/trash/restore', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ batch_id: item.batch_id || item.id }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error((data && data.message) || `복원하지 못했어요 (HTTP ${res.status})`);
    dropTrashItem(item);
    toast(`${data.restored || Number(item.count) || 0}건을 되살렸어요.`);
    // 원래 방 목록도 바로 새로 읽는다
    if (item.source === 'muse') {
      loadMeetings();
      if (agent.room === 'agent') loadAgentFeed({ initial: true });
    } else {
      await loadMessages({ silent: true });
      if (roomMenu.open) paintRoomMenuCounts();
    }
  } catch (err) {
    toast((err && err.message) || '복원하지 못했어요.', true);
    if (btn) {
      btn.disabled = false;
      btn.textContent = '↩️';
    }
  } finally {
    roomMenu.busy = false;
  }
}

async function purgeTrashItem(item, yesBtn) {
  if (roomMenu.busy) return;
  roomMenu.busy = true;
  if (yesBtn) {
    yesBtn.disabled = true;
    yesBtn.textContent = '지우는 중…';
  }
  try {
    const res = await fetch('/api/trash/purge', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ batch_id: item.batch_id || item.id }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error((data && data.message) || `지우지 못했어요 (HTTP ${res.status})`);
    dropTrashItem(item);
    toast(`${data.rows || Number(item.count) || 0}건을 완전히 지웠어요.`);
  } catch (err) {
    toast((err && err.message) || '지우지 못했어요.', true);
    if (yesBtn) {
      yesBtn.disabled = false;
      yesBtn.textContent = '영구 삭제';
    }
  } finally {
    roomMenu.busy = false;
  }
}

async function emptyTrashBin(btn) {
  if (roomMenu.busy) return;
  roomMenu.busy = true;
  const label = btn ? btn.textContent : '';
  if (btn) {
    btn.disabled = true;
    btn.textContent = '비우는 중…';
  }
  try {
    const res = await fetch('/api/trash/empty', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error((data && data.message) || `비우지 못했어요 (HTTP ${res.status})`);
    roomMenu.trash = [];
    if (els.rmEmptyTrashConfirm) els.rmEmptyTrashConfirm.hidden = true;
    paintTrash();
    toast(data.rows ? `휴지통 ${data.rows}건을 완전히 비웠어요.` : '휴지통이 이미 비어 있었어요.');
  } catch (err) {
    toast((err && err.message) || '비우지 못했어요.', true);
    if (btn) {
      btn.disabled = false;
      btn.textContent = label;
    }
  } finally {
    roomMenu.busy = false;
  }
}

/* ── ☑️ 말풍선 선택 삭제 (2026-12-11 v30) ─────────────────
   방 관리(🏡) → '말풍선 선택 삭제'로 들어와 말풍선을 눌러 고르고, 아래 선택 바에서 지운다.
   · 고른 것은 바로 지우지 않고 🗑️ 휴지통으로 옮긴다 → 실수해도 되돌릴 수 있다.
   · 방마다 지우는 API 가 다르다 — 💬 /api/messages/delete-batch · 🤝 /api/muse-chat/delete-batch.
   · 에이전트 방은 한 턴(노이님 말 + 답)이 한 항목이라, 그 턴의 어느 말풍선을 눌러도 같이 골라진다. */
const selectState = { room: '', ids: new Set(), busy: false, confirming: false };

function isSelecting() {
  return selectState.room === 'chat' || selectState.room === 'agent';
}

function isSelectableId(id, room = selectState.room) {
  const text = String(id == null ? '' : id);
  if (!text || text.startsWith('tmp_') || text.startsWith('notice')) return false;
  if (room === 'chat') return state.items.some((item) => item.id === text);
  if (room === 'agent') return agent.items.some((item) => item.id === text);
  return false;
}

function selectableIds() {
  if (!isSelecting()) return [];
  const source = selectState.room === 'agent' ? agent.items : state.items;
  return source.map((item) => String(item.id || '')).filter((id) => isSelectableId(id));
}

function selCheckNode() {
  const box = document.createElement('span');
  box.className = 'sel-check';
  box.setAttribute('aria-hidden', 'true');
  box.textContent = '✓';
  return box;
}

/* 고른 말풍선(한 행)을 선택 가능하게 — 체크 표시는 한 곳(anchor)에만 그린다. */
function markSelectable(wrap, id, anchor) {
  if (!isSelecting() || !isSelectableId(id)) return false;
  wrap.classList.add('selectable');
  wrap.dataset.selid = id;
  wrap.setAttribute('aria-selected', selectState.ids.has(id) ? 'true' : 'false');
  wrap.addEventListener('click', onSelectBubbleClick, true);
  if (anchor) anchor.insertBefore(selCheckNode(), anchor.firstChild);
  return true;
}

function onSelectBubbleClick(event) {
  if (!isSelecting()) return;
  event.preventDefault();
  event.stopPropagation();
  const id = event.currentTarget && event.currentTarget.dataset ? event.currentTarget.dataset.selid : '';
  if (id) toggleSelect(id);
}

function startSelect(room) {
  const next = room === 'agent' ? 'agent' : 'chat';
  if (els.input) els.input.blur(); // 아이폰 키보드가 올라와 있으면 내린다
  if (roomMenu.open) closeRoomMenu();
  if (search.open) closeSearch();
  if (els.attachMenu) toggleAttachMenu(false);
  if (agent.room !== next) setRoom(next);
  selectState.room = next;
  selectState.ids = new Set();
  selectState.busy = false;
  selectState.confirming = false;
  resetSelectConfirmButton();
  document.body.classList.add('selecting');
  document.body.classList.toggle('selecting-agent', next === 'agent');
  document.body.classList.toggle('selecting-chat', next === 'chat');
  if (els.selectBar) els.selectBar.hidden = false;
  if (next === 'chat') renderChat();
  else renderAgent();
  paintSelectBar();
  requestAnimationFrame(() => scrollBottom(false));
}

function endSelect() {
  if (!isSelecting()) return;
  const room = selectState.room;
  selectState.room = '';
  selectState.ids = new Set();
  selectState.busy = false;
  selectState.confirming = false;
  resetSelectConfirmButton();
  if (els.selConfirmText) els.selConfirmText.textContent = '선택한 말풍선을 🗑️ 휴지통으로 옮길까요?';
  document.body.classList.remove('selecting');
  document.body.classList.remove('selecting-agent');
  document.body.classList.remove('selecting-chat');
  if (els.selectBar) els.selectBar.hidden = true;
  if (els.selConfirm) els.selConfirm.hidden = true;
  if (room === 'chat') renderChat();
  else renderAgent();
  paintSelectBar();
}

function paintSelectBar() {
  if (!els.selectBar || els.selectBar.hidden) return;
  const count = selectState.ids.size;
  const total = selectableIds().length;
  if (els.selCount) els.selCount.textContent = `${count}개 선택`;
  if (els.selHint) {
    els.selHint.textContent = count
      ? count === total
        ? '전부 골랐어요'
        : '말풍선을 더 눌러 골라요'
      : selectState.room === 'agent'
        ? '턴을 눌러 골라요'
        : '말풍선을 눌러 골라요';
  }
  if (els.selAll) {
    els.selAll.textContent = total > 0 && count === total ? '전체 해제' : '전체 선택';
    els.selAll.disabled = total === 0 || selectState.busy;
  }
  if (els.selDelete) els.selDelete.disabled = count === 0 || selectState.busy;
  if (els.selectBar) els.selectBar.classList.toggle('confirming', selectState.confirming);
  if (els.selConfirm) els.selConfirm.hidden = !selectState.confirming;
  if (els.selConfirmText && selectState.confirming) {
    els.selConfirmText.textContent = `선택한 ${count}개를 🗑️ 휴지통으로 옮길까요?`;
  }
}

function paintSelection() {
  if (!isSelecting()) return;
  els.chatList.querySelectorAll('[data-selid]').forEach((node) => {
    const on = selectState.ids.has(node.dataset.selid);
    node.classList.toggle('selected', on);
    node.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  if (els.agentList) {
    els.agentList.querySelectorAll('[data-selid]').forEach((node) => {
      const on = selectState.ids.has(node.dataset.selid);
      node.classList.toggle('selected', on);
      node.setAttribute('aria-selected', on ? 'true' : 'false');
    });
  }
}

function toggleSelect(id) {
  if (!isSelecting() || !isSelectableId(id)) return;
  if (selectState.ids.has(id)) selectState.ids.delete(id);
  else selectState.ids.add(id);
  selectState.confirming = false;
  paintSelection();
  paintSelectBar();
}

function toggleSelectAll() {
  if (!isSelecting()) return;
  const ids = selectableIds();
  if (selectState.ids.size >= ids.length) selectState.ids = new Set();
  else selectState.ids = new Set(ids);
  selectState.confirming = false;
  paintSelection();
  paintSelectBar();
}

function askDeleteSelected() {
  if (!isSelecting() || !selectState.ids.size || selectState.busy) return;
  selectState.confirming = true;
  resetSelectConfirmButton();
  paintSelectBar();
  if (els.selConfirmYes) els.selConfirmYes.focus({ preventScroll: true });
}

function resetSelectConfirmButton() {
  if (!els.selConfirmYes) return;
  els.selConfirmYes.disabled = false;
  els.selConfirmYes.textContent = '지우기';
}

function cancelDeleteSelected() {
  selectState.confirming = false;
  paintSelectBar();
}

async function deleteSelected() {
  if (!isSelecting() || !selectState.ids.size || selectState.busy) return;
  const room = selectState.room;
  const ids = Array.from(selectState.ids);
  const endpoint = room === 'agent' ? '/api/muse-chat/delete-batch' : '/api/messages/delete-batch';
  selectState.busy = true;
  if (els.selDelete) els.selDelete.disabled = true;
  if (els.selConfirmYes) {
    els.selConfirmYes.disabled = true;
    els.selConfirmYes.textContent = '지우는 중…';
  }
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ids }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || !data.ok) {
      throw new Error((data && data.message) || `지우지 못했어요 (HTTP ${res.status})`);
    }
    const gone = new Set(ids);
    if (room === 'chat') {
      state.items = state.items.filter((item) => !gone.has(String(item.id)));
      updateSettingsData();
      if (search.open) runSearch({ keepIndex: true });
    } else {
      agent.items = agent.items.filter((item) => !gone.has(String(item.id)));
      agent.pending = agent.items.filter((item) => item.status === 'pending').length;
      if (!agent.pending) {
        agent.waitingFor = null;
        agent.meeting = null;
      }
    }
    endSelect();
    if (room === 'agent') {
      updateAgentStatus();
      loadAgentFeed({ initial: true });
    }
    const n = Number(data.removed) || ids.length;
    toast(`${n}개를 지웠어요. 🗑️ 휴지통에서 되돌릴 수 있어요.`);
  } catch (err) {
    toast((err && err.message) || '지우지 못했어요.', true);
    selectState.busy = false;
    if (els.selConfirmYes) {
      els.selConfirmYes.disabled = false;
      els.selConfirmYes.textContent = '지우기';
    }
    paintSelectBar();
  }
}

  // 🏡 방 관리 — 왼쪽 위 방 그림 · 닫기 · 확인 단계 · 초기화 실행
  if (els.roomMenuBtn) {
    els.roomMenuBtn.addEventListener('click', () => {
      if (isSelecting()) endSelect();
      if (roomMenu.open) closeRoomMenu();
      else openRoomMenu();
    });
  }
  if (els.roomMenuClose) els.roomMenuClose.addEventListener('click', closeRoomMenu);
  if (els.roomMenuBackdrop) els.roomMenuBackdrop.addEventListener('click', closeRoomMenu);
  if (els.roomMenu) {
    els.roomMenu.addEventListener('click', (event) => {
      const cancel = event.target.closest('[data-rmcancel]');
      if (!cancel) return;
      if (cancel.dataset.rmcancel === 'chat' && els.rmClearChatConfirm) els.rmClearChatConfirm.hidden = true;
      if (cancel.dataset.rmcancel === 'agent' && els.rmClearAgentConfirm) els.rmClearAgentConfirm.hidden = true;
      if (cancel.dataset.rmcancel === 'trash' && els.rmEmptyTrashConfirm) els.rmEmptyTrashConfirm.hidden = true;
    });
  }
  if (els.rmClearChat) {
    els.rmClearChat.addEventListener('click', () => {
      if (els.rmClearAgentConfirm) els.rmClearAgentConfirm.hidden = true;
      if (els.rmClearChatConfirm) els.rmClearChatConfirm.hidden = !els.rmClearChatConfirm.hidden;
    });
  }
  if (els.rmClearChatYes) els.rmClearChatYes.addEventListener('click', () => clearBasicRoom(els.rmClearChatYes));
  if (els.rmClearAgent) {
    els.rmClearAgent.addEventListener('click', () => {
      if (els.rmClearChatConfirm) els.rmClearChatConfirm.hidden = true;
      if (els.rmClearAgentConfirm) els.rmClearAgentConfirm.hidden = !els.rmClearAgentConfirm.hidden;
    });
  }
  if (els.rmClearAgentYes) els.rmClearAgentYes.addEventListener('click', () => clearAgentRoom(els.rmClearAgentYes));
  if (els.rmAgentRefresh) {
    els.rmAgentRefresh.addEventListener('click', () => {
      if (!roomMenu.loading) loadMeetings();
    });
  }
  // 🗑️ 휴지통 — 새로고침 · 비우기(확인 후) · 항목 복원/영구 삭제는 trashRow 안에서
  if (els.rmTrashRefresh) {
    els.rmTrashRefresh.addEventListener('click', () => {
      if (!roomMenu.trashLoading) loadTrash();
    });
  }
  if (els.rmEmptyTrash) {
    els.rmEmptyTrash.addEventListener('click', () => {
      if (!els.rmEmptyTrashConfirm) return;
      els.rmEmptyTrashConfirm.hidden = !els.rmEmptyTrashConfirm.hidden;
    });
  }
  if (els.rmEmptyTrashYes) els.rmEmptyTrashYes.addEventListener('click', () => emptyTrashBin(els.rmEmptyTrashYes));
  // ☑️ 말풍선 선택 삭제 — 방 관리에서 들어가고, 아래 선택 바로 끝낸다
  if (els.rmSelectChat) els.rmSelectChat.addEventListener('click', () => startSelect('chat'));
  if (els.rmSelectAgent) els.rmSelectAgent.addEventListener('click', () => startSelect('agent'));
  if (els.selAll) els.selAll.addEventListener('click', toggleSelectAll);
  if (els.selCancel) els.selCancel.addEventListener('click', endSelect);
  if (els.selDelete) els.selDelete.addEventListener('click', askDeleteSelected);
  if (els.selConfirmNo) els.selConfirmNo.addEventListener('click', cancelDeleteSelected);
  if (els.selConfirmYes) els.selConfirmYes.addEventListener('click', deleteSelected);
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (selectState.confirming) {
      cancelDeleteSelected();
      return;
    }
    if (isSelecting()) endSelect();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && roomMenu.open) closeRoomMenu();
  });

  // 에이전트 방 — 헤더의 🤝/💬 버튼으로 오가고, 아래 토글로 1회 질문/자동 회의를 고른다
  if (els.roomSwitch) {
    els.roomSwitch.addEventListener('click', () => {
      setRoom(agent.room === 'agent' ? 'chat' : 'agent');
    });
  }
  if (els.agentControls) {
    els.agentControls.addEventListener('click', (event) => {
      const modeBtn = event.target.closest('.ac-tab');
      if (modeBtn) {
        setAgentMode(modeBtn.dataset.agentmode);
        return;
      }
      const pill = event.target.closest('.ac-pill');
      if (pill) setAgentTurns(Number(pill.dataset.turns));
    });
  }
  loadAgentPrefs();
  paintAgentControls();
  setRoom(agent.room, { save: false });

  /* 서비스워커 — 새 파일은 네트워크 우선, API 는 캐시하지 않음.
     버전 쿼리를 붙여 등록하고 바로 update() 를 불러야 iOS 홈화면 앱이
     예전 sw.js 를 하루씩 물고 있지 않는다. */
  if ('serviceWorker' in navigator) {
    const SW_URL = '/sw.js?v=32';
    // 새 서비스워커가 화면을 차지하면 이전 셸로 그린 화면을 한 번 새로 그린다
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      try {
        // 셸이 바뀐 회차마다 한 번만 다시 불러온다 — v32 에서 값을 올려 이번 배포도 한 번 새로 그린다
        if (sessionStorage.getItem('bt_sw_reloaded') === '32') return;
        sessionStorage.setItem('bt_sw_reloaded', '32');
      } catch (err) {
        return;
      }
      location.reload();
    });
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register(SW_URL, { updateViaCache: 'none' })
        .then((reg) => {
          // 업데이트 확인은 한 세션에 한 번만 — 등록할 때마다 부르면 요청만 늘어난다
          try {
            if (sessionStorage.getItem('bt_sw_checked') === SW_URL) return;
            sessionStorage.setItem('bt_sw_checked', SW_URL);
          } catch (err) {
            /* 저장 못 하면 그냥 확인한다 */
          }
          reg.update().catch(() => {});
        })
        .catch(() => {});
    });
  }

  /* 셸 버전 확인 — app.css 가 예전 것(캐시)이면 딱 한 번 새 주소로 다시 불러온다.
     오프라인·404 로 계속 실패해도 sessionStorage 표시 때문에 무한 새로고침은 되지 않는다. */
  (function ensureFreshShell() {
    const VERSION = '32';
    let applied = '';
    try {
      applied = getComputedStyle(document.documentElement).getPropertyValue('--cache-version').trim();
    } catch (err) {
      applied = '';
    }
    if (applied === VERSION) return;
    try {
      if (sessionStorage.getItem('bt_shell_v') === VERSION) return;
      sessionStorage.setItem('bt_shell_v', VERSION);
    } catch (err) {
      return;
    }
    const url = new URL(location.href);
    url.searchParams.set('v', VERSION);
    url.searchParams.set('r', String(Date.now()));
    location.replace(url.href);
  })();

  /* ── iOS 상태바·키보드에 맞춘 화면 높이 ───────────────── */
  let vvFrame = 0;
  // 키보드가 열려 있었는지 — 닫힌 순간에만 화면 높이를 다시 재도록(스크롤마다 DOM 을 만들지 않게)
  let keyboardWasOpen = false;

  /* 홈화면 앱이 상태바 아래까지 화면을 쓰는데 env(safe-area-inset-top) 이 0 으로
     돌아오면(설치 시점 뷰포트 캐시 등) 상단 바가 시계 뒤로 깔린다 — 그때만 최소 여백을 준다. */
  function ensureSafeTopInset() {
    const root = document.documentElement;
    const standalone = navigator.standalone === true ||
      (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
    if (!standalone) {
      root.style.removeProperty('--safe-top-min');
      return;
    }
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:env(safe-area-inset-top,0px);visibility:hidden;pointer-events:none;';
    document.body.appendChild(probe);
    const inset = probe.getBoundingClientRect().height;
    probe.remove();
    const edgeToEdge = window.innerHeight >= window.screen.height - 2;
    if (inset < 1 && edgeToEdge) root.style.setProperty('--safe-top-min', '59px');
    else root.style.removeProperty('--safe-top-min');
  }

  /* 키보드가 올라오면 보이는 영역(visualViewport)에 앱 껍데기를 맞춘다 —
     높이를 그대로 두면 입력창이 키보드 뒤로 숨는다. */
  function syncVisualViewport() {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    const keyboard = window.innerHeight - vv.height;
    const stick = isNearBottom();
    if (keyboard > 120 && (!vv.scale || vv.scale <= 1.05)) {
      keyboardWasOpen = true;
      root.style.setProperty('--app-h', `${Math.round(vv.height)}px`);
      root.style.setProperty('--app-top', `${Math.round(vv.offsetTop)}px`);
    } else {
      root.style.removeProperty('--app-h');
      root.style.removeProperty('--app-top');
      if (keyboardWasOpen) {
        keyboardWasOpen = false;
        ensureFullHeight();
      }
    }
    if (stick) requestAnimationFrame(() => scrollBottom(false));
  }

  function queueViewportSync() {
    if (vvFrame) return;
    vvFrame = requestAnimationFrame(() => {
      vvFrame = 0;
      syncVisualViewport();
    });
  }

  /* 아이폰 홈화면 앱 하단 흰 띠 (v19)
     ─────────────────────────────────────────────────────────────
     `black-translucent` + viewport-fit=cover 로 설치된 웹앱은 페이지가 화면보다
     짧으면 뷰포트를 상태바 높이(≈62px)만큼 짧게 잡고, 그 아래 띠는 페이지 밖이라
     어떤 CSS 로도 칠할 수 없다(WebKit 254868 · 313800). 페이지를 화면 높이까지
     늘리면 iOS 가 화면 전체를 뷰포트로 넘겨 준다(frappe-ui #1284 · iOS 26.2 확인).
     CSS 의 100lvh 가 이미 화면 높이면 아무것도 하지 않고, 짧게 잡히는 기기에서만
     screen.height 로 --app-min-h 를 채운다. 데스크톱·일반 브라우저에는 영향 없다. */
  function ensureFullHeight() {
    const root = document.documentElement;
    const standalone = navigator.standalone === true ||
      (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
    const meta = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
    const translucent = !!(meta && /black-translucent/i.test(meta.getAttribute('content') || ''));
    const screenHeight = Math.round((window.screen && window.screen.height) || 0);
    if (!standalone || !translucent || screenHeight < 200) {
      if (root.style.getPropertyValue('--app-min-h')) root.style.removeProperty('--app-min-h');
      return;
    }
    // 100lvh 가 이 기기에서 화면 높이를 가리키는지 직접 재 본다
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:100lvh;visibility:hidden;pointer-events:none;';
    document.body.appendChild(probe);
    const lvh = Math.round(probe.getBoundingClientRect().height);
    probe.remove();
    const next = lvh >= screenHeight - 2 ? '' : `${screenHeight}px`;
    const current = root.style.getPropertyValue('--app-min-h').trim();
    if (next === current) return;
    if (next) root.style.setProperty('--app-min-h', next);
    else root.style.removeProperty('--app-min-h');
  }

  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', queueViewportSync);
    window.visualViewport.addEventListener('scroll', queueViewportSync);
  }
  window.addEventListener('resize', () => {
    ensureFullHeight();
    ensureSafeTopInset();
    queueViewportSync();
  });
  window.addEventListener('orientationchange', () => setTimeout(() => {
    ensureFullHeight();
    ensureSafeTopInset();
  }, 250));
  ensureFullHeight();
  ensureSafeTopInset();
  // 화면 높이 보정으로 뷰포트가 늘어난 뒤 한 번 더 맞춘다(설치 직후 첫 실행) 
  requestAnimationFrame(() => requestAnimationFrame(() => {
    ensureFullHeight();
    ensureSafeTopInset();
  }));

  loadSettings();
  readLock();
  if (lockState.enabled) showLockScreen();
  renderMembersRow();
  loadMembers();
  renderQuickChips();
  updatePlaceholder();
  autoGrow();
  updateSearchCount();
  loadMessages().then(() => {
    renderKeyStatus();
    loadCalendar().catch(() => {});
  });
})();
