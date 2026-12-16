# The Hollow Theatre: content editor

**Live:** https://reigansander-cloud.github.io/hollow-theatre-editor/

A web page for writing the game's content. Google Sheet (the database) ⇄ Apps Script web app (`sheet/Code.gs`) ⇄ this site, on GitHub Pages.

The site comes with the sheet's link and key (`sheet_link.js`), so it opens ready to use, and anyone who has the address can read and change the sheet. To shut the door: **Hollow Theatre > Change the key** in the sheet, then put the new key in `sheet_link.js` and push.

- To update the site: commit here and `git push`.
- The hex diagram is drawn by `diagram.js` and kept in the **Hex diagram** column as words with coordinates.
- After new art: `node HollowTheatre/Tools/editor_art.mjs` from the project folder, then commit and push.
