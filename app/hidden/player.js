'use strict'

// Hidden audio player. Runs sandboxed with no Node.js access: audio files,
// downloads and settings all go through the global `nook` (src/preload/player.js).

const { chimeKit, beepVoice } = window.NookNotes // app/hidden/notes.js
const NookLoudness = window.NookLoudness // app/hidden/loudness.js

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
let stored = {}
let counts = {}
let audioContext
let musicSource
let chime
let chimeBuffer = null
// The chime's volume as a share of the music volume, set before each tune so
// it sounds about as loud as the music around it (see balanceChime).
let chimeLevel = 1
let musicLoudness = null // LUFS of the hourly or K.K. track last loaded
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
let lang
let tune
let tuneEnabled
let beepTimeout
let paused = false
let gameRain
let peacefulRain
let kkEnabled
let kkSaturday
let openOnStartup
let closeToBackground
let latestVersion
let currentVersion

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

const getStored = (key) => stored[key] || {}

const setSetting = (key, value) => {
  stored[key] = value
  return nook.setSetting(key, value)
}

// One shared AudioContext (previously a new one leaked on every track).
const getContext = () => {
  if (!audioContext) audioContext = new AudioContext()
  return audioContext
}

const kkPlaylist = () => (kkEnabled && kkEnabled.length ? kkEnabled : kkSongs)

// What should be playing right now, independent of where it is downloaded from.
const currentTrack = () => {
  const g = game === 'random' ? games[~~(Math.random() * games.length)] : game
  if (g === 'kk-slider-desktop') {
    const list = kkPlaylist()
    return { type: 'kk', song: list[~~(Math.random() * list.length)] }
  }
  return { type: 'hourly', game: g, hour }
}

const trackLabel = (track) => track.type === 'kk'
  ? ['K.K. Slider', track.song]
  : [convertGameToHuman(track.game), track.hour]

const sendState = () => nook.send('player:state', { paused })

const convertGameToHuman = (game) => {
  const g = game.split('-')
  const finalGame = []
  g.forEach(gameName => {
    finalGame.push(gameName.substring(0, 1).toUpperCase() + gameName.substring(1))
  })
  return finalGame.join(' ')
}

const soundLoaded = async (a, isSound = true, label) => {
  return new Promise(async resolve => { // eslint-disable-line no-async-promise-executor
    if (paused) {
      resolve()
    } else {
      if (isSound) {
        sound = a
        sound.isSound = isSound
        sound.start()
        await fadeSound('sound', true)
        nook.send('playing', label)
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
  if (!paused) {
    paused = true
    sendState()
    await stopAudio('all')
    return 'done'
  } else {
    paused = false
    sendState()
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
  const res = await nook.loadTrack(track)
  const audioBuffer = await decode(res)

  if (!audioBuffer) {
    nook.send('toWindow', ['error', 'failedToLoadSound'])
    return
  }
  musicLoudness = measure(audioBuffer)

  const context = getContext()
  const source = context.createBufferSource()
  soundSources.push(source)
  source.buffer = audioBuffer
  soundGain = context.createGain()
  soundGain.gain.value = 0
  source.connect(soundGain).connect(context.destination)
  source.loop = !grandFather && track.type !== 'kk'
  // Some sources publish loop points: play the intro once, then loop the body.
  const loop = res.loop
  if (source.loop && loop && loop.end > loop.start && loop.end <= audioBuffer.duration) {
    source.loopStart = loop.start
    source.loopEnd = loop.end
  }
  if (track.type === 'kk') {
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
  source.connect(rainGain).connect(context.destination)
  source.loop = !grandFather

  await soundLoaded(source, false)
}

const timeCheck = async () => {
  return new Promise(async resolve => { // eslint-disable-line no-async-promise-executor
    const newHour = getHour()
    if (paused || newHour === hour) {
      resolve('paused || grandFather || newHour === hour')
    } else {
      await stopAudio('sound')
      // Play town tune here
      if (hour && hour !== newHour) await playChime(tuneEnabled)
      hour = newHour

      if (kkSaturday && ~['8pm', '9pm', '10pm', '11pm'].indexOf(newHour) && (new Date().getDay() === 6)) {
        game = 'kk-slider-desktop'
        nook.send('toWindow', ['updateGame', game])
      } else if (kkSaturday && (newHour === '12am') && (new Date().getDay() === 0)) {
        game = getStored('game').game || 'new-leaf'
        nook.send('toWindow', ['updateGame', game])
      }

      await playSound(currentTrack())
      resolve('played')
    }
  })
}

// Stop the current track and start whatever should play now.
const restartSound = async () => {
  hour = getHour()
  await stopAudio('sound')
  if (!paused) await playSound(currentTrack())
}

const handleIpc = async (event, arg) => {
  const command = arg[0]
  arg.shift()

  if (command === 'musicVol') {
    soundVol = +arg[0] / 100
    if (soundGain) soundGain.gain.value = soundVol
    if (chime) chime.setVolume(chimeVolume())
    setSetting('soundVol', { volume: +arg[0] })
  } else if (command === 'rainVol') {
    rainVol = +arg[0] / 100
    if (rainGain) rainGain.gain.value = rainVol
    setSetting('rainVol', { volume: +arg[0] })
  } else if (command === 'grandFather') {
    grandFather = arg[0]
    setSetting('grandFather', { enabled: arg[0] })
    await restartSound()
  } else if (command === 'game') {
    game = arg[0]
    setSetting('game', { game })
    await restartSound()
  } else if (command === 'tuneEnabled') {
    tuneEnabled = arg[0]
    setSetting('tuneEnabled', { tuneEnabled: arg[0] })
  } else if (command === 'closeToBackground') {
    closeToBackground = !!arg[0]
    setSetting('closeToBackground', { enabled: closeToBackground })
  } else if (command === 'tune') {
    tune = arg[0]
    setSetting('tune', { tune })
  } else if (command === 'playNote') {
    await playBeep(arg[0], 350)
  } else if (command === 'playTune') {
    await playBeeps(arg[0])
  } else if (command === 'paused') {
    // Set an explicit state (the window and the tray can both send this).
    if (!!arg[0] !== paused) {
      setSetting('paused', { paused: !!arg[0] })
      await pauseClicked()
    } else {
      sendState()
    }
  } else if (command === 'pauseIfPlaying') {
    if (!paused) {
      setSetting('paused', { paused: true })
      await pauseClicked()
    }
  } else if (command === 'musicSource') {
    musicSource = arg[0]
    await setSetting('musicSource', { source: arg[0] })
    await restartSound()
  } else if (command === 'gameRain') {
    gameRain = arg[0]
    peacefulRain = false
    setSetting('gameRain', { enabled: arg[0] })
    setSetting('peacefulRain', { enabled: false })
    await stopAudio('rain')
    await playRain()
  } else if (command === 'peacefulRain') {
    peacefulRain = arg[0]
    gameRain = false
    setSetting('peacefulRain', { enabled: arg[0] })
    setSetting('gameRain', { enabled: false })
    await stopAudio('rain')
    await playRain()
  } else if (command === 'kkEnabled') {
    kkEnabled = arg[0]
    setSetting('kkEnabled', { songs: arg[0] })
    if (game === 'kk-slider-desktop') {
      await restartSound()
    }
  } else if (command === 'kkSaturday') {
    kkSaturday = arg[0]
    setSetting('kkSaturday', { enabled: arg[0] })
    await restartSound()
  } else if (command === 'openOnStartup') {
    openOnStartup = arg[0]
    setSetting('openOnStartup', { enabled: arg[0] })
  } else if (command === 'lang') {
    lang = arg[0]
    setSetting('lang', { lang: arg[0] })
  }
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

const doMain = async () => {
  soundVol = getStored('soundVol').volume
  rainVol = getStored('rainVol').volume
  grandFather = getStored('grandFather').enabled
  game = getStored('game').game
  lang = getStored('lang').lang
  tuneEnabled = getStored('tuneEnabled').tuneEnabled
  closeToBackground = getStored('closeToBackground').enabled
  tune = getStored('tune').tune
  paused = getStored('paused').paused
  gameRain = getStored('gameRain').enabled
  peacefulRain = getStored('peacefulRain').enabled
  kkEnabled = getStored('kkEnabled').songs
  kkSaturday = getStored('kkSaturday').enabled
  openOnStartup = getStored('openOnStartup').enabled
  latestVersion = getStored('latestVersion').version
  let showChangelog = false

  musicSource = getStored('musicSource').source || 'nook'

  if (latestVersion !== currentVersion) {
    setSetting('latestVersion', { version: currentVersion })
    showChangelog = true
  }
  if (paused === undefined) paused = false
  if (soundVol === undefined) soundVol = 0.50
  else soundVol = soundVol / 100
  if (rainVol === undefined) rainVol = 0.50
  else rainVol = rainVol / 100
  if (grandFather === undefined) grandFather = false
  if (game === undefined) game = 'new-leaf'
  if (lang === undefined) lang = 'en'
  if (tuneEnabled === undefined) tuneEnabled = true
  if (closeToBackground === undefined) closeToBackground = true
  if (gameRain === undefined) gameRain = false
  if (peacefulRain === undefined) peacefulRain = false
  if (kkEnabled === undefined) kkEnabled = kkSongs
  if (kkSaturday === undefined) kkSaturday = false
  if (openOnStartup === undefined) openOnStartup = false
  if (tune === undefined) {
    tune = [
      'G1',
      'E2',
      '-',
      'G1',
      'F1',
      'D2',
      '-',
      'B2',
      'C2',
      'zZz',
      '?',
      'zZz',
      'C1',
      '-',
      'zZz',
      'zZz'
    ]
  }

  nook.send('toWindow', ['configs', { soundVol: soundVol * 100, rainVol: rainVol * 100, grandFather, game, lang, ...counts, tune, tuneEnabled, closeToBackground, paused, gameRain, peacefulRain, kkEnabled, kkSaturday, openOnStartup, showChangelog, musicSource }])
  sendState()

  // If the bundled chime can't be decoded, play the hour without it.
  try {
    chimeBuffer = await getContext().decodeAudioData(await nook.loadChime())
  } catch (err) {
    console.error(err)
  }
  chime = chimeKit(getContext(), chimeBuffer, CHIME_SPRITES, chimeVolume())
  beep = beepVoice(getContext())

  setTimeout(async () => {
    await playRain()
    doTick()
  }, 0)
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
  stored = data.settings
  kkSongs = data.kkSongs
  currentVersion = data.version
  counts = data.counts
  await doMain()
}

nook.onCommand(args => handleIpc(null, args))
start()
