import fs from 'fs';
import path from 'path';
import { promises as fsp } from 'fs';
import pLimit from 'p-limit';

import { ALLOWED_EXTENSIONS, SKIP_DIRECTORIES, SCAN_CONFIG } from '../config/constants.js';

/**
 * File extensions to skip during source mapping.
 * These file types reference services/loggers but don't contain the actual log calls.
 */
const SOURCE_MAP_SKIP_EXTENSIONS = ['.isml', '.properties', '.xml', '.json'];

/**
 * Directories to skip during source mapping (frontend/static assets don't contain logging).
 */
const SOURCE_MAP_SKIP_DIRS = ['client', 'static', '__tests__', 'test', 'tests'];

/**
 * Patterns that indicate a line is a service definition, service usage, or logger creation.
 * Used to filter search results to only relevant logging/service code.
 */
const SERVICE_LOGGER_PATTERNS = [
    /createService/i,
    /getService/i,
    /LocalServiceRegistry/i,
    /ServiceRegistry/i,
    /Logger\.getLogger/i,
    /getLogger\s*\(/i,
    /\b\w*[Ss]ervice\w*\.call\s*\(/,
    /\.setURL\s*\(/,
    /\.addParam\s*\(/,
    /\.setRequestMethod\s*\(/,
    /\.log\s*\(/,
    /\.error\s*\(/,
    /\.warn\s*\(/,
    /\.info\s*\(/,
    /\.debug\s*\(/,
    /\.fatal\s*\(/
];
import { resolveCartridgePath } from '../io/util.js';
import { log } from '../scripts/loggingScript/log.js';

/**
 * @typedef {Object} SourceLocation
 * @property {string} filePath - Relative path in the sibling repo
 * @property {string} cartridge - Cartridge name
 * @property {number} lineNumber - Line number where the match was found
 * @property {string} lineContent - The matching source line
 * @property {string} matchedTerm - The search term that matched
 */

/**
 * Recursively collect all scannable files from a directory.
 * @param {string} dirPath - Directory to scan
 * @returns {string[]} Array of file paths
 */
function collectFiles(dirPath) {
    const files = [];

    function walk(dir) {
        try {
            const entries = fs.readdirSync(dir, { withFileTypes: true });
            for (const entry of entries) {
                if (entry.isDirectory()) {
                    if (!SKIP_DIRECTORIES.includes(entry.name) && !SOURCE_MAP_SKIP_DIRS.includes(entry.name)) {
                        walk(path.join(dir, entry.name));
                    }
                } else if (entry.isFile()) {
                    const ext = path.extname(entry.name);
                    if (ALLOWED_EXTENSIONS.includes(ext) && !SOURCE_MAP_SKIP_EXTENSIONS.includes(ext)) {
                        files.push(path.join(dir, entry.name));
                    }
                }
            }
        } catch {
            // Skip inaccessible directories
        }
    }

    walk(dirPath);
    return files;
}

/**
 * Extract the cartridge name from a file path.
 * @param {string} filePath - Full file path
 * @returns {string} Cartridge name or 'unknown'
 */
function getCartridgeName(filePath) {
    const normalized = filePath.replace(/\\/g, '/');
    const match = normalized.match(/\/cartridges\/([^/]+)\//);
    if (match) return match[1];
    const match2 = normalized.match(/\/([^/]+)\/cartridge\//);
    if (match2) return match2[1];
    return 'unknown';
}

/**
 * Check if a line contains a service definition, service call, or logger pattern.
 * @param {string} line - Source code line
 * @returns {boolean} True if line looks like a service/logger usage
 */
function isServiceOrLoggerLine(line) {
    return SERVICE_LOGGER_PATTERNS.some(pattern => pattern.test(line));
}

/**
 * Search a single file for service/logger usage matching any of the given search terms.
 * Only returns lines that contain both the search term AND a service/logger pattern.
 * @param {Object} options - Search options
 * @param {string} options.filePath - File to search
 * @param {string[]} options.searchTerms - Terms to look for
 * @param {string} options.repoRoot - Root path of the repo
 * @returns {Promise<SourceLocation[]>} Array of matching locations
 */
async function searchFile({ filePath, searchTerms, repoRoot }) {
    const content = await fsp.readFile(filePath, 'utf-8');
    const relativePath = path.relative(repoRoot, filePath).replace(/\\/g, '/');
    const cartridge = getCartridgeName(filePath);

    // Fast pre-filter: skip file if it doesn't contain any term (case-insensitive)
    const contentLower = content.toLowerCase();
    const hasAnyTerm = searchTerms.some(term => contentLower.includes(term.toLowerCase()));
    if (!hasAnyTerm) return [];

    const lines = content.split(/\r?\n/);
    const results = [];

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const lineLower = line.toLowerCase();
        for (const term of searchTerms) {
            if (lineLower.includes(term.toLowerCase()) && isServiceOrLoggerLine(line)) {
                results.push({
                    filePath: relativePath,
                    cartridge,
                    lineNumber: i + 1,
                    lineContent: line.trim(),
                    matchedTerm: term
                });
            }
        }
    }

    return results;
}

/**
 * Build the set of unique search terms from all fingerprint groups.
 * Extracts script file names, service names, and log identifiers from PII findings.
 * @param {Map<string, Object>} fingerprintGroups - Grouped PII matches
 * @returns {{ searchTermMap: Map<string, string[]>, scriptTerms: Set<string> }}
 */
function buildSearchTerms(fingerprintGroups) {
    const searchTermMap = new Map();
    const scriptTerms = new Set();

    for (const [fingerprint, group] of fingerprintGroups) {
        const terms = [];

        if (group.scriptPath) {
            const scriptFile = path.basename(group.scriptPath);
            terms.push(scriptFile);
            scriptTerms.add(scriptFile);

            const pathParts = group.scriptPath.split('/');
            if (pathParts.length > 1) {
                const shortPath = pathParts.slice(-2).join('/');
                terms.push(shortPath);
                scriptTerms.add(shortPath);
            }
        }

        if (group.serviceName) {
            terms.push(group.serviceName);
        }

        // Use log identifier from file name (e.g. "svs" from service-svs-blade...log)
        // This is the SFCC service ID or Logger category — search for it directly.
        // NOTE: logIdentifier is broad (matches entire cartridge), so locations matched
        // only via this term are marked isScriptMatch=false and receive no sample context.
        if (group.logIdentifier) {
            terms.push(group.logIdentifier);
        }

        for (const term of terms) {
            if (!searchTermMap.has(term)) {
                searchTermMap.set(term, []);
            }
            searchTermMap.get(term).push(fingerprint);
        }
    }

    return { searchTermMap, scriptTerms };
}

/**
 * Collect files to search from relevant cartridge directories.
 * If site cartridge paths are available, only searches those cartridges.
 * Falls back to searching the entire repo.
 * @param {Object} options - Collection options
 * @param {string} options.repoPath - Path to the sibling repo
 * @param {Map<string, string[]>} options.siteCartridges - Site → cartridge name arrays
 * @returns {string[]} Array of file paths to search
 */
function collectSearchableFiles({ repoPath, siteCartridges }) {
    if (siteCartridges.size === 0) {
        log('No site cartridge paths available — searching entire repository');
        return collectFiles(repoPath);
    }

    // Collect unique cartridge names across all sites
    const allCartridgeNames = new Set();
    for (const cartridges of siteCartridges.values()) {
        for (const name of cartridges) {
            allCartridgeNames.add(name);
        }
    }

    log(`Searching ${allCartridgeNames.size} unique cartridges from site configurations`);

    const files = [];
    const resolved = new Set();

    for (const cartridgeName of allCartridgeNames) {
        const cartridgePath = resolveCartridgePath(repoPath, cartridgeName);
        if (cartridgePath && !resolved.has(cartridgePath)) {
            resolved.add(cartridgePath);
            files.push(...collectFiles(cartridgePath));
        }
    }

    if (files.length === 0) {
        log('No cartridge directories found — falling back to full repo search');
        return collectFiles(repoPath);
    }

    return files;
}

/**
 * Find which sites use a given cartridge.
 * @param {string} cartridgeName - Cartridge name to look up
 * @param {Map<string, string[]>} siteCartridges - Site → cartridge names
 * @returns {string[]} Array of site IDs that include this cartridge
 */
function findSitesUsingCartridge(cartridgeName, siteCartridges) {
    const sites = [];
    for (const [siteId, cartridges] of siteCartridges) {
        if (cartridges.includes(cartridgeName)) {
            sites.push(siteId);
        }
    }
    return sites;
}

/**
 * Map PII fingerprint groups to source code locations in the sibling repo.
 * Searches cartridge directories for script paths and service names.
 * @param {Object} options - Mapping options
 * @param {Map<string, Object>} options.fingerprintGroups - Grouped PII matches
 * @param {string} options.repoPath - Absolute path to the sibling SFCC repository
 * @param {Map<string, string[]>} options.siteCartridges - Site → cartridge path arrays
 * @returns {Promise<Map<string, SourceLocation[]>>} Map of fingerprint → source locations
 */
export async function mapToSource({ fingerprintGroups, repoPath, siteCartridges }) {
    if (!repoPath || !fs.existsSync(repoPath)) {
        log('Sibling repo path not found — skipping source mapping');
        return new Map();
    }

    log(`Scanning sibling repo: ${repoPath}`);
    const allFiles = collectSearchableFiles({ repoPath, siteCartridges });
    log(`Found ${allFiles.length} scannable files`);

    const { searchTermMap, scriptTerms } = buildSearchTerms(fingerprintGroups);
    const allSearchTerms = [...searchTermMap.keys()];

    if (allSearchTerms.length === 0) {
        log('No search terms extracted from PII matches — source mapping skipped');
        return new Map();
    }

    log(`Searching for ${allSearchTerms.length} unique terms across ${allFiles.length} files...`);

    const limit = pLimit(SCAN_CONFIG.maxConcurrentReads);
    const searchTasks = allFiles.map(filePath =>
        limit(() => searchFile({ filePath, searchTerms: allSearchTerms, repoRoot: repoPath }))
    );

    const results = await Promise.all(searchTasks);
    const allLocations = results.flat();

    // Enrich locations with site info and match precision
    for (const location of allLocations) {
        location.sites = findSitesUsingCartridge(location.cartridge, siteCartridges);
        location.isScriptMatch = scriptTerms.has(location.matchedTerm);
    }

    log(`Found ${allLocations.length} source matches`);

    // Map results back to fingerprints
    const fingerprintToSources = new Map();
    for (const location of allLocations) {
        const fingerprints = searchTermMap.get(location.matchedTerm) || [];
        for (const fp of fingerprints) {
            if (!fingerprintToSources.has(fp)) {
                fingerprintToSources.set(fp, []);
            }
            fingerprintToSources.get(fp).push(location);
        }
    }

    return fingerprintToSources;
}
