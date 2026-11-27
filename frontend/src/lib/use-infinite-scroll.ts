"use client";

import { useEffect, useRef, type RefObject } from "react";

interface UseInfiniteScrollOptions {
  hasMore: boolean;
  loading: boolean;
  onLoadMore: () => void;
  rootRef?: RefObject<HTMLElement | null>;
  rootMargin?: string;
  enabled?: boolean;
}

export function useInfiniteScroll({
  hasMore,
  loading,
  onLoadMore,
  rootRef,
  rootMargin = "240px",
  enabled = true,
}: UseInfiniteScrollOptions): RefObject<HTMLDivElement | null> {
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const callbackRef = useRef(onLoadMore);
  callbackRef.current = onLoadMore;

  useEffect(() => {
    if (!enabled || !hasMore || loading) {
      return;
    }
    const sentinel = sentinelRef.current;
    if (!sentinel || typeof IntersectionObserver === "undefined") {
      return;
    }

    const rootElement = rootRef ? rootRef.current : null;
    let triggeredInCycle = false;

    const observer = new IntersectionObserver(
      (entries) => {
        if (triggeredInCycle) {
          return;
        }
        const isVisible = entries.some((entry) => entry.isIntersecting);
        if (isVisible) {
          triggeredInCycle = true;
          callbackRef.current();
        }
      },
      {
        root: rootElement,
        rootMargin,
        threshold: 0,
      }
    );

    observer.observe(sentinel);
    return () => {
      observer.disconnect();
    };
  }, [enabled, hasMore, loading, rootRef, rootMargin]);

  return sentinelRef;
}
