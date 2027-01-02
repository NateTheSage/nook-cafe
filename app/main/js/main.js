'use strict'

// Main window UI. Runs sandboxed with no Node.js access; everything outside
// this page goes through the global `nook` (src/preload/ui.js).

const CustomEvent = window.CustomEvent
const confirm = window.confirm
const NookTuneCode = window.NookTuneCode // js/tunecode.js

// Small DOM helpers.
const $ = (selector, root = document) => root.querySelector(selector)
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)]
const on = (selector, event, handler, options) => {
  for (const el of $$(selector)) el.addEventListener(event, handler, options)
}
const setValue = (selector, value) => { const el = $(selector); if (el) el.value = value }
const setChecked = (selector, checked) => { const el = $(selector); if (el) el.checked = !!checked }
const setHidden = (selector, hidden) => { for (const el of $$(selector)) el.classList.toggle('hidden', !!hidden) }

let i18n
let blinkers
let paused = false
let muted = false

// Loaded from the main process at startup (see nook.init()).
let translations = {}
let changelog = {}
let credits = {}
let kkSongs = []
let languages = [] // [{ code, name }], from app/main/i18n/languages.json
let trayAvailable = false
// The settings, from the main process (src/main/preferences.js).
let settings = {}
let rendered = false
let musicOfferAnswered = true
let firstRun = false // a new install's first start: a welcome, no changelog
let downloading = false // a "download all" is running
// Update notices (src/main/updates.js): { supported, enabled, available }.
let updateState = { supported: false, enabled: false, available: null }

const escapeHtml = (text) => String(text)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;')

const kkHtml = () => kkSongs.map(song => {
  const safe = escapeHtml(song)
  return `<label><input type="checkbox" class="kkSong" data-title="${safe}" />${safe}</label>`
}).join('')

const languageOptions = () => languages
  .map(({ code, name, machine }) => `<option value="${escapeHtml(code)}"${machine ? ' data-machine=""' : ''}>${escapeHtml(name)}</option>`)
  .join('')
// Languages translated by machine so far say so, in the window's language,
// until a native speaker has been over them (languages.json "machine").
const languageNames = (root) => {
  for (const option of $$('#langSelect option', root)) {
    const language = languages.find(l => l.code === option.value)
    if (!language) continue
    option.textContent = language.machine ? `${language.name} · ${i18n('machine translation')}` : language.name
  }
}

const replaceDataInit = {
  downloadedKKFiles: 0,
  downloadedFiles: 0,
  totalKKFiles: 0,
  totalFiles: 0,
  downloadedRainFiles: 0,
  totalRainFiles: 0
}

const replaceDataObs = {
  set (obj, prop, value) {
    obj[prop] = value
    if (!i18n) return true // page not built yet; values are used when it is

    for (const el of $$(`[data-i18n*="${prop}"]`)) {
      el.textContent = i18n(el.getAttribute('data-i18n')).replace(prop, value)
    }
    return true
  }
}

const replaceData = new Proxy(replaceDataInit, replaceDataObs)

const TUNES = [
  'zZz',
  '-',
  'G0',
  'A1',
  'B1',
  'C1',
  'D1',
  'E1',
  'F1',
  'G1',
  'A2',
  'B2',
  'C2',
  'D2',
  'E2',
  '?'
]

let progress

// The minimize button always minimizes to the taskbar. The close button keeps
// the music playing (in the tray when one is visible, otherwise minimized)
// unless "Keep playing when the window is closed" is off.
const minimizeString = () => '<button id="close" data-i18n-title="Minimize">\uf068</button>'

// An icon button's tooltip, which is also its name for screen readers: the
// icon itself reads as nothing.
const setTitle = (el, text) => {
  el.title = text
  el.setAttribute('aria-label', text)
}

const closeTitle = () => {
  if (!settings.closeToBackground) return 'Exit Nook'
  return trayAvailable ? 'Minimize to tray' : 'closeKeepsPlaying'
}
const updateCloseTitle = () => {
  const exit = $('#exit')
  if (!exit) return
  exit.setAttribute('data-i18n-title', closeTitle())
  setTitle(exit, i18n(closeTitle()))
}

const template = () => `
<div class="container overlay">
  <div class="error"><div role="alert"></div></div>
  <div class="header">
      <span class="title"><span id="openGithub" role="link" tabindex="0" data-i18n-title="Project page">nook<span class="brand-sub">café</span></span> |
          <button id="settings" data-i18n-title="Settings" role="link"></button>
          <button id="home" class="hidden" data-i18n-title="Home" role="link"></button>
          <button id="pause" data-i18n-title="Pause" data-i18n-title-alt="Play"></button>
          <button id="mute" data-i18n-title="Mute" data-i18n-title-alt="Unmute" aria-pressed="false"></button>
      </span>
      <div class="buttonbox">
          ${minimizeString()}
          <button id="exit" data-i18n-title="Exit Nook"></button>
      </div>
  </div>
  <div class="main">
      <div class="home page">
          <div class="controls">
              <label>
                  <span data-i18n="Music Volume"></span>
                  <input id="music" type="range" step="1" min="0" max="100" />
              </label>
              <label>
                  <span data-i18n="Rain Volume"></span>
                  <input id="rain" type="range" step="1" min="0" max="100" />
              </label>
          </div>
          <div class="game-select">
              <select id="gameSelect" data-i18n-label="game">
                  <option value="population-growing" data-i18n="AC: Population Growing (GC)"></option>
                  <option value="population-growing-snowy" data-i18n="AC: Population Growing (GC) [Snowy]"></option>
                  <option value="population-growing-cherry" data-i18n="AC: Population Growing (GC) [Sakura]"></option>
                  <option value="population-growing-rainy" data-i18n="AC: Population Growing (GC) [Rainy Day]"></option>
                  <option value="wild-world" data-i18n="AC: City Folk (Wii)"></option>
                  <option value="wild-world-rainy" data-i18n="AC: City Folk (Wii) [Rainy]"></option>
                  <option value="wild-world-snowy" data-i18n="AC: City Folk (Wii) [Snowy]">}</option>
                  <option value="new-leaf" selected data-i18n="AC: New Leaf (3DS)"></option>
                  <option value="new-leaf-rainy" data-i18n="AC: New Leaf (3DS) [Rainy]"></option>
                  <option value="new-leaf-snowy" data-i18n="AC: New Leaf (3DS) [Snowy]"></option>
                  <option value="new-horizons" data-i18n="AC: New Horizons (Switch)"></option>
                  <option value="new-horizons-rainy" data-i18n="AC: New Horizons (Switch) [Rainy]"></option>
                  <option value="new-horizons-snowy" data-i18n="AC: New Horizons (Switch) [Snowy]"></option>
                  <option value="pocket-camp" data-i18n="AC: Pocket Camp (Mobile)"></option>
                  <optgroup label="&nbsp;"></optgroup>
                  <option value="kk-slider-desktop" data-i18n="K.K. Slider"></option>
                  <option value="random" data-i18n="Random"></option>
              </select>    
          </div>
          <div class="bottom-support">
            <button id="changelog" data-i18n="changelog" data-i18n-title="changelog"></button>
            <span class="footer-sep" aria-hidden="true">·</span>
            <button id="credits" data-i18n="credits" data-i18n-title="credits"></button>
            <span class="footer-sep update-link hidden" aria-hidden="true">·</span>
            <button id="getUpdate" class="update-link hidden" data-i18n="update available"></button>
          </div>
      </div>
      <div class="settings page hidden">
          <p data-i18n="player settings" role="heading" aria-level="1"></p>
          <p class="group" data-i18n="music" role="heading" aria-level="2"></p>
          <label class="sleep-timer">
              <span data-i18n="Sleep timer"></span>
              <select id="sleepTimer">
                <option value="0" data-i18n="off"></option>
                ${SLEEP_MINUTES.map(n => `<option value="${n}"></option>`).join('')}
              </select>
          </label>
          <p class="sleep-status tiny" aria-live="polite"></p>
          <label class="sleep-timer">
              <span data-i18n="Seasons"></span>
              <select id="seasonsSelect">
                <option value="off" data-i18n="the version I choose"></option>
                <option value="date" data-i18n="follow the calendar"></option>
                <option value="live" data-i18n="follow the weather"></option>
              </select>
          </label>
          <label class="sleep-timer seasons-hemisphere">
              <span data-i18n="Hemisphere"></span>
              <select id="hemisphereSelect">
                <option value="north" data-i18n="northern"></option>
                <option value="south" data-i18n="southern"></option>
              </select>
          </label>
          <div class="weather-place hidden">
            <div class="weather-search">
              <label for="weatherTown" data-i18n="Town"></label>
              <input id="weatherTown" type="search" maxlength="80" spellcheck="false" autocomplete="off" aria-describedby="weatherNote"/>
              <button id="findTown" data-i18n="find"></button>
            </div>
            <label class="sleep-timer weather-results hidden">
              <span data-i18n="Choose a place"></span>
              <select id="weatherPlace"></select>
            </label>
            <p id="weatherStatus" class="weather-status" aria-live="polite"></p>
            <p id="weatherNote" class="weather-note"><span data-i18n="weather privacy"></span> <button id="weatherCredit" class="weather-credit" data-i18n="Weather data by Open-Meteo.com"></button></p>
          </div>
          <label class="sleep-timer">
              <span data-i18n="music source"></span>
              <select id="sourceSelect">
                <option value="nook" data-i18n="sourceNook"></option>
                <option value="acmusicext" data-i18n="sourceAcmusicext"></option>
              </select>
          </label>
          <p id="sourceStatus" class="sleep-status source-status" aria-live="polite"></p>
          <label>
              <input id="grandFather" type="checkbox"/>
              <span data-i18n="Grandfather clock mode"></span> <span class="tiny" data-i18n="(plays once, no loop)"></span>
          </label>
          <label>
              <input class="rains" id="gameRain" type="checkbox"/>
              <span data-i18n="Use game rain sound"></span>
          </label>
          <label>
              <input class="rains" id="peacefulRain" type="checkbox"/>
              <span data-i18n="Use no-thunder rain sound"></span>
          </label>
          <p class="group" data-i18n="sound" role="heading" aria-level="2"></p>
          <label>
              <input id="fadePause" type="checkbox"/>
              <span data-i18n="Fade in and out when pausing"></span>
          </label>
          <label>
              <input id="fadeMute" type="checkbox"/>
              <span data-i18n="Fade in and out when muting"></span>
          </label>
          <label class="fade-length">
              <span data-i18n="Fade length"></span>
              <select id="fadeSeconds">
                ${FADE_SECONDS.map(n => `<option value="${n}"></option>`).join('')}
              </select>
          </label>
          <p class="group" data-i18n="town tune" role="heading" aria-level="2"></p>
          <div class="towntune-setting">
            <label>
                <input id="townTune" type="checkbox"/>
                <span data-i18n="Enable town tune"></span>
            </label>
          </div>
          <label>
              <input id="quietHours" type="checkbox"/>
              <span id="quietHoursLabel" data-i18n="Quiet hours, with no town tune"></span>
          </label>
          <div class="schedule" role="group" aria-labelledby="quietHoursLabel">
            ${hourRangeHtml('quiet', 'quietHoursLabel')}
          </div>
          <div class="btnContainer">
            <button class="towntune-custom" id="towntune_customize" data-i18n="customize town tune"></button>
          </div>
          <p class="group" data-i18n="K.K. concerts" role="heading" aria-level="2"></p>
          <label class="kk-label">
            <input id="kkSaturday" type="checkbox"/>
            <span id="concertLabel" data-i18n="K.K. concerts"></span>
          </label>
          <div class="schedule concert-schedule" role="group" aria-labelledby="concertLabel">
            <div class="days">
              ${[0, 1, 2, 3, 4, 5, 6].map(d => `<label class="day"><input type="checkbox" class="concert-day" value="${d}"/><span aria-hidden="true"></span></label>`).join('')}
            </div>
            ${hourRangeHtml('concert', 'concertLabel')}
          </div>
          <div class="btnContainer">
            <button id="kkCustomize" data-i18n="customize k.k. playlist"></button>
          </div>
          <p class="group" data-i18n="holidays" role="heading" aria-level="2"></p>
          <label>
              <input id="holidays" type="checkbox" aria-describedby="holidayDays"/>
              <span data-i18n="Holiday mode"></span>
          </label>
          <p id="holidayDays" class="holiday-days" data-i18n="holidayDays"></p>
          <p id="holidayStatus" class="holiday-days holiday-status" aria-live="polite"></p>
          <label class="sleep-timer">
              <span data-i18n="The day's song"></span>
              <select id="holidayPlay">
                <option value="hourly" data-i18n="once each hour"></option>
                <option value="evening"></option>
                <option value="allday" data-i18n="all day"></option>
              </select>
          </label>
          <div class="sleep-timer birthday" role="group" aria-labelledby="birthdayLabel">
              <span id="birthdayLabel" data-i18n="Birthday"></span>
              <select id="birthdayMonth" data-i18n-label="month">
                <option value="" data-i18n="not set"></option>
                ${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}"></option>`).join('')}
              </select>
              <select id="birthdayDay" data-i18n-label="day">
                ${Array.from({ length: 31 }, (_, i) => `<option value="${i + 1}"></option>`).join('')}
              </select>
          </div>
          <p class="group" data-i18n="window" role="heading" aria-level="2"></p>
          <label class="sleep-timer">
              <span data-i18n="look"></span>
              <select id="lookSelect">
                <option value="system" data-i18n="lookSystem"></option>
                <option value="cafe" data-i18n="lookCafe"></option>
                <option value="night" data-i18n="lookNight"></option>
                <option value="classic" data-i18n="lookClassic"></option>
              </select>
          </label>
          <label class="sleep-timer">
              <span data-i18n="language"></span>
              <select id="langSelect">${languageOptions()}</select>
          </label>
          <label>
              <input id="openOnStartup" type="checkbox"/>
              <span data-i18n="Open on startup"></span>
          </label>
          <label>
              <input id="closeToBackground" type="checkbox"/>
              <span data-i18n="Keep playing when the window is closed"></span>
          </label>
          <label class="update-setting hidden">
              <input id="updateCheck" type="checkbox"/>
              <span data-i18n="Check for updates"></span>
          </label>
          <p class="group library" data-i18n="music library" role="heading" aria-level="2"></p>
          <span class="libraryCount" data-i18n="{{downloadedFiles}}/{{totalFiles}} hourly music files downloaded"></span>
          <span class="libraryCount" data-i18n="{{downloadedKKFiles}}/{{totalKKFiles}} k.k. music files downloaded"></span>
          <span class="libraryCount" data-i18n="{{downloadedRainFiles}}/{{totalRainFiles}} rain sound files downloaded"></span>
          <div class="btnContainer">
            <button class="download" id="downloadHourly" data-i18n="download all hourly music" data-i18n-alt="downloading..."></button>
            <button class="download" id="downloadKK" data-i18n="download all k.k. music" data-i18n-alt="downloading..."></button>
            <button class="download" id="downloadRain" data-i18n="download rain sounds" data-i18n-alt="downloading..."></button>
          </div>
          <div class="btnContainer">
              <button id="clearSettings" data-i18n="reset settings and redownload music"></button>
              <button id="quitApp" data-i18n="Exit Nook"></button>
          </div>
          <p class="group" data-i18n="help" role="heading" aria-level="2"></p>
          <p class="sleep-status diagnostics-note" id="diagnosticsNote" data-i18n="diagnosticsNote"></p>
          <div class="btnContainer">
              <button id="copyDiagnostics" aria-describedby="diagnosticsNote" data-i18n="copy diagnostics" data-i18n-alt="copied!"></button>
          </div>
      </div>
      <div class="kk-customize page hidden">
          <button class="back-btn" data-opener="#kkCustomize"><span aria-hidden="true">\uf053</span> <span data-i18n="back"></span></button>
          <p data-i18n="k.k. playlist" role="heading" aria-level="1"></p>
          <div class="kk-btn btnContainer">
            <button id="save_kk" data-i18n="save" data-i18n-alt="saved!"></button>
            <button id="check_kk" data-i18n="check all"></button>
            <button id="uncheck_kk" data-i18n="uncheck all"></button>
            <button id="radio_kk" data-i18n="radio only"></button>
            <button id="live_kk" data-i18n="live only"></button>
          </div>
          <div class="tips kk-tip" data-i18n="tip: while K.K. plays, your media keys and the media controls on your desktop skip to the next song, or back"></div>
          <div class="playlist">
            ${kkHtml()}
          </div>
      </div>
      <div class="tune-settings page hidden">
          <button class="back-btn" data-opener="#towntune_customize"><span aria-hidden="true">\uf053</span> <span data-i18n="back"></span></button>
          <p data-i18n="tune settings" role="heading" aria-level="1"></p>
          <div class="creator">
            <div class="inputs">
              <label>
                <input type="range" class="tune-slider" step="1" min="1" max="16">
                <span></span>
              </label>
              <label>
                <input type="range" class="tune-slider" step="1" min="1" max="16">
                <span></span>
              </label>
              <label>
                <input type="range" class="tune-slider" step="1" min="1" max="16">
                <span></span>
              </label>
              <label>
                <input type="range" class="tune-slider" step="1" min="1" max="16">
                <span></span>
              </label>
              <label>
                <input type="range" class="tune-slider" step="1" min="1" max="16">
                <span></span>
              </label>
              <label>
                <input type="range" class="tune-slider" step="1" min="1" max="16">
                <span></span>
              </label>
              <label>
                <input type="range" class="tune-slider" step="1" min="1" max="16">
                <span></span>
              </label>
              <label>
                <input type="range" class="tune-slider" step="1" min="1" max="16">
                <span></span>
              </label>
              <label>
                <input type="range" class="tune-slider" step="1" min="1" max="16">
                <span></span>
              </label>
              <label>
                <input type="range" class="tune-slider" step="1" min="1" max="16">
                <span></span>
              </label>
              <label>
                <input type="range" class="tune-slider" step="1" min="1" max="16">
                <span></span>
              </label>
              <label>
                <input type="range" class="tune-slider" step="1" min="1" max="16">
                <span></span>
              </label>
              <label>
                <input type="range" class="tune-slider" step="1" min="1" max="16">
                <span></span>
              </label>
              <label>
                <input type="range" class="tune-slider" step="1" min="1" max="16">
                <span></span>
              </label>
              <label>
                <input type="range" class="tune-slider" step="1" min="1" max="16">
                <span></span>
              </label>
              <label>
                <input type="range" class="tune-slider" step="1" min="1" max="16">
                <span></span>
              </label>
            </div>
          </div>
          <div class="tips">
            <p data-i18n="tip: you can use the mouse wheel to adjust notes!"></p>
          </div>
          <div class="save-tune-btn btnContainer">
            <button id="save_tune" data-i18n="save" data-i18n-alt="saved!"></button>
            <button id="play_tune" data-i18n="play"></button>
          </div>
          <div class="tune-share">
            <label for="tuneCode" data-i18n="tune code"></label>
            <input id="tuneCode" type="text" spellcheck="false" autocomplete="off" aria-describedby="tuneCodeError"/>
            <button id="copy_tune" data-i18n="copy" data-i18n-alt="copied!"></button>
            <button id="use_tune" data-i18n="use code" data-i18n-alt="loaded!"></button>
            <p id="tuneCodeError" class="tune-code-error" aria-live="polite"></p>
          </div>
      </div>
      <div class="credits page hidden">
          <p data-i18n="credits" role="heading" aria-level="1"></p>
          <div class="log"></div>
      </div>
      <div class="changelog page hidden">
          <p class="welcome hidden" data-i18n="welcome" role="heading" aria-level="1"></p>
          <section class="music-offer hidden" aria-labelledby="musicOfferTitle">
              <p id="musicOfferTitle" data-i18n="musicOfferTitle" role="heading" aria-level="2"></p>
              <p data-i18n="musicOfferText"></p>
              <div class="btnContainer">
                  <button id="offerDownloadAll" data-i18n="download all music"></button>
                  <button id="offerNotNow" data-i18n="not now"></button>
              </div>
              <p class="music-offer-note" data-i18n="musicOfferLater"></p>
          </section>
          <div class="whats-new">
            <p data-i18n="changelog" role="heading" aria-level="1"></p>
            <div class="log"></div>
          </div>
      </div>
  </div>
</div>
`

const ICON_PAUSE = '\uf04c'
const ICON_PLAY = '\uf04b'

const pause = (state) => {
  const btn = $('#pause')
  if (!btn) return
  btn.classList.toggle('paused', !!state)
  // Icon font glyphs: play while paused, pause while playing.
  btn.textContent = state ? ICON_PLAY : ICON_PAUSE
  setTitle(btn, i18n(btn.getAttribute(state ? 'data-i18n-title-alt' : 'data-i18n-title')))
}

const ICON_SOUND = '\uf028'
const ICON_MUTED = '\uf6a9'

const mute = (state) => {
  const btn = $('#mute')
  if (!btn) return
  btn.classList.toggle('muted', !!state)
  btn.setAttribute('aria-pressed', String(!!state))
  btn.textContent = state ? ICON_MUTED : ICON_SOUND
  setTitle(btn, i18n(btn.getAttribute(state ? 'data-i18n-title-alt' : 'data-i18n-title')))
}

const settingsControls = () => $$('.settings input, .settings button, .settings select')

const setCooldown = () => {
  for (const el of settingsControls()) el.disabled = true
  setTimeout(() => {
    // The download buttons stay off until a running download finishes.
    for (const el of settingsControls()) {
      if (!(downloading && el.classList.contains('download'))) el.disabled = false
    }
    showDependent()
  }, 300)
}

// Controls that only matter while another setting is on stay off until it
// is: the fade length, the concerts' days and hours, and the quiet hours.
const showDependent = () => {
  const off = (selector, disabled) => { for (const el of $$(selector)) el.disabled = disabled }
  off('#fadeSeconds', !settings.fadePause && !settings.fadeMute)
  off('.concert-schedule input, .concert-schedule select', !settings.kkSaturday)
  off('#quietHours', !settings.tuneEnabled)
  off('#quietStart, #quietEnd', !settings.tuneEnabled || !settings.quietHours)
  off('#hemisphereSelect', settings.seasons === 'off' && !settings.holidays)
  off('#holidayPlay, #birthdayMonth', !settings.holidays)
  off('#birthdayDay', !settings.holidays || !settings.birthday)
}

// The birthday's month names and days in the window's language. A month
// shows only the days it has (29 February, for leap years).
const DAYS_IN = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
const birthdayNames = (root, lang) => {
  const locale = localeOf(lang)
  // "once in the evening (8pm)", with the hour as the window's language
  // writes it.
  const evening = $('#holidayPlay option[value="evening"]', root)
  const eight = new Intl.DateTimeFormat(locale, { hour: 'numeric' }).format(new Date(2026, 0, 4, window.NookHolidays.EVENING))
  if (evening) evening.textContent = `${i18n('once in the evening')} (${eight})`
  const month = new Intl.DateTimeFormat(locale, { month: 'long' })
  const day = new Intl.NumberFormat(locale)
  for (const option of $$('#birthdayMonth option[value]:not([value=""])', root)) {
    option.textContent = month.format(new Date(2028, Number(option.value) - 1, 1))
  }
  for (const option of $$('#birthdayDay option', root)) option.textContent = day.format(Number(option.value))
}
// Under holiday mode, today's special day, or the next one and its date, so
// it's plain that it works on an ordinary day too.
const HOLIDAY_NAMES = { newYear: 'holidayNewYear', valentines: 'holidayValentines', blossoms: 'holidayBlossoms', birthday: 'holidayBirthday' }
const showHolidays = () => {
  const status = $('#holidayStatus')
  if (!status || !i18n) return
  if (!settings.holidays) { status.textContent = ''; return }
  const { dayFor, nextDay } = window.NookHolidays
  const options = { hemisphere: settings.hemisphere, birthday: settings.birthday }
  const now = new Date()
  const today = dayFor(now, options)
  const next = !today && nextDay(now, options)
  if (today) {
    status.textContent = i18n('holidayToday').replace('{{day}}', i18n(HOLIDAY_NAMES[today.id]))
  } else if (next) {
    const date = next.date.toLocaleDateString(localeOf(settings.lang), { month: 'long', day: 'numeric' })
    status.textContent = i18n('holidayNext').replace('{{day}}', i18n(HOLIDAY_NAMES[next.id])).replace('{{date}}', date)
  } else {
    status.textContent = ''
  }
}

const showBirthday = (birthday) => {
  setValue('#birthdayMonth', birthday ? birthday.month : '')
  const days = birthday ? DAYS_IN[birthday.month - 1] : 31
  for (const option of $$('#birthdayDay option')) option.hidden = Number(option.value) > days
  setValue('#birthdayDay', birthday ? birthday.day : 1)
}
// The birthday from its two lists: no month is no birthday, and a day the
// month doesn't have becomes its last.
const birthdayFrom = () => {
  const month = Number($('#birthdayMonth').value)
  if (!month) return null
  return { month, day: Math.min(Number($('#birthdayDay').value) || 1, DAYS_IN[month - 1]) }
}

// With seasons on, the game list shows just the games: the calendar picks
// their snowy and cherry blossom versions (app/hidden/seasons.js).
const showGameList = () => {
  const seasonal = settings.seasons !== 'off'
  for (const option of $$('#gameSelect option')) {
    const version = /-(snowy|rainy|cherry)$/.test(option.value)
    option.hidden = seasonal && version
    option.disabled = seasonal && version
  }
}

// Show the download buttons as busy until 'downloadDoneAll'.
const startDownload = (button) => {
  downloading = true
  const buttons = $$('.settings .download')
  for (const el of buttons) el.disabled = true
  for (const el of button ? [button] : buttons) el.textContent = i18n(el.getAttribute('data-i18n-alt'))
}

// Show a button's "done" text (data-i18n-alt) for a second.
// The tune editor's sliders, for screen readers: "note 3", and the note in
// words ("low G", "C", "rest") rather than its position on the slider.
const tuneSliderNames = (root = document) => {
  $$('.creator .inputs input', root).forEach((input, i) => {
    input.setAttribute('aria-label', `${i18n('note')} ${i + 1}`)
    noteText(input)
  })
}
const noteText = (input) => {
  const note = TUNES[input.value - 1]
  const words = { zZz: 'rest', '-': 'hold', '?': 'random' }
  let text
  if (words[note]) text = i18n(words[note])
  else if (note === 'G0') text = `${i18n('low')} G`
  else if (note.endsWith('2')) text = `${i18n('high')} ${note[0]}`
  else text = note[0]
  input.setAttribute('aria-valuetext', text)
}

const flash = (button) => {
  button.textContent = i18n(button.getAttribute('data-i18n-alt'))
  setTimeout(() => { button.textContent = i18n(button.getAttribute('data-i18n')) }, 1000)
}

// "from [hour] until [hour]", for the concerts and quiet hours. A screen
// reader hears each list with its setting's name: "K.K. concerts from".
const hourRangeHtml = (id, labelId) => {
  const options = Array.from({ length: 24 }, (_, h) => `<option value="${h}"></option>`).join('')
  return `<div class="hours">
              <label><span id="${id}From" data-i18n="from"></span> <select id="${id}Start" aria-labelledby="${labelId} ${id}From">${options}</select></label>
              <label><span id="${id}Until" data-i18n="until"></span> <select id="${id}End" aria-labelledby="${labelId} ${id}Until">${options}</select></label>
            </div>`
}

// Hours and days of the week in the window's language, and the week starting
// on the day it does there (Sunday in the US, Monday in much of Europe).
const localeOf = (lang) => lang === 'cn' ? 'zh-CN' : lang
const scheduleNames = (root, lang) => {
  const locale = localeOf(lang)
  const hourFormat = new Intl.DateTimeFormat(locale, { hour: 'numeric' })
  for (const option of $$('.schedule .hours option', root)) {
    option.textContent = hourFormat.format(new Date(2026, 0, 4, Number(option.value)))
  }
  const long = new Intl.DateTimeFormat(locale, { weekday: 'long' })
  const narrow = new Intl.DateTimeFormat(locale, { weekday: 'narrow' })
  // 2026-01-04 was a Sunday, so day d is the 4th + d.
  for (const day of $$('.concert-day', root)) {
    const date = new Date(2026, 0, 4 + Number(day.value))
    day.setAttribute('aria-label', long.format(date))
    day.nextElementSibling.textContent = narrow.format(date)
    day.parentElement.title = long.format(date)
  }
  let firstDay = 1
  try {
    const info = new Intl.Locale(locale).maximize()
    const week = info.getWeekInfo ? info.getWeekInfo() : info.weekInfo
    if (week) firstDay = week.firstDay % 7 // 1 Monday … 7 Sunday, as 0 Sunday … 6
  } catch (e) {}
  const days = $('.concert-schedule .days', root)
  if (days) {
    for (let i = 0; i < 7; i++) {
      const day = $(`.concert-day[value="${(firstDay + i) % 7}"]`, root)
      days.appendChild(day.parentElement)
    }
  }
}

// The sleep timer's lengths ("15 minutes", "1 hour", "1.5 hours") in the
// window's language, and when it will stop the music.
const SLEEP_MINUTES = [15, 30, 45, 60, 90, 120]
let sleep = { minutes: null, endsAt: null }
const sleepNames = (root, lang) => {
  const locale = localeOf(lang)
  const minutes = new Intl.NumberFormat(locale, { style: 'unit', unit: 'minute', unitDisplay: 'long' })
  const hours = new Intl.NumberFormat(locale, { style: 'unit', unit: 'hour', unitDisplay: 'long' })
  for (const option of $$('#sleepTimer option', root)) {
    const n = Number(option.value)
    if (n) option.textContent = n < 60 ? minutes.format(n) : hours.format(n / 60)
  }
}
// Live weather, for Seasons' "follow the weather" (src/main/weather.js):
// where it's from, and what it's doing there.
let weather = { place: null, condition: null, checkedAt: null }
let weatherMessage = null // a search's outcome, until the next change
const showWeather = () => {
  const block = $('.weather-place')
  if (!block || !i18n) return
  block.classList.toggle('hidden', settings.seasons !== 'live')
  const status = $('#weatherStatus')
  const place = settings.place
  let text
  if (weatherMessage) text = i18n(weatherMessage)
  else if (!place) text = i18n('search for your town')
  else if (weather.condition && weather.checkedAt) {
    const time = new Date(weather.checkedAt).toLocaleTimeString(localeOf(settings.lang), { hour: 'numeric', minute: '2-digit' })
    const now = { rain: 'raining', snow: 'snowing', dry: 'not raining' }[weather.condition]
    text = `${place.name}: ${i18n(now)} (${i18n('checked')} ${time})`
  } else text = `${place.name}: ${i18n('weather unavailable')}`
  status.textContent = text
  $('#weatherTown').placeholder = place ? place.name : ''
}

// Look for the town typed, and offer what's found to choose from.
let foundPlaces = []
const findTown = async () => {
  const name = $('#weatherTown').value.trim()
  const results = $('.weather-results')
  results.classList.add('hidden')
  if (name.length < 2) {
    weatherMessage = 'search for your town'
    return showWeather()
  }
  weatherMessage = 'searching'
  showWeather()
  const answer = await window.nook.findPlaces(name)
  foundPlaces = (answer && Array.isArray(answer.places)) ? answer.places : []
  if (!answer || answer.error) weatherMessage = 'weather unreachable'
  else if (!foundPlaces.length) weatherMessage = 'no places found'
  else weatherMessage = 'pick your town'
  const select = $('#weatherPlace')
  select.replaceChildren()
  if (foundPlaces.length) {
    const prompt = document.createElement('option')
    prompt.value = ''
    prompt.textContent = '…'
    select.append(prompt)
    foundPlaces.forEach((place, i) => {
      const option = document.createElement('option')
      option.value = String(i)
      option.textContent = place.name // text only: names come from outside
      select.append(option)
    })
    results.classList.remove('hidden')
    select.focus()
  }
  showWeather()
}

const choosePlace = async () => {
  const place = foundPlaces[Number($('#weatherPlace').value)]
  if (!place || $('#weatherPlace').value === '') return
  $('.weather-results').classList.add('hidden')
  $('#weatherTown').value = ''
  weatherMessage = null
  await setSetting('place', place)
  $('#weatherTown').focus()
}

// Music servers that aren't answering (src/main/health.js): a line under
// the music source while one is down, and a moment's notice when one goes
// down or comes back.
const SOURCE_NAMES = { nook: 'sourceNameNook', acmusicext: 'sourceNameAcmusicext' }
let sourcesDown = []
const capitalized = (text) => text.charAt(0).toUpperCase() + text.slice(1)
const sourceMessage = (id) => {
  const other = Object.keys(SOURCE_NAMES).find(s => s !== id && !sourcesDown.includes(s))
  const text = other
    ? i18n('sourceDown').replace('{{other}}', i18n(SOURCE_NAMES[other]))
    : i18n('sourceDownAlone')
  return capitalized(text.replace('{{source}}', i18n(SOURCE_NAMES[id])))
}
const showSources = () => {
  const status = $('#sourceStatus')
  if (!status || !i18n) return
  status.textContent = sourcesDown.filter(id => SOURCE_NAMES[id]).map(sourceMessage).join(' ')
}
const sourceChanged = (change) => {
  sourcesDown = Array.isArray(change.downSources) ? change.downSources : []
  showSources()
  if (!SOURCE_NAMES[change.id] || !rendered) return
  showErr(change.down ? sourceMessage(change.id) : capitalized(i18n('sourceBack').replace('{{source}}', i18n(SOURCE_NAMES[change.id]))))
}

const showSleep = () => {
  setValue('#sleepTimer', sleep.minutes || 0)
  const status = $('.sleep-status')
  if (!status || !i18n) return
  const time = sleep.endsAt && new Date(sleep.endsAt).toLocaleTimeString(localeOf(settings.lang), { hour: 'numeric', minute: '2-digit' })
  status.textContent = time ? `${i18n('stops at')} ${time}` : ''
}

// The fade lengths, written out in the window's language with its own
// numbers and plurals ("1.5 seconds", "1,5 secondes", "1.5秒").
const FADE_SECONDS = [0.5, 1, 1.5, 2, 3, 5]
const fadeLengthNames = (root, lang) => {
  const locale = lang === 'cn' ? 'zh-CN' : lang
  const format = new Intl.NumberFormat(locale, { style: 'unit', unit: 'second', unitDisplay: 'long' })
  for (const option of $$('#fadeSeconds option', root)) option.textContent = format.format(Number(option.value))
}

const changeLang = (lang, manual, arg) => {
  if (!translations[lang]) lang = 'en' // unknown or corrupted setting
  // So screen readers read it in its language's voice.
  document.documentElement.lang = localeOf(lang)
  i18n = key => {
    let t = translations[lang][key]
    if (!t) {
      console.error(`${lang} translation missing for "${key}"`)
      t = translations.en[key]
    }
    if (!t) {
      console.error(`translation missing for "${key}"`)
      t = key
    }

    Object.entries(replaceData).forEach(entry => {
      t = t.replaceAll(`{{${entry[0]}}}`, entry[1])
    })
    return t
  }

  let root
  if (manual) {
    root = document.body
  } else {
    root = document.createElement('div')
    root.innerHTML = template()
  }

  for (const el of $$('[data-i18n-title]', root)) setTitle(el, i18n(el.getAttribute('data-i18n-title')))
  // Names for controls that have no visible label of their own.
  for (const el of $$('[data-i18n-label]', root)) el.setAttribute('aria-label', i18n(el.getAttribute('data-i18n-label')))
  tuneSliderNames(root)
  fadeLengthNames(root, lang)
  scheduleNames(root, lang)
  birthdayNames(root, lang)
  languageNames(root)
  sleepNames(root, lang)
  // Translations are plain text, never markup.
  for (const el of $$('[data-i18n]', root)) el.textContent = i18n(el.getAttribute('data-i18n'))
  if (manual) {
    showSleep()
    showWeather()
    showHolidays()
    showSources()
  }

  let changelogHtml = ''
  Object.keys(changelog).forEach(e => {
    changelogHtml += `<p>${e}</p><ul><li>${changelog[e].join('</li><li>')}</li></ul>`
  })
  $('.changelog .log', root).innerHTML = changelogHtml

  // Names come from app/credits.json; escaped like any other text.
  let creditsHtml = ''
  Object.keys(credits).forEach(section => {
    if (section) creditsHtml += `<p>${escapeHtml(i18n(section))}</p>`
    const cls = section ? '' : ' class="footnote"'
    creditsHtml += `<ul${cls}><li>${credits[section].map(escapeHtml).join('</li><li>')}</li></ul>`
  })
  $('.credits .log', root).innerHTML = creditsHtml

  if (manual) {
    showUpdates()
    return
  }

  document.body.append(...root.childNodes)
  setTimeout(() => {
    exec()

    $('.container').classList.add('visible')
    showSettings(settings)
    showSleep()
    showWeather()
    showUpdates()

    if (arg.showChangelog) {
      // First run (of this version): offer to download all the music,
      // unless that was answered before. A new install gets a welcome
      // instead of what's new: it's all new.
      firstRun = !!arg.firstRun
      setHidden('.welcome', !firstRun)
      setHidden('.whats-new', firstRun)
      if (!musicOfferAnswered) setHidden('.music-offer', false)
      showPage('changelog', '#home')
    }
  }, 0)
}

// Show settings on their controls: all of them when the page is built, then
// each change, wherever it was made.
const showSettings = (changes) => {
  const has = (name) => Object.hasOwn(changes, name)
  if (has('soundVol')) setValue('#music', changes.soundVol)
  if (has('rainVol')) setValue('#rain', changes.rainVol)
  if (has('game')) setValue('#gameSelect', changes.game)
  for (const id of ['grandFather', 'gameRain', 'peacefulRain', 'fadePause', 'fadeMute', 'kkSaturday', 'holidays', 'openOnStartup', 'closeToBackground']) {
    if (has(id)) setChecked(`#${id}`, changes[id])
  }
  if (has('tuneEnabled')) setChecked('#townTune', changes.tuneEnabled)
  if (has('fadeSeconds')) setValue('#fadeSeconds', changes.fadeSeconds)
  if (has('seasons')) {
    setValue('#seasonsSelect', changes.seasons)
    showGameList()
  }
  if (has('hemisphere')) setValue('#hemisphereSelect', changes.hemisphere)
  if (has('seasons') || has('place')) showWeather()
  if (has('quietHours')) setChecked('#quietHours', changes.quietHours)
  if (has('quietRange')) {
    setValue('#quietStart', changes.quietRange.start)
    setValue('#quietEnd', changes.quietRange.end)
  }
  if (has('concert')) {
    for (const day of $$('.concert-day')) day.checked = changes.concert.days.includes(Number(day.value))
    setValue('#concertStart', changes.concert.start)
    setValue('#concertEnd', changes.concert.end)
  }
  if (has('holidayPlay')) setValue('#holidayPlay', changes.holidayPlay)
  if (has('birthday')) showBirthday(changes.birthday)
  if (['holidays', 'birthday', 'hemisphere'].some(has)) showHolidays()
  if (['fadePause', 'fadeMute', 'kkSaturday', 'tuneEnabled', 'quietHours', 'seasons', 'holidays', 'birthday'].some(has)) showDependent()
  if (has('closeToBackground')) updateCloseTitle()
  if (has('lang')) setValue('#langSelect', changes.lang)
  if (has('musicSource')) setValue('#sourceSelect', changes.musicSource)
  if (has('look')) showLook(changes.look)
  if (has('paused')) {
    paused = changes.paused
    pause(paused)
  }
  if (has('muted')) {
    muted = changes.muted
    mute(muted)
  }
  if (has('kkEnabled')) {
    for (const input of $$('.kk-customize input')) input.checked = changes.kkEnabled.includes(input.dataset.title)
  }
  if (has('tune')) {
    $$('.creator .inputs input').forEach((input, i) => {
      input.value = TUNES.indexOf(changes.tune[i]) + 1
      input.setAttribute('c', input.value)
      noteText(input)
    })
  }
}

const onSettings = (changes) => {
  const newLang = Object.hasOwn(changes, 'lang') && changes.lang !== settings.lang
  Object.assign(settings, changes)
  if (!rendered) return
  if (newLang) changeLang(settings.lang, true)
  showSettings(changes)
}

// Show a change at once, then send it to the main process, which saves it
// and tells both pages. If it refuses the change, show what it kept.
const setSetting = async (name, value) => {
  const changes = { [name]: value }
  // Only one alternative rain sound at a time (the main process does the same).
  if (name === 'gameRain' && value) changes.peacefulRain = false
  if (name === 'peacefulRain' && value) changes.gameRain = false
  onSettings(changes)
  const kept = await nook.setSetting(name, value)
  if (kept !== null && JSON.stringify(kept) !== JSON.stringify(settings[name])) onSettings({ [name]: kept })
  return kept
}

// Show the "update available" link and the settings checkbox to match.
const showUpdates = () => {
  if (!i18n) return
  setHidden('.update-setting', !updateState.supported)
  setChecked('#updateCheck', updateState.enabled)
  const version = updateState.available
  setHidden('.update-link', !version)
  const link = $('#getUpdate')
  if (link) link.title = version ? i18n('updateAvailableTitle').replace('{{version}}', version) : ''
}

// Show one page. The header shows Home on every page that leads back home,
// and Settings on home and on the two editors, which lead back to settings.
const showPage = (name, backButton) => {
  for (const page of $$('.page')) page.classList.add('hidden')
  $(`.${name}.page`).classList.remove('hidden')
  if (name === 'settings') showHolidays() // the day may have changed
  // The pages share one scrolling area: each opens at its top.
  const scroller = $('.main')
  if (scroller) scroller.scrollTop = 0
  $(backButton === '#home' ? '#settings' : '#home').classList.add('hidden')
  const back = $(backButton)
  back.classList.remove('hidden')
  back.focus()
}

// Changing a checkbox or list in settings saves it, then pauses the controls
// briefly.
const onSettingChange = (selector, name, valueOf = (el) => el.checked) => {
  on(selector, 'change', (e) => {
    setSetting(name, valueOf(e.currentTarget))
    setCooldown()
  })
}

const exec = () => {
  on('#close', 'click', () => nook.send('min'))
  on('#exit', 'click', () => nook.send('close'))
  on('.settings #quitApp', 'click', () => nook.send('quit'))

  on('#pause', 'click', () => {
    paused = !paused
    pause(paused)
    setSetting('paused', paused)
  })

  on('#mute', 'click', () => {
    muted = !muted
    mute(muted)
    setSetting('muted', muted)
  })

  on('.title #openGithub', 'click', () => nook.send('openProject'))
  on('.title #openGithub', 'keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return
    e.preventDefault()
    nook.send('openProject')
  })

  on('#credits', 'click', () => showPage('credits', '#home'))
  on('#changelog', 'click', () => showPage('changelog', '#home'))
  on('#settings', 'click', () => showPage('settings', '#home'))
  on('#home', 'click', () => showPage('home', '#settings'))
  on('#towntune_customize', 'click', () => showPage('tune-settings', '#settings'))
  on('#kkCustomize', 'click', () => showPage('kk-customize', '#settings'))
  // Back to settings from the K.K. playlist or the tune editor, by the back
  // button or Escape, to the button that opened the page.
  const backToSettings = (page) => {
    showPage('settings', '#home')
    $($('.back-btn', page).dataset.opener).focus()
  }
  on('.back-btn', 'click', (e) => backToSettings(e.currentTarget.closest('.page')))
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented) return
    const page = $('.kk-customize.page:not(.hidden), .tune-settings.page:not(.hidden)')
    if (page) { e.preventDefault(); backToSettings(page) }
  })

  on('#music', 'change', (e) => setSetting('soundVol', +e.currentTarget.value))
  on('#rain', 'change', (e) => setSetting('rainVol', +e.currentTarget.value))
  on('#gameSelect', 'change', (e) => setSetting('game', e.currentTarget.value))

  onSettingChange('.settings #grandFather', 'grandFather')
  onSettingChange('.settings #gameRain', 'gameRain')
  onSettingChange('.settings #peacefulRain', 'peacefulRain')
  onSettingChange('.settings #fadePause', 'fadePause')
  onSettingChange('.settings #fadeMute', 'fadeMute')
  onSettingChange('.settings #fadeSeconds', 'fadeSeconds', (el) => Number(el.value))
  onSettingChange('.settings #townTune', 'tuneEnabled')
  onSettingChange('.settings #closeToBackground', 'closeToBackground')
  onSettingChange('.settings #kkSaturday', 'kkSaturday')
  on('.settings #sleepTimer', 'change', async (e) => {
    sleep = await nook.setSleepTimer(Number(e.currentTarget.value)) || sleep
    showSleep()
  })
  onSettingChange('.settings #quietHours', 'quietHours')
  onSettingChange('.settings #quietStart', 'quietRange', (el) => ({ ...settings.quietRange, start: Number(el.value) }))
  onSettingChange('.settings #quietEnd', 'quietRange', (el) => ({ ...settings.quietRange, end: Number(el.value) }))
  onSettingChange('.settings #concertStart', 'concert', (el) => ({ ...settings.concert, start: Number(el.value) }))
  onSettingChange('.settings #concertEnd', 'concert', (el) => ({ ...settings.concert, end: Number(el.value) }))
  // Concerts need at least one day: unticking the last one is undone.
  for (const day of $$('.settings .concert-day')) {
    day.addEventListener('change', () => {
      const days = $$('.settings .concert-day').filter(d => d.checked).map(d => Number(d.value))
      if (!days.length) {
        day.checked = true
        return
      }
      setSetting('concert', { ...settings.concert, days })
    })
  }
  onSettingChange('.settings #openOnStartup', 'openOnStartup')
  onSettingChange('.settings #sourceSelect', 'musicSource', (el) => el.value)
  onSettingChange('.settings #seasonsSelect', 'seasons', (el) => el.value)
  onSettingChange('.settings #hemisphereSelect', 'hemisphere', (el) => el.value)
  onSettingChange('.settings #holidays', 'holidays')
  onSettingChange('.settings #holidayPlay', 'holidayPlay', (el) => el.value)
  onSettingChange('.settings #birthdayMonth', 'birthday', birthdayFrom)
  onSettingChange('.settings #birthdayDay', 'birthday', birthdayFrom)
  on('#findTown', 'click', findTown)
  on('#weatherTown', 'keydown', (e) => { if (e.key === 'Enter') findTown() })
  on('#weatherPlace', 'change', choosePlace)
  on('#weatherCredit', 'click', () => window.nook.send('ui:openWeatherCredit'))

  on('.settings #lookSelect', 'change', async (e) => {
    showLook(await setSetting('look', e.currentTarget.value))
  })

  on('.settings #langSelect', 'change', (e) => setSetting('lang', e.currentTarget.value))

  on('.settings #clearSettings', 'click', () => {
    if (confirm(`${i18n('Are you sure?')}\n\n${i18n('resetConfirm')}`)) nook.send('clearSettings')
  })

  for (const [id, kind] of [['downloadHourly', 'hourly'], ['downloadKK', 'kk'], ['downloadRain', 'rain']]) {
    on(`.settings #${id}`, 'click', (e) => {
      startDownload(e.currentTarget)
      nook.send('library:download', kind)
      setCooldown()
    })
  }

  on('.settings #updateCheck', 'change', async (e) => {
    updateState = await nook.setUpdateCheck(e.currentTarget.checked)
    showUpdates()
  })

  on('#getUpdate', 'click', () => nook.send('ui:openUpdate'))

  // A report for a bug report, on the clipboard; the button says "copied!".
  on('.settings #copyDiagnostics', 'click', async (e) => {
    const button = e.currentTarget
    if (await nook.copyDiagnostics()) flash(button)
  })

  const answerMusicOffer = async (answer) => {
    for (const button of $$('.music-offer button')) button.disabled = true
    if (answer === 'all') startDownload()
    await nook.answerMusicOffer(answer)
    musicOfferAnswered = true
    setHidden('.music-offer', true)
    // On a new install, the welcome has nothing more to say.
    if (firstRun) return showPage('home', '#settings')
    $('#home').focus()
  }
  on('#offerDownloadAll', 'click', () => answerMusicOffer('all'))
  on('#offerNotNow', 'click', () => answerMusicOffer('later'))

  const kkInputs = () => $$('.kk-customize input')
  const kkLabels = () => $$('.kk-customize label')
  const isRadio = (label) => label.textContent.includes('Radio')

  on('.kk-customize #save_kk', 'click', (e) => {
    setSetting('kkEnabled', kkInputs().filter(input => input.checked).map(input => input.dataset.title))
    flash(e.currentTarget)
  })
  on('.kk-customize #check_kk', 'click', () => { for (const input of kkInputs()) input.checked = true })
  on('.kk-customize #uncheck_kk', 'click', () => { for (const input of kkInputs()) input.checked = false })
  on('.kk-customize #live_kk', 'click', () => { for (const label of kkLabels()) $('input', label).checked = !isRadio(label) })
  on('.kk-customize #radio_kk', 'click', () => { for (const label of kkLabels()) $('input', label).checked = isRadio(label) })

  const tuneSliders = () => $$('.tune-settings input[type="range"]')

  on('.tune-settings input[type="range"]', 'wheel', (e) => {
    e.preventDefault()
    e.stopPropagation()
    if (e.deltaY < 0) {
      e.currentTarget.valueAsNumber += 1
    } else {
      e.currentTarget.value -= 1
    }
    e.currentTarget.dispatchEvent(new CustomEvent('input'))
  }, { passive: false })

  on('.tune-settings input[type="range"]', 'click', (e) => {
    e.currentTarget.dispatchEvent(new CustomEvent('input'))
  })

  on('.tune-settings input[type="range"]', 'input', (e) => {
    const slider = e.currentTarget
    nook.send('player:preview', ['playNote', slider.value])
    slider.setAttribute('c', slider.value)
    noteText(slider)
  })

  // Sharing a tune as a code (js/tunecode.js): the field shows the code for
  // the notes as they are; pasting one in and choosing "use code" sets the
  // notes, to play and save as usual.
  const tuneCodeError = (key) => { $('#tuneCodeError').textContent = key ? i18n(key) : '' }
  const showTuneCode = () => {
    $('#tuneCode').value = NookTuneCode.encode(tuneSliders().map(slider => TUNES[slider.value - 1])) || ''
    tuneCodeError(null)
  }
  for (const slider of tuneSliders()) slider.addEventListener('input', showTuneCode)
  on('#towntune_customize', 'click', showTuneCode)
  const useTuneCode = (button) => {
    const tune = NookTuneCode.decode($('#tuneCode').value)
    if (!tune) return tuneCodeError('not a tune code')
    tuneSliders().forEach((slider, i) => {
      slider.value = TUNES.indexOf(tune[i]) + 1
      slider.setAttribute('c', slider.value)
      noteText(slider)
    })
    showTuneCode()
    if (button) flash(button)
  }
  on('#use_tune', 'click', (e) => useTuneCode(e.currentTarget))
  on('#tuneCode', 'keydown', (e) => {
    if (e.key === 'Enter') useTuneCode($('#use_tune'))
  })
  on('#tuneCode', 'input', () => tuneCodeError(null))
  on('#copy_tune', 'click', (e) => {
    showTuneCode()
    nook.send('ui:copyTuneCode', $('#tuneCode').value)
    flash(e.currentTarget)
  })

  on('#save_tune', 'click', (e) => {
    setSetting('tune', tuneSliders().map(slider => TUNES[slider.value - 1]))
    flash(e.currentTarget)
  })

  on('#play_tune', 'click', () => {
    clearInterval(blinkers)
    const tune = tuneSliders().map(slider => slider.value)
    nook.send('player:preview', ['playTune', tune])
    const labels = $$('.tune-settings label')
    let i = 1
    labels[0].classList.add('blink')
    blinkers = setInterval(() => {
      for (const label of labels) label.classList.remove('blink')
      if (i === tune.length) clearInterval(blinkers)
      else labels[i].classList.add('blink')
      i++
    }, 350)
  })
}

const showErr = (err) => {
  const box = $('.error')
  $('div', box).textContent = err
  box.classList.add('show-error')
  setTimeout(() => box.classList.remove('show-error'), 4000)
}

// The thin download progress line across the top of the window. Grows to the
// given percentage; at 100 it fades out and is ready to start again from 0.
const progressBar = (target) => {
  const track = document.createElement('div')
  track.className = 'progress'
  track.setAttribute('aria-hidden', 'true')
  const bar = document.createElement('div')
  bar.className = 'progress-bar'
  track.appendChild(bar)
  target.insertBefore(track, target.firstChild)
  let doneTimer = null
  return {
    go (percent) {
      if (!(percent >= 0)) return
      clearTimeout(doneTimer)
      bar.classList.remove('done')
      bar.style.width = `${Math.min(percent, 100)}%`
      if (percent >= 100) {
        doneTimer = setTimeout(() => {
          bar.classList.add('done') // fade out, then snap back to empty
          doneTimer = setTimeout(() => {
            bar.classList.add('reset')
            bar.style.width = '0%'
            bar.getBoundingClientRect() // apply the width with transitions off
            bar.classList.remove('reset', 'done')
          }, 300)
        }, 300)
      }
    }
  }
}

// The page's look: "cafe" (shown as The Perch), "night" (Night Owl) or
// "classic"; main.css styles from data-look. The setting may also be
// "system": The Perch while the desktop is in light mode, Night Owl in dark
// mode, switching when it does. The main process says which mode it's in
// (Electron's nativeTheme), at the start and with a darkMode message.
const LOOKS = ['system', 'cafe', 'night', 'classic']
let darkMode = false
let lookSetting = 'system'
const showLook = (value) => {
  lookSetting = LOOKS.includes(value) ? value : 'system'
  const look = lookSetting !== 'system' ? lookSetting : darkMode ? 'night' : 'cafe'
  document.documentElement.dataset.look = look
  setValue('#lookSelect', lookSetting)
}

// Show focus rings while the user navigates by keyboard, and hide them again
// once they use the mouse or touch.
const NAV_KEYS = new Set(['Tab', 'Enter', ' ', 'Escape', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'])
document.addEventListener('keydown', (e) => {
  if (NAV_KEYS.has(e.key)) document.documentElement.classList.add('keyboard')
}, true)
document.addEventListener('pointerdown', () => {
  document.documentElement.classList.remove('keyboard')
}, true)

const onMessage = (arg) => {
  if (arg[0] === 'bar') {
    if (progress) progress.go(+arg[1])
  } else if (arg[0] === 'weather') {
    if (arg[1] && typeof arg[1] === 'object') weather = arg[1]
    showWeather()
  } else if (arg[0] === 'sleepTimer') {
    sleep = arg[1] || sleep
    showSleep()
  } else if (arg[0] === 'darkMode') {
    darkMode = !!arg[1]
    showLook(lookSetting)
  } else if (arg[0] === 'updates') {
    updateState = arg[1] || updateState
    showUpdates() // or once the page is built
  } else if (arg[0] === 'sources') {
    sourceChanged(arg[1] || {}) // the notice waits for the page
  } else if (!rendered) {
    // Nothing else can be shown until the page exists.
  } else if (arg[0] === 'error') {
    if (arg[1] === 'failedToDownload') {
      progress.go(100)
    }
    showErr(i18n(arg[1]))
  } else if (arg[0] === 'libraryCounts') {
    replaceData.downloadedFiles = arg[1].downloadedFiles
    replaceData.downloadedKKFiles = arg[1].downloadedKKFiles
    replaceData.downloadedRainFiles = arg[1].downloadedRainFiles
  } else if (arg[0] === 'downloadDoneAll') {
    downloading = false
    for (const el of $$('.settings .download')) {
      el.disabled = false
      el.textContent = i18n(el.getAttribute('data-i18n'))
    }
  } else if (arg[0] === 'updateGame') {
    setValue('#gameSelect', arg[1])
  } else if (arg[0] === 'trayAvailable') {
    trayAvailable = !!arg[1]
    updateCloseTitle()
  }
}

// The script runs once the page has loaded (it's deferred).
const start = async () => {
  const data = await nook.init()
  translations = data.translations
  changelog = data.changelog
  credits = data.credits
  kkSongs = data.kkSongs
  languages = data.languages
  trayAvailable = data.trayAvailable
  musicOfferAnswered = !!data.musicOfferAnswered
  if (data.updates) updateState = data.updates
  if (Array.isArray(data.sourcesDown)) sourcesDown = data.sourcesDown
  settings = data.settings
  darkMode = !!data.darkMode
  if (data.sleep) sleep = data.sleep
  if (data.weather) weather = data.weather
  showLook(settings.look)
  nook.onMessage(onMessage)
  nook.onSettings(onSettings)

  Object.assign(replaceData, data.counts)
  rendered = true
  changeLang(settings.lang, false, { showChangelog: data.showChangelog, firstRun: data.firstRun })
  progress = progressBar($('.header'))
}

start()
