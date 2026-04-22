import axios from 'axios';

import { getOAuthToken } from '../webdav/client.js';
import { resolveCredentials } from '../config/helpers/helpers.js';
import { WEBDAV_CONFIG } from '../config/constants.js';
import { log, logWarning } from '../scripts/loggingScript/log.js';

/**
 * Fetch all sites from a realm using OCAPI Data API.
 * @param {Object} options - Options object
 * @param {Object} options.realm - Realm configuration object
 * @param {string} options.token - OAuth bearer token
 * @returns {Promise<Object[]>} Array of site objects
 */
async function fetchAllSites({ realm, token }) {
    try {
        const url = `https://${realm.hostname}/s/-/dw/data/v19_5/sites`;
        const response = await axios.get(url, {
            headers: { 'Authorization': `Bearer ${token}` },
            timeout: WEBDAV_CONFIG.requestTimeoutMs
        });
        return response.data.data || [];
    } catch (error) {
        logWarning(`Failed to fetch sites via OCAPI: ${error.message}`);
        return [];
    }
}

/**
 * Fetch detailed site configuration by site ID.
 * @param {Object} options - Options object
 * @param {Object} options.realm - Realm configuration object
 * @param {string} options.siteId - Site identifier
 * @param {string} options.token - OAuth bearer token
 * @returns {Promise<Object|null>} Site object with cartridge path, or null on error
 */
async function fetchSiteById({ realm, siteId, token }) {
    try {
        const url = `https://${realm.hostname}/s/-/dw/data/v19_5/sites/${encodeURIComponent(siteId)}`;
        const response = await axios.get(url, {
            headers: { 'Authorization': `Bearer ${token}` },
            timeout: WEBDAV_CONFIG.requestTimeoutMs
        });
        return response.data;
    } catch (error) {
        logWarning(`Failed to fetch site ${siteId}: ${error.message}`);
        return null;
    }
}

/**
 * Fetch all sites for a realm and extract their cartridge paths.
 * Returns a map of siteId → ordered cartridge name array.
 * @param {Object} realm - Realm configuration object
 * @returns {Promise<Map<string, string[]>>} Map of siteId → cartridge names
 */
export async function getSiteCartridgePaths(realm) {
    const siteCartridges = new Map();
    const token = await getOAuthToken(resolveCredentials(realm));

    const sites = await fetchAllSites({ realm, token });
    if (sites.length === 0) {
        return siteCartridges;
    }

    log(`Fetching cartridge paths for ${sites.length} site(s)...`);

    const details = await Promise.all(
        sites.map(s => fetchSiteById({ realm, siteId: s.id || s.site_id || s.siteId, token }))
    );

    for (const site of details) {
        if (!site) continue;
        const siteId = site.id || site.site_id || site.siteId;
        const cartridges = site.cartridges || site.cartridgesPath || site.cartridges_path || '';
        const cartridgeArray = (typeof cartridges === 'string' ? cartridges : cartridges?.join(':') || '')
            .split(':')
            .filter(Boolean);
        if (cartridgeArray.length > 0) {
            siteCartridges.set(siteId, cartridgeArray);
        }
    }

    log(`Retrieved cartridge paths for ${siteCartridges.size} site(s)`);
    return siteCartridges;
}
