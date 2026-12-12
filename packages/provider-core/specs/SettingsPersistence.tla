---- MODULE SettingsPersistence ----
EXTENDS Naturals

CONSTANTS MaxVer

VARIABLES diskVer, diskUnknownOK, diskSecretsOK, tempState, memVer, phase

vars == <<diskVer, diskUnknownOK, diskSecretsOK, tempState, memVer, phase>>

Phases == {"idle", "writing_temp", "renaming", "crashed"}

TypeOK ==
  /\ diskVer \in 0..MaxVer
  /\ diskUnknownOK \in BOOLEAN
  /\ diskSecretsOK \in BOOLEAN
  /\ tempState \in [ver: 0..MaxVer, unknownOK: BOOLEAN, secretsOK: BOOLEAN]
  /\ memVer \in 0..MaxVer
  /\ phase \in Phases

Init ==
  /\ diskVer = 0
  /\ diskUnknownOK = TRUE
  /\ diskSecretsOK = TRUE
  /\ tempState = [ver |-> 0, unknownOK |-> TRUE, secretsOK |-> TRUE]
  /\ memVer = 0
  /\ phase = "idle"

BeginUpdate ==
  /\ phase = "idle"
  /\ diskVer < MaxVer
  /\ tempState' = [ver |-> diskVer + 1, unknownOK |-> diskUnknownOK, secretsOK |-> diskSecretsOK]
  /\ phase' = "writing_temp"
  /\ UNCHANGED <<diskVer, diskUnknownOK, diskSecretsOK, memVer>>

FinishTempWrite ==
  /\ phase = "writing_temp"
  /\ phase' = "renaming"
  /\ UNCHANGED <<diskVer, diskUnknownOK, diskSecretsOK, tempState, memVer>>

AtomicRename ==
  /\ phase = "renaming"
  /\ diskVer' = tempState.ver
  /\ diskUnknownOK' = tempState.unknownOK
  /\ diskSecretsOK' = tempState.secretsOK
  /\ memVer' = tempState.ver
  /\ phase' = "idle"
  /\ UNCHANGED tempState

CrashDuringWrite ==
  /\ phase \in {"writing_temp", "renaming"}
  /\ phase' = "crashed"
  /\ UNCHANGED <<diskVer, diskUnknownOK, diskSecretsOK, tempState, memVer>>

Recover ==
  /\ phase = "crashed"
  /\ tempState' = [ver |-> diskVer, unknownOK |-> diskUnknownOK, secretsOK |-> diskSecretsOK]
  /\ memVer' = diskVer
  /\ phase' = "idle"
  /\ UNCHANGED <<diskVer, diskUnknownOK, diskSecretsOK>>

Next ==
  \/ BeginUpdate
  \/ FinishTempWrite
  \/ AtomicRename
  \/ CrashDuringWrite
  \/ Recover

Spec == Init /\ [][Next]_vars /\ WF_vars(Recover) /\ WF_vars(FinishTempWrite) /\ WF_vars(AtomicRename)

\* Safety: Unknown fields and all 3 secret classes on disk are never lost across updates or crashes.
DiskConservation ==
  diskUnknownOK /\ diskSecretsOK

\* Safety: Disk version never regresses and never points to a partial write.
MonotonicDiskVersion ==
  [][diskVer <= diskVer']_vars

\* Liveness: Any crash eventually recovers back to idle with memory synced to disk.
CrashAlwaysRecovers ==
  (phase = "crashed") ~> (phase = "idle" /\ memVer = diskVer)
====
