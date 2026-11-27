# LIFEMUN

A website for Model UN conferences. Anyone can sign up, organize a conference (committees, topics, theme), take applications, allocate committee / country / role, give awards, publish results, and print badges from an uploaded design.

- `docs/` is the website that gets published (GitHub Pages serves this folder).
- `src/` is the source code. Run `npm run build` to rebuild `docs/js/`.
- `firestore.rules` controls who can read and change data. Paste it into Firebase console > Firestore > Rules.
- `src/config.js` holds the Firebase project settings.

Local testing: `npm run dev` starts the Firebase emulators, then serve `docs/` (for example `python3 -m http.server -d docs 5173`).
