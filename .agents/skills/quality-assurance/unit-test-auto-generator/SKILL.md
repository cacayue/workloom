---
name: unit-test-auto-generator
description: Generate .NET unit-test matrices and starter tests for xUnit or NUnit from production code, collaborator seams, edge conditions, and failure modes. Use this when users ask for missing tests, characterization coverage before refactoring, branch and boundary cases, or a quick way to scaffold tests around services, validators, handlers, or domain logic.
---

# Unit Test Auto Generator

## Purpose

Turn implementation behavior into a reviewable test matrix and starter .NET tests so teams can add coverage faster and refactor with less fear.

## When to Use

- A feature exists without adequate automated tests.
- A refactor needs characterization coverage before structural edits.
- The user wants xUnit or NUnit starter tests for services, handlers, validators, policies, or domain logic.
- You need a quick inventory of seams, edge cases, exceptions, and collaborator interactions.

## Do Not Use When

- The main goal is full integration, contract, E2E, or UI coverage rather than unit-level behavior.
- The behavior is mostly undocumented business policy and no code or examples are available; first clarify the expected behavior.
- The code is dominated by untestable static state, hidden I/O, or framework glue and the immediate problem is extracting seams; pair with `safe-refactoring-executor` first.

## Inputs

- One or more production `.cs` files or a directory containing the target code.
- Optional: existing tests, preferred framework (`xUnit` or `NUnit`), mocking style, naming conventions.
- Optional: bug reports or regression scenarios that must become tests.

## Outputs

- A test matrix covering happy path, boundaries, invalid input, exceptions, dependency interactions, and regressions.
- Starter test code with arrange/act/assert structure.
- A gaps list calling out ambiguous behavior, missing seams, or hard-to-isolate dependencies.

## Workflow

1. Extract public methods, constructor seams, async behavior, and exception signals from the target code.
2. Build a method-by-method matrix for observable behavior, edge cases, and collaborator effects.
3. Scaffold starter tests in the requested framework with explicit placeholders where human judgment is still required.
4. Flag testability problems instead of pretending coverage is complete.

## Guardrails

- Assert behavior, not implementation trivia.
- Treat unknown behavior as a gap, not as a fact.
- Prefer characterization tests before changing risky legacy code.
- Keep one reason to fail per test whenever practical.
- Use starter code as a baseline to review, not as a claim that the tests are production-ready without inspection.

## Bundled References

- Read `references/test-design-playbook.md` when you need matrix heuristics, seam-finding guidance, mock selection advice, or assertion reminders.

## Bundled Scripts

- Use `scripts/extract-dotnet-test-targets.py` to scan `.cs` files into a structured inventory of classes, public methods, constructor dependencies, branch signals, and exception hints.
- Use `scripts/generate-test-matrix.py` to turn that inventory into a normalized JSON test matrix with priorities and rationale.
- Use `scripts/scaffold-dotnet-tests.py` to generate starter xUnit or NUnit test files with Moq-style seams and TODO markers for domain-specific assertions.

## Follow-ups

- Pair with `safe-refactoring-executor` when coverage must gate a risky refactor.
- Pair with `implicit-concept-extractor` when test design reveals missing abstractions or overloaded conditionals.
