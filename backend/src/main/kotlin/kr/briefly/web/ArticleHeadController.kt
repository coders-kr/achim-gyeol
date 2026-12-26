package kr.briefly.web

import kr.briefly.domain.VerificationStatus
import kr.briefly.service.BriefingService
import org.springframework.beans.factory.annotation.Value
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.util.HtmlUtils
import java.time.LocalDate

/** Public HTML only. Never use a header, a referrer or the viewer's identity to build this fragment. */
@RestController
class ArticleHeadController(
    private val service: BriefingService,
    @Value("\${NEXT_PUBLIC_SITE_URL:https://morningnews.coders.kr}") private val site: String,
) {
    @GetMapping("/api/briefings/preview-head", produces = [MediaType.TEXT_HTML_VALUE])
    fun head(
        @RequestParam date: LocalDate,
        @RequestParam story: Long,
        @RequestParam reader: String,
    ): ResponseEntity<String> {
        val path = when (reader) {
            "briefing" -> "/briefing/"
            "delivery" -> "/briefing/delivery/"
            else -> return ResponseEntity.noContent().build()
        }
        // byDate applies the same publication gate and editorial corrections as the reader.
        val edition = try {
            service.byDate(date)
        } catch (_: IllegalStateException) {
            return ResponseEntity.noContent().build()
        }
        val item = edition.stories.firstOrNull { it.id == story }
            ?: return ResponseEntity.noContent().build()
        val url = site.trimEnd('/') + path + "?date=$date&story=$story#news-$story"
        // Don't reintroduce an unresolved claim via a social card's summary.
        val description = if (item.verificationStatus == VerificationStatus.VERIFIED) item.summary
            else "$date 발행. 확인이 필요한 내용과 관련 원문을 함께 살펴보세요."
        return ResponseEntity.ok()
            .contentType(MediaType("text", "html", Charsets.UTF_8))
            .body(articleHead(item.title, description, url))
    }
}

internal fun articleHead(headline: String, summary: String, address: String): String {
    fun escaped(value: String) = HtmlUtils.htmlEscape(value, "UTF-8")
    val title = escaped(headline) + " | 아침결"
    val description = escaped(summary.ifBlank { headline })
    val url = escaped(address)
    return """
        <title>$title</title>
        <link rel="canonical" href="$url"/>
        <meta name="description" content="$description"/>
        <meta property="og:type" content="article"/>
        <meta property="og:title" content="$title"/>
        <meta property="og:description" content="$description"/>
        <meta property="og:url" content="$url"/>
        <meta name="twitter:title" content="$title"/>
        <meta name="twitter:description" content="$description"/>
    """.trimIndent()
}
