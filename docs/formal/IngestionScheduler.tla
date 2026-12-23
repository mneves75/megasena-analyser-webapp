----------------------- MODULE IngestionScheduler -----------------------
EXTENDS Integers

CONSTANTS Day, MaxTime, MaxRevision, MaxRetries
VARIABLES enabled, now, journal, native, retry, reservation, phase

Vars == <<enabled, now, journal, native, retry, reservation, phase>>
None == [kind |-> "none", due |-> 0, rev |-> 0]
NextDaily == (now \div Day + 1) * Day
NativeAbsent == -1
NoReservation == -1
NewJournal(kind, due) == [kind |-> kind, due |-> due, rev |-> journal.rev + 1]
Due == journal # None /\ journal.due <= now

Init ==
  /\ enabled \in BOOLEAN /\ now = 0 /\ journal = None
  /\ native \in {NativeAbsent, 1} /\ retry \in 0..MaxRetries
  /\ reservation = NoReservation /\ phase = "activation"

Activate ==
  /\ phase = "activation"
  /\ phase' = "idle"
  /\ IF ~enabled
        THEN /\ native' = NativeAbsent /\ UNCHANGED journal
        ELSE IF journal # None
          THEN /\ native' = IF native = NativeAbsent THEN journal.due ELSE native
               /\ UNCHANGED journal
          ELSE LET due == IF native = NativeAbsent THEN now + 1 ELSE native
                   kind == IF native = NativeAbsent THEN "daily" ELSE "retry"
               IN /\ journal' = NewJournal(kind, due) /\ native' = due
  /\ UNCHANGED <<enabled, now, retry, reservation>>

Tick == /\ now < MaxTime /\ now' = now + 1
        /\ UNCHANGED <<enabled, journal, native, retry, reservation, phase>>

\* Started by a due alarm or by hand. One transaction before any network call: retry budget, journal and native alarm.
Reserve ==
  /\ phase = "idle" /\ journal.rev < MaxRevision
  /\ ~enabled \/ Due
  /\ LET effective == IF ~enabled \/ journal.kind = "daily" THEN 0 ELSE retry
         exhausted == effective >= MaxRetries
         due == IF exhausted THEN NextDaily ELSE now + 2^effective
         kind == IF exhausted THEN "daily" ELSE "retry"
     IN IF enabled
           THEN /\ journal' = NewJournal(kind, due) /\ native' = due
                /\ retry' = IF exhausted THEN effective ELSE effective + 1
           ELSE /\ UNCHANGED <<journal, native>> /\ retry' = effective
  /\ reservation' = journal'.rev /\ phase' = "running"
  /\ UNCHANGED <<enabled, now>>

\* Delivering the native alarm uses it up. An early one is set again, and so is one
\* that finds a refresh running: that refresh may fail without arming another.
DeliverAlarm ==
  /\ enabled /\ phase # "activation"
  /\ native # NativeAbsent /\ native <= now
  /\ IF journal.due > now \/ phase = "running"
        THEN /\ native' = IF journal.due > now THEN journal.due ELSE now + 1
             /\ UNCHANGED <<enabled, now, journal, retry, reservation, phase>>
        ELSE Reserve

Finish(outcome) ==
  /\ phase = "running"
  /\ IF outcome = "success" /\ reservation = journal.rev
        THEN /\ retry' = 0
             /\ IF enabled
                   THEN /\ journal.rev < MaxRevision
                        /\ journal' = NewJournal("daily", NextDaily) /\ native' = NextDaily
                   ELSE UNCHANGED <<journal, native>>
        ELSE UNCHANGED <<journal, native, retry>>
  /\ phase' = "idle" /\ reservation' = NoReservation
  /\ UNCHANGED <<enabled, now>>

Crash ==
  /\ phase = "running"
  /\ reservation' = NoReservation /\ phase' = "activation" /\ native' = NativeAbsent
  /\ UNCHANGED <<enabled, now, journal, retry>>

Next ==
  \/ Activate \/ Tick \/ DeliverAlarm \/ Reserve \/ Crash
  \/ \E result \in {"success", "incomplete", "sourceFailure"} : Finish(result)

Spec == Init /\ [][Next]_Vars /\ WF_Vars(Activate) /\ WF_Vars(DeliverAlarm)
        /\ WF_Vars(Finish("incomplete") \/ Crash)
Types ==
  /\ enabled \in BOOLEAN /\ now \in 0..MaxTime
  /\ journal \in [kind : {"none", "daily", "retry"}, due : 0..(MaxTime + Day + 2^MaxRetries),
                  rev : 0..MaxRevision]
  /\ native \in NativeAbsent..(MaxTime + Day + 2^MaxRetries)
  /\ retry \in 0..MaxRetries /\ reservation \in NoReservation..MaxRevision
  /\ phase \in {"activation", "idle", "running"}
Disabled == ~enabled /\ phase # "activation" => native = NativeAbsent /\ journal = None
\* The site keeps updating itself: once active there is always a next alarm.
Armed == enabled /\ phase # "activation" => native # NativeAbsent
Journaled == phase = "running" /\ enabled => journal # None
PersistedRevision == [][journal'.rev >= journal.rev]_Vars
DailyOnExhaustion ==
  [][phase = "idle" /\ phase' = "running" /\ enabled /\ journal.kind = "retry" /\ retry = MaxRetries
     => journal'.kind = "daily" /\ journal'.due = NextDaily]_Vars
ReservationTerminates == (phase = "running") ~> (phase # "running")
ActivationFinishes == (phase = "activation") ~> (phase # "activation")
=============================================================================
