package kr.briefly.service

import kr.briefly.domain.*
import kr.briefly.integration.isArticleImageUrl
import kr.briefly.repository.BriefingEditionRepository
import kr.briefly.repository.NewsStoryRepository
import kr.briefly.repository.StoryFeedbackRepository
import kr.briefly.repository.StoryCorrectionRepository
import kr.briefly.repository.ReaderPreferenceRepository
import org.springframework.data.domain.PageRequest
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Isolation
import org.springframework.transaction.annotation.Transactional
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

data class SourceResponse(val publisher: String, val url: String, val publishedAt: String, val primarySource: Boolean)
data class ClaimResponse(val statement: String, val sources: List<SourceResponse>)
data class CorrectionResponse(val correctedAt: String, val reason: String, val changes: List<String>)
data class StorySearchItem(val id: Long, val briefingDate: LocalDate, val title: String, val category: String)
data class StorySearchResponse(val items: List<StorySearchItem>, val nextCursor: String?)
data class StoryResponse(val id: Long, val category: String, val title: String, val oneLineSummary: String, val summary: String, val whyItMatters: String, val whatToWatch: String?, val verificationStatus: VerificationStatus, val qualityScore: Int, val uncertainty: String?, val evidenceAvailable: Boolean, val claims: List<ClaimResponse>, val sources: List<SourceResponse>, val corrections: List<CorrectionResponse> = emptyList(), val viewerInterest: StoryInterest? = null, val backgroundContext: String, val plainExplanation: String, val imageUrl: String? = null, val imagePublisher: String? = null, val sourceCount: Int)
data class BriefingResponse(val id: Long, val briefingDate: LocalDate, val productionReady: Boolean, val editorialState: EditorialState, val humanReviewed: Boolean, val dateLabel: String, val lead: String, val readMinutes: Int, val verifiedCount: Int, val lastVerifiedAt: String, val stories: List<StoryResponse>, val personalized: Boolean = false, val coverageDate: LocalDate = briefingDate.minusDays(1), val coreStoryIds: List<Long> = emptyList())
data class ArchiveEditionResponse(val id: Long, val briefingDate: LocalDate, val dateLabel: String, val lead: String, val readMinutes: Int, val verifiedCount: Int, val storyCount: Int, val categories: List<String>, val headlines: List<String>, val headlineIds: List<Long>)
data class BriefingBuildStatus(val briefingDate: LocalDate, val coverageReady: Boolean, val productionReady: Boolean, val stories: Int, val categories: Int, val minimumStories: Int, val minimumCategories: Int, val blockReasons: List<String>, val coverageWarnings: List<String>, val operationsMetrics: EditionOperationsMetrics? = null)

@Service
class BriefingService(
    private val editionRepository: BriefingEditionRepository,
    private val storyRepository: NewsStoryRepository,
    private val feedbackRepository: StoryFeedbackRepository,
    private val correctionRepository: StoryCorrectionRepository,
    private val coveragePolicy: BriefingCoveragePolicy,
    private val preferenceRepository: ReaderPreferenceRepository? = null,
) {
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    fun latest(viewerId: String? = null): BriefingResponse = latestEdition().toResponse(viewerId)

    // A pipeline notice can be newer than the last actual edition. Browsing
    // should still work, while dispatch always sees the real latest state.
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    fun latestForReader(viewerId: String?): BriefingResponse {
        val current = latestEdition()
        val readable = if (current.pipelineGenerated == true && current.stories.isEmpty()) {
            editionRepository.findArchiveBefore(current.briefingDate, publicStates, PageRequest.of(0, 1))
                .firstOrNull() ?: current
        } else current
        return readable.toResponse(viewerId)
    }

    private fun latestEdition(): BriefingEdition {
        val today = LocalDate.now(SEOUL)
        val one = PageRequest.of(0, 1)
        return editionRepository.findReadable(today, true, publicStates, one).firstOrNull()
            ?: editionRepository.findReadable(today, false, publicStates, one).firstOrNull()
            ?: error("발행된 브리핑이 없습니다")
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    fun byDate(date: LocalDate, viewerId: String? = null): BriefingResponse = editionRepository.findByBriefingDate(date)
        ?.takeIf { it.isPubliclyReadable() && (it.stories.isEmpty() || it.stories.any { story -> story.isPublic() }) }
        ?.toResponse(viewerId)
        ?: error("해당 날짜의 발행된 브리핑이 없습니다")

    // Keep the page and its batched stories on the same snapshot during editorial changes.
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    fun archive(beforeDate: LocalDate? = null, limit: Int = ARCHIVE_PAGE_SIZE): List<ArchiveEditionResponse> {
        require(limit in 1..ARCHIVE_PAGE_SIZE)
        val tomorrow = LocalDate.now(SEOUL).plusDays(1)
        val cursor = minOf(beforeDate ?: tomorrow, tomorrow)
        return editionRepository.findArchiveBefore(cursor, publicStates, PageRequest.of(0, limit)).map { edition ->
            val visible = edition.stories.filter { it.isPublic() }
            val preview = visible.take(5)
            ArchiveEditionResponse(
                id = requireNotNull(edition.id), briefingDate = edition.briefingDate,
                dateLabel = edition.briefingDate.format(DateTimeFormatter.ofPattern("M월 d일 EEEE", Locale.KOREAN)),
                lead = edition.readerLead(visible), readMinutes = edition.readMinutes,
                verifiedCount = visible.count { it.verificationStatus == VerificationStatus.VERIFIED },
                storyCount = visible.size, categories = visible.map { categoryLabel(it.category) }.distinct(),
                headlines = preview.map { it.publicTitle() },
                headlineIds = preview.map { requireNotNull(it.id) },
            )
        }
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    fun search(q: String?, category: String?, date: LocalDate?, cursor: String?, limit: Int): StorySearchResponse {
        val term = q.orEmpty().filterNot(Char::isWhitespace)
        val desk = category?.trim()?.takeIf(String::isNotEmpty)?.let { requireNotNull(categoryFromLabel(it)) }
        require(term.isNotEmpty() || desk != null || date != null)
        require(q.orEmpty().length <= 300 && limit in 1..ARCHIVE_PAGE_SIZE && (date == null || date.year in 1..9999))
        val today = LocalDate.now(SEOUL)
        val boundary = cursor?.let {
            val match = requireNotNull(searchCursor.matchEntire(it))
            val day = requireNotNull(runCatching { LocalDate.parse(match.groupValues[1]) }.getOrNull())
            require(day.year in 1..9999)
            day to requireNotNull(match.groupValues[2].toLongOrNull())
        }
        val desks = desk?.let { setOf(it) } ?: Category.entries.toSet()
        val from = date ?: LocalDate.of(1, 1, 1)
        val through = minOf(date ?: today, today)
        var after = boundary ?: (through to Long.MAX_VALUE)
        val page = PageRequest.of(0, ARCHIVE_PAGE_SIZE + 1)
        val items = mutableListOf<StorySearchItem>()
        // Old editions do not store the safe public title. Project only candidates in
        // keyset order, and advance the external cursor on a visible match, never a skip.
        while (true) {
            val batch = storyRepository.searchTitleCandidates(
                term, FIGURE_CAUTION, from, through, after.first, after.second, desks, publicStates, page,
            )
            for (story in batch) {
                val title = story.publicTitle()
                if (!title.filterNot(Char::isWhitespace).contains(term, ignoreCase = true)) continue
                if (items.size == limit) {
                    val next = items.last().let { "${it.briefingDate}:${it.id}" }
                    return StorySearchResponse(items, next)
                }
                items += StorySearchItem(requireNotNull(story.id), story.edition.briefingDate, title, categoryLabel(story.category))
            }
            if (batch.size < page.pageSize) return StorySearchResponse(items, null)
            after = batch.last().let { it.edition.briefingDate to requireNotNull(it.id) }
        }
    }

    @Transactional(readOnly = true)
    fun buildStatus(date: LocalDate): BriefingBuildStatus? = editionRepository.findByBriefingDate(date)?.let { edition ->
        val coverage = coveragePolicy.evaluate(edition.stories.filter { it.isPublic() })
        val publishableState = (edition.editorialState ?: EditorialState.AUTO_APPROVED) in
            setOf(EditorialState.AUTO_APPROVED, EditorialState.APPROVED, EditorialState.PUBLISHED)
        BriefingBuildStatus(
            briefingDate = edition.briefingDate,
            // coverageReady reports the soft 10-story/breadth target. A smaller
            // edition can still be production-ready whenever any previous-day
            // cards are available; missing sports/e-sports is only a warning.
            coverageReady = coverage.targetMet,
            productionReady = edition.pipelineGenerated == true && publishableState && coverage.ready,
            stories = coverage.storyCount,
            categories = coverage.categoryCount,
            minimumStories = coverage.minimumStories,
            minimumCategories = coverage.minimumCategories,
            blockReasons = buildList {
                if (!publishableState) add("발행 상태: ${edition.editorialState ?: EditorialState.AUTO_APPROVED}")
            },
            coverageWarnings = coverage.reasons,
            operationsMetrics = readEditionOperations(edition.operationsMetrics),
        )
    }

    @Transactional
    fun feedback(storyId: Long, userId: String, type: FeedbackType, detail: String?) {
        require(detail.orEmpty().length <= 600)
        lockVisibleStory(storyId)
        val note = detail?.trim()?.takeIf(String::isNotEmpty)
        if (feedbackRepository.existsByStoryIdAndUserIdAndTypeAndDetail(storyId, userId, type, note)) return
        feedbackRepository.save(StoryFeedback(storyId = storyId, userId = userId, type = type, detail = note))
    }

    @Transactional
    fun interest(storyId: Long, userId: String, interest: StoryInterest) {
        lockVisibleStory(storyId)
        feedbackRepository.deleteAllByStoryIdAndUserIdAndTypeIn(storyId, userId, interestFeedbackTypes)
        feedbackRepository.save(
            StoryFeedback(
                storyId = storyId,
                userId = userId,
                type = if (interest == StoryInterest.INTERESTED) FeedbackType.INTERESTED else FeedbackType.NOT_INTERESTED,
            ),
        )
    }

    private fun lockVisibleStory(storyId: Long) {
        storyRepository.findForFeedback(storyId)
            ?.takeIf { it.isPublic() && it.edition.isPubliclyReadable() }
            ?: error("해당 뉴스를 찾을 수 없습니다")
    }

    private fun BriefingEdition.toResponse(viewerId: String?): BriefingResponse {
        val signals: Map<Long, StoryFeedback> = if (viewerId == null) emptyMap() else feedbackRepository
            .findAllByUserIdAndTypeInAndCreatedAtAfter(viewerId, interestFeedbackTypes, OffsetDateTime.now().minusDays(90))
            .groupBy(StoryFeedback::storyId)
            .mapValues { (_, values) -> values.maxBy(StoryFeedback::createdAt) }
        val currentStories = stories.filter { it.isPublic() }.sortedBy(NewsStory::displayOrder)
        val currentCategories = currentStories.associate { requireNotNull(it.id) to it.category }
        val missingStoryIds = signals.keys.filterNot(currentCategories::containsKey)
        val categoryByStory = currentCategories + if (missingStoryIds.isEmpty()) emptyMap() else
            storyRepository.findAllById(missingStoryIds).associate { requireNotNull(it.id) to it.category }
        val categoryScores: Map<Category, Int> = signals.values
            .mapNotNull { signal: StoryFeedback -> categoryByStory[signal.storyId]?.let { it to signal.type.interestWeight() } }
            .groupBy(keySelector = { it.first }, valueTransform = { it.second })
            .mapValues { (_, weights) -> weights.sum() }
        val preferredCategories = viewerId
            ?.let { preferenceRepository?.findByOwnerId(it)?.categories.orEmpty() }
            ?.split(",")
            ?.mapNotNull(::categoryFromLabel)
            ?.toSet()
            .orEmpty()
        val correctionsByStory = if (currentCategories.isEmpty()) emptyMap() else correctionRepository
            .findAllByStoryIdInOrderByCreatedAtDesc(currentCategories.keys)
            .groupBy(StoryCorrection::storyId) { it.toCorrectionResponse() }
        val core = currentStories.asSequence()
            .filter { it.isCoreCandidate() && it.id !in correctionsByStory }
            .distinctBy { normalizedEditorialText(it.title) }
            .take(3).toList()
        val orderedStories = BriefingStoryPersonalizer.order(currentStories, categoryScores, preferredCategories, core)
        return BriefingResponse(
            id = requireNotNull(id),
            briefingDate = briefingDate,
            // Only an empty edition is held. A smaller but important edition,
            // including one without sports/e-sports, remains deliverable.
            productionReady = pipelineGenerated == true && coveragePolicy.evaluate(currentStories).ready &&
                (editorialState ?: EditorialState.AUTO_APPROVED) in setOf(EditorialState.AUTO_APPROVED, EditorialState.APPROVED, EditorialState.PUBLISHED),
            editorialState = editorialState ?: EditorialState.AUTO_APPROVED,
            humanReviewed = (editorialState ?: EditorialState.AUTO_APPROVED) in setOf(EditorialState.APPROVED, EditorialState.PUBLISHED),
            dateLabel = briefingDate.format(DateTimeFormatter.ofPattern("M월 d일 EEEE", Locale.KOREAN)),
            lead = readerLead(currentStories),
            readMinutes = readMinutes,
            verifiedCount = currentStories.count { it.verificationStatus == VerificationStatus.VERIFIED },
            lastVerifiedAt = lastVerifiedAt.atZoneSameInstant(SEOUL).format(DateTimeFormatter.ofPattern("a h:mm", Locale.KOREAN)),
            stories = orderedStories.map { story ->
                val storyId = requireNotNull(story.id)
                val corrections = correctionsByStory[storyId].orEmpty()
                val sources = story.sources.map { SourceResponse(it.publisher, it.url, it.publishedAt.atZoneSameInstant(SEOUL).toOffsetDateTime().toString(), it.primarySource) }
                val claims = story.claims.filter { corrections.isEmpty() || it.statement in story.summary }.map { claim ->
                    ClaimResponse(claim.statement, story.directSources(claim, sources))
                }
                val headline = story.publicTitle()
                val image = story.imageUrl?.takeIf(::isArticleImageUrl)
                val preview = if (corrections.isNotEmpty()) firstSentence(story.summary)
                    else story.readerPreview() ?: firstSentence(story.summary)
                StoryResponse(
                    storyId, categoryLabel(story.category), headline,
                    preview,
                    story.summary, story.whyItMatters, story.whatToWatch, story.verificationStatus, story.qualityScore,
                    story.readerUncertainty(), claims.any { it.sources.isNotEmpty() }, claims, sources,
                    corrections,
                    viewerInterest = signals[storyId]?.type?.toStoryInterest(),
                    // Null is a legacy edition without these fields; an explicit
                    // empty value means the sources offered no separate detail.
                    backgroundContext = story.backgroundContext ?: preview,
                    plainExplanation = story.plainExplanation ?: story.summary,
                    imageUrl = image,
                    imagePublisher = story.imagePublisher?.takeIf { image != null && it.isNotBlank() },
                    sourceCount = sources.distinctBy { newsSourceFamily(it.url) }.size,
                )
            },
            coreStoryIds = core.map { requireNotNull(it.id) },
            personalized = preferredCategories.isNotEmpty() || categoryScores.values.any { it != 0 },
        )
    }

    private fun categoryFromLabel(value: String): Category? = when (value.trim()) {
        "정책" -> Category.POLICY
        "경제" -> Category.ECONOMY
        "금융" -> Category.FINANCE
        "사회" -> Category.SOCIETY
        "국제" -> Category.INTERNATIONAL
        "테크" -> Category.TECH
        "생활" -> Category.LIFE
        "문화" -> Category.CULTURE
        "스포츠" -> Category.SPORTS
        "e스포츠" -> Category.ESPORTS
        else -> null
    }

    private fun firstSentence(summary: String): String = summary.split(Regex("(?<=[.!?])\\s+")).firstOrNull()?.trim().orEmpty().ifBlank { summary.take(120) }

    private fun NewsStory.isPublic(): Boolean = (editorialState ?: EditorialState.AUTO_APPROVED) in publicStates

    private fun BriefingEdition.isPubliclyReadable(): Boolean = pipelineGenerated == true && !briefingDate.isAfter(LocalDate.now(SEOUL)) &&
        (editorialState ?: EditorialState.AUTO_APPROVED) in publicStates

    private fun categoryLabel(category: Category) = when (category) {
        Category.POLICY -> "정책"
        Category.ECONOMY -> "경제"
        Category.FINANCE -> "금융"
        Category.SOCIETY -> "사회"
        Category.INTERNATIONAL -> "국제"
        Category.TECH -> "테크"
        Category.LIFE -> "생활"
        Category.CULTURE -> "문화"
        Category.SPORTS -> "스포츠"
        Category.ESPORTS -> "e스포츠"
    }

    private fun FeedbackType.interestWeight(): Int = when (this) {
        FeedbackType.INTERESTED -> 2
        FeedbackType.NOT_INTERESTED -> -1
        else -> 0
    }

    private fun FeedbackType.toStoryInterest(): StoryInterest? = when (this) {
        FeedbackType.INTERESTED -> StoryInterest.INTERESTED
        FeedbackType.NOT_INTERESTED -> StoryInterest.NOT_INTERESTED
        else -> null
    }

    companion object {
        const val ARCHIVE_PAGE_SIZE = 30
        private val SEOUL = ZoneId.of("Asia/Seoul")
        private val searchCursor = Regex("""([0-9]{4}-[0-9]{2}-[0-9]{2}):([1-9][0-9]{0,18})""")
        private val publicStates = setOf(EditorialState.AUTO_APPROVED, EditorialState.APPROVED, EditorialState.PUBLISHED)
        private val interestFeedbackTypes = listOf(FeedbackType.INTERESTED, FeedbackType.NOT_INTERESTED)
    }
}

internal object BriefingStoryPersonalizer {
    private const val CORE_STORY_COUNT = 3

    fun order(
        stories: List<NewsStory>,
        categoryScores: Map<Category, Int>,
        preferredCategories: Set<Category> = emptySet(),
        core: List<NewsStory> = stories.sortedBy(NewsStory::displayOrder).take(CORE_STORY_COUNT),
    ): List<NewsStory> {
        val remaining = stories.filterNot { it in core }.sortedBy(NewsStory::displayOrder)
        if (categoryScores.isEmpty() && preferredCategories.isEmpty()) return core + remaining
        return core + remaining.sortedWith(
                compareByDescending<NewsStory> { if (it.category in preferredCategories) 1 else 0 }
                    .thenByDescending { categoryScores[it.category] ?: 0 }
                    .thenBy(NewsStory::displayOrder),
            )
    }
}
