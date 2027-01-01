'use strict'

// Hidden audio player. Runs sandboxed with no Node.js access: audio files,
// downloads and settings all go through the global `nook` (src/preload/player.js).

const { chimeKit, beepVoice } = window.NookNotes // app/hidden/notes.js
// The desktop's media controls and media keys (app/hidden/media.js).
const media = window.NookMedia.createMediaControls({
  mediaSession: navigator.mediaSession,
  Audio: window.Audio,
  MediaMetadata: window.MediaMetadata,
  // Next and previous skip K.K. songs here; play and pause go to the main
  // process, like the pause button.
  onCommand: (command) => command === 'next' || command === 'previous' ? skipSong(command) : nook.send('media', command)
})
const NookLoudness = window.NookLoudness // app/hidden/loudness.js
const NookSchedule = window.NookSchedule // app/hidden/schedule.js
const NookSeasons = window.NookSeasons // app/hidden/seasons.js
const NookHolidays = window.NookHolidays // app/hidden/holidays.js

// Each note's slice of chime.ogg, in seconds.
const CHIME_SPRITES = {
  G0: [0, 4],
  A1: [4, 8],
  B1: [8, 12],
  C1: [12, 16],
  D1: [16, 20],
  E1: [20, 24],
  F1: [24, 28],
  G1: [28, 32],
  A2: [32, 36],
  B2: [36, 40],
  C2: [40, 44],
  D2: [44, 48],
  E2: [48, 52]
}
const CHIME_STEP = 0.9 // seconds between the town tune's notes
// The quietest the chime gets, as a share of the music volume.
const CHIME_MIN_LEVEL = 0.05
const AudioContext = window.AudioContext

let kkSongs = []
// The game chosen in the window; K.K.'s concerts play over it for a while.
let savedGame
let audioContext
let chime
let chimeBuffer = null
// The chime's volume as a share of the music volume, set before each tune so
// it sounds about as loud as the music around it (see balanceChime).
let chimeLevel = 1
let musicLoudness = null // LUFS of the hourly or K.K. track last loaded, as evened out
let beep
let sound
let soundVol
let soundSources = []
let soundGain
let rain
let rainVol
let rainSources = []
let rainGain
let game
let grandFather = false
let hour
let chimeInt
let tune
let tuneEnabled
let beepTimeout
let paused = false
let muted = false
let master // every sound goes through it; at 0 while muted
// Optional slow fades (settings): the whole output fades out and in when
// pausing and playing, or muting and unmuting.
let fadePause = false
let fadeMute = false
let fadeInOnStart = false // playing again: fade in once the first sound starts
let sleepFade = 0 // the sleep timer ended: fade the next pause over this many seconds
let pauseFading = false // fading out to pause
let pauseCount = 0 // which pause or play is the latest
let fadeSeconds = 1.5 // the fade length, chosen in settings
let gameRain
let peacefulRain
let kkEnabled
let kkSaturday // K.K.'s concerts on (the setting's first name)
let concert // when: { days, start, end }
let concertOn = false // whether this hour is in a concert, as last checked
let quietHours
let seasons = 'off' // "date": each game's version follows the calendar
let hemisphere = 'north'
let weather = null // live weather's "rain", "snow" or "dry"; null without it
let playingGame = null // the hourly game (version) last started
let holidays = false // holiday mode
let holidayPlay = 'hourly' // when the day's song plays (app/hidden/holidays.js)
let birthday = null
let holidayDone = null // which day's song last played, and when: "day date hour", or "day date" for the evening
let playingHoliday = null // the day whose song is playing (its id), or null
let quietRange

const tunes = [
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
  'E2'
]
const tunesBeepMap = [
  'G4',
  'A4',
  'B4',
  'C5',
  'D5',
  'E5',
  'F5',
  'G5',
  'A5',
  'B5',
  'C6',
  'D6',
  'E6'
]
const games = [
  'population-growing', 'population-growing-snowy', 'population-growing-cherry', 'population-growing-rainy', 'wild-world', 'wild-world-rainy', 'wild-world-snowy', 'new-leaf', 'new-leaf-rainy', 'new-leaf-snowy', 'new-horizons', 'new-horizons-rainy', 'new-horizons-snowy', 'pocket-camp'
]

// One shared AudioContext (previously a new one leaked on every track).
const getContext = () => {
  if (!audioContext) audioContext = new AudioContext()
  return audioContext
}

// Where every sound goes. Mute turns this down, so the music keeps its place
// and its fades and the chime's balance are untouched.
const output = () => {
  const context = getContext()
  if (!master) {
    master = context.createGain()
    master.gain.value = muted ? 0 : 1
    master.connect(context.destination)
  }
  return master
}

// Move the output's volume to a value, over seconds (0: at once). Starts
// from wherever it is, even mid-fade. Resolves when it gets there.
const rampOutput = (value, seconds = 0) => {
  const gain = output().gain
  const now = getContext().currentTime
  if (gain.cancelAndHoldAtTime) gain.cancelAndHoldAtTime(now)
  else { gain.cancelScheduledValues(now); gain.setValueAtTime(gain.value, now) }
  if (seconds > 0) gain.linearRampToValueAtTime(value, now + seconds)
  else gain.setValueAtTime(value, now)
  return new Promise(resolve => setTimeout(resolve, seconds * 1000))
}
const outputLevel = () => muted ? 0 : 1

const setMuted = (value, { fade = false } = {}) => {
  muted = value
  // While pausing or starting again, that fade sets the level when it ends.
  if (!master || pauseFading || fadeInOnStart) return
  rampOutput(outputLevel(), fade ? fadeSeconds : 0)
}

const kkPlaylist = () => (kkEnabled && kkEnabled.length ? kkEnabled : kkSongs)

// What should be playing right now, independent of where it is downloaded from.
// The version the chosen game would play now (not for Random or K.K.).
const versionNow = () => seasons !== 'off' ? NookSeasons.versionFor(game, new Date(), hemisphere, liveWeather()) : game
const liveWeather = () => seasons === 'live' ? weather : null

// Holiday mode: today's special day, or null.
const holidayNow = () => holidays ? NookHolidays.dayFor(new Date(), { hemisphere, birthday }) : null
const holidayTrack = (day) => ({ type: 'kk', song: day.song, holiday: day.name, day: day.id })
const dateKey = (d) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
// Where the day's song plays once ("hourly" each hour, "evening" from 8pm),
// the key for this day and time, or null when it isn't due. Another day's
// song (a birthday set for today, on a holiday) has its own key.
const holidayKey = (day) => {
  const d = new Date()
  if (holidayPlay === 'hourly') return `${day.id} ${dateKey(d)} ${d.getHours()}`
  if (holidayPlay === 'evening' && d.getHours() >= NookHolidays.EVENING) return `${day.id} ${dateKey(d)}`
  return null
}
const holidayDue = (day) => {
  const key = holidayKey(day)
  return key !== null && key !== holidayDone
}

const currentTrack = () => {
  // All day on a holiday, its song plays in place of the hourly music.
  const day = holidayNow()
  if (day && holidayPlay === 'allday') return holidayTrack(day)
  const seasonal = seasons !== 'off'
  // Random picks a game; with seasons on, a game rather than a version.
  const pool = seasonal ? NookSeasons.BASE_GAMES : games
  let g = game === 'random' ? pool[~~(Math.random() * pool.length)] : game
  if (seasonal) g = NookSeasons.versionFor(g, new Date(), hemisphere, liveWeather())
  if (g === 'kk-slider-desktop') {
    const list = kkPlaylist()
    return { type: 'kk', song: list[~~(Math.random() * list.length)] }
  }
  return { type: 'hourly', game: g, hour }
}

const trackLabel = (track) => track.type === 'kk'
  ? [track.holiday ? `K.K. Slider, ${track.holiday}` : 'K.K. Slider', track.song]
  : [NookSeasons.nameOf(track.game), track.hour]

const soundLoaded = async (a, isSound = true, label) => {
  return new Promise(async resolve => { // eslint-disable-line no-async-promise-executor
    if (paused) {
      resolve()
    } else {
      if (fadeInOnStart) {
        fadeInOnStart = false
        rampOutput(outputLevel(), fadeSeconds)
      }
      if (isSound) {
        sound = a
        sound.isSound = isSound
        sound.start()
        kkNow = a.kkSong || null
        kkStartedAt = getContext().currentTime
        updateSkip()
        await fadeSound('sound', true)
        nook.send('playing', label)
        media.nowPlaying(label)
      } else {
        rain = a
        rain.start()
        await fadeSound('rain', true)
      }
      resolve()
    }
  })
}

const startAudio = async () => {
  hour = null
  paused = false
  return timeCheck()
}

const stopAudio = async (mode = 'sound') => {
  return new Promise(async resolve => { // eslint-disable-line no-async-promise-executor
    if (mode === 'rain' || mode === 'all') {
      if (!rain) {
        resolve('skip stop')
      } else {
        await fadeSound('rain', false)
        if (rain) {
          rain.stop()
          rain = null
          for (const s of rainSources) {
            try { s.stop() } catch (err) {}
          }
          rainSources = []
        }
        if (mode === 'rain') resolve('stopped')
      }
    }
    if (mode === 'sound' || mode === 'all') {
      nook.send('playing', [])
      kkNow = null
      updateSkip()
      // Paused, the desktop keeps showing what will play on.
      if (!paused) media.nowPlaying(null)
      if (!sound) {
        resolve('skip stop')
      } else {
        await fadeSound('sound', false)
        if (sound) {
          sound.removeEventListener('ended', kkEnded)
          sound.stop()
          sound = null
          for (const s of soundSources) {
            try { s.stop() } catch (err) {}
          }
          soundSources = []
        }
        resolve('stopped')
      }
    }
  })
}

const pauseClicked = async () => {
  const count = ++pauseCount
  if (!paused) {
    paused = true
    media.setPlaying(false)
    updateSkip()
    fadeInOnStart = false
    const fade = sleepFade || (fadePause ? fadeSeconds : 0)
    sleepFade = 0
    if (fade && (sound || rain)) {
      pauseFading = true
      await rampOutput(0, fade)
      if (count !== pauseCount) return 'superseded' // played again meanwhile
      pauseFading = false
    }
    await stopAudio('all')
    // Nothing is playing: back to the level for next time.
    if (count === pauseCount) rampOutput(outputLevel())
    return 'done'
  } else {
    paused = false
    media.setPlaying(true)
    if (pauseFading) {
      // Played again while it was still fading out: fade back in.
      pauseFading = false
      rampOutput(outputLevel(), fadeSeconds)
      return 'done'
    }
    if (fadePause) {
      fadeInOnStart = true
      rampOutput(0)
      // If nothing starts (a track that won't load), don't stay silent.
      setTimeout(() => {
        if (fadeInOnStart && count === pauseCount) { fadeInOnStart = false; rampOutput(outputLevel()) }
      }, 15000)
    }
    playRain()
    await startAudio()
    return 'done'
  }
}

const fadeSound = async (mode = 'sound', fadeIn = true) => {
  return new Promise(async resolve => { // eslint-disable-line no-async-promise-executor
    for (let i = 0; i <= (mode === 'sound' ? (soundVol * 100) : (rainVol * 100)); i += 1) {
      await new Promise(resolve => setTimeout(resolve, 2))
      if ((fadeIn && (mode === 'sound' ? sound : rain)) || !fadeIn) {
        if (mode === 'sound') soundGain.gain.value = fadeIn ? (i / 100) : (soundVol - (i / 100))
        if (mode === 'rain') rainGain.gain.value = fadeIn ? (i / 100) : (rainVol - (i / 100))
      } else {
        resolve('skip')
      }

      if ((fadeIn && (i / 100) === (mode === 'sound' ? soundVol : rainVol)) || (!fadeIn && ((mode === 'sound' ? soundGain.gain.value : rainGain.gain.value) === 0))) {
        resolve('done')
      }
    }
    // The volume changed during the fade, so it missed its mark: done all
    // the same, or the track change waiting on it (and every one after it)
    // would wait for good.
    resolve('done')
  })
}

const decode = async (res) => {
  if (!res || !res.audio) return null
  try {
    return await getContext().decodeAudioData(res.audio)
  } catch (err) {
    console.error(err)
    return null
  }
}

const playSound = async (track) => {
  if (!track) return
  if (track.type === 'kk' && !track.known) remember(track.song)
  playingGame = track.type === 'hourly' ? track.game : null
  playingHoliday = track.day || null
  const res = await nook.loadTrack(track)
  const audioBuffer = await decode(res)

  if (!audioBuffer) {
    nook.send('toWindow', ['error', 'failedToLoadSound'])
    return
  }
  // Even out the music between games and K.K. (see loudness.js), and balance
  // the chime against the music as it's heard.
  const lufs = measure(audioBuffer)
  const changeDb = evenOut(audioBuffer, lufs)
  musicLoudness = lufs === null ? null : lufs + changeDb

  const context = getContext()
  const source = context.createBufferSource()
  soundSources.push(source)
  source.buffer = audioBuffer
  const level = context.createGain()
  level.gain.value = Math.pow(10, changeDb / 20)
  soundGain = context.createGain()
  soundGain.gain.value = 0
  source.connect(level).connect(soundGain).connect(output())
  source.loop = !grandFather && track.type !== 'kk'
  // Some sources publish loop points: play the intro once, then loop the body.
  const loop = res.loop
  if (source.loop && loop && loop.end > loop.start && loop.end <= audioBuffer.duration) {
    source.loopStart = loop.start
    source.loopEnd = loop.end
  }
  if (track.type === 'kk') {
    source.kkSong = track.song
    source.addEventListener('ended', kkEnded)
  }

  await soundLoaded(source, true, trackLabel(track))
}

const kkEnded = () => {
  hour = null
  timeCheck()
}

const playRain = async () => {
  const variant = gameRain ? 'game-rain' : peacefulRain ? 'no-thunder-rain' : 'rain'
  const audioBuffer = await decode(await nook.loadTrack({ type: 'rain', variant }))
  if (!audioBuffer) {
    nook.send('toWindow', ['error', 'failedToLoadRainSound'])
    return
  }
  const context = getContext()
  const source = context.createBufferSource()
  rainSources.push(source)
  source.buffer = audioBuffer
  rainGain = context.createGain()
  rainGain.gain.value = 0
  source.connect(rainGain).connect(output())
  source.loop = !grandFather

  await soundLoaded(source, false)
}

// Changes of track run one at a time, in order: a K.K. song ending as a
// setting changes or the hour turns would otherwise start two tracks at once,
// the later one over the first.
let changing = Promise.resolve()
const oneAtATime = (fn) => {
  const run = changing.then(fn)
  changing = run.catch(() => {})
  return run
}

const timeCheck = () => oneAtATime(checkTime)
const checkTime = async () => {
  return new Promise(async resolve => { // eslint-disable-line no-async-promise-executor
    const newHour = getHour()
    if (paused || newHour === hour) {
      resolve('paused || grandFather || newHour === hour')
    } else {
      await stopAudio('sound')
      // The town tune, unless it's quiet hours.
      const quiet = quietHours && NookSchedule.inRange(quietRange, new Date().getHours())
      if (hour && hour !== newHour) await playChime(tuneEnabled && !quiet)
      hour = newHour
      checkConcert()

      // On a holiday, its song once as the hour starts (or the evening), then
      // the usual music.
      const day = holidayNow()
      if (day && holidayDue(day)) {
        holidayDone = holidayKey(day)
        await playSound(holidayTrack(day))
      } else {
        await playSound(currentTrack())
      }
      resolve('played')
    }
  })
}

// ---- Skipping K.K. songs --------------------------------------------------
// While a K.K. song plays, next plays another one and previous goes back,
// like any music player: the media keys, the desktop's media controls and
// the tray. Songs played are kept in order, so next after previous steps
// forward again. Previous more than a few seconds into a song restarts it.
let kkHistory = [] // songs, in the order played
let kkAt = -1 // the one playing
let kkNow = null // the K.K. song playing, or null
let kkStartedAt = 0 // context time it started
let skipping = false
let skipNext = null // a press that came while a skip was starting
let canSkip = false
const KK_HISTORY = 50
const RESTART_AFTER = 5 // seconds into a song, previous restarts it

const updateSkip = () => {
  const can = !paused && !!sound && kkNow !== null
  if (can === canSkip) return
  canSkip = can
  media.setSkip(can)
  nook.send('skipState', can)
}

const remember = (song) => {
  kkHistory = kkHistory.slice(0, kkAt + 1).concat(song).slice(-KK_HISTORY)
  kkAt = kkHistory.length - 1
}

const skipSong = async (direction) => {
  if (skipping) { skipNext = direction; return }
  if (!canSkip) return
  // The day's song played once: next goes on to the usual music, and
  // previous starts it again.
  if (playingHoliday && holidayPlay !== 'allday') {
    const day = holidayNow()
    skipping = true
    try {
      await oneAtATime(async () => {
        hour = getHour()
        await stopAudio('sound')
        if (!paused) await playSound(direction === 'previous' && day ? holidayTrack(day) : currentTrack())
      })
    } finally {
      skipping = false
      updateSkip()
    }
    return
  }
  let song
  if (direction === 'previous') {
    if (getContext().currentTime - kkStartedAt > RESTART_AFTER || kkAt <= 0) song = kkNow
    else song = kkHistory[--kkAt]
  } else if (kkAt < kkHistory.length - 1) {
    song = kkHistory[++kkAt]
  } else {
    const list = kkPlaylist().filter(s => s !== kkNow)
    song = list.length ? list[~~(Math.random() * list.length)] : kkNow
    remember(song)
  }
  skipping = true
  try {
    await oneAtATime(async () => {
      hour = getHour()
      await stopAudio('sound')
      if (!paused) await playSound({ type: 'kk', song, known: true })
    })
  } finally {
    skipping = false
    updateSkip()
  }
  if (skipNext) {
    const again = skipNext
    skipNext = null
    await skipSong(again)
  }
}

// Stop the current track and start whatever should play now.
const restartSound = () => oneAtATime(async () => {
  hour = getHour()
  await stopAudio('sound')
  if (!paused) await playSound(currentTrack())
})

// It started or stopped raining or snowing: switch to the version that
// calls for, as in the games, if that changes what plays.
const weatherChanged = async (condition) => {
  weather = condition
  if (seasons === 'live' && playingGame && !['kk-slider-desktop', 'random'].includes(game) && versionNow() !== playingGame) {
    await restartSound()
  }
}

// Commands from the window: notes played while composing the town tune.
const handleCommand = async ([command, value]) => {
  if (command === 'sleepFade') sleepFade = Number(value) || 0
  if (command === 'weather') await weatherChanged(['rain', 'snow', 'dry'].includes(value) ? value : null)
  if (command === 'skip') await skipSong(value)
  else if (command === 'playNote') await playBeep(value, 350)
  else if (command === 'playTune') await playBeeps(value)
}

// Settings changes from the main process (the window, the tray, or after
// suspend), { name: value }. Only the ones that change what's heard matter.
const applySettings = async (changes) => {
  const has = (name) => Object.hasOwn(changes, name)
  if (has('soundVol')) {
    soundVol = changes.soundVol / 100
    if (soundGain) soundGain.gain.value = soundVol
    if (chime) chime.setVolume(chimeVolume())
  }
  if (has('rainVol')) {
    rainVol = changes.rainVol / 100
    if (rainGain) rainGain.gain.value = rainVol
  }
  if (has('fadePause')) fadePause = changes.fadePause
  if (has('fadeMute')) fadeMute = changes.fadeMute
  if (has('fadeSeconds')) fadeSeconds = changes.fadeSeconds
  if (has('muted')) setMuted(changes.muted, { fade: fadeMute })
  if (has('tune')) tune = changes.tune
  if (has('tuneEnabled')) tuneEnabled = changes.tuneEnabled
  if (has('kkEnabled')) kkEnabled = changes.kkEnabled
  if (has('grandFather')) grandFather = changes.grandFather
  if (has('kkSaturday')) kkSaturday = changes.kkSaturday
  if (has('concert')) concert = changes.concert
  if (has('quietHours')) quietHours = changes.quietHours
  if (has('quietRange')) quietRange = changes.quietRange
  if (has('seasons')) seasons = changes.seasons
  if (has('hemisphere')) hemisphere = changes.hemisphere
  if (has('game')) game = savedGame = changes.game
  if (has('holidays')) holidays = changes.holidays
  if (has('holidayPlay')) holidayPlay = changes.holidayPlay
  if (has('birthday')) birthday = changes.birthday

  if (has('paused') && changes.paused !== paused) {
    await pauseClicked()
    return // starting again picks up everything else
  }
  if (has('gameRain') || has('peacefulRain')) {
    if (has('gameRain')) gameRain = changes.gameRain
    if (has('peacefulRain')) peacefulRain = changes.peacefulRain
    await stopAudio('rain')
    if (!paused) await playRain()
  }
  if (has('kkSaturday') || has('concert')) {
    // Turned on or changed during a concert's hours: start it now. Turned
    // off, or changed so it's over: back to the chosen game.
    const was = game
    checkConcert()
    if (game !== was && !paused) await restartSound()
  }
  // Holiday mode turned on, or changed, on a holiday: its song starts now.
  // Turned off, or it's no longer the day, while its song plays: back to the
  // usual music.
  if (['holidays', 'holidayPlay', 'birthday', 'hemisphere'].some(has) && !has('game') && !paused) {
    const day = holidayNow()
    const wanted = day && (holidayPlay === 'allday' || holidayDue(day))
    if (wanted && playingHoliday !== day.id) {
      hour = null
      await timeCheck()
      return
    }
    if (!day && playingHoliday) {
      await restartSound()
      return
    }
  }
  // Seasons switch the version right away, if that changes what plays (Random
  // keeps its pick until the hour).
  if ((has('seasons') || has('hemisphere')) && !has('game') && playingGame &&
      !['kk-slider-desktop', 'random'].includes(game) && versionNow() !== playingGame) {
    await restartSound()
  }
  if (['grandFather', 'game', 'musicSource'].some(has) ||
      (has('kkEnabled') && game === 'kk-slider-desktop')) {
    await restartSound()
  }
}

// K.K. takes over when a concert starts, and the chosen game comes back when
// it ends. In between, choosing another game plays it until the next concert.
const checkConcert = () => {
  const on = kkSaturday && NookSchedule.inConcert(concert, new Date())
  if (on === concertOn) return
  concertOn = on
  const next = on ? 'kk-slider-desktop' : savedGame
  if (game === next) return
  game = next
  nook.send('toWindow', ['updateGame', game])
}

const getHour = () => {
  const d = new Date()
  const hrs = d.getHours()
  return game === 'population-growing-rainy' ? '12am' : `${(hrs + 24) % 12 || 12}${hrs >= 12 ? 'pm' : 'am'}`
}

const doTick = async () => {
  if (!paused) {
    await timeCheck()
  }
  setTimeout(() => {
    doTick()
  }, 5000)
}

const doMain = async (settings) => {
  soundVol = settings.soundVol / 100
  rainVol = settings.rainVol / 100
  grandFather = settings.grandFather
  game = savedGame = settings.game
  tuneEnabled = settings.tuneEnabled
  tune = settings.tune
  paused = settings.paused
  fadePause = settings.fadePause
  fadeMute = settings.fadeMute
  fadeSeconds = settings.fadeSeconds
  setMuted(settings.muted)
  media.setPlaying(!paused)
  gameRain = settings.gameRain
  peacefulRain = settings.peacefulRain
  kkEnabled = settings.kkEnabled
  kkSaturday = settings.kkSaturday
  concert = settings.concert
  quietHours = settings.quietHours
  quietRange = settings.quietRange
  seasons = settings.seasons
  hemisphere = settings.hemisphere
  holidays = settings.holidays
  holidayPlay = settings.holidayPlay
  birthday = settings.birthday

  // If the bundled chime can't be decoded, play the hour without it.
  try {
    chimeBuffer = await getContext().decodeAudioData(await nook.loadChime())
  } catch (err) {
    console.error(err)
  }
  chime = chimeKit(getContext(), chimeBuffer, CHIME_SPRITES, chimeVolume(), output())
  beep = beepVoice(getContext(), { output: output() })

  setTimeout(async () => {
    await playRain()
    doTick()
  }, 0)
}

const evenOut = (buffer, lufs) => {
  try {
    return NookLoudness.evenOut(lufs, NookLoudness.peakOf(buffer))
  } catch (err) {
    console.error(err)
    return 0
  }
}

const measure = (buffer) => {
  try {
    return NookLoudness.ofBuffer(buffer)
  } catch (err) {
    console.error(err)
    return null
  }
}

const chimeVolume = () => soundVol * chimeLevel

// How loud the town tune sounds as played: every note rings for its whole
// slice while the next ones start, so it is louder than any single note. A
// mono chime plays on both speakers, so it is measured as two channels.
const tuneLoudness = () => {
  if (!chimeBuffer || !tune) return null
  const rate = chimeBuffer.sampleRate
  const data = chimeBuffer.getChannelData(0)
  const step = Math.round(CHIME_STEP * rate)
  const mix = new Float32Array(step * tune.length + 4 * rate)
  tune.forEach((note, i) => {
    const sprite = CHIME_SPRITES[note === '?' ? 'C1' : note] // '?' is a random note
    if (!sprite) return // a rest
    const from = Math.round(sprite[0] * rate)
    const to = Math.min(Math.round(sprite[1] * rate), data.length)
    for (let s = from; s < to; s++) mix[i * step + s - from] += data[s]
  })
  return NookLoudness.integratedLoudness([mix, mix], rate)
}

// The games' music is mastered at very different levels: at the same volume
// the chime sat close to New Leaf but drowned out New Horizons. Turn the
// chime down to the loudness of the music that was just playing (never up,
// so it can't clip). Without a measurement it plays at the music volume.
const balanceChime = () => {
  const tuneLufs = tuneLoudness()
  if (musicLoudness === null || tuneLufs === null) {
    chimeLevel = 1
  } else {
    const level = Math.pow(10, (musicLoudness - tuneLufs) / 20)
    chimeLevel = Math.min(1, Math.max(CHIME_MIN_LEVEL, level))
  }
}

const playChime = async (play) => {
  return await new Promise(resolve => {
    if (!play) return resolve('done')
    balanceChime()
    let i = 0
    chimeInt = setInterval(() => {
      chime.setVolume(chimeVolume())
      if (tune[i] !== 'zZz' && tune[i] !== '-' && tune[i] !== '?') {
        chime[tune[i]].play()
      } else if (tune[i] === '?') {
        chime[tunes[~~(Math.random() * tunes.length)]].play()
      }
      i++
      if (i === tune.length) {
        fadeAndStopChime()
        resolve('done')
        clearInterval(chimeInt)
      }
    }, 900)
  })
}

const fadeAndStopChime = async () => {
  for (let i = Math.round(chimeVolume() * 100); i >= 0; i--) {
    await new Promise(resolve => setTimeout(() => resolve(), 5))
    chime.setVolume(i / 100)
  }
  chime.stop()
}

const playBeeps = async (beeps) => {
  for (const [index, value] of beeps.entries()) {
    let delay = 350
    if (beeps[index + 1] && beeps[index + 1] === '2') {
      // Figure out how long to delay
      const post = beeps.slice(index + 1)
      let count = 1
      for (const b of post) {
        if (b === '2') count++
        else break
      }

      delay = 350 * count
    }
    await playBeep(value, delay)
  }
}

const playBeep = async (note, delay) => {
  return await new Promise(resolve => {
    let pitchIndex = 0
    if (note === '1') {
      beepTimeout = setTimeout(() => {
        beep.stop()
        clearTimeout(beepTimeout)
        resolve('done')
      }, delay)
    } else if (note === '2') {
      resolve('done')
    } else {
      if (note === '16') pitchIndex = ~~(Math.random() * 13)
      else pitchIndex = +note - 3

      clearTimeout(beepTimeout)
      beep.stop()
      beep.play({ pitch: tunesBeepMap[pitchIndex] })
      beepTimeout = setTimeout(() => {
        beep.stop()
        clearTimeout(beepTimeout)
        resolve('done')
      }, delay)
    }
  })
}

const start = async () => {
  const data = await nook.init()
  if (!data) return
  kkSongs = data.kkSongs
  weather = ['rain', 'snow', 'dry'].includes(data.weather) ? data.weather : null
  nook.onSettings(applySettings)
  await doMain(data.settings)
}

nook.onCommand(handleCommand)
start()
