"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import styles from "./ArticleNavigation.module.css";

type Stop = { label: string; target: HTMLElement };

// The URL identifies the article. Section changes should not add history entries.
export function visitArticleSection(target: HTMLElement) {
  if (target instanceof HTMLDetailsElement) target.open = true;
  const focus = target.querySelector<HTMLElement>(":scope > summary") ?? target;
  if (!focus.hasAttribute("tabindex") && !focus.matches("summary")) focus.tabIndex = -1;
  focus.focus({ preventScroll: true });
  if (target.matches("article")) window.scrollTo({ top: 0, behavior: "instant" });
  else target.scrollIntoView({ block: "start", behavior: "instant" });
}

export function ArticleNavigation({ storyId, back, children, className }: {
  storyId: number;
  back: ReactNode;
  children: ReactNode;
  className: string;
}) {
  const bar = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const outline = useRef<HTMLDivElement>(null);
  const progress = useRef<HTMLSpanElement>(null);
  const [stops, setStops] = useState<Stop[]>([]);
  const [current, setCurrent] = useState(0);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const article = document.getElementById("news-" + storyId);
    const tools = bar.current;
    if (!article || !tools) return;
    let sections: HTMLElement[] = [];
    function updateSections() {
      if (!article) return;
      const next = [...article.querySelectorAll<HTMLElement>("[data-reading-section]")];
      if (next.length === sections.length && next.every((element, i) => element === sections[i])) return;
      sections = next;
      setStops([{ label: "기사 처음", target: article }, ...sections.map(target => ({
        label: target.dataset.readingSection || "", target,
      }))]);
    }
    let frame = requestAnimationFrame(measure);
    function measure() {
      frame = 0;
      if (!article || !tools) return;
      updateSections();
      const box = article.getBoundingClientRect();
      const height = tools.offsetHeight;
      // Large text can wrap the toolbar. Give that space back to the article.
      const compact = height <= Math.min(96, innerHeight * .24);
      tools.dataset.sticky = String(compact);
      const top = compact ? height : 0;
      const distance = box.height - (innerHeight - top);
      const ratio = distance <= 0 ? 1 : Math.max(0, Math.min(1, (top - box.top) / distance));
      if (progress.current) progress.current.style.transform = "scaleX(" + ratio + ")";
      const line = top + Math.min(120, innerHeight * .2);
      let index = 0;
      for (const section of sections) {
        if (section.getBoundingClientRect().top > line) break;
        index++;
      }
      setCurrent(box.top < top && box.bottom <= innerHeight + 1 ? sections.length : index);
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(measure);
    }
    const observer = new ResizeObserver(schedule);
    observer.observe(article);
    observer.observe(tools);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [storyId]);

  useEffect(() => {
    if (!open) return;
    function dismiss(event: Event) {
      const target = event.target;
      if (!(target instanceof Node) || !outline.current || outline.current.contains(target)) return;
      // WebKit focuses the public reader's tabindex=-1 ancestor between
      // pointerdown and click. Outside taps are already handled on pointerdown.
      if (event.type === "focusin" && target.contains(outline.current)) return;
      setOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, [open]);

  const hasOutline = stops.length >= 3;
  return <div ref={bar} className={styles.tools} onKeyDown={event => {
    if (open && event.key === "Escape") {
      setOpen(false);
      toggle.current?.focus({ preventScroll: true });
    }
  }}>
    <div className={className}>
      {back}
      {hasOutline && <div className={styles.outline} ref={outline}>
        <button type="button" ref={toggle} className={styles.toggle} aria-expanded={open}
          aria-controls="article-outline" onClick={event => {
            // A tap on a WebKit button may leave keyboard focus in the article.
            event.currentTarget.focus({ preventScroll: true });
            setOpen(!open);
          }}>
          목차 <ChevronDown size={15} aria-hidden="true" />
        </button>
        <nav id="article-outline" aria-label="기사 목차" data-open={open} className={styles.sections}>
          <strong>이 기사에서</strong>
          {stops.map(({ label, target }, i) => <button type="button" key={label} aria-current={current === i ? "location" : undefined}
            onClick={() => { setOpen(false); visitArticleSection(target); }}>
            {label}
          </button>)}
        </nav>
      </div>}
      {children}
    </div>
    <span className={styles.progress} aria-hidden="true" ref={progress} />
  </div>;
}
