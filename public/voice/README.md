# Your own narration voice

Tray, the TrayTrack AI guide, gives the automatic tour in **English, Telugu or Hindi** (chosen at
sign-up / login, or in Settings). For every line it uses the most human voice available:

1. **Your recorded voice** – record each line in **Settings → Voice & Narration** (pick the language
   to record; recordings are saved in your browser), or drop audio files in this folder.
2. **Your cloned AI voice** – if `ELEVENLABS_API_KEY` and `ELEVENLABS_VOICE_ID` are set (see `.env.example`),
   any line you have not recorded is spoken by an ElevenLabs voice clone made from your own samples.
   English and Hindi use `eleven_multilingual_v2`; Telugu uses `eleven_v3` (v2 has no Telugu).
3. **AI human voice** – Google Gemini text-to-speech (`/api/v1/ai/tts`) in the chosen language.
4. **Browser voice** – offline fallback.

To ship your voice to every user, put one file per step and language in this folder
(mp3, m4a, wav, webm or ogg). Replace `{lang}` with `en`, `te` or `hi`, e.g. `tour-te-intro.mp3`:

| File name | Tour step |
| --- | --- |
| `tour-{lang}-intro` | 1. Why TrayTrack exists |
| `tour-{lang}-overview` | 2. 14 features (overview) |
| `tour-{lang}-inventory` | 3. Smart Inventory |
| `tour-{lang}-ingredients` | 4. Ingredient Catalog |
| `tour-{lang}-menu` | 5. Menu & Recipes |
| `tour-{lang}-forecasting` | 6. Demand Forecasting |
| `tour-{lang}-prep_planner` | 7. Preparation Planner |
| `tour-{lang}-waste_logging` | 8. Waste Logging |
| `tour-{lang}-ai_vision` | 9. AI Vision Plate Scan |
| `tour-{lang}-dashboard` | 10. Analytics Dashboard |
| `tour-{lang}-ai_insights` | 11. AI Insights & Anomalies |
| `tour-{lang}-decision_center` | 12. AI Decision Center |
| `tour-{lang}-ai_assistant` | 13. AI Assistant (me!) |
| `tour-{lang}-reports` | 14. Reports & Exports |
| `tour-{lang}-sustainability` | 15. Sustainability |
| `tour-{lang}-settings_team` | 16. Settings, Team & Alerts |
| `tour-{lang}-outro` | 17. You're all set! |

While a step enters its synthetic sample data, Tray speaks a second line explaining the data and
the model. Its clip is `tour-{lang}-{step}-data`, for the steps `inventory`, `ingredients`, `menu`,
`forecasting`, `prep_planner`, `waste_logging`, `ai_vision`, `dashboard` and `ai_insights`.

## Train the cloned voice from your recordings

1. Put 1–3 minutes of your speech in `voice-samples/` at the project root (any mix of mp3, m4a,
   aac, wav, ogg; one speaker, quiet room). Speak some English **and** some Telugu so both sound
   like you. This folder is git-ignored.
2. Add `ELEVENLABS_API_KEY` to `.env.local` (a plan that includes voice cloning).
3. Run `npm run voice:clone`. It uploads the samples, creates the clone and writes
   `ELEVENLABS_VOICE_ID` into `.env.local`.
4. Restart `npm run dev`. The tour badge shows "Your cloned AI voice" when it is used.

The exact lines to read are shown next to each step in Settings → Voice & Narration, and the
Download button there saves recordings with the right file names.
