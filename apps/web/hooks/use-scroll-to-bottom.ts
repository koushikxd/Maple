import { useCallback, useRef, useState } from "react";

const BOTTOM_THRESHOLD = 30;
const PAUSE_THRESHOLD = 80;

const getDistanceFromBottom = (node: HTMLElement) =>
  node.scrollHeight - node.clientHeight - node.scrollTop;

const getIsNearBottom = (node: HTMLElement) =>
  getDistanceFromBottom(node) < BOTTOM_THRESHOLD;

/**
 * Keeps a scroll container pinned to the bottom as content grows.
 */
export const useScrollToBottom = <T extends HTMLElement>() => {
  const nodeRef = useRef<T | null>(null);
  const [isAtBottom, setIsAtBottom] = useState(true);
  const stickRef = useRef(true);
  const lastScrollTopRef = useRef(0);
  const programmaticScrollRef = useRef(false);
  const cleanupRef = useRef<(() => void) | null>(null);

  const updateScrollState = useCallback((node: T) => {
    const distance = getDistanceFromBottom(node);

    if (
      node.scrollTop < lastScrollTopRef.current &&
      distance > PAUSE_THRESHOLD
    ) {
      stickRef.current = false;
      setIsAtBottom(false);
    } else if (getIsNearBottom(node)) {
      stickRef.current = true;
      setIsAtBottom(true);
    }

    lastScrollTopRef.current = node.scrollTop;
  }, []);

  const scrollToBottom = useCallback(() => {
    const node = nodeRef.current;
    if (!node) {
      return;
    }

    stickRef.current = true;
    setIsAtBottom(true);
    programmaticScrollRef.current = true;
    node.scrollTo({ top: node.scrollHeight, behavior: "smooth" });

    window.setTimeout(() => {
      programmaticScrollRef.current = false;
      updateScrollState(node);
    }, 400);
  }, [updateScrollState]);

  const attach = useCallback(
    (node: T | null) => {
      cleanupRef.current?.();
      cleanupRef.current = null;
      nodeRef.current = node;

      if (!node) {
        return;
      }

      lastScrollTopRef.current = node.scrollTop;

      const pinToBottom = () => {
        if (!stickRef.current) {
          updateScrollState(node);
          return;
        }

        programmaticScrollRef.current = true;
        node.scrollTop = node.scrollHeight;
        window.requestAnimationFrame(() => {
          programmaticScrollRef.current = false;
          updateScrollState(node);
        });
      };

      const onScroll = () => {
        if (programmaticScrollRef.current) return;
        updateScrollState(node);
      };

      node.addEventListener("scroll", onScroll, { passive: true });
      const observer = new ResizeObserver(pinToBottom);
      const observeChildren = () => {
        observer.disconnect();
        observer.observe(node);
        for (const child of node.children) {
          observer.observe(child);
        }
      };
      const mutation = new MutationObserver(() => {
        observeChildren();
        pinToBottom();
      });
      observeChildren();
      mutation.observe(node, { childList: true });
      pinToBottom();

      cleanupRef.current = () => {
        node.removeEventListener("scroll", onScroll);
        observer.disconnect();
        mutation.disconnect();
      };
    },
    [updateScrollState]
  );

  return { ref: attach, isAtBottom, scrollToBottom };
};
