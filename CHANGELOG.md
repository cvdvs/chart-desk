# What changed

## Next

- **Folders in the sidebar**: inside each section people sit in folders, and a folder can hold
  folders. The first tag someone has is their folder, so the tags you already use are your folders
  now, open until you close them. `family/cousins` is a folder inside Family, and the dashboard's
  tag filter and the exports find the cousins under `family` too. Drag people and folders where you
  want them. The folder button on a section makes a new one; ⋯ on a folder renames it, adds one
  inside or removes it.
- **Right-click someone in the sidebar** to edit, move or remove them. On a phone, press Edit on
  their page. Remove asks first and offers Undo, and the file waits in `data/trash` with its notes
  and journal. It takes the place of Delete profile on the Export tab. If Remove does nothing in
  your Mac window, run `mac/build.sh` again.
- For scripts: `POST /api/profiles/restore` brings back someone who was removed, and `?tag=` finds
  the folders inside a tag as well. Tags written by hand are tidied when a file is read, so
  “Family” and “family” are one.
- **Calculator**: what you type in the save dialog isn't lost when the page reloads, closes or
  crashes. The dialog opens again by itself with your words in it. Until you save or cancel, they
  wait in your browser, thirty days at most.

## 1.1.0

New:

- **The Sky**: the real sky over any place, at any moment from 1800 to 2399, or over someone's
  birth. It opens over Ujjain until you keep another place as your home.
- **Journal**: a person's life along the Vimshottari dashas, with your own note on any period.
- **Calculator**: gematria in 22 ciphers, with a free dictionary and your own books and notes.
- **On a date**, under Compatibility: one day read from two charts.
- A date and time for the dashboard's sky, a deeper night theme, and a sidebar that hides (⌘\,
  or Ctrl+\).
- On a Mac, the app's own window can pick files, and it asks before it deletes someone. Run
  `mac/build.sh` again to get it.

**Chara Dasha dates can be different from the ones you had.** Three of K.N. Rao's rules now follow
his *Predicting through Jaimini's Chara Dasha*: which way the sub-periods run (pp. 36–37), and
which lord counts for Scorpio and Aquarius when one of the two is at home (p. 44) or both are away
(pp. 44 and 73). The first two came with the update just before this one. If you wrote down Chara
Dasha dates before, look them up again.

Smaller things: the days you look up run from 1800 to 2399 (a birth can be earlier), small gray
text is easier to read in both themes, and the PDF export says so when its font lacks some of the
letters. Editing someone saves only the details you changed, and neither a press beside the form
nor a selection dragged out of it throws away what you typed. On a phone a form's message no
longer hides behind its buttons, and the short message at the bottom no longer blocks a button
under it.

Your people and their files need no conversion.
