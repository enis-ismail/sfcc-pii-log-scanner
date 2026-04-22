#!/usr/bin/env node

import { Command } from 'commander';

import { registerScanCommands } from './commands/scan/scan.js';
import { registerSetupCommands } from './commands/setup/setup.js';
import { registerExcludeCommands } from './commands/setup/excludeCommands.js';

// ============================================================================
// GLOBAL ERROR HANDLERS
// ============================================================================

process.on('uncaughtException', (error) => {
    process.stderr.write(`\nUncaught exception: ${error.message}\n${error.stack}\n`);
    process.exit(1);
});

process.on('unhandledRejection', (reason) => {
    process.stderr.write(`\nUnhandled rejection: ${reason}\n`);
    process.exit(1);
});

// ============================================================================
// CLI PROGRAM SETUP
// ============================================================================

const program = new Command();

program
    .name('sfcc-pii-log-scanner')
    .description('SFCC PII Log Scanner — detect leaked personal data in SFCC log files')
    .version('1.0.0');

// Setup commands: add-realm, remove-realm, list-realms
registerSetupCommands(program);

// Exclude list commands: add-exclude, remove-exclude, list-excludes
registerExcludeCommands(program);

// Scan commands: scan-logs, check-log-access
registerScanCommands(program);

program.parse(process.argv);
