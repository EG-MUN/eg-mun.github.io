# EGYMUN

A website for Model UN conferences. Anyone can sign up, organize a conference (committees, topics, theme), take applications by role with open and close dates, allocate committee, country and role, give awards, publish results, and print badges from an uploaded design.

Live at https://rouka2008.github.io/Lifemun/ (GitHub Pages, main branch, root folder).

- `index.html`, `style.css`, `lifemun.js` and the chunk files are the built website.
- `src/` is the source. `npm run build` rebuilds `lifemun.js` and its chunks.
- `firestore.rules` controls who can read and change data (paste into Firebase console > Firestore > Rules).
