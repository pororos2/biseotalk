// 서비스워커 — HTML·JS·CSS 는 네트워크 우선(새 배포가 바로 보이게), 오프라인일 때만 캐시.
// 이미지·아이콘은 캐시 우선. /api/ 응답은 절대 캐시하지 않는다.
// v32 — "비서톡 배경은 안바꼇네" : 기본(크림) 바탕을 `노이 캘린더`처럼 하늘색(#f5faff)→크림(#fffdf7) 파스텔 톤으로 바꿈(분홍 없음). 카드는 흰색·경계/그림자는 회청색. v31 — 일반 단톡방에서 "뮤즈랑 회의해서 계획표 짜와"처럼 시키면 서버가 🤝 에이전트 방에 진짜 자동 회의(4턴·자세히면 6턴)를 열고, 소소가 실제로 열렸다고 안내하며, 마지막 턴이 끝나면 턴별 발언+결론을 단톡방에 한 건 올린다. v30 — "비서톡에 말풍선 선택해서 삭제할수있는 기능 만들자" : 말풍선을 여러 개 골라 휴지통으로 옮기는 선택 모드(말풍선 선택 삭제 · 개수/전체 선택/취소/선택 삭제 바 · 두 방 모두). v29 — "글씨체 하나 더 추가하고 배경색도 두개더 추가해 좀 여러색으로" : 얇은 손글씨 '여린 고운밤체'(카페24 고운밤)를 더해 글꼴 12종, 배경 테마는 '레몬'·'아쿠아'를 더해 15종(분홍 계열 없음). v28 — "두꺼운 건 빼줘" : 두꺼운 통통 주아체를 글꼴 목록·구글폰트 요청에서 빼고, 앱이 들고 있는 웹폰트 3종(나눔스퀘어라운드·스위트체·프리텐다드)을 라이트(Light) 판으로 바꿔 남은 11종을 모두 얇게 맞춤. 저장된 'jua' 설정은 둥근 나눔라운드로 옮김. v27 — 글씨체 5종(동글·하이멜로디·깔끔손글씨·단정둥근고딕·세련모던체)을 둥글고 깔끔한 웹폰트(나눔스퀘어라운드·오뮤 다예쁨체·학교안심 우주체·스위트체·프리텐다드)로 교체, '서툰 손글씨' 유지. v26 — 🗑️ 휴지통(복원·영구삭제) · 배경 테마 6종 추가(바닐라·피스타치오·밀크티·구름·민트·페리윙클) · 글자 크기 10.5px까지 · 글씨체 6종 추가. v25 — 🏡 방 관리 메뉴: 왼쪽 위 방 그림(🏡)을 누르면 열리는 모달에서 💬 기본방 대화 전체 초기화 · 🤝 에이전트 방 회의 주제 목록·주제별 삭제·전체 비우기. v22 — 에이전트 방(피클 AI + 메타 뮤즈 4·6·8턴 자동 회의) 탭·배지·28초 폴링 추가. v19 — 아이폰 홈화면 앱(black-translucent) 하단 흰 띠: 페이지(html·body)를 화면 높이(100lvh, 필요하면 screen.height)까지 늘려 iOS 가 화면 전체를 뷰포트로 넘기게 함. 상단 바는 불투명 배경·1.5px 경계선·완전 불투명 글자로 정리. v18 — 아이폰 홈화면 앱이 옛 app.css/app.js 를 물고 있던 문제: 새 서비스워커가 켜지는 순간 열려 있는 화면을 새 셸로 다시 불러오게 하고(navigate), HTML·CSS·JS 요청에 버전 쿼리를 붙였다. v17 — 4자리 숫자 암호 잠금(⚙️ 채팅방 설정 · 첫 화면 키패드 · 30초 뒤 다시 잠금, SHA-256 해시로 이 기기에만 저장). v16 — 상단 바(.topbar)·하단 입력창(.composer)을 반투명·blur 없이 불투명 테마 색으로 채우고, 앱 껍데기를 화면 맨 아래(bottom:0)까지 늘려 홈 인디케이터 아래 흐린 띠를 없앰. v15 — iOS 홈화면 앱 상태바를 black-translucent 로 바꿔 맨 위 시계·배터리 줄 뒤까지 테마 색(--strip-bg)이 이어지게 함(테마를 바꿔도 상단 띠가 크림색으로 남지 않음). v14 — 스크롤할 때 화면이 좌우로 흔들리던 가로 넘침 제거(말풍선 꼬리·긴 링크 줄바꿈). v13 — iOS 홈화면 앱 상단 잘림·상태바 색 수정(앱 껍데기 100dvh 고정 레이아웃 · 테마 색 동기화). v12 — 사소한 문구·여백 다듬기. v11 — 이름 '비서톡' · 하단 칩 제거 · @멘션 자동완성 · 서랍 미니 달력. v10 — 하단 호출 칩 제거 · @멘션 자동완성 · 서랍 미니 달력. v9 — 서랍 미니 달력 · 테마 7종(도트 제거) · 글꼴 6종 · 검색 달력/보낸사람 필터. v8 — 검색에 달력·보낸사람 필터 추가. v7 — 배경 도트 제거·테마 7종 전체 화면 통일 · 글꼴 6종 · 글자 크기 5단계+슬라이더 · 비서 멤버 관리. v6 — 채팅방 설정(글자 크기·배경 테마·데이터 관리) · 닉네임 표기 '소소 (피클)'. v5 — 비서단톡방 이름 변경 · 아기자기 파스텔 다꾸 테마 · 카톡식 연속 입력 · 사진/영상 첨부(멀티모달) · 대화 검색 · ☰ 톡서랍(사진·링크·안건·일정) · 일정 달력.
const CACHE = 'meeting-room-v32';
// 새 셸을 받은 뒤 열려 있는 화면을 한 번 다시 불러올 때 붙이는 표시
const RELOAD_MARK = '/__bt_shell_v32';
const SHELL = [
  '/',
  '/index.html',
  '/theme-boot.js',
  '/app.css',
  '/app.js',
  '/manifest.json',
  '/assets/meeting-room.png',
  '/assets/bibi-usagi.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/apple-touch-icon.png',
];

function isDocumentLike(request, pathname) {
  if (request.mode === 'navigate' || request.destination === 'document') return true;
  return /\.(html?|js|mjs|css|json)$/.test(pathname);
}

async function cachePut(request, response) {
  try {
    const cache = await caches.open(CACHE);
    await cache.put(request, response);
  } catch (err) {
    // 캐시 실패가 화면을 막지는 않는다.
  }
}

async function networkFirst(request) {
  try {
    const response = await fetch(request, { cache: 'no-store' });
    if (response && response.ok) await cachePut(request, response.clone());
    return response;
  } catch (err) {
    const cached = await caches.match(request, { ignoreSearch: true });
    if (cached) return cached;
    if (request.mode === 'navigate') {
      const shell = (await caches.match('/index.html')) || (await caches.match('/'));
      if (shell) return shell;
    }
    return new Response('오프라인이라 화면을 불러오지 못했어요. 연결을 확인하고 다시 열어 주세요.', {
      status: 503,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request, { ignoreSearch: true });
  if (cached) return cached;
  const response = await fetch(request);
  if (response && response.ok && response.type === 'basic') await cachePut(request, response.clone());
  return response;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      for (const url of SHELL) {
        try {
          const res = await fetch(url, { cache: 'no-store' });
          if (res && res.ok) await cache.put(url, res);
        } catch (err) {
          // 오프라인이면 다음 방문에 다시 시도
        }
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      const stale = keys.filter((key) => key.startsWith('meeting-room-') && key !== CACHE);
      await Promise.all(stale.map((key) => caches.delete(key)));
      await self.clients.claim();

      /* 예전 셸(v17 이전)을 물고 열려 있던 화면은 새 파일로 한 번 다시 그린다.
         앱이 처음 설치될 때는 지울 캐시가 없으니 아무것도 하지 않는다. */
      if (!stale.length) return;
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      // navigate() 의 결과는 기다리지 않는다 — activate 가 끝나야 새 화면 요청을 처리할 수 있어
      // 기다리면 서로 맞물려 멈출 수 있다.
      windows.forEach((client) => {
        try {
          const url = new URL(client.url);
          if (url.origin !== self.location.origin) return;
          url.searchParams.set('v', '32');
          url.searchParams.set('r', String(Date.now()));
          const done = client.navigate(url.href);
          if (done && done.catch) done.catch(() => {});
        } catch (err) {
          // 다시 불러오지 못해도 사용자가 앱을 다시 열면 새 셸이 뜬다.
        }
      });
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith('/api/')) {
    event.respondWith(fetch(request));
    return;
  }

  if (isDocumentLike(request, url.pathname.toLowerCase())) {
    event.respondWith(networkFirst(request));
    return;
  }

  event.respondWith(cacheFirst(request));
});
