import { useEffect, useRef } from "react";

/**
 * Keeps a scroll container pinned to the bottom as content grows — e.g. a chat
 * transcript that should reveal the newest turn. Smoothly scrolls to the end
 * whenever `dependency` changes, and returns the ref to attach to the
 * scrollable element.
 *
 * Scrolling is an imperative DOM sync with no declarative equivalent, so the
 * effect here is the intended escape hatch (see the no-useEffect guidance):
 * it is isolated behind one named hook, with a single explicit dependency,
 * rather than copy-pasted into every transcript surface.
 */
export const useScrollToBottom = <T extends HTMLElement>(
  dependency: unknown
) => {
  const ref = useRef<T>(null);

  useEffect(() => {
    const node = ref.current;
    node?.scrollTo({ top: node.scrollHeight, behavior: "smooth" });
  }, [dependency]);

  return ref;
};
