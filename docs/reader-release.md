# 아침결의 아침 읽기와 발행 검증

2026년 12월 27일 · [운영 첫 화면](https://morningnews.coders.kr/) · [화면 설계](../design.md) · [서버 계약과 변경 이력](../backend/README.md) · [실행 방법](../README.md)

## 한 편을 읽고 돌아오는 과정

| 화면 | 바뀐 점 | 확인하는 방법 |
| --- | --- | --- |
| [홈](https://morningnews.coders.kr/) | 최근 발행일과 보도 기준일, 다음 정기 알림을 따로 표시한다. 확인된 제목을 최대 세 건 보여 준다. | 주말에는 마지막 평일의 날짜와 다음 정기 알림을 읽는다. 홍보물을 넘기지 않고 제목으로 들어갈 수 있어야 한다. |
| [전체 뉴스](https://morningnews.coders.kr/briefing/)와 [받은 뉴스](https://morningnews.coders.kr/briefing/delivery/) | 두 주소에서 검색·분야·정렬과 이어 읽기를 쓴다. 핵심 선정과 출처 수 정렬을 분리한다. | 기사 ID가 목록에 한 번씩 나타나는지 확인한다. 기사를 열고 돌아오면 필터와 정렬, 목록 위치와 키보드 초점이 복원돼야 한다. |
| [기사](https://morningnews.coders.kr/briefing/?date=2026-12-25&story=4559#news-4559) | 본문에서 바로 문장별 근거로 이동한다. 관련 보도와 추가 확인 사항, 정정 전후와 이유를 구분한다. | 제목과 사진을 자르지 않는다. 사진을 못 불러와도 기사와 원문이 있어야 한다. 주소창과 공유 주소에서 발행일과 기사 ID를 대조한다. |
| [지난 뉴스](https://morningnews.coders.kr/archive/) | 날짜별 미리보기는 최대 다섯 제목을 보여 준다. 제목 검색은 공개된 전체 기사에서 찾는다. | 12월 25일자 ‘한미 정상회담’이 당일 검색과 지난 뉴스에서 각각 한 건으로 나오며 같은 기사로 연결돼야 한다. |
| [알림과 읽기 설정](https://morningnews.coders.kr/preferences/#notifications) | 이 기기의 등록 상태, 다음 발송, 테스트·해지·재등록을 한곳에 둔다. | 등록 여부에 맞는 버튼과 권한 차단·iPhone 안내를 확인한다. 관심 분야와 분량을 저장해도 해지한 알림이 되살아나지 않아야 한다. |
| [서비스 원칙](https://morningnews.coders.kr/trust/)과 신고 | 선별·검증 범위와 정정 절차를 밝힌다. 홈과 두 기사 화면에서 같은 신고 양식을 쓴다. | 저장 응답을 확인하면 접수를 안내한다. 실패할 때 입력을 보존하고 같은 내용을 재전송해도 한 건으로 남아야 한다. |

## 편집과 표시의 한계

- 발행일은 한국 달력의 날짜다. 보도 기준일은 그 전날이다. 다음 정기 알림은 평일 오전 7시 30분 일정으로, 실제 도착을 약속하는 시각이 아니다. 당일 판이 비어 있다면 홈에서 최근 공개판을 본다. 날짜를 지정한 링크에서는 다른 날짜의 판으로 바꾸지 않는다.
- 핵심 세 건은 근거를 갖춘 기사 중 편집 순서로 고른다. 수를 맞추려고 미확인 주장을 되살리지 않는다. 출처 수가 기사 신뢰도나 독립 취재 횟수를 뜻하지 않는다.
- 같은 주제라도 제목·본문과 다른 정보를 주는 해설만 남긴다. 직접 근거가 없으면 관련 보도를 문장별 근거로 세지 않는다. 수치별 대조 기록이 없는 과거 기사는 대조할 표현과 기록의 한계를 알린다. 어떤 값이 틀렸다고 추정하지 않는다.
- 등록과 권한은 기기에 따라 달라진다. 실기기의 잠금 화면이나 운영체제의 전달 지연은 브라우저 모의 시험만으로 판단할 수 없다. 오프라인에서는 해당 기기에 남은 발행본만 읽을 수 있다.

## 변경 경로

| 범위 | 주요 파일 |
| --- | --- |
| 날짜와 첫 화면 | [edition.ts](../frontend/lib/edition.ts), [BriefingApp.tsx](../frontend/components/BriefingApp.tsx), [landing.css](../frontend/app/landing.css) |
| 기사 탐색과 본문 | [NewsEditionIndex.tsx](../frontend/components/NewsEditionIndex.tsx), [ReceivedBriefing.tsx](../frontend/components/ReceivedBriefing.tsx), [ArticleBody.tsx](../frontend/components/ArticleBody.tsx), [StoryNotes.tsx](../frontend/components/StoryNotes.tsx) |
| 검색·신고·기기 | [ReaderArchive.tsx](../frontend/components/ReaderArchive.tsx), [ReportIssue.tsx](../frontend/components/ReportIssue.tsx), [PushControls.tsx](../frontend/components/PushControls.tsx), [PreferenceCenter.tsx](../frontend/components/PreferenceCenter.tsx) |
| 데이터와 편집 | [조회와 접수](../backend/src/main/kotlin/kr/briefly/service/BriefingService.kt), [공개 근거](../backend/src/main/kotlin/kr/briefly/service/ReaderEvidence.kt), [제목과 본문 대조](../backend/src/main/kotlin/kr/briefly/service/EditorialEvidence.kt), [V9](../backend/src/main/resources/db/migration/V9__reader_queries_and_corrections.sql) |
| 공유와 오프라인 | [기사 메타데이터](../backend/src/main/kotlin/kr/briefly/web/ArticleHeadController.kt), [nginx](../frontend/nginx.conf.template), [빌드 시 저장 목록](../frontend/scripts/prepare-offline.mjs), [서비스 워커](../frontend/public/sw.js) |

## 재현 방법

공유 주소는 기사별 제목과 설명, 발행일과 ID를 포함한다. 대표 이미지는 [제호와 아침 풍경](../frontend/public/og-morning.png)을 사용한다. 새로 만들 때에는 Chromium을 설치한 뒤 `frontend`에서 `node scripts/render-social-card.mjs`를 실행한다. 운영 빌드는 저장된 이미지를 바로 사용한다. 화면에 나온 기사 사진이나 승인 여부를 공유용 그림에 임의로 넣지 않는다.

1. [개발 환경과 실행 명령](../README.md#실행검증운영-구성)에 따라 백엔드 검증, 프런트엔드 린트·단위 검사·정적 빌드·Playwright 검사를 실행한다. 운영용 키와 DB를 쓰지 않는다.
2. [서버 통합 검사](../backend/src/test/kotlin/kr/briefly/ArchiveLookupTest.kt)에서 보류·미래 판, 최근 발행 실패, 검색 경계, 신고 저장과 동시 재시도를 확인한다. [브라우저 검사](../frontend/tests/e2e/)에서는 입력, 권한, 주소 이동과 복구까지 확인한다.
3. 360×800, 390×844, 768×1024, 1440×900에서 긴 제목과 조작부를 본다. Tab·Shift+Tab·Enter·Space·Escape로 조작한다. 사진·글꼴 지연, 글자 두 배, 빈 검색, 실패 뒤 재시도, 첫 방문 후 연결 끊김을 따로 확인한다.
4. 운영 반영 후에는 실제 기사와 보관함을 읽고 공유 주소와 서버가 응답한 제목을 대조한다. 운영 신고·알림 발송·자료 삭제는 검증에 사용하지 않는다. 문제 발생 시 V9의 칼럼 확장과 인덱스는 보존한다. 호환 버전을 재배포한 뒤 공개 조회와 기존 링크부터 확인한다.

## 기사 공유 주소의 초기 HTML

첫 운영 검사에서 일반 API는 정상으로 응답했지만, 날짜와 기사 번호가 있는 두 읽기 주소의 초기 HTML에 제목 대신 ‘Upgrade Required’가 들어갔다. 자바스크립트가 실행된 뒤에는 기사 제목이 보여서 원본 응답과 브라우저 양쪽을 검사해야 발견할 수 있었다. 로컬 nginx 1.27.5에서 내부 요청의 HTTP 버전이 1.0임을 확인하고 1.1이 아니면 426으로 응답하는 서버로 재현했다.

공유 미리보기의 내부 요청도 일반 API처럼 HTTP/1.1을 사용한다. 외부의 쿠키·기기 식별자를 전달하지 않는다. 응답이 없거나 426 또는 일시 오류가 오면 페이지의 기본 제목·설명·주소를 한 벌만 유지한다. [프록시 설정](../frontend/nginx.conf.template)과 [회귀 검사](../frontend/tests/edition.test.mjs)를 함께 관리한다. nginx를 거친 일반·알림용 기사에서 공개 기사의 제목, 기본 제목 복구 및 예전 주소 이동을 확인한 뒤 운영 반영 후 같은 주소의 HTML과 화면을 다시 본다.

로컬 nginx에서 두 읽기 화면과 204·426·503 응답, 이전 경로 이동 등 11개 조건을 확인했다. 수정 전에는 1.0으로 들어온 요청의 426 본문이 제목을 대신했다. 수정 후에는 1.1로 들어왔고 426을 강제로 돌려준 경우에도 화면별 기본 제목이 하나씩 남았다. 이 조건을 포함한 프런트엔드 단위 검사는 106건이 통과했다.

## 자동 검사 환경

첫 회차 GitHub Actions에서 소스 내려받기와 자바 준비 단계의 런타임 지원 종료 경고를 확인했다. [CI](../.github/workflows/ci.yml)와 [수동 부하 점검](../.github/workflows/production-load-smoke.yml)에서 사용하는 준비 도구는 Node 24에서 동작하는 공식 릴리스의 전체 커밋 ID로 고정한다. [checkout](https://github.com/actions/checkout/releases/tag/v7.0.1), [setup-node](https://github.com/actions/setup-node/releases/tag/v7.2.0), [setup-java](https://github.com/actions/setup-java/releases/tag/v6.3.0), [pnpm 설치](https://github.com/pnpm/action-setup/releases/tag/v6.1.1)의 입력과 실행 환경을 확인했다.

프로젝트 빌드에는 기존 Node 22, pnpm 11.16.0과 JDK 21을 유지한다. 발행·알림 스케줄과 수동 실행 조건을 바꾸지 않는다. 자동 검사는 저장소의 기본 설정으로 실행하며 부하 점검은 로컬 서버로 제한한다. 버전을 바꿀 때에는 해당 릴리스와 커밋 ID를 함께 확인한 뒤 프런트엔드와 백엔드 두 작업의 결과를 확인한다.

## 12월 27일 검증 기록

운영용 발송과 신고, 데이터 삭제는 시험에 쓰지 않았다. 본문·설정·알림·신고의 빈 상태나 실패는 격리된 환경에서만 만들었다.

- **발행 자료와 DB** — JDK 21과 Maven의 `clean verify`에서 H2를 포함해 156건이 통과했다. 별도로 PostgreSQL 17.12의 로컬 인스턴스에 공개 발행본 두 개를 넣고 Spring Boot와 nginx를 연결했다. V9 적용 전후에 기사 16건, 출처와 근거 행의 수를 대조했다. 25일자 기사 6건의 ID와 요약, 출처 URL 26개가 유지됐다.
- **과거 링크** — 24일자 기사 10건도 ID·요약과 출처 URL 45개가 유지됐다. 기기 시간대를 호놀룰루로 바꾸고 일반·알림용 이전 주소 두 개를 열어 4510번 기사의 발행일과 보도 기준일을 확인했다. 두 주소는 각각 원래 읽기 경로에서 날짜와 기사 번호를 포함한 공유 주소로 바뀌었다.
- **첫 회차** — Windows에서 정적 빌드와 ESLint, 프런트엔드 단위 검사 103건과 운영 절차 검사 12건이 통과했다. Playwright의 데스크톱 Chromium·안드로이드 Chromium·아이폰 WebKit 프로필로 129건씩 총 387건이 재시도 없이 통과했다. 이 로컬 검사는 한 번에 한 작업을 실행하고 대기 시간에 여유를 둔 설정을 사용했다.
- **후속 문장의 약칭** — 4557번의 두 번째 문장에서만 연결된 출처 세 곳이 보이지 않아 [회귀 검사](../frontend/tests/full-article.test.mjs)를 추가했다. 전체 이름과 줄인 직함, 바로 앞 문장과 사건의 공통 표현을 대조하는 [본문 분류](../frontend/lib/received-reading.ts)를 고쳤다. 16개 기사에서 원문이 연결된 문장이 잘못 빠진 경우가 없음을 확인했다. 두 읽기 화면의 네 화면 폭에서 첫 문장의 미확인 시간과 두 번째 문장에 연결된 근거 세 곳이 구분됐다.
- **재검증** — 수정 후 빌드와 ESLint, 프런트엔드 단위 검사 105건, 운영 절차 검사 12건, 발행본 읽기·정확성에 관한 브라우저 검사 54건이 통과했다. 주요 세 기사의 첫 직접 근거 링크를 하나씩 열었다. 행정안전부·뉴스핌·대전일보의 원문 응답과 해당 주제를 확인하고 새 창을 닫자 연결한 항목으로 초점이 돌아왔다. 외부 사이트의 이후 접근 여부는 달라질 수 있다.
- **검색과 접수** — 12월 25일의 미리보기 5건에 없는 4559번이 두 검색 경로에서 한 건씩 나왔다. 2건씩 3쪽을 넘겨 6건을 중복 없이 조회했다. 같은 신고 8개를 동시에 보내 모두 204 응답을 받고 저장된 한 건을 조회했다. 601자 본문은 거부했고, 내용이 다른 신고는 따로 저장됐다. 홈·일반·받은 기사에서 응답 유실 뒤 재시도도 확인했다.
- **읽기 깊이와 관심 분야** — 같은 기사에서 빠르게는 본문 한 단락, 기본은 두 단락, 깊게는 두 단락과 바로 읽는 근거 링크 4개였다. 분량별 문단 수는 기사마다 달라진다. 금융을 고른 기기에서 핵심 순서 4554·4557·4559가 유지되고 후속 첫 기사가 금융 4556으로 바뀌었다.
- **조작과 화면** — 최종 빌드에서 네 폭에 걸쳐 화면 80개를 캡처했다. 글자 두 배와 키보드 이동, 설정 저장·권한 차단·iPhone 안내를 별도로 확인했다. 자동 접근성 검사에서는 360px·1440px의 20개 장면에서 axe-core가 지적한 위반이 없었다. 스크린 리더를 사용하는 실제 독자 검증은 포함하지 않았다.
- **성능** — 홈에서 연 기사, 직접 연 기사, 목록, 알림에서 연 기사를 각 네 폭에서 확인했다. 글꼴·사진·응답을 늦춘 16가지 조건에서 사용자 입력 직후를 제외한 화면 이동 점수 합의 최댓값은 0.0595였다. 로컬 정적 서버에 요청 100건을 동시에 최대 10건씩 보냈다. 실패는 없었고 응답 시간의 95번째 백분위는 첫 회차 142ms, 약칭 분류 수정 후 재검사에서 68ms였다. 같은 기기의 다른 작업에 영향을 받는 값이다. 운영 서버 부하 시험은 하지 않았다.
- **업데이트와 오프라인** — 로컬 Chromium에서 첫 방문 직후 연결을 끊고 홈과 두 기사의 저장본, 다시 연결한 뒤 최신 조회를 확인했다. 기존 v12 서비스 워커를 먼저 설치한 별도 브라우저에서 새 버전을 활성화하고 같은 검사를 반복했다. 이전 셸 캐시가 정리됐고 보관한 날짜와 관심 분야, 읽기 분량, 큰 글자 설정과 다른 이름의 캐시는 그대로 남았다.

이는 지정한 발행본과 시험 환경에서 관찰한 결과다. 실기기 알림 수신, 실제 독자의 체감 속도, 모든 기사의 사실관계에 대한 보증으로 확대하지 않는다.
