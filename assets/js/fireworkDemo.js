// Demo mode plays a deterministic loop of scripted bursts. It is used by the
// social preview generator to keep explosions visible in every captured frame.
const DEMO_SCRIPT = [
    { at: 0, sequenz: 1, type: 10 },
    { at: 200, sequenz: 2, type: 1 },
    { at: 400, sequenz: 3, type: 8 },
    { at: 600, sequenz: 2, type: 11 },
    { at: 800, sequenz: 1, type: 5 },
    { at: 1000, sequenz: 3, type: 15 },
    { at: 1200, sequenz: 2, type: 12 },
    { at: 1400, sequenz: 1, type: 2 },
    { at: 1600, sequenz: 3, type: 13 },
    { at: 1800, sequenz: 2, type: 14 }
];
const DEMO_LOOP_MS = 2000;
const DEMO_FIREWORK_LIFETIME_MS = 2000;
const DEMO_SEED = 0x4E5956;
const DEMO_SHAPES = [
    'creeper', 'smily', 'sekt',
    'heart', 'star', 'spiral', 'ring', 'snowflake', 'gift'
];

function getUrlValues(name) {
    const hashParams = new URLSearchParams(window.location.hash.slice(1));
    const searchParams = new URLSearchParams(window.location.search);
    return [hashParams.get(name), searchParams.get(name)];
}

function isFireworkDemoEnabled() {
    return getUrlValues('demo').some((value) => value === '1' || value === 'true');
}

function getFireworkDemoTime() {
    for (const value of getUrlValues('demoTime')) {
        if (value !== null && value !== '' && Number.isFinite(Number(value))) {
            return Math.max(0, Number(value));
        }
    }
    return null;
}

function seedMathRandom(seed) {
    let state = seed >>> 0;
    Math.random = function () {
        state = (state + 0x6D2B79F5) | 0;
        let value = Math.imul(state ^ (state >>> 15), 1 | state);
        value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
        return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
}

function preloadDemoShapes() {
    if (typeof fetchShapes !== 'function') return Promise.resolve();
    return Promise.all(DEMO_SHAPES.map((shape) => (
        fetchShapes(`/shapes/${shape}.json`).catch(() => null)
    )));
}

function startFireworkDemo() {
    let cycle = 0;
    const runCycle = () => {
        seedMathRandom(DEMO_SEED + cycle);
        cycle++;
        DEMO_SCRIPT.forEach(({ at, sequenz, type }) => {
            setTimeout(() => createFirework(sequenz, { type }), at);
        });
    };
    preloadDemoShapes();
    runCycle();
    setInterval(runCycle, DEMO_LOOP_MS);
}

async function renderFireworkDemoFrame(timeMs) {
    const fireworkContainer = document.getElementById('firework-container');
    if (!fireworkContainer) return;

    fireworkContainer.innerHTML = '';
    await preloadDemoShapes();

    const firstCycle = Math.max(0, Math.floor((timeMs - DEMO_FIREWORK_LIFETIME_MS) / DEMO_LOOP_MS));
    const lastCycle = Math.floor(timeMs / DEMO_LOOP_MS);
    for (let cycle = firstCycle; cycle <= lastCycle; cycle++) {
        seedMathRandom(DEMO_SEED + cycle);
        for (const { at, sequenz, type } of DEMO_SCRIPT) {
            const birth = cycle * DEMO_LOOP_MS + at;
            if (birth > timeMs || timeMs - birth > DEMO_FIREWORK_LIFETIME_MS) continue;
            createFirework(sequenz, { type });
            const firework = fireworkContainer.lastElementChild;
            if (!firework) continue;
            firework.dataset.demoBirth = String(birth);
            firework.remove = () => {};
        }
    }

    await new Promise((resolve) => setTimeout(resolve, 20));

    document.getAnimations({ subtree: true }).forEach((animation) => {
        const target = animation.effect && animation.effect.target;
        const firework = target && target.closest ? target.closest('.firework') : null;
        if (!firework || !firework.dataset.demoBirth) return;
        animation.pause();
        animation.currentTime = timeMs - Number(firework.dataset.demoBirth);
    });

    document.documentElement.dataset.fireworkDemoReady = 'true';
}

if (isFireworkDemoEnabled()) {
    const demoTime = getFireworkDemoTime();
    if (demoTime !== null) {
        renderFireworkDemoFrame(demoTime);
    } else {
        startFireworkDemo();
        console.log('Firework demo mode enabled. Use ?demoTime=1234 to render a specific frame.');
    }
}
