package com.khn.ai.security

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json

/** Kinds of entries written to the local access history (no content, only what happened and when). */
enum class SecurityEventType {
    UNLOCK_PIN, UNLOCK_BIOMETRIC, UNLOCK_FAILED, LOCKOUT,
    PIN_SET, PIN_CHANGED, PIN_REMOVED,
    BIOMETRIC_ENABLED, BIOMETRIC_DISABLED, BIOMETRIC_INVALIDATED,
    DATA_EXPORTED, CONVERSATIONS_DELETED, ALL_DATA_DELETED,
    MODEL_IMPORTED, MODEL_ACTIVATED, MODEL_ROLLED_BACK, MODEL_DELETED, MODEL_DOWNLOADED,
}

@Serializable
data class SecurityEvent(val type: SecurityEventType, val timestamp: Long, val detail: String = "")

/** Escalating delay after repeated wrong PINs: 5 free tries, then 30 s doubling up to 1 h. */
object LockoutPolicy {
    const val FREE_ATTEMPTS = 5
    const val BASE_DELAY_MS = 30_000L
    const val MAX_DELAY_MS = 3_600_000L

    fun delayAfter(failures: Int): Long {
        if (failures < FREE_ATTEMPTS) return 0
        val exponent = (failures - FREE_ATTEMPTS).coerceAtMost(20)
        return (BASE_DELAY_MS shl exponent).coerceAtMost(MAX_DELAY_MS)
    }
}

/** Minimal persistent key-value storage (SharedPreferences on Android, a map in tests). */
interface LockStore {
    fun getLong(key: String, default: Long): Long
    fun putLong(key: String, value: Long)
    fun getString(key: String): String?
    fun putString(key: String, value: String?)
}

/** Checks a PIN and returns the database key, or null when the PIN is wrong. */
fun interface PinVerifier {
    fun verify(pin: CharArray): ByteArray?
}

sealed interface PinResult {
    class Success(val key: ByteArray) : PinResult
    data class Wrong(val attemptsBeforeDelay: Int, val delayMs: Long) : PinResult
    data class LockedOut(val remainingMs: Long) : PinResult
}

/**
 * Lock-screen logic: PIN attempts with escalating delays, auto-lock when the app stays in the
 * background longer than the chosen delay, and a buffer of access events recorded while the
 * encrypted database is still closed (flushed into it after unlocking).
 */
class AppLockManager(
    private val store: LockStore,
    private val verifier: PinVerifier,
    private val now: () -> Long = System::currentTimeMillis,
) {
    private val json = Json { ignoreUnknownKeys = true }
    private val _locked = MutableStateFlow(true)
    val locked: StateFlow<Boolean> = _locked.asStateFlow()

    private var backgroundSince = 0L

    /** Auto-lock delay in ms: 0 = as soon as the app leaves the screen, -1 = never. */
    var autoLockDelayMs: Long
        get() = store.getLong(KEY_AUTO_LOCK, 60_000L)
        set(value) = store.putLong(KEY_AUTO_LOCK, value)

    val failedAttempts: Int get() = store.getLong(KEY_FAILURES, 0).toInt()

    fun remainingLockoutMs(): Long {
        val until = store.getLong(KEY_LOCKED_UNTIL, 0)
        val remaining = until - now()
        // A clock moved backwards must not extend the delay beyond the policy maximum.
        return remaining.coerceIn(0, LockoutPolicy.MAX_DELAY_MS)
    }

    /** Unlocks the app with the PIN. */
    fun tryPin(pin: CharArray): PinResult = attempt(pin, unlock = true)

    /** Checks the PIN for a sensitive action (change PIN, enable fingerprint), with the same delays. */
    fun verifyPin(pin: CharArray): PinResult = attempt(pin, unlock = false)

    @Synchronized
    private fun attempt(pin: CharArray, unlock: Boolean): PinResult {
        val remaining = remainingLockoutMs()
        if (remaining > 0) return PinResult.LockedOut(remaining)
        val key = verifier.verify(pin)
        if (key != null) {
            store.putLong(KEY_FAILURES, 0)
            store.putLong(KEY_LOCKED_UNTIL, 0)
            if (unlock) {
                record(SecurityEventType.UNLOCK_PIN)
                _locked.value = false
            }
            return PinResult.Success(key)
        }
        val failures = failedAttempts + 1
        store.putLong(KEY_FAILURES, failures.toLong())
        record(SecurityEventType.UNLOCK_FAILED)
        val delay = LockoutPolicy.delayAfter(failures)
        if (delay > 0) {
            store.putLong(KEY_LOCKED_UNTIL, now() + delay)
            record(SecurityEventType.LOCKOUT, "${delay / 1000}s")
        }
        return PinResult.Wrong((LockoutPolicy.FREE_ATTEMPTS - failures).coerceAtLeast(0), delay)
    }

    /** Biometric success (the key was released by the Keystore after a strong authentication). */
    @Synchronized
    fun onBiometricUnlock() {
        store.putLong(KEY_FAILURES, 0)
        store.putLong(KEY_LOCKED_UNTIL, 0)
        record(SecurityEventType.UNLOCK_BIOMETRIC)
        _locked.value = false
    }

    /** No PIN configured: the app opens directly. */
    fun unlockWithoutPin() {
        _locked.value = false
    }

    fun lock() {
        _locked.value = true
    }

    fun onAppBackground() {
        backgroundSince = now()
    }

    /** @param pinEnabled auto-lock only makes sense when a PIN protects the app. */
    fun onAppForeground(pinEnabled: Boolean) {
        val since = backgroundSince
        backgroundSince = 0
        if (!pinEnabled || since == 0L || _locked.value) return
        val delay = autoLockDelayMs
        if (delay >= 0 && now() - since >= delay) lock()
    }

    // --------------------------------------------------------------- access history buffer

    @Synchronized
    fun record(type: SecurityEventType, detail: String = "") {
        val events = pendingEvents() + SecurityEvent(type, now(), detail)
        store.putString(KEY_PENDING, json.encodeToString(ListSerializer(SecurityEvent.serializer()), events.takeLast(MAX_PENDING)))
    }

    fun pendingEvents(): List<SecurityEvent> = store.getString(KEY_PENDING)?.let {
        runCatching { json.decodeFromString(ListSerializer(SecurityEvent.serializer()), it) }.getOrNull()
    } ?: emptyList()

    /** Returns and clears the buffered events (call once the database is open). */
    @Synchronized
    fun drainEvents(): List<SecurityEvent> = pendingEvents().also { store.putString(KEY_PENDING, null) }

    /** Forgets counters and buffered events ("delete all data"). */
    @Synchronized
    fun reset() {
        store.putLong(KEY_FAILURES, 0)
        store.putLong(KEY_LOCKED_UNTIL, 0)
        store.putString(KEY_PENDING, null)
    }

    companion object {
        private const val KEY_FAILURES = "failures"
        private const val KEY_LOCKED_UNTIL = "locked_until"
        private const val KEY_AUTO_LOCK = "auto_lock_ms"
        private const val KEY_PENDING = "pending_events"
        private const val MAX_PENDING = 200
        val AUTO_LOCK_CHOICES = listOf(0L, 30_000L, 60_000L, 300_000L, 900_000L, -1L)
    }
}
