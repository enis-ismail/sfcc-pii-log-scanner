import chalk from 'chalk';

import { LOG_PREFIX, SEPARATOR } from '../../config/constants.js';

/**
 * Log a standard message.
 * @param {string} message - Message to log
 */
export function log(message) {
    console.log(message);
}

/**
 * Log an error message.
 * @param {string} message - Error message
 */
export function logError(message) {
    console.error(chalk.red(`${LOG_PREFIX.ERROR} ${message}`));
}

/**
 * Log a success message.
 * @param {string} message - Success message
 */
export function logSuccess(message) {
    console.log(chalk.green(`${LOG_PREFIX.SUCCESS} ${message}`));
}

/**
 * Log a warning message.
 * @param {string} message - Warning message
 */
export function logWarning(message) {
    console.log(chalk.yellow(`${LOG_PREFIX.WARNING} ${message}`));
}

/**
 * Log an info message.
 * @param {string} message - Info message
 */
export function logInfo(message) {
    console.log(chalk.blue(`${LOG_PREFIX.INFO} ${message}`));
}

/**
 * Log a section title with separator bars.
 * @param {string} title - Section title
 */
export function logSectionTitle(title) {
    console.log('');
    console.log(chalk.bold(SEPARATOR));
    console.log(chalk.bold(title));
    console.log(chalk.bold(SEPARATOR));
}

/**
 * Log a completion message with runtime.
 * @param {string} message - Completion message
 * @param {string} runtime - Formatted runtime string
 */
export function logComplete(message, runtime) {
    console.log('');
    console.log(chalk.green(`${LOG_PREFIX.SUCCESS} ${message}`));
    if (runtime) {
        console.log(chalk.dim(`   Completed in ${runtime}`));
    }
}
