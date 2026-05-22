import { useEffect, useRef } from "react";

type Handler = (data: unknown) => void;

/**
 * Subscribe to one or more named SSE events on /api/events. Reconnects on close.
 */
export function useSSE(handlers: Record<string, Handler>): void {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    let es: EventSource | null = null;
    let cancelled = false;

    function connect() {
      if (cancelled) return;
      es = new EventSource("/api/events");

      es.addEventListener("open", () => {
        // optional: log
      });

      // Register listeners against the live handlersRef so updates work without reconnects.
      const types = Object.keys(handlersRef.current);
      for (const t of types) {
        es!.addEventListener(t, (ev: MessageEvent) => {
          try {
            const data = JSON.parse(ev.data);
            handlersRef.current[t]?.(data);
          } catch {
            handlersRef.current[t]?.(ev.data);
          }
        });
      }

      es.addEventListener("error", () => {
        es?.close();
        es = null;
        if (!cancelled) {
          setTimeout(connect, 2500);
        }
      });
    }

    connect();

    return () => {
      cancelled = true;
      es?.close();
    };
  }, []);
}
