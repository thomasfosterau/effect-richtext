---
"@thomasfosterau/effect-richtext": minor
---

Add `/CodeHighlight`: syntax highlighting for code blocks. A `Highlighter` turns code in a language into tokens, so a host can plug in any engine; `regexHighlighter` with small built-in grammars (JavaScript, TypeScript, JSON, CSS, HTML, shell, Python, Rust, SQL) is the default, each grammar its own export. `codeHighlight` highlights code blocks in the editor as decorations that follow edits, `highlightSerializer` writes token spans with stable `tok-*` classes into HTML so pages need no script, `codeBlockSpec` is a code block with a `language` attribute, and `defineCodeHighlight` adds both to an `/Extensions` editor. `languageOf` also reads the Markdown schema's fence info string.
