---
applyTo: "src/commands/**"
---
# Command Registration & Structure

## Command Registration Pattern

Every command domain follows the `register___Commands(program)` pattern:

```
src/commands/
├── <domain>/
│   ├── <domain>.js          ← registerXxxCommands(program)
│   ├── actions/              ← One exported async function per command
│   └── helpers/              ← Business logic, WebDAV calls, file I/O
├── prompts/
│   ├── index.js              ← Re-exports all prompt functions
│   ├── commonPrompts.js      ← Shared prompts
│   └── scanPrompts.js        ← Scan-specific prompts
└── setup/
    ├── setup.js              ← registerSetupCommands(program)
    └── helpers/
```

## Rules

- **One registration function per domain file**
- **Business logic in helpers/** — `.action()` handlers orchestrate, never contain raw WebDAV calls
- **Prompts in prompts/** — all `inquirer` prompts extracted and re-exported via `index.js`
- **Helpers never import from sibling domains** — cross-domain reuse via `src/io/`, `src/config/`, `src/helpers/`
