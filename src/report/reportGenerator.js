import fs from 'fs';
import path from 'path';

import { PII_SEVERITY, SEVERITY_ORDER, SEPARATOR } from '../config/constants.js';
import { getMinOccurrences } from '../config/helpers/helpers.js';
import { log } from '../scripts/loggingScript/log.js';

/**
 * @typedef {Object} CodeLocationGroup
 * @property {string} locationKey - "filePath:lineNumber" key
 * @property {string} filePath - Relative source file path
 * @property {string} cartridge - Cartridge name
 * @property {number} lineNumber - Line number in source
 * @property {string} lineContent - Source code line
 * @property {string[]} sites - Sites using this cartridge
 * @property {string[]} realmLabels - Realm labels where this PII was detected
 * @property {Set<string>} piiTypes - PII types found at this location
 * @property {Set<string>} logCategories - Log categories where this appeared
 * @property {Set<string>} logFiles - Log files containing matches
 * @property {number} occurrences - Total occurrences across all log files
 * @property {string[]} sampleContexts - Sample log lines for context (up to 3 distinct values)
 */

/**
 * Generate the PII report for a realm.
 * Groups findings by source code location so developers know exactly where to fix.
 * @param {Object} options - Report generation options
 * @param {string} options.realmName - Realm name
 * @param {Map<string, Object>} options.fingerprintGroups - Grouped PII matches
 * @param {Map<string, Array>} options.sourceMap - Fingerprint → source locations
 * @param {string} options.outputDir - Directory to write the report
 * @param {Map<string, string[]>} [options.siteCartridges] - Site → cartridge names
 * @returns {{ reportPath: string, codeLocations: CodeLocationGroup[] }} Report path and mapped locations
 */
export function generateReport({ realmName, fingerprintGroups, sourceMap, outputDir, siteCartridges }) {
    const minOccurrences = getMinOccurrences();
    const lines = [];
    const now = new Date().toISOString();

    // Build code-location-grouped data
    const { codeLocations, unmappedGroups } = buildCodeLocationGroups({
        fingerprintGroups,
        sourceMap,
        minOccurrences
    });

    // Header
    lines.push(SEPARATOR);
    lines.push(`PII Log Scan Report — ${realmName}`);
    lines.push(`Generated: ${now}`);
    lines.push(SEPARATOR);
    lines.push('');

    // Summary
    const stats = buildStats(codeLocations, unmappedGroups);
    lines.push('Summary:');
    lines.push(`  Unique code locations with PII: ${stats.mappedLocations}`);
    lines.push(`  Unmapped PII groups: ${stats.unmappedCount}`);
    lines.push(`  Total log occurrences: ${stats.totalOccurrences}`);
    lines.push('');

    lines.push('Severity Breakdown:');
    for (const severity of SEVERITY_ORDER) {
        const count = stats.bySeverity[severity] || 0;
        if (count > 0) {
            lines.push(`  ${severity}: ${count} location(s)`);
        }
    }
    lines.push('');

    // Mapped section — grouped by code location
    if (codeLocations.length > 0) {
        lines.push(SEPARATOR);
        lines.push('MAPPED — Source code locations to fix');
        lines.push(SEPARATOR);
        lines.push('');

        const sorted = sortBySeverity(codeLocations);

        for (const loc of sorted) {
            const severity = getMaxSeverity(loc.piiTypes);
            const piiTypes = [...loc.piiTypes].join(', ');
            const categories = [...loc.logCategories].join(', ');
            const siteList = loc.sites.length > 0 ? loc.sites.join(', ') : 'all sites';
            const realmList = loc.realmLabels.length > 0 ? loc.realmLabels.join(', ') : '-';

            lines.push(`[${severity}] ${loc.filePath}:${loc.lineNumber}`);
            lines.push(`  Cartridge: ${loc.cartridge}`);
            lines.push(`  Active on: ${siteList}`);
            lines.push(`  Detected in: ${realmList}`);
            lines.push(`  PII types: ${piiTypes}`);
            lines.push(`  Log categories: ${categories}`);
            lines.push(`  Occurrences: ${loc.occurrences}`);
            lines.push(`  Source line: ${truncate(loc.lineContent, 120)}`);
            lines.push(`  Sample log: ${truncate(loc.sampleContexts[0], 120)}`);
            lines.push(`  Recommendation: ${getRecommendation(severity)}`);
            lines.push('');
        }
    }

    // Unmapped section
    if (unmappedGroups.length > 0) {
        lines.push(SEPARATOR);
        lines.push('UNMAPPED — Source location not identified');
        lines.push(SEPARATOR);
        lines.push('');

        const sorted = sortBySeverity(unmappedGroups);

        for (const group of sorted) {
            const severity = getMaxSeverity(group.piiTypes);
            const piiTypes = [...group.piiTypes].join(', ');
            const identifier = group.serviceName || group.logIdentifier || group.scriptPath
                || `fingerprint:${group.fingerprint}`;

            lines.push(`[${severity}] ${identifier}`);
            lines.push(`  PII types: ${piiTypes}`);
            lines.push(`  Log category: ${group.logCategory}`);
            lines.push(`  Occurrences: ${group.occurrences}`);
            lines.push(`  Log files: ${[...group.logFiles].join(', ')}`);
            lines.push(`  Sample: ${truncate(group.sampleContexts[0], 120)}`);
            lines.push(`  Recommendation: ${getRecommendation(severity)}`);
            lines.push('');
        }
    }

    // Write report
    fs.mkdirSync(outputDir, { recursive: true });
    const reportPath = path.join(outputDir, `${realmName}_pii_report.txt`);
    fs.writeFileSync(reportPath, lines.join('\n'), 'utf-8');
    log(`Report written to: ${reportPath}`);

    return { reportPath, codeLocations };
}

/**
 * Generate a concise AI-ready prompt file for fixing PII logging issues.
 * Only includes mapped code locations, grouped by file for minimal token usage.
 * @param {Object} options - Options
 * @param {string} options.realmName - Realm name
 * @param {CodeLocationGroup[]} options.codeLocations - Mapped code locations
 * @param {string} options.outputDir - Directory to write the file
 * @returns {string} Path to the written prompt file
 */
export function generateFixPrompt({ realmName, codeLocations, outputDir }) {
    if (codeLocations.length === 0) return '';

    const sorted = sortBySeverity(codeLocations);

    // Group by file path, filtering out pure logger definition lines, static log messages and error-only logs
    const byFile = new Map();
    for (const loc of sorted) {
        if (isLoggerDefinitionLine(loc.lineContent)) continue;
        if (isStaticLogMessage(loc.lineContent)) continue;
        if (isErrorOnlyLogMessage(loc.lineContent)) continue;
        if (isPassthroughWrapper(loc.lineContent)) continue;
        if (!byFile.has(loc.filePath)) {
            byFile.set(loc.filePath, []);
        }
        byFile.get(loc.filePath).push(loc);
    }

    const totalLocations = [...byFile.values()].reduce((sum, locs) => sum + locs.length, 0);

    const lines = [];

    lines.push('# PII Leak Fix Instructions');
    lines.push('');
    lines.push('The log files of this SFCC project contain leaked PII (personal data).');
    lines.push('Below are the exact source code locations that log sensitive data.');
    lines.push('');
    lines.push('## Rules');
    lines.push('- Only fix entries where you can clearly identify the logging call and the PII being logged.');
    lines.push('- If an entry is unclear or ambiguous, SKIP it — we will handle it in the next iteration.');
    lines.push('- Mask PII before it reaches any log/service call. Use partial masking (e.g. j***@***.com, J*** D***, ****1234).');
    lines.push('- For service framework calls that auto-log request/response, implement filterLogMessage in the service definition.');
    lines.push('- Do NOT remove log statements entirely — only mask the sensitive fields.');
    lines.push('- Do NOT change business logic, only the logging/masking.');
    lines.push('');
    lines.push(`## Locations (${totalLocations} total across ${byFile.size} files)`);
    lines.push('');

    for (const [filePath, locations] of byFile) {
        lines.push(`### ${filePath}`);
        for (const loc of locations) {
            const severity = getMaxSeverity(loc.piiTypes);
            const piiTypes = [...loc.piiTypes].join(', ');
            const realmInfo = loc.realmLabels.length > 1 ? ` | realms: ${loc.realmLabels.join(', ')}` : '';
            lines.push(`- L${loc.lineNumber} [${severity}] PII: ${piiTypes}${realmInfo}`);
            lines.push(`  \`${truncate(loc.lineContent, 100)}\``);
            for (const sample of loc.sampleContexts) {
                lines.push(`  Sample: ${truncate(sample, 120)}`);
            }
        }
        lines.push('');
    }

    fs.mkdirSync(outputDir, { recursive: true });
    const promptPath = path.join(outputDir, `${realmName}_fix_prompt.txt`);
    fs.writeFileSync(promptPath, lines.join('\n'), 'utf-8');
    log(`Fix prompt written to: ${promptPath}`);

    return promptPath;
}

/**
 * Build code-location-grouped data from fingerprint groups and source map.
 * Multiple fingerprints that map to the same file:line are merged into one entry.
 * @param {Object} options - Build options
 * @param {Map<string, Object>} options.fingerprintGroups - Fingerprint groups
 * @param {Map<string, Array>} options.sourceMap - Fingerprint → source locations
 * @param {number} options.minOccurrences - Minimum occurrence threshold
 * @returns {{ codeLocations: CodeLocationGroup[], unmappedGroups: Object[] }}
 */
function buildCodeLocationGroups({ fingerprintGroups, sourceMap, minOccurrences }) {
    const locationMap = new Map();
    const unmappedGroups = [];

    for (const [fingerprint, group] of fingerprintGroups) {
        if (group.occurrences < minOccurrences) continue;

        const sources = sourceMap.get(fingerprint) || [];

        if (sources.length === 0) {
            unmappedGroups.push(group);
            continue;
        }

        // Deduplicate sources by file:line
        const seen = new Set();
        for (const source of sources) {
            const key = `${source.filePath}:${source.lineNumber}`;
            if (seen.has(key)) continue;
            seen.add(key);

            if (!locationMap.has(key)) {
                locationMap.set(key, {
                    locationKey: key,
                    filePath: source.filePath,
                    cartridge: source.cartridge,
                    lineNumber: source.lineNumber,
                    lineContent: source.lineContent,
                    sites: source.sites || [],
                    realmLabels: [...(group.realms || [])],
                    piiTypes: new Set(),
                    logCategories: new Set(),
                    logFiles: new Set(),
                    occurrences: 0,
                    sampleContexts: source.isScriptMatch ? [...group.sampleContexts] : []
                });
            }

            const loc = locationMap.get(key);
            for (const type of group.piiTypes) loc.piiTypes.add(type);
            loc.logCategories.add(group.logCategory);
            for (const file of group.logFiles) loc.logFiles.add(file);
            for (const realm of (group.realms || [])) {
                if (!loc.realmLabels.includes(realm)) loc.realmLabels.push(realm);
            }
            loc.occurrences += group.occurrences;
            // Upgrade to precise samples if a later group has a script-path match for this location
            if (source.isScriptMatch && loc.sampleContexts.length === 0) {
                loc.sampleContexts.push(...group.sampleContexts);
            }
        }
    }

    return {
        codeLocations: [...locationMap.values()],
        unmappedGroups
    };
}

/**
 * Build summary statistics.
 * @param {CodeLocationGroup[]} codeLocations - Mapped locations
 * @param {Object[]} unmappedGroups - Unmapped groups
 * @returns {Object} Stats object
 */
function buildStats(codeLocations, unmappedGroups) {
    const bySeverity = {};
    let totalOccurrences = 0;

    for (const loc of codeLocations) {
        const severity = getMaxSeverity(loc.piiTypes);
        bySeverity[severity] = (bySeverity[severity] || 0) + 1;
        totalOccurrences += loc.occurrences;
    }

    for (const group of unmappedGroups) {
        const severity = getMaxSeverity(group.piiTypes);
        bySeverity[severity] = (bySeverity[severity] || 0) + 1;
        totalOccurrences += group.occurrences;
    }

    return {
        mappedLocations: codeLocations.length,
        unmappedCount: unmappedGroups.length,
        totalOccurrences,
        bySeverity
    };
}

/**
 * Get the highest severity from a set of PII types.
 * @param {Set<string>} piiTypes - Set of PII type strings
 * @returns {string} Highest severity level
 */
function getMaxSeverity(piiTypes) {
    let maxIndex = SEVERITY_ORDER.length - 1;
    for (const type of piiTypes) {
        const severity = PII_SEVERITY[type] || 'LOW';
        const index = SEVERITY_ORDER.indexOf(severity);
        if (index < maxIndex) {
            maxIndex = index;
        }
    }
    return SEVERITY_ORDER[maxIndex];
}

/**
 * Sort entries by severity (CRITICAL first).
 * @param {Array} entries - Entries with piiTypes set
 * @returns {Array} Sorted entries
 */
function sortBySeverity(entries) {
    return [...entries].sort((a, b) => {
        const aMax = getMaxSeverity(a.piiTypes);
        const bMax = getMaxSeverity(b.piiTypes);
        return SEVERITY_ORDER.indexOf(aMax) - SEVERITY_ORDER.indexOf(bMax);
    });
}

/**
 * Check if a source line is a pure logger variable definition with no actual log call.
 * These lines only create a Logger reference and don't log any data themselves.
 * @param {string} lineContent - Source code line
 * @returns {boolean} True if the line is only a logger initialization
 */
function isLoggerDefinitionLine(lineContent) {
    if (!lineContent) return false;
    if (!lineContent.toLowerCase().includes('getlogger')) return false;
    const hasLogCall = /\.(error|warn|info|debug|fatal|log)\s*\(/.test(lineContent);
    const hasServiceOrCall = /createService\s*\(|\b\w*[Ss]ervice\w*\.call\s*\(/.test(lineContent);
    return !hasLogCall && !hasServiceOrCall;
}

/**
 * Check if a log call line contains only a static string literal with no dynamic data.
 * Such lines cannot log PII regardless of what the surrounding service logs.
 * @param {string} lineContent - Source code line
 * @returns {boolean} True if the log call only logs a static string
 */
function isStaticLogMessage(lineContent) {
    if (!lineContent) return false;
    const logCallMatch = lineContent.match(/\.(error|warn|info|debug|fatal|log)\s*\((.*)$/i);
    if (!logCallMatch) return false;
    const args = logCallMatch[2];
    // Must start with a string literal
    if (!/^\s*['"]/.test(args)) return false;
    // Dynamic indicators: variable concatenation, .concat(), template interpolation
    if (/\+/.test(args)) return false;
    if (/\.concat\s*\(/.test(args)) return false;
    if (/\$\{/.test(args)) return false;
    // SFCC placeholder format: ('message {0}', variable) — comma after first string means dynamic args
    const afterFirstString = args.replace(/^['"][^'"]*['"]/, '');
    if (/,\s*\S/.test(afterFirstString)) return false;
    return true;
}

/**
 * Regex matching common catch-block error variable expressions.
 * Covers bare variables and common property/method accessors.
 */
const ERROR_VAR_RE = /^(err|error|e|ex|exception)(\.(toString\(\)|message|stack|name))?$/;

/**
 * Check if a log call line's only dynamic content is a catch-block error variable.
 * Error objects hold technical exception details, not personal data.
 * Handles patterns: 'msg' + error, 'msg'.concat(err.toString()), log.error(e.message)
 * Does NOT filter when additional non-error variables are present (e.g. + order.orderNo).
 * @param {string} lineContent - Source code line
 * @returns {boolean} True if the only dynamic argument is an error/catch variable
 */
function isErrorOnlyLogMessage(lineContent) {
    if (!lineContent) return false;
    const logCallMatch = lineContent.match(/\.(error|warn|info|debug|fatal|log)\s*\((.+)$/i);
    if (!logCallMatch) return false;

    // Strip exactly one trailing ';' then one trailing ')' — the outer log call's closing paren.
    // Using two single-step strips avoids corrupting nested parens like err.toString().
    const args = logCallMatch[2].trim().replace(/;\s*$/, '').replace(/\)\s*$/, '').trim();

    // Case: entire argument is just an error variable, e.g. log.error(err.message)
    if (ERROR_VAR_RE.test(args)) return true;

    // Must start with a string literal for the remaining checks
    if (!/^['"]/.test(args)) return false;

    // Strip the leading string literal
    const afterStr = args.replace(/^(['"])[^'"]*\1\s*/, '').trim();
    if (!afterStr) return true;

    // .concat(errorVar) where errorVar may include a known accessor like .toString()
    const concatOnly = afterStr.match(/^\.concat\s*\(\s*([\w$]+(?:\.(?:toString\(\)|message|stack|name))?)\s*\)$/);
    if (concatOnly) return ERROR_VAR_RE.test(concatOnly[1].trim());

    // + errorVar — nothing else after (no further + or .concat)
    const plusOnly = afterStr.match(/^\+\s*(.+)$/);
    if (plusOnly) {
        const rest = plusOnly[1].trim().replace(/;$/, '').trim();
        // Reject if there are more dynamic segments after the error var
        if (/\+/.test(rest) || /\.concat\s*\(/.test(rest)) return false;
        return ERROR_VAR_RE.test(rest);
    }

    return false;
}

/**
 * Regex: log method call whose sole argument is a single bare identifier (pass-through wrapper).
 * Example: return Logger.getLogger('X', 'Y').fatal(msg)
 */
const PASSTHROUGH_LOG_RE = /\.(fatal|error|warn|info|debug|log)\s*\(\s*[a-zA-Z_$][a-zA-Z0-9_$]*\s*\)\s*[;)]?\s*$/;

/**
 * Check if a source line is a pass-through log wrapper that relays a variable without transformation.
 * These are wrapper functions (return logger.fatal(msg)) where the real logging happens at call sites.
 * @param {string} lineContent - Source code line
 * @returns {boolean} True if the line is a pass-through wrapper
 */
function isPassthroughWrapper(lineContent) {
    if (!lineContent) return false;
    return lineContent.trimStart().startsWith('return ') && PASSTHROUGH_LOG_RE.test(lineContent);
}

/**
 * Truncate a string to a maximum length.
 * @param {string} str - String to truncate
 * @param {number} maxLen - Maximum length
 * @returns {string} Truncated string
 */
function truncate(str, maxLen) {
    if (!str || str.length <= maxLen) return str || '';
    return str.substring(0, maxLen - 3) + '...';
}

/**
 * Get a recommendation string based on severity.
 * @param {string} severity - Severity level
 * @returns {string} Recommendation text
 */
function getRecommendation(severity) {
    if (severity === 'CRITICAL') {
        return 'URGENT — Remove this log statement or mask all sensitive data before logging';
    }
    if (severity === 'HIGH') {
        return 'Mask/obfuscate PII before logging — use a sanitize() wrapper';
    }
    if (severity === 'MEDIUM') {
        return 'Consider masking — replace with partial values (e.g. J*** D***)';
    }
    return 'Low risk — review if this data is necessary in logs';
}
