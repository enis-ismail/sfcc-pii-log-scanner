import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const EXCLUDE_FILE = path.resolve(__dirname, '../config/log_exclude.json');

/**
 * Load the exclude list from config.
 * @returns {Object} Exclude list configuration
 */
export function loadExcludeList() {
    if (!fs.existsSync(EXCLUDE_FILE)) {
        return { patterns: [] };
    }
    return JSON.parse(fs.readFileSync(EXCLUDE_FILE, 'utf-8'));
}

/**
 * Save the exclude list to config.
 * @param {Object} list - Exclude list to save
 */
export function saveExcludeList(list) {
    fs.writeFileSync(EXCLUDE_FILE, JSON.stringify(list, null, 2) + '\n', 'utf-8');
}

/**
 * Check if a log line should be excluded from scanning.
 * Matches against cartridge names, service IDs, or arbitrary string patterns.
 * @param {string} line - Log line to check
 * @param {Object} excludeList - Loaded exclude list
 * @returns {boolean} True if line should be skipped
 */
export function isExcluded(line, excludeList) {
    if (!excludeList.patterns || excludeList.patterns.length === 0) {
        return false;
    }

    const lowerLine = line.toLowerCase();

    for (const entry of excludeList.patterns) {
        if (entry.type === 'exact' && lowerLine.includes(entry.pattern.toLowerCase())) {
            return true;
        }
        if (entry.type === 'wildcard') {
            const escaped = entry.pattern
                .replace(/[.+^${}()|[\]\\]/g, '\\$&')
                .replace(/\*/g, '.*');
            if (new RegExp(escaped, 'i').test(line)) {
                return true;
            }
        }
    }

    return false;
}

/**
 * Add a pattern to the exclude list.
 * @param {Object} entry - Exclude entry { pattern, type, reason }
 */
export function addToExcludeList(entry) {
    const list = loadExcludeList();
    list.patterns.push(entry);
    saveExcludeList(list);
}

/**
 * Remove a pattern from the exclude list.
 * @param {string} pattern - Pattern string to remove
 * @returns {boolean} True if pattern was found and removed
 */
export function removeFromExcludeList(pattern) {
    const list = loadExcludeList();
    const initialLength = list.patterns.length;
    list.patterns = list.patterns.filter(e => e.pattern !== pattern);
    if (list.patterns.length < initialLength) {
        saveExcludeList(list);
        return true;
    }
    return false;
}
