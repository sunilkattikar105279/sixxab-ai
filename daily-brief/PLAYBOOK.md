# SIXXAB Money daily briefs: playbook (v2, from Dec 3, 2026)

Two briefs a day. Both are education first, built for audience growth and connection, and both drive free
registration at https://money.sixxab.com (education-focused AI money agents).

| Brief | Publish | Build starts | Focus |
|---|---|---|---|
| Morning | 8:00 AM CT, weekdays | 7:30 AM CT | US markets ~80% (last US close, futures, the one critical news story behind the move), ~20% India + world in one line each |
| Evening | 8:00 PM CT, weekdays (Mon–Fri) | 7:00 PM CT | India close (Sensex/Nifty, sectors, rupee, FII flows if reported) + Asia/Europe close + the global news that matters for India and for tomorrow's US open |

Destinations: Instagram @sixxab_money, Instagram @sunil.kattikar (first-person caption), LinkedIn, YouTube (once the money.sixxab channel is connected).

## Script shape (~70–80 s, Sunil's saved voice `L7tT740N5q2sYIWMTehF`, speed 0.95)

1. **Clone open (≤4.5 s, on camera):** greet + one hook question to the viewer ("Hi, I'm Sunil. Why did the Dow rise seven days in a row while Nvidia fell?").
2. **Tape (graph + cards):** the close in plain words, 2–3 lines.
3. **Why it moved:** the one critical news story, explained simply (education, no hype).
4. **Clone middle (≤4.5 s, on camera):** "Here's what this means for your money" or a one-line lesson.
5. **Ranges (US only):** Pivot agent's SPY/QQQ zones as if/then scenarios, "levels can fail". No India levels (SEBI).
6. **Quant radar (US names only):** top 5 model scores, "data, not a recommendation". No India stock names.
7. **Money lesson (education):** one concept tied to today (breadth, rotation, rupee, rate decisions…) in 2 sentences.
8. **Tide:** M2 line.
9. **Clone close (≤9.5 s, on camera):** connect + CTA: "Comment your question. I read every one. Register free at money.sixxab.com and let our AI money agents teach you step by step. Educational, not financial advice."

Evening brief: replace 5–6 with an India sector/rupee card and a world card; keep the lesson, Tide and CTA.

## Clone (lip-sync quality)

- Character: Sandie `cmttb17k30001gm0avmxsx8h6`. **A different style in every clone appearance** (rotate; never repeat a look within a brief, and vary across days):
  1. Studio desk, navy blazer, soft grey backdrop with a blurred chart wall
  2. Home office at night, warm desk lamp, bookshelf behind, open-collar shirt
  3. Standing by a window, city skyline at sunrise, light sweater
  4. Rooftop at dusk, city lights, casual jacket
  5. Café table with a coffee cup and a laptop showing a chart, polo shirt
  6. Library or bookshelf corner, cardigan, holding a notebook
  Morning briefs lean on looks 1, 3, 5; evening briefs on 2, 4, 6.
- Clip: Kling 3.0 Turbo, portrait, audio off, 5 s (10 s for the close). Prompt: "facing the camera, speaking clearly with natural mouth movement, minimal head motion, mouth unobstructed".
- **Lip-sync:** keep each clone line short. Trim the clip to the audio length +0.1 s with edit_media **before** lip_sync, so the face is never padded or reversed. Then lip_sync (Kling). Run the QA check with ask_video ("does the mouth match the speech?") before publishing; regenerate a clip that fails.
- The voice speed is 0.95 for the whole brief, so lips and words stay readable.

## Render

Graph and cards: weekend-brief/render.py (tempo 1.0) with a story file like daily-brief/d-1203/story.json (+ ranges and radar cards).
Composite in the Composio workbench: clone clips full-frame over the graph in their line windows, with a "SUNIL KATTIKAR · SIXXAB MONEY" lower-third; VO concat with 0.25 s gaps + 1.2 s tail, loudnorm −14, 48 kHz.

## Captions

Education first, one question to the audience ("What should I explain next? Comment below"), the Tide M2 line,
"Register free: money.sixxab.com", "Educational, not financial advice". No buy/sell calls, no return promises.
