# Roadmap

What Nook Café might do next, roughly in order. Nothing here is promised;
suggestions are welcome in the issues.

Some things stay the same whatever is on this list:

- Nook Café ships no music. It plays music from the existing music servers
  and keeps a copy for the person using it (see
  [Music sources](DEVELOPMENT.md#music-sources)).
- No analytics, accounts or tracking. The only requests are for music and
  the daily update check, which can be turned off.
- No Nintendo names or artwork in the app's own branding.

## 2.1: To Go

Nook Café's own download site and Flatpak and pacman repositories,
AppImage updates, arm64 snaps, branded installers, and the fixes and
clean-ups since 2.0.2, with 2.0.3's Mac fix.

- [x] **Windows and macOS on real machines.** The Windows installer and
      portable version, and the Mac disk image and zip, tested on real
      machines. Testing the Mac found that every Mac build until then
      crashed at launch; 2.0.3 fixed it (the é in the app's name was
      stored two ways), and CI now starts the Mac app on every build to
      make sure it runs.
- [x] **Branded installers.** The Windows installer has Nook Café's
      sidebar, header and colors, and a welcome page. The Mac disk image's
      window shows where to drag the app and the first-launch steps for
      Gatekeeper (`build/installer/make-images.js` draws both).
- [x] **Our own Flatpak repository, on GitHub Pages,** live since 2.0.2.
      Flathub isn't an option: its rules require disclosing AI-written code
      and packaging (much of 2.0 was written with an AI assistant) and leave
      acceptance to the reviewers, and they turn away apps that may infringe
      trademarks or copyright. Instead:
    - Publishing a GitHub release also publishes its Flatpaks, signed, to
      a Flatpak repository on GitHub Pages
      (`natethesage.github.io/nook-cafe`).
    - People install once from a `.flatpakref` link, and from then on
      `flatpak update` and their software center keep Nook Café up to
      date. The runtime still comes from Flathub.
    - The site's front page is Nook Café's download page, for every
      system, with Flatpak as one of the Linux choices.
    - The `.flatpak` files on the releases stay standalone: like the
      other downloads, they say when a new version is out, and you
      install the newer file.
    - Signed with its own key, kept as a GitHub secret
      (`packaging/flatpak/nook-cafe.asc` is the public half).
- [x] **Our own pacman repository, on GitHub Pages,** live since 2.0.2. New
      AUR accounts are paused (December 2026), so Arch users get a
      repository of ours instead, like the Flatpak one: `nook-cafe` for
      x86_64 and aarch64, built from `packaging/arch` with each release and
      signed with the Flatpak repository's key. Copies installed from it
      update with `pacman -Syu`, and from 2.1.0 on don't show the app's own
      update notice. Starts with 2.0.2 (the recipe carries the license file
      itself, since 2.0.2's downloads don't).
- [x] **AppImage updates.** The AppImages carry AppImage's own update
      information, with a `.zsync` file beside each on the release, so
      Gear Lever, AppImageLauncher and AppImageUpdate can update them from
      the latest release, downloading only what changed
      (`packaging/appimage/add-update-info.sh`).
- [x] **Build tools.** The GitHub actions are on their current major
      versions, linting moved from `standard` to its maintained successor
      `neostandard` (ESLint 10), and `npm audit` is clean: the remaining
      findings were in electron-builder's own dependencies, which are
      overridden until electron-builder 27 is out (see `MAINTAINING.md`).
- [x] **Project health.** `SECURITY.md` with private vulnerability
      reporting, issue forms (bug reports ask for the OS and package type),
      and a short `CONTRIBUTING.md`.

## 2.2: Late Shift

Trust and polish, and the café stays open after dark with Night Owl. Tested
on real Windows and Mac machines, with Narrator, NVDA and VoiceOver; ready to
release as 2.2.0 on Christmas Eve.

- [x] **Build attestations:** CI records, for every file on a release,
      that this repository's workflow built it from a given commit
      (`actions/attest`), so anyone can check a download with
      `gh attestation verify`. Free, and tied to the repository, not to a
      person. The release job makes them before the draft, so no release
      goes out without them.
- [x] **The Perch in software centers.** The Flatpak's listing in GNOME
      Software, Discover and Bazaar showed mn6's original Classic
      screenshot; it now shows The Perch first, then Classic, served from
      the site, and has brand colors for its banner.
- [x] **Clearer first-launch steps** for the unsigned Windows and macOS
      builds, with what each warning says and which buttons to choose
      (SmartScreen, the browser's download warning, macOS 15's Privacy &
      Security "Open Anyway", and earlier macOS): in the README, a section
      of the download page linked from the Windows and Mac downloads, the
      release notes, and (from 2.1) the Mac disk image.
- [x] **Media keys and the desktop's media controls:** play and pause from
      the keyboard, the Windows media overlay, macOS Now Playing and Linux
      MPRIS widgets, with the game and hour shown, and the icon as cover
      art, and no timeline (the music has no end). While K.K. plays, next
      and previous skip songs and go back through them, there and in the
      tray. Through Chromium's Media Session (`app/hidden/media.js`);
      tested on Linux over MPRIS in CI.
    - [x] Checked the Windows overlay and macOS Now Playing on real
          machines. K.K. skipping and the timeline fix came after, and are
          checked on the test build of Christmas Eve.
    - [ ] The snap: strict confinement doesn't let it register the MPRIS
          name Chromium uses (`org.mpris.MediaPlayer2.chromium.*`), so its
          desktop controls stay off until that's sorted out with the store.
          The Flatpak is allowed to register it.
- [x] **Volume and mute in the tray menu.** Mute (also a button beside
      pause in the window) silences everything without pausing, so the
      hour keeps its place; music and rain volume submenus in steps of 10.
- [x] **Fades for pause and mute:** two settings, off by default, fade the
      whole sound out and in when pausing and playing, or muting and
      unmuting, from the window, the tray or the media keys, over a length
      chosen in settings (0.5 to 5 seconds; 1.5 by default).
- [x] **Even loudness:** the games' music is mastered at very different
      levels (New Horizons around -28 LUFS; New Leaf, Wild World, Pocket
      Camp and K.K. around -17 to -20), so New Horizons sounded far
      quieter than K.K. Saturdays. Each hourly track and K.K. song is now
      turned up or down to -20 LUFS as it loads, never closer than 1 dB to
      its loudest sample, so nothing clips. Always on; a setting can come
      later if anyone wants the original levels.
- [x] **Night Owl, and following the system's dark mode.** Night Owl is
      The Perch after closing time: dark coffee backgrounds, tan text, a
      lighter leaf green for controls and links, and its own icon, tray
      icon (with a tan ring for dark panels) and tune editor background.
    - **Follow the system**, the first choice in the look picker, shows
      The Perch while the desktop is in light mode and Night Owl in dark
      mode, switching as the desktop does (Electron's `nativeTheme`). New
      installs start on it; someone updating who never chose a look keeps
      The Perch. The Perch, Night Owl and Classic stay as fixed choices.
    - Every text pair is at least 4.5:1, edges and focus rings 3:1,
      checked on every page by the end-to-end tests.
    - The download page follows the visitor's system the same way
      (`prefers-color-scheme`), and the README and software centers show
      a Night Owl screenshot.
- [x] **Accessibility pass:** names for the header's icon buttons, the
      game list and the tune editor's sliders ("note 3", with the note in
      words: "low G", "rest"), the wordmark reachable by keyboard, errors
      announced, and Electron's hidden default menu removed. CI reads the
      window the way Orca does, over AT-SPI, and checks every control has
      a name.
    - [x] Tried on Windows with Narrator and NVDA: the keyboard reads
          every control. Narrator's cursor and NVDA's mouse tracking find
          the whole window instead, an Electron bug
          ([electron#42945](https://github.com/electron/electron/issues/42945)),
          noted in the README and 2.2.0's notes as a known limitation.
    - [x] Tried with VoiceOver on macOS: works as designed.
- [x] **Screenshots from a script:** `npm run screenshots` drives the real
      app in each look and lays out the promo images (README, software
      centers), in `scripts/screenshots`.

## 2.3: Seasonal Menu

Around the clock: the music follows the seasons, the weather and the
week, and K.K. plays on special days. Reviewed for security and usability;
ready to release as 2.3.0 at the New Year.

- [x] **Seasons and weather:** one setting, *Seasons*, that picks each
      game's normal, snowy or cherry blossom version for you. Decided:
    - **Off:** as now. The game list shows every version ("New Leaf
      [Snowy]" and so on), and the one chosen plays.
    - **By date** (first): the list shows just the games (Population
      Growing, City Folk, New Leaf, New Horizons, Pocket Camp, K.K.,
      Random), and the version follows the calendar. A version chosen
      before turning it on becomes its game.
        - **Snowy:** 11 December to 24 February in the northern
          hemisphere, 11 June to 24 August in the southern.
        - **Cherry blossom:** 1 to 10 April in the north, 1 to 10 October
          in the south. Only Population Growing has that version; the other
          games play their normal music then.
        - **Rainy versions:** not by date (rain can't be predicted from
          one); they come with live weather.
        - Pocket Camp has no versions, so it plays as now.
        - **Hemisphere:** one setting, northern or southern, which holiday
          mode reuses. No custom dates yet; they could come later.
    - **Switching:** right away when *Seasons* or the hemisphere changes,
      or the game is chosen; otherwise at the hour, so a new season starts
      at midnight.
    - **Shown:** the header, tray and media controls name the version
      playing ("New Leaf, snowy, 3pm").
    - **Live weather ("follow the weather"):** rainy or snowy when it's
      raining or snowing where you are; a dry day follows the calendar, so
      winter stays snowy. From
      [Open-Meteo](https://open-meteo.com/) (free for non-commercial use,
      no account or key). You type a town once; only coordinates rounded
      to about 10 km are kept, and there's no IP lookup. It checks at most
      once an hour, only while this is on, and falls back to *by date*
      without a network (or when the last answer is over three hours old).
      Open-Meteo's data is CC BY 4.0, so "Weather data by Open-Meteo.com"
      sits next to the weather in settings, as their terms ask, and in the
      credits with GeoNames, whose data the town search uses. Choosing a
      town sets the hemisphere from it.
- [x] **Holiday mode:** on special days, a fitting K.K. song, worked out from
      the computer's date alone (`app/hidden/holidays.js`). Neither music
      source has the games' own holiday music, so K.K. stands in:
    - New Year's Day (K.K. Parade), Valentine's Day (K.K. Love Song), the
      first day of cherry blossom season (Spring Blossoms: 1 April in the
      north, 1 October in the south, with Seasons' hemisphere) and your
      birthday (K.K. Birthday), set as a month and day in settings.
    - The day's song plays once as each hour starts, once in the evening
      (from 8pm) or all day in place of the hourly music, as chosen. Next
      goes on to the usual music.
    - Off by default. The tray and media controls name the day ("K.K.
      Slider, New Year's Day"), and the songs are kept for offline use.
    - Reviewed (security and usability), after it was built: the birthday
      and the other settings stay on the computer and go through the same
      checks as every setting; nothing new is fetched but the four songs.
      Fixed: a fade could wait for good if the volume changed during it,
      which with track changes queued would have stopped every later one.
      Added: a line saying today's special day, or the next one and its
      date, and the evening's hour beside "once in the evening". Checked:
      names for screen readers, and all six languages fit the window.
    - Later: the games' own holiday music (Toy Day, the countdown, Bunny
      Day, the festivals), if a music source has it, with the moving days
      worked out from the calendar.
- [x] **Town tune sharing:** the tune editor shows the tune as a code, 16
      hexadecimal digits, one per note (`9e19-8d1b-c0f0-5100`), to copy;
      pasting one in and choosing *use code* sets the notes, to play and
      save as usual. The page can only put tune codes on the clipboard.
- [x] **Sleep timer and quiet hours:**
    - **Sleep timer:** 15 minutes to 2 hours, from the top of settings or
      the tray; both say when it stops. At the end the music fades out
      over ten seconds and pauses. Off at every launch.
    - **Quiet hours:** no town tune between the hours chosen (10pm to 8am
      by default).
- [x] **Concert options:** "K.K. concerts", Saturday 8pm to midnight by
      default as before, or on the days and hours chosen, past midnight
      too. Days in the language's own names and week order.
- [x] **APT and DNF repositories on the site** (2.3): Debian, Ubuntu and
      Fedora get updates with the system's own, as Arch does from the
      pacman repository.
    - **APT:** the `.deb` files for amd64 and arm64 under `apt/` on the
      site, with a signed `InRelease`/`Release` and `Packages`. The
      download page and README show adding the key (`Signed-By`, for this
      repository alone) and `nook-cafe.sources`.
    - **DNF:** only a signed `repodata/` and `nook-cafe.repo` on the site;
      the index points at the `.rpm` files on the GitHub release
      (`xml:base`), so they take no room there. dnf checks the index's
      signature, each package's checksum in it, and each package's own
      signature: the Build's release job signs the `.rpm` files before the
      attestation (`gpgcheck=1`, from 2.3.0).
    - **openSUSE (later):** zypper ignores `xml:base` and looks for the
      packages beside the index, so the DNF repository doesn't work there.
      Putting the `.rpm` files on the site would fix it, for about 180 MB
      more. Until then, openSUSE uses the `.rpm` file.
    - Both signed with the key the site already uses for Flatpak and
      pacman; no new key.
    - **Room:** the debs add about 200 MB to the site (about 650 MB of
      Pages' 1 GB). Only the current version is kept.
    - **Tests:** the Site workflow installs from both, in Debian 12 and 13,
      Ubuntu 24.04 and Fedora 41 and latest, before publishing; apt must
      refuse another key, and dnf a changed index.
    - The app leaves updates to apt or dnf when installed from them.
- [x] **The download page, one system at a time** (2.3): with Flatpak,
      pacman, and APT and DNF repositories, three cards side by side, and
      each way's steps in its own section below them, got crowded.
    - A windows / mac / linux switch over one card, starting on the
      visitor's own system (`site/downloads.js`). Tabs, by mouse or arrow
      keys.
    - Each way to install is a button: Flatpak, Debian & Ubuntu, Fedora,
      Arch, AppImage and snap on Linux; installer and portable on Windows;
      disk image and zip on Mac. The ones with steps (the repositories, and
      opening it the first time on Windows and Mac) open them in the card,
      one at a time; the rest are downloads.
    - The address follows (`#linux`, `#apt`...), so a link opens that
      system and way.
    - Without JavaScript, the page is as before: all three cards, and each
      way's section below. The `flatpak-repo` and `dnf-repo` markers
      still choose what the page offers.
- [x] **Security and usability review, last before the release:**
    - [x] **Security:** every new path in from outside or across the
      app's walls: live weather's requests (what's sent, what's kept, bad
      or hostile answers), the clipboard for tune codes, the settings
      checks for the new options, and the test-only hooks
      (`global.__sleepTimer`) staying out of packaged builds. Found and
      fixed:
        - The test switches worked in the BSD and unix-app builds, which
          run `app.asar` on a system Electron, where `app.isPackaged` is
          false. Now only a run from the source folder honors them.
        - Live weather used Node's `fetch`, not Chromium's like the music
          and update check, so it ignored the system's proxy and
          certificates. Now `net.fetch`.
        - An answer without a size was read whole before its size was
          checked. Now it's read in pieces and stopped past 64 KB.
      Fine as they were: tune codes (only a checked code is written to
      the clipboard, and nothing reads it), the new settings' checks, the
      download page's script, and the release job's signing key (in one
      step, in a keyring that's deleted after).
    - [x] **Usability:** the settings page, now long enough to be hard
      to scan; every new control by keyboard and screen reader; the
      wording in each language; and what someone sees on first run.
      Found and fixed:
        - Settings are grouped under headings (music, sound, town tune,
          K.K. concerts, window, music library), each group's buttons
          with it; look, language and music source are rows.
        - 14 strings, and Italian's "Open on startup", had never been
          translated; now they are, and the test fails on a missing one.
          A native speaker's read before the release would still help.
        - A checkbox's wrapped label lines up under its text.
        - A new install opened on the changelog (Christmas notes for
          someone who's never used it), in English whatever the system
          spoke. It now opens on a welcome with the download offer, then
          goes home, in the system's language if Nook Café speaks it;
          someone updating keeps their language and sees what's new.
          The page says its language, for screen readers.
        - The accessibility test now reads the weather controls and the
          tune code too.
      Still to do by hand: Narrator and NVDA on Windows (with the
      screen-reader branch), and VoiceOver on macOS, for the 2.3
      controls.

## 2.4: Global Village

More languages, and keeping an eye on the music sources.

- [x] **Translations:** Japanese, Korean, Portuguese (Brazil) and Dutch,
      made by machine and marked so: `"machine": true` in
      `app/main/i18n/languages.json`, and "· machine translation" beside
      the name in the language list, in the window's language. A new
      install on a system in one of them starts in it. Game names stay in
      English, as in German; K.K. is "K.K." in Japanese and Korean, as in
      Chinese.
    - Still wanted: native speakers for the four, and for the newer
      strings in the five older languages (the 14 that showed in English
      until 2.3, the setting groups, the welcome, holiday mode, the server
      notices), which were written for the release. `CONTRIBUTING.md`
      says how, and when to take the mark off.
- [x] **Music source health checks:** a server that stops answering is
      noticed, said so and left out, rather than failing track by track
      (`src/main/health.js`).
    - A server is down after two failed downloads in a row, once another
      server has answered since: when none answer, the computer is
      offline, and no server is blamed. One answer brings it back.
    - While down, what's downloaded from it still plays, new downloads go
      to the other server first (it's asked last, for what only it has),
      and it's checked again every ten minutes with one small request.
    - The window says so for a moment when a server goes down or comes
      back, and settings keep a line under the music source while it's
      down ("Nook's music server isn't answering, so the AC Music
      Extension's server is filling in"), in all six languages.

## 2.5: Window Seat (tentative)

Your own rhythm: ways to fit the hourly loop to how people live, without
changing what it is. Each hour still plays its own song.

- [ ] **A different clock:** play another time zone's hour, or shift the clock
      by a few hours, so people who work nights can hear daytime music on
      shift, or follow a friend's town.
- [ ] **Game rotation:** change games automatically, one a day, one a week or
      by season, so the music stays fresh without picking.
- [ ] **Wake-up and wind-down:** start playing at a set time in the morning,
      the counterpart of the sleep timer (2.3), sharing its settings.
- [ ] **Pausing for other sounds:** lower or pause the music during a call or
      while another app plays audio, and when the screen locks or you step
      away, then carry on. How much of this works depends on each system.
- [ ] **Softer hour changes:** a choice of how the song changes on the hour. It
      fades out, then in, today; a crossfade, a fade through the chime or a
      straight cut could be options.
- [ ] **Hour-change notices:** an optional, quiet desktop notification when
      the hour turns ("3 PM, New Horizons"). Off by default.
- [ ] **A mini player:** a small always-on-top window with the hour, the game
      and the play button, for people who don't use the tray.
- [ ] **Discord status:** an optional "listening to Nook Café" status with the
      hour. Off by default.
- [ ] **Settings export and import:** save the settings and town tunes to a
      JSON file and load them on another computer.
- [ ] **A smaller download:** Electron carries about 50 of Chromium's language
      packs. Keeping only the languages Nook Café is translated into
      (`electronLanguages` in the build settings) saves a few megabytes.

## Later: ideas

- **Wind sounds (optional, low priority):** no game has windy versions of
  its hourly music, but live weather could add an optional wind ambience on
  windy days, like the rain sounds, with its own volume and switch. The
  idea is to synthesize it in the app (shaped, slowly gusting noise that
  follows the wind speed), so the sound is our own and tiny to ship. A
  freely licensed recording (CC0 or similar) is the fallback. Not worth
  much effort until the weather feature is in.
- **Music from more of the games,** such as Happy Home Designer, if a
  source for it turns up, and features that come with it.
- **Updates on Windows and macOS: package managers and automatic
  updates,** so these builds update like the Linux repositories do:
  - **Scoop:** a bucket of our own (a small repository of manifests) for
    the portable zip, updated by the release workflow; no review.
  - **Homebrew:** a tap of our own (`brew tap NateTheSage/tap`), updated
    by the release workflow. The main Homebrew cask list only takes signed,
    notarized apps since Homebrew 5.0, so it waits on notarization. The
    first launch still needs the "Open Anyway" step either way.
  - **winget:** a manifest submitted to `microsoft/winget-pkgs` for each
    release (automated checks, sometimes a person's review).
  - **Microsoft Store:** free for individuals now, and Microsoft signs the
    package, so no SmartScreen warning. Open questions: how the publisher
    name shows, and whether its review accepts an app built on game music.
  - Chocolatey only if people ask: its community repository is moderated
    by hand.
  - **Automatic updates** inside the app, for the builds that can do it
    safely (Windows and macOS once signed), using signed update files.
    The AppImage already updates through AppImage tools. Builds from a
    package manager leave updating to it, and the update notice stays for
    every other package.
- **Snap Store,** so snaps update on their own. Until then, the `.snap`
  files on each release install by hand, and the app's own notice says
  when a new one is out. The account exists; still to do: register the
  name and publish (steps in MAINTAINING.md). The Snap Store workflow
  uploads each release once the store credentials are a GitHub secret.
  New names are reviewed by hand, and every upload goes through the
  store's automatic review. The listing starts from the snap's own
  details, so it has to stay clear of Nintendo names (the package
  descriptions already are). Snap has no equivalent of our own Flatpak
  repository: snapd only installs from Canonical's store.
- **AUR.** `nook-cafe-bin`, for people who'd rather use an AUR helper than
  add our repository. CI already builds and checks the recipe on every
  build, and `.github/workflows/aur.yml` will publish it with each release
  once there's an AUR account (new accounts are paused for now) and its
  SSH key is a GitHub secret.
- **Signed Windows builds and notarized macOS builds: on hold.** Signing
  would make SmartScreen and Gatekeeper friendlier, but it names a
  publisher on every download, and the options don't fit yet:
  - **SignPath Foundation** signs open-source projects for free, as
    "SignPath Foundation", with nobody's name on it; they decide which
    projects to accept.
  - **A certificate of our own** (Certum's open-source one, a commercial
    one, or Azure Artifact Signing) is issued to a verified legal name:
    a person's, or a registered business's. Apple's notarization is the
    same: a person, or a legal entity (not a trade name).
  - Microsoft builds trust in a signature over months of downloads, so no
    certificate stops the warnings right away.

  Until then, the first-launch steps carry the load (2.2).

- **Phones: research first.** Nook Café on Android and iOS would not be a
  port: Electron doesn't run on phones. The likely route is Capacitor,
  which wraps the existing interface in a mobile app, on a shared core
  split from the desktop-only parts (tray, open on startup, windows), plus
  a phone layout. Things to find out before committing to it:
  - **Android:** playing all day through a media playback service with a
    notification, so the hour changes and chimes stay on time, and how
    phone makers' battery savers interfere. Per-game downloads and a
    Wi-Fi-only setting, since the whole library is large. Distribution
    like the desktop builds: the APK on GitHub releases, Obtainium, and an
    F-Droid repository of our own on GitHub Pages, signed with a key of
    our own (no name or fee needed). Google Play and F-Droid's main
    repository are unlikely to accept an app built on game music.
  - **iOS: deferred.** Background audio works while music plays, but iOS
    can't wake a paused app on the hour. The real blocker is distribution:
    the App Store needs a paid account in a person's legal name or a legal
    entity (as with notarization), and its review rejects apps that use
    others' intellectual property. Revisit if either changes.
  - A web version isn't planned: background audio in mobile browsers is
    unreliable, and it would mean a public page playing the music.
  - Best after 2.2's media controls, which a phone app would build on.

## Keeping it healthy

Maintenance that keeps the project easy to look after, done as it comes
up rather than in a release of its own.

- **Staying current on Electron.** A new major comes about every 8 weeks
  and only the latest three get security fixes, so move up one major each
  quarter or so. Dependabot, with its updates grouped, keeps the other
  dependencies and the GitHub actions current.
- **Screen readers on Windows, past Electron's bug,** after the features
  are done: since Electron 30, Windows screen readers can't find what's
  under the pointer, so NVDA's mouse tracking says nothing and Narrator's
  cursor finds the whole window
  ([electron#42945](https://github.com/electron/electron/issues/42945),
  still open in 2026). Tab and the arrow keys read every control, and
  2.2 and 2.3 list it as a known limitation.
    - **Tried in 2.3, no better:** the main window as a `BaseWindow` whose
      content view is the page's own `WebContentsView`, so no empty pane
      sits over it (`feature/2.3-screen-readers`, kept for reference).
      The app's tests passed on it, but on Windows NVDA's mouse tracking
      still said nothing, and Narrator still fell back to the whole
      window, sometimes staying there.
    - **Next to try:** the window without transparency on Windows (a
      transparent window takes another path through Windows, which may
      be what blocks the lookup), checked with Accessibility Insights for
      Windows to see what sits under the pointer. Each new Electron major
      is worth a retest first, in case it's fixed there.
- **A supported-platforms policy:** which Windows, macOS and Linux
  versions Nook Café supports, following what Electron supports, written
  down in the README.
- **Tests on Windows and macOS in CI (2.4):** the unit and end-to-end
  tests run on Windows and macOS on every push. Packages wait for Windows;
  not for macOS, whose runners GitHub is often short of. (The Windows unit
  tests had been running no tests at all: cmd kept the quotes around the
  file pattern.) The
  tests name the app's data folder there (`NOOK_TEST_APPDATA`, test runs
  only), since those systems don't find it through HOME. Linux-only tests
  skip themselves: the tray and media widgets over D-Bus, XDG autostart,
  AT-SPI and the no-tray window. Still not covered: the tray and open on
  startup on Windows and macOS, which need the system's own tray and login
  items, not something a runner should change.
- [x] **A "copy diagnostics" button (2.4)** instead of telemetry: Settings →
      help. It puts a report on the clipboard, in English, as a fenced
      block for a GitHub issue: the version, package type (Flatpak, Snap,
      AppImage, .deb or .rpm from the repository or downloaded, …), how
      updates arrive, Electron and Chromium, the system (desktop and
      session on Linux), every setting, the library counts, each music
      server's health and the last 100 log lines (`src/main/diagnostics.js`).
      Nothing is sent anywhere.
    - Kept out: the town and birthday (only "set" or "not set"), the home
      folder and user name (`~`, `<user>`), and from web addresses the
      server and anything after the path, where a weather request carries
      the location. The path stays, to say which file failed.
    - Log lines are now kept in packaged builds too, in memory only.
    - The bug report form asks for it, as an optional field.
- **An Electron hardening check** every year or so: its fuses, the content
  security policy and the sandbox.
- **A handover note:** what someone would need to carry the project on
  (who holds the signing keys, the Pages site and the store accounts),
  kept privately, so the project can carry on if it needs to.

## Under the hood

Work that makes the rest easier.

- [x] **Settings in one place.** The main process owns the settings
      (`src/main/preferences.js`) and checks every change; they no longer
      travel through the hidden player window.
- [x] **Drop jQuery.** The window's script uses the DOM directly, so the
      app has no vendored libraries left.
- **Staying on Electron.** A lighter runtime (Tauri, Wails) would shrink
  the download to about a tenth, but it would use each system's own browser
  engine, which on Linux varies by distribution. Bundling Chromium means
  Nook Café works the same everywhere, and about 100 MB is small even on an
  SD card, so we're keeping Electron. Worth revisiting only if that changes.
