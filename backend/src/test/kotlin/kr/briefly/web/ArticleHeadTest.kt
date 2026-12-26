package kr.briefly.web

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class ArticleHeadTest {
    @Test
    fun `article copy cannot introduce markup or attributes into the public head`() {
        val content = articleHead(
            "제목 </title> & <b>내용</b>",
            "요약 \"본문\"",
            "https://example.org/briefing/?date=2026-12-25&story=4559#news-4559",
        )
        assertThat(content).contains("제목 &lt;/title&gt; &amp; &lt;b&gt;", "요약 &quot;본문&quot;")
            .contains("2026-12-25&amp;story=4559#news-4559")
            .doesNotContain("<b>", "내용</b>")
    }
}
