---- MODULE ClientTermination ----
EXTENDS Naturals, FiniteSets

CONSTANTS MaxReqs

VARIABLES terminatedCause, pending, settled, nextId, queuesEnded

vars == <<terminatedCause, pending, settled, nextId, queuesEnded>>

Causes == {"eof", "epipe", "scope_close"}
ReqIds == 1..MaxReqs
SettledStates == {"none", "ok", "timeout", "err_eof", "err_epipe", "err_scope_close"}

TypeOK ==
  /\ terminatedCause \in {"none"} \cup Causes
  /\ pending \subseteq ReqIds
  /\ settled \in [ReqIds -> SettledStates]
  /\ nextId \in 1..(MaxReqs + 1)
  /\ queuesEnded \in BOOLEAN

Init ==
  /\ terminatedCause = "none"
  /\ pending = {}
  /\ settled = [r \in ReqIds |-> "none"]
  /\ nextId = 1
  /\ queuesEnded = FALSE

SendRequest ==
  /\ terminatedCause = "none"
  /\ nextId <= MaxReqs
  /\ pending' = pending \cup {nextId}
  /\ nextId' = nextId + 1
  /\ UNCHANGED <<terminatedCause, settled, queuesEnded>>

HandleResponse(r) ==
  /\ terminatedCause = "none"
  /\ r \in pending
  /\ pending' = pending \ {r}
  /\ settled' = [settled EXCEPT ![r] = "ok"]
  /\ UNCHANGED <<terminatedCause, nextId, queuesEnded>>

TimeoutRequest(r) ==
  /\ terminatedCause = "none"
  /\ r \in pending
  /\ pending' = pending \ {r}
  /\ settled' = [settled EXCEPT ![r] = "timeout"]
  /\ UNCHANGED <<terminatedCause, nextId, queuesEnded>>

ErrForCause(c) ==
  IF c = "eof" THEN "err_eof"
  ELSE IF c = "epipe" THEN "err_epipe"
  ELSE "err_scope_close"

Terminate(c) ==
  /\ c \in Causes
  /\ IF terminatedCause = "none"
     THEN /\ terminatedCause' = c
          /\ pending' = {}
          /\ settled' = [r \in ReqIds |-> IF r \in pending THEN ErrForCause(c) ELSE settled[r]]
          /\ queuesEnded' = TRUE
          /\ UNCHANGED nextId
     ELSE UNCHANGED vars

Next ==
  \/ SendRequest
  \/ \E r \in ReqIds : HandleResponse(r)
  \/ \E r \in ReqIds : TimeoutRequest(r)
  \/ \E c \in Causes : Terminate(c)

Spec == Init /\ [][Next]_vars /\ WF_vars(Next)

\* Safety: Once terminated, pending requests are empty and queues are ended.
TerminatedDrainsPending ==
  (terminatedCause # "none") => (pending = {} /\ queuesEnded)

\* Safety: A settled request is never pending simultaneously.
SettledDisjointFromPending ==
  \A r \in ReqIds : (settled[r] # "none") => (r \notin pending)

\* Action Safety: First termination cause is immutable; settled results never change.
FirstCauseImmutable ==
  [][(terminatedCause # "none") => (terminatedCause' = terminatedCause)]_vars

SettlementImmutable ==
  [][\A r \in ReqIds : (settled[r] # "none") => (settled'[r] = settled[r])]_vars

\* Liveness: Every registered request eventually settles and pending drains to empty.
EventuallyAllSettled == <>[](pending = {})
====
