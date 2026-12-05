package com.khn.ai.data

import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.khn.ai.data.db.InstalledModelEntity
import com.khn.ai.data.db.KhnDatabase
import com.khn.ai.data.db.MessageEntity
import com.khn.ai.security.SecurityEvent
import com.khn.ai.security.SecurityEventType
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.ByteArrayOutputStream

/**
 * Queries, cascade deletion, export formats and model slots, on an in-memory Room database.
 * (SQLCipher itself is a native Android library: encryption is not exercised on the JVM.)
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class DataLayerTest {
    private lateinit var db: KhnDatabase
    private lateinit var chat: ChatRepository
    private var clock = 1_700_000_000_000L

    @Before
    fun setUp() {
        db = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), KhnDatabase::class.java)
            .allowMainThreadQueries()
            .build()
        chat = ChatRepository(db.chatDao()) { clock++ }
    }

    @After
    fun tearDown() = db.close()

    @Test
    fun conversationLifecycleSearchAndCascade() = runTest {
        val a = chat.createConversation("Recette de pain")
        val b = chat.createConversation("Voyage")
        chat.addUserMessage(a, "Comment faire du pain ?")
        val answer = chat.startAssistantMessage(a, "Qwen3.5 0.8B")
        chat.updateMessage(answer.copy(content = "Mélangez farine, eau et levure.", status = MessageEntity.STATUS_DONE))
        chat.addUserMessage(b, "Que voir à Lisbonne ?")

        val all = chat.conversations().first()
        assertEquals(listOf(b, a).toSet(), all.map { it.conversation.id }.toSet())
        val summaryA = all.first { it.conversation.id == a }
        assertEquals(2, summaryA.messageCount)
        assertEquals("Mélangez farine, eau et levure.", summaryA.lastMessage)

        assertEquals(listOf(a), chat.conversations("levure").first().map { it.conversation.id })
        assertEquals(listOf(b), chat.conversations("voyage").first().map { it.conversation.id })
        assertTrue(chat.conversations("introuvable").first().isEmpty())

        chat.delete(a)
        assertTrue(chat.messageList(a).isEmpty()) // messages removed with their conversation
        assertEquals(1, chat.conversations().first().size)
    }

    @Test
    fun interruptedAnswersAreClosed() = runTest {
        val c = chat.createConversation("t")
        chat.startAssistantMessage(c, "m")
        assertEquals(1, chat.closeInterrupted())
        assertEquals(MessageEntity.STATUS_CANCELLED, chat.messageList(c).single().status)
    }

    @Test
    fun exportsJsonAndMarkdown() = runTest {
        val c = chat.createConversation("Émojis 🚀")
        chat.addUserMessage(c, "Bonjour \"KHN\" 👋")
        val m = chat.startAssistantMessage(c, "model")
        chat.updateMessage(m.copy(content = "Salut !", reasoning = "pensée", status = MessageEntity.STATUS_DONE))

        val json = ByteArrayOutputStream().also { assertEquals(1, chat.exportJson(it)) }.toString(Charsets.UTF_8.name())
        val root = Json.parseToJsonElement(json).jsonObject
        assertEquals("khn-ai-offline/conversations", root["format"]!!.jsonPrimitive.content)
        assertEquals(1, root["version"]!!.jsonPrimitive.int)
        val conv = root["conversations"]!!.jsonArray.single().jsonObject
        assertEquals("Émojis 🚀", conv["title"]!!.jsonPrimitive.content)
        val msgs = conv["messages"]!!.jsonArray
        assertEquals("Bonjour \"KHN\" 👋", msgs[0].jsonObject["content"]!!.jsonPrimitive.content)
        assertEquals("pensée", msgs[1].jsonObject["reasoning"]!!.jsonPrimitive.content)

        val md = ByteArrayOutputStream().also { chat.exportMarkdown(it, listOf(c), "Vous", "KHN AI") }.toString(Charsets.UTF_8.name())
        assertTrue(md.startsWith("# Émojis 🚀"))
        assertTrue(md.contains("**KHN AI**") && md.contains("Salut !"))
    }

    @Test
    fun titleFromFirstMessage() {
        assertEquals("Bonjour", ChatRepository.titleFrom("\n  Bonjour \nsuite"))
        assertEquals(48, ChatRepository.titleFrom("x".repeat(100)).length)
    }

    @Test
    fun modelSlotsKeepOneActiveAndOnePrevious() = runTest {
        val dao = db.modelDao()
        fun model(sha: String, slot: String) = InstalledModelEntity(
            sha256 = sha, displayName = sha, fileName = "$sha.gguf", sizeBytes = 1, architecture = "qwen35",
            quantization = "Q4_0", sizeLabel = "0.8B", license = "apache-2.0", source = "imported",
            installedAt = 0, slot = slot,
        )
        dao.upsert(model("a", InstalledModelEntity.SLOT_ACTIVE))
        dao.upsert(model("b", InstalledModelEntity.SLOT_PREVIOUS))
        dao.upsert(model("c", InstalledModelEntity.SLOT_INACTIVE))
        dao.assignSlots(activeSha = "c", previousSha = "a")
        assertEquals("c", dao.bySlot(InstalledModelEntity.SLOT_ACTIVE)!!.sha256)
        assertEquals("a", dao.bySlot(InstalledModelEntity.SLOT_PREVIOUS)!!.sha256)
        assertEquals(InstalledModelEntity.SLOT_INACTIVE, dao.get("b")!!.slot)
        assertEquals(listOf("c", "a", "b"), dao.observeAll().first().map { it.sha256 })
        dao.delete("b")
        assertNull(dao.get("b"))
    }

    @Test
    fun securityLogIsBounded() = runTest {
        val log = SecurityLogRepository(db.securityEventDao())
        log.add((1..1005).map { SecurityEvent(SecurityEventType.UNLOCK_FAILED, it.toLong()) })
        val recent = log.recent(2000).first()
        assertEquals(1000, recent.size)
        assertEquals(1005L, recent.first().timestamp)
        log.clear()
        assertTrue(log.recent().first().isEmpty())
    }
}
