package io.github.thomasfosterau.effectrichtext

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonPrimitive

/** A node type's content expression compiled to a DFA over child type names. State 0 is the start. */
@Serializable
public data class ContentMachine(val states: List<State>) {
    @Serializable
    public data class State(
        val validEnd: Boolean,
        /** `[typeName, nextState]` pairs, as the manifest writes them. */
        val next: List<JsonArray> = emptyList(),
    ) {
        public fun step(type: String): Int? =
            next.firstOrNull { it[0].jsonPrimitive.content == type }?.let { it[1].jsonPrimitive.int }
    }

    /** The state after `types`, or null if some child is not allowed where it stands. */
    public fun run(types: List<String>, from: Int = 0): Int? =
        types.fold<String, Int?>(from) { state, type -> state?.let { states.getOrNull(it)?.step(type) } }

    public fun matches(types: List<String>): Boolean = run(types)?.let { states.getOrNull(it)?.validEnd } == true

    /** The child types allowed next, after `types`. */
    public fun allowedAfter(types: List<String>): List<String> =
        run(types)?.let { s -> states.getOrNull(s)?.next?.map { it[0].jsonPrimitive.content } }.orEmpty()
}
