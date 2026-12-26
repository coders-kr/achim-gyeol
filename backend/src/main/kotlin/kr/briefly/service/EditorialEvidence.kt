package kr.briefly.service

import kr.briefly.integration.AiFact
import kr.briefly.integration.CollectedArticle
import java.math.BigDecimal
import java.net.URI
import java.text.Normalizer
import java.util.Locale

private val trackingKeys = setOf("fbclid", "gclid", "dclid", "msclkid", "mc_cid", "mc_eid", "igshid")

/** Keep article identifiers such as idxno, news_id and no; many publishers reuse one path. */
internal fun articleIdentity(rawUrl: String): String {
    val value = rawUrl.trim()
    val uri = runCatching { URI(value) }.getOrNull() ?: return value
    val scheme = uri.scheme?.lowercase(Locale.ROOT)
    val host = uri.host?.lowercase(Locale.ROOT)
    if (scheme !in setOf("http", "https") || host == null || uri.rawUserInfo != null) return value
    val query = uri.rawQuery?.split('&')?.filterNot { parameter ->
        val name = parameter.substringBefore('=').lowercase(Locale.ROOT)
        name.startsWith("utm_") || name in trackingKeys
    }?.filter(String::isNotEmpty)?.joinToString("&").orEmpty()
    return buildString {
        append(scheme).append("://").append(host)
        if (uri.port != -1 && !(scheme == "https" && uri.port == 443) && !(scheme == "http" && uri.port == 80)) {
            append(':').append(uri.port)
        }
        append(uri.rawPath.orEmpty().ifEmpty { "/" })
        if (query.isNotEmpty()) append('?').append(query)
    }
}

private val reportSpaces = Regex("""\s+""")

internal fun canCite(article: CollectedArticle): Boolean {
    if (article.originalUrl.length !in 1..1000 || article.publisher.length > 255) return false
    val uri = runCatching { URI(article.originalUrl) }.getOrNull() ?: return false
    return uri.host != null && uri.rawUserInfo == null &&
        (uri.scheme.equals("https", ignoreCase = true) || uri.scheme.equals("http", ignoreCase = true))
}

/** Keep the newest version from each outlet before choosing useful snippets.
 * Identical long copies on distinct hosts are one piece of evidence. A shared
 * headline or a short, formulaic description alone is insufficient to merge. */
internal fun distinctReports(articles: List<CollectedArticle>): List<CollectedArticle> {
    val copies = mutableSetOf<String>()
    return articles.asSequence()
        .filter(::canCite)
        .sortedByDescending(CollectedArticle::publishedAt)
        .distinctBy { newsSourceFamily(it.originalUrl) }
        .sortedWith(compareByDescending<CollectedArticle> { isPrimaryNewsSource(it.originalUrl) }
            .thenByDescending(CollectedArticle::editorialPriority)
            .thenByDescending { it.description.isNotBlank() && it.description.trim() != it.title.trim() })
        .filter { article ->
            val description = article.description.trim().replace(reportSpaces, " ")
            description.length < 60 || copies.add(article.title.trim().replace(reportSpaces, " ") + "\n" + description)
        }
        .toList()
}

private val evidenceWord = Regex("""[\p{L}\p{N}]{2,}""")

/** After corrections and duplicate checks, choose complementary reporting
 * within the existing six-source budget. Count each word only once; long
 * repetitions of a headline must not displace an independent explanation. */
internal fun selectArticleEvidence(independent: List<CollectedArticle>): List<CollectedArticle> {
    if (independent.size <= 6) return independent
    val remaining = independent.associateWith { article ->
        val titleWords = evidenceWord.findAll(article.title).map { it.value }.toSet()
        evidenceWord.findAll(article.description).map { it.value }.filterNot(titleWords::contains).toSet()
    }.toMutableMap()
    val covered = mutableSetOf<String>()
    return List(6) {
        val next = remaining.keys.maxWith(
            compareBy<CollectedArticle> { isPrimaryNewsSource(it.originalUrl) }
                .thenBy { remaining.getValue(it).count { word -> word !in covered }.coerceAtMost(40) }
                .thenBy(CollectedArticle::editorialPriority),
        )
        covered.addAll(remaining.getValue(next))
        remaining.remove(next)
        next
    }
}

internal data class CitedFact(val statement: String, val sourceIndexes: List<Int>)

private val sourceRef = Regex("""S[1-9]\d*""")

internal fun resolveCitedFacts(facts: List<AiFact>, articleCount: Int): List<CitedFact> = facts.map { fact ->
    val indexes = fact.sourceIds.mapNotNull { id ->
        if (!sourceRef.matches(id)) null else id.substring(1).toIntOrNull()?.takeIf { it in 1..articleCount }?.minus(1)
    }.distinct().sorted()
    CitedFact(fact.statement.trim(), indexes)
}

private const val amount = """\d+(?:,\d{3})*(?:\.\d+)?"""
private val numericFigure = Regex(
    """(?<![A-Za-z\p{N}.,+−-])([+−-]?$amount(?:\s*[조억만천백십](?:\s*$amount)?)*)(여?)\s*(%\s*[pP]|%\s*포인트|퍼센트\s*포인트|%|퍼센트|포인트|점|달러|유로|위안|엔|원|명|가구|건|곳|개월|개국|개사|개교|개|대|표|시간|년|세대|세|살|월|일(?!본)|주일|회|톤|배럴)(?![A-Za-z0-9])""",
)
private val amountPart = Regex("""$amount|[천백십조억만]""")
private val magnitude = mapOf(
    "조" to BigDecimal("1000000000000"),
    "억" to BigDecimal("100000000"),
    "만" to BigDecimal("10000"),
    "천" to BigDecimal("1000"),
    "백" to BigDecimal("100"),
    "십" to BigDecimal.TEN,
)

// In 2조 8천5백억, 억 multiplies the entire pending 8천5백 group.
// Treating each suffix as an independent unit would equate 2천만원 with 2천원.
private fun parseAmount(text: String): BigDecimal? {
    var total = BigDecimal.ZERO
    var pending = BigDecimal.ZERO
    var digits: BigDecimal? = null
    var lastSmall: BigDecimal? = null
    var lastLarge: BigDecimal? = null
    for (part in amountPart.findAll(text)) {
        val scale = magnitude[part.value]
        when {
            scale == null -> digits = part.value.replace(",", "").toBigDecimal()
            scale < magnitude.getValue("만") -> {
                if (lastSmall != null && scale >= lastSmall) return null
                // 2천백만 = (2천 + 1백) × 만, not 2천.
                pending += (digits ?: BigDecimal.ONE) * scale
                digits = null
                lastSmall = scale
            }
            else -> {
                if (lastLarge != null && scale >= lastLarge) return null
                if (lastSmall == null && digits == null) return null
                total += (pending + (digits ?: BigDecimal.ZERO)) * scale
                pending = BigDecimal.ZERO
                digits = null
                lastSmall = null
                lastLarge = scale
            }
        }
    }
    return total + pending + (digits ?: BigDecimal.ZERO)
}

private enum class AmountQualifier { APPROXIMATE, AT_MOST, AT_LEAST, LESS_THAN, MORE_THAN }
private val precedingQualifier = Regex("""(?<![\p{L}\p{N}])(최대|최소|적어도|약|대략)[\p{Zs}\t]*$""")
private val followingQualifier = Regex("""^[\p{Zs}\t]*(?:[을를][\p{Zs}\t]*)?(이상|이하|미만|초과|가량|안팎|정도|내외|넘게|넘으면|넘는|밑돌|웃돌)""")
private fun qualifier(word: String?): AmountQualifier? = when (word) {
    "최대", "이하" -> AmountQualifier.AT_MOST
    "최소", "적어도", "이상" -> AmountQualifier.AT_LEAST
    "미만", "밑돌" -> AmountQualifier.LESS_THAN
    "초과", "넘게", "넘으면", "넘는", "웃돌" -> AmountQualifier.MORE_THAN
    "약", "대략", "가량", "안팎", "정도", "내외" -> AmountQualifier.APPROXIMATE
    else -> null
}
private data class Figure(
    val value: BigDecimal,
    val unit: String,
    val qualifiers: Set<AmountQualifier>,
    val indexName: String? = null,
)

// An index level (e.g. 소비자심리지수 102.0) is often written without a suffix.
// It cannot be corroborated by a point change or a different index at the same level.
private val indexReading = Regex(
    """(?<![가-힣A-Za-z])([가-힣A-Za-z]*지수|코스피|코스닥|나스닥|[A-Z]*CSI)(?:가|는|은|이|를|의)?[ \t]*(최대|최소|약|대략)?[ \t]*([+−-]?$amount)(?!\d|[.,]\d|[ \t]*(?:포인트|점|%|퍼센트|년|월|일|원|명|개월))""",
)
private fun indexFigures(text: String) = indexReading.findAll(text).map { match ->
    val (name, before, reading) = match.destructured
    val value = reading.replace(",", "").replace('−', '-').toBigDecimal().stripTrailingZeros()
    val after = followingQualifier.find(text.substring(match.range.last + 1))?.groupValues?.get(1)
    Figure(value, "지수", setOfNotNull(qualifier(before), qualifier(after)), name)
}

private val compactDateBoundary = Regex("""(?<=\d[년월])(?=\d)""")
private val calendarDate = Regex("""(?<![\d.])(?:(\d{4})년[ \t]*)?(\d{1,2})월(?:[ \t]*(\d{1,2})일(?!본))?""")

// Preserve date pairs alongside individual units. A March 8 and an April 7
// in the same report cannot corroborate a March 7 deadline.
private fun calendarFigures(text: String) = buildSet {
    for (match in calendarDate.findAll(text)) {
        val (y, m, d) = match.destructured
        val year = y.toIntOrNull()
        val month = m.toInt()
        val day = d.toIntOrNull()
        if (year != null) add(Figure((year * 100 + month).toBigDecimal(), "년월", emptySet()))
        if (day != null) {
            add(Figure((month * 100 + day).toBigDecimal(), "월일", emptySet()))
            if (year != null) add(Figure((year * 10000 + month * 100 + day).toBigDecimal(), "년월일", emptySet()))
        }
    }
}

private fun figures(text: String): Set<Figure> {
    val normalized = Normalizer.normalize(text, Normalizer.Form.NFKC).replace(compactDateBoundary, " ")
    return calendarFigures(normalized) + indexFigures(normalized) + numericFigure.findAll(normalized).mapNotNull { match ->
        val (amountText, approximate, rawUnit) = match.destructured
        val unit = when (val compact = rawUnit.replace(" ", "").lowercase(Locale.ROOT)) {
            "%", "퍼센트" -> "%"
            "%p", "%포인트", "퍼센트포인트" -> "%p"
            "살" -> "세"
            else -> compact
        }
        // A coarse expression like 5%대 is not asserting an exact 5.0%.
        if (unit == "%" && normalized.getOrNull(match.range.last + 1) == '대') return@mapNotNull null
        val absolute = parseAmount(amountText)
        val signed = when {
            absolute == null -> BigDecimal.ZERO
            amountText.startsWith('-') || amountText.startsWith('−') -> -absolute
            else -> absolute
        }
        // 100명 이하 and 최대 100명 describe a ceiling, not a confirmed headcount.
        // Keep both dimensions in phrases like "최대 약 100명"; don't cross sentences.
        var before = normalized.substring(maxOf(0, match.range.first - 24), match.range.first)
        var after = normalized.substring(match.range.last + 1, minOf(normalized.length, match.range.last + 25))
        val qualifiers = buildSet {
            if (approximate == "여") add(AmountQualifier.APPROXIMATE)
            while (true) {
                val word = precedingQualifier.find(before) ?: break
                qualifier(word.groupValues[1])?.let(::add)
                before = before.substring(0, word.range.first)
            }
            while (true) {
                val word = followingQualifier.find(after) ?: break
                qualifier(word.groupValues[1])?.let(::add)
                after = after.substring(word.range.last + 1)
            }
        }
        // Unknown unit sequences can only corroborate their literal form, never a partial number.
        Figure(signed.stripTrailingZeros(), if (absolute == null) "$amountText$unit" else unit, qualifiers)
    }.toSet()
}

/**
 * A second check of reported numbers, not a substitute for reporting.
 * A number must be attached to a fact with matching snippets from two outlets.
 * An omitted snippet means inconclusive, never that the figure is false.
 */
internal fun headlineHasUnconfirmedFigure(
    title: String,
    lead: String,
    facts: List<CitedFact>,
    articles: List<CollectedArticle>,
): Boolean = hasUnconfirmedFigure(listOf(title, lead), facts, articles)

internal class FigureEvidence(
    facts: List<CitedFact>,
    private val articles: List<CollectedArticle>,
) {
    private val byFact = facts.map { figures(it.statement) to it.sourceIndexes }
    private val byArticle = articles.map { figures("${it.title}\n${it.description}") }

    private fun unconfirmed(figure: Figure): Boolean {
        // Avoid pooling citations for different claims with the same value and unit.
        val matching = byFact.filter { (stated, _) -> figure in stated }
        return matching.isEmpty() || matching.any { (_, indexes) ->
            indexes.asSequence().filter { i -> figure in byArticle.getOrNull(i).orEmpty() }
                .map { newsSourceFamily(articles[it].originalUrl) }
                .distinct().take(2).count() < 2
        }
    }

    fun needsReview(text: String): Boolean = figures(text).any(::unconfirmed)

    fun matchingIndexes(fact: CitedFact): List<Int> {
        val stated = figures(fact.statement)
        return fact.sourceIndexes.filter { i -> byArticle.getOrNull(i)?.containsAll(stated) == true }
    }

    fun reviewDetails(passages: List<Pair<String, String>>): String? {
        val issues = passages.mapNotNull { (part, text) ->
            val unresolved = figures(text).filter(::unconfirmed)
            if (unresolved.isEmpty()) return@mapNotNull null
            val labels = unresolved.map { it.label() }.distinct().joinToString(" · ")
            "$part($labels)"
        }.distinct()
        if (issues.isEmpty()) return null
        val shown = mutableListOf<String>()
        for (item in issues) {
            if (shown.sumOf { it.length + 2 } + item.length > 390) break
            shown += item
        }
        val subjects = shown.joinToString(", ").ifEmpty { "본문의 여러 수치" }
        val rest = if (issues.size > shown.size) " 외 ${issues.size - shown.size}곳" else ""
        return "$subjects$rest. 인용한 두 보도의 제목과 설명에서 값·단위·범위 표현까지 일치하는지 확인하지 못했어요."
    }
}

private fun Figure.label(): String {
    val raw = value.toPlainString()
    val amount = when (unit) {
        "지수" -> "$indexName $raw"
        "월일" -> "${raw.dropLast(2)}월 ${raw.takeLast(2)}일"
        "년월" -> "${raw.dropLast(2)}년 ${raw.takeLast(2)}월"
        "년월일" -> "${raw.dropLast(4)}년 ${raw.takeLast(4).dropLast(2)}월 ${raw.takeLast(2)}일"
        else -> if (unit.firstOrNull()?.isDigit() == true) unit else "$raw$unit"
    }
    val conditions = qualifiers.map {
        when (it) {
            AmountQualifier.APPROXIMATE -> "약"
            AmountQualifier.AT_MOST -> "최대"
            AmountQualifier.AT_LEAST -> "최소"
            AmountQualifier.LESS_THAN -> "미만"
            AmountQualifier.MORE_THAN -> "초과"
        }
    }
    return if (conditions.isEmpty()) amount else "$amount · ${conditions.joinToString(" ")}"
}

internal fun hasUnconfirmedFigure(
    passages: List<String>,
    facts: List<CitedFact>,
    articles: List<CollectedArticle>,
): Boolean = passages.any(FigureEvidence(facts, articles)::needsReview)

private const val CAUTION_LIMIT = 600
internal const val FIGURE_CAUTION = "일부 수치는 두 출처에서 값·단위·범위 표현까지 일치하는지 확인하지 못했어요."
private const val MORE_DETAILS = "자세한 내용은 원문에서 확인해 주세요."
private val endOfSentence = Regex("""[.!?。！？](?=\s|$)""")

internal fun evidenceCaution(original: String?, figureNeedsReview: Boolean, reviewDetails: String? = null): String? {
    val note = original.orEmpty().trim()
    val required = if (figureNeedsReview) reviewDetails ?: FIGURE_CAUTION else ""
    val detail = if (figureNeedsReview) note.removeSuffix(FIGURE_CAUTION).trim() else note
    val full = "$detail $required".trim()
    if (full.length <= CAUTION_LIMIT) return full.ifBlank { null }

    // Keep whole sentences. Cutting off a limit, exception or negation can invert the meaning.
    val suffix = "$MORE_DETAILS $required".trim()
    val available = CAUTION_LIMIT - suffix.length - 1
    val end = endOfSentence.findAll(detail).takeWhile { it.range.last < available }.lastOrNull()
    return if (end == null) suffix else "${detail.take(end.range.last + 1)} $suffix"
}
