const LANG_FALLBACK_LOCALE = 'en';
const LANG_LOCALE_ALIASES = { no: 'nb' };

function getBrowserLocales() {
    if (Array.isArray(navigator.languages) && navigator.languages.length) {
        return navigator.languages;
    }
    return navigator.language ? [navigator.language] : [];
}

function getLocaleCandidates() {
    const candidates = [];
    for (const language of getBrowserLocales()) {
        const tag = language.toLowerCase().replace('_', '-');
        candidates.push(tag);
        const base = tag.split('-')[0];
        candidates.push(LANG_LOCALE_ALIASES[base] || base);
    }
    if (!candidates.includes(LANG_FALLBACK_LOCALE)) {
        candidates.push(LANG_FALLBACK_LOCALE);
    }
    return [...new Set(candidates)];
}

let translationsPromise = null;
let activeTranslations = null;
let activePluralRules = null;
let activeLocale = LANG_FALLBACK_LOCALE;

function getActiveLocale() {
    return activeLocale;
}

function loadTranslations() {
    if (!translationsPromise) {
        translationsPromise = (async () => {
            for (const locale of getLocaleCandidates()) {
                try {
                    const response = await fetch(`/assets/lang/${locale}.json`);
                    if (!response.ok) continue;
                    const translations = await response.json();
                    if (translations && typeof translations === 'object') {
                        activeTranslations = translations;
                        activeLocale = locale;
                        try {
                            activePluralRules = new Intl.PluralRules(locale);
                        } catch (error) {
                            activePluralRules = null;
                        }
                        return { locale, translations };
                    }
                } catch (error) {
                    // Try the next browser language or the next fallback.
                }
            }
            return null;
        })();
    }
    return translationsPromise;
}

function getTranslation(key) {
    if (!activeTranslations) return undefined;
    return key.split('.').reduce(
        (value, part) => (value == null ? undefined : value[part]),
        activeTranslations
    );
}

function t(key, fallback = '') {
    const value = getTranslation(key);
    return typeof value === 'string' ? value : fallback;
}

function tPlural(key, count, fallback = '') {
    const forms = getTranslation(key);
    if (!forms || typeof forms !== 'object') return fallback;
    const category = activePluralRules ? activePluralRules.select(count) : (count === 1 ? 'one' : 'other');
    return forms[category] || forms.other || forms.one || fallback;
}

function applyTranslations(root = document) {
    root.querySelectorAll('[data-i18n]').forEach((element) => {
        element.textContent = t(element.dataset.i18n, element.textContent);
    });
    root.querySelectorAll('[data-i18n-title]').forEach((element) => {
        element.title = t(element.dataset.i18nTitle, element.title);
    });
}
