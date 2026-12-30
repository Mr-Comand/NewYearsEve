// Shared codec for share links, used by the main page (compressUrl.js) and /s/ (decompress.js).
//
// Format v3 payload bytes: [0x03, flags, ...body]
//   flags bit 0: body is raw DEFLATE of UTF-8 "alias=value&..." text (otherwise the body is plain text).
// The payload is written with a custom base-77 alphabet of URL-fragment-safe characters
// (every character below survives a URL fragment without percent-encoding), prefixed with "~".
// Links written with the earlier base-79 alphabet (which also used "(" and ")") are still decoded.
// Format v2 (base64url) and legacy (base64url of zlib DEFLATE of JSON) links are still decoded.
// Encoding is stateless: the same settings always produce the same string.

const SHARE_PARAM_ALIASES = {
    disableImages: 'di',
    background: 'bg',
    countdownTop: 'ct',
    countdownLeft: 'cl',
    countdownScale: 'cs',
    countdownRotate: 'cr',
    textTop: 'xt',
    textLeft: 'xl',
    textScale: 'xs',
    textRotate: 'xr',
    thanksText: 'tt'
};

const SHARE_ALIAS_TO_PARAM = Object.fromEntries(
    Object.entries(SHARE_PARAM_ALIASES).map(([name, alias]) => [alias, name])
);

// Numeric settings are written in their shortest equivalent form ("50.0" -> "50").
// Decoding stays pure: the link carries every non-default setting explicitly, so
// old links never depend on defaults that may change later.
const SHARE_NUMERIC_ALIASES = new Set(['ct', 'cl', 'cs', 'cr', 'xt', 'xl', 'xs', 'xr']);

const SHARE_FORMAT_VERSION = 3;
const SHARE_FORMAT_V2 = 2;
const SHARE_FLAG_DEFLATE = 1;

// Unreserved + sub-delims + gen-delims allowed in a fragment, minus "%", "#", "&", "="
// (percent-encoding, fragment start, and key=value separators used on the main page).
// Parentheses are also excluded because some clients truncate links at them.
const SHARE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~!$'*+,;:@/?";
// The original 79-character alphabet, kept so links shared before "()" was removed still decode.
const SHARE_ALPHABET_LEGACY = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~!$'()*+,;:@/?";
const SHARE_ALPHABETS = [SHARE_ALPHABET, SHARE_ALPHABET_LEGACY].map((characters) => ({
    characters,
    base: BigInt(characters.length),
    map: new Map([...characters].map((char, index) => [char, BigInt(index)]))
}));
const SHARE_CUSTOM_PREFIX = '~';

function normalizeShareNumber(value) {
    if (!/^-?\d+(?:\.\d+)?$/.test(value)) return value;
    const trimmed = value.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
    return trimmed === '-0' || trimmed === '-0.0' ? '0' : trimmed;
}

function normalizeShareValue(alias, value) {
    return SHARE_NUMERIC_ALIASES.has(alias) ? normalizeShareNumber(value) : value;
}

// Escapes only the delimiters used by the compact text format, keeping UTF-8 text intact.
function escapeShareValue(value) {
    return value.replace(/%/g, '%25').replace(/&/g, '%26').replace(/=/g, '%3D');
}

function unescapeShareValue(value) {
    return value.replace(/%3D/gi, '=').replace(/%26/g, '&').replace(/%25/g, '%');
}

function bytesToCustomBase(bytes, alphabet = SHARE_ALPHABETS[0]) {
    if (bytes.length === 0) return '';
    let zeroCount = 0;
    while (zeroCount < bytes.length && bytes[zeroCount] === 0) zeroCount++;
    let value = 0n;
    for (let i = zeroCount; i < bytes.length; i++) {
        value = (value << 8n) | BigInt(bytes[i]);
    }
    const digits = [];
    while (value > 0n) {
        digits.push(alphabet.characters[Number(value % alphabet.base)]);
        value /= alphabet.base;
    }
    let result = alphabet.characters[0].repeat(zeroCount);
    for (let i = digits.length - 1; i >= 0; i--) result += digits[i];
    return result;
}

function customBaseToBytes(value, alphabet = SHARE_ALPHABETS[0]) {
    if (!value) return new Uint8Array(0);
    let zeroCount = 0;
    while (zeroCount < value.length && value[zeroCount] === alphabet.characters[0]) zeroCount++;
    let number = 0n;
    for (let i = zeroCount; i < value.length; i++) {
        const digit = alphabet.map.get(value[i]);
        if (digit === undefined) throw new Error('Invalid share link character');
        number = number * alphabet.base + digit;
    }
    const bytes = [];
    while (number > 0n) {
        bytes.push(Number(number & 0xffn));
        number >>= 8n;
    }
    bytes.reverse();
    const result = new Uint8Array(zeroCount + bytes.length);
    result.set(bytes, zeroCount);
    return result;
}

function isSharePayloadHeader(bytes) {
    if (bytes.length < 2) return false;
    if (bytes[0] !== SHARE_FORMAT_VERSION && bytes[0] !== SHARE_FORMAT_V2) return false;
    return (bytes[1] & ~SHARE_FLAG_DEFLATE) === 0;
}

// Current links use SHARE_ALPHABET; links shared before "()" was removed use the legacy one.
// The header check picks the alphabet whose decoding produced a valid payload header.
function customBaseToShareBytes(value) {
    let firstError = null;
    for (const alphabet of SHARE_ALPHABETS) {
        let bytes;
        try {
            bytes = customBaseToBytes(value, alphabet);
        } catch (error) {
            if (!firstError) firstError = error;
            continue;
        }
        if (isSharePayloadHeader(bytes)) return bytes;
    }
    throw firstError || new Error('Invalid compressed share payload');
}

function bytesToBase64Url(bytes) {
    const chunkSize = 0x8000;
    let binary = '';
    for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(value) {
    const base64 = value.replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, '');
    if (!base64 || /[^A-Za-z0-9+/]/.test(base64)) {
        throw new Error('Invalid base64url payload');
    }
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
}

function canUsePakoRaw() {
    return typeof pako !== 'undefined'
        && typeof pako.deflateRaw === 'function'
        && typeof pako.inflateRaw === 'function';
}

// Params: entries of [name, value] using full parameter names. Returns '' when nothing is set.
function encodeSharePayload(params) {
    const pairs = [];
    for (const [key, rawValue] of Object.entries(params)) {
        if (rawValue === null || rawValue === undefined || rawValue === '') continue;
        const alias = SHARE_PARAM_ALIASES[key] || key;
        let value = normalizeShareValue(alias, String(rawValue));
        if (!value) continue;
        pairs.push([alias, escapeShareValue(value)]);
    }
    if (pairs.length === 0) return '';

    pairs.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    const textBytes = new TextEncoder().encode(pairs.map(([k, v]) => `${k}=${v}`).join('&'));

    let body = textBytes;
    let flags = 0;
    if (canUsePakoRaw()) {
        const compressed = pako.deflateRaw(textBytes, { level: 9 });
        // Small payloads are shorter stored uncompressed.
        if (compressed.length < textBytes.length) {
            body = compressed;
            flags = SHARE_FLAG_DEFLATE;
        }
    }

    const payload = new Uint8Array(body.length + 2);
    payload[0] = SHARE_FORMAT_VERSION;
    payload[1] = flags;
    payload.set(body, 2);
    return SHARE_CUSTOM_PREFIX + bytesToCustomBase(payload);
}

function parseShareParams(text) {
    const params = new URLSearchParams();
    for (const pair of text.split('&')) {
        if (!pair) continue;
        const separator = pair.indexOf('=');
        if (separator <= 0) continue;
        const alias = pair.slice(0, separator);
        const value = unescapeShareValue(pair.slice(separator + 1));
        if (!value) continue;
        params.set(SHARE_ALIAS_TO_PARAM[alias] || alias, value);
    }
    return params;
}

function decodeShareBody(bytes) {
    if (bytes.length === 0) throw new Error('Empty share payload');
    if (bytes[0] === SHARE_FORMAT_VERSION || bytes[0] === SHARE_FORMAT_V2) {
        if (bytes.length < 2) throw new Error('Truncated share payload');
        const flags = bytes[1];
        if (flags & ~SHARE_FLAG_DEFLATE) {
            throw new Error(`Unsupported share link flags: ${flags}`);
        }
        const body = bytes.subarray(2);
        let textBytes = body;
        if (flags & SHARE_FLAG_DEFLATE) {
            if (!canUsePakoRaw()) throw new Error('pako is required to decompress this link');
            textBytes = pako.inflateRaw(body);
        }
        return parseShareParams(new TextDecoder().decode(textBytes));
    }
    // Legacy links: zlib DEFLATE of a JSON object keyed by parameter aliases.
    if (typeof pako === 'undefined') throw new Error('pako is required to decompress this link');
    const json = pako.inflate(bytes, { to: 'string' });
    const parsed = JSON.parse(json);
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(parsed)) {
        if (value === null || value === undefined || value === '') continue;
        params.set(SHARE_ALIAS_TO_PARAM[key] || key, String(value));
    }
    return params;
}

// Returns a URLSearchParams with full parameter names.
function decodeSharePayload(encoded) {
    const value = encoded.trim();
    if (value.startsWith(SHARE_CUSTOM_PREFIX)) {
        return decodeShareBody(customBaseToShareBytes(value.slice(SHARE_CUSTOM_PREFIX.length)));
    }
    return decodeShareBody(base64UrlToBytes(value));
}
