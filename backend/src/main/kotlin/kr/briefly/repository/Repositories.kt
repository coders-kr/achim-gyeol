package kr.briefly.repository

import jakarta.persistence.LockModeType
import kr.briefly.domain.Category
import kr.briefly.domain.BriefingEdition
import kr.briefly.domain.FeedbackType
import kr.briefly.domain.NewsStory
import kr.briefly.domain.StoryFeedback
import kr.briefly.domain.PushSubscription
import kr.briefly.domain.SubscriptionMetricSnapshot
import kr.briefly.domain.EditorialAuditLog
import kr.briefly.domain.PushDeliveryAttempt
import kr.briefly.domain.ReaderEvent
import kr.briefly.domain.ReaderPreference
import kr.briefly.domain.StoryCorrection
import kr.briefly.domain.DeliveryState
import kr.briefly.domain.EditorialState
import org.springframework.data.domain.Pageable
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Lock
import org.springframework.data.jpa.repository.Query
import org.springframework.data.repository.query.Param
import java.time.LocalDate
import java.time.OffsetDateTime

interface BriefingEditionRepository : JpaRepository<BriefingEdition, Long> {
    fun findFirstByOrderByBriefingDateDesc(): BriefingEdition?
    fun findByBriefingDate(date: LocalDate): BriefingEdition?
    fun findTop4ByBriefingDateLessThanAndPipelineGeneratedTrueOrderByBriefingDateDesc(date: LocalDate): List<BriefingEdition>

    @Query("select count(c) from StoryCorrection c where c.storyId in :ids")
    fun countCorrections(@Param("ids") ids: Set<Long>): Long
    @Query("""
        select e from BriefingEdition e
        where e.briefingDate <= :today and coalesce(e.pipelineGenerated, false) = :generated
          and (e.editorialState is null or e.editorialState in :publicStates)
          and (e.stories is empty or exists (
              select 1 from NewsStory s where s.edition = e
                and (s.editorialState is null or s.editorialState in :publicStates)
          ))
        order by e.briefingDate desc
    """)
    fun findReadable(
        @Param("today") today: LocalDate,
        @Param("generated") generated: Boolean,
        @Param("publicStates") publicStates: Set<EditorialState>,
        pageable: Pageable,
    ): List<BriefingEdition>

    // Limit editions, not rows from a join with news_stories. The date is unique.
    @Query("""
        select e from BriefingEdition e
        where e.briefingDate < :beforeDate and e.pipelineGenerated = true
          and (e.editorialState is null or e.editorialState in :publicStates)
          and exists (
              select 1 from NewsStory s where s.edition = e
                and (s.editorialState is null or s.editorialState in :publicStates)
          )
        order by e.briefingDate desc
    """)
    fun findArchiveBefore(
        @Param("beforeDate") beforeDate: LocalDate,
        @Param("publicStates") publicStates: Set<EditorialState>,
        pageable: Pageable,
    ): List<BriefingEdition>
}

interface NewsStoryRepository : JpaRepository<NewsStory, Long> {
    fun findAllByEdition_IdOrderByDisplayOrder(editionId: Long): List<NewsStory>

    // A literal substring match cannot turn '%' or '_' into wildcard operators.
    // Page on a unique pair even when many titles share the same publication date.
    @Query("""
        select s from NewsStory s join fetch s.edition e
        where e.pipelineGenerated = true
          and (e.editorialState is null or e.editorialState in :publicStates)
          and (s.editorialState is null or s.editorialState in :publicStates)
          and e.briefingDate between :fromDate and :throughDate
          and (e.briefingDate < :cursorDate or (e.briefingDate = :cursorDate and s.id < :cursorId))
          and s.category in :categories
          and (locate(lower(:q), lower(replace(s.title, ' ', ''))) > 0
               or locate(:caution, s.uncertainty) > 0
               or s.verificationStatus in (kr.briefly.domain.VerificationStatus.CONFLICTING,
                                           kr.briefly.domain.VerificationStatus.SINGLE_SOURCE))
        order by e.briefingDate desc, s.id desc
    """)
    fun searchTitleCandidates(
        @Param("q") q: String,
        @Param("caution") caution: String,
        @Param("fromDate") fromDate: LocalDate,
        @Param("throughDate") throughDate: LocalDate,
        @Param("cursorDate") cursorDate: LocalDate,
        @Param("cursorId") cursorId: Long,
        @Param("categories") categories: Set<Category>,
        @Param("publicStates") publicStates: Set<EditorialState>,
        pageable: Pageable,
    ): List<NewsStory>

    // Serialize duplicate submissions across app instances before testing for a prior write.
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select s from NewsStory s join fetch s.edition where s.id = :id")
    fun findForFeedback(@Param("id") id: Long): NewsStory?
}

interface StoryFeedbackRepository : JpaRepository<StoryFeedback, Long> {
    fun existsByStoryIdAndUserIdAndTypeAndDetail(storyId: Long, userId: String, type: FeedbackType, detail: String?): Boolean
    fun findAllByUserIdAndTypeInAndCreatedAtAfter(userId: String, types: Collection<FeedbackType>, cutoff: OffsetDateTime): List<StoryFeedback>
    fun deleteAllByStoryIdAndUserIdAndTypeIn(storyId: Long, userId: String, types: Collection<FeedbackType>)
    fun findAllByCreatedAtBefore(cutoff: OffsetDateTime): List<StoryFeedback>
    fun findAllByUserId(userId: String): List<StoryFeedback>
    fun deleteAllByUserId(userId: String)
}

interface PushSubscriptionRepository : JpaRepository<PushSubscription, Long> {
    fun findByEndpointHash(endpointHash: String): PushSubscription?
    fun findAllByActiveTrue(): List<PushSubscription>
    fun findAllByActiveFalseAndUpdatedAtBefore(cutoff: OffsetDateTime): List<PushSubscription>
    fun countByActiveTrue(): Long
    fun findAllByOwnerId(ownerId: String): List<PushSubscription>
}

interface SubscriptionMetricSnapshotRepository : JpaRepository<SubscriptionMetricSnapshot, Long> {
    fun findFirstByOrderByCapturedAtDesc(): SubscriptionMetricSnapshot?
}

interface EditorialAuditLogRepository : JpaRepository<EditorialAuditLog, Long> {
    fun findTop100ByOrderByCreatedAtDesc(): List<EditorialAuditLog>
    fun existsByActionAndCreatedAtAfter(action: String, createdAt: OffsetDateTime): Boolean
}

interface StoryCorrectionRepository : JpaRepository<StoryCorrection, Long> {
    fun findAllByStoryIdInOrderByCreatedAtDesc(storyIds: Collection<Long>): List<StoryCorrection>
    fun findTop100ByOrderByCreatedAtDesc(): List<StoryCorrection>
}

interface PushDeliveryAttemptRepository : JpaRepository<PushDeliveryAttempt, Long> {
    fun findByEditionIdAndSubscriptionId(editionId: Long, subscriptionId: Long): PushDeliveryAttempt?
    /** Load the complete edition snapshot once before a push fan-out. */
    fun findAllByEditionId(editionId: Long): List<PushDeliveryAttempt>
    fun countByEditionIdAndState(editionId: Long, state: DeliveryState): Long
    fun findTop200ByOrderByCreatedAtDesc(): List<PushDeliveryAttempt>
    fun findAllByEditionIdAndState(editionId: Long, state: DeliveryState): List<PushDeliveryAttempt>
}

interface ReaderPreferenceRepository : JpaRepository<ReaderPreference, Long> {
    fun findByOwnerId(ownerId: String): ReaderPreference?
    fun deleteByOwnerId(ownerId: String)
}

interface ReaderEventRepository : JpaRepository<ReaderEvent, Long> {
    fun findAllByCreatedAtAfter(createdAt: OffsetDateTime): List<ReaderEvent>
    fun findAllByCreatedAtBefore(createdAt: OffsetDateTime): List<ReaderEvent>
    fun existsByTypeAndEditionIdAndStoryIdAndActorHash(type: kr.briefly.domain.ReaderEventType, editionId: Long, storyId: Long?, actorHash: String): Boolean
    fun existsByTypeAndEditionIdAndStoryIdAndEventKeyAndActorHash(type: kr.briefly.domain.ReaderEventType, editionId: Long, storyId: Long?, eventKey: String, actorHash: String): Boolean
    fun findAllByActorHash(actorHash: String): List<ReaderEvent>
    fun deleteAllByActorHash(actorHash: String)
}
