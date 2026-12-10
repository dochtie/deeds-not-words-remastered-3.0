# Classroom Multiplayer Setup Guide

*Deeds Not Words: Remastered 3.0* supports **live 30-pupil classroom rooms** (with a 4-letter room code and Teacher Host Whiteboard Mode) as well as **Local Practice / Multi-Tab mode** with zero server setup.

## 1. Try Immediately (No Server Needed)
1. Click **Classroom Multiplayer** on the Title Screen (or Pause Menu).
2. Select **Local Practice & Multi-Tab**.
3. Click **Open Host Whiteboard** — you'll see your 4-letter Room Code (e.g. `VOTE`) and the full 600m×600m Edinburgh & London overview map.
4. Click **+5 Class Bots** to watch **Infection Tag**, **Live Class Grand March**, and **District Rally Blitz** run live on the board — or open a second browser tab and join the same Room Code!

---

## 2. Go Live for 30 School Chromebooks (Cloudflare Workers — 2 Minutes)
Because standard `wss://` over port 443 runs over HTTPS, Cloudflare Workers + Durable Objects passes virtually all UK school Wi-Fi filters and easily fits in Cloudflare's free/low-cost tier for a P7 class.

```bash
cd worker
npm install
npx wrangler login
npm run deploy
```

Wrangler will print your live URL, for example:
```text
https://dnw-multiplayer.<your-subdomain>.workers.dev
```

### Connecting the Game Automatically
- **Option A (No rebuild needed)**: Paste `wss://dnw-multiplayer.<your-subdomain>.workers.dev` once into the **Live Classroom Server** box inside the Classroom Multiplayer Lobby. When you click **Copy Join Link** on the Host Whiteboard, the join link automatically includes both `?room=XXXX&server=...` so pupils just click the Google Classroom link and jump straight in!
- **Option B (Bake into the live build)**: Set `VITE_MP_SERVER_URL=wss://dnw-multiplayer.<your-subdomain>.workers.dev` in your Cloudflare Pages / GitHub Pages build environment variables so every pupil connects automatically with just the 4-letter Room Code.

---

## 3. Classroom Mini-Games Included
- **Class City Free-Roam**: Everyone explores the 6 districts together, rides bikes/trams, and chants (`Space`).
- **Infection Tag (*Cops & Campaigners*)**: 1–3 pupils start wearing Victorian Bobby helmets. Tagged campaigners immediately switch into Bobbies and help hunt the remaining campaigners until time runs out!
- **Live Class Grand March**: Everyone assembles beneath the Assembly Arch (Royal Mile) and marches together across 5 landmarks to Parliament Square Steps, chanting (`Space`) in unison to fill the Class Unity bar and deliver the Petition!
- **District Rally Blitz**: 4 live street events pop up across the 6 districts at once — race to complete petition tables, banner drops, and soapbox rallies for points!
- **Host Whiteboard Mode**: Shows the whole city live on your smartboard with a 1-click switch to **3D City Flyover / Follow-a-Pupil Camera**!
