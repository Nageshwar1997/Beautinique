// The measure's probe, loaded before the gateway by `NODE_OPTIONS=--import` in the measure's own
// container only (infra/memory.compose.yaml, D-525); live's start command never loads it.
import { processProbeDeps, startProbe } from '../src/memory-probe.ts';

startProbe(processProbeDeps());
