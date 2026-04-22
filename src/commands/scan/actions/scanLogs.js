import inquirer from 'inquirer';

import { downloadLogsForRealm } from '../../../webdav/downloader.js';
import { scanAllLogFiles, groupMatchesByFingerprint } from '../../../scanner/logScanner.js';
import { mapToSource } from '../../../mapper/sourceMapper.js';
import { generateReport, generateFixPrompt } from '../../../report/reportGenerator.js';
import { getSiteCartridgePaths } from '../../../api/sites.js';
import { getAvailableRealms, getTimeWindowDays, getRealmLabel, getRealmSlug } from '../../../config/helpers/helpers.js';
import { ensureResultsDir, findCartridgeFolders, getExistingLogFiles } from '../../../io/util.js';
import { promptForRepository } from '../../prompts/index.js';
import { startTimer } from '../../../helpers/timer.js';
import {
    log,
    logError,
    logSectionTitle,
    logComplete,
    logSuccess,
    logWarning
} from '../../../scripts/loggingScript/log.js';

/**
 * Build a file-safe output slug for a set of realms.
 * Single realm → existing slug (e.g. "EU05_development").
 * Multiple realms, same instance type → just the type (e.g. "staging").
 * Mixed → "combined".
 * @param {Object[]} realms - Selected realm objects
 * @returns {string} Output slug
 */
function buildOutputSlug(realms) {
    if (realms.length === 1) return getRealmSlug(realms[0]);
    const instanceTypes = [...new Set(realms.map(r => r.instanceType))];
    if (instanceTypes.length === 1) return instanceTypes[0];
    return 'combined';
}

/**
 * Prompt for realms and days if not provided via CLI arguments.
 * Supports selecting by instance type (e.g. "all staging") or specific realms.
 * @param {Object} options - Command options
 * @param {Object[]} allRealms - All configured realms
 * @returns {Promise<{ realms: Object[], days: number }|null>} Selected realms and days
 */
async function resolveOptions(options, allRealms) {
    let selectedRealms;

    if (options.realm) {
        selectedRealms = allRealms.filter(
            r => r.name === options.realm || getRealmSlug(r) === options.realm
        );
        if (selectedRealms.length === 0) {
            logError(`Realm "${options.realm}" not found in config.`);
            return null;
        }
    } else {
        const instanceTypes = [...new Set(allRealms.map(r => r.instanceType))].sort();
        const { selectionMode } = await inquirer.prompt([{
            type: 'rawlist',
            name: 'selectionMode',
            message: 'How do you want to select realm(s)?',
            choices: [
                ...instanceTypes.map(t => ({ name: `All ${t} instances (${allRealms.filter(r => r.instanceType === t).length})`, value: `type:${t}` })),
                { name: 'Select specific realms', value: 'specific' }
            ]
        }]);

        if (selectionMode.startsWith('type:')) {
            const instanceType = selectionMode.replace('type:', '');
            selectedRealms = allRealms.filter(r => r.instanceType === instanceType);
            log(`Selected ${selectedRealms.length} ${instanceType} realm(s): ${selectedRealms.map(r => r.name).join(', ')}`);
        } else {
            const { selectedIndices } = await inquirer.prompt([{
                type: 'checkbox',
                name: 'selectedIndices',
                message: 'Select realm(s) to scan:',
                choices: allRealms.map((r, i) => ({ name: getRealmLabel(r), value: i })),
                validate: (selected) => selected.length > 0 ? true : 'Select at least one realm'
            }]);
            selectedRealms = selectedIndices.map(i => allRealms[i]);
        }
    }

    let days = options.days;
    if (!days) {
        const defaultDays = getTimeWindowDays();
        const { selectedDays } = await inquirer.prompt([{
            type: 'input',
            name: 'selectedDays',
            message: `Time window in days:`,
            default: String(defaultDays),
            validate: (val) => {
                const n = parseInt(val, 10);
                return n > 0 ? true : 'Enter a positive number';
            }
        }]);
        days = parseInt(selectedDays, 10);
    }

    return { realms: selectedRealms, days };
}

/**
 * Run the full PII scan workflow for one or more selected realms.
 * Steps: download logs → scan for PII → select repo → get cartridge paths → map to source → report
 * @param {Object} options - Command options
 * @param {string} [options.realm] - Realm to scan (prompted if missing); matches name or slug
 * @param {number} [options.days] - Override time window (prompted if missing)
 * @param {boolean} [options.download] - Set to false (via --no-download) to skip downloading
 */
export async function scanLogs(options = {}) {
    const timer = startTimer();
    const allRealms = getAvailableRealms();

    if (allRealms.length === 0) {
        logError('No realms configured. Run "add-realm" first.');
        return;
    }

    const resolved = await resolveOptions(options, allRealms);
    if (!resolved) {
        return;
    }

    const { realms, days } = resolved;
    const outputSlug = buildOutputSlug(realms);

    logSectionTitle('SFCC PII Log Scanner');
    logSectionTitle(`Realms: ${realms.map(r => getRealmLabel(r)).join(', ')}`);

    // Step 1: Download logs from all selected realms (or reuse existing)
    log('Step 1/6: Collecting log files...');
    const allRealmFilePairs = [];

    for (const realm of realms) {
        const realmLabel = getRealmLabel(realm);
        const realmSlug = getRealmSlug(realm);
        let files;

        if (options.download === false) {
            files = getExistingLogFiles(realmSlug);
            if (files.length === 0) {
                logWarning(`${realmLabel}: no downloaded files in logs/${realmSlug}/ — skipping`);
                continue;
            }
            log(`${realmLabel}: using ${files.length} existing log file(s)`);
        } else {
            files = await downloadLogsForRealm(realm, { timeWindowDays: days });
            if (files.length === 0) {
                logWarning(`${realmLabel}: no log files found`);
                continue;
            }
        }

        allRealmFilePairs.push(...files.map(f => ({ filePath: f, realmLabel })));
    }

    if (allRealmFilePairs.length === 0) {
        log('No log files found across all selected realms.');
        return;
    }

    log(`Total log files to scan: ${allRealmFilePairs.length}`);

    // Step 2: Scan for PII
    log('Step 2/6: Scanning for PII...');
    const matches = scanAllLogFiles(allRealmFilePairs);

    if (matches.length === 0) {
        logSuccess('No PII detected in log files.');
        return;
    }

    // Step 3: Select sibling repository
    log('Step 3/6: Select SFCC project repository for source mapping...');
    const repoPath = await promptForRepository();

    if (!repoPath) {
        logWarning('No repository selected — generating report without source mapping.');
    } else {
        const cartridges = findCartridgeFolders(repoPath);
        log(`Found ${cartridges.length} cartridges in repository: ${cartridges.join(', ')}`);
    }

    // Step 4: Fetch and merge site cartridge paths from all selected realms
    log('Step 4/6: Fetching site cartridge paths...');
    const siteCartridges = new Map();

    for (const realm of realms) {
        const realmSiteCartridges = await getSiteCartridgePaths(realm);
        for (const [siteId, cartridges] of realmSiteCartridges) {
            if (!siteCartridges.has(siteId)) {
                siteCartridges.set(siteId, cartridges);
            }
        }
    }

    if (siteCartridges.size > 0) {
        for (const [siteId, cartridges] of siteCartridges) {
            log(`  ${siteId}: ${cartridges.length} cartridges`);
        }
    } else {
        logWarning('Could not fetch site cartridge paths — will search all cartridges in repo');
    }

    // Step 5: Group and map to source
    log('Step 5/6: Mapping PII findings to source code...');
    const groups = groupMatchesByFingerprint(matches);
    const sourceMap = repoPath
        ? await mapToSource({ fingerprintGroups: groups, repoPath, siteCartridges })
        : new Map();

    // Step 6: Generate combined report and fix prompt
    log('Step 6/6: Generating report...');
    const outputDir = ensureResultsDir(outputSlug);
    const { reportPath, codeLocations } = generateReport({
        realmName: outputSlug,
        fingerprintGroups: groups,
        sourceMap,
        outputDir,
        siteCartridges
    });

    generateFixPrompt({
        realmName: outputSlug,
        codeLocations,
        outputDir
    });

    const totalRuntime = timer.stop();
    logComplete(`Scan complete — report: ${reportPath}`, totalRuntime);
}
