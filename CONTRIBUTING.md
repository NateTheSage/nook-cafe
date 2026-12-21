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
the English text and each value its translation. To fix a translation, edit
the value. To add a language, open an issue first, then copy
`Nook_English.json` and translate the values.

## A few ground rules

- **No music in the repository.** Nook Café plays from existing music
  servers and doesn't ship or host songs.
- **No Nintendo names or artwork in the app's branding** (its name, icons,
  store listings). Game names in the game list are fine.
- **No analytics, accounts or tracking.** The only network requests are for
  music and the daily update check.

By contributing, you agree that your work is shared under the project's
license (ISC, as `package.json` states).
