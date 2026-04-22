import axios from 'axios';
import { WEBDAV_CONFIG, OAUTH_CONFIG } from '../config/constants.js';
import { resolveCredentials } from '../config/helpers/helpers.js';
import { loadExcludeList, isExcluded } from '../scanner/excludeList.js';

/**
 * Build the WebDAV base URL for an instance's log directory.
 * @param {string} hostname - Instance hostname (e.g. 'eu05-xxx.demandware.net')
 * @returns {string} Full WebDAV logs URL
 */
export function buildWebdavLogsUrl(hostname) {
    return `https://${hostname}${WEBDAV_CONFIG.logsPath}`;
}

/**
 * Obtain an OAuth2 bearer token from SFCC Account Manager.
 * @param {Object} credentials - OCAPI credentials
 * @param {string} credentials.clientId - API client ID
 * @param {string} credentials.clientSecret - API client secret
 * @returns {Promise<string>} Bearer token string
 */
export async function getOAuthToken({ clientId, clientSecret }) {
    const response = await axios({
        method: 'POST',
        url: OAUTH_CONFIG.tokenUrl,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        data: `grant_type=client_credentials&client_id=${encodeURIComponent(clientId)}&client_secret=${encodeURIComponent(clientSecret)}`,
        timeout: OAUTH_CONFIG.tokenTimeoutMs
    });
    return response.data.access_token;
}

/**
 * List all log files available on a realm's WebDAV.
 * Uses PROPFIND to enumerate the /Logs/ directory.
 * @param {Object} realm - Realm configuration object
 * @returns {Promise<string[]>} Array of log file names
 */
export async function listLogFiles(realm) {
    const url = buildWebdavLogsUrl(realm.hostname);
    const token = await getOAuthToken(resolveCredentials(realm));

    const response = await axios({
        method: 'PROPFIND',
        url,
        headers: {
            'Authorization': `Bearer ${token}`,
            'Depth': '1',
            'Content-Type': 'application/xml'
        },
        timeout: WEBDAV_CONFIG.requestTimeoutMs,
        // PROPFIND returns 207 Multi-Status
        validateStatus: (status) => status === 207
    });

    return parseWebdavFileList(response.data, realm.hostname);
}

/**
 * Parse the PROPFIND XML response to extract log file names.
 * @param {string} xmlData - Raw XML response from PROPFIND
 * @param {string} hostname - Instance hostname (for URL parsing)
 * @returns {string[]} Array of log file names
 */
function parseWebdavFileList(xmlData, hostname) {
    const fileNames = [];
    // Match <href>, <D:href>, or <d:href> entries containing log file paths
    const hrefPattern = /<(?:[Dd]:)?href>([^<]+)<\/(?:[Dd]:)?href>/g;
    let match;

    while ((match = hrefPattern.exec(xmlData)) !== null) {
        const href = match[1];
        // Skip the directory itself, only keep actual files
        if (href.endsWith('.log')) {
            const fileName = href.split('/').pop();
            fileNames.push(decodeURIComponent(fileName));
        }
    }

    return fileNames;
}

/**
 * Filter log files by date range, categories, and exclude list.
 * SFCC log files are named like: customerror-blade8-8-appserver-20260416.log
 * @param {string[]} fileNames - All available log file names
 * @param {string[]} categories - Log categories to include
 * @param {number} timeWindowDays - Number of days to look back
 * @returns {string[]} Filtered file names
 */
export function filterLogFiles(fileNames, categories, timeWindowDays) {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - timeWindowDays);
    const cutoffStr = formatDateForLog(cutoffDate);
    const excludeList = loadExcludeList();

    return fileNames.filter(name => {
        const matchesCategory = categories.some(cat => name.startsWith(cat));
        if (!matchesCategory) {
            return false;
        }

        // Extract date from filename: last 8 digits before .log
        const dateMatch = name.match(/(\d{8})\.log$/);
        if (!dateMatch) {
            return false;
        }

        if (dateMatch[1] < cutoffStr) {
            return false;
        }

        // Skip files whose name matches any exclude pattern
        if (isExcluded(name, excludeList)) {
            return false;
        }

        return true;
    });
}

/**
 * Format a Date object as YYYYMMDD string for log file comparison.
 * @param {Date} date - Date to format
 * @returns {string} YYYYMMDD string
 */
function formatDateForLog(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}${month}${day}`;
}

/**
 * Download a single log file from WebDAV.
 * @param {Object} realm - Realm configuration object
 * @param {string} fileName - Log file name to download
 * @returns {Promise<string>} Log file content as string
 */
export async function downloadLogFile(realm, fileName) {
    const url = buildWebdavLogsUrl(realm.hostname) + encodeURIComponent(fileName);
    const token = await getOAuthToken(resolveCredentials(realm));

    const response = await axios({
        method: 'GET',
        url,
        headers: {
            'Authorization': `Bearer ${token}`
        },
        timeout: WEBDAV_CONFIG.requestTimeoutMs,
        responseType: 'text',
        // Decompress gzip if server returns compressed
        decompress: true
    });

    return response.data;
}

/**
 * Check WebDAV connectivity for a realm.
 * Attempts a PROPFIND on the logs directory without downloading anything.
 * @param {Object} realm - Realm configuration object
 * @returns {Promise<{success: boolean, message: string, fileCount?: number}>}
 */
export async function checkLogAccess(realm) {
    try {
        const files = await listLogFiles(realm);
        return {
            success: true,
            message: `Connected — ${files.length} log files available`,
            fileCount: files.length
        };
    } catch (error) {
        const status = error.response?.status;
        const statusText = error.response?.statusText || error.message;
        return {
            success: false,
            message: `Failed (${status || 'network error'}): ${statusText}`
        };
    }
}
