package com.khn.ai.security

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import javax.crypto.AEADBadTagException
import javax.crypto.spec.SecretKeySpec

class SecurityTest {

    private class MapStore : LockStore {
        val longs = HashMap<String, Long>()
        val strings = HashMap<String, String>()
        override fun getLong(key: String, default: Long) = longs[key] ?: default
        override fun putLong(key: String, value: Long) { longs[key] = value }
        override fun getString(key: String) = strings[key]
        override fun putString(key: String, value: String?) {
            if (value == null) strings.remove(key) else strings[key] = value
        }
    }

    private val secret = byteArrayOf(1, 2, 3)

    @Test
    fun gcmRoundTripAndTamperDetection() {
        val key = SecretKeySpec(CryptoBox.randomBytes(32), "AES")
        val aad = "ctx".toByteArray()
        val blob = CryptoBox.encrypt(key, "données privées".toByteArray(), aad)
        assertEquals("données privées", String(CryptoBox.decrypt(key, blob, aad)))
        // Two encryptions of the same plaintext differ (random IV).
        assertFalse(blob.contentEquals(CryptoBox.encrypt(key, "données privées".toByteArray(), aad)))
        val tampered = blob.copyOf().also { it[it.size - 1] = (it[it.size - 1].toInt() xor 1).toByte() }
        expectBadTag { CryptoBox.decrypt(key, tampered, aad) }
        expectBadTag { CryptoBox.decrypt(key, blob, "other".toByteArray()) }
        expectBadTag { CryptoBox.decrypt(SecretKeySpec(CryptoBox.randomBytes(32), "AES"), blob, aad) }
    }

    @Test
    fun pinKdfIsDeterministicAndSaltDependent() {
        val salt = CryptoBox.randomBytes(16)
        val a = PinKdf.derive("123456".toCharArray(), salt, 1000).encoded
        val b = PinKdf.derive("123456".toCharArray(), salt, 1000).encoded
        val c = PinKdf.derive("123457".toCharArray(), salt, 1000).encoded
        val d = PinKdf.derive("123456".toCharArray(), CryptoBox.randomBytes(16), 1000).encoded
        assertEquals(32, a.size)
        assertArrayEquals(a, b)
        assertFalse(a.contentEquals(c))
        assertFalse(a.contentEquals(d))
        assertTrue(PinKdf.isValidPin("0000".toCharArray()))
        assertFalse(PinKdf.isValidPin("123".toCharArray()))
        assertFalse(PinKdf.isValidPin("12a4".toCharArray()))
        assertFalse(PinKdf.isValidPin("1234567890123".toCharArray()))
    }

    @Test
    fun lockoutPolicyEscalatesAndIsCapped() {
        assertEquals(0, LockoutPolicy.delayAfter(4))
        assertEquals(30_000L, LockoutPolicy.delayAfter(5))
        assertEquals(60_000L, LockoutPolicy.delayAfter(6))
        assertEquals(LockoutPolicy.MAX_DELAY_MS, LockoutPolicy.delayAfter(12))
        assertEquals(LockoutPolicy.MAX_DELAY_MS, LockoutPolicy.delayAfter(500))
    }

    @Test
    fun wrongPinsTriggerDelayThenCorrectPinUnlocks() {
        var clock = 1_000_000L
        val store = MapStore()
        val lock = AppLockManager(store, { pin -> if (String(pin) == "2468") secret else null }) { clock }
        assertTrue(lock.locked.value)
        repeat(4) { assertEquals(0L, (lock.tryPin("0000".toCharArray()) as PinResult.Wrong).delayMs) }
        val fifth = lock.tryPin("0000".toCharArray()) as PinResult.Wrong
        assertEquals(30_000L, fifth.delayMs)
        // Even the right PIN is refused during the delay.
        assertTrue(lock.tryPin("2468".toCharArray()) is PinResult.LockedOut)
        clock += 30_001
        val ok = lock.tryPin("2468".toCharArray())
        assertTrue(ok is PinResult.Success)
        assertArrayEquals(secret, (ok as PinResult.Success).key)
        assertFalse(lock.locked.value)
        assertEquals(0, lock.failedAttempts)
        val types = lock.drainEvents().map { it.type }
        assertEquals(5, types.count { it == SecurityEventType.UNLOCK_FAILED })
        assertTrue(SecurityEventType.LOCKOUT in types && types.last() == SecurityEventType.UNLOCK_PIN)
        assertTrue(lock.pendingEvents().isEmpty())
    }

    @Test
    fun lockoutSurvivesRestartAndBackwardClock() {
        var clock = 5_000_000L
        val store = MapStore()
        val first = AppLockManager(store, { null }) { clock }
        repeat(5) { first.tryPin("1111".toCharArray()) }
        val restarted = AppLockManager(store, { secret }) { clock }
        assertTrue(restarted.tryPin("2468".toCharArray()) is PinResult.LockedOut)
        clock -= 10L * 24 * 3_600_000 // user moves the clock 10 days back
        assertTrue(restarted.remainingLockoutMs() <= LockoutPolicy.MAX_DELAY_MS)
    }

    @Test
    fun autoLockFollowsDelay() {
        var clock = 0L
        val lock = AppLockManager(MapStore(), { secret }) { clock }
        lock.tryPin("2468".toCharArray())
        lock.autoLockDelayMs = 60_000
        lock.onAppBackground(); clock += 59_000; lock.onAppForeground(pinEnabled = true)
        assertFalse(lock.locked.value)
        lock.onAppBackground(); clock += 61_000; lock.onAppForeground(pinEnabled = true)
        assertTrue(lock.locked.value)
        lock.tryPin("2468".toCharArray())
        lock.autoLockDelayMs = -1
        lock.onAppBackground(); clock += 10_000_000; lock.onAppForeground(pinEnabled = true)
        assertFalse(lock.locked.value)
        lock.autoLockDelayMs = 0
        lock.onAppBackground(); lock.onAppForeground(pinEnabled = false)
        assertFalse(lock.locked.value) // no PIN: nothing to lock
    }

    @Test
    fun verifyPinDoesNotUnlockButSharesTheDelay() {
        val lock = AppLockManager(MapStore(), { pin -> if (String(pin) == "2468") secret else null }) { 0L }
        assertTrue(lock.verifyPin("2468".toCharArray()) is PinResult.Success)
        assertTrue(lock.locked.value)
        assertTrue(lock.pendingEvents().none { it.type == SecurityEventType.UNLOCK_PIN })
        repeat(5) { lock.verifyPin("0000".toCharArray()) }
        assertTrue(lock.tryPin("2468".toCharArray()) is PinResult.LockedOut)
    }

    @Test
    fun corruptedEventBufferIsIgnored() {
        val store = MapStore().apply { strings["pending_events"] = "{not json" }
        val lock = AppLockManager(store, { null })
        assertTrue(lock.pendingEvents().isEmpty())
        lock.record(SecurityEventType.DATA_EXPORTED)
        assertEquals(1, lock.pendingEvents().size)
        lock.reset()
        assertNull(store.strings["pending_events"])
    }

    private fun expectBadTag(block: () -> Unit) {
        try {
            block(); fail("expected AEADBadTagException")
        } catch (e: AEADBadTagException) {
            // expected
        }
    }
}
