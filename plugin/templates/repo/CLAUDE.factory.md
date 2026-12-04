## Dark fabric
This repository is built by the dark-fabric plugin. Humans do not write product code here.
- Principles and operator playbook: the `dark-fabric:dark-fabric` skill.
- Control bands: `factory/bands.yaml` (operator-owned, read from origin/main). Gates: `factory/gates.yaml`.
- Protected (operator-signed only): oracle/**, factory/**, bench/**, .claude/workflows/**, .claude/settings.json, .github/workflows/**.
- Task briefs: `tasks/`. Decisions: `docs/adr/`. Acceptance specs: `acceptance/`. Architecture: `docs/ARCHITECTURE.md`.
- Never store task status in files; never edit acceptance/** while implementing; escalate decisions as ADRs.
