let cursorTimeout;

function hideCursor() {
    if (document.body.classList.contains('edit-mode')) return;
    document.body.style.cursor = 'none';
}

function resetCursorTimeout() {
    document.body.style.cursor = 'default';
    clearTimeout(cursorTimeout);
    cursorTimeout = setTimeout(hideCursor, 1000);
}

document.addEventListener('mousemove', resetCursorTimeout);

resetCursorTimeout();