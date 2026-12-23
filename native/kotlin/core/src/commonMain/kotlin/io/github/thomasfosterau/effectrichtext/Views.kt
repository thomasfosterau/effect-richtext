package io.github.thomasfosterau.effectrichtext

import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull

// Readers for role views and attributes. A view's `Option` fields arrive as their value or null.

public fun JsonObject.string(key: String): String? = (this[key] as? JsonPrimitive)?.takeIf { it.isString }?.contentOrNull

public fun JsonObject.int(key: String): Int? = (this[key] as? JsonPrimitive)?.intOrNull

public fun JsonObject.boolean(key: String): Boolean? = (this[key] as? JsonPrimitive)?.booleanOrNull
