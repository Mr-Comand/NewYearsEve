// Function to get URL parameter
function getUrlParameter(name) {
    const urlParams = new URLSearchParams(window.location.search);
    return urlParams.get(name);
}

// Function to set URL parameter
function setUrlParameter(name, value) {
    const urlParams = new URLSearchParams(window.location.search);
    if (value === '' || value === null || value === undefined) {
        urlParams.delete(name);
    } else {
        urlParams.set(name, value);
    }
    const query = urlParams.toString();
    window.history.replaceState({}, '', query ? `${window.location.pathname}?${query}` : window.location.pathname);
}

// Hide or show background images based on the checkbox state
function toggleBackground() {
    const checkbox = document.getElementById('toggle-bg');
    const backgroundContainer = document.getElementById('background-container');
    if (checkbox.checked) {
        backgroundContainer.classList.add('hidden');
        setUrlParameter('disableImages', 'true');
    } else {
        backgroundContainer.classList.remove('hidden');
        setUrlParameter('disableImages', '');
    }
}

// Show/hide config menu
document.getElementById('config-icon').addEventListener('click', () => {
    const configMenu = document.getElementById('config-menu');
    configMenu.style.display = configMenu.style.display === 'none' ? 'block' : 'none';
});

// Set the checkbox state based on the URL parameter

const countdownState = {
    top: 50,
    left: 50,
    scale: 1,
    rotate: 0
};

const textState = {
    top: 95,
    left: 50,
    scale: 1,
    rotate: 0
};

const layers = {
    countdown: {
        id: 'countdown',
        paramPrefix: 'countdown',
        state: countdownState,
        defaults: { top: 50, left: 50, scale: 1, rotate: 0 }
    },
    text: {
        id: 'thanks-text',
        paramPrefix: 'text',
        state: textState,
        defaults: { top: 95, left: 50, scale: 1, rotate: 0 }
    }
};

let activeLayerKey = null;
let editHandles = null;

function isEditMode() {
    return document.body.classList.contains('edit-mode');
}

function renderLayer(layer) {
    const element = document.getElementById(layer.id);
    element.style.top = `${layer.state.top}%`;
    element.style.left = `${layer.state.left}%`;
    element.style.transform =
        `translate(-50%, -50%) scale(${layer.state.scale}) rotate(${layer.state.rotate}deg)`;
    updateEditHandles();
}

function setActiveLayer(key) {
    activeLayerKey = key;
    Object.entries(layers).forEach(([layerKey, layer]) => {
        document.getElementById(layer.id).classList.toggle('editing', layerKey === key);
    });
    updateEditHandles();
}

function getLayerCenter(layer) {
    const rect = document.getElementById(layer.id).getBoundingClientRect();
    return {
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2
    };
}

function updateEditHandles() {
    if (!editHandles) return;
    if (!isEditMode() || !activeLayerKey) {
        editHandles.style.display = 'none';
        return;
    }
    const layer = layers[activeLayerKey];
    const element = document.getElementById(layer.id);
    const rect = element.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
        editHandles.style.display = 'none';
        return;
    }

    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const width = element.offsetWidth * layer.state.scale;
    const height = element.offsetHeight * layer.state.scale;
    const angle = (layer.state.rotate * Math.PI) / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const toScreen = (x, y) => ({
        x: centerX + x * cos - y * sin,
        y: centerY + x * sin + y * cos
    });
    const scalePoint = toScreen(width / 2, height / 2);
    const rotatePoint = toScreen(0, -height / 2 - 22);

    const scaleHandle = editHandles.querySelector('.scale-handle');
    const rotateHandle = editHandles.querySelector('.rotate-handle');
    scaleHandle.style.left = `${scalePoint.x}px`;
    scaleHandle.style.top = `${scalePoint.y}px`;
    rotateHandle.style.left = `${rotatePoint.x}px`;
    rotateHandle.style.top = `${rotatePoint.y}px`;
    editHandles.style.display = 'block';
}

function setupScaleHandle(handle) {
    let dragLayer = null;
    let pointerId = null;
    let startScale = 1;
    let startDistance = 1;

    handle.addEventListener('pointerdown', (event) => {
        if (!isEditMode() || !activeLayerKey || event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        dragLayer = layers[activeLayerKey];
        pointerId = event.pointerId;
        const center = getLayerCenter(dragLayer);
        startScale = dragLayer.state.scale;
        startDistance = Math.hypot(event.clientX - center.x, event.clientY - center.y) || 1;
        handle.setPointerCapture(pointerId);
        handle.classList.add('dragging');
    });

    handle.addEventListener('pointermove', (event) => {
        if (!dragLayer || event.pointerId !== pointerId) return;
        event.preventDefault();
        const center = getLayerCenter(dragLayer);
        const distance = Math.hypot(event.clientX - center.x, event.clientY - center.y);
        dragLayer.state.scale = Math.max(0.1, startScale * (distance / startDistance));
        renderLayer(dragLayer);
    });

    const stopDragging = (event) => {
        if (!dragLayer || event.pointerId !== pointerId) return;
        saveLayerConfig(dragLayer);
        dragLayer = null;
        pointerId = null;
        handle.classList.remove('dragging');
    };

    handle.addEventListener('pointerup', stopDragging);
    handle.addEventListener('pointercancel', stopDragging);
}

function setupRotateHandle(handle) {
    let dragLayer = null;
    let pointerId = null;
    let startRotate = 0;
    let startAngle = 0;

    handle.addEventListener('pointerdown', (event) => {
        if (!isEditMode() || !activeLayerKey || event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        dragLayer = layers[activeLayerKey];
        pointerId = event.pointerId;
        const center = getLayerCenter(dragLayer);
        startRotate = dragLayer.state.rotate;
        startAngle = Math.atan2(event.clientY - center.y, event.clientX - center.x) * 180 / Math.PI;
        handle.setPointerCapture(pointerId);
        handle.classList.add('dragging');
    });

    handle.addEventListener('pointermove', (event) => {
        if (!dragLayer || event.pointerId !== pointerId) return;
        event.preventDefault();
        const center = getLayerCenter(dragLayer);
        const angle = Math.atan2(event.clientY - center.y, event.clientX - center.x) * 180 / Math.PI;
        let delta = angle - startAngle;
        if (delta > 180) delta -= 360;
        if (delta < -180) delta += 360;
        dragLayer.state.rotate = startRotate + delta;
        renderLayer(dragLayer);
    });

    const stopDragging = (event) => {
        if (!dragLayer || event.pointerId !== pointerId) return;
        saveLayerConfig(dragLayer);
        dragLayer = null;
        pointerId = null;
        handle.classList.remove('dragging');
    };

    handle.addEventListener('pointerup', stopDragging);
    handle.addEventListener('pointercancel', stopDragging);
}

function createEditHandles() {
    editHandles = document.createElement('div');
    editHandles.id = 'edit-handles';
    editHandles.innerHTML = `
        <div class="edit-handle scale-handle" title="Drag to resize"></div>
        <div class="edit-handle rotate-handle" title="Drag to rotate"></div>
    `;
    document.body.appendChild(editHandles);
    setupScaleHandle(editHandles.querySelector('.scale-handle'));
    setupRotateHandle(editHandles.querySelector('.rotate-handle'));
}

function saveLayerConfig(layer) {
    setUrlParameter(`${layer.paramPrefix}Top`, layer.state.top.toFixed(1));
    setUrlParameter(`${layer.paramPrefix}Left`, layer.state.left.toFixed(1));
    setUrlParameter(`${layer.paramPrefix}Scale`, layer.state.scale.toFixed(3));
    setUrlParameter(`${layer.paramPrefix}Rotate`, layer.state.rotate.toFixed(1));
}

function applyLayerConfig(layer) {
    const readNumber = (name, fallback) => {
        const value = parseFloat(getUrlParameter(name));
        return Number.isFinite(value) ? value : fallback;
    };
    layer.state.top = readNumber(`${layer.paramPrefix}Top`, layer.defaults.top);
    layer.state.left = readNumber(`${layer.paramPrefix}Left`, layer.defaults.left);
    layer.state.scale = readNumber(`${layer.paramPrefix}Scale`, layer.defaults.scale);
    layer.state.rotate = readNumber(`${layer.paramPrefix}Rotate`, layer.defaults.rotate);
    renderLayer(layer);
}

function setEditMode(enabled) {
    const checkbox = document.getElementById('toggle-edit');
    const countdown = document.getElementById('countdown');
    const thanksText = document.getElementById('thanks-text');
    checkbox.checked = enabled;
    document.body.classList.toggle('edit-mode', enabled);
    countdown.classList.toggle('editable', enabled);
    thanksText.classList.toggle('editable', enabled);
    thanksText.contentEditable = enabled ? 'true' : 'false';
    if (!enabled) {
        thanksText.blur();
        setActiveLayer(null);
    } else {
        document.body.style.cursor = 'default';
        if (!activeLayerKey) setActiveLayer('countdown');
    }
    updateEditHandles();
}

function toggleEditMode() {
    setEditMode(document.getElementById('toggle-edit').checked);
}

function setupDrag(layer) {
    const element = document.getElementById(layer.id);
    let pointerDown = false;
    let dragging = false;
    let pointerId = null;
    let startX = 0;
    let startY = 0;
    let offsetX = 0;
    let offsetY = 0;

    element.addEventListener('dragstart', (event) => event.preventDefault());

    element.addEventListener('pointerdown', (event) => {
        if (!element.classList.contains('editable') || event.button !== 0) return;
        setActiveLayer(Object.keys(layers).find((key) => layers[key] === layer));
        pointerDown = true;
        pointerId = event.pointerId;
        startX = event.clientX;
        startY = event.clientY;
        const rect = element.getBoundingClientRect();
        offsetX = event.clientX - (rect.left + rect.width / 2);
        offsetY = event.clientY - (rect.top + rect.height / 2);
    });

    const onPointerMove = (event) => {
        if (!pointerDown || event.pointerId !== pointerId) return;
        if (!dragging) {
            const distance = Math.hypot(event.clientX - startX, event.clientY - startY);
            if (distance < 4) return;
            dragging = true;
            element.classList.add('dragging');
            window.getSelection().removeAllRanges();
            try {
                element.setPointerCapture(pointerId);
            } catch (error) {
                // Pointer capture is not essential for dragging to work.
            }
        }
        event.preventDefault();
        layer.state.left = ((event.clientX - offsetX) / window.innerWidth) * 100;
        layer.state.top = ((event.clientY - offsetY) / window.innerHeight) * 100;
        renderLayer(layer);
    };

    const stopDragging = (event) => {
        if (!pointerDown || event.pointerId !== pointerId) return;
        pointerDown = false;
        if (!dragging) return;
        dragging = false;
        element.classList.remove('dragging');
        saveLayerConfig(layer);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', stopDragging);
    window.addEventListener('pointercancel', stopDragging);
}

function setupControls() {
    createEditHandles();
    setupDrag(layers.countdown);
    setupDrag(layers.text);
    setEditMode(false);
}

function saveThanksText(value) {
    setUrlParameter('thanksText', value);
}

// Typing directly on the thanks text in edit mode
function updateThanksTextFromElement() {
    const thanksText = document.getElementById('thanks-text');
    const value = thanksText.innerText.replace(/\n$/, '');
    updateEditHandles();
    saveThanksText(value);
}

// Load custom thanks text from URL
function loadThanksText() {
    const thanksText = getUrlParameter('thanksText') || '';
    document.getElementById('thanks-text').innerText = thanksText;
}

// Event listener for live updating the custom thanks text
document.getElementById('thanks-text').addEventListener('input', updateThanksTextFromElement);

function setCheckboxState() {
    const checkbox = document.getElementById('toggle-bg');
    checkbox.checked = getUrlParameter('disableImages') === 'true';
    toggleBackground();
}

// Call the functions to set the checkbox state and apply the initial configuration
setCheckboxState();
applyLayerConfig(layers.countdown);
applyLayerConfig(layers.text);
setupControls();
loadThanksText();