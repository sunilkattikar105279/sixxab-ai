# SIXXAB Money daily briefs: playbook (v2, from Dec 3, 2026)

Two briefs a day. Both are education first, built for audience growth and connection, and both drive free
registration at https://money.sixxab.com (education-focused AI money agents).

| Brief | Publish | Build starts | Focus |
|---|---|---|---|
| US Brief (morning brief) | 8:00 AM CT, weekdays | 7:30 AM CT | US markets ~80% (last US close, futures, the one critical news story behind the move), ~20% India + world in one line each |
| India · Asia · Europe Brief (evening brief) | as soon as it passes QA, ~6:45 PM CT, weekdays (Mon–Fri) | 6:00 PM CT, after the US close (Sunil, Dec 4) | India close (Sensex/Nifty, sectors, rupee, FII flows if reported) + Asia/Europe close + the global news that matters for India and for tomorrow's US open |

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

**US Brief (morning brief)**
1. Clone open (≤4.5 s): "Hi, I'm Sunil." + the day's headline.
2. US close, line 1 (index/headline move).
3. US close, line 2 (other indexes, the reason, breadth).
4. One line: India + world.
5. Clone middle (≤4.5 s): "Now let's get practical: the ranges and the stocks our model is watching."
6. Ranges: Pivot SPY/QQQ zones as if/then scenarios.
7. Quant radar: top 5 US scores, "data, not a recommendation".
8. Next + Tide.
9. Clone close (≤9.5 s): one money takeaway + "Follow SIXXAB Money, register free at money.sixxab.com. Educational, not financial advice."

**India · Asia · Europe Brief (evening brief)**
1. Clone open (≤4.5 s): "Hi, I'm Sunil." + the day's India headline.
2. India close, line 1: **Nifty 50 first, then Sensex.**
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

## Sunil's rules from Dec 3 evening (apply to both weekday briefs)

- **Names:** "US Brief" (morning) and "India · Asia · Europe Brief" (evening). Use them in the kicker
  ("SIXXAB MONEY · US BRIEF" / "SIXXAB MONEY · INDIA · ASIA · EUROPE BRIEF"), the lower-third, captions and YouTube titles
  ("<headline> | India · Asia · Europe Brief Dec 4 #Shorts").
- **Length and pace:** under 100 s total, delivered slowly: voice speed 0.9, 0.35 s gaps between lines, short sentences.
- **One clone look, three times.** Every clone shot in a brief uses the SAME look: Sandie (a South Asian man, Sunil's clone)
  in a dark navy polo against a neutral grey studio backdrop. Pass Sandie's saved image as firstFrameUrls for all three
  clips, with the same prompt ("the same man as the first frame, same navy polo, same grey studio backdrop, facing the
  camera, speaking clearly, natural mouth movement, minimal head motion"). The voice is always Sunil's
  (L7tT740N5q2sYIWMTehF). This replaces the old six-rotating-looks rule.
- **India market cycle, done properly (evening brief).** Before writing, analyse the Nifty 50 itself and pick `stage_now`
  from the cycle stages on that evidence, not from the US brief. Gather and show on a "Cycle check" card, all verified:
  Nifty close and % change; distance from its 52-week high and low; above/below its 50-day and 200-day averages;
  India VIX; advance/decline breadth; FII and DII net flows; the rupee. Say the stage in the script
  ("Our cycle agent Epoch marks the Nifty in <stage>") and why, in one plain sentence. Education only: no entry, stop or
  target levels, no support/resistance calls, no stock names (SEBI).
- **Agents.** Name the SIXXAB agents who did the work as their cards appear (Tape for prices, Sigma for breadth and sectors,
  Epoch for the cycle, Macro for the calendar, Tide for liquidity) and say once that these are SIXXAB Money's AI agents.
- **Close / CTA:** "Learn money and markets with our AI agents: register free at money.sixxab.com. Educational, not
  financial advice." Captions say "Register free for money and markets education: money.sixxab.com".

## India · Asia · Europe Brief: same structure as the US Brief (Sunil, Dec 4)

Sunil approved the Dec 4 US Brief ("this looks great") and asked for the same structure in the evening brief.
Template: daily-brief/am-1204/story.json. Nine lines, under 100 s, Sunil's voice at 0.9, one studio clone look:
1. Clone open (≤4.5 s): "Hi, I'm Sunil." + the Nifty headline.
2. Tape: India close: Nifty 50 first, then Sensex (close, % change, streak).
3. Why it moved + Sigma: sectors, the day's India story (RBI, rupee, foreign flows) and breadth.
4. One short line each: Asia close and Europe close / world news that matters for India and the next US session.
5. Clone middle (≤3 s): "Now, the market cycle our AI agents are watching."
6. Epoch cycle check (replaces Pivot ranges): Nifty's stage on the cycle and the evidence (vs 52-week high/low,
   50/200-day averages, India VIX, breadth, FII/DII flows). No entry/stop/target or support/resistance levels.
7. Quant radar: top 5 Nifty stocks by SIXXAB score from /api/screener?market=IN (Sunil's decision, Dec 4: see
   "India top stocks radar"), "screen data, not a recommendation".
8. Macro + Tide: what to watch next (RBI, Fed, data) and the Tide M2 score.
9. Clone close: "Learn money and markets with our AI agents. Register free at money.sixxab.com. Educational, not
   financial advice."

## Opening title box + top hooks (Sunil, Dec 4; both weekday briefs)

Every brief opens with a boxed title, the date and time, and the day's top 3 hooks as highlighted gold chips,
shown over the first clone shot (line 0) together with the name lower-third.
- Add to story.json: "opener": {"title": "US BRIEF" or "INDIA · ASIA · EUROPE BRIEF",
  "when": "FRI DEC 4, 2026 · 8:00 AM CT" (8:00 PM CT for the evening brief), "hooks": [3 short ALL-CAPS hooks, ≤22 chars]}.
- Render it in the workbench: `python3 daily-brief/opener.py story.json opener.png` (FONT_HEAD/FONT_BODY env as for render.py).
- Composite: overlay opener.png with enable='between(t,0,<end of line 0 + 0.1>)', after the clone overlay and with the lower-third.
- Title box sits at the top and carries the company website (money.sixxab.com) in a white pill under the date and time;
  hook chips sit just above the lower-third, so the face stays clear.

## Clone shirt colour follows the market (Sunil, Dec 4; both weekday briefs)

Always the Sandie clone (characterId cmttb17k30001gm0avmxsx8h6, Sunil's clone) with Sunil's voice at speed 0.9, as in
the approved Dec 4 US Brief. ONE look in all three shots of a brief, but the polo colour is set by the market stage
that brief reports (US Brief: S&P 500 stage_now; India · Asia · Europe Brief: Nifty stage_now from Epoch):

| Market | Cycle stages (render.py names) | Polo colour (prompt words) |
|---|---|---|
| Bearish | Breakdown, Fear & capitulation | dark red (deep maroon-red) |
| Accumulation | Despair, Bottom fishing, Accumulation, Shake-out | blue (royal blue) |
| Bullish | Trend emergence, Momentum building, First sentiment extreme, Bear trap, Renewed optimism, FOMO | green (emerald green) |
| Distribution | Euphoria, Shoot across, Bull trap, The lower high | light red (salmon / light coral red) |

Clone prompt (replace <COLOUR>): "Portrait 9:16. A South Asian man with short black hair and a groomed goatee, wearing
a plain <COLOUR> polo shirt, seated against a plain neutral grey studio backdrop, medium close-up, soft even studio
light. He faces the camera and talks continuously from the very first frame, natural mouth movement, minimal head
motion, mouth unobstructed. Photoreal, steady camera." Use characterId (not firstFrameUrls). Decide stage_now first,
then start the three clips with the same colour; the QA check confirms the colour. Caption line:
"Today's shirt colour = market mood: <Bearish / Accumulation / Bullish / Distribution>."

## Opening history chart: last cycle top → today (Sunil, Dec 4; India · Asia · Europe Brief)

The first part of the brief (lines 1–4, before the clone middle) shows the Nifty's REAL path from the last cycle top
(higher high) to today; the cycle diagram ("next cycle", with YOU ARE HERE) is drawn in the second part (Epoch's line).
- Data (Composio workbench): `https://query1.finance.yahoo.com/v8/finance/chart/%5ENSEI?range=2y&interval=1d`
  (User-Agent header). Top = highest close in the window; keep every 3rd close from the top to today plus the top,
  the lowest close after the top and today's verified close (append today if Yahoo hasn't updated yet).
- story.json: "history": {"label": "NIFTY 50 · LAST CYCLE", "sub": "Higher high (<date>) → cycle low (<date>) → today",
  "start_line": 1, "end_line": 4, "series": [[date, close], ...], "marks": [{"date", "text", "color", "dx"/"dy"}]}
  Marks: the higher high (red), major lows (orange/teal), today (gold). render.py then starts the cycle diagram at
  line end_line + 1 automatically (override with "cycle_line").
- Use the history as evidence for Epoch's stage call (distance from the top, from the cycle low, higher/lower lows).
- render.py now draws the old "two paths" scene only when the story has a "paths" card.

## India top stocks radar (Sunil's decision, Dec 4)

Sunil was told that SEBI generally treats named-stock ratings published without research-analyst registration as
investment advice, and chose to show them anyway ("Show top stocks now"). This replaces the old "no India stock names"
rule for the radar ONLY:
- Line 7 of the India · Asia · Europe Brief = Quant radar (kind "radar") of the top 5 Nifty stocks by composite score from
  /api/screener?market=IN on the latest READY production deployment, with a one-line note from each stock's factors.
- On-screen source line and narration: "screen data, not a recommendation". Caption adds: "Ratings are screen data from
  SIXXAB Money's AI agents, not a recommendation to buy or sell. Educational, not financial advice."
- Still NO India entry, stop, target, support or resistance levels (the screener itself hides them: allowLevels false),
  no "buy", "sell" or "accumulate" words, no return promises.
- Sector colour for the day can still come from the screener's sector mix in the Sigma line.

## Weekend Brief: same design rules, consolidated week + next week's plan (Sunil, Dec 4)

Sunday 9:00 AM CT (build 6:30 AM). Same look and rules as the weekday briefs: opening title box with date/time,
3 hook chips and money.sixxab.com; Sandie clone three times in ONE look, polo colour from the S&P 500 stage (the
weekend's lead market); Sunil's voice at 0.9, GAP 0.35; agents named; under 100 s; free education close; six
destinations including X (no link). Template: daily-brief/am-1204/story.json + this section.
Opening history chart (lines 1–3): the S&P 500's real path from its last cycle top to Friday (Yahoo ^GSPC, same recipe
as the Nifty one), then the cycle diagram in Epoch's line.
Nine lines:
1. Clone open: "Hi, I'm Sunil. Here's your week in markets, and how to prepare for the next one." + the headline.
2. Tape: US week: S&P 500, Nasdaq, Dow weekly % and Friday close; the week's main driver.
3. Tape: India week: Nifty 50 then Sensex weekly %; RBI / rupee / foreign flows.
4. Asia + Europe week in one line each; macro movers (payrolls, 10-yr, oil, gold, bitcoin), verified.
5. Clone middle: "Now, next week's plan, and how to prepare."
6. Epoch: S&P 500 stage on the cycle (and the Nifty's stage in one clause), with the evidence.
7. Macro: next week's calendar (dates and times CT): Fed decision, CPI/inflation, big earnings, India data.
8. Preparedness: Pulse (risk), Spread (credit) and Tide (liquidity) scores from money.sixxab.com, plus Pivot's SPY
   if/then zones for the week. Education framing: "if this, then watch that", no calls.
9. Clone close: "Learn money and markets with our AI agents. Register free at money.sixxab.com. Educational, not
   financial advice."
Title box: {"title": "WEEKEND BRIEF", "when": "SUN <DATE> · 9:00 AM CT", "hooks": ["<week headline>", "<India>", "<next week's big event>"]}.
Kicker "SIXXAB MONEY · WEEKEND BRIEF"; lower-third "SUNIL KATTIKAR / SIXXAB MONEY · WEEKEND BRIEF · <DATE>".
YouTube title "<headline> | Weekend Brief <Mon D> #Shorts". Save weekend-brief/wk-<MMDD>/story.json.

### Weekend Brief additions: week's picks, how they are picked, follow + register (Sunil, Dec 4)

- **Week's picks (new line, after Preparedness):** Quant radar of the top 5 US stocks (/api/screener?market=US) and
  the top 5 Nifty stocks (/api/screener?market=IN) by SIXXAB composite score, as two radar cards. Narrate the names,
  "screen data, not a recommendation". No India levels, no buy/sell wording.
- **How the picks are selected (one sentence, spoken + shown on the radar's source line):** "Our Quant agent scores
  every stock from 0 to 10 on seven factors: trend alignment across timeframes, breaks and momentum, accumulation or
  distribution, business performance, news tone, industry strength, and the market regime; the top five composite
  scores make the list." (India has no fundamentals/news factors in the screener: say "up to seven factors".)
- **Close / CTA:** "Follow SIXXAB Money on Instagram, YouTube, LinkedIn, Facebook and X, and register free at
  money.sixxab.com to learn money and markets with our AI agents. Educational, not financial advice."
  Caption ends with the handles: Instagram @sixxab_money · YouTube @sixxab-money · Facebook "Sixxab money" ·
  LinkedIn Sunil Kattikar · X @sunilkattikar · Register free: money.sixxab.com.
- The weekend brief may run 10 lines; keep it under 100 s by keeping each line short.

