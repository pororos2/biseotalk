-- 초기 데이터 — INSERT OR IGNORE 라서 이미 있는 행은 건드리지 않는다.
INSERT OR IGNORE INTO roles (name, tone, description, position) VALUES
  ('피클이', 'pickle', '일상 행정 총괄 · 브라우저·예약·구매 실행 · 일정·알림 관리 · 문서 및 미니앱 운영', 0),
  ('뮤즈', 'muse', '인스타그램·SNS 탐색 · 제휴몰 상품 비교 · 리서치·아이디어 보조', 1),
  ('노이님', 'user', '최종 의사결정 · 새 안건 등록 및 승인', 2);

INSERT OR IGNORE INTO messages (id, kind, sender, title, body, created_at, local_time) VALUES
  ('seed-agenda-1', 'agenda', '노이님', '공용 회의실 개설 및 협업 시작', '', '2026-12-10T11:19:00.000Z', '2026-12-10 20:19');
INSERT OR IGNORE INTO messages (id, kind, sender, title, body, created_at, local_time) VALUES
  ('seed-msg-1', 'message', '피클이', NULL, '회의실이 실시간 채팅으로 바뀌었어요! 아래 입력창에 그냥 말을 걸면 돼요. 부르는 이름은 피클이=소소, 뮤즈=비비예요.', '2026-12-10T11:20:00.000Z', '2026-12-10 20:20');
INSERT OR IGNORE INTO messages (id, kind, sender, title, body, created_at, local_time) VALUES
  ('seed-msg-2', 'message', '뮤즈', NULL, '저는 뮤즈, 비비예요. 인스타·SNS 트렌드, 쇼핑·브랜드 비교, 아이디어·리서치를 맡아요. 궁금한 건 편하게 던져 주세요.', '2026-12-10T11:28:00.000Z', '2026-12-10 20:28');
