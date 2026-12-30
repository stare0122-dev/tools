# 업무관리 동기화
- tools Pages, travel_allowance_site, POST /api/work. Production RULES_DB와 ADMIN_PASSWORD 사용. 초기 로그인 요청에서 기존 DB에 wm_accounts, wm_sessions, wm_limits, wm_logins 및 만료 인덱스 생성. 다른 업무 테이블은 수정하지 않는다.
- 로그인 없이 wm_data 사용. 로그인 시 계정으로 자동 병합하고 저장 성공 후 변경되지 않은 로컬 원본만 지운다. 로그아웃 시 계정 자료를 기기에 복제하지 않는다. 공용 PC에서 다른 사람의 비로그인 업무가 있는 상태로 로그인하지 않는다. 기기별 꾸미기와 공휴일 캐시는 로컬에 남는다.
- admin 로그인 후 회원 관리에서 추가, 비밀번호 재설정, 중지, 재개, 백업, 복원, 중지된 회원 삭제 및 최근 30건 접속 시각 확인. 회원별 JSON 저장 한도 1.8MB. 초기화, 덮어쓰기, 삭제 전 파일 백업 권장. 자동 백업 서버 없음.
- 탭 복귀 또는 활성 화면 2분마다 변경 확인. 버전 충돌 시 미저장 파일 백업 후 서버 자료 재확인. 세션 12시간. 관리자 비밀번호 변경 시 기존 세션 무효화. 회원 비밀번호는 난수 salt와 PBKDF2-SHA256 사용.
- node tests/work-sync.mjs (Node 24, Playwright, Chromium). 로컬 SQLite 모의 D1과 분리된 브라우저 사용. 운영 회원 정보는 시험에 사용하지 않음.
