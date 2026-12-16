# The Hollow Theatre: content editor

**Live:** https://reigansander-cloud.github.io/hollow-theatre-editor/

A web page for writing the game's content. Google Sheet (the database) ⇄ Apps Script web app (`sheet/Code.gs`) ⇄ this site, on GitHub Pages.

The site holds no game text and no key. Each browser is linked once with the link and key from the sheet's **Hollow Theatre > Editor link and key** menu, and keeps them to itself.

- To update the site: commit here and `git push`.
- After new art: `node HollowTheatre/Tools/editor_art.mjs` from the project folder, then commit and push.
- `sheet_link.js` is private and never committed.
