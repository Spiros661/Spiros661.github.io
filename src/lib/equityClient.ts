import type { DealJob, DealResult, EquityJob, HeadToHeadJob, HeadToHeadResult } from './equityJobs';

let worker: Worker | null = null;
let workerFailed = false;
let seq = 0;
const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();

function getWorker(): Worker | null {
  if (worker || workerFailed) return worker;
  try {
    // Vite bundles this file as a separate module worker.
    worker = new Worker(new URL('./equity.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ id: number; result?: unknown; error?: string }>) => {
      const p = pending.get(e.data.id);
      if (!p) return;
      pending.delete(e.data.id);
      if (e.data.error) p.reject(new Error(e.data.error));
      else p.resolve(e.data.result);
    };
    worker.onerror = () => {
      workerFailed = true;
      for (const p of pending.values()) p.reject(new Error('Equity worker failed'));
      pending.clear();
    };
  } catch {
    workerFailed = true;
  }
  return worker;
}

async function run(job: EquityJob): Promise<unknown> {
  const w = getWorker();
  if (w) {
    try {
      return await new Promise((resolve, reject) => {
        const id = ++seq;
        pending.set(id, { resolve, reject });
        w.postMessage({ id, job });
      });
    } catch {
      /* fall through to main-thread fallback */
    }
  }
  const { runJob } = await import('./equityJobs');
  return runJob(job);
}

export const runDeal = (job: Omit<DealJob, 'kind'>) => run({ kind: 'deal', ...job }) as Promise<DealResult>;
export const runHeadToHead = (job: Omit<HeadToHeadJob, 'kind'>) =>
  run({ kind: 'h2h', ...job }) as Promise<HeadToHeadResult>;
