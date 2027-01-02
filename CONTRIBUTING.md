# Contributing to Nook Café

Thanks for helping! Bug reports, translations and pull requests are all
welcome.

## Reporting bugs and ideas

- **Bugs:** open an issue with the *Bug report* form. The version and how you
  installed Nook Café matter most, because each package behaves a little
  differently (the tray on Linux especially).
- **Ideas:** check the [roadmap](docs/ROADMAP.md) first, then open a
  *Feature request*.
- **Security problems:** report them privately, as in [SECURITY.md](SECURITY.md).

## Making a change

1. Set up with the steps in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)
   (Node.js 22 or newer, `npm install`, `npm start`).
2. Keep each pull request to one change, and say what it fixes or adds.
3. Before you push, run:

   ```sh
   npm run lint
   npm test
   ```

   The tests run offline against a fake music server; see
   [MAINTAINING.md](MAINTAINING.md#tests) for what they need on Linux.
4. If users will notice the change, add a line to the newest entry in
   `app/release-log.json`.

CI runs the same checks and builds every package on each pull request.

## Translations

The app's text is in `app/main/i18n/`, one file per language. Each key is
the English text (or a short name such as `resetConfirm`) and each value its
translation. Anything a language doesn't have yet shows in English, so a
translation can be finished a bit at a time.

- **To fix or finish a translation,** edit the values in its file. Keep
  placeholders such as `{{version}}` exactly as they are, and write plain
  text: markup isn't shown.
- **To add a language,** open an issue first. Then copy `Nook_English.json`
  to `Nook_<Language>.json`, translate the values, and add a line to
  `languages.json` with its code, file name and its name as shown in the
  language list (e.g. `"Japanese/日本語 (JP)"`). That's all the app needs.
- **Machine-made translations** have `"machine": true` in `languages.json`,
  and the language list says so. Japanese, Korean, Portuguese (Brazil) and
  Dutch started that way in 2.4. If you speak one, corrections are very
  welcome; once a native speaker has been through the whole file, take the
  `"machine"` mark off.
- `npm run test:unit` checks every translation: no unknown keys, the same
  placeholders as English, no markup, and that no language misses a
  string.

## A few ground rules

- **No music in the repository.** Nook Café plays from existing music
  servers and doesn't ship or host songs.
- **No Nintendo names or artwork in the app's branding** (its name, icons,
  store listings). Game names in the game list are fine.
- **No analytics, accounts or tracking.** The only network requests are for
  music and the daily update check.
- **American English** for the app's English text, the docs and the code
  ("color", "center", "behavior", "canceled"). Translations follow their
  own language's conventions.

By contributing, you agree that your work is shared under the project's
[ISC license](LICENSE).
