----------------------------- MODULE retention -----------------------------
(***************************************************************************)
(* The request records of versions 1 and 2 and the daily alarm that        *)
(* deletes them (src/retention.ts). A release may bring version 3, take it *)
(* back and bring it again; the storage and its one alarm stay the same.   *)
(*                                                                         *)
(* The promises: no record goes before its time, and once version 3 stays, *)
(* every record goes and the object is never woken again.                  *)
(*                                                                         *)
(* Left out: the queries (tests/retention.test.ts runs them on SQLite) and *)
(* the length of a day. Cloudflare repeats a failed alarm six times, here  *)
(* only MaxRepeats times, because one more failure adds nothing new.       *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS MaxRepeats, MaxReleases

\* The days each table keeps a record: 400, 30 and one minute, shortened but in the same order.
Kept == [audit_logs |-> 2, log_events |-> 1, rate_limit_windows |-> 0]
Tables == DOMAIN Kept

VARIABLES
  records,   \* for each table, how many days each record still has
  alarm,     \* "today", "tomorrow" or "none"
  handler,   \* "idle", "started" (nothing stored yet) or "planned" (the next day is stored)
  repeats,   \* how many times the alarm being answered has failed
  version,   \* the one running, 2 or 3
  releases   \* how many times it changed

vars == <<records, alarm, handler, repeats, version, releases>>

Empty == \A t \in Tables : records[t] = {}
Expired(t) == {d \in records[t] : d = 0}

TypeOK ==
  /\ \A t \in Tables : records[t] \subseteq 0..Kept[t]
  /\ alarm \in {"today", "tomorrow", "none"}
  /\ handler \in {"idle", "started", "planned"}
  /\ repeats \in 0..MaxRepeats
  /\ version \in {2, 3}
  /\ releases \in 0..MaxReleases

\* With its daily refresh turned off, as in staging, version 2 leaves no alarm.
Init ==
  /\ records = [t \in Tables |-> {}]
  /\ alarm \in {"tomorrow", "none"}
  /\ handler = "idle"
  /\ repeats = 0
  /\ version = 2
  /\ releases = 0

\* Version 2 records a request in one table or more.
Visit ==
  /\ version = 2
  /\ \E written \in SUBSET Tables :
       records' = [t \in Tables |-> IF t \in written THEN records[t] \union {Kept[t]} ELSE records[t]]
  /\ UNCHANGED <<alarm, handler, repeats, version, releases>>

\* A day passes.
Night ==
  /\ records' = [t \in Tables |-> {IF d = 0 THEN 0 ELSE d - 1 : d \in records[t]}]
  /\ alarm' = IF alarm = "tomorrow" THEN "today" ELSE alarm
  /\ UNCHANGED <<handler, repeats, version, releases>>

\* Cloudflare calls alarm(), and that uses the alarm up.
Ring ==
  /\ alarm = "today" /\ handler = "idle"
  /\ alarm' = "none" /\ handler' = "started" /\ repeats' = 0
  /\ UNCHANGED <<records, version, releases>>

\* alarm() first plans the next day.
Plan ==
  /\ handler = "started"
  /\ alarm' = "tomorrow" /\ handler' = "planned"
  /\ UNCHANGED <<records, repeats, version, releases>>

\* It failed before that was stored. Cloudflare calls it again, but not for ever.
PlanFails ==
  /\ handler = "started"
  /\ IF repeats < MaxRepeats
       THEN repeats' = repeats + 1 /\ UNCHANGED handler
       ELSE repeats' = 0 /\ handler' = "idle"
  /\ UNCHANGED <<records, alarm, version, releases>>

\* Then it deletes what expired and, when nothing is left, the alarm too: one write to the storage.
Clean ==
  /\ handler = "planned"
  /\ records' = [t \in Tables |-> records[t] \ Expired(t)]
  /\ alarm' = IF version = 3 /\ (\A t \in Tables : records'[t] = {}) THEN "none" ELSE alarm
  /\ handler' = "idle"
  /\ UNCHANGED <<repeats, version, releases>>

\* A query failed, with the tables before it already clean, or the object died and
\* Cloudflare may call alarm() again from the start.
CleanFails ==
  /\ handler = "planned"
  /\ \E done \in SUBSET Tables :
       records' = [t \in Tables |-> IF t \in done THEN records[t] \ Expired(t) ELSE records[t]]
  /\ handler' \in {"idle", "started"}
  /\ UNCHANGED <<alarm, repeats, version, releases>>

\* GET /api/health calls nextCleanup(), which plans an alarm that is missing.
Health ==
  /\ version = 3 /\ alarm = "none" /\ ~Empty
  /\ alarm' = "tomorrow"
  /\ UNCHANGED <<records, handler, repeats, version, releases>>

\* A release or a rollback. Version 3 finds the alarm that was left. Version 2 plans one when it
\* starts, or with its daily refresh turned off deletes the one there is.
Release ==
  /\ releases < MaxReleases
  /\ version' = IF version = 2 THEN 3 ELSE 2
  /\ releases' = releases + 1
  /\ alarm' \in IF version = 3 THEN {alarm, "tomorrow", "none"} ELSE {alarm}
  /\ UNCHANGED <<records, handler, repeats>>

Next == Visit \/ Night \/ Ring \/ Plan \/ PlanFails \/ Clean \/ CleanFails \/ Health \/ Release

\* Days pass, alarms ring, and what may fail does not fail every time. Somebody asks
\* /api/health again and again: every release does (scripts/verify-live.ts).
Fair ==
  /\ WF_vars(Night) /\ WF_vars(Ring) /\ WF_vars(Plan \/ PlanFails) /\ WF_vars(Clean \/ CleanFails)
  /\ SF_vars(Plan) /\ SF_vars(Clean) /\ SF_vars(Health)

Spec == Init /\ [][Next]_vars /\ Fair

\* A record leaves its table only with no days left.
NothingEarly == [][\A t \in Tables : \A d \in records[t] : d > 0 => (d \in records'[t] \/ d - 1 \in records'[t])]_vars

\* Once version 3 stays, everything goes and nothing wakes the object again.
AllGone == <>[](version = 3) => <>[](Empty /\ alarm = "none" /\ handler = "idle")
=============================================================================
