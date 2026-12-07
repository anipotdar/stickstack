# Privacy policy — StickStack

_Also published at https://anipotdar.github.io/stickstack/privacy.html (keep both in sync)._

_Last updated: 30 November 2026_

StickStack collects **no data**. There is no account, no server, no analytics and no tracking.

**What stays on your device**
- Stickers you import, their thumbnails and converted versions are stored in your browser's extension storage (IndexedDB) on your computer.
- Your settings are stored in `chrome.storage.local` on your computer.

**What the extension reads**
- **substack.com** (and custom domains you explicitly enable): to show the sticker button in editors and attach the sticker you choose. It does not read your posts, notes, messages or account details.
- **Substack messages (voice notes)**: when you click the 🎙 button, the microphone is used only while you record, and the recording stays in the page until you press *Attach*. Chrome asks you for microphone permission for the Substack site first. When a message contains an image that might be a voice note, StickStack downloads that image's original file from Substack's image storage (`substack-post-media.s3.amazonaws.com`) to play it. No cookies or other data are sent with that request.
- **web.whatsapp.com**: only when you click *Start collecting*, and only images already displayed on your screen, so you can choose which stickers to save. It never sends messages, clicks or modifies anything, and never contacts WhatsApp's servers itself.

**What leaves your device**
- Nothing, except the stickers and voice notes you choose to attach, which you upload to Substack yourself through Substack's normal image upload. A voice note is an image with your recording inside it: anyone who can see that message can play it.

**Counters**: StickStack keeps one local number, how many stickers and voice notes you've attached, so it can show a single "buy me a coffee" note after 25. It never leaves your browser.

**Removing your data**: delete stickers in the library (⋯ → Delete everything) or uninstall the extension; Chrome deletes its storage.

The web converter at `web/` works the same way: files are processed in your browser and never uploaded.

When you attach a voice note, StickStack adds a link to the voice note player under it (you can delete it before sending, or turn it off in Settings). Once Substack has uploaded the note, the link carries the address of that upload, so anyone who has the message can open it with one tap. That's the same reach as the image itself: anyone you forward either one to can play it.

The voice note player at `play/` also runs entirely in your browser. When you paste a voice note's image link, it downloads that one image from Substack's image storage (`substack-post-media.s3.amazonaws.com`), without cookies, and plays the recording inside it. It has no server, no analytics and stores nothing.

Questions: open an issue on the GitHub repository.
