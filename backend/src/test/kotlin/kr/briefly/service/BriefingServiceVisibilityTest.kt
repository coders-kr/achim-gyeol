package kr.briefly.service

import kr.briefly.domain.*
import kr.briefly.repository.BriefingEditionRepository
import kr.briefly.repository.NewsStoryRepository
import kr.briefly.repository.StoryCorrectionRepository
import kr.briefly.repository.StoryFeedbackRepository
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.verify
import org.mockito.Mockito.`when`
import org.springframework.data.domain.PageRequest
import java.time.LocalDate
import java.time.ZoneId
import java.time.OffsetDateTime

class BriefingServiceVisibilityTest {
    private val today = LocalDate.now(ZoneId.of("Asia/Seoul"))
    private val ready = setOf(EditorialState.AUTO_APPROVED, EditorialState.APPROVED, EditorialState.PUBLISHED)
    private val editionRepository = mock(BriefingEditionRepository::class.java)
    private val storyRepository = mock(NewsStoryRepository::class.java)
    private val feedbackRepository = mock(StoryFeedbackRepository::class.java)
    private val correctionRepository = mock(StoryCorrectionRepository::class.java)
    private val service = BriefingService(editionRepository, storyRepository, feedbackRepository, correctionRepository, BriefingCoveragePolicy(1, 1))

    @Test
    fun `검수 중인 최신판 대신 가장 최근 발행본을 공개한다`() {
        val published = edition(LocalDate.of(2026, 8, 12), EditorialState.AUTO_APPROVED, 12)
        `when`(editionRepository.findReadable(today, true, ready, PageRequest.of(0, 1))).thenReturn(listOf(published))
        `when`(correctionRepository.findAllByStoryIdInOrderByCreatedAtDesc(setOf(120L))).thenReturn(emptyList())

        val result = service.latest()

        assertThat(result.id).isEqualTo(12L)
        assertThat(result.briefingDate).isEqualTo(LocalDate.of(2026, 8, 12))
        assertThat(result.productionReady).isTrue()
    }

    @Test
    fun `검수 중인 날짜는 공개 주소로 조회할 수 없다`() {
        val date = LocalDate.of(2026, 8, 13)
        `when`(editionRepository.findByBriefingDate(date)).thenReturn(edition(date, EditorialState.REVIEW, 13))

        assertThatThrownBy { service.byDate(date) }
            .isInstanceOf(IllegalStateException::class.java)
            .hasMessageContaining("발행된 브리핑")
    }

    @Test
    fun `두 건 한 분야인 브리핑도 공개하고 발송 준비로 표시한다`() {
        val date = LocalDate.of(2026, 8, 13)
        val thinEdition = edition(date, EditorialState.AUTO_APPROVED, 13)
        thinEdition.addStory(story(Category.TECH, 131))
        `when`(editionRepository.findReadable(today, true, ready, PageRequest.of(0, 1))).thenReturn(listOf(thinEdition))
        `when`(correctionRepository.findAllByStoryIdInOrderByCreatedAtDesc(setOf(130L, 131L))).thenReturn(emptyList())
        val strictService = BriefingService(
            editionRepository, storyRepository, feedbackRepository, correctionRepository,
            BriefingCoveragePolicy(minimumStories = 8, minimumCategories = 5, requiredCategories = "SPORTS,ESPORTS"),
        )

        val result = strictService.latest()

        assertThat(result.stories).hasSize(2)
        assertThat(result.productionReady).isTrue()
    }

    @Test
    fun `근거가 없어 생략한 설명은 날짜별 응답에서 되채우지 않고 과거 필드 누락은 호환한다`() {
        val date = LocalDate.of(2026, 11, 6)
        val issue = edition(date, EditorialState.AUTO_APPROVED, 21)
        val omitted = issue.stories.single().apply {
            backgroundContext = ""
            plainExplanation = ""
        }
        val legacy = story(Category.TECH, 211).apply {
            backgroundContext = null
            plainExplanation = null
            oneLineSummary = "기존 기사에 저장된 핵심이다."
        }
        issue.addStory(legacy)
        `when`(editionRepository.findByBriefingDate(date)).thenReturn(issue)

        val stories = service.byDate(date).stories.associateBy { it.id }

        assertThat(stories.getValue(omitted.id!!).backgroundContext).isEmpty()
        assertThat(stories.getValue(omitted.id!!).plainExplanation).isEmpty()
        assertThat(stories.getValue(omitted.id!!).summary).isEqualTo(omitted.summary)
        assertThat(stories.getValue(legacy.id!!).backgroundContext).isEqualTo(legacy.oneLineSummary)
        assertThat(stories.getValue(legacy.id!!).plainExplanation).isEqualTo(legacy.summary)
    }

    @Test
    fun `15건을 넘는 발행본도 모두 공개하고 정정은 한 번에 조회한다`() {
        val date = LocalDate.of(2026, 11, 6)
        val expanded = edition(date, EditorialState.AUTO_APPROVED, 21)
        (211L..230L).forEach { id -> expanded.addStory(story(Category.ECONOMY, id)) }
        expanded.stories.last().addSource(NewsSource("동일 매체", "https://m.b.example/second", OffsetDateTime.now()))
        val storyIds = (210L..230L).toSet()
        `when`(editionRepository.findByBriefingDate(date)).thenReturn(expanded)
        `when`(correctionRepository.findAllByStoryIdInOrderByCreatedAtDesc(storyIds))
            .thenReturn(listOf(StoryCorrection(230, "이전", "이후", "기사 정정", "TEST")))

        val result = service.byDate(date)

        assertThat(result.stories.map(StoryResponse::id)).containsExactlyElementsOf(storyIds)
        assertThat(result.stories.last().sourceCount).isEqualTo(2)
        assertThat(result.stories.last().corrections.map(CorrectionResponse::reason)).containsExactly("기사 정정")
        assertThat(result.stories.first().corrections).isEmpty()
        verify(correctionRepository).findAllByStoryIdInOrderByCreatedAtDesc(storyIds)
    }

    @Test
    fun `검증 카드가 없는 날도 안내판을 공개하고 발송 준비로 표시한다`() {
        val date = LocalDate.of(2026, 8, 13)
        val emptyEdition = BriefingEdition(
            briefingDate = date,
            lead = "자동 검증을 통과한 카드가 아직 없습니다.",
            pipelineGenerated = true,
            editorialState = EditorialState.AUTO_APPROVED,
            id = 14,
        )
        `when`(editionRepository.findReadable(today, true, ready, PageRequest.of(0, 1))).thenReturn(listOf(emptyEdition))

        val result = service.latest()

        assertThat(result.stories).isEmpty()
        assertThat(result.productionReady).isTrue()
    }

    @Test
    fun `자동 발행본의 안내는 기사별 상태와 일치하고 아카이브 원문을 덮어쓰지 않는다`() {
        val date = LocalDate.of(2020, 12, 1)
        val value = edition(date, EditorialState.AUTO_APPROVED, 31)
        val historical = "11월 30일 보도 중 3개 분야 핵심 3건을 서로 다른 출처로 교차 확인했습니다."
        value.lead = historical
        value.addStory(story(Category.TECH, 311).apply { verificationStatus = VerificationStatus.DEVELOPING })
        value.addStory(story(Category.ECONOMY, 312).apply { verificationStatus = VerificationStatus.CONFLICTING })
        `when`(editionRepository.findByBriefingDate(date)).thenReturn(value)
        `when`(editionRepository.findReadable(today, true, ready, PageRequest.of(0, 1))).thenReturn(listOf(value))
        val cursor = date.plusDays(1)
        val publicStates = setOf(EditorialState.AUTO_APPROVED, EditorialState.APPROVED, EditorialState.PUBLISHED)
        `when`(editionRepository.findArchiveBefore(cursor, publicStates, PageRequest.of(0, 30))).thenReturn(listOf(value))
        val dated = service.byDate(date)
        assertThat(dated.lead).contains("11월 30일", "3개 분야", "3건", "출처 간 내용이 다른 기사 1건", "추가 확인 중인 기사 1건")
            .doesNotContain("교차 확인했습니다", "출처가 한 곳")
        assertThat(service.archive(cursor).single().lead).isEqualTo(dated.lead)
        assertThat(value.lead).isEqualTo(historical)
        value.lead = editionCoverageLead(date.minusDays(1), value.stories)
        value.stories.last().verificationStatus = VerificationStatus.SINGLE_SOURCE
        assertThat(service.latest().lead).contains("출처가 한 곳인 기사 1건").doesNotContain("출처 간 내용이 다른")
        value.stories.forEach { it.verificationStatus = VerificationStatus.VERIFIED }
        assertThat(service.latest().lead).isEqualTo(value.lead)
        value.lead = "편집자 안내: 여러 지역의 발표를 비교했습니다."
        assertThat(service.archive(cursor).single().lead).isEqualTo(value.lead)
    }

    @Test
    fun `미확인 제목과 독립 근거 없는 문장은 핵심과 알림에서 빠지고 추가 보도는 근거로 승격하지 않는다`() {
        val date = LocalDate.of(2026, 12, 25)
        val issue = edition(date, EditorialState.PUBLISHED, 41)
        val cautious = issue.stories.single().apply {
            title = "조정 폭 0.25%p"
            verificationStatus = VerificationStatus.DEVELOPING
            uncertainty = FIGURE_CAUTION
            claims.single().statement = "조정 폭은 0.25%p다."
            addClaim(NewsClaim("이번 회의에서 조정을 결정했다.", "0,1", 2))
        }
        val missing = story(Category.TECH, 411).apply {
            title = "근거 없음"
            claims.single().sourceIndexes = "2,3"
        }
        issue.addStory(missing)
        for (i in 412L..415L) issue.addStory(story(Category.TECH, i).apply { title = "검증된 기사 $i" })
        issue.stories.last().addSource(NewsSource("별도 보도", "https://c.example/news", OffsetDateTime.now()))
        issue.readMinutes = 0
        `when`(editionRepository.findByBriefingDate(date)).thenReturn(issue)

        val result = service.byDate(date)
        assertThat(result.coreStoryIds).containsExactly(412L, 413L, 414L)
        assertThat(result.stories.take(3).map { it.id }).isEqualTo(result.coreStoryIds)
        val first = result.stories.single { it.id == cautious.id }
        assertThat(first.title).isEqualTo("이번 회의에서 조정을 결정했다.")
        assertThat(first.uncertainty).contains("0.25%p", "개별 기록")
        assertThat(first.claims.first().sources).isEmpty()
        assertThat(first.claims.last().sources).hasSize(2)
        assertThat(result.stories.single { it.id == missing.id }.evidenceAvailable).isFalse()
        val additional = result.stories.single { it.id == 415L }
        assertThat(additional.sources).hasSize(3)
        assertThat(additional.claims.single().sources).hasSize(2)
        assertThat(result.notification().body).isEqualTo("검증된 기사 412")
        assertThat(result.notification().title).contains("12월 25일 발행").doesNotContain("어제", "오늘", "0분")
    }

    @Test
    fun `구판 수치가 모호할 때 별도의 근거가 함께 언급한 주체와 주제를 읽되 알림에 넣지 않는다`() {
        val date = LocalDate.of(2026, 12, 25)
        val issue = edition(date, EditorialState.APPROVED, 50)
        val truce = issue.stories.single().apply {
            title = "러시아·우크라이나, 48시간 성탄 휴전 돌입"
            verificationStatus = VerificationStatus.DEVELOPING
            uncertainty = FIGURE_CAUTION
            claims.single().statement = "러시아와 우크라이나가 24일 48시간의 성탄 휴전에 들어갔다."
            addClaim(NewsClaim("양측은 휴전 직전까지 서로 공격을 주고받았다.", "0,1", 2))
            imageUrl = "https://publisher.example/og_logo.jpg"
            imagePublisher = "기관"
        }
        issue.addStory(story(Category.POLICY, 501).apply {
            title = "국회, 기촉법 처리 뒤 일몰법 8건 처리 못 해"
            verificationStatus = VerificationStatus.DEVELOPING
            uncertainty = FIGURE_CAUTION
            claims.single().statement = "국회가 일몰법안 8건을 처리하지 못해 연내 처리가 불투명해졌다."
            imageUrl = "https://publisher.example/2026/article.jpg"
            imagePublisher = "보도 매체"
        })
        `when`(editionRepository.findByBriefingDate(date)).thenReturn(issue)

        val result = service.byDate(date)
        val first = result.stories.first()
        assertThat(first.title).isEqualTo("러시아·우크라이나 성탄 휴전 관련 보도 · 기간 확인 중")
        assertThat(first.oneLineSummary).doesNotContain("48시간")
        assertThat(first.imageUrl).isNull()
        assertThat(first.imagePublisher).isNull()
        assertThat(first.uncertainty).contains("48시간", "개별 기록")
        val last = result.stories.last()
        assertThat(last.title).isEqualTo("국회 일몰법 처리 여부 · 건수 확인 중")
        assertThat(last.imageUrl).isEqualTo("https://publisher.example/2026/article.jpg")
        assertThat(last.imagePublisher).isEqualTo("보도 매체")
        assertThat(result.coreStoryIds).isEmpty()
        assertThat(result.notification().body).doesNotContain("러시아", "48시간", "국회", "8건")
        assertThat(truce.title).contains("48시간")
        val election = story(Category.POLICY, 502).apply {
            uncertainty = FIGURE_CAUTION
            backgroundContext = "6·3 지방선거"
        }
        assertThat(election.readerUncertainty()).contains("‘6·3’").doesNotContain("‘6’, ‘3’")
        truce.claims.first().sourceIndexes = "0"
        assertThat(truce.publicTitle()).isEqualTo("수치를 추가로 확인하는 기사")
    }

    @Test
    fun `정정 후 이전 문장과 근거를 최신 본문으로 오해할 수 없게 구분한다`() {
        val date = LocalDate.of(2026, 12, 25)
        val issue = edition(date, EditorialState.APPROVED, 31)
        val value = issue.stories.single()
        value.summary = "정정한 문장입니다."
        `when`(editionRepository.findByBriefingDate(date)).thenReturn(issue)
        `when`(correctionRepository.findAllByStoryIdInOrderByCreatedAtDesc(setOf(310L))).thenReturn(
            listOf(StoryCorrection(310, "이전 문장입니다.", value.summary, "표현 정정", "TEST",
                OffsetDateTime.parse("2026-12-24T16:00:00Z"))),
        )
        val result = service.byDate(date)
        val item = result.stories.single()
        assertThat(item.claims).isEmpty()
        assertThat(item.oneLineSummary).isEqualTo(value.summary)
        assertThat(item.corrections.single().changes).containsExactly("정정 전 · 이전 문장입니다.", "정정 후 · 정정한 문장입니다.")
        assertThat(item.corrections.single().correctedAt).startsWith("2026-12-25T01:00").endsWith("+09:00")
        assertThat(result.notification().body).doesNotContain("이전 문장", value.title)
    }

    private fun edition(date: LocalDate, state: EditorialState, id: Long): BriefingEdition {
        val edition = BriefingEdition(
            briefingDate = date,
            lead = "검증된 브리핑",
            pipelineGenerated = true,
            editorialState = state,
            id = id,
        )
        edition.addStory(story(Category.SOCIETY, id * 10))
        return edition
    }

    private fun story(category: Category, id: Long): NewsStory {
        val story = NewsStory(
            category = category,
            title = "검증된 뉴스",
            summary = "서로 다른 출처에서 확인한 사실입니다.",
            oneLineSummary = "확인된 한 줄 결론입니다.",
            whyItMatters = "독자가 알아야 할 이유입니다.",
            verificationStatus = VerificationStatus.VERIFIED,
            qualityScore = 90,
            displayOrder = 1,
            id = id,
        )
        story.addSource(NewsSource("출처 A", "https://a.example/news", OffsetDateTime.now()))
        story.addSource(NewsSource("출처 B", "https://b.example/news", OffsetDateTime.now()))
        story.addClaim(NewsClaim("두 출처에서 확인한 핵심입니다.", "0,1", 1))
        return story
    }
}
