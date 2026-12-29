// Correlated with delegation d. A settlement Run owns the result, never the native Attempt.
export const steerExecution = `SELECT target.id FROM thread_inputs f
  JOIN runs b ON b.input_id=f.id AND b.thread_id=f.thread_id
  JOIN runs target ON target.id=f.target_run_id AND target.thread_id=f.thread_id
  JOIN delegations owner ON owner.bound_run_id=target.id AND owner.child_thread_id=f.thread_id
  JOIN attempts native ON native.id=owner.bound_attempt_id AND native.run_id=target.id
  WHERE f.id=d.follow_up_input_id AND f.thread_id=d.child_thread_id
    AND f.delivery_mode='steer' AND f.status='dispatched' AND b.id=d.bound_run_id
    AND b.finished_at=target.finished_at AND b.status=target.status
    AND owner.parent_thread_id=d.parent_thread_id AND native.id=d.bound_attempt_id
    AND owner.settled_at IS NOT NULL AND d.settled_at IS NOT NULL`;
