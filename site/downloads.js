// The download card: one system at a time (windows, mac or linux), starting
// with the visitor's own, and each option's steps opened in place.
//
// Without this script the page shows every system, with each option's steps
// in its own section further down; links like #apt jump there. With it:
//   - a switch (tabs) above the card picks the system shown;
//   - a link to one of the sections below (#flatpak, #apt, #dnf, #arch,
//     #first-launch) opens that section inside the card instead, and closes
//     the one open before;
//   - the address follows along (#linux, #apt...), so it can be shared, and
//     opening the page at one shows that system and option.
;(() => {
  const card = document.querySelector('.downloads .systems')
  if (!card) return
  const panels = [...card.querySelectorAll('.system')]
  if (panels.length < 2) return
  const root = document.documentElement

  // Which system the visitor is on: a guess, and only a starting point.
  const ownSystem = () => {
    const platform = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || ''
    const agent = navigator.userAgent || ''
    if (/win/i.test(platform) || /windows/i.test(agent)) return 'windows'
    if (/mac|iphone|ipad/i.test(platform) || /mac os|iphone|ipad/i.test(agent)) return 'mac'
    if (/linux|x11|cros|android/i.test(platform + ' ' + agent)) return 'linux'
    return null
  }

  // The switch: a tab for each system, named by its heading.
  const tabs = document.createElement('div')
  tabs.className = 'system-switch'
  tabs.setAttribute('role', 'tablist')
  tabs.setAttribute('aria-label', 'your system')
  const buttons = panels.map((panel) => {
    const heading = panel.querySelector('h3')
    const name = heading.textContent.trim()
    panel.id = panel.id || `system-${name}`
    panel.dataset.system = name
    panel.setAttribute('role', 'tabpanel')
    const button = document.createElement('button')
    button.type = 'button'
    button.id = `tab-${name}`
    button.textContent = name
    button.setAttribute('role', 'tab')
    button.setAttribute('aria-controls', panel.id)
    panel.setAttribute('aria-labelledby', button.id)
    heading.classList.add('tab-named') // the tab says it now
    tabs.append(button)
    // Where this system's steps open.
    const steps = document.createElement('div')
    steps.className = 'steps'
    panel.append(steps)
    return button
  })
  card.before(tabs)

  // The options whose steps are a section of the page.
  const sectionOf = (link) => {
    const id = (link.getAttribute('href') || '').match(/^#([\w-]+)$/)
    const section = id && document.getElementById(id[1])
    return section && section.classList.contains('repo') ? section : null
  }
  const options = [...card.querySelectorAll('.system a')].filter(sectionOf)
  // Open in place, not followed: buttons that show and hide their steps.
  for (const link of options) {
    link.setAttribute('role', 'button')
    link.setAttribute('aria-expanded', 'false')
    link.setAttribute('aria-controls', sectionOf(link).id)
  }
  const sections = [...new Set(options.map(sectionOf))]
  for (const section of sections) section.hidden = true

  const address = (hash) => {
    if (window.history && window.history.replaceState) window.history.replaceState(null, '', hash)
  }

  const choose = (button, { focus = false, remember = true } = {}) => {
    for (const b of buttons) {
      const on = b === button
      b.setAttribute('aria-selected', String(on))
      b.tabIndex = on ? 0 : -1
      document.getElementById(b.getAttribute('aria-controls')).classList.toggle('chosen', on)
    }
    if (focus) button.focus()
    const panel = document.getElementById(button.getAttribute('aria-controls'))
    const open = panel.querySelector('[aria-expanded="true"]')
    if (remember) address(open ? open.getAttribute('href') : `#${panel.dataset.system}`)
  }

  // Show one option's steps under its panel's options; choosing it again
  // closes them.
  const openOption = (link, { remember = true } = {}) => {
    const section = sectionOf(link)
    const panel = link.closest('.system')
    const wasOpen = link.getAttribute('aria-expanded') === 'true'
    for (const other of options) other.setAttribute('aria-expanded', 'false')
    for (const s of sections) s.hidden = true
    if (!wasOpen) {
      panel.querySelector('.steps').append(section)
      section.hidden = false
      link.setAttribute('aria-expanded', 'true')
    }
    if (remember) address(wasOpen ? `#${panel.dataset.system}` : link.getAttribute('href'))
  }

  tabs.addEventListener('click', (e) => {
    const button = e.target.closest('[role="tab"]')
    if (button) choose(button)
  })
  // Arrow keys, Home and End move between the tabs, as tabs do.
  tabs.addEventListener('keydown', (e) => {
    const at = buttons.indexOf(document.activeElement)
    if (at < 0) return
    const next = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: buttons.length - 1 }[e.key]
    if (next === undefined) return
    e.preventDefault()
    choose(buttons[(next + buttons.length) % buttons.length], { focus: true })
  })
  card.addEventListener('click', (e) => {
    const link = e.target.closest('a')
    if (!link || !options.includes(link)) return
    e.preventDefault()
    openOption(link)
  })
  // Space works on them, as on buttons (Enter already does, as on links).
  card.addEventListener('keydown', (e) => {
    const link = e.target.closest('a')
    if (e.key !== ' ' || !link || !options.includes(link)) return
    e.preventDefault()
    openOption(link)
  })

  // Start where the address says (#linux, or an option like #apt), else on
  // the visitor's own system, else the first.
  const start = () => {
    const hash = window.location.hash.slice(1)
    const named = buttons.find(b => b.textContent === hash)
    const own = buttons.find(b => b.textContent === ownSystem())
    const ownPanel = own && document.getElementById(own.getAttribute('aria-controls'))
    // An option, in the visitor's own system's panel if it's there (both
    // windows and mac have #first-launch), else the first panel with it.
    const links = options.filter(l => l.getAttribute('href') === `#${hash}`)
    const link = links.find(l => l.closest('.system') === ownPanel) || links[0]
    if (link) {
      choose(buttons[panels.indexOf(link.closest('.system'))], { remember: false })
      openOption(link, { remember: false })
    } else {
      choose(named || own || buttons[0], { remember: false })
    }
  }
  start()
  root.classList.add('one-system')
  window.addEventListener('hashchange', start)
})()
