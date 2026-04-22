# SFCC PII Log Scanner - Development TODO

## Completed Features (Summary)

| Feature | Description |
|---|---|
| **scan-logs** | Full workflow: WebDAV download → PII scan → source mapping → report generation |
| **check-log-access** | Verify WebDAV connectivity per realm |
| **add-realm / remove-realm / list-realms** | Realm configuration management |
| **add-exclude / remove-exclude / list-excludes** | Exclude list management (exact/wildcard) |
| **PII detection** | Email, phone (NL/BE/intl), credit card (Luhn), IBAN (mod-97), BSN (11-check), Dutch postcodes, SFCC customer JSON fields |
| **Fingerprinting** | SHA-256 dedup of log lines with PII replaced by placeholder |
| **Source mapping** | Grep sibling SFCC repo for script paths/service names |
| **Report generation** | Per-realm TXT report grouped by severity (CRITICAL/HIGH/MEDIUM/LOW) |
| **Exclude list** | JSON-based pattern exclusion (exact + wildcard) |
| **Redaction** | PII values masked in report output (configurable) |

---

## Open Work

### Testing

- [ ] Write unit tests for `piiPatterns.js` — pattern matching and validators (Luhn, IBAN, BSN)
- [ ] Write unit tests for `logScanner.js` — file scanning, fingerprinting, grouping
- [ ] Write unit tests for `excludeList.js` — exact/wildcard matching, add/remove
- [ ] Write unit tests for `webdav/client.js` — URL building, file filtering, XML parsing (mock HTTP)
- [ ] Write unit tests for `reportGenerator.js` — report structure, severity sorting, stats
- [ ] Write unit tests for `config/helpers/helpers.js` — config loading, realm management
- [ ] Write unit tests for `io/util.js` — directory creation
- [ ] Write unit tests for `helpers/timer.js` — elapsed time, formatting

### Phone Regex Tuning

The international phone regex may be too broad — likely produces false positives on numeric sequences.

- [ ] Run first real scan and review phone matches
- [ ] Tighten international format regex based on actual false positive data
- [ ] Consider making international phone pattern opt-in via config

### Source Mapper Improvements

- [ ] Test source mapper with real SFCC log output (fingerprint quality depends on log format)
- [ ] Handle cases where service name appears in multiple cartridges
- [ ] Add configurable search terms beyond script path / service name

### PII Detection Enhancements

- [ ] **URL-encoded PII** — decode `%40` → `@` etc. before scanning
- [ ] **Base64-encoded PII** — detect and decode base64 blobs, scan decoded content
- [ ] **Multi-line JSON** — handle PII spread across multiple log lines
- [ ] **IP address detection** — add as LOW severity pattern (optional)

### Performance

- [ ] **Streaming for large files** — currently reads entire file into memory; switch to line-by-line streaming for files > 50MB
- [ ] **Incremental scanning** — skip files already scanned (hash-based cache)
- [ ] **Parallel file scanning** — scan multiple files concurrently with p-limit

### Reporting

- [ ] **JSON output format** — machine-readable report alongside TXT
- [ ] **Summary report** — cross-realm summary comparing PII findings
- [ ] **Trend tracking** — compare reports over time to show improvement/regression
- [ ] **HTML report** — styled report with collapsible sections

### CLI & UX

- [ ] **Interactive realm selection** — prompt to select realm(s) when multiple configured
- [ ] **Progress bar** — show download/scan progress with percentages
- [ ] **Dry-run mode** — scan without downloading (use cached logs)
- [ ] **Verbose flag** — show per-line match details during scanning

---

## Future Enhancements

- [ ] Scheduled scanning (cron/CI integration)
- [ ] Slack/Teams notification on CRITICAL findings
- [ ] Integration with SFCC BM custom log viewer
- [ ] Auto-generate SFCC service filter masks from findings

---

*Last Updated: April 17, 2026*
