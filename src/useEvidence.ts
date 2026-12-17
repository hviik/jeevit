import { useLayoutEffect, useState, type RefObject } from "react";
import type { Decision } from "../shared/deals";
import type { Key } from "../shared/terms";

function centerPassage(pane: HTMLElement, key: Key) {
  const passages = [...pane.querySelectorAll(`[data-source~="${key}"]`)];
  if (!passages.length) return;

  const bounds = passages.map((passage) => passage.getBoundingClientRect());
  const top = Math.min(...bounds.map((rect) => rect.top));
  const bottom = Math.max(...bounds.map((rect) => rect.bottom));
  const pageScroll = getComputedStyle(pane).overflowY === "visible";
  // At short mobile heights the email flows in the document.
  const scroller = pageScroll ? document.documentElement : pane;
  const viewportTop = pageScroll ? 0 : pane.getBoundingClientRect().top;
  const height = scroller.clientHeight;
  if (top >= viewportTop && bottom <= viewportTop + height) return;

  const centered =
    scroller.scrollTop + (top + bottom - height) / 2 - viewportTop;
  scroller.scrollTo({
    top: Math.max(0, Math.min(centered, scroller.scrollHeight - height)),
    behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "instant"
      : "smooth",
  });
}

export function useEvidence(
  article: RefObject<HTMLElement | null>,
  decision: Decision | undefined,
) {
  const [active, setActive] = useState<Key>();

  useLayoutEffect(() => {
    setActive(undefined);
    const pane = article.current;
    if (!pane || !decision) return;

    let hovered: Key | undefined;
    let revealed: Key | undefined;
    let focused: Key | undefined;
    let timer: number | undefined;
    let pointer: { x: number; y: number } | undefined;

    function field(target: EventTarget | null) {
      if (!(target instanceof Element)) return;
      const row = target.closest<HTMLElement>("[data-evidence-key]");
      if (row?.closest("article") === pane)
        return row.dataset.evidenceKey as Key;
    }

    function hover(next: Key | undefined) {
      if (next === hovered) return;
      hovered = next;
      window.clearTimeout(timer);
      if (next) {
        timer = window.setTimeout(() => {
          revealed = next;
          setActive(next);
        }, 100);
      } else {
        revealed = undefined;
        setActive(focused);
      }
    }

    function move(event: PointerEvent) {
      if (event.pointerType === "touch") return;
      // Scrolling can retarget events under a stationary pointer.
      if (pointer?.x === event.clientX && pointer.y === event.clientY) return;
      pointer = { x: event.clientX, y: event.clientY };
      hover(field(event.target));
    }

    function leave() {
      pointer = undefined;
      hover(undefined);
    }

    function focus(event: FocusEvent) {
      focused = field(event.target);
      if (!focused) return;
      window.clearTimeout(timer);
      hovered = revealed;
      setActive(focused);
    }

    function blur(event: FocusEvent) {
      if (!field(event.target)) return;
      focused = undefined;
      setActive(revealed);
    }

    document.addEventListener("pointermove", move);
    document.documentElement.addEventListener("pointerleave", leave);
    pane.addEventListener("focusin", focus);
    pane.addEventListener("focusout", blur);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", leave);
      pane.removeEventListener("focusin", focus);
      pane.removeEventListener("focusout", blur);
    };
  }, [article, decision]);

  useLayoutEffect(() => {
    if (active && article.current) centerPassage(article.current, active);
  }, [active, article]);

  return active;
}
