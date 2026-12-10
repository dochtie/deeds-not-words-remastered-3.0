# Classroom Multiplayer Setup Guide

*Deeds Not Words: Remastered 3.0* supports **live 30-pupil classroom rooms** (with a 4-letter room code and Teacher Host Whiteboard Mode) as well as **Local Practice / Multi-Tab mode** with zero server setup.

## 1. Try Immediately (No Server Needed)
1. Click **Classroom Multiplayer** on the Title Screen (or Pause Menu).
2. Select **Local Practice & Multi-Tab**.
3. Click **Open Host Whiteboard** — you'll see your 4-letter Room Code (e.g. `VOTE`) and the full 600m×600m Edinburgh & London overview map.
4. Click **+5 Class Bots** to watch **Infection Tag**, **Live Class Grand March**, and **District Rally Blitz** run live on the board — or open a second browser tab and join the same Room Code!

---

## 2. Go Live for 30 School Chromebooks (built in — nothing to paste)
Open the game at **https://beta.mrwilliams.co.uk/**, click **Classroom Multiplayer**, then **Open Host Whiteboard**. Pupils open the same address and type the 4-letter Room Code (or click the **Copy Join Link** you share in Google Classroom).

The live server is part of the game itself: one Cloudflare Worker (`deeds-not-words-3`, configured in `wrangler.jsonc`) serves the game and the multiplayer relay at `wss://beta.mrwilliams.co.uk/ws`, with one Durable Object per room code. The lobby connects to its own address automatically, so there is no Worker URL to deploy or paste. It runs over standard `wss://` on port 443, which passes virtually all UK school Wi-Fi filters.

**How it deploys:** Cloudflare Workers Builds is connected to this repository. Every push to `main` runs `npm run build` and `npx wrangler deploy`, which updates the game and the relay together. To deploy by hand: `npx wrangler login`, then `npm run deploy`.

**Run it locally:** `npm run dev:worker` builds the game and serves it with the relay at `http://localhost:8787`. (`npm run dev` is the plain Vite dev server with no relay: use Local Practice there.)

**Using a different relay:** type its address into the **Live Classroom Server** box, add `?server=wss://…` to the link, or build with `VITE_MP_SERVER_URL=wss://…`. Clear the box to go back to the built-in server.

---

## 3. Classroom Mini-Games Included
- **Class City Free-Roam**: Everyone explores the 6 districts together, rides bikes/trams, and chants (`Space`).
- **Infection Tag (*Cops & Campaigners*)**: 1–3 pupils start wearing Victorian Bobby helmets. Tagged campaigners immediately switch into Bobbies and help hunt the remaining campaigners until time runs out!
- **Live Class Grand March**: Everyone assembles beneath the Assembly Arch (Royal Mile) and marches together across 5 landmarks to Parliament Square Steps, chanting (`Space`) in unison to fill the Class Unity bar and deliver the Petition!
- **District Rally Blitz**: 4 live street events pop up across the 6 districts at once — race to complete petition tables, banner drops, and soapbox rallies for points!
- **Host Whiteboard Mode**: Shows the whole city live on your smartboard with a 1-click switch to **3D City Flyover / Follow-a-Pupil Camera**!
