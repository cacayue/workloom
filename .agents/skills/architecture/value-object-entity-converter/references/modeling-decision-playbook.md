# Modeling Decision Playbook

## Read this when

- You need stronger criteria for deciding value object versus entity.

## Identity vs value heuristics

- If identity persists even when attributes change, lean entity.
- If equality is entirely by attributes, lean value object.
- If immutability simplifies invariants and sharing, prefer value object.

## Compatibility checklist

- Database mapping impact
- JSON/API contract impact
- Validation and constructor requirements
- Existing callers that assume primitives

## Migration sequence

1. Introduce new type beside primitive.
2. Add adapters or converters.
3. Move behavior into the new type.
4. Remove raw primitive usage once tests pass.
