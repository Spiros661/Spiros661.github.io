/**
 * The work the equity Web Worker can do. Kept separate from the worker file so the
 * same code can run on the main thread if Workers are unavailable.
 */
import { convergencePaths, mulberry32, parseCard, simulateEquity } from './equity';

export interface DealJob {
  kind: 'deal';
  hole: string[];
  board: string[];
  seed: number;
  trials: number;
  truthTrials: number;
  paths: number;
  trialsPerPath: number;
  samples: number;
}

export interface HeadToHeadJob {
  kind: 'h2h';
  hands: string[][];
  /** Cards revealed on each street (cumulative board = concat of streets so far). */
  streets: string[][];
  seed: number;
  trials: number;
}

export type EquityJob = DealJob | HeadToHeadJob;

export interface DealResult {
  /** Hero equity vs a random hand on each street: preflop, flop, turn, river. */
  streets: number[];
  /** Preflop equity from the big run, used as the "true" line in the convergence plot. */
  truth: number;
  paths: number;
  samples: number;
  trialsPerPath: number;
  estimates: Float32Array;
  checkpoints: Int32Array;
  ms: number;
}

export interface HeadToHeadResult {
  /** equities[street][player] */
  equities: number[][];
}

export function runJob(job: EquityJob): DealResult | HeadToHeadResult {
  const t0 = performance.now();
  if (job.kind === 'deal') {
    const rng = mulberry32(job.seed);
    const hole = job.hole.map(parseCard);
    const board = job.board.map(parseCard);
    const streetBoards = [[], board.slice(0, 3), board.slice(0, 4), board.slice(0, 5)];
    const truth = simulateEquity([hole, null], [], job.truthTrials, rng)[0];
    const streets = streetBoards.map((b, i) =>
      i === 0 ? truth : simulateEquity([hole, null], b, job.trials, rng)[0],
    );
    const { estimates, checkpoints } = convergencePaths(hole, [], job.paths, job.trialsPerPath, job.samples, rng);
    return {
      streets,
      truth,
      paths: job.paths,
      samples: job.samples,
      trialsPerPath: job.trialsPerPath,
      estimates,
      checkpoints,
      ms: performance.now() - t0,
    };
  }
  const rng = mulberry32(job.seed);
  const hands = job.hands.map((h) => h.map(parseCard));
  const board: number[] = [];
  const equities = job.streets.map((cards) => {
    board.push(...cards.map(parseCard));
    return simulateEquity(hands, board.slice(), job.trials, rng);
  });
  return { equities };
}
