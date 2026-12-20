# Sara live videos (optional)

Put up to 3 short looping clips here to make the 📹 video call feel real:

- `idle.mp4` — calm listening loop (Sara looking at camera, subtle motion)
- `talking.mp4` — speaking loop (played while her voice reads a reply)
- `smile.mp4` — reserved for greetings / smiles (wired when needed)

Specs that work well: 720x1280 (9:16), H.264, no audio track needed (played muted),
each 3-8 seconds, < 8 MB.

How it works:
- `src/video-call.js` tries `src/videos/idle.mp4` on call start and
  `talking.mp4` while she speaks. If a file is missing, the call silently
  falls back to the Ken Burns avatar — nothing breaks.
- Files in `src/` ship with the generator when saved, so they work for every
  visitor on every device. Keep them small: they count toward the 2 GB quota.
