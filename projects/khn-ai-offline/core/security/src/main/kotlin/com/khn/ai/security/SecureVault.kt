package com.khn.ai.security

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.security.keystore.KeyProperties
import android.util.Base64
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.io.File
import java.security.KeyStore
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey

/**
 * Holds the data-encryption key (DEK) that encrypts the local database (SQLCipher).
 *
 * - The DEK is 32 random bytes generated on first launch; it never leaves the app in clear.
 * - Without a PIN it is wrapped by an Android Keystore key (hardware-backed when available):
 *   copying the app data to another device does not reveal anything.
 * - With a PIN it is wrapped by PBKDF2(PIN) and then by the Keystore key: the database cannot be
 *   opened at all without the PIN (or the enrolled fingerprint).
 * - Biometric unlock wraps the DEK with a second Keystore key that requires a strong biometric
 *   authentication for every use and is invalidated when a new fingerprint is enrolled.
 */
class SecureVault(context: Context) {

    @Serializable
    private data class State(
        val version: Int = 1,
        val deviceWrapped: String? = null,
        val pinWrapped: String? = null,
        val pinSalt: String? = null,
        val pinIterations: Int = 0,
        val biometricWrapped: String? = null,
    )

    private val dir = File(context.noBackupFilesDir, "security").apply { mkdirs() }
    private val file = File(dir, "vault.json")
    private val json = Json { ignoreUnknownKeys = true }
    private val strongBox = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P &&
        context.packageManager.hasSystemFeature(PackageManager.FEATURE_STRONGBOX_KEYSTORE)

    @Volatile
    private var state: State = load()

    val isInitialized: Boolean get() = state.deviceWrapped != null || state.pinWrapped != null
    val hasPin: Boolean get() = state.pinWrapped != null
    val biometricEnabled: Boolean get() = state.biometricWrapped != null

    private fun load(): State = runCatching {
        if (file.isFile) json.decodeFromString<State>(file.readText()) else State()
    }.getOrElse { State() }

    @Synchronized
    private fun save(newState: State) {
        val tmp = File(dir, "vault.json.tmp")
        tmp.writeText(json.encodeToString(State.serializer(), newState))
        if (!tmp.renameTo(file)) {
            file.delete()
            check(tmp.renameTo(file)) { "cannot persist vault" }
        }
        state = newState
    }

    /** First launch: creates the DEK, wrapped by the device key only. */
    @Synchronized
    fun initialize(): ByteArray {
        check(!isInitialized) { "vault already initialized" }
        val dek = CryptoBox.randomBytes(32)
        save(State(deviceWrapped = b64(CryptoBox.encrypt(deviceKey(), dek, AAD_DEVICE))))
        return dek
    }

    /** Opens the vault when no PIN is configured. */
    fun openWithoutPin(): ByteArray {
        val wrapped = state.deviceWrapped ?: error("a PIN is required")
        return CryptoBox.decrypt(deviceKey(), unb64(wrapped), AAD_DEVICE)
    }

    /** @return the DEK, or null when the PIN is wrong. */
    fun openWithPin(pin: CharArray): ByteArray? {
        val s = state
        val outer = s.pinWrapped ?: return null
        val salt = unb64(s.pinSalt ?: return null)
        return try {
            val inner = CryptoBox.decrypt(deviceKey(), unb64(outer), AAD_PIN_OUTER)
            CryptoBox.decrypt(PinKdf.derive(pin, salt, s.pinIterations), inner, AAD_PIN_INNER)
        } catch (e: AEADBadTagException) {
            null
        }
    }

    /** Sets or changes the PIN. The caller must already hold the DEK (vault unlocked). */
    @Synchronized
    fun setPin(dek: ByteArray, pin: CharArray) {
        require(PinKdf.isValidPin(pin)) { "invalid PIN" }
        val salt = CryptoBox.randomBytes(PinKdf.SALT_LENGTH)
        val inner = CryptoBox.encrypt(PinKdf.derive(pin, salt), dek, AAD_PIN_INNER)
        val outer = CryptoBox.encrypt(deviceKey(), inner, AAD_PIN_OUTER)
        save(
            state.copy(
                deviceWrapped = null,
                pinWrapped = b64(outer),
                pinSalt = b64(salt),
                pinIterations = PinKdf.DEFAULT_ITERATIONS,
            ),
        )
    }

    /** Removes the PIN (and biometric unlock): the app opens without authentication again. */
    @Synchronized
    fun removePin(dek: ByteArray) {
        disableBiometric()
        save(State(deviceWrapped = b64(CryptoBox.encrypt(deviceKey(), dek, AAD_DEVICE))))
    }

    // ------------------------------------------------------------------ biometric

    /** Cipher to authenticate with BiometricPrompt before [enableBiometric]. */
    fun biometricEnrollCipher(): Cipher {
        deleteKey(BIOMETRIC_ALIAS)
        return CryptoBox.encryptCipher(biometricKey())
    }

    @Synchronized
    fun enableBiometric(dek: ByteArray, authenticatedCipher: Cipher) {
        check(hasPin) { "biometric unlock requires a PIN" }
        save(state.copy(biometricWrapped = b64(CryptoBox.encryptWith(authenticatedCipher, dek, AAD_BIO))))
    }

    /**
     * Cipher to authenticate with BiometricPrompt before [openWithBiometric]; null when the key was
     * invalidated (new fingerprint enrolled): biometric unlock is then disabled and the PIN is needed.
     */
    fun biometricUnlockCipher(): Cipher? {
        val wrapped = state.biometricWrapped ?: return null
        return try {
            CryptoBox.decryptCipher(biometricKey(), unb64(wrapped))
        } catch (e: KeyPermanentlyInvalidatedException) {
            disableBiometric()
            null
        } catch (e: Exception) {
            null
        }
    }

    fun openWithBiometric(authenticatedCipher: Cipher): ByteArray? {
        val wrapped = state.biometricWrapped ?: return null
        return try {
            CryptoBox.decryptWith(authenticatedCipher, unb64(wrapped), AAD_BIO)
        } catch (e: Exception) {
            null
        }
    }

    @Synchronized
    fun disableBiometric() {
        deleteKey(BIOMETRIC_ALIAS)
        if (state.biometricWrapped != null) save(state.copy(biometricWrapped = null))
    }

    /** Destroys every key: all encrypted data becomes unreadable. Used by "delete all data". */
    @Synchronized
    fun destroy() {
        deleteKey(BIOMETRIC_ALIAS)
        deleteKey(DEVICE_ALIAS)
        file.delete()
        state = State()
    }

    // ------------------------------------------------------------------ keystore

    private fun keyStore(): KeyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }

    private fun deviceKey(): SecretKey = getOrCreate(DEVICE_ALIAS, requireAuth = false)

    private fun biometricKey(): SecretKey = getOrCreate(BIOMETRIC_ALIAS, requireAuth = true)

    @Synchronized
    private fun getOrCreate(alias: String, requireAuth: Boolean): SecretKey {
        (keyStore().getKey(alias, null) as? SecretKey)?.let { return it }
        fun spec(useStrongBox: Boolean): KeyGenParameterSpec {
            val b = KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .setRandomizedEncryptionRequired(true)
            if (requireAuth) {
                b.setUserAuthenticationRequired(true)
                b.setInvalidatedByBiometricEnrollment(true)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    b.setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG)
                } else {
                    @Suppress("DEPRECATION")
                    b.setUserAuthenticationValidityDurationSeconds(-1)
                }
            }
            if (useStrongBox && Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) b.setIsStrongBoxBacked(true)
            return b.build()
        }
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE)
        return try {
            generator.init(spec(strongBox))
            generator.generateKey()
        } catch (e: Exception) {
            if (!strongBox) throw e
            generator.init(spec(false)) // StrongBox refused the parameters: TEE-backed key
            generator.generateKey()
        }
    }

    private fun deleteKey(alias: String) {
        runCatching { keyStore().deleteEntry(alias) }
    }

    private fun b64(bytes: ByteArray) = Base64.encodeToString(bytes, Base64.NO_WRAP)
    private fun unb64(text: String) = Base64.decode(text, Base64.NO_WRAP)

    companion object {
        private const val ANDROID_KEYSTORE = "AndroidKeyStore"
        private const val DEVICE_ALIAS = "khn_device_kek_v1"
        private const val BIOMETRIC_ALIAS = "khn_biometric_kek_v1"
        private val AAD_DEVICE = "khn:dek:device:v1".toByteArray()
        private val AAD_PIN_INNER = "khn:dek:pin:v1".toByteArray()
        private val AAD_PIN_OUTER = "khn:dek:pin-outer:v1".toByteArray()
        private val AAD_BIO = "khn:dek:bio:v1".toByteArray()
    }
}
