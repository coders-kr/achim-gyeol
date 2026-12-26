import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/SiteChrome";
import { pageMetadata } from "@/lib/page-metadata";
import "../reader-system.css";

export const metadata = pageMetadata("서비스 원칙", "아침결의 주요 뉴스 선정 기준, 문장별 근거와 관련 보도, 발행 시간과 정정 절차를 안내합니다.", "/trust/");

export default function TrustPage() {
  return <div className="enterprise-shell reader-system">
    <SiteHeader />
    <main className="editorial-principles">
      <h1>아침결의 편집 원칙</h1>
      <p>아침결은 전날 나온 보도에서 생활에 미치는 영향과 시급성을 살펴 뉴스를 고릅니다. AI를 활용해 요약하고, 수집한 제목과 설명을 바탕으로 문장과 출처를 대조합니다.</p>
      <section>
        <h2>주요 뉴스는 어떻게 고르나요?</h2>
        <p>서로 다른 출처 두 곳 이상에 근거가 연결된 문장이 있는 기사 중에서 편집 순서에 따라 최대 세 건을 먼저 보여드립니다. 그 뒤에는 설정한 관심 분야가 먼저 나옵니다.</p>
        <p>‘출처 많은 순’을 선택하면 연결된 출처가 많은 기사를 앞에서부터 읽을 수 있습니다. 같은 출처에서 여러 번 보도한 경우 한 곳으로 셉니다.</p>
        <Link href="/briefing/" prefetch={false}>전체 뉴스 읽기</Link>
      </section>
      <section>
        <h2>더 궁금하면 원문까지 읽어보세요</h2>
        <p>본문에서 문장 옆의 책 모양 버튼을 누르면 해당 문장의 근거를 볼 수 있습니다. ‘깊게’로 읽을 때는 근거를 문장 아래에 펼쳐 둡니다.</p>
        <p>‘문장 근거’는 해당 문장에 직접 연결한 출처입니다. 같은 주제를 다룬 다른 자료는 ‘관련 보도’로 표시합니다. 자동 대조만으로 원문 전체의 사실 여부를 판단하기는 어렵습니다.</p>
        <p>출처마다 수치나 범위가 다르거나 알려지지 않은 부분은 ‘확인할 점’에서 안내합니다. 이전 발행본에 대조 기록이 부족하면 확인이 필요한 후보와 기록의 한계를 함께 표시합니다.</p>
      </section>
      <section>
        <h2>발행일과 보도 기준일은 어떻게 다른가요?</h2>
        <p>발행일은 아침결이 뉴스를 묶어 낸 날입니다. 보도 기준일은 그 전날입니다. 두 날짜와 알림 시각은 모두 한국 시간으로 표시합니다.</p>
        <p>정기 알림은 평일 오전 7시 30분에 보냅니다. 주말이거나 새 발행이 늦어지면 홈에서 가장 최근에 발행한 뉴스를 날짜와 함께 보여드립니다.</p>
        <Link href="/preferences/#notifications" prefetch={false}>이 기기의 알림 설정</Link>
      </section>
      <section>
        <h2>기사에서 오류를 발견하셨나요?</h2>
        <p>기사 아래 ‘오류 신고’에서 어떤 문장이 원문과 다른지 알려주세요. 개인정보는 적지 마세요. 지난 기사도 신고할 수 있습니다.</p>
        <p>신고가 저장되면 접수를 안내합니다. 검토 후 내용을 바로잡으면 해당 기사에 정정 전후의 내용과 시각, 이유를 남깁니다.</p>
        <Link href="/archive/" prefetch={false}>지난 기사 찾기</Link>
      </section>
    </main>
    <SiteFooter />
  </div>;
}
