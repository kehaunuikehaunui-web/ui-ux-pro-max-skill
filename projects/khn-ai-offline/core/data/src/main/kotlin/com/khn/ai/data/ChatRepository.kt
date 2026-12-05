package com.khn.ai.data

import com.khn.ai.data.db.ChatDao
import com.khn.ai.data.db.ConversationEntity
import com.khn.ai.data.db.ConversationSummary
import com.khn.ai.data.db.MessageEntity
import com.khn.ai.data.db.SecurityEventDao
import com.khn.ai.data.db.SecurityEventEntity
import com.khn.ai.security.SecurityEvent
import kotlinx.coroutines.flow.Flow
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.io.OutputStream
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/** Conversations and messages, stored in the encrypted database. */
class ChatRepository(private val dao: ChatDao, private val now: () -> Long = System::currentTimeMillis) {

    fun conversations(query: String = ""): Flow<List<ConversationSummary>> =
        if (query.isBlank()) dao.observeSummaries() else dao.search(query.trim())

    fun conversation(id: Long): Flow<ConversationEntity?> = dao.observeConversation(id)

    fun messages(conversationId: Long): Flow<List<MessageEntity>> = dao.observeMessages(conversationId)

    suspend fun messageList(conversationId: Long): List<MessageEntity> = dao.messages(conversationId)

    suspend fun createConversation(title: String): Long {
        val t = now()
        return dao.insertConversation(ConversationEntity(title = title, createdAt = t, updatedAt = t))
    }

    suspend fun rename(id: Long, title: String) = dao.rename(id, title.trim().take(MAX_TITLE))

    suspend fun delete(id: Long) = dao.deleteConversation(id)

    suspend fun deleteAll() = dao.deleteAllConversations()

    suspend fun addUserMessage(conversationId: Long, text: String): Long {
        val t = now()
        dao.touch(conversationId, t)
        return dao.insertMessage(
            MessageEntity(conversationId = conversationId, role = MessageEntity.ROLE_USER, content = text, createdAt = t),
        )
    }

    suspend fun startAssistantMessage(conversationId: Long, modelName: String): MessageEntity {
        val m = MessageEntity(
            conversationId = conversationId, role = MessageEntity.ROLE_ASSISTANT, content = "",
            createdAt = now(), status = MessageEntity.STATUS_STREAMING, modelName = modelName,
        )
        return m.copy(id = dao.insertMessage(m))
    }

    suspend fun updateMessage(message: MessageEntity) {
        dao.updateMessage(message)
        dao.touch(message.conversationId, now())
    }

    suspend fun deleteMessage(id: Long) = dao.deleteMessage(id)

    suspend fun closeInterrupted(): Int = dao.closeInterruptedMessages()

    // ------------------------------------------------------------------ export

    @Serializable
    private data class ExportMessage(
        val role: String,
        val content: String,
        val reasoning: String? = null,
        val createdAt: String,
        val status: String,
        val model: String? = null,
    )

    @Serializable
    private data class ExportConversation(val title: String, val createdAt: String, val messages: List<ExportMessage>)

    @Serializable
    private data class ExportFile(
        val format: String = "khn-ai-offline/conversations",
        val version: Int = 1,
        val exportedAt: String,
        val conversations: List<ExportConversation>,
    )

    /** Writes the selected conversations (all when [ids] is null) as JSON. Returns the number exported. */
    suspend fun exportJson(out: OutputStream, ids: List<Long>? = null): Int {
        val list = selected(ids).map { c ->
            ExportConversation(
                title = c.title,
                createdAt = iso(c.createdAt),
                messages = dao.messages(c.id).map {
                    ExportMessage(
                        role = it.role, content = it.content, reasoning = it.reasoning.ifEmpty { null },
                        createdAt = iso(it.createdAt), status = it.status, model = it.modelName.ifEmpty { null },
                    )
                },
            )
        }
        val text = EXPORT_JSON.encodeToString(ExportFile.serializer(), ExportFile(exportedAt = iso(now()), conversations = list))
        out.write(text.toByteArray(Charsets.UTF_8))
        out.flush()
        return list.size
    }

    /** Writes the selected conversations as Markdown (readable in any text editor). */
    suspend fun exportMarkdown(out: OutputStream, ids: List<Long>?, userLabel: String, assistantLabel: String): Int {
        val list = selected(ids)
        val sb = StringBuilder()
        for (c in list) {
            sb.append("# ").append(c.title).append("\n\n")
            for (m in dao.messages(c.id)) {
                val who = if (m.role == MessageEntity.ROLE_USER) userLabel else assistantLabel
                sb.append("**").append(who).append("** — ").append(iso(m.createdAt)).append("\n\n")
                sb.append(m.content.trim()).append("\n\n")
            }
            sb.append("---\n\n")
        }
        out.write(sb.toString().toByteArray(Charsets.UTF_8))
        out.flush()
        return list.size
    }

    private suspend fun selected(ids: List<Long>?): List<ConversationEntity> =
        if (ids == null) dao.allConversations() else ids.mapNotNull { dao.conversation(it) }

    companion object {
        const val MAX_TITLE = 80
        private val EXPORT_JSON = Json { prettyPrint = true; encodeDefaults = true; explicitNulls = false }

        fun iso(millis: Long): String = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.ROOT)
            .apply { timeZone = TimeZone.getTimeZone("UTC") }
            .format(Date(millis))

        /** Title proposed from the first user message. */
        fun titleFrom(text: String): String {
            val line = text.trim().lineSequence().firstOrNull { it.isNotBlank() }?.trim() ?: return ""
            return if (line.length <= 48) line else line.take(47).trimEnd() + "…"
        }
    }
}

/** Local access history (unlocks, failures, exports, deletions, model changes). */
class SecurityLogRepository(private val dao: SecurityEventDao) {
    fun recent(limit: Int = 300): Flow<List<SecurityEventEntity>> = dao.observeRecent(limit)

    suspend fun add(events: List<SecurityEvent>) {
        if (events.isEmpty()) return
        dao.insertAll(events.map { SecurityEventEntity(type = it.type.name, timestamp = it.timestamp, detail = it.detail) })
        dao.trim(KEEP)
    }

    suspend fun clear() = dao.clear()

    private companion object {
        const val KEEP = 1000
    }
}
