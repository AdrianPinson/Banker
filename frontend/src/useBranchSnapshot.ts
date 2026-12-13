import { useCallback, useEffect, useRef, useState } from "react";
import { snapshot } from "./api";
import type { Snapshot } from "./types";

const empty: Snapshot = { accounts: [], queue: [], revision: -1, open: false };

// One outstanding read and at most one queued pass, even during bursts of events.
export function useBranchSnapshot() {
  const [data, setData] = useState(empty);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [live, setLive] = useState(false);
  const [connectionError, setConnectionError] = useState("");
  const [updated, setUpdated] = useState<Date | null>(null);
  const current = useRef(-1);
  const announced = useRef(-1);
  const request = useRef<AbortController | null>(null);
  const queued = useRef(false);

  const refresh = useCallback(async () => {
    if (request.current) {
      queued.current = true;
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setRefreshing(true);
    try {
      do {
        queued.current = false;
        try {
          const result = await snapshot(controller.signal);
          if (controller.signal.aborted) return;
          current.current = result.revision;
          // A revision can arrive between opening the stream and receiving the first snapshot.
          if (announced.current > result.revision) queued.current = true;
          announced.current = -1;
          setData(result);
          setConnectionError("");
          setUpdated(new Date());
        } catch {
          if (controller.signal.aborted) return;
          setConnectionError(
            "Unable to refresh the branch. Actions are paused until the connection is restored.",
          );
        }
      } while (queued.current);
    } finally {
      if (request.current === controller) {
        request.current = null;
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    void refresh();
    const focus = () => void refresh();
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible" && !request.current) focus();
    }, 10000);
    window.addEventListener("focus", focus);
    const stream = new EventSource("/api/events");
    stream.onopen = () => setLive(true);
    stream.onerror = () => setLive(false);
    stream.addEventListener("revision", (event) => {
      setLive(true);
      // The stream sends an initial revision on each connection.
      if (
        Number(event.lastEventId) !== current.current ||
        current.current === -1
      ) {
        if (request.current) {
          announced.current = Number(event.lastEventId);
          return;
        }
        void refresh();
      }
    });
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", focus);
      stream.close();
      request.current?.abort();
      request.current = null;
    };
  }, [refresh]);
  return { data, loading, refreshing, live, connectionError, updated, refresh };
}
