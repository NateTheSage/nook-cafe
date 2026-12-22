'use strict'

// Main window UI. Runs sandboxed with no Node.js access; everything outside
// this page goes through the global `nook` (src/preload/ui.js).

const $ = window.jQuery
const CustomEvent = window.CustomEvent
const confirm = window.confirm
let i18n
let blinkers
let paused = false

// Loaded from the main process at startup (see nook.init()).
let translations = {}
let changelog = {}
let credits = {}
let kkSongs = []
let trayAvailable = false
// The settings, from the main process (src/main/preferences.js).
let settings = {}
let rendered = false
let musicOfferAnswered = true
let downloading = false // a "download all" is running
// Update notices (src/main/updates.js): { supported, enabled, available }.
let updateState = { supported: false, enabled: false, available: null }

const escapeHtml = (text) => String(text)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;')

const kkHtml = () => {
  let res = ''
  kkSongs.forEach(song => {
    const safe = escapeHtml(song)
    res += `<label><input type="checkbox" class="kkSong" data-title="${safe}" />${safe}</label>`
  })

  return res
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

    $(`[data-i18n*="${prop}"]`).each((_, e) => {
      $(e).text(i18n($(e).attr('data-i18n')).replace(prop, value))
    })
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
const minimizeString = () => '<button id="close" data-i18n-title="Minimize"></button>'

const closeTitle = () => {
  if (!settings.closeToBackground) return 'Exit Nook'
  return trayAvailable ? 'Minimize to tray' : 'closeKeepsPlaying'
}
const updateCloseTitle = () => {
  $('#exit').attr('data-i18n-title', closeTitle()).attr('title', i18n(closeTitle()))
}

const template = () => `
<div class="container overlay">
  <div class="error"><div></div></div>
  <div class="header">
      <span class="title"><span id="openGithub" role="link" data-i18n-title="Project page">nook<span class="brand-sub">café</span></span> |
          <button id="settings" data-i18n-title="Settings" role="link"></button>
          <button id="home" class="hidden" data-i18n-title="Home" role="link"></button>
          <button id="pause" data-i18n-title="Pause" data-i18n-title-alt="Play"></button>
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
              <select id="gameSelect">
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
          <div class="towntune-setting">
            <label>
                <input id="townTune" type="checkbox"/>
                <span data-i18n="Enable town tune"></span>
            </label>
          </div>
          <label class="kk-label">
            <input id="kkSaturday" type="checkbox"/>
            <span data-i18n="Play K.K. music on Saturday nights"></span>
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
          <div class="btnContainer">
            <button id="kkCustomize" data-i18n="customize k.k. playlist"></button>
            <button class="towntune-custom" id="towntune_customize" data-i18n="customize town tune"></button>
          </div>
          <label class="lang-label">
            <p data-i18n="look"></p>
              <select id="lookSelect">
                <option value="cafe" data-i18n="lookCafe"></option>
                <option value="classic" data-i18n="lookClassic"></option>
              </select>
          </label>
          <label class="lang-label">
            <p data-i18n="language"></p>
              <select id="langSelect">
                <option value="en">
                    English (US)
                </option>
                <option value="es">
                    Spanish/Español (ES)
                </option>
                <option value="de">
                    German/Deutsch (DE)
                </option>
                <option value="it">
                    Italian/Italiano (IT)
                </option>
                <option value="fr">
                    French/Français (FR)
                </option>
                <option value="cn">
                    Chinese/中文 (CN)
                </option>
              </select>
          </label>
          <label class="lang-label">
            <p data-i18n="music source"></p>
              <select id="sourceSelect">
                <option value="nook" data-i18n="sourceNook"></option>
                <option value="acmusicext" data-i18n="sourceAcmusicext"></option>
              </select>
          </label>
          <p class="library" data-i18n="music library" role="heading" aria-level="2"></p>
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
      </div>
      <div class="kk-customize page hidden">
          <p data-i18n="k.k. playlist" role="heading" aria-level="1"></p>
          <div class="kk-btn btnContainer">
            <button id="save_kk" data-i18n="save" data-i18n-alt="saved!"></button>
            <button id="check_kk" data-i18n="check all"></button>
            <button id="uncheck_kk" data-i18n="uncheck all"></button>
            <button id="radio_kk" data-i18n="radio only"></button>
            <button id="live_kk" data-i18n="live only"></button>
          </div>
          <div class="playlist">
            ${kkHtml()}
          </div>
      </div>
      <div class="tune-settings page hidden">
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
            <button id="play_tune" data-i18n="play" data-i18n-alt="playing..."></button>
          </div>
      </div>
      <div class="credits page hidden">
          <p data-i18n="credits" role="heading" aria-level="1"></p>
          <div class="log"></div>
      </div>
      <div class="changelog page hidden">
          <section class="music-offer hidden" aria-labelledby="musicOfferTitle">
              <p id="musicOfferTitle" data-i18n="musicOfferTitle" role="heading" aria-level="2"></p>
              <p data-i18n="musicOfferText"></p>
              <div class="btnContainer">
                  <button id="offerDownloadAll" data-i18n="download all music"></button>
                  <button id="offerNotNow" data-i18n="not now"></button>
              </div>
              <p class="music-offer-note" data-i18n="musicOfferLater"></p>
          </section>
          <p data-i18n="changelog" role="heading" aria-level="1"></p>
          <div class="log"></div>
      </div>
  </div>
</div>
`

const pause = (state) => {
  const btn = $('#pause')
  if (!state) {
    btn.removeClass('paused')
    btn.text('')
    btn.attr('title', i18n(btn.attr('data-i18n-title')))
  } else {
    btn.addClass('paused')
    btn.text('')
    btn.attr('title', i18n(btn.attr('data-i18n-title-alt')))
  }
}

const setCooldown = () => {
  $('.settings').find('input, button, select').attr('disabled', true)
  setTimeout(() => {
    // The download buttons stay off until a running download finishes.
    $('.settings').find('input, button, select').filter((i, e) => !(downloading && $(e).hasClass('download'))).removeAttr('disabled')
  }, 300)
}

// Show the download buttons as busy until 'downloadDoneAll'.
const startDownload = (button) => {
  downloading = true
  $('.settings .download').attr('disabled', 'true')
  const buttons = button ? $(button) : $('.settings .download')
  buttons.each((i, e) => $(e).text(i18n($(e).attr('data-i18n-alt'))))
}

const changeLang = (lang, manual, arg) => {
  if (!translations[lang]) lang = 'en' // unknown or corrupted setting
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

  let obj
  if (manual) obj = $('body')
  else obj = $(template())

  obj.find('[data-i18n-title]').each((i, e) => {
    $(e).attr('title', i18n($(e).attr('data-i18n-title')))
  })
  obj.find('[data-i18n]').each((i, e) => {
    $(e).html(i18n($(e).attr('data-i18n')))
  })

  let changelogHtml = ''
  Object.keys(changelog).forEach(e => {
    changelogHtml += `<p>${e}</p><ul><li>${changelog[e].join('</li><li>')}</li></ul>`
  })
  obj.find('.changelog .log').html(changelogHtml)

  // Names come from app/credits.json; escaped like any other text.
  let creditsHtml = ''
  Object.keys(credits).forEach(section => {
    if (section) creditsHtml += `<p>${escapeHtml(i18n(section))}</p>`
    const cls = section ? '' : ' class="footnote"'
    creditsHtml += `<ul${cls}><li>${credits[section].map(escapeHtml).join('</li><li>')}</li></ul>`
  })
  obj.find('.credits .log').html(creditsHtml)
  if (manual) showUpdates()

  if (!manual) $('body').append(obj)

  if (!manual) {
    setTimeout(() => {
      exec()

      $('.container').addClass('visible')
      showSettings(settings)
      showUpdates()

      if (arg.showChangelog) {
        // First run (of this version): offer to download all the music,
        // unless that was answered before.
        if (!musicOfferAnswered) $('.music-offer').removeClass('hidden')
        showChangelog()
      }
    }, 0)
  }
}

// Show settings on their controls: all of them when the page is built, then
// each change, wherever it was made.
const showSettings = (changes) => {
  const has = (name) => Object.hasOwn(changes, name)
  if (has('soundVol')) $('#music').val(changes.soundVol)
  if (has('rainVol')) $('#rain').val(changes.rainVol)
  if (has('game')) $('#gameSelect').val(changes.game)
  for (const id of ['grandFather', 'gameRain', 'peacefulRain', 'kkSaturday', 'openOnStartup', 'closeToBackground']) {
    if (has(id)) $(`#${id}`).prop('checked', changes[id])
  }
  if (has('tuneEnabled')) $('#townTune').prop('checked', changes.tuneEnabled)
  if (has('closeToBackground')) updateCloseTitle()
  if (has('lang')) $('#langSelect').val(changes.lang)
  if (has('musicSource')) $('#sourceSelect').val(changes.musicSource)
  if (has('look')) showLook(changes.look)
  if (has('paused')) {
    paused = changes.paused
    pause(paused)
  }
  if (has('kkEnabled')) {
    $('.kk-customize input').each((i, e) => {
      $(e).prop('checked', changes.kkEnabled.includes($(e).attr('data-title')))
    })
  }
  if (has('tune')) {
    $('.creator .inputs label').each((i, e) => {
      const input = $(e).find('input')
      input.val(TUNES.indexOf(changes.tune[i]) + 1)
      input.attr('c', input.val())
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
  $('.update-setting').toggleClass('hidden', !updateState.supported)
  $('#updateCheck').prop('checked', !!updateState.enabled)
  const version = updateState.available
  $('.update-link').toggleClass('hidden', !version)
  $('#getUpdate').attr('title', version ? i18n('updateAvailableTitle').replace('{{version}}', version) : '')
}

const showChangelog = () => {
  $('#changelog').click()
}

const exec = () => {
  $('#close').on('click', () => {
    nook.send('min')
  })

  $('#exit').on('click', () => {
    nook.send('close')
  })

  $('.settings #quitApp').on('click', () => {
    nook.send('quit')
  })

  $('#pause').on('click', () => {
    paused = !paused
    pause(paused)
    setSetting('paused', paused)
  })

  $('.title #openGithub').on('click', (e) => {
    nook.send('openProject')
  })

  $('#credits').on('click', () => {
    $('.page').addClass('hidden')
    $('.credits.page').removeClass('hidden')
    $('#settings').addClass('hidden')
    $('#home').removeClass('hidden').focus()
  })

  $('#changelog').on('click', () => {
    $('.page').addClass('hidden')
    $('.changelog.page').removeClass('hidden')

    $('#settings').addClass('hidden')
    $('#home').removeClass('hidden').focus()
  })

  $('#towntune_customize').on('click', () => {
    $('.page').addClass('hidden')
    $('.tune-settings.page').removeClass('hidden')

    $('#home').addClass('hidden')
    $('#settings').removeClass('hidden').focus()
  })

  $('#kkCustomize').on('click', () => {
    $('.page').addClass('hidden')
    $('.kk-customize.page').removeClass('hidden')

    $('#home').addClass('hidden')
    $('#settings').removeClass('hidden').focus()
  })

  $('#music').on('change', (e) => {
    setSetting('soundVol', +e.target.value)
  })

  $('#rain').on('change', (e) => {
    setSetting('rainVol', +e.target.value)
  })

  $('#gameSelect').on('change', (e) => {
    setSetting('game', e.target.value)
  })

  $('#settings').on('click', () => {
    $('.page').addClass('hidden')
    $('.settings.page').removeClass('hidden')

    $('#settings').addClass('hidden')
    $('#home').removeClass('hidden').focus()
  })

  $('#home').on('click', () => {
    $('.page').addClass('hidden')
    $('.home.page').removeClass('hidden')

    $('#home').addClass('hidden')
    $('#settings').removeClass('hidden').focus()
  })

  $('.settings #grandFather').on('change', (e) => {
    setSetting('grandFather', e.target.checked)
    setCooldown()
  })

  $('.settings #gameRain').on('change', (e) => {
    setSetting('gameRain', e.target.checked)
    setCooldown()
  })

  $('.settings #peacefulRain').on('change', (e) => {
    setSetting('peacefulRain', e.target.checked)
    setCooldown()
  })

  $('.settings #townTune').on('change', (e) => {
    setSetting('tuneEnabled', e.target.checked)
    setCooldown()
  })

  $('.settings #closeToBackground').on('change', (e) => {
    setSetting('closeToBackground', e.target.checked)
    setCooldown()
  })

  $('.settings #kkSaturday').on('change', (e) => {
    setSetting('kkSaturday', e.target.checked)
    setCooldown()
  })

  $('.settings #openOnStartup').on('change', (e) => {
    setSetting('openOnStartup', e.target.checked)
    setCooldown()
  })

  $('.settings #sourceSelect').on('change', (e) => {
    setSetting('musicSource', e.target.value)
    setCooldown()
  })

  $('.settings #lookSelect').on('change', async (e) => {
    showLook(await setSetting('look', e.target.value))
  })

  $('.settings #langSelect').on('change', (e) => {
    setSetting('lang', e.target.value)
  })

  $('.settings #clearSettings').on('click', async (e) => {
    const r = confirm(`${i18n('Are you sure?')}\n\n${i18n('resetConfirm')}`)
    if (r) nook.send('clearSettings')
  })

  $('.settings #downloadHourly').on('click', async (e) => {
    startDownload(e.currentTarget)
    nook.send('library:download', 'hourly')
    setCooldown()
  })

  $('.settings #downloadKK').on('click', async (e) => {
    startDownload(e.currentTarget)
    nook.send('library:download', 'kk')
    setCooldown()
  })

  $('.settings #downloadRain').on('click', async (e) => {
    startDownload(e.currentTarget)
    nook.send('library:download', 'rain')
    setCooldown()
  })

  $('.settings #updateCheck').on('change', async (e) => {
    updateState = await nook.setUpdateCheck(e.target.checked)
    showUpdates()
  })

  $('#getUpdate').on('click', () => nook.send('ui:openUpdate'))

  const answerMusicOffer = async (answer) => {
    $('.music-offer button').attr('disabled', 'true')
    if (answer === 'all') startDownload()
    await nook.answerMusicOffer(answer)
    musicOfferAnswered = true
    $('.music-offer').addClass('hidden')
    $('#home').focus()
  }
  $('#offerDownloadAll').on('click', () => answerMusicOffer('all'))
  $('#offerNotNow').on('click', () => answerMusicOffer('later'))

  $('.kk-customize #save_kk').on('click', (e) => {
    const list = []
    $('.kk-customize input').each((i, e) => {
      if ($(e).prop('checked') === true) {
        list.push($(e).attr('data-title'))
      }
    })

    setSetting('kkEnabled', list)

    $(e.currentTarget).text(i18n($(e.currentTarget).attr('data-i18n-alt')))
    setTimeout(() => {
      $(e.currentTarget).text(i18n($(e.currentTarget).attr('data-i18n')))
    }, 1000)
  })

  $('.kk-customize #check_kk').on('click', () => {
    $('.kk-customize input').prop('checked', true)
  })

  $('.kk-customize #uncheck_kk').on('click', () => {
    $('.kk-customize input').prop('checked', false)
  })

  $('.kk-customize #live_kk').on('click', () => {
    $('.kk-customize label').not(':contains(Radio)').find('input').prop('checked', true)
    $('.kk-customize label').filter(':contains(Radio)').find('input').prop('checked', false)
  })

  $('.kk-customize #radio_kk').on('click', () => {
    $('.kk-customize label').filter(':contains(Radio)').find('input').prop('checked', true)
    $('.kk-customize label').not(':contains(Radio)').find('input').prop('checked', false)
  })

  $('.tune-settings input[type="range"]').on('wheel', e => {
    e.preventDefault()
    e.stopPropagation()
    if (e.originalEvent.deltaY < 0) {
      e.currentTarget.valueAsNumber += 1
    } else {
      e.currentTarget.value -= 1
    }
    e.currentTarget.dispatchEvent(new CustomEvent('input'))
  })

  $('.tune-settings input[type="range"]').on('click', e => {
    e.currentTarget.dispatchEvent(new CustomEvent('input'))
  })

  $('.tune-settings input[type="range"]').on('input', e => {
    const el = $(e.currentTarget)
    nook.send('player:preview', ['playNote', el.val()])
    el.attr('c', el.val())
  })

  $('#save_tune').on('click', () => {
    const saveTune = $('#save_tune')
    const tune = []
    $('.tune-settings input[type="range"]').each((i, e) => {
      tune.push(TUNES[$(e).val() - 1])
    })
    setSetting('tune', tune)
    saveTune.text(i18n(saveTune.attr('data-i18n-alt')))
    setTimeout(() => {
      saveTune.text(i18n(saveTune.attr('data-i18n')))
    }, 1000)
  })

  $('#play_tune').on('click', () => {
    clearInterval(blinkers)
    const tune = []
    $('.tune-settings input[type="range"]').each((i, e) => {
      tune.push($(e).val())
    })
    nook.send('player:preview', ['playTune', tune])
    let i = 1
    $('.tune-settings label').eq(0).addClass('blink')
    blinkers = setInterval(() => {
      if (i === tune.length) {
        $('.tune-settings label').removeClass('blink')
        clearInterval(blinkers)
      } else {
        // Add some class
        $('.tune-settings label').removeClass('blink').eq(i).addClass('blink')
      }
      i++
    }, 350)
  })
}

const showErr = (err) => {
  $('.error div').text(err).parent().addClass('show-error')
  setTimeout(() => {
    $('.error').removeClass('show-error')
  }, 4000)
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

// The page's look: "cafe" (shown as The Perch) or "classic"; main.css styles
// from data-look. The setting keeps the value "cafe".
let look = 'cafe'
const showLook = (value) => {
  look = value === 'classic' ? 'classic' : 'cafe'
  document.documentElement.dataset.look = look
  $('#lookSelect').val(look)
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
  } else if (arg[0] === 'updates') {
    updateState = arg[1] || updateState
    showUpdates() // or once the page is built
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
    $('.settings .download').removeAttr('disabled')
    $('.settings .download').each((i, e) => $(e).text(i18n($(e).attr('data-i18n'))))
  } else if (arg[0] === 'updateGame') {
    $('#gameSelect').val(arg[1])
  } else if (arg[0] === 'trayAvailable') {
    trayAvailable = !!arg[1]
    updateCloseTitle()
  }
}

$(document).ready(async () => {
  const data = await nook.init()
  translations = data.translations
  changelog = data.changelog
  credits = data.credits
  kkSongs = data.kkSongs
  trayAvailable = data.trayAvailable
  musicOfferAnswered = !!data.musicOfferAnswered
  if (data.updates) updateState = data.updates
  settings = data.settings
  showLook(settings.look)
  nook.onMessage(onMessage)
  nook.onSettings(onSettings)

  Object.assign(replaceData, data.counts)
  rendered = true
  changeLang(settings.lang, false, { showChangelog: data.showChangelog })
  progress = progressBar($('.header')[0])
})
