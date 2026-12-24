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
// createMediaControls({ mediaSession, Audio, MediaMetadata, onCommand })
//   onCommand('play' | 'pause') when the desktop or a media key asks.
// Returns { nowPlaying([artist, title] | null), setPlaying(bool) }.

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
      return { nowPlaying () {}, setPlaying () {} } // nothing to show them on
    }
    const keepAlive = new Audio(clip)
    keepAlive.loop = true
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

    return {
      // [artist, title]: the game and the hour, or K.K. Slider and the song.
      nowPlaying (value) {
        label = value && value[0] ? value : null
        show()
      },
      async setPlaying (value) {
        playing = !!value
        mediaSession.playbackState = playing ? 'playing' : 'paused'
        if (!playing) {
          keepAlive.pause()
          return
        }
        try {
          await keepAlive.play()
        } catch (err) {} // the music plays on; only the controls are missing
        if (!playing) keepAlive.pause() // paused again while it started
      }
    }
  }

  return { createMediaControls }
})()
