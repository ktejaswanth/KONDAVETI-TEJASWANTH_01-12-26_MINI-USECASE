# Your own narration voice

TrayTrack's guide ("Tray") speaks each tour step in the most human voice available:

1. **Your recorded voice** – record it in **Settings → Voice & Narration** (saved in your browser), or drop audio files here.
2. **AI human voice** – Google Gemini text-to-speech (`/api/v1/ai/tts`), with selectable voice and accent.
3. **Browser voice** – offline fallback.

To ship your voice to every user, put one file per step in this folder (mp3, m4a, wav, webm or ogg):

| File name | Tour step |
| --- | --- |
| `tour-intro.mp3` | 1. Welcome |
| `tour-refrigerator.mp3` | 2. Cold storage & inventory |
| `tour-shelves.mp3` | 3. Ingredient shelves |
| `tour-prep_island.mp3` | 4. Preparation island |
| `tour-return_counter.mp3` | 5. Food-return counter |
| `tour-waste_bins.mp3` | 6. Waste bins |
| `tour-analytics_screen.mp3` | 7. Analytics screen |
| `tour-ai_station_wrap.mp3` | 8. AI station |

The exact lines to read are shown next to each step in Settings → Voice & Narration, and the
Download button there saves recordings with the right file names.
