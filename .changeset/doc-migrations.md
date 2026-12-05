---
"@thomasfosterau/effect-richtext": minor
---

`Model.Migration` versions stored documents. `Migration.versioned({ version, steps, document })` pairs a document codec with the consumer's integer version and the steps from older versions: its `codec` decodes `{ version, doc }` stored at any version the steps reach and encodes at the current one, and `at(version)` gives the codec for one version. A step (`Migration.step`) is an Effect Schema transformation, or a list of node rewrites (`renameNode`, `renameMark`, `mapAttrs`, `mapMarks`), so extensions can export the rewrites for their own nodes. It is plain JSON and runs without a DOM.
