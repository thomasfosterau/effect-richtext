package io.github.thomasfosterau.effectrichtext

/**
 * The URL schemes a renderer opens or loads, read as effect-richtext's
 * `isSafeUrl` reads them: tab, LF and CR are dropped anywhere and leading
 * C0 controls and spaces before the scheme is read, so `" JaVa\tscript:"`
 * is a `javascript:` URL. Relative URLs and fragments are always admitted.
 */
public class UrlPolicy(allowedSchemes: Collection<String>) {
    /** The admitted schemes, lowercase and without the colon. */
    public val allowedSchemes: Set<String> = allowedSchemes.mapTo(LinkedHashSet()) { it.lowercase() }

    /** Whether [url] is relative or has one of [allowedSchemes]. */
    public fun admits(url: String): Boolean {
        val cleaned = url.filterNot { it == '\t' || it == '\n' || it == '\r' }.trimStart { it <= ' ' }
        val scheme = SCHEME.find(cleaned)?.groupValues?.get(1) ?: return true
        return scheme.lowercase() in allowedSchemes
    }

    /** This policy with [schemes] admitted too, e.g. `UrlPolicy.Links.with("sms")`. */
    public fun with(vararg schemes: String): UrlPolicy = UrlPolicy(allowedSchemes + schemes)

    override fun equals(other: Any?): Boolean = other is UrlPolicy && other.allowedSchemes == allowedSchemes

    override fun hashCode(): Int = allowedSchemes.hashCode()

    override fun toString(): String = "UrlPolicy($allowedSchemes)"

    public companion object {
        private val SCHEME = Regex("^([a-zA-Z][a-zA-Z0-9+.-]*):")

        /** What links open by default: `http`, `https`, `mailto` and `tel`. */
        public val Links: UrlPolicy = UrlPolicy(listOf("http", "https", "mailto", "tel"))

        /** What images load by default: `http`, `https` and `data`. */
        public val Images: UrlPolicy = UrlPolicy(listOf("http", "https", "data"))
    }
}
