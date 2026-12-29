interface Instance {
  readonly instanceId: string;
  readonly displayName?: string | undefined;
}

function name(instance: Instance) {
  return instance.displayName ?? instance.instanceId;
}

// Never guess from order or credentials. Only omit whole ID segments shared
// by every namesake, leaving a non-empty, stable discriminator for each.
export function instanceHint(instances: readonly Instance[], instance: Instance) {
  const peers = instances.filter(other => name(other) === name(instance));
  if (peers.length < 2) return;
  const id = instance.instanceId;
  for (let i = id.length - 2; i > 0; i--) {
    if (id[i] !== "-" && id[i] !== "_") continue;
    const prefix = id.slice(0, i + 1);
    if (peers.every(other => other.instanceId.startsWith(prefix) && other.instanceId.length > prefix.length)) {
      return id.slice(i + 1);
    }
  }
  return id;
}

export function instanceLabel(instances: readonly Instance[], instance: Instance) {
  const hint = instanceHint(instances, instance);
  return hint ? `${name(instance)} · ${hint}` : name(instance);
}
