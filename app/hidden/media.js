'use strict'

// The desktop's media controls: the Windows media overlay, macOS Now Playing,
// Linux media widgets (MPRIS) and the keyboard's play/pause keys.
//
// Chromium gives a page these through the Media Session API, but only while
// an <audio> element is playing: Web Audio, which plays the music, doesn't
// count. So a silent clip plays alongside the music, and the session shows
// what's playing and passes play and pause back. The clip is 10 seconds
// long because Chromium skips the controls for sounds under 5.
//
// Two copies of it play, not one. With a single media element playing,
// Chromium shows that element's timeline in the controls (the clip's 10
// seconds, going round and round); with two, it has no one timeline to show,
// so the controls have none. The music has no end to show anyway.
//
// createMediaControls({ mediaSession, Audio, MediaMetadata, onCommand })
//   onCommand('play' | 'pause' | 'next' | 'previous') when the desktop or a
//   media key asks.
// Returns { nowPlaying([artist, title] | null), setPlaying(bool),
//   setSkip(bool) }. setSkip(true) offers next and previous track (the
//   K.K. songs); Chromium shows those buttons greyed out while they're off.

window.NookMedia = (() => {
  // The cover art, as a data: URL: Chromium won't fetch artwork from the
  // app's own nook:// pages, and the page can't fetch from them either. It
  // can show their images, though, so one is drawn and copied.
  const artwork = (src) => new Promise(resolve => {
    const img = new window.Image()
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 256
      canvas.getContext('2d').drawImage(img, 0, 0, 256, 256)
      resolve([{ src: canvas.toDataURL('image/png'), sizes: '256x256', type: 'image/png' }])
    }
    img.onerror = () => resolve([])
    img.src = src
  })

  const createMediaControls = ({ mediaSession, Audio, MediaMetadata, onCommand, clip = 'silence.ogg', art = 'artwork.png' }) => {
    if (!mediaSession || !Audio || !MediaMetadata) {
      return { nowPlaying () {}, setPlaying () {}, setSkip () {} } // nothing to show them on
    }
    const keepAlive = [new Audio(clip), new Audio(clip)]
    for (const a of keepAlive) a.loop = true
    let playing = false
    let cover = []
    let label = null
    const show = () => {
      mediaSession.metadata = label
        ? new MediaMetadata({ title: String(label[1] || ''), artist: String(label[0]), album: 'Nook Café', artwork: cover })
        : null
    }
    if (art) artwork(art).then(a => { cover = a; if (label) show() })

    for (const [action, command] of [['play', 'play'], ['pause', 'pause'], ['stop', 'pause']]) {
      try {
        mediaSession.setActionHandler(action, () => onCommand(command))
      } catch (err) {} // an action this platform doesn't offer
    }

    let skip = false
    const SKIP_ACTIONS = [['nexttrack', 'next'], ['previoustrack', 'previous']]

    return {
      setSkip (value) {
        if (!!value === skip) return
        skip = !!value
        for (const [action, command] of SKIP_ACTIONS) {
          try {
            mediaSession.setActionHandler(action, skip ? () => onCommand(command) : null)
          } catch (err) {}
        }
      },
      // [artist, title]: the game and the hour, or K.K. Slider and the song.
      nowPlaying (value) {
        label = value && value[0] ? value : null
        show()
      },
      async setPlaying (value) {
        playing = !!value
        mediaSession.playbackState = playing ? 'playing' : 'paused'
        if (!playing) {
          for (const a of keepAlive) a.pause()
          return
        }
        try {
          await Promise.all(keepAlive.map(a => a.play()))
        } catch (err) {} // the music plays on; only the controls are missing
        if (!playing) for (const a of keepAlive) a.pause() // paused again while it started
      }
    }
  }

  return { createMediaControls }
})()
