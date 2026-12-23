; Nook Café's look for the Windows installer (electron-builder includes
; this ahead of its own installer script). The images are
; build/installerSidebar.bmp and build/installerHeader.bmp, made by
; build/installer/make-images.js; these colors match them: The Perch's
; cream for the header, welcome and finish pages, and its coffee brown
; for their text. Saved as UTF-8 with a byte order mark, for the é.

!define MUI_BGCOLOR "FFF8E8"
!define MUI_TEXTCOLOR "6B4C32"

; A welcome page, which shows the sidebar. Skipped when updating.
!macro customWelcomePage
  !insertmacro skipPageIfUpdated
  !define MUI_WELCOMEPAGE_TITLE "Welcome to ${PRODUCT_NAME}"
  !define MUI_WELCOMEPAGE_TEXT "Cozy hourly game music for your desktop: a different song every hour of the day, with rain sounds, town tunes and Saturday-night concerts.$\r$\n$\r$\nThis will install ${PRODUCT_NAME} ${VERSION}. Click Next to continue."
  !insertmacro MUI_PAGE_WELCOME
!macroend
