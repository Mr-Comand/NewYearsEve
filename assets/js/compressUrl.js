// Collects the current settings (fragment first, legacy query string as fallback)
// and returns a compressed share payload (see shareCodec.js).
function getCurrentShareParams() {
    const params = {};
    for (const [key, value] of new URLSearchParams(window.location.search).entries()) {
        if (value) params[key] = value;
    }
    for (const [key, value] of new URLSearchParams(window.location.hash.slice(1)).entries()) {
        if (value) params[key] = value;
    }
    return params;
}

function compressUrl() {
    return encodeSharePayload(getCurrentShareParams());
}

function buildShortUrl(compressed, config) {
    const shortBase = normalizeDomain(config && config.shortDomain);
    if (shortBase) {
        const path = config && config.shortDomainUseS === true ? '/s/' : '/';
        return `${shortBase}${path}#${compressed}`;
    }
    const base = getMainBaseUrl(config);
    return `${base ? `${base}/s/` : '/s/'}#${compressed}`;
}

function legacyCopyText(text) {
    return new Promise((resolve, reject) => {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        textarea.setSelectionRange(0, text.length);
        const copied = document.execCommand('copy');
        textarea.remove();
        copied ? resolve() : reject(new Error('Copy command failed'));
    });
}

function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
        return navigator.clipboard.writeText(text).catch(() => legacyCopyText(text));
    }
    return legacyCopyText(text);
}

function showShareMessage(message) {
    const previous = document.getElementById('share-toast');
    if (previous) previous.remove();
    const toast = document.createElement('div');
    toast.id = 'share-toast';
    toast.setAttribute('role', 'status');
    toast.textContent = message;
    toast.style.cssText = 'position:fixed;bottom:16px;left:50%;transform:translateX(-50%);'
        + 'padding:8px 16px;border-radius:6px;background:rgba(0,0,0,.75);color:#fff;'
        + 'font-size:14px;z-index:9999;pointer-events:none;transition:opacity .3s;';
    document.body.appendChild(toast);
    setTimeout(() => {
        toast.style.opacity = '0';
        setTimeout(() => toast.remove(), 300);
    }, 2000);
}

function copyShareUrl(url) {
    copyText(url).then(() => {
        showShareMessage('URL copied to clipboard');
    }).catch((error) => console.error('Error copying URL to clipboard:', error));
}

function shareUrl(compressed, config) {
    const url = compressed ? buildShortUrl(compressed, config) : window.location.href;
    if (navigator.share) {
        // navigator.share must be called synchronously from the click handler:
        // mobile browsers drop the transient user activation across an await
        // and reject the request with NotAllowedError.
        const sharePromise = navigator.share({
            title: 'New Year\'s Eve',
            text: 'Check out this New Year\'s Eve countdown!',
            url
        });
        if (sharePromise && typeof sharePromise.catch === 'function') {
            sharePromise.catch((error) => {
                if (error && error.name === 'AbortError') return;
                console.error('Error sharing:', error);
                copyShareUrl(url);
            });
        }
        return;
    }
    copyShareUrl(url);
}

// The config is fetched eagerly so the click handler can build the share URL
// without awaiting anything before navigator.share.
let cachedShareConfig = null;
loadSiteConfig().then((config) => {
    cachedShareConfig = config;
}).catch(() => {});

// Event listener for the share icon
const shareIcon = document.getElementById('share-icon');
if (shareIcon) {
    shareIcon.addEventListener('click', () => {
        const compressed = compressUrl();
        if (cachedShareConfig) {
            shareUrl(compressed, cachedShareConfig);
            return;
        }
        // Very early click while the config is still loading: wait for it, then share/copy.
        loadSiteConfig().then((config) => shareUrl(compressed, config)).catch(() => {
            shareUrl(compressed, {});
        });
    });
}
