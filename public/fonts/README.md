# 글씨체 파일 (v29)

비서톡 설정 → 글꼴에 쓰는 웹폰트 6종. CDN이 막히거나 오프라인일 때도 같은 글씨가 나오도록
앱이 직접 들고 있는 파일을 쓴다. 원본은 눈누(noonnu)·네이버 한글 웹폰트 CDN·프리텐다드/SUITE 배포본에서
받았고, `curl -I`로 200 OK(파일 크기 포함)인 것을 확인한 뒤 그대로 저장했다.

v28(2026-12-11) — "두꺼운 건 빼고 얇은 글씨체가 좋아" 요청에 따라 400 굵기 세 종을
**라이트(Light · 300) 판으로 교체**했다. 예전 `NanumSquareRound-Regular.woff`,
`SUITE-Regular.woff2`, `Pretendard-Regular.woff2` 는 지웠다.

v29(2026-12-11) — "글씨체 하나 더 추가" 요청에 따라 **카페24 고운밤**을 더했다.
눈누가 배포하는 `Cafe24Oneprettynight.woff`(512,824B)를 받아 fontTools로 **woff2(275,616B)** 로
다시 저장했다(한글 11,122자 · `가나다…힣`·`뷁`·`뀪` 같은 음절까지 들어 있음).

| 파일 | 글꼴 | 출처 | 라이선스 |
| --- | --- | --- | --- |
| `NanumSquareRoundL.woff2` | 나눔스퀘어라운드 Light | 네이버 한글 웹폰트 CDN (hangeul.pstatic.net) · 네이버 나눔글꼴 | SIL Open Font License 1.1 |
| `OmyuPretty-Regular.woff2` | 오뮤 다예쁨체 | 눈누 · 오뮤 | 무료 배포(상업적 이용 포함) |
| `HakgyoansimWooju-Regular.woff2` | 학교안심 우주체 | 눈누 · 교육부 | 무료 배포(상업적 이용 포함) |
| `SUITE-Light.woff2` | 스위트체 Light | SUITE 배포본(sunn-us/SUITE) · SUITE | SIL Open Font License 1.1 |
| `Pretendard-Light.woff2` | 프리텐다드 Light | pretendard 1.3.9 (npm) | SIL Open Font License 1.1 |
| `Cafe24Oneprettynight.woff2` | 카페24 고운밤 | 눈누 배포본(noonfonts_twelve) · 카페24 | SIL Open Font License 1.1 |

라이트 세 파일은 Light 외곽선이라 `@font-face`에서 `font-weight: 300 400`으로 선언한다 —
본문이 400으로 요청해도 굵은 합성 없이 라이트 그대로 그려진다.
오뮤 다예쁨체·학교안심 우주체·카페24 고운밤은 원래 400 한 가지라 `font-weight: 400` 그대로다.
굵게 쓴 글자는 브라우저가 합성 굵기로 그린다.

참고: `SUITE-Light.woff2` 는 배포본 그대로라 한글 2,668자만 들어 있다(흔한 음절 위주).
그 밖의 음절은 `--app-font` 의 다음 글꼴(나눔스퀘어라운드 → 시스템)로 이어져 그려진다.
