---------------------- MODULE CaixaFetchAndGenerator ----------------------
EXTENDS Naturals

CONSTANTS MaxFetchAttempts, Backoff, DelayCap, MaxRequestId
VARIABLES fetch, form

Vars == <<fetch, form>>
FetchOutcomes == {"ok", "permanentError", "retryableError", "timeout", "networkError"}
FetchTerminal == {"doneOk", "nonRetryable", "exhausted"}

Init ==
  /\ fetch = [phase |-> "attempt", index |-> 0, delay |-> 0, outcome |-> "none"]
  /\ form = [phase |-> "idle", id |-> 0, result |-> 0]

CappedDelay(index, retryAfter, jitter) ==
  LET uncapped == IF retryAfter > 0 THEN retryAfter ELSE Backoff^(index + 1) + jitter
  IN IF uncapped > DelayCap THEN DelayCap ELSE uncapped

FetchAttempt(outcome, retryAfter, jitter) ==
  /\ fetch.phase = "attempt"
  /\ LET picked ==
          CASE outcome = "ok" -> "doneOk"
            [] outcome = "permanentError" -> "nonRetryable"
            [] fetch.index = MaxFetchAttempts - 1 -> "exhausted"
            [] OTHER -> "wait"
     IN fetch' =
          [phase |-> picked,
           index |-> IF picked = "wait" THEN fetch.index + 1 ELSE fetch.index,
           delay |-> IF picked = "wait" THEN
                       CappedDelay(fetch.index, IF outcome = "retryableError" THEN retryAfter ELSE 0, jitter)
                     ELSE 0,
           outcome |-> outcome]
  /\ UNCHANGED form

ResumeFetch == /\ fetch.phase = "wait" /\ fetch' = [fetch EXCEPT !.phase = "attempt"]
               /\ UNCHANGED form

RunAttempt ==
  \E outcome \in FetchOutcomes, retryAfter \in {0, 1, DelayCap + 1}, jitter \in {0, 1} :
    FetchAttempt(outcome, retryAfter, jitter)

Submit ==
  /\ form.id < MaxRequestId
  /\ form' = [form EXCEPT !.phase = "submitting", !.id = @ + 1]
  /\ UNCHANGED fetch

Reply(id, ok) ==
  /\ IF form.phase # "submitting" \/ id # form.id
        THEN UNCHANGED form
        ELSE form' = [form EXCEPT !.phase = IF ok THEN "ready" ELSE "error",
                                  !.result = IF ok THEN id ELSE @]
  /\ UNCHANGED fetch

Cancel ==
  /\ form' = [form EXCEPT !.phase = IF form.result = 0 THEN "idle" ELSE "ready"]
  /\ UNCHANGED fetch

ResolveForm == (form.phase = "submitting") /\ (Cancel \/ Reply(form.id, TRUE) \/ Reply(form.id, FALSE))

Next ==
  \/ RunAttempt \/ ResumeFetch \/ Submit \/ Cancel
  \/ \E id \in 0..MaxRequestId, ok \in BOOLEAN : Reply(id, ok)

Spec ==
  /\ Init /\ [][Next]_Vars
  /\ WF_Vars(RunAttempt) /\ WF_Vars(ResumeFetch) /\ WF_Vars(ResolveForm)

Types ==
  /\ fetch \in [phase : FetchTerminal \cup {"attempt", "wait"}, index : 0..(MaxFetchAttempts - 1),
                delay : 0..DelayCap, outcome : FetchOutcomes \cup {"none"}]
  /\ form \in [phase : {"idle", "submitting", "ready", "error"},
               id : 0..MaxRequestId, result : 0..MaxRequestId]

PermanentErrorStops == fetch.outcome = "permanentError" => fetch.phase = "nonRetryable"
RetryBounds == /\ fetch.phase = "wait" => fetch.delay \in 1..DelayCap
               /\ fetch.phase = "exhausted" => fetch.index = MaxFetchAttempts - 1
FormFence == /\ form.result <= form.id
             /\ form.phase = "ready" => form.result > 0
FetchTerminates == <>(fetch.phase \in FetchTerminal)
FormSettles == (form.phase = "submitting") ~> (form.phase # "submitting")
=============================================================================
