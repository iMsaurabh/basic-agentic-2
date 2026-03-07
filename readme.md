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

---

# Day 23 — Production Hardening
## 30-Day Web Development Learning Path

---

## What We Added

Took the working agent from Days 21-22 and hardened it for real use:

- **Error Handling** — three layer protection against crashes
- **Input Validation** — protect API from bad or malicious input
- **Rate Limiting** — prevent API abuse and cost overruns
- **Structured Logging** — production grade logs with winston and morgan
- **Persistent Sessions** — conversations survive server restarts

---

## New Files Added

```
day23/
├── logger.js           ← winston logger configuration
├── sessionStore.js     ← file based session persistence
├── logs/
│   ├── combined.log    ← all log levels
│   └── error.log       ← error level only
└── sessions.json       ← persisted session data (gitignored)
```

---

## Core Concepts

### 1. Three Layer Error Handling

Errors are caught at three levels so nothing reaches the user as a crash:

```
Tool level      ← each tool handles its own failures
    ↓
Agent level     ← agent loop catches unexpected failures
    ↓
Route level     ← Express catches anything that slips through
```

**Tool level** — wrap each tool in try/catch, return error string instead of throwing:
```javascript
export async function getWeather({ city }) {
    try {
        // tool logic
    } catch (error) {
        return `Error: Weather service unavailable. ${error.message}`;
    }
}
```

**Agent level** — wrap entire runAgent() in try/catch:
```javascript
export async function runAgent(messages) {
    try {
        // agent loop
    } catch (error) {
        logger.error("Agent error", { message: error.message });
        return "I encountered an error. Please try again.";
    }
}
```

**Route level** — global error handler in Express:
```javascript
// Must be AFTER all routes — order matters
// Four parameters = Express treats this as error handler
app.use((err, req, res, next) => {
    logger.error("Unhandled error", { message: err.message, stack: err.stack });
    res.status(500).json({ error: "Internal server error" });
});
```

---

### 2. `next(error)` — Express Error Flow

Every route handler receives `req`, `res`, and `next`. Calling `next(error)` skips all remaining middleware and jumps straight to the error handler:

```javascript
app.post("/chat", async (req, res, next) => {
    try {
        // your logic
    } catch (error) {
        next(error); // ← drops down to global error handler
    }
});
```

```
Normal flow:    middleware1 → middleware2 → route handler → response
Error flow:     middleware1 → next(error) → error handler → response
```

| Call | Meaning |
|------|---------|
| `next()` | Move to next middleware normally |
| `next(error)` | Something went wrong, skip to error handler |

---

### 3. Middleware — Definition and Pipeline

Middleware is any function that runs between a request arriving and your route handler responding. Every middleware has the same signature:

```javascript
function myMiddleware(req, res, next) {
    // do something
    next(); // pass to next middleware
}
```

**Pipeline order matters** — middleware runs top to bottom in the order you register it:

```
Incoming Request
    ↓
express.json()        ← parses JSON body into req.body
    ↓
morgan()              ← logs the HTTP request
    ↓
globalLimiter()       ← checks request count
    ↓
validateChat()        ← validates input fields
    ↓
checkValidation()     ← checks if validation passed
    ↓
route handler         ← your actual business logic
    ↓
error handler         ← catches anything that went wrong
    ↓
Response sent
```

**`app.use` vs `app.post`:**

| | Applies to | Use for |
|---|---|---|
| `app.use(fn)` | ALL requests | Global middleware like logging, parsing |
| `app.use("/path", fn)` | All requests to /path | Path specific middleware |
| `app.post("/path", fn)` | POST requests to /path only | Route handlers |

---

### 4. Input Validation with express-validator

Validates request data before it reaches your business logic:

```javascript
import { body, validationResult } from "express-validator";

// Define rules
const validateChat = [
    body("sessionId")
        .isString()
        .trim()                          // removes whitespace
        .notEmpty()
        .withMessage("sessionId is required")
        .isLength({ max: 50 })
        .withMessage("sessionId too long"),

    body("message")
        .isString()
        .trim()
        .notEmpty()
        .withMessage("message is required")
        .isLength({ min: 1, max: 1000 })
        .withMessage("message must be between 1 and 1000 characters"),
];

// Check results middleware
function checkValidation(req, res, next) {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        logger.warn("Validation failed", {
            path: req.path,
            method: req.method,
            errors: errors.array(),
            ip: req.ip
        });
        return res.status(400).json({ errors: errors.array() });
    }
    next();
}

// Apply to route — runs in order left to right
app.post("/chat", chatLimiter, validateChat, checkValidation, async (req, res, next) => {
    // req.body is guaranteed valid here
});
```

---

### 5. Rate Limiting

Prevents API abuse and protects your usage costs:

```javascript
import rateLimit from "express-rate-limit";

// Global — all routes
const globalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 100,                  // 100 requests per window per IP
    message: { error: "Too many requests, please try again after 15 minutes" },
    standardHeaders: true,     // adds rate limit info to response headers
    legacyHeaders: false
});

// Strict — chat route only (AI calls are expensive)
const chatLimiter = rateLimit({
    windowMs: 60 * 1000,  // 1 minute
    max: 10,              // 10 requests per minute per IP
    message: { error: "Too many chat requests, please wait a minute" },
    standardHeaders: true,
    legacyHeaders: false
});

app.use(globalLimiter);                              // applies to all routes
app.post("/chat", chatLimiter, ...);                 // applies to /chat only
```

---

### 6. Structured Logging with Winston

Replace scattered `console.log` with structured, leveled, persistent logs:

```javascript
import winston from "winston";

const logger = winston.createLogger({
    level: "info",  // log info and above (info, warn, error)
    transports: [
        new winston.transports.Console({ ... }),           // terminal output
        new winston.transports.File({ filename: "logs/error.log", level: "error" }),  // errors only
        new winston.transports.File({ filename: "logs/combined.log" })                // everything
    ]
});
```

**Log levels — use the right one:**

| Level | Method | When to use |
|-------|--------|-------------|
| error | `logger.error()` | Something broke, needs attention |
| warn | `logger.warn()` | Suspicious, might be a problem |
| info | `logger.info()` | Normal operations |
| debug | `logger.debug()` | Detailed debugging info |

**Morgan** automatically logs every HTTP request:
```javascript
import morgan from "morgan";

// Pipes morgan output through winston instead of console.log
app.use(morgan("combined", {
    stream: { write: (message) => logger.info(message.trim()) }
}));
```

**Custom log format** — control field order in log files:
```javascript
winston.format.printf(({ timestamp, level, message, path, method, errors, ...meta }) => {
    const log = { timestamp, path, method, message, errors, ...meta };
    Object.keys(log).forEach(key => log[key] === undefined && delete log[key]);
    return JSON.stringify(log);
})
```

---

### 7. Persistent Sessions with File Store

Sessions stored in memory are lost on server restart. File based storage persists them:

```javascript
// sessionStore.js
export function loadSessions() {
    if (!fs.existsSync(SESSIONS_FILE)) return {};
    return JSON.parse(fs.readFileSync(SESSIONS_FILE, "utf8"));
}

export function saveSessions(sessions) {
    // null, 2 = pretty print JSON — human readable file
    fs.writeFileSync(SESSIONS_FILE, JSON.stringify(sessions, null, 2));
}

// server.js — load on startup
const sessions = loadSessions();

// server.js — save after every change
sessions[sessionId].push({ role: "assistant", content: reply });
saveSessions(sessions);
```

---

## New Syntaxes Reference

| Syntax | What it does |
|--------|-------------|
| `app.use((err, req, res, next) => {})` | Global error handler — 4 params tells Express it's an error handler |
| `next(error)` | Skips to error handler middleware |
| `body("field").isString()` | Validates field is a string |
| `body("field").trim()` | Removes whitespace from field value |
| `body("field").notEmpty()` | Ensures field is not empty after trim |
| `body("field").isLength({max})` | Validates field length |
| `body("field").withMessage()` | Custom error message for failed validation |
| `validationResult(req)` | Collects all validation errors from request |
| `errors.isEmpty()` | Returns true if no validation errors |
| `errors.array()` | Returns validation errors as array |
| `rateLimit({ windowMs, max })` | Creates rate limiter middleware |
| `winston.createLogger()` | Creates a logger instance |
| `winston.format.combine()` | Merges multiple log formatters |
| `winston.format.timestamp()` | Adds timestamp to log entries |
| `winston.format.printf()` | Custom log output format |
| `winston.transports.File()` | Writes logs to file |
| `JSON.stringify(obj, null, 2)` | Converts object to pretty printed JSON string |
| `JSON.parse(string)` | Converts JSON string back to JS object |
| `req.ip` | IP address of the request sender |
| `req.path` | Path of the request e.g. "/chat" |
| `req.method` | HTTP method e.g. "POST" |

---

## ⚠️ Known Limitations

### File Based Sessions
`sessions.json` works for single server deployments. For multiple servers or high traffic you need Redis — a fast in-memory database designed for session storage. We'll cover this in later days.

### File Based Logs
Writing logs to local files works for single server. In production logs should be shipped to a centralized service like Datadog, Papertrail, or CloudWatch so you can search and alert across all servers.

### Rate Limiting by IP
`express-rate-limit` tracks by IP address by default. This breaks behind load balancers where all requests appear to come from the same IP. Production fix: use `app.set("trust proxy", 1)` and rate limit by user ID instead.

---

## Architecture — End of Day 23

```
Client Request
    ↓
globalLimiter         ← rate limiting
    ↓
morgan                ← HTTP request logging
    ↓
express.json()        ← body parsing
    ↓
chatLimiter           ← chat specific rate limit
    ↓
validateChat          ← input validation rules
    ↓
checkValidation       ← validation error check
    ↓
route handler         ← business logic
    ↓
sessionStore          ← persist to sessions.json
    ↓
agent.js              ← agent loop
    ↓
tools/                ← real world actions
    ↓
Response sent
    ↓
error handler         ← catches anything that went wrong
```