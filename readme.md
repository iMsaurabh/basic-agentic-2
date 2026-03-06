# Day 22 — Conversational Agent & REST API
## 30-Day Web Development Learning Path

---

## What We Built

A conversational REST API that:
- Remembers conversation history across multiple messages
- Supports multiple users with separate isolated sessions
- Exposes the agent via HTTP endpoints any client can call
- Manages session lifecycle (create, use, delete)

---

## Project Structure

```
day21-project/
│
├── tools/                    ← Tool functions (real world actions)
│   ├── calculator.js         ← Math evaluation
│   ├── weather.js            ← OpenWeatherMap API calls
│   └── notes.js              ← File system read/write/delete
│
├── agent.js                  ← Brain of the system
│                               - Defines tool schemas
│                               - Runs the agent loop
│                               - Routes tool calls to functions
│                               - Exports runAgent(messages)
│
├── server.js                 ← HTTP layer
│                               - Express REST API
│                               - Session store
│                               - Route handlers
│
├── index.js                  ← Entry point / testing
│                               - Imports runAgent or starts server
│
├── notes.txt                 ← Persistent note storage
└── .env                      ← API keys (never commit this)
```

---

## Data Flow

### Single Request Flow
```
Client (curl / frontend / mobile)
    │
    │  POST /chat
    │  { sessionId: "user1", message: "Weather in Agra?" }
    ▼
server.js (Express)
    │
    ├── Checks if session exists
    ├── Creates session if new
    ├── Pushes user message to session history
    │
    ▼
agent.js — runAgent(messages)
    │
    ├── Sends messages + tools to Groq API
    │
    ▼
Groq API (LLM)
    │
    │  Returns tool_call: weather("Agra")
    │
    ▼
agent.js — tool router
    │
    ▼
tools/weather.js — getWeather({ city: "Agra" })
    │
    ▼
OpenWeatherMap API
    │
    │  Returns: { temp: 22, description: "clear sky" }
    │
    ▼
agent.js
    │
    ├── Pushes tool result to messages
    ├── Calls Groq API again with result
    │
    ▼
Groq API (LLM)
    │
    │  Returns final text: "Weather in Agra is 22°C..."
    │
    ▼
agent.js — returns reply string
    │
    ▼
server.js
    │
    ├── Pushes assistant reply to session history
    ├── Sends response to client
    │
    ▼
Client receives: { reply: "Weather in Agra is 22°C..." }
```

---

### Conversation Memory Flow
```
Turn 1:
sessions["user1"] = [
    { role: "system",    content: "You are a helpful assistant..." },
    { role: "user",      content: "What is the weather in Agra?" },
    { role: "assistant", content: "Weather in Agra is 22°C..." }
]

Turn 2:
sessions["user1"] = [
    { role: "system",    content: "You are a helpful assistant..." },
    { role: "user",      content: "What is the weather in Agra?" },
    { role: "assistant", content: "Weather in Agra is 22°C..." },
    { role: "user",      content: "Save that as a note" },  ← new
]
    │
    ▼
Model sees full history — knows what "that" refers to
    │
    ▼
Calls saveNote({ note: "Weather in Agra is 22°C, clear sky" })
```

---

### Session Isolation
```
sessions = {
    "user1": [ ...user1 conversation history ],
    "user2": [ ...user2 conversation history ],  ← completely separate
    "user3": [ ...user3 conversation history ]
}
```
Each sessionId maps to its own independent conversation history.

---

## Purpose of Each File

### `server.js` — The HTTP Gateway
Converts your agent into a web service. Handles:
- Receiving HTTP requests from the outside world
- Parsing request body and parameters
- Managing session storage
- Sending HTTP responses back to clients

### `agent.js` — The Brain
Core logic of the AI system. Handles:
- Defining what tools the model can use
- Running the agent loop until model gives final answer
- Routing tool calls to correct functions
- Managing context window with sliding window trimming

### `tools/` — The Hands
Each file is a capability the agent can perform in the real world:
- `calculator.js` — computation
- `weather.js` — external API communication
- `notes.js` — file system operations

### `index.js` — The Entry Point
Used for testing and local development. In production this is replaced by `server.js` as the entry point.

---

## Core Concepts

### 1. Conversation Memory
LLMs are completely stateless — they remember nothing between API calls. Memory is simulated by sending the full conversation history with every request.

```javascript
// Every API call includes full history
const messages = [
    { role: "system",    content: "You are a helpful assistant" },
    { role: "user",      content: "What is the weather in Agra?" },
    { role: "assistant", content: "Weather in Agra is 22°C..." },
    { role: "user",      content: "Save that as a note" }  // model knows what "that" is
];
```

---

### 2. Sliding Window — Context Management
Sending full history forever causes problems:
- More tokens = higher API cost
- Slower responses
- Eventually exceeds model's context window limit and fails

Solution — keep only last N messages:
```javascript
const MAX_HISTORY = 10;

const trimmedMessages = [
    messages[0],                        // always keep system message
    ...messages.slice(1).slice(-MAX_HISTORY)  // last 10 messages only
];
```

Note: trimming only happens when sending to API. Full history is still stored in session.

---

### 3. Session Management
Store conversation history per user in an in-memory object:

```javascript
const sessions = {}; // key: sessionId, value: messages array

// Create session
if (!sessions[sessionId]) {
    sessions[sessionId] = [
        { role: "system", content: "You are a helpful assistant." }
    ];
}

// Add to session
sessions[sessionId].push({ role: "user", content: message });

// Delete session
delete sessions[sessionId];

// List sessions
Object.keys(sessions);
```

**Important limitation:** In-memory sessions are lost when server restarts. Production apps use Redis or a database for persistent session storage.

---

### 4. Express — What It Actually Does

Express is a Node.js web framework. It does three things:

**A) Exposes HTTP Endpoints**
```javascript
app.post("/chat", handler)           // handle POST requests
app.get("/sessions", handler)        // handle GET requests
app.delete("/chat/:sessionId", handler) // handle DELETE requests
```

**B) Handles HTTP Protocol**
Without Express you'd manually parse raw HTTP bytes, headers, body, and format responses. Express handles all of this — giving you clean `req` and `res` objects.

**C) Middleware Pipeline**
Code that runs on every request before hitting your route handler:
```javascript
app.use(express.json())     // parses JSON body → req.body
app.use(cors())             // allows frontend to call your API
app.use(authMiddleware())   // checks if user is logged in
app.use(rateLimiter())      // limits requests per user
```

Each middleware runs in order. This is how production APIs handle auth, logging, and rate limiting without touching route logic.

```
Incoming Request
    ↓
express.json()      ← parses body
    ↓
cors()              ← checks origin
    ↓
authMiddleware()    ← checks token
    ↓
rateLimiter()       ← checks limits
    ↓
Route Handler       ← your actual logic
    ↓
Response sent
```

---

### 5. HTTP Status Codes

| Code | Meaning | When to use |
|------|---------|-------------|
| `200` | OK | Request succeeded |
| `400` | Bad Request | Client sent incomplete or invalid data |
| `404` | Not Found | Requested resource doesn't exist |
| `500` | Internal Server Error | Something broke on your end |

---

## New Syntaxes Reference

| Syntax | What it does |
|--------|-------------|
| `express()` | Creates an Express application instance |
| `app.use(middleware)` | Runs middleware on every incoming request |
| `app.post("/path", fn)` | Defines a POST route handler |
| `app.get("/path", fn)` | Defines a GET route handler |
| `app.delete("/path/:id", fn)` | Defines a DELETE route with URL parameter |
| `req.body` | Parsed JSON from request body |
| `req.params.id` | URL parameter from route path |
| `res.status(200).json({})` | Sends JSON response with HTTP status code |
| `app.listen(3000, fn)` | Starts server on specified port |
| `Object.keys(obj)` | Returns array of all keys in an object |
| `Object.keys(obj).map(fn)` | Transforms all keys into a new array |
| `delete obj[key]` | Removes a key-value pair from an object |
| `messages.slice(1).slice(-N)` | Skips first item then keeps last N items |

---

## API Endpoints

| Method | Path | Body | Description |
|--------|------|------|-------------|
| `POST` | `/chat` | `{ sessionId, message }` | Send message to agent |
| `GET` | `/sessions` | — | List all active sessions |
| `DELETE` | `/chat/:sessionId` | — | Clear a specific session |

---

## Testing with curl

```bash
# Send a message
curl -X POST http://localhost:3000/chat \
  -H "Content-Type: application/json" \
  -d '{"sessionId": "user1", "message": "What is the weather in Agra?"}'

# Follow up in same session
curl -X POST http://localhost:3000/chat \
  -H "Content-Type: application/json" \
  -d '{"sessionId": "user1", "message": "Save that as a note"}'

# List active sessions
curl http://localhost:3000/sessions

# Clear a session
curl -X DELETE http://localhost:3000/chat/user1
```

---

## ⚠️ Known Limitations

### 1. Model Reliability on Groq Free Tier
Groq's free tier uses shared infrastructure — models can behave unpredictably:
- Models sometimes return raw tool call syntax instead of executing tools
- Models can loop unexpectedly without giving a final answer
- No SLA or uptime guarantee

**For learning:** Use `llama-3.3-70b-versatile` with `tool_choice: "auto"` for best results.

**For production SaaS:** Switch to Anthropic or OpenAI paid tier. Implement model fallback pattern as safety net. Code change is minimal — only client initialization and model name changes.

### 2. In-Memory Sessions
Sessions are stored in a JavaScript object — they are lost on server restart. For production use Redis or a database.

### 3. No Authentication
Anyone who knows your server URL can create sessions and use your API. Authentication middleware needs to be added before going to production.

---

## Architecture Overview

```
                    ┌─────────────────┐
                    │   Client        │
                    │ (curl/frontend) │
                    └────────┬────────┘
                             │ HTTP
                             ▼
                    ┌─────────────────┐
                    │   server.js     │
                    │   (Express)     │
                    │                 │
                    │ • Routes        │
                    │ • Sessions      │
                    │ • Middleware    │
                    └────────┬────────┘
                             │
                             ▼
                    ┌─────────────────┐
                    │   agent.js      │
                    │   (Agent Loop)  │
                    │                 │
                    │ • Tool schemas  │
                    │ • Tool router   │
                    │ • Sliding window│
                    └────────┬────────┘
                             │
              ┌──────────────┼──────────────┐
              ▼              ▼              ▼
    ┌──────────────┐ ┌──────────────┐ ┌──────────────┐
    │calculator.js │ │ weather.js   │ │  notes.js    │
    │              │ │              │ │              │
    │ eval(expr)   │ │ fetch API    │ │ fs read/write│
    └──────────────┘ └──────┬───────┘ └──────────────┘
                            │
                            ▼
                   ┌─────────────────┐
                   │ OpenWeatherMap  │
                   │     API         │
                   └─────────────────┘
```