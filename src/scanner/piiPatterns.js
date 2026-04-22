import { PII_TYPES } from '../config/constants.js';

/**
 * @typedef {Object} PiiPattern
 * @property {string} type - PII type from PII_TYPES
 * @property {RegExp} regex - Pattern to match
 * @property {string} description - Human-readable description
 * @property {Function} [validate] - Optional post-match validation
 */

/**
 * Extract the value portion from a matched "key": "value" string.
 * @param {string} match - Full regex match like '"firstName": "John"'
 * @returns {string} The extracted value
 */
function extractValue(match) {
    const colonIndex = match.indexOf(':');
    if (colonIndex === -1) return '';
    const afterColon = match.substring(colonIndex + 1).trim();
    const valueMatch = afterColon.match(/^"([^"]*)"/);
    return valueMatch ? valueMatch[1] : afterColon;
}

/**
 * Check if a value appears to be masked/redacted rather than real PII.
 * @param {string} value - The value to check
 * @returns {boolean} True if the value looks masked
 */
function isMaskedValue(value) {
    if (!value || value.trim().length === 0) return true;
    if (/\*{2,}/.test(value)) return true;
    if (/^X{2,}$/i.test(value)) return true;
    if (/^masked$/i.test(value)) return true;
    if (/^redacted$/i.test(value)) return true;
    if (/^\[.+\]$/.test(value)) return true;
    return false;
}

/**
 * Validate that a matched email field contains a real email (has @).
 * @param {string} match - Full regex match
 * @returns {boolean} True if value contains @
 */
function isRealEmail(match) {
    const value = extractValue(match);
    return value.includes('@');
}

/**
 * Validate that a matched field contains a real (non-masked) value.
 * @param {string} match - Full regex match
 * @returns {boolean} True if value is not masked
 */
function isRealValue(match) {
    const value = extractValue(match);
    return !isMaskedValue(value);
}

/**
 * Build a case-insensitive regex that matches JSON-style "key": "value" for given field names.
 * @param {string[]} fieldNames - Array of field name variations
 * @returns {RegExp} Compiled regex pattern
 */
function buildFieldRegex(fieldNames) {
    const alternation = fieldNames.join('|');
    return new RegExp(`"(?:${alternation})"[\\s]*:[\\s]*"[^"]+"`, 'gi');
}

/**
 * All PII detection patterns based on field name matching.
 * Matches JSON-style "key": "value" pairs and validates values are real (not masked).
 * @returns {PiiPattern[]} Array of PII patterns
 */
export function getPiiPatterns() {
    return [
        {
            type: PII_TYPES.EMAIL,
            regex: buildFieldRegex([
                'email', 'emailAddress', 'email_address',
                'customerEmail', 'customer_email', 'login'
            ]),
            description: 'Email field with real value',
            validate: isRealEmail
        },
        {
            type: PII_TYPES.NAME_FIELD,
            regex: buildFieldRegex([
                'firstName', 'lastName', 'fullName', 'name', 'salutation',
                'first_name', 'last_name', 'full_name',
                'customerName', 'customer_name',
                'cardHolderName', 'card_holder_name'
            ]),
            description: 'Name field with real value',
            validate: isRealValue
        },
        {
            type: PII_TYPES.ADDRESS,
            regex: buildFieldRegex([
                'address1', 'address2', 'street', 'city', 'state',
                'stateCode', 'state_code', 'postalCode', 'postal_code',
                'postcode', 'zip', 'zipCode', 'zip_code',
                'countryCode', 'country_code'
            ]),
            description: 'Address field with real value',
            validate: isRealValue
        },
        {
            type: PII_TYPES.PHONE,
            regex: buildFieldRegex([
                'phone', 'phoneHome', 'phoneMobile', 'telephone',
                'mobile', 'cellPhone', 'phone_home', 'phone_mobile',
                'cell_phone'
            ]),
            description: 'Phone field with real value',
            validate: isRealValue
        },
        {
            type: PII_TYPES.PAYMENT,
            regex: buildFieldRegex([
                'cardNumber', 'card_number', 'creditCard', 'credit_card',
                'cvv', 'cvv2', 'cvc', 'pin',
                'giftCardNumber', 'gift_card_number',
                'giftCardPin', 'gift_card_pin',
                'ambassadorCardNumber', 'ambassador_card_number',
                'accountNumber', 'account_number',
                'expirationDate', 'expiration_date',
                'expiryDate', 'expiry_date'
            ]),
            description: 'Payment field with real value',
            validate: isRealValue
        }
    ];
}
