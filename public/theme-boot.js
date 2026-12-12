/* 첫 화면이 칠해지기 전에 저장해 둔 테마를 적용한다.
   iOS 홈화면 앱의 맨 위 상태바 색은 페이지가 열릴 때 한 번 읽어 가므로,
   여기서(동기 스크립트, head 안) 늦지 않게 맞춰 두어야 크림색으로 굳지 않는다.
   html 과 body 양쪽 배경을 같은 --strip-bg 색으로 칠해 화면 맨 아래(안전영역 아래)까지
   흰색이 드러나지 않게 한다. */
(function () {
  try {
    var saved = JSON.parse(localStorage.getItem('bt_settings_v1') || '{}') || {};
    // 상단 바(상태바 뒤)까지 칠하는 불투명 테마 색 — CSS 의 --strip-bg 와 같은 값
    var themes = {
    /* v32 — 기본(크림) 바탕을 `노이 캘린더`처럼 하늘색→크림으로. CSS 의 --strip-bg 크림과 같은 값 */
      cream: '#f5faff', sky: '#f5faff', butter: '#fffbef',
      sage: '#f6fbf8', lavender: '#f5efff', peach: '#fff8f2', soda: '#f6fcfc',
      // 2026-12-11 추가 — 파스텔 테마 6종 (분홍 계열 제외)
      vanilla: '#fdfbf6', pistachio: '#f9fcef', milktea: '#fbf6ee',
      cloud: '#f8fafc', mint: '#f4fcf8', periwinkle: '#f7f8ff',
      // 2026-12-11 v29 추가 — 맑은 레몬 · 물빛 아쿠아 (분홍 계열 제외)
      lemon: '#fbfcde', aqua: '#e6f8f9',
    };
    var theme = saved.theme;
    var color = themes[theme] || themes.cream;
    var root = document.documentElement;

    function paint(target) {
      if (!target || !target.style) return;
      target.style.backgroundColor = color;
    }

    if (theme && themes[theme]) root.setAttribute('data-theme', theme);
    paint(root);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', color);
    if (document.body) paint(document.body);

    // 암호 잠금이 켜져 있으면 첫 페인트 전부터 잠금 화면을 띄운다 — 채팅 내용이 잠깐이라도 보이지 않게
    try {
      var lock = JSON.parse(localStorage.getItem('bt_lock_v1') || '{}') || {};
      if (lock.enabled && lock.hash) root.className += ' locked';
    } catch (e2) {
      /* 잠금 정보를 못 읽으면 그냥 연다 */
    }
    document.addEventListener('DOMContentLoaded', function () {
      paint(root);
      paint(document.body);
    });
  } catch (e) {
    /* 저장된 값이 없거나 깨졌으면 기본 크림(하늘색) */
  }
})();
