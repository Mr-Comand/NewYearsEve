const paramAliases = {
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

// Function to compress and encode URL parameters using base64url
function compressUrl() {
    // Settings come from the fragment; fall back to the query string for legacy links.
    const urlParams = new URLSearchParams(window.location.search);
    for (const [key, value] of new URLSearchParams(window.location.hash.slice(1)).entries()) {
        urlParams.set(key, value);
    }
    const params = {};
    for (const [key, value] of urlParams.entries()) {
        if (value) { // Only include non-empty parameters
            const alias = paramAliases[key] || key;
            params[alias] = value;
        }
    }
    if (Object.keys(params).length === 0) {
        return ''; // Return an empty string if there are no parameters
    }
    const jsonString = JSON.stringify(params);
    const compressed = pako.deflate(jsonString);
    const base64String = btoa(String.fromCharCode.apply(null, compressed))
        .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); // base64url encoding
    return base64String;
}

function buildShortUrl(compressed, config) {
    const shortBase = normalizeDomain(config && config.shortDomain);
    if (shortBase) {
        const path = config && config.shortDomainUseS === true ? '/s/' : '/';
        return `${shortBase}${path}#${compressed}`;
    }
    return `${getMainBaseUrl(config)}/s/#${compressed}`;
}

// Function to decompress and decode URL parameters using base64url
function decompressUrl(base64String) {
    const binaryString = atob(base64String.replace(/-/g, '+').replace(/_/g, '/'));
    const len = binaryString.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
        bytes[i] = binaryString.charCodeAt(i);
    }
    const decompressed = pako.inflate(bytes, { to: 'string' });
    const params = JSON.parse(decompressed);
    const urlParams = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
        const originalKey = Object.keys(paramAliases).find(k => paramAliases[k] === key) || key;
        urlParams.set(originalKey, value);
    }
    console.log('Decompressed URL parameters:', urlParams.toString());
    window.location.href = `/#${urlParams}`;
}

// Event listener for the share icon
const shareIcon = document.getElementById('share-icon');
if (shareIcon) {
    shareIcon.addEventListener('click', async () => {
        const compressedUrl = compressUrl();
        const config = await loadSiteConfig();
        const shareUrl = compressedUrl ? buildShortUrl(compressedUrl, config) : window.location.href;

        if (navigator.share) {
            navigator.share({
                title: 'New Year\'s Eve',
                text: 'Check out this New Year\'s Eve countdown!',
                url: shareUrl
            }).catch((error) => console.error('Error sharing:', error));
        } else {
            // Fallback for browsers that do not support the Web Share API
            navigator.clipboard.writeText(shareUrl).then(() => {
                alert('URL copied to clipboard');
            }).catch((error) => console.error('Error copying URL to clipboard:', error));
        }
    });
}