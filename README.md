# SFCC PII Log Scanner

Detect leaked personal data (PII) in Salesforce Commerce Cloud log files.

## Setup

```bash
npm install
cp src/config/config.example.json src/config/config.json
# Edit config.json with your instance details
```

### OCAPI Credentials

You need an API Client ID and Secret from [Salesforce Account Manager](https://account.salesforce.com/). Set them in `defaultCredentials` in `config.json`, or per-realm when running `add-realm`.

### WebDAV Permissions

The OCAPI client needs WebDAV read access to `/Logs/`. In Business Manager, go to **Administration → Organization → WebDAV Client Permissions** and add:

```json
{
    "clients": [
        {
            "client_id": "your-ocapi-client-id",
            "permissions": [
                {
                    "path": "/Logs",
                    "operations": ["read"]
                }
            ]
        }
    ]
}
```

### OCAPI Data API Permissions

The tool uses the OCAPI Data API to fetch site cartridge paths (for accurate source mapping). The client needs access to the `/sites` and `/sites/*` resources.

In Business Manager, go to **Administration → Site Development → Open Commerce API Settings**, select **Data API**, and add the following to your client's allowed resources:

```json
{
    "client_id": "your-ocapi-client-id",
    "resources": [
        {
            "resource_id": "/sites",
            "methods": ["get"],
            "read_attributes": "(**)",
            "write_attributes": "(**)"
        },
        {
            "resource_id": "/sites/*",
            "methods": ["get"],
            "read_attributes": "(**)",
            "write_attributes": "(**)"
        }
    ]
}
```

Without these permissions the tool still works, but source mapping will search all cartridges in the repository instead of only those active on each site.

See [SETUP_CHECKLIST.md](SETUP_CHECKLIST.md) for the full step-by-step guide.

## Commands

| Command | Description |
|---|---|
| `scan-logs` | Download logs via WebDAV and scan for PII leaks |
| `scan-logs -r EU05` | Scan a single realm |
| `scan-logs -d 7` | Scan last 7 days of logs |
| `check-log-access` | Verify WebDAV connectivity for all realms |
| `add-realm` | Add a realm to the configuration |
| `remove-realm` | Remove a realm from the configuration |
| `list-realms` | List all configured realms |
| `add-exclude <pattern>` | Add a pattern to the exclude list |
| `remove-exclude <pattern>` | Remove a pattern from the exclude list |
| `list-excludes` | Show all exclude list patterns |

## Usage

```bash
# 1. Add your realm(s)
node src/main.js add-realm

# 2. Verify connectivity
node src/main.js check-log-access

# 3. Run the scan
node src/main.js scan-logs

# Reports are written to results/{realm}/{realm}_pii_report.txt
```

## How It Works

1. **Download** — Fetches log files via WebDAV from SFCC instances
2. **Scan** — Runs regex-based PII detection (email, phone, credit card, IBAN, BSN, customer JSON fields)
3. **Map** — Searches the sibling SFCC repository to find where PII is logged in source code
4. **Report** — Generates a per-realm report grouped by severity and source location

## PII Detection

| Type | Method | Severity |
|---|---|---|
| Credit card | Regex + Luhn validation | CRITICAL |
| BSN (Dutch SSN) | Regex + 11-check | CRITICAL |
| IBAN | Regex + mod-97 check | HIGH |
| Email | Regex | HIGH |
| Phone (NL/BE/intl) | Regex | HIGH |
| Customer JSON fields | Key-based matching | HIGH |
| Name fields | Key-based matching | MEDIUM |
| Address fields | Key-based matching | MEDIUM |
| Dutch postcode | Regex | LOW |

## Configuration

See `src/config/config.example.json` for all options:

- `timeWindowDays` — How many days of logs to scan (default: 1)
- `logCategories` — Which log types to include
- `siblingRepoPath` — Path to SFCC cartridge repo for source mapping
- `redactInOutput` — Mask PII values in reports (default: true)
- `minOccurrencesToReport` — Minimum occurrences to include in report

## Exclude List

Use the exclude list to skip noisy log patterns that don't contain real PII:

```bash
node src/main.js add-exclude "HealthCheck" --type exact --reason "No customer data"
node src/main.js add-exclude "int_analytics_*" --type wildcard --reason "Analytics only"
```
