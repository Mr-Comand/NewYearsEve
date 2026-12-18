const COUNTDOWN_FALLBACK_LOCALE = 'en';
const COUNTDOWN_LOCALE_ALIASES = { no: 'nb' };

function getBrowserLocales() {
  if (Array.isArray(navigator.languages) && navigator.languages.length) {
    return navigator.languages;
  }
  return navigator.language ? [navigator.language] : [];
}

function getCountdownLocaleCandidates() {
  const candidates = [];
  for (const language of getBrowserLocales()) {
    const tag = language.toLowerCase().replace('_', '-');
    candidates.push(tag);
    const base = tag.split('-')[0];
    candidates.push(COUNTDOWN_LOCALE_ALIASES[base] || base);
  }
  if (!candidates.includes(COUNTDOWN_FALLBACK_LOCALE)) {
    candidates.push(COUNTDOWN_FALLBACK_LOCALE);
  }
  return [...new Set(candidates)];
}

async function fetchCountdownTranslations(locale) {
  const response = await fetch(`/assets/lang/${locale}.json`);
  if (!response.ok) {
    throw new Error(`Failed to load countdown translations for ${locale}`);
  }
  const data = await response.json();
  for (const unit of ['days', 'hours', 'minutes', 'seconds']) {
    if (!data || !data[unit] || !data[unit].other) {
      throw new Error(`Invalid countdown translation file for ${locale}`);
    }
  }
  return data;
}

async function loadCountdownTranslations() {
  for (const locale of getCountdownLocaleCandidates()) {
    try {
      const translations = await fetchCountdownTranslations(locale);
      return { locale, translations };
    } catch (error) {
      // Try the next browser language or the next fallback.
    }
  }
  return null;
}

let countdownData = null;

function localizeCountdownUnit(unit, value) {
  const forms = countdownData.translations[unit];
  const category = countdownData.pluralRules ? countdownData.pluralRules.select(value) : (value === 1 ? 'one' : 'other');
  return forms[category] || forms.other || forms.one;
}

function updateCountdown() {
  if (!countdownData) return;

  // Set the date for the next New Year
  const nextNewYear = new Date(new Date().getFullYear() + 1, 0, 1);

  // Calculate the time remaining
  const now = new Date();
  const timeRemaining = nextNewYear - now;

  // Calculate days, hours, minutes, and seconds
  const days = Math.floor(timeRemaining / (1000 * 60 * 60 * 24));
  const hours = Math.floor((timeRemaining % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  const minutes = Math.floor((timeRemaining % (1000 * 60 * 60)) / (1000 * 60));
  const seconds = Math.floor((timeRemaining % (1000 * 60)) / 1000);

  // Build the countdown string
  let countdownString = `<p>`;
  if (days > 0) countdownString += `${days} ${localizeCountdownUnit('days', days)} `;
  if (hours > 0) countdownString += `${hours} ${localizeCountdownUnit('hours', hours)} `;
  if (minutes > 0) countdownString += `${minutes} ${localizeCountdownUnit('minutes', minutes)} `;
  countdownString += `${seconds} ${localizeCountdownUnit('seconds', seconds)}</p>`;

  // Update the content of the div with the countdown
  document.getElementById('countdown').innerHTML = countdownString;
}

loadCountdownTranslations().then((data) => {
  if (!data) return;
  countdownData = {
    locale: data.locale,
    translations: data.translations,
    pluralRules: (() => {
      try {
        return new Intl.PluralRules(data.locale);
      } catch (error) {
        return null;
      }
    })()
  };

  // Update the countdown every second
  setInterval(updateCountdown, 1000);

  // Initial call to set the initial countdown values
  updateCountdown();
});
