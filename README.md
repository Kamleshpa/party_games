# 🎉 Party Night

A party game app for get-togethers. The **TV shows the game** in its browser; everyone **plays on their phone** by scanning a QR code. Nothing to install.

| Game | What happens |
|---|---|
| 🎟️ **Tambola Night** | Housie with auto-generated tickets on each phone. A game-show announcer calls every number with a fun line, in **English or Hindi** (the Captain picks; English by default) ("Two and five… twenty-five! Quarter century — silver jubilee!", "Knock at the door — it's the in-laws, hide the snacks!") over a bhangra-style game-show beat, with hype lines, a halfway call, and a "somebody is ONE number away from Full House!" moment. Claim Early Five / Top, Middle, Bottom Line / Four Corners / Full House from the phone. A false claim = **BOGEY 🚨** + 3 numbers in jail. "Auto-mark" mode for kids. |
| 🎬 **Emoji Movie** | Emojis pop up one at a time on the TV — guess the film. Lock in early for more points, 2 hints per game, and the last 2 questions count double. Bollywood classics, 2000s hits, and a Kids & Hollywood pack. |
| 🎙️ **Filmy Dialogues** | The TV plays a famous Hindi film dialogue ("Kitne aadmi the?", "Mogambo khush hua!") — name the film. It plays once more with subtitles for anyone who missed it, and the answer shows the English meaning. **Song rounds** show a song title ("Chaiyya Chaiyya") and the Tambola host asks which film it's from. Mix, dialogues only, or songs only. The dialogues are read by an AI narrator, not taken from the films, and there are no song lyrics or song audio. |
| 🖼️ **Picture Abhi Baaki Hai** | A pixelated Bollywood movie scene on the TV, revealed in 5 steps. Two teams, ☕ **Team Chai** and 🥟 **Team Samosa**, take turns (the starting team alternates each picture). On its turn a team either tells the Captain, the **Quizmaster**, its answer, or asks to reveal more: each reveal makes the picture clearer and worth less (10, 8, 6, 4, then 2 points when it's clear). A wrong answer hands the same picture to the other team. From the 3rd step the release year shows as a hint. The Quizmaster's phone shows the answer (tap to peek) and has the Right / Wrong / Reveal more buttons; a mis-tap can be fixed. Players pick their team on their phone before the start, but nobody needs a phone except the Quizmaster: with no phone at all, the TV remote runs it (OK = reveal more, ◀ = right, ▶ = wrong). 322 films, mostly from 1990 onwards plus a few 70s and 80s blockbusters (Sholay, Deewaar, Mr. India…); play them all, just the 90s and classics, or 2000 and later. The pictures are scenes with several people where TMDB has one (308 films), never a still showing the film's name. They come from [TMDB](https://www.themoviedb.org) and load from TMDB's image server during the game. |
| 📼 **90s Kids Quiz** | Doordarshan, ads and jingles, cricket, Indipop, comics, gadgets. Multiple choice, True or False, and Guess the Year (a slider; the TV shows everyone's guesses on a number line). |
| 🃏 **Bank or Bust** | A push-your-luck card game played around the table, with an upbeat American game-show host calling every card (on by default; the Captain can switch it off). Everyone is dealt a card, then on your turn you **FLIP** one more card or **BANK** your points. Number cards run 0–12 (one 0, one 1, two 2s … twelve 12s); flip a number you already have and you **BUST 💥** (0 for the round). Collect **7 different numbers** for +15, and the round ends at once. Bonus cards +2 to +10 and ×2 (doubles your numbers). Action cards: 🔒 **Lock-In** (pick a player: they bank now and are out of the round), 🎯 **Triple Dare** (pick a player: they must flip 3 cards in a row), 🍀 **Lucky Clover** (saves you from one bust; a second one goes to another player). The deck is reshuffled each round (one deck per 6 players). First to 200 wins (or 100 / 150). The TV shows everyone's cards; players waiting their turn shout **FLIP IT** or **BANK IT** from their phones. |
| 🎲 **Ludo** | The classic board game on the TV, played in colour teams (🔴 Red, 🟢 Green, 🟡 Yellow, 🔵 Blue). Players pick a colour on their phone (or Auto splits everyone evenly into 2–4 teams); team members take turns being the **roller**, who rolls the dice on their phone and taps which token to move (each choice says what it does: bring a token out, capture, get it home, safe ⭐ square, or ⚠️ can be captured). Standard rules: a 6 brings a token out and rolls again, three 6s in a row end the turn, landing on another colour sends it back to base (not on ⭐ or start squares), capturing or getting home earns another roll, and you need the exact roll to get home. **Quick** (2 tokens each, the default) or **Classic** (4 tokens). Colours with no players are played by the computer. 20 seconds to roll or move, then it's done for you (the best move). The first team with every token home wins; the others are ranked by how far they got. No phones? The TV remote plays it: OK = roll, ◀ ▶ = choose a token, OK = move. |

Across the whole evening, players earn ⭐ party stars, shown on the lobby leaderboard.

**Background music** is generated live in the browser: an original desi game-show groove, so there's nothing to license. There's a chilled lobby track, the Tambola bhangra beat (it gets more intense near the end), and a ticking "thinking" track for the quizzes and Bank or Bust (it builds up when the player in the spotlight is at real risk of busting, or taking a Triple Dare). It dips automatically while the announcer talks. Turn it on or off with 🎵 on the TV, or from the Captain's phone.

## Playing

1. On the **TV browser** open `https://<your-app>.vercel.app/tv` and press **OK** on "Start the Party!" (this also turns on the sound).
2. Everyone scans the **QR code** (or opens the site and types the 4-letter code).
3. The **first person to join is Captain 👑**. They pick the game and its settings, start it, and get Pause / Skip / Lobby controls on their phone.
4. Phones can send reactions (😂🔥👏) that float up on the TV.

**TV remote (no Captain needed):** left/right to choose a game, **OK** to start, Play/Pause to pause, OK on the results screen to go back to the lobby. Press **down** to reach the 🎵 music and 🔊 sound buttons in the corner, and **OK** to switch them.

If the TV page gets refreshed, choose **"Continue last party"**. Scores, tickets and the current game come back, and phones reconnect on their own.

## Deploy to Vercel

```bash
git init && git add -A && git commit -m "Party Night"
# push to a GitHub repo, then in Vercel: Add New → Project → import the repo
```

Vercel auto-detects **Vite**, so there's nothing to configure. Or deploy from your laptop with `npx vercel`.

### How phones talk to the TV

- **Without setup: direct, phone to TV (peer-to-peer).** The TV browser runs the game, and phones connect to it directly over WebRTC. It only works reliably when **every phone is on the same home Wi-Fi as the TV**. Phones on mobile data or guest Wi-Fi often get stuck on "Connecting…". The phone then shows a "Can't reach the TV" screen with tips.
- **Recommended for parties: Ably relay (free).** Everyone connects through Ably's servers, so any network works (Wi-Fi, guest Wi-Fi, mobile data), and it's kinder to smart-TV browsers too:
  1. Sign up at ably.com (the free plan is plenty), and create an app with any name.
  2. Open the app's **API Keys** tab and copy the root key (it looks like `abc123.def456:xyz…`).
  3. In Vercel → your project → **Settings → Environment Variables**, add `ABLY_API_KEY` = that key, then **redeploy** (Deployments → ⋯ → Redeploy).
  4. Refresh the TV page. On phones, the connecting screen now says "Connection: relay".

  To test the relay locally, put `ABLY_API_KEY=…` in a `.env.local` file (it's git-ignored) and run `npm run dev`.

### Party password (keep strangers out)

Anyone who finds the link could otherwise open the game, or host their own party on your site. To lock it:

1. In Vercel → your project → **Settings → Environment Variables**, add `PARTY_PASSWORD` = a password used only for this game (case and spaces don't matter). A number such as a 5-digit PIN works too, and it's easy to type with the TV remote's number keys. Then **redeploy** (Deployments → ⋯ → Redeploy).
2. Open `/tv` on the TV. It asks for the password once, then remembers the TV for a year.
3. Guests just **scan the QR code**: it carries an access key (not the password), so phones skip the password page. Anyone typing the address by hand gets the password page.

Without the password, nothing loads: no game, no lobby, no Ably relay. Change the password to lock everyone out again, including anyone holding an old photo of the QR code. Delete the variable (and redeploy) to open the site again. The check runs on Vercel's servers (`middleware.ts`), so `npm run dev` stays open.

After every deploy, **refresh the TV page** (choose "Continue last party"). If the TV is still on an older version, phones show a warning banner.

If the TV browser still struggles, open `/tv` on a laptop connected to the TV with HDMI, or on a Fire TV Stick / Chromecast with Google TV browser.

## Developing

```bash
npm install
npm run dev          # http://localhost:5173
npm test             # engine tests (tickets, claims, scoring)
npm run build
```

**Test on one computer without phones:** open `http://localhost:5173/tv?net=local&bots=8` (8 bot players auto-play). Then open phone tabs at `http://localhost:5173/?r=CODE&net=local&p=1` (use `p=2`, `p=3`… for more players).

### Adding your own content
Question pools: Emoji Movie 380 films, 90s Kids Quiz 456 questions, Filmy Dialogues 50 dialogues + 457 songs, Picture Abhi Baaki Hai 322 films.

**No repeats:** the TV remembers every question it has shown (in its browser storage, kept across parties), so restarting a game or starting a new party picks questions nobody has seen yet. Once a pool runs out, the ones shown longest ago come back first. To start over, clear the site data for the game in the TV browser.

- Emoji movies: `src/games/emoji/data.ts`
- Quiz questions: `src/games/quiz/data.ts` (for multiple choice, put the correct answer **first**; options get shuffled)
- Film dialogues and songs: `src/games/filmy/data.ts`. Add the film to `FILMS` too (its year and stars are the hint). Wrong options are films from about the same years. Then regenerate the voice clips.
- Tambola calls and announcer lines: `src/games/tambola/calls.ts`. After editing, regenerate the voice clips (see below). Only the lines you changed get re-recorded.
- Bank or Bust host lines: `src/games/bust/host.ts`. Each key is a pool of takes and one plays at random. Regenerate the voice clips after editing.
- Picture Abhi Baaki Hai films: `src/games/blur/movies.ts` (title and year only). Then run `npm run gen:stills` to look up their stills on TMDB. It needs your own free TMDB key in `.env.local` (`TMDB_API_KEY=…`, from themoviedb.org → Settings → API); the key is only used by that script, not by the game. Only new films are looked up. It writes `src/games/blur/stills.json` (image paths and lead cast, no pictures), and lists any film it couldn't find or that has no stills without text. If it picks the wrong film, pin it with `id:` (the TMDB movie id) in `movies.ts`. Then, on a Mac, run `npm run pick:scenes`: it has macOS's built-in Vision framework look at each new film's stills (read into memory from TMDB, never saved) and keeps the ones showing several people, skipping any that show the film's name or a watermark. Films where every still shows the title sit out the game. Commit `movies.ts` and `stills.json`.

## Making the announcer sound like a real person

The Captain chooses the Tambola host's language in the game settings ("Host speaks"):
- **English** (default): a zany game-show commentator who reads the same jokes the TV shows (`FUN`, `LINES_EN` in `calls.ts`). Clips: `public/audio/tambola-en`.
- **Hindi**: an original comic Delhi tapori host; only the number call itself is in English (`SPOKEN`, `LINES`). Clips: `public/audio/tambola`.

The TV screen always shows the English lines. The Hindi host also introduces the Filmy Dialogues song rounds, and a dramatic narrator reads the film dialogues (a woman's voice for lines a woman says in the film).

Bank or Bust has its own host: an original, high-energy American family game-show host with a neutral General American accent (`BUST_LINES` in `src/games/bust/host.ts`). Clips: `public/audio/bust`. The lines never use names, so they can be recorded ahead of time.

The clips in `public/audio` are pre-recorded. The free fallback uses the Mac's built-in voice, which sounds flat. For the real thing, record them once with OpenAI's voice, which follows the acting directions in `scripts/gen-audio.mjs` (PERSONA for the Hindi host, PERSONA_EN for the English host, PERSONA_BB for the Bank or Bust host, DIALOGUE for the narrator). Everything together is about 45,000 characters and costs around a dollar.

1. Get an API key at platform.openai.com → API keys (the account needs a little prepaid credit).
2. Put it in a file called `.env.local` in the project folder. That file is git-ignored, so the key never goes to GitHub or Vercel:
   ```
   OPENAI_API_KEY=sk-...
   ```
3. Record:
   ```bash
   npm run gen:audio
   ```
4. Commit and push `public/audio`, and Vercel serves the new voice. Refresh the TV page.

If it stops part-way (network, rate limit), run it again: it resumes, and the game keeps the old voice until a run completes. To try a different host voice, add `OPENAI_VOICE=ash` in front of the command for the Hindi host (default `echo`; others: `verse`, `ballad`, `coral`, `sage`), `OPENAI_VOICE_EN=verse` for the English host (default `ash`), or `OPENAI_VOICE_BB=ash` for the Bank or Bust host (default `verse`). For the dialogue narrators use `FILMY_VOICE=ash` and `FILMY_VOICE_F=nova` (defaults `onyx` and `coral`). Only clips whose voice or text changed get re-recorded; `DRY=1` shows what would be recorded without recording anything. ElevenLabs also works: put `ELEVENLABS_API_KEY` and `ELEVENLABS_VOICE_ID` in `.env.local` and run with `VOICE_PROVIDER=elevenlabs`.

### Layout
```
src/host/room.ts            game server (runs in the TV browser)
src/net/                    transports: peer (WebRTC), ably (relay), local (testing)
src/games/tambola|emoji|quiz|filmy|bust|blur|ludo  engines, TV screens, phone screens, content
src/games/common/           shared question-game engine + screens
src/tv/  src/phone/         app shells (lobby, join, captain controls)
api/realtime-token.js       optional Ably token endpoint (Vercel function)
middleware.ts               optional party password (runs on Vercel before every page)
```

Movie stills in Picture Abhi Baaki Hai come from TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.
