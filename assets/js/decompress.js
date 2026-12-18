document.addEventListener('DOMContentLoaded', () => {
    const compressedParam = new URLSearchParams(window.location.search).get('c');
    if (compressedParam) {
        decompressUrl(compressedParam);
    } else {
        document.body.innerHTML = '<p>No compressed URL parameter found.</p>';
    }
});
