import { databaseMeasurements } from "../host-measurement.ts";
import { withWriteTx, type SqliteDb, type WriteTxDb } from "../sqlite.ts";
import type { MeasurementRecorder } from "../../shared/measurement-context.ts";

type Observation = Parameters<MeasurementRecorder["observe"]>;

// One decision per transaction. A rollback must never look like an accepted command.
export function observedWrite<T>(
  db: SqliteDb,
  action: (tx: WriteTxDb, decided: (...point: Observation) => void) => T & (T extends PromiseLike<unknown> ? never : unknown),
  phase?: Parameters<typeof withWriteTx>[2],
): T {
  let point: Observation | undefined;
  const result = withWriteTx<T>(db, tx => action(tx, (...args) => { point = args; }), phase);
  if (point) databaseMeasurements.get(db.$client)?.observe(...point);
  return result;
}
