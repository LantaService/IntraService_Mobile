package com.lantaservice.intra.data.storage

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import com.lantaservice.intra.data.network.SessionCredentialsProvider
import com.lantaservice.intra.ui.theme.StormThemeRegistry
import java.nio.charset.StandardCharsets
import java.security.KeyStore
import java.util.Base64 as JavaBase64
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

data class SavedCredentials(
    val baseUrl: String = SessionCredentialsProvider.FIXED_BASE_URL,
    val login: String,
    val password: String,
    val rememberMe: Boolean
)

/**
 * Pure JVM codec for serializing and deserializing remembered credential payloads.
 */
object CredentialsPayloadCodec {

    fun encode(credentials: SavedCredentials): String {
        return listOf(
            encodeField(SessionCredentialsProvider.FIXED_BASE_URL),
            encodeField(credentials.login),
            encodeField(credentials.password),
            if (credentials.rememberMe) "1" else "0"
        ).joinToString("|")
    }

    fun decode(payload: String): SavedCredentials? {
        val parts = payload.split("|")
        if (parts.size < 4) return null
        return runCatching {
            val login = decodeField(parts[1])
            val password = decodeField(parts[2])
            val rememberMe = parts[3] == "1"
            SavedCredentials(
                baseUrl = SessionCredentialsProvider.FIXED_BASE_URL,
                login = login,
                password = password,
                rememberMe = rememberMe
            )
        }.getOrNull()
    }

    private fun encodeField(value: String): String {
        return JavaBase64.getEncoder().encodeToString(value.toByteArray(StandardCharsets.UTF_8))
    }

    private fun decodeField(encoded: String): String {
        return String(JavaBase64.getDecoder().decode(encoded), StandardCharsets.UTF_8)
    }
}

/**
 * Pure JVM AES-256-GCM cache payload codec supporting ENC1 ciphertext and legacy plaintext JSON migration.
 */
object CachePayloadCodec {
    const val CACHE_ENC_PREFIX = "ENC1:"
    private const val TRANSFORMATION = "AES/GCM/NoPadding"
    private const val GCM_TAG_BITS = 128

    fun encryptWithKey(plainText: String, secretKey: SecretKey): String {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, secretKey)
        val iv = cipher.iv
        val cipherBytes = cipher.doFinal(plainText.toByteArray(StandardCharsets.UTF_8))
        val ivB64 = JavaBase64.getEncoder().encodeToString(iv)
        val dataB64 = JavaBase64.getEncoder().encodeToString(cipherBytes)
        return "$CACHE_ENC_PREFIX$ivB64:$dataB64"
    }

    fun decryptPayload(encodedPayload: String, secretKey: SecretKey): String {
        val sep = encodedPayload.indexOf(':')
        require(sep > 0) { "Invalid encrypted payload" }
        val iv = JavaBase64.getDecoder().decode(encodedPayload.substring(0, sep))
        val cipherBytes = JavaBase64.getDecoder().decode(encodedPayload.substring(sep + 1))
        val cipher = Cipher.getInstance(TRANSFORMATION)
        val spec = GCMParameterSpec(GCM_TAG_BITS, iv)
        cipher.init(Cipher.DECRYPT_MODE, secretKey, spec)
        val plainBytes = cipher.doFinal(cipherBytes)
        return String(plainBytes, StandardCharsets.UTF_8)
    }

    fun decryptCachePayloadWithMigrationFlag(
        raw: String,
        decryptor: (String) -> String?
    ): Pair<String, Boolean>? {
        val trimmed = raw.trim()
        if (trimmed.isEmpty()) return null
        if (trimmed.startsWith(CACHE_ENC_PREFIX)) {
            val payload = trimmed.removePrefix(CACHE_ENC_PREFIX)
            val decrypted = runCatching { decryptor(payload) }.getOrNull() ?: return null
            return decrypted to false
        }
        // Legacy plaintext JSON fallback -> caller should immediately re-write encrypted
        return if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
            trimmed to true
        } else {
            null
        }
    }
}

/**
 * Encrypts user credentials at rest using AndroidKeyStore AES-256-GCM.
 */
class SecureSessionStorage(context: Context) {

    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    @Volatile
    private var cachedCredentials: SavedCredentials? = null

    @Volatile
    private var isWarmed: Boolean = false

    fun warmCache() {
        load()
    }

    @Synchronized
    fun save(credentials: SavedCredentials) {
        if (!credentials.rememberMe) {
            clear()
            return
        }
        val payload = CredentialsPayloadCodec.encode(credentials)
        val encrypted = encryptWithKeyRecovery(payload)
        cachedCredentials = credentials
        isWarmed = true
        prefs.edit()
            .putString(KEY_PAYLOAD, encrypted)
            .putBoolean(KEY_REMEMBER_ME, true)
            .apply()
    }

    fun load(): SavedCredentials? {
        if (isWarmed) return cachedCredentials
        synchronized(this) {
            if (isWarmed) return cachedCredentials
            val hasRememberFlag = prefs.contains(KEY_REMEMBER_ME)
            val rememberFlag = prefs.getBoolean(KEY_REMEMBER_ME, true)
            if (hasRememberFlag && !rememberFlag) {
                if (prefs.contains(KEY_PAYLOAD)) {
                    prefs.edit().remove(KEY_PAYLOAD).apply()
                }
                val empty = SavedCredentials(
                    baseUrl = SessionCredentialsProvider.FIXED_BASE_URL,
                    login = "",
                    password = "",
                    rememberMe = false
                )
                cachedCredentials = empty
                isWarmed = true
                return empty
            }

            val encrypted = prefs.getString(KEY_PAYLOAD, null)
            if (encrypted == null) {
                cachedCredentials = null
                isWarmed = true
                return null
            }
            val decrypted = runCatching { decrypt(encrypted) }.getOrElse {
                prefs.edit().remove(KEY_PAYLOAD).apply()
                cachedCredentials = null
                isWarmed = true
                return null
            }
            val decoded = CredentialsPayloadCodec.decode(decrypted)
            if (decoded == null || !decoded.rememberMe) {
                prefs.edit().remove(KEY_PAYLOAD).apply()
                cachedCredentials = null
                isWarmed = true
                return null
            }
            cachedCredentials = decoded
            isWarmed = true
            return decoded
        }
    }

    @Synchronized
    fun clear() {
        cachedCredentials = SavedCredentials(
            baseUrl = SessionCredentialsProvider.FIXED_BASE_URL,
            login = "",
            password = "",
            rememberMe = false
        )
        isWarmed = true
        prefs.edit()
            .remove(KEY_PAYLOAD)
            .putBoolean(KEY_REMEMBER_ME, false)
            .apply()
    }

    @Synchronized
    fun loadPortalBaseUrl(): String {
        val saved = prefs.getString(KEY_PORTAL_BASE_URL, null)?.trim().orEmpty()
        return saved.ifBlank { com.lantaservice.intra.BuildConfig.DEFAULT_PORTAL_BASE_URL }
    }

    @Synchronized
    fun savePortalBaseUrl(url: String) {
        val clean = url.trim()
        prefs.edit().apply {
            if (clean.isEmpty()) remove(KEY_PORTAL_BASE_URL) else putString(KEY_PORTAL_BASE_URL, clean)
        }.apply()
    }

    @Synchronized
    fun loadTelemetryKey(): String {
        return prefs.getString(KEY_TELEMETRY_KEY, "").orEmpty().trim()
    }

    @Synchronized
    fun saveTelemetryKey(key: String) {
        val clean = key.trim()
        prefs.edit().apply {
            if (clean.isEmpty()) remove(KEY_TELEMETRY_KEY) else putString(KEY_TELEMETRY_KEY, clean)
        }.apply()
    }

    fun isPrivacyPolicyAccepted(): Boolean {
        return prefs.getBoolean(KEY_PRIVACY_ACCEPTED, false)
    }

    fun setPrivacyPolicyAccepted(accepted: Boolean) {
        prefs.edit().putBoolean(KEY_PRIVACY_ACCEPTED, accepted).apply()
    }

    fun loadThemeMode(): String {
        return prefs.getString(KEY_THEME_MODE, THEME_ID_DEFAULT).orEmpty().ifBlank { THEME_ID_DEFAULT }
    }

    fun saveThemeMode(mode: String) {
        prefs.edit().putString(KEY_THEME_MODE, mode).apply()
    }

    fun loadAccentHex(): String {
        return prefs.getString(KEY_ACCENT_HEX, ACCENT_HEX_DEFAULT).orEmpty().ifBlank { ACCENT_HEX_DEFAULT }
    }

    fun saveAccentHex(hex: String) {
        prefs.edit().putString(KEY_ACCENT_HEX, hex).apply()
    }

    fun loadIconPack(): String {
        return prefs.getString(KEY_ICON_PACK, ICON_PACK_DEFAULT).orEmpty().ifBlank { ICON_PACK_DEFAULT }
    }

    fun saveIconPack(packId: String) {
        prefs.edit().putString(KEY_ICON_PACK, packId).apply()
    }

    fun encryptCachePayload(plainText: String): String {
        val encrypted = encryptWithKeyRecovery(plainText)
        return "$CACHE_ENC_PREFIX$encrypted"
    }

    /**
     * Decrypts a cache file written with [encryptCachePayload].
     * Returns a pair of (plainJsonText, needsEncryptionMigration).
     */
    fun decryptCachePayloadWithMigrationFlag(raw: String): Pair<String, Boolean>? {
        return CachePayloadCodec.decryptCachePayloadWithMigrationFlag(raw) { payload ->
            decrypt(payload)
        }
    }

    private fun encryptWithKeyRecovery(plainText: String): String {
        return runCatching { encrypt(plainText) }.getOrElse {
            runCatching {
                val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
                if (keyStore.containsAlias(KEY_ALIAS)) {
                    keyStore.deleteEntry(KEY_ALIAS)
                }
            }
            encrypt(plainText)
        }
    }

    private fun encrypt(plainText: String): String {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey())
        val iv = cipher.iv
        val cipherBytes = cipher.doFinal(plainText.toByteArray(StandardCharsets.UTF_8))
        val ivB64 = Base64.encodeToString(iv, Base64.NO_WRAP)
        val dataB64 = Base64.encodeToString(cipherBytes, Base64.NO_WRAP)
        return "$ivB64:$dataB64"
    }

    private fun decrypt(encoded: String): String {
        val sep = encoded.indexOf(':')
        require(sep > 0) { "Invalid encrypted payload" }
        val iv = Base64.decode(encoded.substring(0, sep), Base64.NO_WRAP)
        val cipherBytes = Base64.decode(encoded.substring(sep + 1), Base64.NO_WRAP)
        val cipher = Cipher.getInstance(TRANSFORMATION)
        val spec = GCMParameterSpec(GCM_TAG_BITS, iv)
        cipher.init(Cipher.DECRYPT_MODE, getOrCreateKey(), spec)
        val plainBytes = cipher.doFinal(cipherBytes)
        return String(plainBytes, StandardCharsets.UTF_8)
    }

    private fun getOrCreateKey(): SecretKey {
        val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
        val existing = (keyStore.getEntry(KEY_ALIAS, null) as? KeyStore.SecretKeyEntry)?.secretKey
        if (existing != null) return existing

        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE)
        val spec = KeyGenParameterSpec.Builder(
            KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build()
        generator.init(spec)
        return generator.generateKey()
    }

    companion object {
        private const val ANDROID_KEYSTORE = "AndroidKeyStore"
        private const val KEY_ALIAS = "intra_phone_session_aes_key"
        private const val TRANSFORMATION = "AES/GCM/NoPadding"
        private const val GCM_TAG_BITS = 128
        private const val PREFS_NAME = "intra_secure_session"
        private const val KEY_PAYLOAD = "encrypted_creds"
        private const val KEY_REMEMBER_ME = "remember_me_enabled"
        private const val KEY_PORTAL_BASE_URL = "portal_base_url"
        private const val KEY_TELEMETRY_KEY = "portal_telemetry_key"
        private const val KEY_PRIVACY_ACCEPTED = "privacy_policy_accepted_v1"
        private const val KEY_THEME_MODE = "ui_theme_mode"
        private const val KEY_ACCENT_HEX = "ui_accent_hex"
        private const val KEY_ICON_PACK = "ui_icon_pack"
        const val THEME_ID_DEFAULT = StormThemeRegistry.DEFAULT_THEME_ID
        const val ACCENT_HEX_DEFAULT = StormThemeRegistry.DEFAULT_ACCENT_HEX
        const val ICON_PACK_DEFAULT = StormThemeRegistry.DEFAULT_ICON_PACK
        const val THEME_MODE_LIGHT = "LIGHT"
        const val THEME_MODE_DARK = "DARK"
        const val THEME_MODE_SYSTEM = "SYSTEM"
        private const val CACHE_ENC_PREFIX = "ENC1:"
    }
}
