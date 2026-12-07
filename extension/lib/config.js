// Central configuration. Fork maintainers: change the URLs below.
export const CONFIG = {
  name: 'StickStack',
  version: '1.3.0',
  repoUrl: 'https://github.com/anipotdar/stickstack',
  issuesUrl: 'https://github.com/anipotdar/stickstack/issues',
  coffeeUrl: 'https://buymeacoffee.com/whiplash07',
  privacyUrl: 'https://anipotdar.github.io/stickstack/privacy.html',
  securityUrl: 'https://github.com/anipotdar/stickstack/blob/main/SECURITY.md',
  converterUrl: 'https://anipotdar.github.io/stickstack/web/',
  playerUrl: 'https://anipotdar.github.io/stickstack/play/', // keep in sync with PLAYER_URL in lib/voicecodec.js
};

// The one-time "support StickStack" note in the sticker picker.
export const SUPPORT = {
  afterUses: 25, // stickers + voice notes attached before the note appears (once, ever)
};

export const LIMITS = {
  maxImageBytes: 10 * 1024 * 1024, // a single sticker/image file
  maxArchiveBytes: 300 * 1024 * 1024, // a single .zip / .wastickers
  maxArchiveTotalBytes: 600 * 1024 * 1024, // everything unpacked in one import
  maxArchiveEntries: 5000,
  maxArchiveDepth: 2, // zip inside zip inside import
  maxFrames: 400, // frames kept when converting an animation
  minSide: 16, // px — smaller than this is not a sticker
  maxSide: 8192, // px — refuse absurd dimensions (decompression bombs)
  substackImagesPerNote: 6,
};
