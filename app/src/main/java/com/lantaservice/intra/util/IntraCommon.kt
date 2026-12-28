package com.lantaservice.intra.util

import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.json.Json

/**
 * Shared JSON configuration and URL normalization utilities across IntraService Mobile.
 */
object IntraJson {
    @OptIn(ExperimentalSerializationApi::class)
    val lenient: Json = Json {
        ignoreUnknownKeys = true
        isLenient = true
        coerceInputValues = true
        encodeDefaults = true
        explicitNulls = false
    }
}

object UrlNormalizer {
    fun normalizeBaseUrl(raw: String?, defaultScheme: String = "https"): String {
        val clean = raw.orEmpty().trim().trimEnd('/')
        if (clean.isEmpty()) return ""
        return if (clean.startsWith("http://", ignoreCase = true) ||
            clean.startsWith("https://", ignoreCase = true)
        ) {
            clean
        } else {
            "$defaultScheme://$clean"
        }
    }

    fun stripTrailingSlash(raw: String?): String = raw.orEmpty().trim().trimEnd('/')

    fun withTrailingSlash(raw: String?): String {
        val stripped = stripTrailingSlash(raw)
        return if (stripped.isEmpty()) "" else "$stripped/"
    }
}
