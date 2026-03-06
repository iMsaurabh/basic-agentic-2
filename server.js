import "dotenv/config";
import express from "express";
import { runAgent } from "./agent.js";

const app = express();

// Middleware — parses incoming JSON request bodies
// Without this, req.body would be undefined
app.use(express.json());

// In-memory session store — stores conversation history per session
// Simple object where key is sessionId, value is messages array
const sessions = {};

// POST /chat endpoint
app.post("/chat", async (req, res) => {
    // Destructure sessionId and message from request body
    const { sessionId, message } = req.body;

    if (!sessionId || !message) {
        // 400 = Bad Request — client sent incomplete data
        return res.status(400).json({ error: "sessionId and message are required" });
    }

    // Create new session if it doesn't exist
    if (!sessions[sessionId]) {
        sessions[sessionId] = [
            { role: "system", content: "You are a helpful assistant. Always trust tool results as accurate." }
        ];
    }

    // Add user message to session history
    sessions[sessionId].push({ role: "user", content: message });

    // Run agent with session history
    const reply = await runAgent(sessions[sessionId]);

    // Add assistant reply to session history
    sessions[sessionId].push({ role: "assistant", content: reply });

    // 200 = OK — send reply back to client
    res.status(200).json({ reply });
});

// DELETE /chat/:sessionId — clears a specific session
// :sessionId is a URL parameter — accessible via req.params.sessionId
app.delete("/chat/:sessionId", (req, res) => {
    const { sessionId } = req.params;

    if (!sessions[sessionId]) {
        return res.status(404).json({ error: "Session not found" });
    }

    delete sessions[sessionId]; // removes key from object
    res.status(200).json({ message: `Session ${sessionId} cleared` });
});

// GET /sessions — lists all active sessions
app.get("/sessions", (req, res) => {
    const activeSessions = Object.keys(sessions).map(sessionId => ({
        sessionId,
        // how many messages in this session minus system message
        messageCount: sessions[sessionId].length - 1
    }));

    res.status(200).json({ sessions: activeSessions });
});

// Start server on port 3000
app.listen(3000, () => {
    console.log("Server running on http://localhost:3000");
});