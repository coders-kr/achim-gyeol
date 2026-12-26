"use client";

import { useEffect } from "react";
import type { Briefing, Story } from "./briefing";
import { formatIssueDate, storyHref, type ReaderMode } from "./edition";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

// A fast issue can update the exported head before React claims its nodes.
// React then appends its own copy. Keep the new node for the next navigation.
// Only singleton fields are eligible, never repeated images or resource links.
function readerField<T extends HTMLElement>(selector: string) {
  const fields = document.head.querySelectorAll<T>(selector);
  if (!fields.length) return null;
  const current = fields.item(fields.length - 1);
  for (const field of fields) if (field !== current) field.remove();
  return current;
}

function setMetadata(title: string, description: string, url: string, type: "article" | "website") {
  // Both exported reader routes own these tags. During navigation the head
  // can be temporarily empty. Adding our own tags then would leave duplicates.
  const heading = readerField<HTMLTitleElement>("title");
  if (heading && heading.textContent !== title) heading.textContent = title;
  const fields = {
    description, "og:title": title, "og:description": description, "og:url": url, "og:type": type,
    "twitter:title": title, "twitter:description": description,
  };
  for (const [name, content] of Object.entries(fields)) {
    const key = name.startsWith("og:") ? "property" : "name";
    const tag = readerField<HTMLMetaElement>('meta[' + key + '="' + name + '"]');
    if (tag && tag.content !== content) tag.content = content;
  }
  const canonical = readerField<HTMLLinkElement>('link[rel="canonical"]');
  if (canonical && canonical.href !== url) canonical.href = url;
}

// A route's static head can finish hydrating after a fast issue request.
// Only keep the metadata for the active address, never a later navigation.
function maintainReaderHead(...values: Parameters<typeof setMetadata>) {
  const activeUrl = location.href;
  const observer = new MutationObserver(() => {
    if (location.href === activeUrl) setMetadata(...values);
    // Do not observe our own writes, even when a browser normalizes title spacing.
    observer.takeRecords();
  });
  setMetadata(...values);
  observer.observe(document.head, {
    childList: true, subtree: true, characterData: true, attributeFilter: ["content", "href"],
  });
  return () => observer.disconnect();
}

export function useStoryMetadata(briefing: Briefing, story: Story | undefined, mode: ReaderMode) {
  const date = briefing.briefingDate;
  useEffect(() => {
    if (!date || !briefing.productionReady) return;
    const address = new URL(location.href);
    if (story) {
      const href = basePath + storyHref(date, story.id, mode);
      if (address.pathname + address.search + address.hash !== href) history.replaceState(history.state, "", href);
      const description = story.verificationStatus === "VERIFIED" ? story.summary || story.title
        : date + " 발행. 확인이 필요한 내용과 관련 원문을 함께 살펴보세요.";
      return maintainReaderHead(story.title + " | 아침결", description, new URL(href, location.origin).href, "article");
    } else {
      if (address.searchParams.has("story")) {
        address.searchParams.delete("story");
        history.replaceState(history.state, "", address);
      }
      address.hash = "";
      address.search = "?date=" + date;
      const name = mode === "delivery" ? "받은 뉴스" : "전체 뉴스";
      return maintainReaderHead(formatIssueDate(date) + " " + name + " | 아침결",
        briefing.stories.length + "건의 뉴스와 관련 원문을 확인하세요.", address.href, "website");
    }
  }, [story, date, mode, briefing.productionReady, briefing.stories.length]);
}
