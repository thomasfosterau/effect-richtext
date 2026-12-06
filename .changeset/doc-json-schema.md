---
"@thomasfosterau/effect-richtext": minor
---

`Model.DocJSONSchema(schema)` derives a structural Effect `Schema` for a document schema's JSON: nodes and marks typed by name (`TypedDocJSON`, `TypedNodeJSON`), attributes checked and decoded by their Schemas, content checked against each content expression, and marks checked against the parent and the mark set. It is built lazily, cached per schema, and converts to a JSON Schema with `Schema.toJsonSchemaDocument`. `Model.NodeJSONSchemaOf(schema, name)` does the same for one node type.
