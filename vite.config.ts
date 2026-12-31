import { recommended } from "@effect/tsgo/oxlint-presets"
import effect from "@enfect/oxlint"
import { svelte } from "@sveltejs/vite-plugin-svelte"
import * as Record from "effect/Record"
import { defineConfig } from "vite-plus"
import { playwright } from "vite-plus/test/browser-playwright"
import { pureCalls } from "./scripts/pure-calls.ts"

const srcDir = new URL("./src/", import.meta.url).pathname
const packagesDir = new URL("./packages/", import.meta.url).pathname

/**
 * The public entry points: `src/<entry>.ts` → `dist/<entry>.js`. A new entry
 * is added here, to `exports` in package.json and to `entry` in
 * .fallowrc.json.
 */
const entries = [
  "index",
  "Annotation",
  "Autocomplete",
  "BlockId",
  "Changeset",
  "CodeHighlight",
  "Collab",
  "Commands",
  "DropCursor",
  "EffectMarkdown",
  "Embed",
  "Extensions",
  "FlatList",
  "GapCursor",
  "Hast",
  "History",
  "Html",
  "HtmlParser",
  "InputRules",
  "Keymap",
  "Markdown",
  "Maths",
  "Mdast",
  "Model",
  "Native",
  "Pandoc",
  "Placeholder",
  "PortableText",
  "Reactive",
  "SchemaBasic",
  "SchemaList",
  "Search",
  "State",
  "Svelte",
  "Tables",
  "TestBuilder",
  "TextProjection",
  "Transform",
  "UrlPolicy",
  "View",
  "ViewCss",
  "compat/collab",
  "compat/commands",
  "compat/keymap",
  "compat/model",
  "compat/orderedmap",
  "compat/schema-basic",
  "compat/schema-list",
  "compat/state",
  "compat/test-builder",
  "compat/transform",
  "compat/view"
]

/**
 * Input fingerprint for the cached tasks: auto tracking minus node_modules
 * bookkeeping churn (pnpm rewrites `.modules.yaml` on every install), with
 * the lockfile back explicitly so a dependency upgrade still invalidates a
 * type-check or a test run.
 */
const cacheInputs = [
  { auto: true },
  "!node_modules/**",
  "!docs/api/**",
  "!packages/*/docs/api/**",
  "!coverage/**",
  "pnpm-lock.yaml"
]

const testEnv = ["VITEST_MAX_WORKERS", "NODE_OPTIONS", "PLAYWRIGHT_CHROMIUM_EXECUTABLE"]

// Spread into `test` below: `undefined` leaves vitest's `maxWorkers` unset,
// which `exactOptionalPropertyTypes` does not allow an explicit `undefined` for.
const maxWorkers =
  process.env.VITEST_MAX_WORKERS === undefined ? undefined : { maxWorkers: Number(process.env.VITEST_MAX_WORKERS) }
const chromium = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE

/** The ProseMirror packages the compat facade replaces, for the conformance project. */
const compatAliases = [
  "commands",
  "keymap",
  "model",
  "schema-basic",
  "schema-list",
  "state",
  "test-builder",
  "transform",
  "view"
]
  .map((name) => ({ find: new RegExp(`^prosemirror-${name}$`), replacement: `${srcDir}compat/${name}.ts` }))
  .concat({ find: /^orderedmap$/, replacement: `${srcDir}compat/orderedmap.ts` })

export default defineConfig({
  // Lint without `--fix`: tsrs's type-assertion autofixes can break the
  // `check` task's tsc. Lint the whole project, not just the staged files:
  // type-aware rules see other types in a partial program, so a disable
  // directive the full lint needs would be reported unused. CSS, JSON and
  // Markdown are only formatted (a lint pass with no lintable file fails).
  staged: {
    "*.{js,ts}": (files: ReadonlyArray<string>) => [
      `vp check --fix --no-lint ${files.map((file) => `'${file.replaceAll("'", `'\\''`)}'`).join(" ")}`,
      "vp check --no-fmt --deny-warnings"
    ],
    "*.{css,json,md}": "vp check --fix --no-lint"
  },
  fmt: {
    semi: false,
    trailingComma: "none",
    printWidth: 120,
    arrowParens: "always",
    ignorePatterns: ["**/dist/**", "**/docs/api/**", "**/coverage/**", "CHANGELOG.md", "native/fixtures/**"],
    overrides: [
      {
        files: ["**/*.md"],
        options: {
          proseWrap: "never"
        }
      }
    ]
  },
  lint: {
    ignorePatterns: ["**/dist/**", "**/docs/api/**", "**/coverage/**", "**/node_modules/**"],
    extends: [recommended, effect.configs.recommended],
    plugins: ["typescript", "unicorn", "oxc", "import", "promise", "vitest", "jsdoc"],
    categories: {
      correctness: "error",
      suspicious: "error",
      perf: "error"
    },
    rules: {
      "eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_"
        }
      ],
      "eslint/prefer-const": "error",
      "eslint/no-console": "error",
      "typescript/consistent-type-imports": "error",
      // Fires on every `as`, including the narrowings the DOM types require;
      // casts are covered by the two assertion rules below.
      "effect/casting-awareness": "off",

      // `@effect/tsgo`'s preset warns on these; they have no sites left.
      "effecttsgo/any-unknown-in-error-context": "error",
      "effecttsgo/unnecessary-fail-yieldable-error": "error",
      "effecttsgo/unsafe-effect-type-assertion": "error",
      "effecttsgo/lazy-effect": "error",
      "effecttsgo/flat-map-conditional-to-filter-or-fail": "error",
      "effecttsgo/try-catch-in-effect-gen": "error",
      "effecttsgo/prefer-succeed-some-or-none": "error",
      "effecttsgo/prefer-typed-schema-decoder": "error",
      "effecttsgo/provide-layer-succeed-to-provide-service": "error",
      "effecttsgo/strict-effect-provide": "error",
      "effecttsgo/schema-class-missing-brand": "error",
      "typescript/no-unnecessary-type-parameters": "error",
      // `effect/avoid-any` covers `as any`; `any` in types stays where ProseMirror has it.
      "typescript/no-explicit-any": "off",
      "typescript/no-empty-object-type": "off",
      "typescript/ban-ts-comment": "off",
      "unicorn/no-empty-file": "off",
      // Contradicts two conventions this repo cannot drop: the `_`-prefixed
      // intentionally-unused bindings `eslint/no-unused-vars` allows (the
      // type-level tests are built from them), and the `_`-prefixed internals
      // and `__`-prefixed exports (`__parseFromClipboard`, `_props`, …) the
      // compat facade must mirror exactly from ProseMirror.
      "eslint/no-underscore-dangle": "off",
      // Every `.reverse()` here reverses an array the function has just built
      // (ProseMirror's history, content-match and view algorithms, run per
      // keystroke): `toReversed()` would copy it again, and needs the ES2023
      // lib that the es2022 target does not include.
      "unicorn/no-array-reverse": "off",
      "vite-plus/prefer-vite-plus-imports": "error",
      "effecttsgo/schema-number": "error",
      // The ported ProseMirror suites assert through `ist` (tests/utils/ist.ts),
      // `@effect/vitest`'s `assert`, and per-suite helpers that wrap them
      // (`testTransform`, `same`, …).
      "vitest/expect-expect": [
        "error",
        {
          assertFunctionNames: [
            "expect",
            "assert",
            "assert.*",
            "ist",
            "getSome",
            "applyCommand",
            "testingEditor.applyCommand",
            "expectStateToEqual",
            "badEffect",
            "rebase",
            "rebaseAll",
            "dummyServer.conv",
            "expectTags",
            "fill3",
            "parseWith",
            "remAll",
            "roundTrip",
            "setStr",
            "testDel",
            "testMapping",
            "testStepJSON",
            "testSearch",
            "testChanges",
            "testDiff",
            "testRanges",
            "testMerge",
            "testSimplify",
            "testLaw",
            "testSelection",
            "testReplace",
            "testTransform",
            "unsyncedComplex",
            "addInAddmark",
            "addInAddnodemark",
            "delInDelete",
            "delInDeleterange",
            "replInReplace",
            "replInReplacerange",
            "replInReplacerangewith",
            "setInSetnodeattribute",
            "setInSetdocattribute",
            "typeInSetBlockType",
            "yesInCansplit",
            "noInCansplit",
            "yesInLifttarget",
            "noInLifttarget",
            "yesInFindwrapping",
            "noInFindwrapping"
          ]
        }
      ],
      // `@category` is Effect's doc tag (with `@since`), required on every export.
      "jsdoc/check-tag-names": ["error", { definedTags: ["category"] }]
    },
    overrides: [
      // An `identifier` names a schema's JSON Schema definition, and a check's
      // replaces that of the schema it is on (`NodeJSON.paragraph`), so these
      // checks have none.
      {
        files: [
          "src/BlockId.ts",
          "src/UrlPolicy.ts",
          "src/changeset/change.ts",
          "src/model/json_schema.ts",
          "packages/yjs/src/cursors.ts"
        ],
        rules: { "effect/require-filter-metadata": "off" }
      },
      // `NodeJSON`, `StepJSON` and `SelectionJSON` are the interfaces of what
      // `toJSON` returns, so the schemas that check them have a suffix.
      {
        files: ["src/collab/authority.ts", "src/model/json.ts", "src/state/selection.ts", "src/transform/step.ts"],
        rules: { "effect/avoid-schema-suffix": "off", "effect/require-schema-type-alias": "off" }
      },
      // `EditorObserver.make` observes a view for the length of a scope; it is not a
      // service, and the rule matches the `make` name alone.
      {
        files: ["src/Reactive.ts"],
        rules: { "effect/no-service-constructor-imports": "off" }
      },
      {
        files: ["scripts/bundle-budgets.ts", "scripts/pure-calls.ts", "scripts/verify-release-artifact.ts"],
        rules: {
          "eslint/no-console": "off",
          "effect/avoid-direct-json": "off",
          "effect/avoid-native-fetch": "off",
          "effect/avoid-native-object-helpers": "off",
          "effect/avoid-node-imports": "off",
          "effect/avoid-process-env": "off",
          "effect/avoid-sync-fs": "off",
          "effect/avoid-try-catch": "off",
          "effect/avoid-untagged-errors": "off",
          "effect/casting-awareness": "off",
          "effect/imperative-loops": "off",
          "effect/no-length-comparison": "off",
          "effect/no-runtime-typeof": "off",
          "effect/no-unsafe-dictionary-type": "off",
          "effect/prefer-array-match": "off",
          "effect/prefer-effect-is": "off",
          "effect/prefer-option-over-null": "off",
          "effect/use-command-executor-service": "off",
          "effect/use-console-service": "off",
          "effect/use-filesystem-service": "off",
          "effect/use-path-service": "off",
          "typescript/no-unsafe-type-assertion": "off"
        }
      },
      // The ported ProseMirror suites keep their helpers' short names (`apply`,
      // `t`, `split`, …), so those count as assertions only in these files.
      {
        files: [
          "tests/commands/commands.test.ts",
          "tests/commands/effect.test.ts",
          "tests/compat/commands/commands.test.ts",
          "tests/compat/model/content.test.ts",
          "tests/compat/model/diff.test.ts",
          "tests/compat/model/dom.browser.test.ts",
          "tests/compat/model/mark.test.ts",
          "tests/compat/model/node.test.ts",
          "tests/compat/model/replace.test.ts",
          "tests/compat/model/slice.test.ts",
          "tests/compat/schema-list/commands.test.ts",
          "tests/compat/transform/replace_step.test.ts",
          "tests/compat/transform/step.test.ts",
          "tests/compat/transform/structure.test.ts",
          "tests/compat/transform/trans.test.ts",
          "tests/flat-list/auto-fix-list.test.ts",
          "tests/flat-list/dedent-list.test.ts",
          "tests/flat-list/indent-list.test.ts",
          "tests/flat-list/input-rule.test.ts",
          "tests/flat-list/keymap.test.ts",
          "tests/flat-list/move-list.test.ts",
          "tests/flat-list/protect-collapsed.test.ts",
          "tests/flat-list/split-list.test.ts",
          "tests/flat-list/toggle-collapsed.test.ts",
          "tests/flat-list/toggle-list.test.ts",
          "tests/flat-list/unwrap-list.test.ts",
          "tests/flat-list/view.browser.test.ts",
          "tests/flat-list/wrap-in-list.test.ts",
          "tests/markdown/parse.test.ts",
          "tests/model/content.test.ts",
          "tests/model/diff.test.ts",
          "tests/model/dom.test.ts",
          "tests/model/mark.test.ts",
          "tests/model/node.test.ts",
          "tests/model/replace.test.ts",
          "tests/model/slice.test.ts",
          "tests/schema-list/commands.test.ts",
          "tests/tables/commands.test.ts",
          "tests/transform/step.test.ts",
          "tests/transform/structure.test.ts",
          "tests/transform/trans.test.ts"
        ],
        rules: {
          "vitest/expect-expect": [
            "error",
            {
              assertFunctionNames: [
                "expect",
                "assert",
                "assert.*",
                "ist",
                "getSome",
                "applyCommand",
                "testingEditor.applyCommand",
                "expectStateToEqual",
                "badEffect",
                "expectTags",
                "fill3",
                "parseWith",
                "remAll",
                "roundTrip",
                "setStr",
                "testDel",
                "testMapping",
                "testStepJSON",
                "testTransform",
                "unsyncedComplex",
                "addInAddmark",
                "addInAddnodemark",
                "delInDelete",
                "delInDeleterange",
                "replInReplace",
                "replInReplacerange",
                "replInReplacerangewith",
                "setInSetnodeattribute",
                "setInSetdocattribute",
                "typeInSetBlockType",
                "yesInCansplit",
                "noInCansplit",
                "yesInLifttarget",
                "noInLifttarget",
                "yesInFindwrapping",
                "noInFindwrapping",
                "add",
                "apply",
                "bad",
                "between",
                "cmd",
                "del",
                "fill",
                "ins",
                "invalid",
                "isAt",
                "lift",
                "no",
                "parse",
                "recover",
                "rem",
                "repl",
                "rm",
                "rpl",
                "same",
                "serialize",
                "set",
                "valid",
                "wrap",
                "yes",
                "compress",
                "compose",
                "cut",
                "join",
                "split",
                "from",
                "start",
                "end",
                "type",
                "markup",
                "t",
                "test",
                "open",
                "find"
              ]
            }
          ]
        }
      },
      // Evaluated by Vite in bare Node, before any Effect runtime exists.
      {
        files: ["vite.config.ts"],
        rules: {
          "effect/avoid-process-env": "off"
        }
      },
      // Type-level tests: the expect-error directives ARE the assertions
      // (a statement that must fail to compile), and every binding exists to
      // be asserted against, never to be read.
      {
        files: ["tests/**/*.types.ts"],
        rules: {
          "eslint/no-unused-vars": "off",
          "effect/avoid-ts-ignore": "off",
          // `void x.missing` asserts that a property doesn't exist.
          "typescript/no-meaningless-void-operator": "off",
          // `Expect<Equals<keyof X, never>>` asserts an empty key set; the
          // empty object type is the assertion, not a mistake.
          "typescript/no-generated-empty-object-type": "off"
        }
      },
      // The compat facade links facades to core objects and walks
      // prototype chains by reflection (`link`, `adopt`, `getterOf`): any
      // object or prototype is a valid argument, so there is no owner type
      // to name in place of `object`.
      // `effect/reactivity`'s Atom API is all marked unstable; these
      // bindings say so in their docs, and nothing else in `src` uses it.
      {
        files: ["src/reactive/atoms.ts"],
        rules: {
          "effecttsgo/unstable-api-usage": "off"
        }
      },
      // The manifest is a wire format read by Swift, Kotlin and C#: its
      // flags keep the names of ProseMirror's specs (`atom`, `inclusive`, …)
      // and `ContentMatch.validEnd`, which native ports also use.
      {
        files: ["src/native/manifest.ts"],
        rules: {
          "effect/require-is-prefix-for-boolean-schema-field": "off"
        }
      },
      {
        files: ["src/compat/internal/core.ts", "src/compat/state.ts"],
        rules: {
          "effect/no-object-parameters": "off"
        }
      },
      // ProseMirror's suites run against the facade with its `null`s, and
      // its loosely typed props, builders and specs, as ProseMirror's own
      // suites cast them.
      {
        files: ["tests/compat/**", "tests/view/compat-*.ts"],
        rules: {
          "effect/prefer-option-over-null": "off",
          "typescript/no-unsafe-type-assertion": "off"
        }
      },
      // The facade keeps ProseMirror's inline result types (`childAfter`,
      // `applyTransaction`, `serializeForClipboard`, …) rather than adding
      // names ProseMirror doesn't export, and converts specs and configs
      // to the core's shapes key by key in open dictionaries. Its overloaded
      // `toCore` / `fromCore` and wrappers take and return any facade or core
      // value, so their implementation signatures return `unknown`, and
      // its `as any` casts stand where ProseMirror's own types say `any`,
      // as its `null`s stand where ProseMirror returns or takes `null`.
      // Its other casts narrow values whose type only the facade's wrapping
      // records (a core object behind a facade, a spec ProseMirror types
      // loosely), which no type guard can check.
      {
        files: ["src/compat/**"],
        rules: {
          "typescript/no-unsafe-type-assertion": "off",
          "effect/prefer-option-over-null": "off",
          "effect/avoid-any": "off",
          "effect/no-unsafe-dictionary-type": "off",
          "effecttsgo/any-unknown-in-error-context": "off",
          "effect/no-known-value-widening": "off",
          "effect/no-unknown-parameters": "off",
          "effect/no-unknown-returns": "off"
        }
      },
      // The table algorithms are prosemirror-tables', ported loop for loop
      // (they run per transaction, in `appendTransaction`), with native
      // sets of positions; cell attributes keep its JSON, where
      // `colwidth` is `null` when unset, and the DOM walks follow its
      // nullable links.
      {
        files: ["src/tables/**"],
        rules: {
          "effect/imperative-loops": "off",
          "effect/avoid-native-object-helpers": "off",
          "effect/prefer-option-over-null": "off"
        }
      },
      // Merging changes and Myers' diff are prosemirror-changeset's, ported
      // loop for loop; they walk lists of tokens by index, and run per
      // keystroke while changes are tracked.
      {
        files: [
          "src/changeset/**",
          "src/transform/diff.ts",
          "src/transform/markup_diff.ts",
          "src/transform/token_diff.ts"
        ],
        rules: {
          "effect/imperative-loops": "off"
        }
      },
      // The flat list algorithms are prosemirror-flat-list's, ported loop
      // for loop (they run per keystroke); list attributes keep its JSON,
      // where `order` is `null` when unset, and the DOM walks and parse
      // rules follow the DOM's nullable links.
      {
        files: ["src/flat-list/**"],
        rules: {
          "effect/imperative-loops": "off",
          "effect/avoid-native-object-helpers": "off",
          "effect/prefer-option-over-null": "off"
        }
      },
      // A stand-in for prosemirror-flat-list's unpublished test helpers: it
      // turns a Markdown syntax tree into test-builder calls, and takes `null` for "the command must not
      // apply" as the ported suites pass it.
      {
        files: ["tests/flat-list/setup.ts"],
        rules: {
          "effect/imperative-loops": "off",
          "effect/no-length-comparison": "off",
          "effect/prefer-array-match": "off",
          "effect/prefer-match-over-switch": "off",
          "effect/avoid-untagged-errors": "off",
          "effect/avoid-expect-in-if": "off",
          "effect/prefer-option-over-null": "off",
          "effect/no-unsafe-dictionary-type": "off"
        }
      },
      // The standalone DOM (`Html.makeDocument`) implements the DOM API that
      // the model's serializer and parser call: `null` for absent nodes and
      // attributes, `setAttribute` taking any value, and the DOM's thrown
      // errors. Its tokenizer and selector matcher scan characters and walk
      // the tree with loops, and look names up in native `Set`s and `Map`s.
      {
        files: ["src/html/**"],
        rules: {
          "effect/prefer-option-over-null": "off",
          "effect/no-unknown-parameters": "off",
          "effect/avoid-untagged-errors": "off",
          "effect/imperative-loops": "off",
          "effect/avoid-native-object-helpers": "off"
        }
      },
      // These run commands, handlers and input rules whose types are erased
      // at run time (the editor's command maps, the view's handler results,
      // effectful input rules, the ported test helpers that take any
      // command), so their error channel is `unknown` or `any`.
      {
        files: [
          "src/InputRules.ts",
          "src/extensions/editor.ts",
          "src/view/view.ts",
          "tests/commands/apply.ts",
          "tests/flat-list/setup.ts",
          "tests/inputrules/inputrules.test.ts",
          "tests/tables/build.ts"
        ],
        rules: {
          "effecttsgo/any-unknown-in-error-context": "off"
        }
      },
      // The editor builds its node, mark and command maps from the merged
      // extensions at run time; their types are computed from the
      // extensions, so the built maps are cast to them.
      {
        files: ["src/extensions/editor.ts", "src/extensions/defaults.ts"],
        rules: {
          "effect/avoid-any": "off"
        }
      },
      // Open dictionaries are part of the model: attributes, JSON input,
      // step and selection JSON, extra plugin-spec and DOM-event props,
      // transaction metadata and the editor's generated builder maps take
      // values of any type, as in ProseMirror.
      {
        files: [
          "src/TestBuilder.ts",
          "src/extensions/editor.ts",
          "src/model/attrsCodec.ts",
          "src/model/mark.ts",
          "src/model/node.ts",
          "src/model/schema.ts",
          "src/state/plugin.ts",
          "src/state/selection.ts",
          "src/state/state.ts",
          "src/state/transaction.ts",
          "src/transform/step.ts",
          "src/view/decoration.ts",
          "src/view/view.ts",
          "src/tables/schema.ts",
          "tests/compat/keymap/keymap.test.ts",
          "tests/keymap/keymap.test.ts"
        ],
        rules: {
          "effect/no-unsafe-dictionary-type": "off"
        }
      },
      // The trees are other formats': optional fields may hold `null`, nodes
      // of other types have fields of their own, and what a tree from
      // outside holds is only known once its walk has checked it.
      {
        files: ["src/effect-markdown/**", "src/hast/**", "src/mdast/**", "src/pandoc/**", "src/portable-text/**"],
        rules: {
          "effect/no-known-value-widening": "off",
          "effect/no-unknown-parameters": "off",
          "effect/no-unsafe-dictionary-type": "off",
          "effect/prefer-option-over-null": "off"
        }
      },
      // The attribute codecs encode and decode values of any schema, whose
      // types are erased in the per-schema caches.
      {
        files: ["src/model/attrsCodec.ts"],
        rules: {
          "effect/no-unknown-parameters": "off",
          "effect/no-unknown-returns": "off"
        }
      },
      // The Yjs binding runs on every keystroke and remote change, and walks
      // Yjs's linked lists: y-prosemirror's algorithms, with its loops. Shared
      // attributes, formats and awareness states may hold anything another
      // client sent, so `unknown` is their type until they are decoded.
      {
        files: ["packages/yjs/src/**", "packages/yjs/tests/editors.ts"],
        rules: {
          "effect/no-known-value-widening": "off",
          "effect/imperative-loops": "off",
          "effect/no-unsafe-dictionary-type": "off",
          "effect/no-unknown-parameters": "off"
        }
      },
      // These are the decode boundaries: `fromJSON` and its helpers take raw
      // JSON and check it, attribute and metadata values may be anything a
      // schema or plugin allows (ProseMirror's `any`), and node builders
      // check their arguments at runtime. `unknown` is the honest input type.
      {
        files: [
          "src/model/json.ts",
          "src/model/replace.ts",
          "src/model/schema.ts",
          "src/model/comparedeep.ts",
          "src/transform/step.ts",
          "src/transform/attr_step.ts",
          "src/transform/transform.ts",
          "src/state/plugin.ts",
          "src/state/selection.ts",
          "src/state/state.ts",
          "src/state/transaction.ts",
          "src/extensions/editor.ts",
          "src/tables/commands.ts",
          "src/tables/extension.ts",
          "src/tables/schema.ts"
        ],
        rules: {
          "effect/no-unknown-parameters": "off"
        }
      },
      // These ported prosemirror-state suites assert that `JSON.stringify`
      // calls an `EditorState`'s `toJSON` correctly ("supports
      // JSON.stringify toJSON arguments"): the platform call is the thing
      // under test, so there is no Schema codec to use in its place.
      {
        files: ["tests/state/state.test.ts", "tests/compat/state/state.test.ts"],
        rules: {
          "effect/avoid-direct-json": "off"
        }
      },
      // The benchmarks are an entry point and a harness: tests/bench/run.ts
      // provides its platform layer where it runs the program, and the core
      // adapter runs each command synchronously (as tests/commands/apply.ts
      // does) so that it is timed like ProseMirror's.
      // A node view is a DOM boundary: it starts the host's resolver and
      // draws the result into its element when it arrives.
      {
        files: ["src/embed/view.ts"],
        rules: {
          "effect/effect-run-in-body": "off"
        }
      },
      {
        files: ["tests/bench/run.ts", "tests/bench/core.ts"],
        rules: {
          "effecttsgo/strict-effect-provide": "off",
          "effect/effect-run-in-body": "off"
        }
      },
      // These helpers serialize or render any value at all (JSON encoding
      // through `Schema.Unknown`, assertion messages, `ist`'s truthiness
      // check): `unknown` is their domain, and the type parameter it
      // replaced (`typescript/no-unnecessary-type-parameters`) only hid that.
      {
        files: ["src/internal/json.ts", "tests/utils/json.ts", "tests/utils/ist.ts"],
        rules: {
          "effect/no-unknown-parameters": "off"
        }
      },
      // `Equals` is the standard exact-type-equality test: comparing two
      // generic signatures whose `T` appears only in the deferred
      // conditional is what makes it strict (`any` is not `unknown`), so the
      // single use is the point, not a removable parameter.
      {
        files: ["tests/utils/types.ts"],
        rules: {
          "typescript/no-unnecessary-type-parameters": "off"
        }
      },
      // Synchronous code at a non-Effect edge, where `try` is the only tool:
      // the view guards browser APIs that throw unpredictably and restores
      // DOM or view state in `finally` (per keystroke, ported); the compat
      // facade turns core errors into ProseMirror's exceptions; and these
      // ported suites restore patched globals or injected CSS in `finally`.
      {
        files: [
          "src/view/clipboard.ts",
          "src/view/dom.ts",
          "src/view/domcoords.ts",
          "src/view/selection.ts",
          "src/view/view.ts",
          "src/view/viewdesc.ts",
          "src/compat/internal/core.ts",
          "src/compat/state.ts",
          "src/compat/test-builder.ts",
          "src/compat/transform.ts",
          "src/compat/view.ts",
          "tests/view/compat-bridge.test.ts",
          "tests/view/compat-selection.test.ts",
          "tests/view/dropcursor.test.ts",
          "tests/view/gapcursor.test.ts",
          "tests/view/inputrules.test.ts",
          "tests/view/placeholder.test.ts",
          "tests/view/selection.test.ts"
        ],
        rules: {
          "effect/avoid-try-catch": "off"
        }
      },
      // `new StepMap([])` returns the shared `StepMap.empty`, as in
      // ProseMirror: a constructor that returns an object on one path and
      // nothing on the other is how JavaScript does that, and the compat
      // facade can observe the identity.
      {
        files: ["src/transform/map.ts"],
        rules: {
          "typescript/consistent-return": "off"
        }
      },
      // Synchronous adapters between Effect commands and the ported
      // ProseMirror suites, which call commands and read their results
      // inline; and the README example's program entry point.
      {
        files: [
          "tests/commands/apply.ts",
          "tests/commands/commands.test.ts",
          "tests/compat/bridge.test.ts",
          "tests/flat-list/setup.ts",
          "tests/collab/collab.test.ts",
          "tests/history/history.test.ts",
          "tests/inputrules/inputrules.test.ts",
          "tests/keymap/keymap.test.ts",
          "tests/model/dom.test.ts",
          "tests/state/state.ts",
          "tests/tables/build.ts",
          "tests/view/inputrules.test.ts",
          "tests/search/search.test.ts",
          "tests/readme-example.types.ts",
          "packages/yjs/tests/editors.ts"
        ],
        rules: {
          "effect/effect-run-in-body": "off"
        }
      },
      // Effect marks all of `@effect/vitest` (the mandated test API) and
      // `effect/process` unstable, and `effect/ui`, which `/EffectMarkdown`
      // is tested against, experimental; there is no stable API to move to. The
      // ported suites reach into internals with `as any`, and shadow the
      // test-builder's `doc` / `schema`, as ProseMirror's do.
      {
        files: ["tests/**/*.ts", "packages/*/tests/**/*.ts"],
        rules: {
          "eslint/no-console": "off",
          "effecttsgo/unstable-api-usage": "off",
          "effecttsgo/experimental-api-usage": "off",
          "effect/avoid-any": "off",
          "eslint/no-shadow": "off"
        }
      }
    ],
    // tsrs reads each file's nearest tsconfig.json: tests/tsconfig.json
    // gives the suites tsconfig.test.json's `paths`.
    options: {
      typeAware: true,
      typeCheck: true,
      // A directive left behind after a refactor would hide whatever lands on its line next.
      reportUnusedDisableDirectives: "deny"
    },
    jsPlugins: [
      {
        name: "vite-plus",
        specifier: "vite-plus/oxlint-plugin"
      }
    ]
  },
  run: {
    tasks: {
      // Everything ci.yml runs. The gates run in a nested `vp run` so they can
      // be limited to two at a time (the type gate and the suites together
      // exhaust a CI runner's memory).
      ci: {
        command: "vp run --concurrency-limit 2 ci:gates",
        dependsOn: ["node:released", "lint"],
        cache: false
      },
      "ci:gates": {
        command: "echo 'ci: all gates green'",
        dependsOn: ["check", "test:unit", "test:conformance", "test:browser", "bundle:budgets", "docgen", "ci:audit"],
        cache: false
      },
      // The `latest` CI leg: only what runs on Node, so the Node-independent
      // gates run once (create's docs/testing.md).
      "ci:node": {
        command: "vp run --concurrency-limit 2 ci:node:gates",
        dependsOn: ["node:released"],
        cache: false
      },
      "ci:node:gates": {
        command: "echo 'ci:node: suites and build green'",
        dependsOn: ["test:unit", "test:conformance", "test:browser", "build"],
        cache: false
      },
      // Fails on a pre-release Node, which the matrix's `latest` must never be.
      "node:released": {
        command:
          "node -e \"console.log('Node ' + process.version); if (process.version.includes('-')) { console.error('pre-release Node ' + process.version); process.exit(1) }\"",
        cache: false
      },
      lint: { command: "vp check --deny-warnings", cache: false },
      "ci:audit": { command: "pnpm audit --audit-level high", cache: false },
      // Skipped when `PLAYWRIGHT_CHROMIUM_EXECUTABLE` names an installed
      // Chromium; `--with-deps` (sudo) only on CI.
      "browser:install": {
        command:
          "bash -c '[ -n \"${PLAYWRIGHT_CHROMIUM_EXECUTABLE:-}\" ] || playwright install ${CI:+--with-deps} chromium'",
        cache: false
      },
      fallow: { command: "vp exec fallow --summary", cache: false },
      // The pre-commit gate: fails only on findings the change introduces. It
      // reads the coverage map for its CRAP scores.
      "fallow:audit": {
        command: "vp exec fallow audit --base origin/trunk --quiet",
        dependsOn: ["test:coverage"],
        cache: false
      },
      // alchemy.run.ts, the repository's GitHub settings. Owner-run: it needs
      // an admin GitHub token and the state store's Cloudflare credentials.
      "github:plan": { command: "alchemy plan alchemy.run.ts --stage github", cache: false },
      "github:deploy": { command: "alchemy deploy alchemy.run.ts --stage github", cache: false },
      // tsconfig.test.json also covers the type-level `tests/**/*.types.ts`.
      check: {
        command: "tsc -p tsconfig.json && tsc -p tsconfig.test.json && tsc -p packages/yjs",
        cache: { input: cacheInputs, output: [] }
      },
      build: {
        command: "vp pack",
        cache: { input: cacheInputs, output: ["dist/**", "packages/*/dist/**"] }
      },
      "test:unit": {
        command: "vp test run --project node",
        cache: { env: testEnv, input: cacheInputs, output: [] }
      },
      // TipTap, ProseKit and ProseMirror's add-ons on the compat facade, and
      // the same suite on ProseMirror itself.
      "test:conformance": {
        command: "vp test run --project conformance --project conformance:prosemirror",
        cache: { env: testEnv, input: cacheInputs, output: [] }
      },
      "test:browser": {
        command: "vp test run --project browser",
        dependsOn: ["browser:install"],
        cache: { env: testEnv, input: cacheInputs, output: [] }
      },
      // Both projects under one Istanbul map, coverage/coverage-final.json.
      "test:coverage": {
        command: "vp test run --coverage",
        dependsOn: ["browser:install"],
        cache: { env: testEnv, input: cacheInputs, output: ["coverage/**"] }
      },
      // Regenerates native/fixtures: the recorded steps, then the manifests
      // and documents (their test writes them with `-u`). CI fails when the
      // result differs from what is committed (`native:fixtures:check`).
      "native:fixtures": {
        command: [
          "bash -c 'rm -f native/fixtures/steps/*.json && NATIVE_FIXTURES=record vp test run --project native-steps'",
          "vp test run tests/native --project node -u"
        ],
        cache: false
      },
      // The `fixtures` check of the Native workflow. Not part of `ci`, which
      // runs suites that read the fixtures this rewrites.
      "native:fixtures:check": {
        command:
          "bash -c 'git add --intent-to-add native/fixtures && git diff --exit-code --stat -- native/fixtures || { echo \"native/fixtures is stale: run vp run native:fixtures and commit the result.\"; exit 1; }'",
        dependsOn: ["native:fixtures"],
        cache: false
      },
      // What each public entry costs an app, against bundle-budgets.json:
      // fails when one outgrows its budget or stops tree-shaking. `-- --write`
      // resets the budgets to today's sizes plus 10%.
      "bundle:budgets": {
        command: "node scripts/bundle-budgets.ts",
        dependsOn: ["build"],
        cache: false
      },
      // Resolves the package through `exports` to the built `dist/`.
      bench: {
        command: "vpx --tsconfig tsconfig.base.json tests/bench/run.ts",
        dependsOn: ["build"],
        cache: false
      },
      // Runs every JSDoc example of each package against `dist/`; fails if docgen finds none.
      docgen: {
        command:
          'bash -o pipefail -c \'export PATH="$(cd scripts/bin && pwd):$PATH"; for dir in . packages/*/; do (cd "$dir" && docgen 2>&1 | tee /dev/stderr | { ! grep -q "No examples found"; }) || exit 1; done\'',
        dependsOn: ["build"],
        cache: { input: cacheInputs, output: ["docs/api/**", "packages/*/docs/api/**"] }
      },
      // The release job's publish script (.github/workflows/release.yml):
      // pnpm publishes the version unless npm already has it, under OIDC
      // trusted publishing; then `changeset git-tag` tags it and reports the
      // tag to `changesets/action` through `CHANGESETS_OUTPUT`, which pushes
      // it and creates the GitHub release. Uncached, so it sees the full
      // environment; a failed publish stops before tagging.
      release: {
        command: ["vp pm publish -r --access public --no-git-checks -- --ignore-scripts", "changeset git-tag"],
        dependsOn: ["build"],
        cache: false
      },
      "release:tag": {
        command: "changeset git-tag",
        cache: false
      },
      // What `release` would publish, without publishing or tagging.
      "release:dry-run": {
        command: "vp pm publish -r --access public --dry-run --no-git-checks -- --ignore-scripts",
        dependsOn: ["build"],
        cache: false
      }
    }
  },
  // One output file per source module: package.json's `sideEffects` list
  // names the modules whose top-level statements register things.
  pack: [
    {
      deps: {
        // tsdown <0.23 compatibility: resolve external dependency subpaths.
        // Remove to preserve subpath imports as written (the new default).
        // https://tsdown.dev/options/dependencies#deps-resolvedepsubpath
        resolveDepSubpath: true
      },
      entry: Record.fromEntries(entries.map((entry) => [entry, `src/${entry}.ts`])),
      unbundle: true,
      plugins: [pureCalls()],
      format: "esm",
      platform: "neutral",
      dts: true,
      outDir: "dist",
      clean: true
    },
    {
      cwd: `${packagesDir}yjs`,
      deps: { resolveDepSubpath: true },
      entry: { index: "src/index.ts" },
      unbundle: true,
      plugins: [pureCalls()],
      format: "esm",
      platform: "neutral",
      dts: true,
      outDir: "dist",
      clean: true
    }
  ],
  resolve: {
    // Tests import the packages by name; resolve them to `src/`, not `dist/`.
    alias: [
      { find: /^@thomasfosterau\/effect-richtext-yjs$/, replacement: `${packagesDir}yjs/src/index.ts` },
      { find: /^@thomasfosterau\/effect-richtext$/, replacement: `${srcDir}index.ts` },
      { find: /^@thomasfosterau\/effect-richtext\/(.+)$/, replacement: `${srcDir}$1.ts` }
    ]
  },
  test: {
    ...maxWorkers,
    coverage: {
      provider: "istanbul",
      reporter: ["text-summary", "json-summary", "json"],
      reportsDirectory: "./coverage",
      include: ["src/**/*.ts", "packages/*/src/**/*.ts"],
      exclude: ["**/*.d.ts"]
    },
    projects: [
      {
        extends: true,
        test: {
          name: "node",
          include: ["tests/**/*.test.ts", "packages/*/tests/**/*.test.ts"],
          exclude: ["tests/view/**", "tests/conformance/**", "**/tests/**/*.browser.test.ts"],
          environment: "happy-dom",
          sequence: { concurrent: true }
        }
      },
      // Records the steps the transform suites apply, and seeded random
      // ones, as native/fixtures/steps (`vp run native:fixtures`). Only with
      // NATIVE_FIXTURES=record, so that no other run writes the fixtures.
      ...(process.env.NATIVE_FIXTURES === "record"
        ? [
            {
              extends: true,
              test: {
                name: "native-steps",
                include: ["tests/transform/*.test.ts", "tests/native/*.steps.ts"],
                setupFiles: ["tests/native/record-steps.ts"],
                environment: "happy-dom",
                sequence: { concurrent: false }
              }
            }
          ]
        : []),
      // TipTap and ProseKit with every `prosemirror-*` package the facade
      // covers aliased to it, as a consumer's bundler would (docs/compat.md),
      // and the same suite on ProseMirror itself, which keeps it honest. The
      // packages are inlined so the aliases reach their imports too.
      ...[
        { name: "conformance", alias: compatAliases },
        { name: "conformance:prosemirror", alias: [] }
      ].map(({ name, alias }) => ({
        extends: true,
        resolve: { alias },
        test: {
          name,
          include: ["tests/conformance/**/*.test.ts"],
          environment: "happy-dom",
          server: { deps: { inline: [/@tiptap\//, /@prosekit\//, /prosemirror-/, /y-prosemirror/, /orderedmap/] } }
        }
      })),
      {
        extends: true,
        optimizeDeps: {
          // Pre-bundle every dependency the tests import so a cold run does
          // not trigger a mid-run re-optimization (which reloads the page).
          include: [
            "effect",
            "effect/Array",
            "effect/Cause",
            "effect/Context",
            "effect/Data",
            "effect/Deferred",
            "effect/Effect",
            "effect/Equal",
            "effect/Exit",
            "effect/Fiber",
            "effect/Hash",
            "effect/HashMap",
            "effect/HashSet",
            "effect/Layer",
            "effect/Match",
            "effect/MutableHashMap",
            "effect/Number",
            "effect/Option",
            "effect/Order",
            "effect/Predicate",
            "effect/PubSub",
            "effect/Result",
            "effect/Scheduler",
            "effect/Schema",
            "effect/SchemaGetter",
            "effect/SchemaIssue",
            "effect/Scope",
            "effect/Semaphore",
            "effect/Stream",
            "effect/SubscriptionRef",
            "@effect/vitest",
            "@thomasfosterau/effect-document/Markdown",
            "@thomasfosterau/effect-xml/Html",
            "@thomasfosterau/effect-xml/Limits",
            "rope-sequence",
            "svelte",
            "svelte/internal/client",
            "svelte/internal/disclose-version",
            "svelte/reactivity",
            "w3c-keyname",
            "lib0/buffer",
            "lib0/diff",
            "lib0/function",
            "lib0/hash/sha256",
            "y-protocols/awareness",
            "yjs"
          ]
        },
        // Compiles the components of the /Svelte tests.
        plugins: [svelte()],
        test: {
          name: "browser",
          include: ["tests/view/**/*.test.ts", "tests/**/*.browser.test.ts", "packages/*/tests/**/*.browser.test.ts"],
          browser: {
            enabled: true,
            headless: true,
            provider: playwright({
              launchOptions: chromium === undefined ? {} : { executablePath: chromium }
            }),
            instances: [{ browser: "chromium" }]
          }
        }
      }
    ]
  }
})
