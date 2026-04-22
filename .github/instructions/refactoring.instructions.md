---
applyTo: "**"
---
# Refactoring & Code Quality Rules

This document defines mandatory rules for refactoring and writing new code in this project.
These rules supplement the ESLint configuration in `eslint.config.js` and the code quality
standards in `AGENTS.md`.

---

## 1. Eliminate Duplicate Code

When refactoring or writing new code:

- **Identify repeated logic** across functions, files, or modules. If the same block of code
  (≥3 lines or a distinct logical unit) appears more than once, extract it into a shared function.
- **Place extracted functions** in the most relevant helper file:
  - General utilities → `src/io/util.js`
  - Logging helpers → `src/scripts/loggingScript/log.js`
  - WebDAV-related → `src/webdav/client.js`
  - Config helpers → `src/config/helpers/helpers.js`
  - Command-specific shared logic → `src/commands/<category>/helpers/<relevant>Helper.js`

---

## 2. Function Parameter Limits

| Parameter Count | Action |
|---|---|
| **1–3 params** | Acceptable — use positional parameters |
| **4+ params** | **Must** use a single options object with destructuring |

---

## 3. Variable Declarations

- Declare variables at the **top of the function** with their assigned values immediately
- Use `const` for values that won't change; `let` only for conditionally-assigned variables
- Never declare empty `const` or `let` when the value is available at declaration time

---

## 4. JSDoc on Every Exported Function

Every exported function **must** have a JSDoc comment with:
- `@param` for each parameter (including object property types)
- `@returns` with the return type
- A one-line description of what the function does

---

## 5. Single Responsibility

- Each function should do **one thing**.
- Each file should own **one area of concern**.

---

## 6. Consistent Error Handling

```javascript
// For I/O operations — try/catch with descriptive error
try {
    fs.writeFileSync(filePath, content, 'utf-8');
} catch (error) {
    logError(`Failed to write ${filePath}: ${error.message}`);
    throw error;
}
```

---

## 7. Import Organization

1. **Node.js built-ins** — `fs`, `path`, `child_process`
2. **Third-party modules** — `inquirer`, `commander`
3. **Internal modules** — config first, utilities next, local last

---

## 8. Constants Over Magic Values

Never use string literals or numbers with special meaning inline in logic.
Move them to `src/config/constants.js`.

---

## 9. Naming Conventions

| Element | Convention | Example |
|---|---|---|
| Files | camelCase | `piiPatterns.js` |
| Functions | camelCase, verb-first | `scanLogForPii()` |
| Constants (exported objects) | UPPER_SNAKE_CASE | `PII_PATTERNS` |
| Boolean variables | `is`/`has`/`should` prefix | `isRedacted`, `hasMatches` |

---

## 10. Line Length & String Concatenation

- Max line length: **120 characters**
- Use template literals only when interpolation is needed. Plain strings use single quotes.
