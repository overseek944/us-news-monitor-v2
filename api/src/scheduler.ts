import cron from "node-cron";
import { ingestAll } from "./ingest.js";

const POLL_INTERVAL_SECONDS = parseInt(process.env.POLL_INTERVAL_SECONDS ?? "300", 10);

let running = false;
let timer: ReturnType<typeof setInterval> | null = null;

export function startScheduler(): void {
  if (timer) return;
  console.log(`[scheduler] starting · interval=${POLL_INTERVAL_SECONDS}s`);

  // Use setInterval rather than node-cron to support sub-minute intervals cleanly.
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const r = await ingestAll();
      if (r.newArticles > 0) {
        console.log(`[scheduler] +${r.newArticles} articles across ${r.tickers} tickers`);
      }
    } catch (e) {
      console.error("[scheduler] tick failed:", (e as Error).message);
    } finally {
      running = false;
    }
  };

  timer = setInterval(tick, POLL_INTERVAL_SECONDS * 1000);
  void tick(); // first run immediate
}

export function stopScheduler(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

// silence "unused" warning until we wire cron-style triggers
void cron;
