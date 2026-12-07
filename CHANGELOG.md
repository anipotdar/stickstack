# Changelog

## 1.3.0 — 2026-12-07
- **Voice notes play in the Substack app.** The link StickStack adds under a voice note now opens
  that exact note: once Substack has uploaded it, the link switches to
  `…/play/#v=<upload name>`, so the recipient taps it in the app and presses Play. No copying.
  If you sent before the upload showed up, StickStack offers to add the link as a follow-up.
- **Plays on iPhones.** New recordings use AAC (MP4) when Chrome can record it (Windows, macOS),
  which every phone plays. Recording stops itself before a note gets too large to send.
- The web player falls back to Web Audio when the browser's audio element can't play a
  recording (older Opus notes on some iPhones).
- Inline players have a "copy link" button that copies a tap-to-play link for that note.

## 1.2.0 — 2026-12-02
- **Voice notes for everyone.** New web player at https://anipotdar.github.io/stickstack/play/:
  people without StickStack paste the voice note's image link (or drop the original file) and
  hear it in their browser, on a computer or a phone. Nothing is uploaded; the only request is for
  the image itself, from Substack's image storage, without cookies.
- New voice-note cards say where to play them ("play it at anipotdar.github.io/stickstack/play").
- When you attach a voice note, StickStack also adds a one-line link to the player at the end of
  your message, so the recipient can click it. You can delete it before sending, or turn it off in
  Settings ("add a link to the web player").
- The privacy policy link now opens the GitHub Pages copy.

## 1.1.1 — 2026-11-30
- Welcome screen on install now says it plainly: no sign-up, no account, no email, nothing
  collected, and how StickStack is secured (links to the privacy and security policies).
- A one-time "Enjoying StickStack? ☕" note after 25 stickers or voice notes, in the sticker
  picker (or after a voice note). It is counted locally, shown once ever, and opens
  Buy Me a Coffee only if you click it.
- Library sidebar: "No account · nothing collected · privacy" line.

## 1.1.0 — 2026-11-20
- Voice notes in Substack DMs: a mic button in message composers records up to 5 minutes, then
  attaches the recording as a PNG waveform card with the Opus audio stored inside it. StickStack
  users get an inline player (play/pause, seek, 1×/1.5×/2×); everyone else sees the card.
- New setting: "Voice notes" (on by default).
- Needs access to substack-post-media.s3.amazonaws.com to read received voice notes.
- Security hardening: strict Content Security Policy for extension pages and the web converter;
  the background worker checks which page each request comes from; the converter document only
  accepts the background worker; StickStack's on-page UI uses closed shadow roots so page scripts
  can't read the sticker library; "Enable on this site" is only offered on Substack publications;
  voice-note downloads are size-capped and cookie-free; pack menus are built without HTML strings;
  CI actions pinned to commit SHAs with read-only permissions, plus CodeQL, Dependabot and
  SECURITY.md.

## 1.0.0 — 2026-11-17
First release.
- Sticker button + picker in Substack Notes, replies, comments and the post editor
- Insertion via paste → file input → drop with verification; clipboard/download fallback
- Animated WebP/APNG/GIF → GIF with correct timing, loop count and 1-bit alpha matte; size budget
- Import: WebP, PNG, GIF, JPEG, AVIF, BMP, folders, .zip, .wastickers, nested archives, StickStack backups
- Dedupe by content hash; clear skip reasons (Telegram .tgs/.webm, HEIC, corrupted, too small, etc.)
- WhatsApp Web collector (read-only), with photo/avatar filtering
- Library: packs, favourites, recent, search, sort, rename, move, drag-to-pack, download, backup/restore
- Custom-domain publications via optional permission
- Web converter (GitHub Pages) with Share-to-camera-roll on mobile
