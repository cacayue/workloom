# Language

Source snapshot: adapted from `mattpocock/skills` `improve-codebase-architecture/LANGUAGE.md`
Upstream: <https://github.com/mattpocock/skills/blob/main/improve-codebase-architecture/LANGUAGE.md>
Snapshot date: 2026-04-27

Shared vocabulary for every suggestion this skill makes. Use these terms exactly. Consistent language is the point.

## Terms

**Module**
Anything with an interface and an implementation. Scale-agnostic: function, class, package, or tier-spanning slice.
中文解释：任何同时拥有 `Interface` 和 `Implementation` 的单元。
Avoid: unit, component, service.

**Interface**
Everything a caller must know to use the module correctly: type signature, invariants, ordering constraints, error modes, required configuration, and performance characteristics.
中文解释：调用方必须知道的全部使用知识，不只是类型签名。
Avoid: API, signature.

**Implementation**
What sits inside a module: its body of code.
中文解释：模块内部的实现代码与内部组织。

**Depth**
Leverage at the interface. A module is deep when a large amount of behaviour sits behind a small interface. It is shallow when the interface is nearly as complex as the implementation.
中文解释：接口层面的杠杆。接口小、行为多是深；接口复杂度逼近实现则是浅。

**Seam**
A place where behaviour can be altered without editing in that place. The location at which a module's interface lives.
中文解释：可在不原地改动的情况下改变行为的接缝位置。
Avoid: boundary.

**Adapter**
A concrete thing that satisfies an interface at a seam.
中文解释：在某个 seam 上满足 interface 的具体实现体。

**Leverage**
What callers get from depth: more capability per unit of interface they must learn.
中文解释：调用方从深模块获得的能力杠杆。

**Locality**
What maintainers get from depth: change, bugs, knowledge, and verification concentrate at one place rather than spreading across callers.
中文解释：维护者获得的局部性，变化与知识集中在少数位置。

## Principles

- **Depth is a property of the interface, not the implementation.**
- **The deletion test.** If deleting the module makes complexity vanish, it was likely pass-through. If the complexity reappears across many callers, it was earning its keep.
- **The interface is the test surface.** Callers and tests should cross the same seam.
- **One adapter means a hypothetical seam. Two adapters means a real one.**

## Relationships

- A **Module** has exactly one **Interface** for its callers and tests.
- **Depth** is judged against the **Interface** of a **Module**.
- A **Seam** is where a **Module** exposes its **Interface**.
- An **Adapter** sits at a **Seam** and satisfies the **Interface**.
- **Depth** produces **Leverage** for callers and **Locality** for maintainers.

## Rejected Framings

- Depth as a line-count ratio between implementation and interface
- Interface as only the TypeScript `interface` keyword
- Boundary as a substitute for seam
