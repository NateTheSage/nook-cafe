// "more!" shows the full feature list in place of the short one.
document.querySelector('.more-btn').addEventListener('click', () => {
  document.querySelector('.second').hidden = true
  const full = document.querySelector('.second-full')
  full.hidden = false
  full.focus()
})
