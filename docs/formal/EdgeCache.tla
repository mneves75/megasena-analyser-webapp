---------------------------- MODULE EdgeCache ----------------------------
EXTENDS Naturals, FiniteSets

CONSTANTS MaxTime, Fresh, MaxStale
VARIABLES now, revision, pointer, reads, pages, request

Vars == <<now, revision, pointer, reads, pages, request>>
Revisions == {1, 2}
Slots == {1, 2}
Routes == {"static", "html", "deterministic", "unlisted", "serverFn", "scanner"}
Guards == {"notGet", "query", "rsc", "auth", "cookie", "next", "tsr", "range", "noUserAgent"}
Defects == {"error", "cookie", "compressed", "unkeyedVary", "wrongType", "noNonce",
            "noMarker", "private"}
Empty == [version |-> 0, fetchedAt |-> 0]
Idle == [route |-> "unlisted", decision |-> "idle", result |-> 0]

IsHtml(route) == route \in {"static", "html"}
Classify(route, flags) ==
  IF route \in {"unlisted", "serverFn", "scanner"}
     \/ flags \cap {"notGet", "rsc", "auth", "cookie", "next", "tsr", "range"} # {}
     \/ (IsHtml(route) /\ flags \cap {"query", "noUserAgent"} # {})
  THEN "bypass"
  ELSE IF route = "static" THEN "static" ELSE "draws"

CanStore(route, faults) ==
  /\ faults \cap {"error", "cookie", "compressed", "unkeyedVary"} = {}
  /\ IF IsHtml(route)
        THEN faults \cap {"wrongType", "noNonce", "noMarker"} = {}
        ELSE "private" \notin faults

Merge(current, incoming) ==
  IF current = Empty \/ incoming.fetchedAt > current.fetchedAt THEN incoming ELSE current
Age == now - pointer.fetchedAt
Usable == pointer # Empty /\ Age \in 0..(MaxStale - 1)
Stale == Usable /\ Age >= Fresh

Init ==
  /\ now = 0 /\ revision = 1 /\ pointer = Empty
  /\ reads = [slot \in Slots |-> Empty]
  /\ pages = {} /\ request = Idle

Tick == /\ now < MaxTime /\ now' = now + 1
        /\ UNCHANGED <<revision, pointer, reads, pages, request>>

\* A restore may report a smaller revision. Timestamps order confirmations.
ChangeRevision == /\ revision' \in Revisions \ {revision}
                  /\ UNCHANGED <<now, pointer, reads, pages, request>>

StartRead(slot) ==
  /\ reads[slot] = Empty
  /\ reads' = [reads EXCEPT ![slot] = [version |-> revision, fetchedAt |-> now]]
  /\ UNCHANGED <<now, revision, pointer, pages, request>>

CompleteRead(slot) ==
  /\ reads[slot] # Empty
  /\ pointer' = Merge(pointer, reads[slot])
  /\ reads' = [reads EXCEPT ![slot] = Empty]
  /\ UNCHANGED <<now, revision, pages, request>>

Request(route, flags) ==
  /\ request.decision = "idle"
  /\ request' = [route |-> route,
                  decision |-> Classify(route, flags), result |-> 0]
  /\ UNCHANGED <<now, revision, pointer, reads, pages>>

\* The value 3 abstracts a static page's separate build/year key. A draws MISS
\* always consults authority even if an unexpired pointer suggests another key.
Serve(faults) ==
  /\ request.decision # "idle" /\ request.result = 0
  /\ LET key == CASE request.decision = "static" -> 3
                      [] request.decision = "draws" ->
                           IF Usable /\ pointer.version \in pages THEN pointer.version ELSE revision
                      [] OTHER -> 0
     IN /\ request' = [request EXCEPT !.result = IF key = 0 THEN 4 ELSE key]
        /\ pages' = IF key # 0 /\ CanStore(request.route, faults) THEN pages \cup {key} ELSE pages
  /\ UNCHANGED <<now, revision, pointer, reads>>

Release == /\ request.result # 0 /\ request' = Idle
           /\ UNCHANGED <<now, revision, pointer, reads, pages>>

\* Single request matrix is exhaustive in TypeScript. TLC models one guard and
\* one response defect at a time while exploring interleavings with both reads.
Next ==
  \/ Tick \/ ChangeRevision \/ Release
  \/ \E slot \in Slots : StartRead(slot) \/ CompleteRead(slot)
  \/ \E route \in Routes, flags \in {{}} \cup {{f} : f \in Guards} : Request(route, flags)
  \/ \E faults \in {{}} \cup {{f} : f \in Defects} : Serve(faults)

Spec == Init /\ [][Next]_Vars /\ WF_Vars(\E faults \in {{}} \cup {{f} : f \in Defects} : Serve(faults))
Types == /\ now \in 0..MaxTime /\ revision \in Revisions
         /\ pointer \in {Empty} \cup [version : Revisions, fetchedAt : 0..MaxTime]
         /\ reads \in [Slots -> {Empty} \cup [version : Revisions, fetchedAt : 0..MaxTime]]
         /\ pages \subseteq {1, 2, 3}
         /\ request \in [route : Routes,
                         decision : {"idle", "bypass", "static", "draws"}, result : 0..4]
BypassSafety == request.decision = "bypass" => request.result \in {0, 4}
MonotonicPointer == [][pointer'.fetchedAt >= pointer.fetchedAt]_Vars
BypassDoesNotStore == [][request.decision = "bypass" /\ request.result = 0 /\ request'.result = 4
                        => pages' = pages]_Vars
Expiry == Usable => Age < MaxStale
StaleBound == Stale => Fresh <= Age /\ Age < MaxStale
EventuallyServed == (request.decision # "idle" /\ request.result = 0) ~> (request.result # 0)
=============================================================================
