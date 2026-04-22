# AGENTS.md - SFCC PII Log Scanner Agents & Capabilities

This document defines the AI agents and their capabilities for the SFCC PII Log Scanner project.

## Project Overview
- **Project Name:** SFCC PII Log Scanner
- **Project Code:** PIILOGSCANNER
- **Domain:** PII Detection & Compliance
- **Type:** CLI Tool
- **Purpose:** Detect leaked personal data in SFCC log files via WebDAV download, regex-based scanning, source mapping, and report generation

---

## Primary Agent Capabilities

### 1. WebDAV Integration Agent
**Capability:** Interact with SFCC WebDAV for log file access

- **Scope:**
  - Basic Auth to SFCC WebDAV endpoints
  - PROPFIND enumeration of log directories
  - Log file download with concurrency limits (p-limit)
  - Connectivity checking

- **Files:**
  - [src/webdav/client.js](src/webdav/client.js) — PROPFIND listing, date/category filtering, single-file download, access check
  - [src/webdav/downloader.js](src/webdav/downloader.js) — Concurrent log download orchestration

- **Key Functions:**
  - `listLogFiles()` — PROPFIND to enumerate available log files
  - `filterLogFiles()` — Filter by category and date range
  - `downloadLogFile()` — GET a single log file
  - `checkLogAccess()` — Verify WebDAV connectivity
  - `downloadLogsForRealm()` — Full download workflow with concurrency

---

### 2. PII Scanner Agent
**Capability:** Detect PII patterns in log file content

- **Scope:**
  - Regex-based PII detection with post-match validation
  - Line-by-line scanning with exclude list support
  - Fingerprint-based deduplication (SHA-256 of sanitized context)
  - Script path and service name extraction from log lines

- **Files:**
  - [src/scanner/piiPatterns.js](src/scanner/piiPatterns.js) — PII regex patterns with validators (Luhn, IBAN mod-97, BSN 11-check)
  - [src/scanner/logScanner.js](src/scanner/logScanner.js) — File scanning, fingerprinting, grouping
  - [src/scanner/excludeList.js](src/scanner/excludeList.js) — Pattern-based line exclusion (exact/wildcard)

- **Key Functions:**
  - `getPiiPatterns()` — Returns all PII detection patterns with validators
  - `scanLogFile()` — Scan a single file, return PII matches
  - `scanAllLogFiles()` — Scan all downloaded files
  - `groupMatchesByFingerprint()` — Deduplicate matches by context fingerprint
  - `extractScriptPath()`, `extractServiceName()` — Extract SFCC metadata from log lines
  - `isExcluded()` — Check line against exclude list

- **PII Types Detected:**

  | Type | Validation | Severity |
  |------|-----------|----------|
  | Credit Card | Luhn algorithm | CRITICAL |
  | BSN (Dutch SSN) | 11-check | CRITICAL |
  | IBAN | mod-97 checksum | HIGH |
  | Email | Regex | HIGH |
  | Phone (NL/BE/intl) | Regex | HIGH |
  | Customer JSON fields | Key matching | HIGH |
  | Name fields | Key matching | MEDIUM |
  | Address fields | Key matching | MEDIUM |
  | Dutch postcode | Regex | LOW |

---

### 3. Source Mapping Agent
**Capability:** Map PII log findings back to source code locations

- **Scope:**
  - Scan sibling SFCC repository for matching script paths and service names
  - Concurrent file searching with p-limit
  - Cartridge name extraction from file paths

- **Files:**
  - [src/mapper/sourceMapper.js](src/mapper/sourceMapper.js) — Repo scanning, search term matching, source location mapping

- **Key Functions:**
  - `mapToSource()` — Map fingerprint groups to source locations in sibling repo

---

### 4. Report Generation Agent
**Capability:** Generate human-readable PII reports

- **Scope:**
  - Per-realm TXT reports grouped by severity
  - Mapped vs. unmapped findings sections
  - Summary statistics and recommendations
  - Minimum-occurrence filtering

- **Files:**
  - [src/report/reportGenerator.js](src/report/reportGenerator.js) — Report building, severity sorting, file output

- **Key Functions:**
  - `generateReport()` — Generate the full PII report for a realm

---

### 5. Configuration & Utility Agent
**Capability:** Configuration management, logging, and workflow orchestration

- **Scope:**
  - Multi-realm configuration management (add/remove/list)
  - Exclude list management (add/remove/list with exact/wildcard patterns)
  - Interactive CLI prompts (Inquirer.js)
  - Progress tracking and logging
  - File system utilities

- **Files:**
  - [src/config/helpers/helpers.js](src/config/helpers/helpers.js) — Config read/write, realm management, setting getters
  - [src/config/constants.js](src/config/constants.js) — All constants (PII types, severities, WebDAV config, directories)
  - [src/scripts/loggingScript/log.js](src/scripts/loggingScript/log.js) — Logging utilities (chalk-based)
  - [src/helpers/timer.js](src/helpers/timer.js) — Runtime tracking with checkpoints
  - [src/io/util.js](src/io/util.js) — Directory management, VS Code file opener
  - [src/main.js](src/main.js) — CLI program setup, command registration

- **Key Functions:**
  - `loadConfig()`, `saveConfig()` — Config file I/O
  - `getAvailableRealms()`, `getRealmConfig()`, `addRealmToConfig()`, `removeRealmFromConfig()` — Realm management
  - `getSiblingRepoPath()`, `getTimeWindowDays()`, `getLogCategories()`, `shouldRedactOutput()` — Config getters
  - `startTimer()` — Execution timer with formatted output
  - `ensureResultsDir()`, `ensureLogsDir()` — Directory creation

---

## Supported Data Formats

### Input
- SFCC log files (`.log`) downloaded via WebDAV
- JSON configuration files (`config.json`, `log_exclude.json`)

### Output
- TXT reports (PII findings per realm, grouped by severity)
- Console output (progress, status, errors)

---

## Configuration & Environment

### Configuration Files
- [src/config/config.json](src/config/config.json) — Active project configuration (realms, credentials, settings)
- [src/config/config.example.json](src/config/config.example.json) — Configuration template
- [src/config/log_exclude.json](src/config/log_exclude.json) — Log line exclude patterns
- [src/config/constants.js](src/config/constants.js) — All application constants

### Environment Requirements
- **Node.js:** v16+
- **Required Packages:** See [package.json](package.json)

---

## Commands Reference

### Core Commands
- `scan-logs [-r realm] [-d days]` — Full workflow: download → scan → map → report
- `check-log-access [-r realm]` — Verify WebDAV connectivity

### Setup Commands
- `add-realm` — Add a realm to configuration
- `remove-realm` — Remove a realm from configuration
- `list-realms` — List all configured realms

### Exclude List Commands
- `add-exclude <pattern> [-t type] [-r reason]` — Add exclude pattern
- `remove-exclude <pattern>` — Remove exclude pattern
- `list-excludes` — Show all exclude patterns

---

## Workflow

```
1. Setup         →  add-realm, configure exclude list
2. Verify        →  check-log-access
3. Scan          →  scan-logs (download → detect PII → map to source → report)
4. Review        →  Open results/{realm}/{realm}_pii_report.txt
5. Fix           →  Use report to locate and remediate PII leaks in source code
```

---

## Results & Artifacts

```
logs/
└── {realm}/
    └── *.log                        (downloaded log files)

results/
└── {realm}/
    └── {realm}_pii_report.txt       (PII findings report)
```

---

*Last Updated: April 17, 2026*
*Project Structure: Maintained by AI agents*
