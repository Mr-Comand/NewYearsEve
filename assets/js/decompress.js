function redirectToMainSite(urlParams) {
    const configPromise = typeof loadSiteConfig === 'function'
        ? loadSiteConfig().catch(() => ({}))
        : Promise.resolve({});
    return configPromise.then((config) => {
        const baseUrl = getMainBaseUrl(config);
        const fragment = typeof urlParams === 'string' ? urlParams : urlParams.toString();
        window.location.replace(`${baseUrl}/#${fragment}`);
    });
}

function isPlainSettingsFragment(fragment) {
    return /(?:^|&)[^=&#]+=/.test(fragment);
}

document.addEventListener('DOMContentLoaded', async () => {
    const fragment = window.location.hash.slice(1);
    if (!fragment) {
        document.body.innerHTML = '<p>No compressed URL parameter found.</p>';
        return;
    }
    if (isPlainSettingsFragment(fragment)) {
        // Settings were already passed in plain form (for example #thanksText=Hello);
        // hand them over to the main page unchanged.
        await redirectToMainSite(fragment);
        return;
    }
    try {
        await redirectToMainSite(decodeSharePayload(fragment));
    } catch (error) {
        console.error('Failed to decompress URL parameter:', error);
        document.body.innerHTML = '<p>Invalid compressed URL parameter.</p>';
    }
});
