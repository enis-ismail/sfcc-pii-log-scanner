# Setup Checklist - PII Log Scanner

Complete this checklist to run the `scan-logs` workflow.

## Prerequisites (2 minutes)

- [ ] Node.js v16+ installed
- [ ] npm installed
- [ ] Access to SFCC Account Manager (for API Client credentials)
- [ ] Access to SFCC Business Manager (for WebDAV permissions)
- [ ] Internet connection (for OCAPI + WebDAV calls)

---

## Step 1: Configure WebDAV Permissions in Business Manager (5 minutes)

**Location:** Business Manager → Administration → Organization → WebDAV Client Permissions

The BM user must have WebDAV access to the `/Logs/` directory. Add (or verify) the following permissions:

1. [ ] Log in to Business Manager
2. [ ] Navigate to **Administration → Organization → WebDAV Client Permissions**
3. [ ] Add the following JSON to the client permissions configuration:

```json
{
    "clients": [
        {
            "client_id": "your-ocapi-client-id",
            "permissions": [
                {
                    "path": "/logs",
                    "operations": [
                        "read"
                    ]
                }
            ]
        }
    ]
}
```

4. [ ] Replace `your-ocapi-client-id` with your actual OCAPI Client ID
5. [ ] Save the configuration

> **Note:** If a client permissions entry already exists for your client ID, add the `/Logs` path to the existing `permissions` array. The tool only needs `read` — it uses PROPFIND (list) and GET (download).

---

## Step 2: Get OCAPI Client Credentials (5 minutes)

**Location:** https://account.salesforce.com/ → API Clients

1. [ ] Log in to Salesforce Account Manager
2. [ ] Navigate to **API Clients** section
3. [ ] Create a new API client OR use an existing one:
   - [ ] Copy the **Client ID** (your `clientId`)
   - [ ] Copy the **Client Secret** (your `clientSecret`)
4. [ ] Keep these credentials secure (don't commit to git)

**Note:** If you don't have access to Account Manager, contact your Salesforce administrator.

---

## Step 3: Install & Configure (3 minutes)

1. [ ] Clone or download this repository:
   ```bash
   git clone <repo-url>
   cd sfcc-pii-log-scanner
   ```

2. [ ] Install dependencies:
   ```bash
   npm install
   ```

3. [ ] Create config from template:
   ```bash
   cp src/config/config.example.json src/config/config.json
   ```

4. [ ] Verify installation:
   ```bash
   node src/main.js --help
   ```
   (Should show available commands)

---

## Step 4: Add Realm Configuration (2 minutes)

1. [ ] Run the add-realm command:
   ```bash
   node src/main.js add-realm
   ```

2. [ ] When prompted, enter:
   - **Realm name:** `EU05` (or your instance name)
   - **Hostname:** `eu05-xxx.demandware.net` (your SFCC instance)
   - **Instance type:** `development` / `staging` / `sandbox`
   - **Client ID:** `[leave blank to use default from config]`
   - **Client Secret:** `[leave blank to use default from config]`

3. [ ] Verify config was saved:
   ```bash
   node src/main.js list-realms
   ```

**Note:** `config.json` contains credentials — don't commit to git!

---

## Step 5: Test WebDAV Connection (1 minute)

1. [ ] Check connectivity:
   ```bash
   node src/main.js check-log-access
   ```

2. [ ] Expected output:
   - `✓ EU05: Access OK — found N log files`

**If you get errors:**
- "401 Unauthorized" → Check Client ID / Client Secret
- "Connection timeout" → Verify hostname, check instance is running
- "Realm not found" → Run `add-realm` again

---

## Step 6: Configure Scan Settings (Optional)

Edit `src/config/config.json`:

- [ ] **timeWindowDays** — Days of logs to scan (default: `1`)
- [ ] **logCategories** — Log types to include (default: `customerror`, `customwarn`, `customdebug`, `service`, `api`, `jobs`)
- [ ] **siblingRepoPath** — Path to your SFCC cartridge repo for source mapping (e.g. `../my-sfcc-repo`)
- [ ] **redactInOutput** — Mask PII values in reports (default: `true`)
- [ ] **minOccurrencesToReport** — Minimum occurrences threshold (default: `1`)

---

## Ready to Scan!

```bash
# Full scan — all realms, default time window
node src/main.js scan-logs

# Single realm
node src/main.js scan-logs -r EU05

# Last 7 days
node src/main.js scan-logs -d 7
```

**What happens:**
1. Downloads matching log files via WebDAV to `logs/{realm}/`
2. Scans each file for PII patterns (email, phone, credit card, IBAN, BSN, etc.)
3. Maps findings to source code in sibling repo (if configured)
4. Generates report at `results/{realm}/{realm}_pii_report.txt`

---

## Output Structure

```
sfcc-pii-log-scanner/
├── config.json                      (DO NOT COMMIT)
├── logs/
│   └── {realm}/
│       └── *.log                    (downloaded log files)
└── results/
    └── {realm}/
        └── {realm}_pii_report.txt   (PII findings report)
```

---

## Managing Noisy Patterns

If the report contains false positives (e.g. health check endpoints), add them to the exclude list:

```bash
# Exact match
node src/main.js add-exclude "HealthCheck" -t exact -r "No customer data"

# Wildcard match
node src/main.js add-exclude "int_analytics_*" -t wildcard -r "Analytics only"

# View current list
node src/main.js list-excludes
```

---

## Troubleshooting

### "No realms configured"
```bash
node src/main.js add-realm
```

### "401 Unauthorized"
1. Check credentials in `src/config/config.json`
2. Verify user has WebDAV file access in BM

### "No log files found"
1. Increase `timeWindowDays` in config
2. Check `logCategories` — make sure desired log types are listed
3. Verify the instance has log files (BM → Administration → Site Development → Development Setup → Log Files)

### "Source mapping skipped"
Set `siblingRepoPath` in config to your SFCC cartridge repository path.

---

**Last Updated:** April 17, 2026
