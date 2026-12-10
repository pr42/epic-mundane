# Epic Narrator: 60-second stage pitch

**Before going on stage:** open `/wall` on the projector, click "start the show", and have the QR code visible.

---

**[0:00, hook]**
"Raise your hand if anything exciting happened to you today."
*(pause)*
"Exactly. Nothing did. Which is why we built **Epic Narrator**."

**[0:10, live demo]**
"Give me the most boring thing you did today." *(Take one from the crowd, type it in, hit Narrate.)*
"Claude is writing an overdramatic script, and ElevenLabs is giving it a movie-trailer voice…"
*(Audio plays. Let it land. Laugh with them.)*

**[0:30, the reveal]**
"And while you were listening, Claude **hand-drew a cartoon** for it, in raw SVG, synced to the audio." *(Animation pops in and replays.)*

**[0:40, Supabase]**
"Under the hood, it's all Supabase:
- an **Edge Function** chains Claude and ElevenLabs, and keeps drawing in the background after it responds
- **Storage** holds the voice
- **Postgres with RLS** holds every film
- **Realtime** puts everything you make on this live wall
- and an **RPC** counts your applause."

**[0:52, call to action]**
"Scan the QR code. Narrate your own boring moment. Most-clapped film wins. **And vote for us.**"

---

## Backup plan
- If the network or API is slow, click a card on the wall to replay a film that's already made.
- Seed 3 or 4 good ones before the demo. These prompts work well:
  - "Trying to exit vim"
  - "Deploying to production on a Friday"
  - "The last slice of pizza at a hackathon"
  - "Pressing the elevator button that's already lit"
