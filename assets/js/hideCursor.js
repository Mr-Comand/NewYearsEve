let cursorTimeout;

function hideCursor() {
    if (document.getElementById('countdown').classList.contains('editable')) return;
    document.body.style.cursor = 'none';
}

function resetCursorTimeout() {
    document.body.style.cursor = 'default';
    clearTimeout(cursorTimeout);
    cursorTimeout = setTimeout(hideCursor, 1000);
}

document.addEventListener('mousemove', resetCursorTimeout);

resetCursorTimeout();