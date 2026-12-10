---- MODULE ManagedSnapshot ----
EXTENDS Naturals

CONSTANTS Callers, MaxGen

VARIABLES
  generation,
  lockHeld,
  inFlightGen,
  activeCaller,
  snapshotVersion,
  callerState,
  callerTarget,
  callerSeenVer,
  authStatus,
  authLabel,
  closed,
  streamEnded

vars == <<
  generation, lockHeld, inFlightGen, activeCaller, snapshotVersion,
  callerState, callerTarget, callerSeenVer, authStatus, authLabel, closed, streamEnded
>>

AuthStatuses == {"unknown", "unauthenticated", "authenticated"}
Labels == {"none", "Pro"}

TypeOK ==
  /\ generation \in 0..MaxGen
  /\ lockHeld \in BOOLEAN
  /\ inFlightGen \in 0..MaxGen
  /\ activeCaller \in {"none"} \cup Callers
  /\ snapshotVersion \in 0..MaxGen
  /\ callerState \in [Callers -> {"idle", "waiting", "running", "done"}]
  /\ callerTarget \in [Callers -> 0..MaxGen]
  /\ callerSeenVer \in [Callers -> 0..MaxGen]
  /\ authStatus \in AuthStatuses
  /\ authLabel \in Labels
  /\ closed \in BOOLEAN
  /\ streamEnded \in BOOLEAN

Init ==
  /\ generation = 0
  /\ lockHeld = FALSE
  /\ inFlightGen = 0
  /\ activeCaller = "none"
  /\ snapshotVersion = 0
  /\ callerState = [c \in Callers |-> "idle"]
  /\ callerTarget = [c \in Callers |-> 0]
  /\ callerSeenVer = [c \in Callers |-> 0]
  /\ authStatus = "unknown"
  /\ authLabel = "none"
  /\ closed = FALSE
  /\ streamEnded = FALSE

InvokeRefresh(c) ==
  /\ ~closed
  /\ callerState[c] = "idle"
  /\ generation < MaxGen
  /\ callerState' = [callerState EXCEPT ![c] = "waiting"]
  /\ callerTarget' = [callerTarget EXCEPT ![c] = generation + 1]
  /\ UNCHANGED <<
       generation, lockHeld, inFlightGen, activeCaller, snapshotVersion,
       callerSeenVer, authStatus, authLabel, closed, streamEnded
     >>

EnterLock(c) ==
  /\ ~lockHeld
  /\ callerState[c] = "waiting"
  /\ IF generation >= callerTarget[c]
     THEN /\ callerState' = [callerState EXCEPT ![c] = "done"]
          /\ callerSeenVer' = [callerSeenVer EXCEPT ![c] = snapshotVersion]
          /\ UNCHANGED <<
               generation, lockHeld, inFlightGen, activeCaller, snapshotVersion,
               callerTarget, authStatus, authLabel, closed, streamEnded
             >>
     ELSE /\ generation < MaxGen
          /\ lockHeld' = TRUE
          /\ generation' = generation + 1
          /\ inFlightGen' = generation + 1
          /\ activeCaller' = c
          /\ callerState' = [callerState EXCEPT ![c] = "running"]
          /\ UNCHANGED <<
               snapshotVersion, callerTarget, callerSeenVer,
               authStatus, authLabel, closed, streamEnded
             >>

FinishProbe ==
  /\ lockHeld
  /\ activeCaller \in Callers
  /\ snapshotVersion' = inFlightGen
  /\ lockHeld' = FALSE
  /\ callerState' = [callerState EXCEPT ![activeCaller] = "done"]
  /\ callerSeenVer' = [callerSeenVer EXCEPT ![activeCaller] = inFlightGen]
  /\ activeCaller' = "none"
  /\ UNCHANGED <<
       generation, inFlightGen, callerTarget, authStatus, authLabel, closed, streamEnded
     >>

ApplyUsageLimits(nextAuth, nextLabel) ==
  /\ ~closed
  /\ nextAuth \in AuthStatuses
  /\ nextLabel \in Labels
  /\ authStatus' = nextAuth
  /\ authLabel' = IF nextAuth = "authenticated" THEN nextLabel ELSE "none"
  /\ UNCHANGED <<
       generation, lockHeld, inFlightGen, activeCaller, snapshotVersion,
       callerState, callerTarget, callerSeenVer, closed, streamEnded
     >>

CloseScope ==
  /\ ~closed
  /\ closed' = TRUE
  /\ streamEnded' = TRUE
  /\ UNCHANGED <<
       generation, lockHeld, inFlightGen, activeCaller, snapshotVersion,
       callerState, callerTarget, callerSeenVer, authStatus, authLabel
     >>

Next ==
  \/ \E c \in Callers : InvokeRefresh(c)
  \/ \E c \in Callers : EnterLock(c)
  \/ FinishProbe
  \/ \E a \in AuthStatuses, l \in Labels : ApplyUsageLimits(a, l)
  \/ CloseScope

Spec == Init /\ [][Next]_vars /\ WF_vars(Next)

\* Safety: authLabel is only allowed when authStatus = "authenticated".
AuthLabelOnlyWhenAuthenticated ==
  (authStatus # "authenticated") => (authLabel = "none")

\* Safety: Linearizability of explicit refresh() — returned version >= caller target generation.
RefreshLinearizable ==
  \A c \in Callers : (callerState[c] = "done") => (callerSeenVer[c] >= callerTarget[c])

\* Safety: Closing scope ends subscription stream.
ClosedEndsStream ==
  closed => streamEnded

\* Liveness: Every waiting/running refresh eventually finishes.
RefreshEventuallyCompletes ==
  \A c \in Callers : (callerState[c] \in {"waiting", "running"}) ~> (callerState[c] = "done")
====
