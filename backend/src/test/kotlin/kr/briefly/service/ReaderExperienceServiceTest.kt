package kr.briefly.service

import kr.briefly.domain.ReaderPreference
import kr.briefly.domain.PushSubscription
import kr.briefly.domain.ReaderEvent
import kr.briefly.domain.ReaderEventType
import kr.briefly.repository.PushSubscriptionRepository
import kr.briefly.repository.ReaderEventRepository
import kr.briefly.repository.ReaderPreferenceRepository
import kr.briefly.repository.StoryFeedbackRepository
import org.assertj.core.api.Assertions.assertThat
import org.mockito.ArgumentCaptor
import org.mockito.Mockito

class ReaderExperienceServiceTest {
    private val preferenceRepository = Mockito.mock(ReaderPreferenceRepository::class.java)
    private val eventRepository = Mockito.mock(ReaderEventRepository::class.java)
    private val feedbackRepository = Mockito.mock(StoryFeedbackRepository::class.java)
    private val pushRepository = Mockito.mock(PushSubscriptionRepository::class.java)
    private val metrics = Mockito.mock(SubscriptionMetricsService::class.java)
    private val service = ReaderExperienceService(
        preferenceRepository,
        eventRepository,
        feedbackRepository,
        pushRepository,
        metrics,
    )

    @org.junit.jupiter.api.Test
    fun `분량과 금융 분야를 저장해도 철회와 만료된 구독이 재활성화되지 않는다`() {
        val preferences = ReaderPreference("device")
        val expired = PushSubscription("device", "key1", "endpoint1", "key", "auth", active = false)
        val active = PushSubscription("device", "key2", "endpoint2", "key", "auth")
        Mockito.`when`(preferenceRepository.findByOwnerId("device")).thenReturn(preferences)
        Mockito.`when`(preferenceRepository.save(preferences)).thenReturn(preferences)
        Mockito.`when`(pushRepository.findAllByOwnerId("device")).thenReturn(listOf(expired, active))
        service.savePreferences("device", setOf("금융"), "deep", true)
        assertThat(preferences.categories).isEqualTo("금융")
        assertThat(expired.active).isFalse()
        assertThat(active.active).isTrue()
        service.savePreferences("device", setOf("금융"), "compact", false)
        assertThat(active.active).isFalse()
        service.savePreferences("device", setOf("금융"), "standard", true)
        assertThat(active.active).isFalse()
        assertThat(expired.active).isFalse()
        Mockito.verify(metrics).recordIfChanged("PREFERENCE_CONSENT_WITHDRAWN")
    }

    @org.junit.jupiter.api.Test
    fun `normalizes and records a known feature vote`() {
        service.recordEvent("device-1", ReaderEventType.PREMIUM_FEATURE_VOTE, 0, null, "  custom_topics  ")

        val captor = ArgumentCaptor.forClass(ReaderEvent::class.java)
        Mockito.verify(eventRepository).save(captor.capture())
        assertThat(captor.value.type).isEqualTo(ReaderEventType.PREMIUM_FEATURE_VOTE)
        assertThat(captor.value.eventKey).isEqualTo("custom_topics")
    }

    @org.junit.jupiter.api.Test
    fun `ignores unknown feature keys`() {
        service.recordEvent("device-1", ReaderEventType.PREMIUM_FEATURE_VOTE, 0, null, "unknown")

        Mockito.verify(eventRepository, Mockito.never()).save(Mockito.any(ReaderEvent::class.java))
    }
}
