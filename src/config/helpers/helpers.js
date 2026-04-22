import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CONFIG_PATH = path.resolve(__dirname, '../config.json');
const DEFAULT_CONFIG_PATH = path.resolve(__dirname, '../config.example.json');

/**
 * Load the project configuration from config.json.
 * Creates a default config from config.example.json if missing.
 * @returns {Object} Parsed configuration object
 */
export function loadConfig() {
    if (!fs.existsSync(CONFIG_PATH)) {
        const defaultConfig = fs.readFileSync(DEFAULT_CONFIG_PATH, 'utf-8');
        fs.writeFileSync(CONFIG_PATH, defaultConfig, 'utf-8');
        console.log('Created default config.json — please fill in your instance details.');
    }
    return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8'));
}

/**
 * Save the configuration back to config.json.
 * @param {Object} config - Configuration object to save
 */
export function saveConfig(config) {
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2) + '\n', 'utf-8');
}

/**
 * Get all configured realms.
 * @returns {Array<Object>} Array of realm configuration objects
 */
export function getAvailableRealms() {
    const config = loadConfig();
    return config.realms || [];
}

/**
 * Build a display label for a realm (e.g. "EU05 (development)").
 * @param {Object} realm - Realm configuration object
 * @returns {string} Human-readable realm label
 */
export function getRealmLabel(realm) {
    return `${realm.name} (${realm.instanceType})`;
}

/**
 * Build a file-safe slug for a realm (e.g. "EU05_development").
 * @param {Object} realm - Realm configuration object
 * @returns {string} Slug suitable for folder and file names
 */
export function getRealmSlug(realm) {
    return `${realm.name}_${realm.instanceType}`;
}

/**
 * Get a specific realm configuration by name.
 * @param {string} realmName - Realm name (e.g. 'EU05')
 * @returns {Object|undefined} Realm configuration or undefined
 */
export function getRealmConfig(realmName) {
    const realms = getAvailableRealms();
    return realms.find(r => r.name === realmName);
}

/**
 * Get realms filtered by instance type.
 * @param {string} instanceType - Instance type (development, staging, sandbox)
 * @returns {Array<Object>} Filtered realm configs
 */
export function getRealmsByInstanceType(instanceType) {
    const realms = getAvailableRealms();
    return realms.filter(r => r.instanceType === instanceType);
}

/**
 * Get the sibling repository path from config.
 * @returns {string} Absolute path to the sibling SFCC repository
 */
export function getSiblingRepoPath() {
    const config = loadConfig();
    const configuredPath = config.siblingRepoPath || '';
    if (!configuredPath) {
        return '';
    }
    if (path.isAbsolute(configuredPath)) {
        return configuredPath;
    }
    return path.resolve(path.dirname(CONFIG_PATH), '../..', configuredPath);
}

/**
 * Get the configured time window in days.
 * @returns {number} Number of days to look back for logs
 */
export function getTimeWindowDays() {
    const config = loadConfig();
    return config.timeWindowDays || 1;
}

/**
 * Get the configured log categories to scan.
 * @returns {string[]} Array of log category names
 */
export function getLogCategories() {
    const config = loadConfig();
    return config.logCategories || ['customerror', 'customwarn', 'service'];
}

/**
 * Check if output should be redacted.
 * @returns {boolean} True if PII values should be masked in reports
 */
export function shouldRedactOutput() {
    const config = loadConfig();
    return config.redactInOutput !== false;
}

/**
 * Get the minimum number of occurrences to include in a report.
 * @returns {number} Minimum occurrence threshold
 */
export function getMinOccurrences() {
    const config = loadConfig();
    return config.minOccurrencesToReport || 1;
}

/**
 * Get OCAPI credentials from a realm.
 * @param {Object} realm - Realm configuration object
 * @returns {{ clientId: string, clientSecret: string }} Credentials
 */
export function resolveCredentials(realm) {
    return { clientId: realm.clientId || '', clientSecret: realm.clientSecret || '' };
}

/**
 * Add a realm to the configuration.
 * @param {Object} realm - Realm object to add
 */
export function addRealmToConfig(realm) {
    const config = loadConfig();
    config.realms = config.realms || [];
    const existingIndex = config.realms.findIndex(
        r => r.name === realm.name && r.instanceType === realm.instanceType
    );
    if (existingIndex >= 0) {
        config.realms[existingIndex] = realm;
    } else {
        config.realms.push(realm);
    }
    saveConfig(config);
}

/**
 * Remove a realm from the configuration by slug (name_instanceType).
 * @param {string} realmSlug - Realm slug to remove (e.g. "EU05_development")
 * @returns {boolean} True if realm was found and removed
 */
export function removeRealmFromConfig(realmSlug) {
    const config = loadConfig();
    const initialLength = (config.realms || []).length;
    config.realms = (config.realms || []).filter(
        r => `${r.name}_${r.instanceType}` !== realmSlug
    );
    if (config.realms.length < initialLength) {
        saveConfig(config);
        return true;
    }
    return false;
}
