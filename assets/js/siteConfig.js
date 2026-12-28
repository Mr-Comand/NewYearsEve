// Site-wide settings loaded from assets/config/config.json.
// Mount your own config.json at /assets/config/config.json in Docker.
// Resolved against this script so it also works from subpages such as /s/.
const SITE_CONFIG_PATH = (() => {
    const script = document.currentScript;
    if (script && script.src) {
        return new URL('../config/config.json', script.src).href;
    }
    return '/assets/config/config.json';
})();

const DEFAULT_SITE_CONFIG = {
    // Domain used to build shared short links (for example https://f.example.com/#...).
    // An empty value keeps shared links on the main domain under /s/.
    shortDomain: '',
    // Domain that short links redirect to (for example https://fireworks.example.com/).
    // When set and the page is opened on shortDomain, it redirects to mainDomain.
    mainDomain: '',
    // Whether the /s/ path is available on shortDomain.
    // false: short links are https://f.example.com/#...; "/s/" on the short domain
    //        is rewritten by the reverse proxy to the root (see docker-compose.yml)
    //        or redirected to the main domain.
    // true:  short links are https://f.example.com/s/#... and handled on the short domain.
    shortDomainUseS: false
};

let siteConfigPromise = null;

function loadSiteConfig() {
    if (!siteConfigPromise) {
        siteConfigPromise = (async () => {
            try {
                const response = await fetch(SITE_CONFIG_PATH, { cache: 'no-store' });
                if (!response.ok) {
                    throw new Error(`Failed to load ${SITE_CONFIG_PATH} (${response.status})`);
                }
                const data = await response.json();
                return {
                    ...DEFAULT_SITE_CONFIG,
                    ...(data && typeof data === 'object' ? data : {})
                };
            } catch (error) {
                console.error('Failed to load site config:', error);
                return { ...DEFAULT_SITE_CONFIG };
            }
        })();
    }
    return siteConfigPromise;
}

function normalizeDomain(value) {
    if (typeof value !== 'string') return '';
    const trimmed = value.trim();
    if (!trimmed) return '';
    if (/^[a-z][a-z\d+.-]*:\/\//i.test(trimmed)) return trimmed.replace(/\/+$/, '');
    return `https://${trimmed.replace(/^\/+|\/+$/g, '')}`;
}

function getMainBaseUrl(config) {
    return normalizeDomain(config && config.mainDomain)
        || (window.location.protocol === 'file:' ? '' : window.location.origin);
}

function getHost(url) {
    try {
        return new URL(url).host;
    } catch (error) {
        return '';
    }
}

function getOrigin(url) {
    try {
        return new URL(url).origin;
    } catch (error) {
        return url;
    }
}

function isShortDomainHost(config) {
    const shortHost = getHost(normalizeDomain(config && config.shortDomain));
    return Boolean(shortHost) && shortHost === window.location.host;
}

function isRootPage(pathname) {
    return pathname === '/' || pathname === '/index.html';
}

function isSPage(pathname) {
    return pathname === '/s' || pathname === '/s/' || pathname === '/s/index.html';
}

// Redirects shortDomain pages to the main domain. The reverse proxy rewrites
// "/s/" on the short domain to the root, so the incoming hash survives.
async function redirectFromShortDomain() {
    const config = await loadSiteConfig();
    if (!isShortDomainHost(config)) return false;

    const mainBase = normalizeDomain(config.mainDomain);
    if (!mainBase) return false;

    const useSOnShortDomain = config.shortDomainUseS === true;
    const hash = window.location.hash;
    const pathname = window.location.pathname;

    if (isSPage(pathname) && useSOnShortDomain) {
        // Let decompress.js handle /s/ on the short domain.
        return false;
    }

    const mainOrigin = getOrigin(mainBase);
    if (getHost(mainOrigin) === window.location.host) return false;

    const search = window.location.search.replace(/^\?/, '');
    const hashValue = hash.replace(/^#/, '');
    // Compressed share payloads are base64url and never contain "=";
    // plain settings in the fragment look like "key=value&...".
    const isSharePayload = Boolean(hashValue) && !hashValue.includes('=');

    let path = pathname;
    let fragment = '';
    if (isSharePayload && isRootPage(pathname)) {
        path = '/s/';
        fragment = hashValue;
    } else if (hashValue) {
        fragment = hashValue;
    } else if (search) {
        // Legacy query string settings move into the fragment on the main domain.
        fragment = search;
    }

    window.location.replace(`${mainOrigin}${path}${fragment ? `#${fragment}` : ''}`);
    return true;
}

redirectFromShortDomain();
