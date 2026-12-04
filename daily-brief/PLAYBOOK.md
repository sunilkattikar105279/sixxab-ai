# SIXXAB Money daily briefs: playbook (v2, from Dec 3, 2026)

Two briefs a day. Both are education first, built for audience growth and connection, and both drive free
registration at https://money.sixxab.com (education-focused AI money agents).

| Brief | Publish | Build starts | Focus |
|---|---|---|---|
| Morning | 8:00 AM CT, weekdays | 7:30 AM CT | US markets ~80% (last US close, futures, the one critical news story behind the move), ~20% India + world in one line each |
| Evening | 8:00 PM CT, weekdays (Mon–Fri) | 7:00 PM CT | India close (Sensex/Nifty, sectors, rupee, FII flows if reported) + Asia/Europe close + the global news that matters for India and for tomorrow's US open |

**Destinations rule (all briefs: morning, evening and the Sunday weekend brief). Post every brief to all six:**
1. Instagram @sixxab_money (Composio instagram_coggle-knop, IG 29235864359381893)
2. Instagram @sunil.kattikar (instagram_taroc-valois, IG 28927786853510595), first-person caption
3. LinkedIn, Sunil Kattikar (linkedin_soya-camail): LINKEDIN_UPLOAD_VIDEO, then LINKEDIN_CREATE_VIDEO_POST
4. YouTube Shorts @sixxab-money (youtube_dont-warth, channel UCWnUC_EoZdTf44fUcSAIYrg): YOUTUBE_MULTIPART_UPLOAD_VIDEO, public, categoryId 27, "#Shorts" in the title; on quotaExceeded retry once after 10 min, then hold and tell Sunil
5. Facebook Page "Sixxab money" (facebook_scute-swan, page_id 1547552995097704): FACEBOOK_PUBLISH_PAGE_REEL, video_state PUBLISHED
6. X @sunilkattikar via vidIQ (platformAccountId 779544505). Sunil chose on Dec 3: every brief, auto-post, **no link in the text** (5 vidIQ credits a post; a link costs 40). Steps: import the published @sixxab_money reel permalink with vidiq_video_upload (url), vidiq_social_post_draft_create (platform X, madeWithAi true, media = that uploadId), then vidiq_social_post_publish with the returned postId and revision. Caption: first person, max 280 characters, ends with "Free registration: link in bio" and "Educational, not financial advice." Never put a URL in the X text. Before posting, check vidiq_balance; if under 10 credits, skip X and tell Sunil (the plan refills 150 credits a month on the 26th).
(Do not use the old YouTube logins youtube_bota-milker / youtube_patrix-motory, which have no channel, or youtube_wanter-etym, which is SIXXAB AI.)

## Script shape: same structure as the Dec 3 clone draft, split in two

Sunil's saved voice `L7tT740N5q2sYIWMTehF`, speed 0.95, ~70–80 s.

**Morning (US focus)**
1. Clone open (≤4.5 s): "Hi, I'm Sunil." + the day's headline.
2. US close, line 1 (index/headline move).
3. US close, line 2 (other indexes, the reason, breadth).
4. One line: India + world.
5. Clone middle (≤4.5 s): "Now let's get practical: the ranges and the stocks our model is watching."
6. Ranges: Pivot SPY/QQQ zones as if/then scenarios.
7. Quant radar: top 5 US scores, "data, not a recommendation".
8. Next + Tide.
9. Clone close (≤9.5 s): one money takeaway + "Follow SIXXAB Money, register free at money.sixxab.com. Educational, not financial advice."

**Evening (India + rest of world)**
1. Clone open (≤4.5 s): "Hi, I'm Sunil." + the day's India headline.
2. India close, line 1 (Sensex, Nifty).
3. India close, line 2 (sectors, rupee, foreign flows if reported).
4. Asia close.
5. Clone middle (≤4.5 s): "Now, what the rest of the world is telling us."
6. Europe close + the world news that matters for India and for the next US session.
7. What to watch next (RBI, Fed, data) + Tide.
8. Clone close (≤9.5 s): one money takeaway + "Follow SIXXAB Money, register free at money.sixxab.com. Educational, not financial advice."

No India levels, no India stock names (SEBI). Captions carry the Tide M2 line, "Register free: money.sixxab.com" and "Educational, not financial advice".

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
