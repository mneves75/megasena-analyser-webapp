/**
 * Two overlapping copy clicks, a bet regeneration, and a delayed feedback timer acting on the
 * generator's clipboard state machine. Every completion and timer carries its generation token.
 */
import { beginCopy, completeCopy, createClipboardState, expireCopy, invalidateCopy } from '../src/client/clipboard.ts';

type Button = 'all' | 'row';

let state = createClipboardState<Button>();
let pendingAll = 0;
let pendingRow = 0;
let timerOne = 0;
let timerTwo = 0;
let activeToken = 0;
let lastRegenGen = 0;
let steps = 0;
let staleShown = false;
let clobbered = false;
let clearedEarly = false;
let stuckActive = false;

export const click = (button: Button) => {
  if (steps >= 3) return;
  if (button === 'all' && pendingAll !== 0) return;
  if (button === 'row' && pendingRow !== 0) return;
  steps++;
  const token = beginCopy(state);
  if (button === 'all') pendingAll = token;
  else pendingRow = token;
};

export const resolve = (button: Button, ok: boolean) => {
  const token = button === 'all' ? pendingAll : pendingRow;
  if (token === 0) return;
  if (button === 'all') pendingAll = 0;
  else pendingRow = 0;

  const prevActive = state.active;
  const prevAnswer = state.answer;
  const feedback = completeCopy(state, token, button, ok);
  if (feedback !== null) {
    if (token <= lastRegenGen) staleShown = true;
    if (token < activeToken) clobbered = true;
    activeToken = token;
    if (timerOne === 0) timerOne = token;
    else timerTwo = token;
  } else if (state.active !== prevActive || state.answer !== prevAnswer) {
    clobbered = true;
  }
};

export const regenerate = () => {
  if (steps >= 3) return;
  steps++;
  invalidateCopy(state);
  lastRegenGen = state.generation;
  activeToken = 0;
};

export const timerFire = (slot: 'one' | 'two') => {
  const token = slot === 'one' ? timerOne : timerTwo;
  if (token === 0) return;
  if (slot === 'one') timerOne = 0;
  else timerTwo = 0;

  const wasActive = state.active !== null;
  const wasDisplayedToken = token === state.activeToken;
  const expired = expireCopy(state, token);
  if (wasDisplayedToken && (!expired || state.active !== null)) stuckActive = true;
  if (expired && wasActive && token !== activeToken) clearedEarly = true;
  if (expired) activeToken = 0;
};

export const neverShowsStaleCopiedAfterRegenerate = () => !staleShown && (state.active === null || activeToken > lastRegenGen);

export const staleResultNeverClobbersNewerCopy = () => !clobbered;

export const staleTimerNeverClearsNewerFeedback = () => !clearedEarly;

export const displayedFeedbackAlwaysExpiresOnItsTimer = () => !stuckActive;

export const activeAndAnswerAgree = () => (state.active === null) === (state.answer === '');
