# Implementation Plan

- [x] 1. `handle()` JSON-RPC core: initialize, tools/list, tools/call, notifications, unknown method
  - _Requirements: 1.1, 1.2, 1.3, 1.4_
- [x] 2. The six offline tools on top of src/core, with argument checks and isError results
  - _Requirements: 2.1, 2.2, 2.3, 3.1_
- [x] 3. Tests: protocol unit tests + property test scrub_text == scrub()
  - _Requirements: 1.x, 2.3, 3.2_
- [x] 4. stdio loop (scripts/mcp.ts), npm script, .kiro/settings/mcp.json, README section
  - _Requirements: 1.5_
