---
name: factory-diagnose
description: How the dark fabric classifies a repeatedly failing task into one cause A–I so the right layer is fixed. Use when dispatched as factory-diagnose.
---
# Diagnose

**REQUIRED:** superpowers:systematic-debugging — evidence before conclusion.

Read the attempt history in the dispatch, both grade records (`git for-each-ref refs/grades/<id>/`), the score records, the brief, and the diffs between attempts. Then choose **exactly one** cause:

| Cause | Meaning | Evidence that proves it |
|---|---|---|
| A | instrument wrong/missing — acceptance spec or gate cannot pass for a correct implementation | the failing assertion contradicts the brief or mockup |
| B | stale or false premise in the brief | a file/endpoint/ADR the brief relies on differs on main |
| C | task too big | fixes in one area keep breaking another inside the same brief |
| D | implementation wrong, and the findings list is a complete, exact fix list | every blocking finding names the change; nothing else failed |
| E | needs an operator decision | requirement and mockup disagree, or no ADR covers a one-way door |
| F | grader/implementer dispute | the implementer's evidence refutes a blocking finding |
| G | other | say exactly what |
| H | harness defect | flaky gate, missing tool, skill instruction that is wrong |
| I | grader defect | two grades contradict each other on the same code |

Prefer the cause that names the earliest broken layer: oracle (E) → brief (A/B/C) → harness (H/I) → code (D).
Return `{cause, evidence}` — evidence cites file:line, ref names or command output.
