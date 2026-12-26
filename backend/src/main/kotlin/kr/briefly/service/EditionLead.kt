package kr.briefly.service

import kr.briefly.domain.BriefingEdition
import kr.briefly.domain.NewsStory
import kr.briefly.domain.VerificationStatus
import java.time.LocalDate

/** Counts are editorial signals, not a claim that every line of an edition is independently verified. */
internal fun editionCoverageLead(coverageDate: LocalDate, stories: List<NewsStory>): String {
    return "${coverageDate.monthValue}월 ${coverageDate.dayOfMonth}일 보도 중 ${stories.distinctBy { it.category }.size}개 분야의 주요 뉴스 ${stories.size}건을 골랐습니다."
}

private val generatedLead = Regex("""\d{1,2}월 \d{1,2}일 보도 중 \d+개 분야(?: 핵심 \d+건을 서로 다른 출처로 교차 확인했습니다|의 주요 뉴스 \d+건을 골랐습니다)\.""")

internal fun BriefingEdition.readerLead(visible: List<NewsStory> = stories): String {
    if (pipelineGenerated != true || stories.isEmpty()) return lead
    if (visible.size == stories.size && !generatedLead.matches(lead)) return lead
    val prefix = editionCoverageLead(briefingDate.minusDays(1), visible)
    val checks = listOf(
        VerificationStatus.CONFLICTING to "출처 간 내용이 다른 기사",
        VerificationStatus.SINGLE_SOURCE to "출처가 한 곳인 기사",
        VerificationStatus.DEVELOPING to "추가 확인 중인 기사",
    ).mapNotNull { (status, label) ->
        visible.count { it.verificationStatus == status }.takeIf { it > 0 }?.let { "$label ${it}건" }
    }
    return if (checks.isEmpty()) prefix else "$prefix 확인할 점: ${checks.joinToString(", ")}."
}
