---
applyTo: "tests/**"
---
# Testing Conventions

## Framework & Configuration

- **Framework:** Vitest with `@vitest/coverage-v8`
- **Config:** `vitest.config.js` — globals enabled, 10s timeout
- **Run tests:** `npx vitest run` or `npm test`

## File Structure

Test file mirrors source path: `src/io/util.js` → `tests/io/util.test.js`

## Import Pattern

```javascript
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
```

## Mocking Strategy

- Use `vi.mock()` BEFORE importing the module under test
- WebDAV calls should ALWAYS be mocked — never hit real instances
- For file I/O, use real temp directories with `fs.mkdtempSync`
- Suppress console output: `vi.spyOn(console, 'log').mockImplementation(() => {})`

## Test Structure

- Use `describe` blocks per exported function
- Focus on parsing correctness: PII patterns detected, files parsed, reports generated
