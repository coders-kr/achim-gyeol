package kr.briefly

import jakarta.persistence.EntityManager
import java.nio.charset.StandardCharsets
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import kr.briefly.domain.BriefingEdition
import kr.briefly.domain.Category
import kr.briefly.domain.EditorialState
import kr.briefly.domain.NewsClaim
import kr.briefly.domain.NewsSource
import kr.briefly.domain.NewsStory
import kr.briefly.domain.StoryCorrection
import kr.briefly.domain.VerificationStatus
import kr.briefly.service.BriefingCoveragePolicy
import kr.briefly.service.BriefingService
import kr.briefly.service.FIGURE_CAUTION
import kr.briefly.service.replaceStories
import kr.briefly.web.ApiExceptionHandler
import kr.briefly.web.ArticleHeadController
import kr.briefly.web.BriefingController
import kr.briefly.web.RequesterIdentity
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.autoconfigure.EnableAutoConfiguration
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Configuration
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import org.springframework.transaction.annotation.Transactional
import org.springframework.transaction.support.TransactionTemplate
import org.springframework.web.context.WebApplicationContext
import tools.jackson.module.kotlin.jacksonObjectMapper

// Only load the reader API, database and MVC. No scheduled jobs, generation or push.
@SpringBootTest(
    classes = [ArchiveLookupTest.ArchiveConfig::class],
    properties = [
        "spring.datasource.url=jdbc:h2:mem:archive;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa", "spring.datasource.password=",
    ],
)
class ArchiveLookupTest @Autowired constructor(
    context: WebApplicationContext,
    private val em: EntityManager,
    private val tx: TransactionTemplate,
) {
    @Configuration(proxyBeanMethods = false)
    @EnableAutoConfiguration
    @Import(
        BriefingService::class, BriefingCoveragePolicy::class, BriefingController::class,
        ArticleHeadController::class, RequesterIdentity::class, ApiExceptionHandler::class,
    )
    class ArchiveConfig

    private val mvc = MockMvcBuilders.webAppContextSetup(context).build()

    @Test
    @Transactional
    fun `공개판을 먼저 고르고 새 발행본이 끼어도 다음 쪽에서 중복되거나 빠지지 않는다`() {
        val start = LocalDate.of(2020, 1, 1)
        repeat(31) { addEdition(start.plusDays(it.toLong())) }
        repeat(30) { addEdition(start.plusDays(31L + it), EditorialState.HELD) }
        addEdition(start.plusDays(61), EditorialState.REVIEW)
        addEdition(start.plusDays(62), generated = false)
        addEdition(start.plusDays(63), empty = true)
        addEdition(start.plusDays(64), state = null)
        addEdition(start.plusDays(65), EditorialState.APPROVED)
        em.flush()
        em.clear()

        mvc.perform(get("/api/briefings"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.length()").value(30))
            .andExpect(jsonPath("$[0].briefingDate").value(start.plusDays(65).toString()))
            .andExpect(jsonPath("$[1].briefingDate").value(start.plusDays(64).toString()))
            .andExpect(jsonPath("$[2].briefingDate").value("2020-01-31"))
            .andExpect(jsonPath("$[29].briefingDate").value("2020-01-04"))

        addEdition(start.plusDays(66), EditorialState.PUBLISHED)
        em.flush()
        em.clear()
        mvc.perform(get("/api/briefings?beforeDate=2020-01-04&limit=2"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.length()").value(2))
            .andExpect(jsonPath("$[0].briefingDate").value("2020-01-03"))
            .andExpect(jsonPath("$[1].briefingDate").value("2020-01-02"))
        mvc.perform(get("/api/briefings?beforeDate=2020-01-02"))
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].headlines[0]").value("뉴스 2020-01-01"))
        mvc.perform(get("/api/briefings/2020-01-01"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.stories[0].title").value("뉴스 2020-01-01"))
        mvc.perform(get("/api/briefings?beforeDate=2020-01-01"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.length()").value(0))
    }

    @Test
    fun `별도 읽기 트랜잭션에서 이전 발행본이 없으면 빈 목록을 반환한다`() {
        mvc.perform(get("/api/briefings?beforeDate=2020-01-01&limit=1"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.length()").value(0))
    }

    @Test
    fun `잘못된 커서와 범위 밖의 크기를 거절한다`() {
        for (query in listOf("limit=0", "limit=31", "beforeDate=2020-02-30")) {
            mvc.perform(get("/api/briefings?$query")).andExpect(status().isBadRequest)
        }
    }

    @Test
    @Transactional
    fun `공개판 1건 이후 검토판 31건과 미래판이 있어도 공개판을 데모보다 먼저 찾는다`() {
        val published = LocalDate.of(2024, 12, 31)
        addEdition(published, state = null)
        repeat(31) { addEdition(published.plusDays(it + 1L), EditorialState.REVIEW) }
        addEdition(published.plusDays(32), generated = false)
        val tomorrow = LocalDate.now(ZoneId.of("Asia/Seoul")).plusDays(1)
        addEdition(tomorrow, EditorialState.APPROVED)
        em.flush()
        em.clear()

        mvc.perform(get("/api/briefings/today"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.briefingDate").value("2024-12-31"))
            .andExpect(jsonPath("$.coverageDate").value("2024-12-30"))
        mvc.perform(get("/api/briefings/$tomorrow")).andExpect(status().isNotFound)
    }

    @Test
    @Transactional
    fun `발행이 늦어져 빈 안내판만 있으면 홈에서 직전 공개판을 읽고 지정일은 빈 상태를 지킨다`() {
        val date = LocalDate.of(2026, 12, 23)
        addEdition(date, empty = true)
        addEdition(date.minusDays(1), state = EditorialState.HELD)
        addEdition(date.minusDays(2))
        em.flush()
        em.clear()
        mvc.perform(get("/api/briefings/today"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.briefingDate").value("2026-12-21"))
            .andExpect(jsonPath("$.coverageDate").value("2026-12-20"))
            .andExpect(jsonPath("$.stories.length()").value(1))
        mvc.perform(get("/api/briefings/$date"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.briefingDate").value(date.toString()))
            .andExpect(jsonPath("$.stories.length()").value(0))
    }

    @Test
    @Transactional
    fun `12월 25일 당일 검색과 전체 제목 검색 모두 여섯 번째 한미 정상회담 기사 1건을 찾는다`() {
        val date = LocalDate.of(2026, 12, 25)
        val issue = addEdition(date)
        repeat(4) { issue.addStory(sample("미리보기 ${it + 2}", it + 2)) }
        val title = "이 대통령, 대미 현안 회의서 한미 정상회담 후속 대응 논의"
        val target = sample(title, 6)
        issue.addStory(target)
        issue.addStory(sample(title, 7).apply { editorialState = EditorialState.HELD })
        addEdition(date.minusDays(1), EditorialState.HELD).addStory(sample(title, 2))
        addEdition(date.minusDays(2), generated = false).addStory(sample(title, 2))
        em.flush()
        em.clear()

        val today = mvc.perform(get("/api/briefings/$date"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.stories.length()").value(6))
            .andExpect(jsonPath("$.stories[5].id").value(target.id!!.toInt()))
            .andReturn().response.contentAsByteArray
        val titles = jacksonObjectMapper().readTree(today).path("stories").values().map { it.path("title").asText() }
        assertThat(titles.count { "한미 정상회담" in it }).isEqualTo(1)
        mvc.perform(get("/api/briefings")).andExpect(status().isOk)
            .andExpect(jsonPath("$[0].headlines.length()").value(5))
            .andExpect(jsonPath("$[0].headlineIds.length()").value(5))
            .andExpect(jsonPath("$[0].storyCount").value(6))
        for (term in listOf("한미 정상회담", "한미정상회담")) {
            mvc.perform(get("/api/briefings/search").param("q", term))
                .andExpect(status().isOk)
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.items[0].id").value(target.id!!.toInt()))
                .andExpect(jsonPath("$.items[0].briefingDate").value(date.toString()))
                .andExpect(jsonPath("$.items[0].title").value(title))
                .andExpect(jsonPath("$.nextCursor").doesNotExist())
        }
        mvc.perform(get("/api/briefings/search").param("date", date.toString()))
            .andExpect(jsonPath("$.items.length()").value(6))
        mvc.perform(get("/api/briefings/search").param("category", "사회").param("q", "정상회담"))
            .andExpect(jsonPath("$.items.length()").value(0))
    }

    @Test
    @Transactional
    fun `구판의 대체 제목을 통째로 찾아도 숨긴 수치와 다른 후보는 결과와 다음 쪽에 끼지 않는다`() {
        val date = LocalDate.of(2026, 12, 25)
        val issue = addEdition(date, empty = true)
        fun indexStory(order: Int) = sample("12월 소비자심리지수 102.0…8개월 만에 최저", order).apply {
            category = Category.FINANCE
            uncertainty = FIGURE_CAUTION
            verificationStatus = VerificationStatus.DEVELOPING
            addSource(NewsSource("첫 매체", "https://a.example/story", OffsetDateTime.now()))
            addSource(NewsSource("둘째 매체", "https://b.example/story", OffsetDateTime.now()))
            addClaim(NewsClaim("12월 소비자심리지수가 102.0으로 8개월 만에 최저를 기록했다.", "0,1", 1))
        }
        val first = indexStory(1)
        issue.addStory(first)
        repeat(31) { index ->
            issue.addStory(sample("이전 기사 $index", index + 2).apply {
                uncertainty = FIGURE_CAUTION
                verificationStatus = VerificationStatus.DEVELOPING
            })
        }
        val last = indexStory(33)
        issue.addStory(last)
        em.flush()
        em.clear()
        val heading = "소비자심리지수 관련 보도 · 수치 확인 중"
        mvc.perform(get("/api/briefings/$date"))
            .andExpect(jsonPath("$.coreStoryIds.length()").value(0))
            .andExpect(jsonPath("$.stories[0].title").value(heading))
            .andExpect(jsonPath("$.stories[0].sources.length()").value(2))
            .andExpect(jsonPath("$.stories[0].claims[0].sources.length()").value(0))
        mvc.perform(get("/api/briefings"))
            .andExpect(jsonPath("$[0].headlines[0]").value(heading))
            .andExpect(jsonPath("$[0].headlineIds[0]").value(first.id!!.toInt()))
        val url = "/api/briefings/search"
        mvc.perform(get(url).param("q", "102.0")).andExpect(jsonPath("$.items.length()").value(0))
        mvc.perform(get(url).param("q", "소비자심리지수").param("category", "금융"))
            .andExpect(jsonPath("$.items.length()").value(2))
        val page = mvc.perform(get(url).param("q", heading).param("limit", "1"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.items[0].id").value(last.id!!.toInt()))
            .andExpect(jsonPath("$.items[0].title").value(heading))
            .andReturn().response.contentAsByteArray
        val next = jacksonObjectMapper().readTree(page).path("nextCursor").asText()
        mvc.perform(get(url).param("q", heading).param("limit", "1").param("cursor", next))
            .andExpect(jsonPath("$.items.length()").value(1))
            .andExpect(jsonPath("$.items[0].id").value(first.id!!.toInt()))
            .andExpect(jsonPath("$.nextCursor").doesNotExist())
    }

    @Test
    @Transactional
    fun `공개 기사와 일치하는 날짜에서만 공유 미리보기에 실제 제목을 쓴다`() {
        val date = LocalDate.of(2026, 12, 25)
        val issue = addEdition(date, empty = true)
        val target = sample("이 대통령, 대미 현안 회의서 한미 정상회담 후속 대응 논의", 1)
        val hidden = sample("검토용 비공개", 2).apply { editorialState = EditorialState.REVIEW }
        val checking = sample("기간 확인 중", 3).apply {
            verificationStatus = VerificationStatus.DEVELOPING
            summary = "원문 간 대조 전인 48시간"
        }
        issue.addStory(target)
        issue.addStory(hidden)
        issue.addStory(checking)
        val other = addEdition(date.minusDays(1))
        val held = addEdition(date.minusDays(2), EditorialState.HELD)
        em.flush()
        val otherId = other.stories.single().id
        val heldId = held.stories.single().id
        em.clear()

        fun preview(day: LocalDate, id: Long?) = get("/api/briefings/preview-head")
            .param("date", day.toString()).param("story", id.toString()).param("reader", "briefing")
        val result = mvc.perform(preview(date, target.id)).andExpect(status().isOk).andReturn().response
        assertThat(result.contentType).startsWith("text/html")
        assertThat(result.getContentAsString(StandardCharsets.UTF_8)).contains(target.title).doesNotContain(hidden.title)
        val caution = mvc.perform(preview(date, checking.id)).andExpect(status().isOk).andReturn().response
        assertThat(caution.getContentAsString(StandardCharsets.UTF_8))
            .contains(checking.title, "확인이 필요한 내용").doesNotContain("48시간")
        for ((day, id) in listOf(date to hidden.id, date to otherId, date.minusDays(2) to heldId)) {
            val empty = mvc.perform(preview(day, id)).andExpect(status().isNoContent).andReturn().response
            assertThat(empty.contentAsByteArray).isEmpty()
        }
    }

    @Test
    @Transactional
    fun `같은 날과 이전 발행판을 넘는 검색에서 와일드카드와 신규판이 결과를 바꾸지 않는다`() {
        val date = LocalDate.of(2024, 1, 2)
        val old = addEdition(date.minusDays(1)).apply { addStory(sample("금리 5%", 2)) }
        val issue = addEdition(date)
        issue.addStory(sample("금리 6%", 2))
        issue.addStory(sample("금리 7%", 3))
        repeat(32) { addEdition(date.plusDays(it + 1L)) }
        em.flush()
        val url = "/api/briefings/search"
        val body = mvc.perform(get(url).param("q", "%").param("limit", "1"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.items.length()").value(1))
            .andExpect(jsonPath("$.items[0].title").value("금리 7%"))
            .andReturn().response.contentAsByteArray
        val next = jacksonObjectMapper().readTree(body).path("nextCursor").asText()
        addEdition(date.plusDays(33)).addStory(sample("금리 8%", 2))
        em.flush()
        em.clear()
        mvc.perform(get(url).param("q", "%").param("cursor", next).param("category", "국제"))
            .andExpect(jsonPath("$.items.length()").value(2))
            .andExpect(jsonPath("$.items[0].title").value("금리 6%"))
            .andExpect(jsonPath("$.items[1].id").value(old.stories.last().id!!.toInt()))
            .andExpect(jsonPath("$.nextCursor").doesNotExist())
        mvc.perform(get(url).param("q", "_")).andExpect(jsonPath("$.items.length()").value(0))
        for (query in listOf("q=", "q=x&limit=0", "q=x&limit=31", "q=x&cursor=bad", "q=x&cursor=2020-02-30:10", "category=bad", "q=" + "a".repeat(301))) {
            mvc.perform(get("$url?$query")).andExpect(status().isBadRequest)
        }
    }

    @Test
    fun `지난 호 신고가 동시에 제출되거나 응답 유실 후 반복되어도 한 건만 커밋하고 변경 내용은 별도로 저장한다`() {
        val date = LocalDate.of(2021, 8, 3)
        val ids = tx.execute {
            val issue = addEdition(date)
            issue.addStory(sample("검토 중인 항목", 2).apply { editorialState = EditorialState.REVIEW })
            addEdition(date.plusDays(1))
            em.flush()
            issue.stories.map { requireNotNull(it.id) }
        }!!
        val pool = Executors.newFixedThreadPool(3)
        val device = UUID.randomUUID().toString()
        fun report(id: Long, note: String) = post("/api/stories/$id/feedback")
            .contentType(MediaType.APPLICATION_JSON)
            .content("""{"type":"INCORRECT","detail":"$note"}""")
        fun savedDetails() = tx.execute {
            em.createQuery("select f.detail from StoryFeedback f where f.storyId = :id order by f.id", String::class.java)
                .setParameter("id", ids.first()).resultList
        }!!
        try {
            val start = CountDownLatch(1)
            val attempts = List(3) {
                pool.submit<Int> {
                    start.await(5, TimeUnit.SECONDS)
                    mvc.perform(report(ids.first(), "단위 확인").header("X-Achim-Device", device)).andReturn().response.status
                }
            }
            start.countDown()
            assertThat(attempts.map { it.get(15, TimeUnit.SECONDS) }).containsOnly(204)
            mvc.perform(report(ids.first(), "단위 확인").header("X-Achim-Device", device)).andExpect(status().isNoContent)
            assertThat(savedDetails()).containsExactly("단위 확인")
            mvc.perform(report(ids.first(), "다른 지점 확인").header("X-Achim-Device", device)).andExpect(status().isNoContent)
            mvc.perform(report(ids.first(), "가".repeat(601)).header("X-Achim-Device", device)).andExpect(status().isBadRequest)
            mvc.perform(report(ids.first(), "기기 없음")).andExpect(status().isUnauthorized)
            mvc.perform(report(ids.last(), "비공개").header("X-Achim-Device", device)).andExpect(status().isNotFound)
            assertThat(savedDetails()).containsExactly("단위 확인", "다른 지점 확인")
        } finally {
            pool.shutdownNow()
            tx.executeWithoutResult {
                em.createQuery("delete from StoryFeedback f where f.userId = :owner")
                    .setParameter("owner", "device:$device").executeUpdate()
                em.createQuery("delete from BriefingEdition e where e.briefingDate in :dates")
                    .setParameter("dates", listOf(date, date.plusDays(1))).executeUpdate()
            }
        }
    }

    @Test
    @Transactional
    fun `같은 판을 재정렬해도 원문이 일치하는 기사의 공유 주소와 새 근거 순서를 유지한다`() {
        val date = LocalDate.of(2025, 5, 6)
        fun item(name: String, code: String) = sample(name, 1).apply {
            addSource(NewsSource("첫 매체", "https://a.example/$code?utm_medium=original", OffsetDateTime.now()))
            addSource(NewsSource("둘째 매체", "https://b.example/$code", OffsetDateTime.now()))
            addClaim(NewsClaim(name, "0,1", 1))
        }
        val edition = addEdition(date, empty = true)
        val original = item("기존 제목", "alpha")
        val retired = item("삭제 후 다른 기사가 대신하는 위치", "beta")
        edition.addStory(original)
        edition.addStory(retired)
        em.flush()
        val id = requireNotNull(original.id)
        val oldId = requireNotNull(retired.id)
        em.clear()
        val reread = em.find(BriefingEdition::class.java, edition.id)
        val refreshed = item("변경한 제목", "alpha").apply {
            sources.first().url = "https://a.example/alpha"
            sources.reverse()
            claims.single().sourceIndexes = "0"
        }
        reread.replaceStories(listOf(item("새 기사", "gamma"), refreshed), EditorialState.AUTO_APPROVED)
        em.flush()
        em.clear()
        val stored = em.find(BriefingEdition::class.java, edition.id)
        assertThat(stored.stories.map { it.title }).containsExactly("새 기사", "변경한 제목")
        assertThat(stored.stories.first().id).isNotIn(id, oldId)
        assertThat(stored.stories.last().id).isEqualTo(id)
        assertThat(em.find(NewsStory::class.java, oldId)).isNull()
        mvc.perform(get("/api/briefings/$date"))
            .andExpect(jsonPath("$.stories[1].id").value(id.toInt()))
            .andExpect(jsonPath("$.stories[1].claims[0].sources[0].publisher").value("둘째 매체"))
    }

    @Test
    @Transactional
    fun `긴 원고 끝에서 달라진 정정도 시각과 이유를 포함하여 보관한다`() {
        val issue = addEdition(LocalDate.of(2025, 5, 7))
        val story = issue.stories.single()
        val before = "가".repeat(1198) + "변경"
        val after = "가".repeat(1198) + "정정"
        story.summary = after
        em.flush()
        em.persist(StoryCorrection(story.id!!, before, after, "마지막 문장 수정", "TEST"))
        em.flush()
        em.clear()
        mvc.perform(get("/api/briefings/2025-05-07"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.stories[0].corrections[0].changes[0]").value("정정 전 · $before"))
            .andExpect(jsonPath("$.stories[0].corrections[0].changes[1]").value("정정 후 · $after"))
            .andExpect(jsonPath("$.stories[0].corrections[0].reason").value("마지막 문장 수정"))
            .andExpect(jsonPath("$.stories[0].corrections[0].correctedAt").isNotEmpty())
    }

    private fun sample(title: String, order: Int) = NewsStory(
        category = Category.INTERNATIONAL, title = title, summary = "통합 검사",
        whyItMatters = "검사", verificationStatus = VerificationStatus.VERIFIED,
        qualityScore = 85, displayOrder = order,
    )

    private fun addEdition(
        date: LocalDate,
        state: EditorialState? = EditorialState.AUTO_APPROVED,
        generated: Boolean = true,
        empty: Boolean = false,
    ): BriefingEdition {
        val edition = BriefingEdition(date, "발행 안내", pipelineGenerated = generated, editorialState = state)
        if (!empty) edition.addStory(
            NewsStory(
                category = Category.SOCIETY, title = "뉴스 $date", summary = "핵심",
                whyItMatters = "배경", verificationStatus = VerificationStatus.VERIFIED,
                qualityScore = 85, displayOrder = 1,
            ),
        )
        em.persist(edition)
        return edition
    }
}
