import {
    loadExcludeList,
    addToExcludeList,
    removeFromExcludeList
} from '../../scanner/excludeList.js';
import { log, logSuccess, logError, logSectionTitle } from '../../scripts/loggingScript/log.js';

// ============================================================================
// EXCLUDE LIST COMMANDS REGISTRATION
// ============================================================================

/**
 * Register exclude list management commands.
 * @param {import('commander').Command} program - Commander.js program instance
 */
export function registerExcludeCommands(program) {
    program
        .command('add-exclude')
        .description('Add a pattern to the exclude list (skip matching log lines)')
        .argument('<pattern>', 'Pattern to exclude')
        .option('-t, --type <type>', 'Pattern type: exact or wildcard', 'exact')
        .option('-r, --reason <reason>', 'Reason for exclusion', '')
        .action((pattern, options) => {
            addToExcludeList({
                pattern,
                type: options.type,
                reason: options.reason
            });
            logSuccess(`Added "${pattern}" to exclude list.`);
        });

    program
        .command('remove-exclude')
        .description('Remove a pattern from the exclude list')
        .argument('<pattern>', 'Pattern to remove')
        .action((pattern) => {
            const removed = removeFromExcludeList(pattern);
            if (removed) {
                logSuccess(`Removed "${pattern}" from exclude list.`);
            } else {
                logError(`Pattern "${pattern}" not found in exclude list.`);
            }
        });

    program
        .command('list-excludes')
        .description('Show all exclude list patterns')
        .action(() => {
            const list = loadExcludeList();
            if (!list.patterns || list.patterns.length === 0) {
                log('Exclude list is empty.');
                return;
            }
            logSectionTitle('Exclude List');
            for (const entry of list.patterns) {
                const reason = entry.reason ? ` — ${entry.reason}` : '';
                log(`  [${entry.type}] ${entry.pattern}${reason}`);
            }
        });
}
