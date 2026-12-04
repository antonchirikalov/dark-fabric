export const BRIEF = (id, extra = '') => `---
id: ${id}
title: Login page ${id}
reqs: [REQ-001]
screens: [login]
depends_on: []
files: ["apps/web/src/features/auth/**"]
decisions: []
requires: [git]
${extra}---
// BUSINESS CONTEXT
Users sign in.
`
