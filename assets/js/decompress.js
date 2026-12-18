const paramAliases = {
    disableImages: 'di',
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
    window.location.href = `/?${urlParams}`;
}

document.addEventListener('DOMContentLoaded', () => {
    const compressedParam = new URLSearchParams(window.location.search).get('c');
    if (compressedParam) {
        decompressUrl(compressedParam);
    } else {
        document.body.innerHTML = '<p>No compressed URL parameter found.</p>';
    }
});
