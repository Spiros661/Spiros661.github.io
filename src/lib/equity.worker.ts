/**
 * Runs Monte Carlo jobs off the main thread so scrolling and the 3D scene never stutter.
 */
import { runJob, type EquityJob } from './equityJobs';

const ctx = self as unknown as {
  postMessage(message: unknown, transfer?: Transferable[]): void;
  onmessage: ((e: MessageEvent<{ id: number; job: EquityJob }>) => void) | null;
};

ctx.onmessage = (e) => {
  const { id, job } = e.data;
  try {
    const result = runJob(job);
    const transfer: Transferable[] = 'estimates' in result ? [result.estimates.buffer, result.checkpoints.buffer] : [];
    ctx.postMessage({ id, result }, transfer);
  } catch (err) {
    ctx.postMessage({ id, error: String(err) });
  }
};
