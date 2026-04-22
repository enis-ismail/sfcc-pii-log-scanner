import fs from 'fs';
import path from 'path';
import { exec } from 'child_process';

import { DIRECTORIES } from '../config/constants.js';

/**
 * Get sibling directories of the current project (potential SFCC repos).
 * @returns {string[]} Array of sibling directory names sorted alphabetically
 */
export function getSiblingRepositories() {
    try {
        const parentDir = path.dirname(process.cwd());
        const currentDirName = path.basename(process.cwd());
        const entries = fs.readdirSync(parentDir);

        return entries.filter(entry => {
            if (entry === currentDirName || entry.startsWith('.')) {
                return false;
            }
            const fullPath = path.join(parentDir, entry);
            return fs.statSync(fullPath).isDirectory();
        }).sort();
    } catch {
        return [];
    }
}

/**
 * Recursively search for cartridge folders in a project directory.
 * Detects both `/cartridges/xyz/` and `/xyz/cartridge/` structures.
 * @param {string} searchPath - Root path to search from
 * @returns {string[]} Array of cartridge names found
 */
export function findCartridgeFolders(searchPath) {
    const cartridgeNames = new Set();

    function walk(dir) {
        try {
            const entries = fs.readdirSync(dir, { withFileTypes: true });

            for (const entry of entries) {
                if (!entry.isDirectory() || entry.name.startsWith('.') || entry.name === 'node_modules') {
                    continue;
                }

                const fullPath = path.join(dir, entry.name);

                if (entry.name === 'cartridges') {
                    const children = fs.readdirSync(fullPath, { withFileTypes: true });
                    for (const child of children) {
                        if (child.isDirectory() && !child.name.startsWith('.')) {
                            cartridgeNames.add(child.name);
                        }
                    }
                } else {
                    const cartridgeDir = path.join(fullPath, 'cartridge');
                    if (fs.existsSync(cartridgeDir) && fs.statSync(cartridgeDir).isDirectory()) {
                        cartridgeNames.add(entry.name);
                    } else {
                        walk(fullPath);
                    }
                }
            }
        } catch {
            // Skip inaccessible directories
        }
    }

    walk(searchPath);
    return Array.from(cartridgeNames).sort();
}

/**
 * Resolve the full path to a cartridge's directory within a repository.
 * Searches for the cartridge name in either /cartridges/name/ or /name/cartridge/ layout.
 * @param {string} repoPath - Root path of the sibling repository
 * @param {string} cartridgeName - Name of the cartridge to find
 * @returns {string|null} Full path to the cartridge root, or null if not found
 */
export function resolveCartridgePath(repoPath, cartridgeName) {
    function search(dir, depth) {
        if (depth > 4) return null;
        try {
            const entries = fs.readdirSync(dir, { withFileTypes: true });
            for (const entry of entries) {
                if (!entry.isDirectory() || entry.name.startsWith('.') || entry.name === 'node_modules') {
                    continue;
                }
                const fullPath = path.join(dir, entry.name);

                if (entry.name === 'cartridges') {
                    const target = path.join(fullPath, cartridgeName);
                    if (fs.existsSync(target) && fs.statSync(target).isDirectory()) {
                        return target;
                    }
                } else if (entry.name === cartridgeName) {
                    const cartridgeDir = path.join(fullPath, 'cartridge');
                    if (fs.existsSync(cartridgeDir) && fs.statSync(cartridgeDir).isDirectory()) {
                        return fullPath;
                    }
                } else {
                    const result = search(fullPath, depth + 1);
                    if (result) return result;
                }
            }
        } catch {
            // Skip inaccessible
        }
        return null;
    }

    return search(repoPath, 0);
}

/**
 * Get the results path for a realm.
 * @param {string} realmName - Realm name
 * @returns {string} Absolute path to the realm results directory
 */
export function getResultsPath(realmName) {
    return path.resolve(DIRECTORIES.results, realmName);
}

/**
 * Ensure the results directory exists for a realm.
 * @param {string} realmName - Realm name
 * @returns {string} Absolute path to the created directory
 */
export function ensureResultsDir(realmName) {
    const dir = getResultsPath(realmName);
    fs.mkdirSync(dir, { recursive: true });
    return dir;
}

/**
 * Ensure the logs directory exists for a realm.
 * @param {string} realmName - Realm name
 * @returns {string} Absolute path to the created directory
 */
export function ensureLogsDir(realmName) {
    const dir = path.resolve(DIRECTORIES.logs, realmName);
    fs.mkdirSync(dir, { recursive: true });
    return dir;
}

/**
 * Return absolute paths of all .log files already downloaded for a realm.
 * @param {string} realmSlug - Realm slug (e.g. "EU05_development")
 * @returns {string[]} Array of absolute file paths
 */
export function getExistingLogFiles(realmSlug) {
    const dir = path.resolve(DIRECTORIES.logs, realmSlug);
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir)
        .filter(f => f.endsWith('.log'))
        .map(f => path.join(dir, f));
}

/**
 * Open a file in VS Code editor.
 * @param {string} filePath - Path to the file to open
 */
export function openFileInVSCode(filePath) {
    exec(`code "${filePath}"`);
}
