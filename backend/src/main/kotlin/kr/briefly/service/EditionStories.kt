package kr.briefly.service

import kr.briefly.domain.BriefingEdition
import kr.briefly.domain.EditorialState
import kr.briefly.domain.NewsStory

/**
 * A fresh editorial order must not reassign an old share URL to a different event.
 * Reuse a row only for an unambiguous match within this edition. A single shared
 * link needs the same title, since a rolling report can change throughout the day.
 */
internal fun BriefingEdition.replaceStories(incoming: List<NewsStory>, state: EditorialState) {
    val old = stories.associateWith { it.reportIds() }
    val matches = incoming.associateWith { candidate ->
        val reports = candidate.reportIds()
        old.filter { (prior, priorReports) ->
            val common = reports.intersect(priorReports)
            common.size >= 2 || (common.size == 1 &&
                normalizedEditorialText(prior.title) == normalizedEditorialText(candidate.title))
        }.keys.singleOrNull()
    }
    val used = matches.values.filterNotNull().groupingBy { it }.eachCount()
    val result = incoming.mapIndexed { index, draft ->
        val existing = matches[draft]?.takeIf { used[it] == 1 }
        val story = existing?.apply { refreshFrom(draft) } ?: draft
        story.displayOrder = index + 1
        story.editorialState = state
        story
    }
    stories.retainAll(result.toSet())
    result.filterNot(stories::contains).forEach(::addStory)
    stories.sortBy(NewsStory::displayOrder)
}

private fun NewsStory.reportIds() =
    sources.map { articleIdentity(it.url) }.filter(String::isNotBlank).toSet()

private fun NewsStory.refreshFrom(draft: NewsStory) {
    category = draft.category
    title = draft.title
    oneLineSummary = draft.oneLineSummary
    summary = draft.summary
    whyItMatters = draft.whyItMatters
    whatToWatch = draft.whatToWatch
    verificationStatus = draft.verificationStatus
    qualityScore = draft.qualityScore
    uncertainty = draft.uncertainty
    backgroundContext = draft.backgroundContext
    plainExplanation = draft.plainExplanation
    imageUrl = draft.imageUrl
    imagePublisher = draft.imagePublisher
    sources.clear()
    draft.sources.forEach(::addSource)
    claims.clear()
    draft.claims.forEach(::addClaim)
}
