/**
 * Constants for the SFCC PII Log Scanner
 */

// ============================================================================
// LOG PREFIXES & FORMATTING
// ============================================================================

export const LOG_PREFIX = {
    SUCCESS: '✓',
    WARNING: '⚠',
    ERROR: '✗',
    INFO: 'ℹ'
};

export const SEPARATOR = '='.repeat(80);

// ============================================================================
// WEBDAV CONFIGURATION
// ============================================================================

export const WEBDAV_CONFIG = {
    logsPath: '/on/demandware.servlet/webdav/Sites/Logs/',
    requestTimeoutMs: 30000,
    retryAttempts: 3,
    maxConcurrentDownloads: 5
};

export const OAUTH_CONFIG = {
    tokenUrl: 'https://account.demandware.com/dwsso/oauth2/access_token',
    tokenTimeoutMs: 10000
};

// ============================================================================
// LOG FILE PATTERNS
// ============================================================================

export const LOG_CATEGORIES = ['customerror', 'customwarn', 'customdebug', 'custominfo', 'custom-', 'service', 'api', 'jobs'];

export const LOG_FILE_EXTENSIONS = ['.log'];

// ============================================================================
// PII PATTERN TYPES
// ============================================================================

export const PII_TYPES = {
    EMAIL: 'email',
    PHONE: 'phone',
    PAYMENT: 'payment',
    NAME_FIELD: 'name_field',
    ADDRESS: 'address'
};

export const PII_SEVERITY = {
    [PII_TYPES.PAYMENT]: 'CRITICAL',
    [PII_TYPES.EMAIL]: 'HIGH',
    [PII_TYPES.PHONE]: 'HIGH',
    [PII_TYPES.NAME_FIELD]: 'MEDIUM',
    [PII_TYPES.ADDRESS]: 'MEDIUM'
};

export const SEVERITY_ORDER = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];

// ============================================================================
// CODE SCANNING
// ============================================================================

export const SCAN_CONFIG = {
    maxConcurrentReads: 10,
    logProgressEvery: 200
};

export const ALLOWED_EXTENSIONS = ['.js', '.isml', '.ds', '.json', '.xml', '.properties'];

export const SKIP_DIRECTORIES = [
    'node_modules', '.git', 'test', 'tests', 'coverage',
    'static', 'fonts', 'images', 'img'
];

// ============================================================================
// OUTPUT FILE PATTERNS
// ============================================================================

export const FILE_PATTERNS = {
    piiReport: '_pii_report.txt',
    piiSummary: '_pii_summary.txt',
    sourceMapping: '_source_mapping.txt'
};

// ============================================================================
// DIRECTORIES
// ============================================================================

export const DIRECTORIES = {
    results: 'results',
    logs: 'logs'
};
