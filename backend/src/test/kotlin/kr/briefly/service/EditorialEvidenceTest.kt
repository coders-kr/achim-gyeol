package kr.briefly.service

import kr.briefly.domain.BriefingEdition
import kr.briefly.domain.Category
import kr.briefly.domain.VerificationStatus
import kr.briefly.integration.AiFact
import kr.briefly.integration.AiEditorialReviewer
import kr.briefly.integration.AiSummarizer
import kr.briefly.integration.AiSummary
import kr.briefly.integration.CollectedArticle
import kr.briefly.integration.EditorialCandidate
import kr.briefly.integration.EditorialReview
import kr.briefly.integration.NewsProvider
import kr.briefly.repository.BriefingEditionRepository
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.`when`
import java.time.LocalDate
import java.time.OffsetDateTime

class EditorialEvidenceTest {
    private val published = OffsetDateTime.parse("2026-11-05T18:20:00+09:00")

    @Test
    fun `여섯 곳을 고를 때 기관 자료와 새로운 조건을 설명한 후순위 보도를 함께 포함한다`() {
        val title = "광역버스 환급 지원 확대"
        val official = article("https://mois.go.kr/notice", title, "")
        val short = (1..7).map { article("https://paper$it.example/news", title, "환급을 확대한다.") }
        val detailed = article("https://daily.example/news", title, "신청자는 주민등록상 거주지를 확인해야 한다. 야간 노선은 제외된다.")
        val selected = ArticleClusterer().cluster(Category.SOCIETY, short + detailed + official).single().articles
        assertThat(selected).hasSize(6).startsWith(official, detailed)
    }

    @Test
    fun `저장 한도를 넘긴 원고와 인용은 문장 끝 조건을 자르지 않고 보류한다`() {
        val base = summary()
        val longText = "지원 대상은 ".repeat(180) + "확정되지 않았다."
        for (input in listOf(
            base.copy(summary = longText),
            base.copy(keyFacts = base.keyFacts + AiFact(longText, listOf("S1", "S2"))),
        )) {
            val (result, edition, review) = generate(reports(), input)
            assertThat(result.generationWarnings.joinToString()).contains("저장 가능한 길이")
            assertThat(edition.stories).isEmpty()
            assertThat(review).isEmpty()
        }
    }

    @Test
    fun `다른 주소에 같은 긴 원고가 실려도 두 번째 매체의 독립 근거로 세지 않는다`() {
        val title = "광역버스 환급 지원 확대"
        val description = "광역버스 환급 신청을 다음 달부터 받는다. 주민등록 기준 거주지를 확인하며, 신청자에게는 심사를 마친 다음 달에 결과를 알린다."
        val first = article("https://a.example/1", title, description)
        val copy = article("https://b.example/2", title, description.replace("신청을 ", "신청을   "))
        assertThat(ArticleClusterer().cluster(Category.SOCIETY, listOf(first, copy))).isEmpty()
        val detail = article("https://c.example/3", title, "환급 신청은 내달부터 가능하며 심사 결과는 개별 통지된다.")
        val invalid = article("https://user@d.example/bad", title)
        val relative = article("//d.example/bad", title)
        val longUrl = article("https://d.example/" + "a".repeat(1000), title)
        val longName = detail.copy(publisher = "매".repeat(256))
        assertThat(distinctReports(listOf(longUrl, longName))).isEmpty()
        assertThat(distinctReports(listOf(first, copy, invalid, relative, detail))).containsExactly(first, detail)
        assertThat(isPrimaryNewsSource("https://bok.or.kr/notice")).isTrue()
        assertThat(isPrimaryNewsSource("https://bok.or.kr.example/notice")).isFalse()
    }

    @Test
    fun `한 매체에서 고친 속보가 우선이고 같은 조건이면 설명이 있는 다른 매체를 먼저 쓴다`() {
        val old = article("https://a.example/1", "개통 예정", "두 노선의 날짜가 정해졌다.")
        val update = article("https://m.a.example/2", "개통 보류", at = published.plusMinutes(1))
        val other = article("https://b.example/3", "개통 보류", "개통일은 추후 공지한다.")
        assertThat(distinctReports(listOf(old, update, other))).containsExactly(other, update)
    }

    @Test
    fun `나이와 지원 시점 및 한도 표현의 차이에 주의를 붙인다`() {
        fun needsCaution(text: String, other: String) = hasUnconfirmedFigure(
            listOf(text), listOf(CitedFact(text, listOf(0, 1))),
            listOf(article("https://a.example/1", text), article("https://b.example/2", other)),
        )
        assertThat(needsCaution("19세 이상", "19살 이상")).isFalse()
        assertThat(needsCaution("19세 이상", "19세 초과")).isTrue()
        assertThat(needsCaution("3월 7일 시작", "3월 8일 시작")).isTrue()
        assertThat(needsCaution("3월7일 접수", "4월7일 접수")).isTrue()
        assertThat(needsCaution("3월 7일 접수", "3월 8일 접수, 4월 7일 지급")).isTrue()
        assertThat(needsCaution("2026년3월7일", "2027년4월7일")).isTrue()
        assertThat(needsCaution("2026년3월7일", "2026년 3월 7일")).isFalse()
        assertThat(needsCaution("3회 지원", "3개월 지원")).isTrue()
        assertThat(needsCaution("4만 5000원을 넘으면", "45,000원 이상")).isTrue()
        assertThat(needsCaution("4만 5000원을 넘으면", "45,000원 초과")).isFalse()
    }

    @Test
    fun `지수 값과 변동 폭 및 다른 지수의 값은 서로의 근거가 아니다`() {
        val title = "12월 소비자심리지수 102.0"
        fun uncertain(other: String) = hasUnconfirmedFigure(
            listOf(title), listOf(CitedFact(title, listOf(0, 1))),
            listOf(article("https://a.example/1", title), article("https://b.example/2", other)),
        )
        assertThat(uncertain("12월 소비자심리지수가 102로 집계됐다.")).isFalse()
        assertThat(uncertain("12월 소비자심리지수 103.0")).isTrue()
        assertThat(uncertain("12월 소비자심리지수 102.0포인트 상승")).isTrue()
        assertThat(uncertain("12월 소비자동향지수 102.0")).isTrue()
        assertThat(uncertain("12월 소비자심리지수 약 102.0")).isTrue()
        val level = FigureEvidence(
            listOf(CitedFact(title, listOf(0, 1))),
            listOf(article("https://a.example/1", title), article("https://b.example/2", "12월 지표 발표")),
        )
        assertThat(level.reviewDetails(listOf("제목" to title))).contains("소비자심리지수 102")
        assertThat(headlineHasUnconfirmedFigure("1포인트 상승", "", emptyList(), emptyList())).isTrue()
    }

    @Test
    fun `기사 번호는 그대로 두고 명백한 추적 매개변수만 뺀다`() {
        val first = "https://paper.example/news/articleView.html?idxno=21"
        val second = "https://paper.example/news/articleView.html?idxno=22"
        assertThat(articleIdentity("https://PAPER.example:443/news/articleView.html?UTM_source=test&idxno=21&fbclid=test#photo")).isEqualTo(first)
        assertThat(articleIdentity(second)).isNotEqualTo(first)
        assertThat(articleIdentity("https://paper.example/view?id=%2F42&edition=print")).endsWith("?id=%2F42&edition=print")
        assertThat(
            selectBalancedCoverageArticles(
                listOf(
                    listOf(article(first, "첫 기사"), article(second, "두 번째 기사")),
                    listOf(article("$first&utm_campaign=briefing", "첫 기사의 재유입")),
                ), 4,
            ).map(CollectedArticle::title),
        ).containsExactly("첫 기사", "두 번째 기사")
    }

    @Test
    fun `같은 주소 경로에 있는 다른 사건이 각각 출처를 갖고 남는다`() {
        val samePath = "https://paper.example/news/articleView.html"
        val football = "여자 축구 국가대표 결승 우승"
        val vaccine = "광역시 가금농장 조류인플루엔자 방역"
        val clusters = ArticleClusterer().cluster(
            Category.SOCIETY,
            listOf(
                article("$samePath?idxno=21", football),
                article("$samePath?idxno=22", vaccine),
                article("https://other.example/news?no=31", football),
                article("https://other.example/news?no=32", vaccine),
            ),
        )
        assertThat(clusters.map { cluster -> cluster.articles.map(CollectedArticle::title).toSet() })
            .containsExactlyInAnyOrder(setOf(football), setOf(vaccine))
        assertThat(clusters).allMatch { it.articles.size == 2 }
    }

    @Test
    fun `같은 사건의 공식 원문은 나중 보도에 밀려 요약 입력에서 빠지지 않는다`() {
        val title = "금융위원회 금융권 보안 강화 정책 발표"
        val official = article("https://www.fsc.go.kr/no010101/123", title, at = published.minusHours(5))
        val reporters = (1..7).map { article("https://paper$it.example/news", title) }
        val cluster = ArticleClusterer().cluster(Category.FINANCE, reporters + official).single()
        assertThat(cluster.articles).hasSize(6)
        assertThat(cluster.articles.first()).isEqualTo(official)
    }

    @Test
    fun `쉼표와 한국어 단위를 정규화해 같은 금액을 찾는다`() {
        val outlets = listOf(
            article("https://a.example/a", "과징금 1조 4,000억 원"),
            article("https://b.example/b", "과징금 1400000000000원"),
        )
        val facts = resolveCitedFacts(listOf(AiFact("과징금이 1조4000억 원으로 결정됐다.", listOf("S1", "S2", "S8", "S1"))), 2)
        assertThat(facts.single().sourceIndexes).containsExactly(0, 1)
        assertThat(headlineHasUnconfirmedFigure("과징금 1조4000억원", "", facts, outlets)).isFalse()
    }

    @Test
    fun `본문 인용에 없는 제목 수치를 매체 제목만으로 확인했다고 하지 않는다`() {
        val title = "기준금리 2.75% 동결"
        val sources = listOf(article("https://a.example/a", title), article("https://b.example/b", title))
        val facts = listOf(CitedFact("중앙은행은 기준금리를 동결했다.", listOf(0, 1)))
        assertThat(headlineHasUnconfirmedFigure(title, "", facts, sources)).isTrue()
        assertThat(headlineHasUnconfirmedFigure(title, "", listOf(CitedFact(title, listOf(0, 1))), sources)).isFalse()
    }

    @Test
    fun `복합 단위 금액은 전체 자릿수와 통화가 같아야 하고 개수와 국가 수도 구분한다`() {
        fun uncertain(title: String, other: String) = headlineHasUnconfirmedFigure(
            title, "", listOf(CitedFact(title, listOf(0, 1))),
            listOf(article("https://a.example/a", title), article("https://b.example/b", other)),
        )
        assertThat(uncertain("최대 2천만 원", "최대 2천원")).isTrue()
        assertThat(uncertain("2천백만 원", "2천 원")).isTrue()
        assertThat(uncertain("2천백만 원", "2천1백만 원")).isFalse()
        assertThat(uncertain("2천백만 원", "21,000,000원")).isFalse()
        assertThat(uncertain("2천천만 원", "2천 원")).isTrue()
        assertThat(uncertain("3억 2천만 원", "320,000,000원")).isFalse()
        assertThat(uncertain("약 2.85조 원", "약 2조 8천5백억 원")).isFalse()
        assertThat(uncertain("30억 엔", "30억 원")).isTrue()
        assertThat(uncertain("64개국 참가", "64개 참가")).isTrue()
    }

    @Test
    fun `서로 다른 주장에 나온 같은 숫자를 합쳐 교차 확인하지 않는다`() {
        val applicants = "서울 지원자 100명"
        val seats = "부산 선발 인원 100명"
        val reports = listOf(
            article("https://a.example/a", applicants), article("https://b.example/b", seats),
            article("https://c.example/c", "두 지역에서 모집을 시작했다"),
        )
        val facts = resolveCitedFacts(listOf(AiFact(applicants, listOf("S1", "S3")), AiFact(seats, listOf("S2", "S3"))), 3)
        assertThat(headlineHasUnconfirmedFigure(applicants, "", facts, reports)).isTrue()
        val confirmedSeats = reports.toMutableList().also { it[2] = article("https://c.example/c", seats) }
        // The two independent reports on seats still don't corroborate applicants.
        val ambiguousFacts = listOf(CitedFact(applicants, listOf(0)), CitedFact(seats, listOf(1, 2)))
        assertThat(headlineHasUnconfirmedFigure(applicants, "", ambiguousFacts, confirmedSeats)).isTrue()
    }

    @Test
    fun `최댓값 추정값 확정값을 같은 숫자라는 이유로 혼동하지 않는다`() {
        fun uncertain(headline: String, a: String, b: String, fact: String = headline) =
            headlineHasUnconfirmedFigure(headline, "", listOf(CitedFact(fact, listOf(0, 1))),
                listOf(article("https://a.example/a", a), article("https://b.example/b", b)))
        assertThat(uncertain("100명 지원", "최대 100명 지원", "100명 이하 지원")).isTrue()
        assertThat(uncertain("최대 100명 지원", "최대 100명 지원", "100명 이하 지원")).isFalse()
        assertThat(uncertain("100명 이상 지원", "최소 100명 지원", "100명 초과 지원")).isTrue()
        assertThat(uncertain("100명 미만 지원", "100명 이하 지원", "100명 미만 지원")).isTrue()
        assertThat(uncertain("100명 지원", "100명 지원", "100명 지원", "약 100명 지원")).isTrue()
        assertThat(uncertain("약 100명 지원", "100여 명 지원", "100명가량 지원")).isFalse()
        assertThat(uncertain("약 100명 지원", "최대 약 100명 지원", "약 100명 지원")).isTrue()
        assertThat(uncertain("신청 기간 3개월", "신청 대상 3개", "신청 기간 3개월")).isTrue()
        assertThat(uncertain("계약 100건", "계약 100건", "100건 계약")).isFalse()
    }

    @Test
    fun `임의 정수나 잘못된 표식은 기사 출처 ID로 쓰지 않는다`() {
        val fact = AiFact("인원은 100명이다.", listOf("1", "S+1", "S01", "S0", "S3", "S2", "S2"))
        assertThat(resolveCitedFacts(listOf(fact), 2).single().sourceIndexes).containsExactly(1)
    }

    @Test
    fun `퍼센트포인트와 퍼센트는 다르고 같은 매체 두 링크는 두 근거가 아니다`() {
        val first = article("https://a.example/a", "기준금리 0.25%p 인하")
        val facts = listOf(CitedFact("기준금리가 0.25%포인트 낮아졌다.", listOf(0, 1)))
        assertThat(
            headlineHasUnconfirmedFigure(
                "기준금리 0.25%p 인하", "", facts,
                listOf(first, article("https://b.example/b", "기준금리 0.25% 인하")),
            ),
        ).isTrue()
        assertThat(
            headlineHasUnconfirmedFigure(
                "기준금리 0.25%p 인하", "", facts,
                listOf(first, article("https://m.a.example/b", "기준금리 0.250%p 인하")),
            ),
        ).isTrue()
        assertThat(
            headlineHasUnconfirmedFigure(
                "기준금리 0.25%p 인하", "", facts,
                listOf(first, article("https://b.example/b", "기준금리 0.250%p 인하")),
            ),
        ).isFalse()
        assertThat(headlineHasUnconfirmedFigure("지수 5%대 움직임", "", emptyList(), emptyList())).isFalse()
    }

    @Test
    fun `근거가 덜 확인된 수치는 표시를 낮추되 발행과 실제 원문은 보존한다`() {
        val reports = listOf(
            article("https://a.example/a", "한국은행 기준금리 인하", "조정 폭은 0.25%p다."),
            article("https://b.example/b", "한국은행 기준금리 인하", "인하를 결정했다."),
            article("https://c.example/c", "한국은행 기준금리 인하", "회의 결과를 발표했다."),
        )
        val (result, edition, reviewedCandidates) = generate(reports, summary())
        val story = edition.stories.single()
        assertThat(result.deliveryReady).isTrue()
        assertThat(result.publishedStories).isEqualTo(1)
        assertThat(story.verificationStatus).isEqualTo(VerificationStatus.DEVELOPING)
        assertThat(story.uncertainty).contains("값·단위·범위 표현까지 일치하는지 확인하지 못했어요")
        assertThat(story.sources.map { it.url }).containsExactlyElementsOf(reports.map(CollectedArticle::originalUrl))
        assertThat(story.uncertainty).contains("0.25%p", "본문 1번째 문장")
        assertThat(story.title).isEqualTo("한국은행이 기준금리 인하를 발표했다.")
        assertThat(story.oneLineSummary).doesNotContain("0.25%p")
        assertThat(story.claims.first().sourceIndexes).isEqualTo("0")
        assertThat(story.claims.last().sourceIndexes).isEqualTo("0,1")
        assertThat(result.editorialPassApplied).isTrue()
        assertThat(reviewedCandidates.single().verificationStatus).isEqualTo("DEVELOPING")
        assertThat(reviewedCandidates.single().uncertainty).isEqualTo(story.uncertainty)
        assertThat(reviewedCandidates.single().sourceCount).isEqualTo(3)
        assertThat(reviewedCandidates.single().claims).containsExactlyElementsOf(story.claims.map { it.statement })
        assertThat(readEditionOperations(edition.operationsMetrics)?.qualitySignals?.headlineFiguresNeedingReview).isEqualTo(1)
    }

    @Test
    fun `목록의 세 번째 매체나 인용되지 않은 1차 자료는 검증 점수를 높이지 않는다`() {
        val articles = reports() + article("https://www.fsc.go.kr/no010101/123", "한국은행 기준금리 인하", "조정 폭은 0.25%p다.")
        // The clusterer puts the official release first. Cite only the two news reports.
        val input = summary()
        val (_, edition, candidates) = generate(articles, input.copy(
            keyFacts = input.keyFacts.map { it.copy(sourceIds = listOf("S2", "S3")) },
        ))
        val story = edition.stories.single()
        assertThat(story.sources).hasSize(3)
        assertThat(story.sources.first().primarySource).isTrue()
        assertThat(story.claims.map { it.sourceIndexes }).containsExactly("1,2", "1,2")
        assertThat(story.qualityScore).isEqualTo(60)
        assertThat(story.verificationStatus).isEqualTo(VerificationStatus.DEVELOPING)
        assertThat(story.uncertainty).isNull()
        assertThat(candidates.single().qualityScore).isEqualTo(60)
        assertThat(candidates.single().sourceCount).isEqualTo(3)
        assertThat(generate(articles, input).second.stories.single().qualityScore).isEqualTo(80)
    }

    @Test
    fun `같은 주장을 공백이나 마침표만 바꿔 반복하면 두 가지 핵심 사실이 되지 않는다`() {
        val first = summary().keyFacts.first()
        val duplicate = first.copy(statement = " 조정 폭은   0.25%p였다 ")
        val (result, edition) = generate(reports(), summary().copy(keyFacts = listOf(first, duplicate)))
        assertThat(result.publishedStories).isZero()
        assertThat(result.generationWarnings.joinToString()).contains("검증된 핵심 사실 부족")
        assertThat(edition.stories).isEmpty()
        val (_, valid) = generate(reports(), summary().copy(keyFacts = summary().keyFacts + duplicate))
        assertThat(valid.stories.single().claims.map { it.statement }).containsExactlyElementsOf(summary().keyFacts.map { it.statement })
    }

    @Test
    fun `추천 결과와 무관하게 사건의 근거가 두 가지 미만이면 편집과 발행에 넘기지 않는다`() {
        val original = summary()
        for (input in listOf(
            original.copy(keyFacts = emptyList(), recommendedForMorningBriefing = false),
            original.copy(keyFacts = original.keyFacts.take(1)),
            original.copy(keyFacts = original.keyFacts + original.keyFacts.first().copy(sourceIds = listOf("S2"))),
        )) {
            val (result, edition, review) = generate(reports(), input)
            assertThat(result.publishedStories).isZero()
            assertThat(edition.stories).isEmpty()
            assertThat(review).isEmpty()
        }
    }

    @Test
    fun `수치 경고를 덧붙일 때 긴 문장의 소수점에서 잘라 의미를 바꾸지 않는다`() {
        val first = "지역별 시행 시점은 미정이다."
        val longNote = "$first 조정 폭이 0.25%p라는 " + "설명은 ".repeat(150) + "확인되지 않았다."
        val caution = evidenceCaution(longNote, figureNeedsReview = true)
        assertThat(caution).startsWith(first).doesNotContain("조정 폭이").contains("값·단위·범위")
        assertThat(evidenceCaution(caution, figureNeedsReview = true)).isEqualTo(caution)
        assertThat(evidenceCaution("가".repeat(600), figureNeedsReview = false)).isEqualTo("가".repeat(600))
    }

    @Test
    fun `상세 요약이나 인용에만 있는 미대조 수치도 알리되 제목 지표에 섞지 않는다`() {
        val additional = "회의에는 23명이 참석했다."
        val base = summary()
        val cautious = "다음 회의 일정은 미정이다. " + "가".repeat(600 - "다음 회의 일정은 미정이다. ".length)
        for (input in listOf(
            base.copy(summary = "${base.summary} $additional"),
            base.copy(keyFacts = base.keyFacts + AiFact(additional, listOf("S1", "S2"))),
        )) {
            val (result, edition, candidates) = generate(reports(), input.copy(uncertainty = cautious))
            assertThat(result.deliveryReady).isTrue()
            val story = edition.stories.single()
            assertThat(story.uncertainty).contains("다음 회의 일정은 미정이다.", "값·단위·범위").hasSizeLessThanOrEqualTo(600)
            assertThat(candidates.single().uncertainty).isEqualTo(story.uncertainty)
            assertThat(readEditionOperations(edition.operationsMetrics)?.qualitySignals?.headlineFiguresNeedingReview).isZero()
        }
    }

    private fun reports() = listOf("a", "b").map { key ->
        article("https://$key.example/news", "한국은행 기준금리 인하", "조정 폭은 0.25%p다.")
    }

    private fun summary() = AiSummary(
        title = "한국은행 기준금리 0.25%p 인하",
        oneLineSummary = "한국은행이 기준금리를 0.25%p 내렸다.",
        summary = "기준금리 인하가 발표됐다. 조정 폭은 0.25%p로 제시됐다.",
        whyItMatters = "대출 금리 변화에 관심이 있는 독자가 확인할 만하다.",
        whatToWatch = "",
        keyFacts = listOf(
            AiFact("조정 폭은 0.25%p였다.", listOf("S1", "S2")),
            AiFact("한국은행이 기준금리 인하를 발표했다.", listOf("S1", "S2")),
        ),
        uncertainty = null,
        sourcesConflict = false,
        importanceScore = 95,
        recommendedForMorningBriefing = true,
        importanceReason = "검증용 핵심 소식",
        backgroundContext = "",
        plainExplanation = "",
    )

    private fun generate(reports: List<CollectedArticle>, input: AiSummary): Triple<GenerationResult, BriefingEdition, List<EditorialCandidate>> {
        val date = LocalDate.of(2026, 11, 6)
        val edition = BriefingEdition(date, "")
        val repository = mock(BriefingEditionRepository::class.java)
        `when`(repository.findByBriefingDate(date)).thenReturn(edition)
        val provider = object : NewsProvider {
            override fun search(query: String, display: Int, start: Int) =
                if (query == "한국은행 금리" && start == 1) reports else emptyList()
        }
        val summarizer = object : AiSummarizer {
            override fun summarize(articles: List<CollectedArticle>) = input
        }
        var reviewedCandidates = emptyList<EditorialCandidate>()
        val reviewer = object : AiEditorialReviewer {
            override val modelName = "offline-test-editor"
            override fun review(candidates: List<EditorialCandidate>, headlineLimit: Int): EditorialReview {
                reviewedCandidates = candidates
                return EditorialReview(candidates.take(headlineLimit).map(EditorialCandidate::ref), "검증용 순서")
            }
        }
        val result = NewsBriefingGenerator(
            listOf(provider), summarizer, reviewer, ArticleClusterer(), QualityGate(),
            BriefingCoveragePolicy(10, 5, "SPORTS,ESPORTS"), repository,
        ).generate(date, force = true)
        return Triple(result, edition, reviewedCandidates)
    }

    private fun article(url: String, title: String, description: String = title, at: OffsetDateTime = published) =
        CollectedArticle(title, description, url, at, "검증용 출처", editorialPriority = 70)
}
