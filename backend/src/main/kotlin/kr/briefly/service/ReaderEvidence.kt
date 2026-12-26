package kr.briefly.service

import kr.briefly.domain.NewsClaim
import kr.briefly.domain.NewsStory
import kr.briefly.domain.StoryCorrection
import kr.briefly.domain.VerificationStatus
import java.time.ZoneId

// Older editions retained the warning, but not the source snippets or the individual failed checks.
// Keep possible numbers distinct from an identified mismatch in a newly checked article.
private val candidateNumber = Regex("""(?:(?:약|최대|최소)\s*)?[+−-]?\d[\d,]*(?:[.·]\d+)?(?:\s*[조억만천백십](?:\s*\d+)?)?\s*(?:%[pP]?|포인트|위안|달러|엔|유로|원|명|가구|건|곳|개월|개국|개사|개교|개|대|표|시간|년|세대|세|살|월|일|주일|회|톤|배럴)?""")

private fun NewsStory.hasLegacyFigureWarning() = uncertainty.orEmpty().contains(FIGURE_CAUTION)

private fun NewsStory.holdHeadline() =
    verificationStatus in setOf(VerificationStatus.CONFLICTING, VerificationStatus.SINGLE_SOURCE) ||
        (hasLegacyFigureWarning() && title.any(Char::isDigit))

private fun NewsClaim.indexes() = sourceIndexes.split(',').mapNotNull { it.trim().toIntOrNull() }.distinct()

private fun NewsStory.independentIndexes(claim: NewsClaim) =
    claim.indexes().filter { it in sources.indices }.distinctBy { newsSourceFamily(sources[it].url) }

private fun NewsStory.citedIndexes(claim: NewsClaim): List<Int> {
    // When a legacy caution did not say which number failed, do not describe the
    // associated reports as independent confirmation of that numerical sentence.
    if (hasLegacyFigureWarning() && claim.statement.any(Char::isDigit)) return emptyList()
    return independentIndexes(claim)
}

internal fun NewsStory.directSources(claim: NewsClaim, available: List<SourceResponse>): List<SourceResponse> =
    citedIndexes(claim).mapNotNull(available::getOrNull)

internal fun NewsStory.isCoreCandidate(): Boolean =
    !holdHeadline() && claims.any { citedIndexes(it).size >= 2 }

internal fun NewsStory.readerPreview(): String? {
    val line = oneLineSummary?.takeIf(String::isNotBlank)
    // A legacy numerical lead must not bring an omitted headline back via a list preview.
    if (holdHeadline() || (hasLegacyFigureWarning() && line.orEmpty().any(Char::isDigit))) {
        return claims.firstOrNull { it.statement != publicTitle() && citedIndexes(it).size >= 2 }?.statement.orEmpty()
    }
    return line
}

private val topicWords = Regex("""[가-힣A-Za-z]{2,}(?:·[가-힣A-Za-z]{2,})*""")
private val headlineQualifiers = setOf(
    "최저", "최고", "최대", "최소", "돌입", "만에", "전망", "발표", "확정", "발생", "예정", "처리", "미처리",
    "신규", "추가", "대비", "상승", "하락", "증가", "감소", "이상", "이하", "미만", "초과", "달성", "돌파",
)
private val durationValue = Regex("""\d+\s*(?:시간|분간|일간|주간)""")
private val caseCount = Regex("""\d+\s*건""")
private val indirectStart = Regex("""^(?:양측|그들|이에|그는|이는|이들은|당시|해당|이후|이번에도)""")

// A number in an old headline cannot be assumed safe. Reuse topic terms only
// when they occur together in a single claim linked to independent reports.
private fun NewsStory.legacyTopicTitle(): String? {
    val phrase = title.substringBefore('…').substringBefore("...")
    val actor = phrase.substringBefore(", ", "")
    val focus = phrase.substringAfter(", ").substringAfterLast(" 뒤 ").substringAfterLast(" 이후 ")
    val words = topicWords.findAll(candidateNumber.replace("$actor $focus", " "))
        .map { it.value }.filterNot { it in headlineQualifiers }.distinct().toList()
    if (words.isEmpty() || words.size > 5 || words.sumOf { it.length } < 4) return null
    val topic = words.joinToString(" ")
    val terms = words.flatMap { it.split('·') }
    val statement = claims.firstOrNull { claim ->
        terms.all { it in claim.statement } && independentIndexes(claim).size >= 2
    }?.statement ?: return null
    val subject = if ("처리" in focus && "처리" in statement) "$topic 처리 여부" else "$topic 관련 보도"
    val label = when {
        durationValue.containsMatchIn(focus) -> "기간"
        caseCount.containsMatchIn(focus) -> "건수"
        else -> "수치"
    }
    return "$subject · $label 확인 중".takeIf { it.length <= 300 }
}

internal fun NewsStory.publicTitle(): String {
    if (!holdHeadline()) return title
    if (verificationStatus == VerificationStatus.DEVELOPING && hasLegacyFigureWarning()) {
        legacyTopicTitle()?.let { return it }
    }
    // Choose an intact, separately sourced statement. Removing just the number
    // from a sentence can materially change its meaning.
    return claims.firstOrNull {
        verificationStatus == VerificationStatus.DEVELOPING && it.statement.length in 1..300 &&
            !indirectStart.containsMatchIn(it.statement) && citedIndexes(it).size >= 2
    }?.statement ?: when (verificationStatus) {
        VerificationStatus.CONFLICTING -> "보도 내용이 엇갈리는 기사"
        VerificationStatus.SINGLE_SOURCE -> "한 곳에서만 보도한 기사"
        else -> "수치를 추가로 확인하는 기사"
    }
}

internal fun NewsStory.readerUncertainty(): String? {
    val note = uncertainty.orEmpty().trim()
    if (hasLegacyFigureWarning()) {
        val candidates = sequenceOf(title, oneLineSummary, summary, backgroundContext, plainExplanation, whyItMatters, whatToWatch)
            .filterNotNull().flatMap { text -> candidateNumber.findAll(text).map { it.value.trim() } }.distinct().toList()
        val subject = if (candidates.isEmpty()) "본문의 수치" else candidates.joinToString(", ") { "‘$it’" }
        return sequenceOf(
            note.removeSuffix(FIGURE_CAUTION).trim(),
            "$subject 표현을 다시 대조해야 합니다. 당시 두 출처에서 값·단위·범위를 모두 확인하지 못했고, 어느 항목인지 개별 기록은 남아 있지 않습니다.",
        ).filter(String::isNotBlank).joinToString(" ")
    }
    if (note.isNotBlank()) return note
    return when (verificationStatus) {
        VerificationStatus.VERIFIED -> null
        VerificationStatus.CONFLICTING -> "출처별 설명이 달라 확정하기 어렵습니다. 각 보도의 원문을 비교해 주세요."
        VerificationStatus.SINGLE_SOURCE -> "한 곳의 보도만 있어 다른 출처에서 같은 내용을 확인하지 못했습니다."
        VerificationStatus.DEVELOPING -> {
            val unsupported = claims.firstOrNull { citedIndexes(it).size < 2 }
            if (unsupported != null) "‘${unsupported.statement}’ 문장에 연결된 독립 근거가 두 곳보다 적습니다."
            else "이 기사에 연결된 보도만으로는 검증 완료 기준을 충족하지 못했습니다. 문장별 근거를 확인해 주세요."
        }
    }
}

internal fun StoryCorrection.toCorrectionResponse() = CorrectionResponse(
    correctedAt = createdAt.atZoneSameInstant(ZoneId.of("Asia/Seoul")).toOffsetDateTime().toString(),
    reason = reason,
    changes = listOf("정정 전 · $beforeText", "정정 후 · $afterText"),
)
