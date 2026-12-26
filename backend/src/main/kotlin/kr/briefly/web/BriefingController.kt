package kr.briefly.web

import jakarta.validation.Valid
import jakarta.validation.constraints.Size
import kr.briefly.domain.FeedbackType
import kr.briefly.domain.StoryInterest
import kr.briefly.service.ArchiveEditionResponse
import kr.briefly.service.BriefingResponse
import kr.briefly.service.StorySearchResponse
import kr.briefly.service.BriefingService
import org.springframework.format.annotation.DateTimeFormat
import org.springframework.http.HttpStatus
import org.springframework.web.bind.MethodArgumentNotValidException
import org.springframework.web.bind.annotation.*
import org.springframework.web.server.ResponseStatusException
import java.time.LocalDate

data class FeedbackRequest(val type: FeedbackType, @field:Size(max = 600) val detail: String? = null)
data class InterestRequest(val interest: StoryInterest)

@RestController
@RequestMapping("/api")
class BriefingController(private val briefingService: BriefingService, private val requesterIdentity: RequesterIdentity) {
    @GetMapping("/briefings/today")
    fun today(@RequestHeader("X-Coders-User", required = false) user: String?, @RequestHeader("X-Achim-Device", required = false) deviceId: String?): BriefingResponse =
        briefingService.latestForReader(requesterIdentity.resolveOrNull(user, deviceId))

    @GetMapping("/briefings")
    fun archive(
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) beforeDate: LocalDate?,
        @RequestParam(defaultValue = "${BriefingService.ARCHIVE_PAGE_SIZE}") limit: Int,
    ): List<ArchiveEditionResponse> {
        if (limit !in 1..BriefingService.ARCHIVE_PAGE_SIZE || (beforeDate != null && beforeDate.year !in 1..9999)) {
            throw ResponseStatusException(HttpStatus.BAD_REQUEST, "발행일 또는 조회 개수를 확인해 주세요.")
        }
        return briefingService.archive(beforeDate, limit)
    }

    @GetMapping("/briefings/search")
    fun search(
        @RequestParam(required = false) q: String?,
        @RequestParam(required = false) category: String?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) date: LocalDate?,
        @RequestParam(required = false) cursor: String?,
        @RequestParam(defaultValue = "${BriefingService.ARCHIVE_PAGE_SIZE}") limit: Int,
    ): StorySearchResponse = briefingService.search(q, category, date, cursor, limit)

    @GetMapping("/briefings/{date}")
    fun byDate(@PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) date: LocalDate, @RequestHeader("X-Coders-User", required = false) user: String?, @RequestHeader("X-Achim-Device", required = false) deviceId: String?) =
        briefingService.byDate(date, requesterIdentity.resolveOrNull(user, deviceId))

    @PostMapping("/stories/{storyId}/feedback")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun feedback(@PathVariable storyId: Long, @RequestHeader("X-Coders-User", required = false) user: String?, @RequestHeader("X-Achim-Device", required = false) deviceId: String?, @Valid @RequestBody request: FeedbackRequest) {
        briefingService.feedback(storyId, requesterIdentity.resolve(user, deviceId), request.type, request.detail)
    }

    @PutMapping("/stories/{storyId}/interest")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun interest(@PathVariable storyId: Long, @RequestHeader("X-Coders-User", required = false) user: String?, @RequestHeader("X-Achim-Device", required = false) deviceId: String?, @Valid @RequestBody request: InterestRequest) {
        briefingService.interest(storyId, requesterIdentity.resolve(user, deviceId), request.interest)
    }
}

@RestControllerAdvice
class ApiExceptionHandler {
    // Do not include rejected form values in the response or the default resolver warning.
    @ExceptionHandler(IllegalArgumentException::class, MethodArgumentNotValidException::class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    fun invalidInput() = mapOf("message" to "입력한 값과 범위를 확인해 주세요.")

    @ExceptionHandler(IllegalStateException::class)
    @ResponseStatus(HttpStatus.NOT_FOUND)
    fun notFound(exception: IllegalStateException) = mapOf("message" to (exception.message ?: "찾을 수 없습니다"))
}
