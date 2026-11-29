import { stepSubprocessShutdown, type SubprocessPhase } from '@/lib/state-machines/subprocess-fsm';

export interface ManagedSubprocess {
  readonly exited: Promise<number | null>;
  kill(signal?: NodeJS.Signals | number): void;
}

export interface StopSubprocessOptions {
  label: string;
  graceMs: number;
  terminateSignal?: NodeJS.Signals;
  forceSignal?: NodeJS.Signals;
  log?: (message: string) => void;
  warn?: (message: string) => void;
}

export type StopSubprocessResult = 'exited' | 'force-killed';

function waitForExit(processRef: ManagedSubprocess, timeoutMs: number): Promise<'EXITED' | 'GRACE_TIMEOUT'> {
  return Promise.race([
    processRef.exited.then(() => 'EXITED' as const),
    new Promise<'GRACE_TIMEOUT'>((resolve) => setTimeout(() => resolve('GRACE_TIMEOUT'), timeoutMs)),
  ]);
}

export async function stopSubprocess(
  processRef: ManagedSubprocess,
  {
    label,
    graceMs,
    terminateSignal = 'SIGTERM',
    forceSignal = 'SIGKILL',
    log = console.log,
    warn = console.warn,
  }: StopSubprocessOptions
): Promise<StopSubprocessResult> {
  let phase: SubprocessPhase = 'running';

  const start = stepSubprocessShutdown(phase, 'STOP_REQUESTED');
  phase = start.phase;
  log(`Stopping ${label}...`);
  if (start.effect === 'send_terminate') processRef.kill(terminateSignal);

  const firstOutcome = stepSubprocessShutdown(phase, await waitForExit(processRef, graceMs));
  phase = firstOutcome.phase;
  if (phase === 'exited') {
    log(`[OK] ${label} stopped`);
    return 'exited';
  }

  warn(`${label} did not stop within ${graceMs}ms, forcing shutdown...`);
  if (firstOutcome.effect === 'send_force_kill') processRef.kill(forceSignal);
  await processRef.exited;
  phase = stepSubprocessShutdown(phase, 'EXITED').phase;
  log(`[OK] ${label} force-stopped`);
  return phase === 'force_killed' ? 'force-killed' : 'exited';
}
