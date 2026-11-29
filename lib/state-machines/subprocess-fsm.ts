/**
 * Explicit pure state machine for graceful subprocess shutdown with bounded
 * grace period and forced SIGKILL escalation.
 */

export type SubprocessPhase =
  | 'running'
  | 'terminating'
  | 'force_killing'
  | 'exited'
  | 'force_killed';

export type SubprocessEvent = 'STOP_REQUESTED' | 'EXITED' | 'GRACE_TIMEOUT';

export type SubprocessEffect = 'send_terminate' | 'send_force_kill' | 'none';

export function stepSubprocessShutdown(
  phase: SubprocessPhase,
  event: SubprocessEvent
): { readonly phase: SubprocessPhase; readonly effect: SubprocessEffect } {
  switch (phase) {
    case 'running':
      if (event === 'STOP_REQUESTED') return { phase: 'terminating', effect: 'send_terminate' };
      if (event === 'EXITED') return { phase: 'exited', effect: 'none' };
      return { phase: 'running', effect: 'none' };
    case 'terminating':
      if (event === 'EXITED') return { phase: 'exited', effect: 'none' };
      if (event === 'GRACE_TIMEOUT') return { phase: 'force_killing', effect: 'send_force_kill' };
      return { phase: 'terminating', effect: 'none' };
    case 'force_killing':
      if (event === 'EXITED') return { phase: 'force_killed', effect: 'none' };
      return { phase: 'force_killing', effect: 'none' };
    case 'exited':
    case 'force_killed':
      return { phase, effect: 'none' };
  }
}
