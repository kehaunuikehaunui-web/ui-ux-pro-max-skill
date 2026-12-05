package com.khn.ai.security

import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.SecretKey
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.PBEKeySpec
import javax.crypto.spec.SecretKeySpec

/**
 * AES-256-GCM helpers. Blobs are `iv (12 bytes) || ciphertext+tag`. Pure JCA: unit-testable on
 * the JVM; Android Keystore keys go through the same code path.
 */
object CryptoBox {
    private const val TRANSFORMATION = "AES/GCM/NoPadding"
    private const val IV_LENGTH = 12
    private const val TAG_BITS = 128

    private val random = SecureRandom()

    fun randomBytes(size: Int): ByteArray = ByteArray(size).also { random.nextBytes(it) }

    /** Encrypts with a fresh random IV chosen by the provider (required for Keystore keys). */
    fun encrypt(key: SecretKey, plaintext: ByteArray, aad: ByteArray? = null): ByteArray {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, key)
        return encryptWith(cipher, plaintext, aad)
    }

    /** Encrypts with an already initialised cipher (e.g. one unlocked by BiometricPrompt). */
    fun encryptWith(cipher: Cipher, plaintext: ByteArray, aad: ByteArray? = null): ByteArray {
        if (aad != null) cipher.updateAAD(aad)
        val iv = cipher.iv
        check(iv != null && iv.size == IV_LENGTH) { "unexpected IV" }
        return iv + cipher.doFinal(plaintext)
    }

    /** @throws javax.crypto.AEADBadTagException when the key is wrong or the data was altered. */
    fun decrypt(key: SecretKey, blob: ByteArray, aad: ByteArray? = null): ByteArray {
        val cipher = decryptCipher(key, blob)
        return decryptWith(cipher, blob, aad)
    }

    fun decryptCipher(key: SecretKey, blob: ByteArray): Cipher {
        require(blob.size > IV_LENGTH) { "blob too short" }
        return Cipher.getInstance(TRANSFORMATION).apply {
            init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(TAG_BITS, blob, 0, IV_LENGTH))
        }
    }

    fun encryptCipher(key: SecretKey): Cipher = Cipher.getInstance(TRANSFORMATION).apply { init(Cipher.ENCRYPT_MODE, key) }

    fun decryptWith(cipher: Cipher, blob: ByteArray, aad: ByteArray? = null): ByteArray {
        if (aad != null) cipher.updateAAD(aad)
        return cipher.doFinal(blob, IV_LENGTH, blob.size - IV_LENGTH)
    }
}

/** PIN -> 256-bit key (PBKDF2-HMAC-SHA256). */
object PinKdf {
    const val DEFAULT_ITERATIONS = 150_000
    const val SALT_LENGTH = 16

    fun derive(pin: CharArray, salt: ByteArray, iterations: Int = DEFAULT_ITERATIONS): SecretKey {
        val spec = PBEKeySpec(pin, salt, iterations, 256)
        try {
            val bytes = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).encoded
            return SecretKeySpec(bytes, "AES").also { bytes.fill(0) }
        } finally {
            spec.clearPassword()
        }
    }

    /** 4 to 12 digits. */
    fun isValidPin(pin: CharArray): Boolean = pin.size in 4..12 && pin.all { it in '0'..'9' }
}
