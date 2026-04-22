import inquirer from 'inquirer';

import { getAvailableRealms, addRealmToConfig, removeRealmFromConfig, getRealmLabel, getRealmSlug } from '../../config/helpers/helpers.js';
import { log, logSuccess, logError, logSectionTitle } from '../../scripts/loggingScript/log.js';

// ============================================================================
// SETUP COMMANDS REGISTRATION
// ============================================================================

/**
 * Register setup commands with the CLI program.
 * @param {import('commander').Command} program - Commander.js program instance
 */
export function registerSetupCommands(program) {
    program
        .command('add-realm')
        .description('Add a new realm to the configuration')
        .action(addRealm);

    program
        .command('remove-realm')
        .description('Remove a realm from the configuration')
        .action(removeRealm);

    program
        .command('list-realms')
        .description('List all configured realms')
        .action(listRealms);
}

// ============================================================================
// COMMAND IMPLEMENTATIONS
// ============================================================================

/**
 * Interactive prompt to add a new realm.
 */
async function addRealm() {
    const answers = await inquirer.prompt([
        { type: 'input', name: 'name', message: 'Realm name (e.g. EU05):' },
        { type: 'input', name: 'hostname', message: 'Hostname (e.g. eu05-xxx.demandware.net):' },
        {
            type: 'rawlist',
            name: 'instanceType',
            message: 'Instance type:',
            choices: ['development', 'staging', 'sandbox']
        },
        { type: 'input', name: 'clientId', message: 'OCAPI Client ID:' },
        { type: 'password', name: 'clientSecret', message: 'OCAPI Client Secret:' }
    ]);

    const realm = {
        name: answers.name,
        hostname: answers.hostname,
        instanceType: answers.instanceType,
        clientId: answers.clientId,
        clientSecret: answers.clientSecret
    };

    addRealmToConfig(realm);
    logSuccess(`Realm "${answers.name}" added to configuration.`);
}

/**
 * Interactive prompt to remove a realm.
 */
async function removeRealm() {
    const realms = getAvailableRealms();
    if (realms.length === 0) {
        logError('No realms configured.');
        return;
    }

    const { realmSlug } = await inquirer.prompt([{
        type: 'rawlist',
        name: 'realmSlug',
        message: 'Choose a realm to remove:',
        choices: realms.map(r => ({ name: getRealmLabel(r), value: getRealmSlug(r) }))
    }]);

    const removed = removeRealmFromConfig(realmSlug);
    if (removed) {
        logSuccess(`Realm "${realmSlug}" removed.`);
    } else {
        logError(`Realm "${realmSlug}" not found.`);
    }
}

/**
 * List all configured realms.
 */
function listRealms() {
    const realms = getAvailableRealms();
    if (realms.length === 0) {
        log('No realms configured. Run "add-realm" to get started.');
        return;
    }

    logSectionTitle('Configured Realms');
    for (const realm of realms) {
        log(`  ${realm.name} — ${realm.hostname} (${realm.instanceType})`);
    }
}
