# Classroom Multiplayer Setup Guide

*Deeds Not Words: Remastered 3.0* supports **live 30-pupil classroom rooms** (with a 4-letter room code and Teacher Host Whiteboard Mode) as well as **Local Practice / Multi-Tab mode** with zero server setup.

## 1. Try Immediately (No Server Needed)
1. Click **Classroom Multiplayer** on the Title Screen (or Pause Menu).
2. Select **Local Practice & Multi-Tab**.
3. Click **Open Host Whiteboard** — you'll see your 4-letter Room Code (e.g. `VOTE`) and the full 600m×600m Edinburgh & London overview map.
4. Click **+5 Class Bots** to watch **Infection Tag**, **Live Class Grand March**, and **District Rally Blitz** run live on the board — or open a second browser tab and join the same Room Code!

---

## 2. Go Live for 30 School Chromebooks (built in — nothing to paste)
Open the game at **https://deeds.mrwilliams.co.uk/**, click **Classroom Multiplayer**, enter the **Teacher Password**, then **Open Host Whiteboard**. Pupils open the same address and type the 4-letter Room Code (or click the **Copy Join Link** you share in Google Classroom). They need no password.

The live server is built in. It runs over standard `wss://` on port 443, which passes virtually all UK school Wi-Fi filters.

**Up to 3 class games at once, and only teachers can host:**
- Hosting a live game needs the teacher password. The server checks it; the game remembers it on the teacher's computer after the first time.
- Each game has its own Room Code, pupils and mini-games: up to **3** run side by side (for example three classes, or one class split into three groups). A 4th is refused, and the message lists the codes in use.
- Reopening a code that is running (after a refresh, or on a second screen) rejoins that game, even when all 3 are in use.
- Pupils can only join a Room Code that is running. With no game running, they are told to wait for their teacher.
- When a teacher exits the Host Whiteboard (or their computer drops off), their game waits **1 minute** for them to come back, then closes: its pupils are told the game has ended, and the slot is free again.
- **Local Practice & Multi-Tab** mode needs no password: it only runs inside one browser, so it cannot affect the class games.

| Piece | Where it runs | How it updates |
|---|---|---|
| The game | Cloudflare Pages project `deeds-not-words-3` (deeds.mrwilliams.co.uk) | Automatically on every push to `main`. Other branches get preview links. |
| Multiplayer relay | Cloudflare Worker `dnw-multiplayer` (`worker/wrangler.jsonc`), routed at `deeds.mrwilliams.co.uk/ws`, one Durable Object for all the class games | Automatically, by the same Pages build (`scripts/cloudflare-pages-build.sh`), so it always matches the game. |

Production builds get the relay address from `.env.production` (`VITE_MP_SERVER_URL=wss://deeds.mrwilliams.co.uk`), so the game and every preview link connect to it without anyone pasting anything.

**Changing the teacher password:** Cloudflare dashboard → Workers & Pages → `dnw-multiplayer` → Settings → Variables and Secrets → `HOST_PASSWORD`, or `npx wrangler secret put HOST_PASSWORD -c worker/wrangler.jsonc`. It takes effect straight away.

**Run it locally:** put `HOST_PASSWORD=anything` in `worker/.dev.vars` (git-ignored), run `npm run dev:relay` (relay at `http://localhost:8787`), and in another terminal `VITE_MP_SERVER_URL=ws://localhost:8787 npm run dev`. (Plain `npm run dev` has no relay: use Local Practice there.)

**Using a different relay:** type its address into the **Live Classroom Server** box, or add `?server=wss://…` to the link. Clear the box to go back to the built-in server.

---

## 3. Classroom Mini-Games Included
- **Class City Free-Roam**: Everyone explores the 6 districts together, rides bikes/trams, and chants (`Space`).
- **Infection Tag (*Cops & Campaigners*)**: 1–3 pupils start wearing Victorian Bobby helmets. Tagged campaigners immediately switch into Bobbies and help hunt the remaining campaigners until time runs out!
- **Live Class Grand March**: Everyone assembles beneath the Assembly Arch (Royal Mile) and marches together across 5 landmarks to Parliament Square Steps, chanting (`Space`) in unison to fill the Class Unity bar and deliver the Petition!
- **District Rally Blitz**: 4 live street events pop up across the 6 districts at once — race to complete petition tables, banner drops, and soapbox rallies for points!
- **Turf War (*Suffragists vs. Suffragettes*)**: Automatically splits the class into Team Suffragist (Red) and Team Suffragette (Purple). Chalking (`[C]`), tossing flyers (`[G]`), and chanting (`[Space]`) capture all 6 districts in real time on the Whiteboard!
- **Stop the Press! (*Golden Dispatch*)**: Grab the glowing Extra Edition Dispatch Bag in Market Square to score points every second—any classmate who catches you snatches it right off you!
- **King of the Soapbox**: Hold the glowing Soapbox Stage and chant (`[Space]`) for bonus points before Constables converge and the stage leaps to a new district every 30 seconds!
- **Safety Bicycle Display (*Bike Tricks*)**: Every pupil is lent a Safety Bicycle. Hold `[Shift]` to wheelie, tap `[C]` for a 360, `[Q]` for a stoppie, and `[E]` to hop. Tricks score only while riding fast enough, and the highest score at the bell wins!
- **Hide and Seek (*The Secret Meeting*)**: One side hides, the other seeks, on foot. Hiders hold `[Shift]` and stand still to tuck away (seekers must walk right up to them). Walking in the open is much easier to find. Hiders earn points for every second they stay unfound; seekers earn points for each find. Seekers win if everyone is found before the bell. Hiders win if anyone is still tucked when time runs out. The seeker count follows **Start Bobbies**.
- **Host Whiteboard Mode**: Shows the full city live on your smartboard with a 1-click switch to **Fog-Free 3D City View** (`🎯 Action Cam`, `🏙 Overview`, or follow any pupil!).
