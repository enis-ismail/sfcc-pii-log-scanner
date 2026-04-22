import fs from 'fs';
import path from 'path';

import { scanLogs } from './actions/scanLogs.js';
import { checkAccess } from './actions/checkAccess.js';
import { DIRECTORIES } from '../../config/constants.js';
import { logSuccess, logWarning, logError } from '../../scripts/loggingScript/log.js';

// ============================================================================
// SCAN COMMANDS REGISTRATION
// Register all scan-related commands with the CLI program
// ============================================================================

/**
 * Register scan commands with the CLI program.
 * @param {import('commander').Command} program - Commander.js program instance
 */
export function registerScanCommands(program) {
    program
        .command('scan-logs')
        .description('Download logs and scan for PII leaks across configured realms')
        .option('-r, --realm <realm>', 'Scan a single realm instead of all')
        .option('-d, --days <days>', 'Override time window (days)', parseInt)
        .option('--no-download', 'Skip downloading logs and use already-downloaded files')
        .action(async (options) => scanLogs(options));

    program
        .command('check-log-access')
        .description('Check WebDAV log access for all configured realms')
        .option('-r, --realm <realm>', 'Check a single realm instead of all')
        .action(async (options) => checkAccess(options));

    program
        .command('clear-logs')
        .description('Delete all downloaded log files from the logs/ directory')
        .action(() => {
            const logsDir = path.resolve(DIRECTORIES.logs);
            if (!fs.existsSync(logsDir)) {
                logWarning('logs/ directory does not exist — nothing to clear.');
                return;
            }
            try {
                fs.rmSync(logsDir, { recursive: true, force: true });
                logSuccess(`Cleared all downloaded logs from ${logsDir}`);
            } catch (error) {
                logError(`Failed to clear logs directory: ${error.message}`);
            }
        });
}
