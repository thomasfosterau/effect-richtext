# @thomasfosterau/effect-richtext-yjs

## 0.1.2

### Patch Changes

- [#318](https://github.com/thomasfosterau/effect-richtext/pull/318) [`22761e3`](https://github.com/thomasfosterau/effect-richtext/commit/22761e3f0d07e6855ad03134644ab64ca2344369) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Bundlers now drop the parts of the library an app doesn't use: the calls each module makes while loading are marked pure.
- Updated dependencies [[`22761e3`](https://github.com/thomasfosterau/effect-richtext/commit/22761e3f0d07e6855ad03134644ab64ca2344369)]:
  - @thomasfosterau/effect-richtext@0.15.2

## 0.1.1

### Patch Changes

- [#317](https://github.com/thomasfosterau/effect-richtext/pull/317) [`982cafb`](https://github.com/thomasfosterau/effect-richtext/commit/982cafbaeb612101eb1ff694f833299f86015515) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - Spell out the one-letter parameter names in the declarations and doc comments, so an editor shows what each argument is. Behaviour is unchanged. `BlockIdString` and the native manifest schemas (`AttrManifest`, `NodeManifest`, …) are now also exported as types.
- Updated dependencies [[`c98d133`](https://github.com/thomasfosterau/effect-richtext/commit/c98d1337221f4be2005290d13a25c08013b31579), [`815fe83`](https://github.com/thomasfosterau/effect-richtext/commit/815fe833e535d09187c3c9df2b04b7983d416afb), [`982cafb`](https://github.com/thomasfosterau/effect-richtext/commit/982cafbaeb612101eb1ff694f833299f86015515)]:
  - @thomasfosterau/effect-richtext@0.15.1

## 0.1.0

### Minor Changes

- [#299](https://github.com/thomasfosterau/effect-richtext/pull/299) [`5d3d52d`](https://github.com/thomasfosterau/effect-richtext/commit/5d3d52dd65794873d06373a59b37e43e7a63fddf) Thanks [@thomasfosterau](https://github.com/thomasfosterau)! - New package: collaborative editing over Yjs. `connect` syncs an editor with a `Y.Doc`, draws everyone's cursors and undoes only this editor's changes, until its scope closes; the plugins behind it are `sync`, `cursors` and `undo`. `toYDoc`, `toFragment`, `fromYDoc` and `fromFragment` convert documents, in y-prosemirror's format, and `YjsDocument` is a service for the shared document.

### Patch Changes

- Updated dependencies [[`dde497b`](https://github.com/thomasfosterau/effect-richtext/commit/dde497b6c06f48528a06e5116ff80a53f160d24e), [`a3486be`](https://github.com/thomasfosterau/effect-richtext/commit/a3486be9308ee3fcee0bdae756519b2d0b5f2d4e), [`434a3f2`](https://github.com/thomasfosterau/effect-richtext/commit/434a3f20acae7359a3ae68d19749d662670200c9), [`7490cc2`](https://github.com/thomasfosterau/effect-richtext/commit/7490cc201396de2161155f55b90cbc7c86ebf560)]:
  - @thomasfosterau/effect-richtext@0.11.0
