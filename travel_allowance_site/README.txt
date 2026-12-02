출장여비 정산 시스템 - Cloudflare Pages 배포

파일 구성
- index.html : 첫 화면 + 근무지 내/외 출장 앱
- functions/api/opinet.js : 오피넷 API 중계(키를 브라우저에 노출하지 않음)

1) Cloudflare Pages 프로젝트에 위 파일과 functions 폴더를 함께 배포합니다.
   Git 연동 또는 Wrangler Pages 배포를 사용하세요.
2) Cloudflare 대시보드에서 Pages 프로젝트 > Settings > Variables and Secrets로 이동합니다.
3) Secret 이름을 OPINET_API_KEY 로 만들고 값에 제공한 오피넷 인증키를 입력합니다.
4) 재배포합니다. 페이지의 /api/opinet 요청이 Pages Function으로 연결됩니다.

오피넷 유가 조회 참고
- 최근 7일간 전국 일일 평균가격 API를 사용합니다.
- 출장 첫째날이 조회 가능 기간을 벗어났거나 오피넷 응답/인증에 실패하면 입력칸 아래에 안내와 오피넷 바로가기가 표시됩니다.
- 전기차는 오피넷의 해당 액체연료 제품코드가 없으므로 자동 조회 대상에서 제외됩니다.
- API 키는 HTML/자바스크립트에 넣지 마세요. Pages Secret으로만 설정하세요.

주의
- 이 앱은 관내/관외 화면을 각각 iframe으로 분리해 두어 계산 화면과 데이터 저장 키가 서로 섞이지 않도록 구성했습니다.
- 첫 화면으로 돌아와도 iframe이 유지되어 입력 중인 내용이 보존됩니다.
