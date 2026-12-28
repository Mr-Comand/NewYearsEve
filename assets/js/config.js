// Settings live in the URL fragment (#key=value&...) so they are never sent to the server.
// Legacy links stored the settings in the query string; those are still read and migrated
// into the fragment on the next change.
function getHashParams() {
    return new URLSearchParams(window.location.hash.slice(1));
}

function getUrlParameter(name) {
    const hashParams = getHashParams();
    if (hashParams.has(name)) return hashParams.get(name);
    return new URLSearchParams(window.location.search).get(name);
}

function setUrlParameter(name, value) {
    const legacyParams = new URLSearchParams(window.location.search);
    const urlParams = new URLSearchParams();
    for (const [key, legacyValue] of legacyParams.entries()) {
        urlParams.set(key, legacyValue);
    }
    for (const [key, hashValue] of getHashParams().entries()) {
        urlParams.set(key, hashValue);
    }
    if (value === '' || value === null || value === undefined) {
        urlParams.delete(name);
    } else {
        urlParams.set(name, value);
    }
    const fragment = urlParams.toString();
    window.history.replaceState({}, '', fragment ? `${window.location.pathname}#${fragment}` : window.location.pathname);
}

// Scene folders under assets/images/ are listed in assets/images/config.json.
// Each scene folder has a config.json describing its title and its layer files,
// ordered from back (0) to front (max).
const BACKGROUNDS_CONFIG_PATH = 'assets/images/config.json';

const DEFAULT_BACKGROUND_ID = 'default';
const NO_BACKGROUND_ID = 'none';

// Middle layers stay behind the fireworks; the frontmost layer is drawn on top.
const BACKGROUND_MIDDLE_MAX_Z_INDEX = 5;
const BACKGROUND_FOREGROUND_Z_INDEX = 15;

const backgroundConfigPromises = {};
let backgroundSceneIdsPromise = null;

function loadBackgroundSceneIds() {
    if (!backgroundSceneIdsPromise) {
        backgroundSceneIdsPromise = (async () => {
            try {
                const response = await fetch(BACKGROUNDS_CONFIG_PATH);
                if (!response.ok) {
                    throw new Error(`Failed to load ${BACKGROUNDS_CONFIG_PATH} (${response.status})`);
                }
                const data = await response.json();
                const ids = Array.isArray(data.backgrounds)
                    ? data.backgrounds.filter((id) => (
                        typeof id === 'string' && id && id !== NO_BACKGROUND_ID
                    ))
                    : [];
                const unique = [...new Set(ids)];
                if (unique.length) return unique;
            } catch (error) {
                console.error('Failed to load background list:', error);
            }
            return [DEFAULT_BACKGROUND_ID];
        })();
    }
    return backgroundSceneIdsPromise;
}

function loadBackgroundConfig(id) {
    if (!backgroundConfigPromises[id]) {
        backgroundConfigPromises[id] = (async () => {
            const response = await fetch(`assets/images/${id}/config.json`);
            if (!response.ok) {
                throw new Error(`Failed to load assets/images/${id}/config.json (${response.status})`);
            }
            const data = await response.json();
            const layers = Array.isArray(data.layers)
                ? data.layers.map((layer) => {
                    if (typeof layer === 'string') return { file: layer };
                    if (!layer || typeof layer.file !== 'string') return null;
                    const z = Number(layer.z);
                    const hasZ = layer.z !== undefined && layer.z !== null && Number.isFinite(z);
                    return hasZ ? { file: layer.file, z } : { file: layer.file };
                }).filter(Boolean)
                : [];
            const titles = {};
            if (data.titles && typeof data.titles === 'object') {
                for (const [locale, title] of Object.entries(data.titles)) {
                    if (typeof title === 'string' && title) {
                        titles[locale.toLowerCase()] = title;
                    }
                }
            }
            return {
                titleKey: typeof data.titleKey === 'string' ? data.titleKey : '',
                title: typeof data.title === 'string' ? data.title : '',
                titles,
                layers
            };
        })();
    }
    return backgroundConfigPromises[id];
}

function getBackgroundTitle(id, config) {
    if (!config) return id;
    const locale = (typeof getActiveLocale === 'function' ? getActiveLocale() : '').toLowerCase();
    const candidates = [locale, locale.split('-')[0], 'en'];
    for (const candidate of candidates) {
        if (candidate && config.titles && config.titles[candidate]) {
            return config.titles[candidate];
        }
    }
    if (config.title) return config.title;
    if (config.titleKey) return t(config.titleKey, id);
    return id;
}

function getLayerZIndex(layer, index, count) {
    if (Number.isFinite(layer.z)) return layer.z;
    if (count > 1 && index === count - 1) return BACKGROUND_FOREGROUND_Z_INDEX;
    return Math.min(index, BACKGROUND_MIDDLE_MAX_Z_INDEX);
}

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
let contextMenu = null;
let contextLayer = null;
let backgroundMenu = null;
let activeBackgroundId = DEFAULT_BACKGROUND_ID;

async function getBackgroundIdFromUrl() {
    const value = getUrlParameter('background');
    if (value === NO_BACKGROUND_ID) return NO_BACKGROUND_ID;
    const sceneIds = await loadBackgroundSceneIds();
    if (value && sceneIds.includes(value)) return value;
    // Legacy links used disableImages=true.
    if (getUrlParameter('disableImages') === 'true') return NO_BACKGROUND_ID;
    return sceneIds.includes(DEFAULT_BACKGROUND_ID) ? DEFAULT_BACKGROUND_ID : sceneIds[0];
}

let backgroundRenderToken = 0;

async function renderBackground(id) {
    const container = document.getElementById('background-container');
    const token = ++backgroundRenderToken;
    const sceneIds = await loadBackgroundSceneIds();
    if (token !== backgroundRenderToken) return;
    if (id !== NO_BACKGROUND_ID && !sceneIds.includes(id)) {
        id = sceneIds.includes(DEFAULT_BACKGROUND_ID) ? DEFAULT_BACKGROUND_ID : sceneIds[0];
    }
    activeBackgroundId = id;
    if (id === NO_BACKGROUND_ID) {
        container.innerHTML = '';
        container.classList.add('hidden');
        return;
    }
    let config;
    try {
        config = await loadBackgroundConfig(id);
    } catch (error) {
        console.error(`Failed to load background "${id}":`, error);
        if (token !== backgroundRenderToken) return;
        container.innerHTML = '';
        container.classList.add('hidden');
        activeBackgroundId = NO_BACKGROUND_ID;
        return;
    }
    if (token !== backgroundRenderToken) return;
    container.innerHTML = '';
    config.layers.forEach((layer, index) => {
        const image = document.createElement('img');
        image.src = `assets/images/${id}/${layer.file}`;
        image.alt = '';
        image.setAttribute('height', '100%');
        image.className = 'background';
        image.style.zIndex = String(getLayerZIndex(layer, index, config.layers.length));
        container.appendChild(image);
    });
    container.classList.toggle('hidden', config.layers.length === 0);
}

function saveBackground(id) {
    let value = '';
    if (id === NO_BACKGROUND_ID) {
        value = NO_BACKGROUND_ID;
    } else if (id !== DEFAULT_BACKGROUND_ID) {
        value = id;
    }
    // Clear the legacy flag so it cannot override the new selection on reload.
    setUrlParameter('disableImages', '');
    setUrlParameter('background', value);
}

async function setBackground(id) {
    if (id !== NO_BACKGROUND_ID) {
        const sceneIds = await loadBackgroundSceneIds();
        if (!sceneIds.includes(id)) return;
    }
    renderBackground(id);
    saveBackground(id);
    updateBackgroundMenuSelection();
}

function updateBackgroundMenuSelection() {
    if (!backgroundMenu) return;
    backgroundMenu.querySelectorAll('button').forEach((button) => {
        const selected = button.dataset.background === activeBackgroundId;
        button.classList.toggle('active', selected);
        button.setAttribute('aria-pressed', selected ? 'true' : 'false');
    });
}

let backgroundMenuToken = 0;

async function buildBackgroundMenu() {
    if (!backgroundMenu) return;
    const token = ++backgroundMenuToken;
    const menu = backgroundMenu;
    menu.innerHTML = '';
    const sceneIds = await loadBackgroundSceneIds();
    if (token !== backgroundMenuToken) return;
    const configs = await Promise.all(
        sceneIds.map((id) => loadBackgroundConfig(id).catch(() => null))
    );
    if (token !== backgroundMenuToken) return;
    sceneIds.forEach((id, index) => {
        const config = configs[index];
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.background = id;
        button.textContent = getBackgroundTitle(id, config);
        button.addEventListener('click', () => {
            setBackground(id);
            hideBackgroundMenu();
        });
        menu.appendChild(button);
    });
    const noneButton = document.createElement('button');
    noneButton.type = 'button';
    noneButton.dataset.background = NO_BACKGROUND_ID;
    noneButton.dataset.i18n = 'backgroundNone';
    noneButton.textContent = t('backgroundNone', 'No Background');
    noneButton.addEventListener('click', () => {
        setBackground(NO_BACKGROUND_ID);
        hideBackgroundMenu();
    });
    menu.appendChild(noneButton);
    updateBackgroundMenuSelection();
}

function hideBackgroundMenu() {
    if (!backgroundMenu) return;
    document.body.classList.remove('background-menu-open');
}

function toggleBackgroundMenu() {
    if (!backgroundMenu) return;
    const open = !document.body.classList.contains('background-menu-open');
    if (!open) {
        hideBackgroundMenu();
        return;
    }
    buildBackgroundMenu();
    document.body.classList.add('background-menu-open');
}

function setupBackgroundMenu() {
    backgroundMenu = document.getElementById('background-menu');
    document.addEventListener('pointerdown', (event) => {
        if (!document.body.classList.contains('background-menu-open')) return;
        const target = event.target instanceof Element ? event.target : null;
        if (target && backgroundMenu.contains(target)) return;
        if (target && target.closest('#background-config-icon')) return;
        hideBackgroundMenu();
    });
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') hideBackgroundMenu();
    });
    window.addEventListener('blur', hideBackgroundMenu);
    window.addEventListener('resize', hideBackgroundMenu);
}

function isEditMode() {
    return document.body.classList.contains('edit-mode');
}

// Keep a layer inside the viewport without changing the saved position,
// so the layout adapts to the screen size instead of drifting.
function getVisibleLayerPosition(layer, element) {
    const position = { top: layer.state.top, left: layer.state.left };
    const width = element.offsetWidth * layer.state.scale;
    const height = element.offsetHeight * layer.state.scale;
    if (!width || !height) return position;
    const angle = (layer.state.rotate * Math.PI) / 180;
    const cos = Math.abs(Math.cos(angle));
    const sin = Math.abs(Math.sin(angle));
    const halfWidth = (width * cos + height * sin) / 2;
    const halfHeight = (width * sin + height * cos) / 2;
    const margin = 8;
    const clamp = (center, half, viewportSize) => {
        if (half * 2 >= viewportSize) return 50;
        const min = ((half + margin) / viewportSize) * 100;
        const max = 100 - min;
        return Math.min(max, Math.max(min, center));
    };
    position.left = clamp(layer.state.left, halfWidth, window.innerWidth);
    position.top = clamp(layer.state.top, halfHeight, window.innerHeight);
    return position;
}

function renderLayer(layer) {
    const element = document.getElementById(layer.id);
    const position = getVisibleLayerPosition(layer, element);
    element.style.top = `${position.top}%`;
    element.style.left = `${position.left}%`;
    element.style.transform =
        `translate(-50%, -50%) scale(${layer.state.scale}) rotate(${layer.state.rotate}deg)`;
    updateEditHandles();
}

function setActiveLayer(key) {
    activeLayerKey = key;
    if (key) {
        document.body.dataset.activeLayer = key;
    } else {
        delete document.body.dataset.activeLayer;
    }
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
    if (!isEditMode() || !activeLayerKey) return;
    const layer = layers[activeLayerKey];
    const element = document.getElementById(layer.id);
    const rect = element.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return;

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

function setupEditHandles() {
    editHandles = document.getElementById('edit-handles');
    setupScaleHandle(editHandles.querySelector('.scale-handle'));
    setupRotateHandle(editHandles.querySelector('.rotate-handle'));
}

function saveLayerConfig(layer) {
    setUrlParameter(`${layer.paramPrefix}Top`, layer.state.top.toFixed(1));
    setUrlParameter(`${layer.paramPrefix}Left`, layer.state.left.toFixed(1));
    setUrlParameter(`${layer.paramPrefix}Scale`, layer.state.scale.toFixed(3));
    setUrlParameter(`${layer.paramPrefix}Rotate`, layer.state.rotate.toFixed(1));
}

function resetLayer(layer, keys) {
    for (const key of keys) {
        layer.state[key] = layer.defaults[key];
    }
    renderLayer(layer);
    saveLayerConfig(layer);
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
    const thanksText = document.getElementById('thanks-text');
    document.body.classList.toggle('edit-mode', enabled);
    thanksText.contentEditable = enabled ? 'true' : 'false';
    if (enabled && typeof loadTranslations === 'function') {
        loadTranslations().then(applyLocalizedStrings);
    }
    if (!enabled) {
        thanksText.blur();
        setActiveLayer(null);
        hideContextMenu();
        hideBackgroundMenu();
    } else {
        if (!activeLayerKey) setActiveLayer('countdown');
    }
    updateEditHandles();
}

function applyLocalizedStrings() {
    applyTranslations();
    const placeholder = t('editTextPlaceholder');
    document.documentElement.style.setProperty('--edit-text-placeholder', `'${placeholder.replace(/'/g, "\\'")}'`);
    if (backgroundMenu && document.body.classList.contains('background-menu-open')) {
        buildBackgroundMenu();
    }
}

function toggleEditMode() {
    setEditMode(!isEditMode());
}

function hideContextMenu() {
    if (!contextMenu) return;
    document.body.classList.remove('context-menu-open');
    contextLayer = null;
}

function showContextMenu(event, layer) {
    if (!contextMenu) return;
    contextLayer = layer;
    contextMenu.style.left = `${event.clientX}px`;
    contextMenu.style.top = `${event.clientY}px`;
    document.body.classList.add('context-menu-open');
    const rect = contextMenu.getBoundingClientRect();
    if (rect.right > window.innerWidth) {
        contextMenu.style.left = `${window.innerWidth - rect.width}px`;
    }
    if (rect.bottom > window.innerHeight) {
        contextMenu.style.top = `${window.innerHeight - rect.height}px`;
    }
}

function getLayerKeyFromTarget(target) {
    return Object.keys(layers).find((key) => document.getElementById(layers[key].id).contains(target));
}

function setupContextMenu() {
    contextMenu = document.getElementById('context-menu');

    contextMenu.querySelectorAll('button').forEach((button) => {
        button.addEventListener('click', () => {
            if (!contextLayer) return;
            if (button.dataset.action === 'reset-position') {
                resetLayer(contextLayer, ['top', 'left']);
            } else if (button.dataset.action === 'reset-rotation') {
                resetLayer(contextLayer, ['rotate']);
            }
            hideContextMenu();
        });
    });

    document.addEventListener('contextmenu', (event) => {
        if (!isEditMode()) return;
        if (contextMenu.contains(event.target)) return;
        const targetKey = getLayerKeyFromTarget(event.target);
        if (targetKey === 'text') return;
        event.preventDefault();
        if (targetKey) setActiveLayer(targetKey);
        if (!activeLayerKey) return;
        showContextMenu(event, layers[activeLayerKey]);
    });
    document.addEventListener('pointerdown', (event) => {
        if (!contextLayer) return;
        if (contextMenu.contains(event.target)) return;
        hideContextMenu();
    });
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') hideContextMenu();
    });
    window.addEventListener('blur', hideContextMenu);
    window.addEventListener('resize', hideContextMenu);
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
        if (!isEditMode() || event.button !== 0) return;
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
    setupEditHandles();
    setupContextMenu();
    setupBackgroundMenu();
    setupDrag(layers.countdown);
    setupDrag(layers.text);
    window.addEventListener('resize', () => {
        Object.values(layers).forEach(renderLayer);
    });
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
    const element = document.getElementById('thanks-text');
    element.innerText = thanksText;
    renderLayer(layers.text);
}

// Event listener for live updating the custom thanks text
document.getElementById('thanks-text').addEventListener('input', updateThanksTextFromElement);

async function applyBackgroundState() {
    renderBackground(await getBackgroundIdFromUrl());
}

// Call the functions to apply the initial configuration
applyLayerConfig(layers.countdown);
applyLayerConfig(layers.text);
setupControls();
applyBackgroundState();
if (typeof loadTranslations === 'function') {
    loadTranslations().then(applyLocalizedStrings);
}
loadThanksText();

// Text and countdown content can change (translation, countdown tick); keep layers inside the viewport.
const layerContentObserver = new MutationObserver(() => {
    Object.values(layers).forEach(renderLayer);
});
Object.values(layers).forEach((layer) => {
    layerContentObserver.observe(document.getElementById(layer.id), {
        childList: true,
        characterData: true,
        subtree: true
    });
});