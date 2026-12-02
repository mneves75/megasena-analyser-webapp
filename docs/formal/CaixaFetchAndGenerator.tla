---------------------- MODULE CaixaFetchAndGenerator ----------------------
EXTENDS Naturals

CONSTANTS MaxFetchAttempts, Backoff, DelayCap, MaxRequestId, FallbackThreshold,
          MaxAttempts, LastResortAttempts
VARIABLES fetch, form, dedup

Vars == <<fetch, form, dedup>>
FetchOutcomes == {"ok", "cached304", "bare304", "permanentError", "retryableError",
                  "timeout", "networkError"}
FetchTerminal == {"doneOk", "done304", "nonRetryable", "exhausted"}
DedupPhases == {"strategy", "fallback", "lastResort", "accepted", "exhausted"}
DedupTerminal == {"accepted", "exhausted"}

Init ==
  /\ fetch = [phase |-> "attempt", index |-> 0, delay |-> 0, outcome |-> "none"]
  /\ form = [phase |-> "idle", id |-> 0, result |-> 0]
  /\ dedup = [phase |-> "strategy", index |-> 0, fallback |-> FALSE, source |-> "strategy"]

CappedDelay(index, retryAfter, jitter) ==
  LET uncapped == IF retryAfter > 0 THEN retryAfter ELSE Backoff^(index + 1) + jitter
  IN IF uncapped > DelayCap THEN DelayCap ELSE uncapped

FetchAttempt(outcome, retryAfter, jitter) ==
  /\ fetch.phase = "attempt"
  /\ LET picked ==
          CASE outcome = "ok" -> "doneOk"
            [] outcome = "cached304" -> "done304"
            [] outcome \in {"bare304", "permanentError"} -> "nonRetryable"
            [] fetch.index = MaxFetchAttempts - 1 -> "exhausted"
            [] OTHER -> "wait"
     IN fetch' =
          [phase |-> picked,
           index |-> IF picked = "wait" THEN fetch.index + 1 ELSE fetch.index,
           delay |-> IF picked = "wait" THEN
                       CappedDelay(fetch.index, IF outcome = "retryableError" THEN retryAfter ELSE 0, jitter)
                     ELSE 0,
           outcome |-> outcome]
  /\ UNCHANGED <<form, dedup>>

ResumeFetch == /\ fetch.phase = "wait" /\ fetch' = [fetch EXCEPT !.phase = "attempt"]
               /\ UNCHANGED <<form, dedup>>

RunAttempt ==
  \E outcome \in FetchOutcomes, retryAfter \in {0, 1, DelayCap + 1}, jitter \in {0, 1} :
    FetchAttempt(outcome, retryAfter, jitter)

Submit ==
  /\ form.id < MaxRequestId
  /\ form' = [form EXCEPT !.phase = "submitting", !.id = @ + 1]
  /\ UNCHANGED <<fetch, dedup>>

Reply(id, ok) ==
  /\ IF form.phase # "submitting" \/ id # form.id
        THEN UNCHANGED form
        ELSE form' = [form EXCEPT !.phase = IF ok THEN "ready" ELSE "error",
                                  !.result = IF ok THEN id ELSE @]
  /\ UNCHANGED <<fetch, dedup>>

Cancel ==
  /\ form' = [form EXCEPT !.phase = IF form.result = 0 THEN "idle" ELSE "ready"]
  /\ UNCHANGED <<fetch, dedup>>

ResolveForm == (form.phase = "submitting") /\ (Cancel \/ Reply(form.id, TRUE) \/ Reply(form.id, FALSE))

DedupStep(unique) ==
  /\ dedup.phase \notin DedupTerminal
  /\ LET next == dedup.index + 1
         phase ==
           CASE unique -> "accepted"
             [] dedup.phase = "lastResort" ->
                  IF next >= LastResortAttempts THEN "exhausted" ELSE "lastResort"
             [] next >= MaxAttempts -> "lastResort"
             [] next >= FallbackThreshold -> "fallback"
             [] OTHER -> "strategy"
     IN dedup' =
          [phase |-> phase,
           index |-> IF phase \in DedupTerminal \/ (phase = "lastResort" /\ dedup.phase # "lastResort")
                     THEN 0 ELSE next,
           fallback |-> IF unique THEN dedup.fallback ELSE phase \in {"fallback", "lastResort"},
           source |-> dedup.phase]
  /\ UNCHANGED <<fetch, form>>

Next ==
  \/ RunAttempt \/ ResumeFetch \/ Submit \/ Cancel
  \/ \E id \in 0..MaxRequestId, ok \in BOOLEAN : Reply(id, ok)
  \/ \E unique \in BOOLEAN : DedupStep(unique)

Spec ==
  /\ Init /\ [][Next]_Vars
  /\ WF_Vars(RunAttempt) /\ WF_Vars(ResumeFetch) /\ WF_Vars(ResolveForm)
  /\ WF_Vars(\E unique \in BOOLEAN : DedupStep(unique))

Types ==
  /\ fetch \in [phase : FetchTerminal \cup {"attempt", "wait"}, index : 0..(MaxFetchAttempts - 1),
                delay : 0..DelayCap, outcome : FetchOutcomes \cup {"none"}]
  /\ form \in [phase : {"idle", "submitting", "ready", "error"},
               id : 0..MaxRequestId, result : 0..MaxRequestId]
  /\ dedup \in [phase : DedupPhases, index : 0..MaxAttempts, fallback : BOOLEAN,
                source : DedupPhases]

OnlyCached304 == fetch.phase = "done304" => fetch.outcome = "cached304"
RetryBounds == /\ fetch.phase = "wait" => fetch.delay \in 1..DelayCap
               /\ fetch.phase = "exhausted" => fetch.index = MaxFetchAttempts - 1
FormFence == /\ form.result <= form.id
             /\ form.phase = "ready" => form.result > 0
FallbackHonesty == dedup.phase = "accepted" => (dedup.fallback = (dedup.source # "strategy"))
FetchTerminates == <>(fetch.phase \in FetchTerminal)
FormSettles == (form.phase = "submitting") ~> (form.phase # "submitting")
DedupTerminates == <>(dedup.phase \in DedupTerminal)
=============================================================================
