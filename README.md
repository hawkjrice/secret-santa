# Secret Santa — online multiplayer version

## What it includes
- Shared rooms, join-by-link, shared participant roster
- Creator-only game settings and draw controls
- Random derangement (nobody draws themselves)
- Secret recipient API response authenticated by a participant token
- Node/Express server + Supabase database

## Deploy (free-tier services; providers can change their limits)
1. Create a Supabase project at https://supabase.com
2. In Supabase SQL Editor, run the contents of `supabase.sql`.
3. In Project Settings > API, copy Project URL and the `service_role` secret key.
4. Push this folder to a GitHub repository.
5. On https://render.com, create a **Web Service** from that repository.
   - Build command: `npm install`
   - Start command: `npm start`
   - Add environment variables `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.
6. Open the Render URL, create a room, and share the room link with friends.

## Notes
- Do not publish the Supabase service-role key or put it in `public/`.
- This is a compact MVP; Render free services may sleep, and free database plans have quota/retention limits.
- A participant token is stored in that browser's localStorage. Each person should use their own device/browser and not share the token.
