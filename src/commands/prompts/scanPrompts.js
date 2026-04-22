import inquirer from 'inquirer';
import path from 'path';

import { getSiblingRepositories } from '../../io/util.js';
import { logError } from '../../scripts/loggingScript/log.js';

/**
 * Prompt user to select a sibling repository containing SFCC cartridges.
 * @returns {Promise<string|null>} Resolved absolute path to the selected repository, or null
 */
export async function promptForRepository() {
    const siblings = getSiblingRepositories();
    if (siblings.length === 0) {
        logError('No sibling repositories found next to this project.');
        return null;
    }

    const { repository } = await inquirer.prompt([{
        type: 'rawlist',
        name: 'repository',
        message: 'Select the SFCC project repository:',
        choices: siblings
    }]);

    return path.join(path.dirname(process.cwd()), repository);
}
