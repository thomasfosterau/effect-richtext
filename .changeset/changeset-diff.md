---
"@thomasfosterau/effect-richtext": minor
---

New `/Changeset` module: a port of prosemirror-changeset 2.5.0 for tracked changes and suggestions. It records what edits inserted and deleted, with data such as an author for each stretch, simplifies the changes for display, and has a schema (`ChangeJSON`) for storing them. New `diff` in `/Transform`: the steps that turn one revision of a document into another, by character or by word.
