// MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Apple Kit.
// The Apple Music developer token for both players' Sign in with Apple Music and the phone's Connect Apple Music (full tracks).
// A placeholder: null until your person makes a token from their own MusicKit key, on their own computer:
//   node scripts/make-musickit-token.mjs --team TEAMID --key KEYID --p8 path/to/AuthKey.p8 --origin https://example.com
// That writes this file. While it is null, sign-in stays greyed ("coming soon") and the 30-second previews play.
// Never commit the .p8 key.
window.MUSICKIT_CONFIG = null;
