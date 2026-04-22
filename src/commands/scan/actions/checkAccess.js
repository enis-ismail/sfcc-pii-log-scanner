import { checkLogAccess } from '../../../webdav/client.js';
import { getAvailableRealms, getRealmLabel, getRealmSlug } from '../../../config/helpers/helpers.js';
import { log, logError, logSuccess, logSectionTitle } from '../../../scripts/loggingScript/log.js';

/**
 * Check WebDAV log access for all configured realms (or a single one).
 * @param {Object} options - Command options
 * @param {string} [options.realm] - Single realm to check
 */
export async function checkAccess(options = {}) {
    const allRealms = getAvailableRealms();

    if (allRealms.length === 0) {
        logError('No realms configured. Run "add-realm" first.');
        return;
    }

    const realmsToCheck = options.realm
        ? allRealms.filter(r => r.name === options.realm || getRealmSlug(r) === options.realm)
        : allRealms;

    if (realmsToCheck.length === 0) {
        logError(`Realm "${options.realm}" not found in config.`);
        return;
    }

    logSectionTitle('WebDAV Log Access Check');

    for (const realm of realmsToCheck) {
        const label = getRealmLabel(realm);
        log(`Checking ${label} (${realm.hostname})...`);
        const result = await checkLogAccess(realm);

        if (result.success) {
            logSuccess(`${label}: ${result.message}`);
        } else {
            logError(`${label}: ${result.message}`);
        }
    }
}
