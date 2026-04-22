import fs from 'fs';
import path from 'path';
import { createHash } from 'crypto';

import { getPiiPatterns } from './piiPatterns.js';
import { shouldRedactOutput } from '../config/helpers/helpers.js';
import { loadExcludeList, isExcluded } from './excludeList.js';
import { log } from '../scripts/loggingScript/log.js';

/**
 * @typedef {Object} PiiMatch
 * @property {string} type - PII type (from PII_TYPES)
 * @property {string} description - Pattern description
 * @property {string} matchedValue - The actual matched string (or redacted)
 * @property {string} context - Surrounding log line (redacted if configured)
 * @property {string} logFile - Source log file name
 * @property {number} lineNumber - Line number in the log file
 * @property {string} fingerprint - Hash of the non-PII surrounding context for deduplication
 * @property {string} logCategory - Log category (customerror, service, etc.)
 * @property {string|null} realmLabel - Realm label this match came from (e.g. "EU05 (staging)")
 */

/**
 * Extract the log category from a log file name.
 * SFCC log files: customerror-blade8-8-appserver-20260416.log
 * @param {string} fileName - Log file name
 * @returns {string} Log category
 */
function extractLogCategory(fileName) {
    const base = path.basename(fileName);
    const dashIndex = base.indexOf('-');
    return dashIndex > 0 ? base.substring(0, dashIndex) : base.replace('.log', '');
}

/**
 * Extract a service or custom log identifier from a log file name.
 * SFCC names service logs like: service-{serviceName}-blade...log
 * Custom logs like: custom-{logName}-blade...log
 * @param {string} fileName - Log file name
 * @returns {string|null} Service/log identifier or null
 */
function extractLogIdentifier(fileName) {
    const base = path.basename(fileName);
    // Match: service-{name}-blade or custom-{name}-blade
    const match = base.match(/^(?:service|custom)-(.+?)-blade/);
    return match ? match[1] : null;
}

/**
 * Generate a fingerprint for a log line by removing PII matches.
 * This groups identical log statements that contain different customer data.
 * @param {string} line - Full log line
 * @param {string} matchedValue - The PII value found
 * @returns {string} SHA-256 fingerprint of the sanitized line
 */
function generateFingerprint(line, matchedValue) {
    const sanitized = line.replace(matchedValue, '***PII***');
    return createHash('sha256').update(sanitized).digest('hex').substring(0, 16);
}

/**
 * Redact a matched PII value for report output.
 * Keeps first 2 and last 2 characters, masks the rest.
 * @param {string} value - Raw PII value
 * @param {string} type - PII type for type-specific redaction
 * @returns {string} Redacted string
 */
function redactValue(value, type) {
    if (value.length <= 4) {
        return '****';
    }
    return value.substring(0, 2) + '*'.repeat(value.length - 4) + value.substring(value.length - 2);
}

/**
 * Extract SFCC script path from a log line if present.
 * SFCC logs often include paths like: at int_service/cartridge/scripts/service.js:42
 * @param {string} line - Log line
 * @returns {string|null} Script path or null
 */
export function extractScriptPath(line) {
    // Match patterns like: cartridge/scripts/something.js or cartridge/controllers/something.js
    const scriptMatch = line.match(
        /(?:at\s+)?(\w+\/cartridge\/(?:scripts|controllers|models|modules|pipelines)\/[^\s:)]+)/
    );
    if (scriptMatch) {
        return scriptMatch[1];
    }

    // Match SFCC pipeline/controller references: Pipeline-StartNode or Controller-Action
    const controllerMatch = line.match(/\b([A-Z][a-zA-Z]+-[A-Z][a-zA-Z]+)\b/);
    if (controllerMatch) {
        return controllerMatch[1];
    }

    return null;
}

/**
 * Extract the SFCC service name from a log line if present.
 * Service log lines often start with the service ID.
 * @param {string} line - Log line
 * @returns {string|null} Service name or null
 */
export function extractServiceName(line) {
    // SFCC service log COMM prefix: custom.service.ServiceName.COMM
    const commMatch = line.match(/\bcustom\.service\.([^.\s]+)\.[A-Z]/);
    if (commMatch) {
        return commMatch[1];
    }

    const serviceMatch = line.match(/(?:service|Service)\s*[=:]\s*(\S+)/i);
    if (serviceMatch) {
        return serviceMatch[1];
    }

    // Common SFCC service log format: ServiceName CALL url
    const callMatch = line.match(/^(\S+)\s+(?:CALL|RESULT|ERROR)\s/);
    if (callMatch) {
        return callMatch[1];
    }

    return null;
}

/**
 * Scan a single log file for PII matches.
 * @param {string} filePath - Path to the log file
 * @param {string|null} [realmLabel] - Realm label to tag matches with
 * @returns {PiiMatch[]} Array of PII matches found
 */
export function scanLogFile(filePath, realmLabel = null) {
    const content = fs.readFileSync(filePath, 'utf-8');
    const lines = content.split(/\r?\n/);
    const fileName = path.basename(filePath);
    const logCategory = extractLogCategory(fileName);
    const logIdentifier = extractLogIdentifier(fileName);
    const patterns = getPiiPatterns();
    const excludeList = loadExcludeList();
    const redact = shouldRedactOutput();
    const matches = [];
    let lastServiceName = null;

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];

        // Track service name from COMM/HEAD lines so JSON body lines can inherit it
        const lineServiceName = extractServiceName(line);
        if (lineServiceName) lastServiceName = lineServiceName;

        if (isExcluded(line, excludeList)) {
            continue;
        }

        for (const pattern of patterns) {
            // Reset regex lastIndex for global patterns
            pattern.regex.lastIndex = 0;
            let regexMatch;

            while ((regexMatch = pattern.regex.exec(line)) !== null) {
                const matchedValue = regexMatch[0];

                // Run post-match validation if defined
                if (pattern.validate && !pattern.validate(matchedValue)) {
                    continue;
                }

                const fingerprint = generateFingerprint(line, matchedValue);
                const scriptPath = extractScriptPath(line);
                const serviceName = lineServiceName || lastServiceName;

                matches.push({
                    type: pattern.type,
                    description: pattern.description,
                    matchedValue: redact ? redactValue(matchedValue, pattern.type) : matchedValue,
                    context: redact ? line.replace(matchedValue, '[REDACTED]') : line,
                    logFile: fileName,
                    lineNumber: i + 1,
                    fingerprint,
                    logCategory,
                    logIdentifier,
                    scriptPath,
                    serviceName,
                    realmLabel
                });
            }
        }
    }

    return matches;
}

/**
 * Scan all downloaded log files, optionally tagged with a realm label per file.
 * @param {Array<{filePath: string, realmLabel: string|null}>} realmFilePairs - Files to scan with realm context
 * @returns {PiiMatch[]} All PII matches found across all files
 */
export function scanAllLogFiles(realmFilePairs) {
    const allMatches = [];

    for (let i = 0; i < realmFilePairs.length; i++) {
        const { filePath, realmLabel } = realmFilePairs[i];
        log(`Scanning (${i + 1}/${realmFilePairs.length}): ${path.basename(filePath)}`);

        const matches = scanLogFile(filePath, realmLabel);
        allMatches.push(...matches);
    }

    log(`Total PII matches found: ${allMatches.length}`);
    return allMatches;
}

/**
 * Group PII matches by fingerprint for deduplication.
 * Each unique fingerprint represents a unique "place" in code that logs PII.
 * @param {PiiMatch[]} matches - All raw matches
 * @returns {Map<string, Object>} Map of fingerprint → grouped match info
 */
export function groupMatchesByFingerprint(matches) {
    const groups = new Map();

    for (const match of matches) {
        if (!groups.has(match.fingerprint)) {
            groups.set(match.fingerprint, {
                fingerprint: match.fingerprint,
                piiTypes: new Set(),
                descriptions: new Set(),
                sampleContexts: [match.context],
                logCategory: match.logCategory,
                logIdentifier: match.logIdentifier,
                logFiles: new Set(),
                realms: new Set(),
                scriptPath: match.scriptPath,
                serviceName: match.serviceName,
                occurrences: 0
            });
        }

        const group = groups.get(match.fingerprint);
        group.piiTypes.add(match.type);
        group.descriptions.add(match.description);
        group.logFiles.add(match.logFile);
        if (match.realmLabel) group.realms.add(match.realmLabel);
        group.occurrences++;
        if (group.sampleContexts.length < 3 && !group.sampleContexts.includes(match.context)) {
            group.sampleContexts.push(match.context);
        }

        // Prefer non-null script path / service name / log identifier
        if (match.scriptPath && !group.scriptPath) {
            group.scriptPath = match.scriptPath;
        }
        if (match.serviceName && !group.serviceName) {
            group.serviceName = match.serviceName;
        }
        if (match.logIdentifier && !group.logIdentifier) {
            group.logIdentifier = match.logIdentifier;
        }
    }

    return groups;
}
