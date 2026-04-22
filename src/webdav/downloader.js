import fs from 'fs';
import path from 'path';
import pLimit from 'p-limit';

import { WEBDAV_CONFIG } from '../config/constants.js';
import { getLogCategories, getTimeWindowDays, getRealmSlug } from '../config/helpers/helpers.js';
import { listLogFiles, filterLogFiles, downloadLogFile } from './client.js';
import { log, logError } from '../scripts/loggingScript/log.js';

/**
 * Download all matching log files for a realm.
 * Files are saved to logs/{realm}/ and returned as an array of local paths.
 * @param {Object} realm - Realm configuration object
 * @param {Object} [options] - Override options
 * @param {number} [options.timeWindowDays] - Override configured time window
 * @param {string[]} [options.categories] - Override configured categories
 * @returns {Promise<string[]>} Array of local file paths for downloaded logs
 */
export async function downloadLogsForRealm(realm, options = {}) {
    const categories = options.categories || getLogCategories();
    const timeWindowDays = options.timeWindowDays || getTimeWindowDays();

    log(`Listing log files for ${realm.name} (${realm.instanceType})...`);
    const allFiles = await listLogFiles(realm);
    const matchedFiles = filterLogFiles(allFiles, categories, timeWindowDays);
    log(`Found ${matchedFiles.length} log files matching criteria (of ${allFiles.length} total)`);

    if (matchedFiles.length === 0) {
        return [];
    }

    const slug = getRealmSlug(realm);
    const outputDir = path.resolve('logs', slug);
    fs.mkdirSync(outputDir, { recursive: true });

    const limit = pLimit(WEBDAV_CONFIG.maxConcurrentDownloads);
    const downloadTasks = matchedFiles.map(fileName =>
        limit(async () => {
            const localPath = path.join(outputDir, fileName);
            try {
                const content = await downloadLogFile(realm, fileName);
                fs.writeFileSync(localPath, content, 'utf-8');
                return localPath;
            } catch (error) {
                logError(`Failed to download ${fileName}: ${error.message}`);
                return null;
            }
        })
    );

    const results = await Promise.all(downloadTasks);
    const downloaded = results.filter(Boolean);
    log(`Downloaded ${downloaded.length}/${matchedFiles.length} log files to logs/${slug}/`);

    return downloaded;
}
