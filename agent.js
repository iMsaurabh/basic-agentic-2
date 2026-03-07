import 'dotenv/config';
import Groq from 'groq-sdk';
import { calculator } from './tools/calculator.js';
import { getWeather } from './tools/weather.js';
import { saveNote, readNotes, deleteNotes } from './tools/notes.js';

import logger from "./logger.js";

//initialize Groq client
const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
const model = "llama-3.3-70b-versatile";

//Step1: Define tools
const tools = [
    {
        type: "function",
        function: {                        // ← must be nested inside "function" key
            name: "calculator",
            description: "Use this ONLY when the user explicitly asks to calculate or solve a math expression.Do not use this for any other purpose",
            parameters: {
                type: "object",            // ← required
                properties: {              // ← parameters go inside "properties"
                    expression: {
                        type: "string",    // ← must be an object with "type" key
                        description: "The math expression to evaluate"
                    }
                },
                required: ["expression"]   // ← goes inside parameters, not outside
            }
        }
    },
    {
        type: "function",
        function: {
            name: "weather",
            description: "Get weather information for a city",
            parameters: {
                type: "object",
                properties: {
                    city: {
                        type: "string",
                        description: "The city name to get weather for"
                    }
                },
                required: ["city"]
            }
        }
    },
    {
        type: "function",
        function: {
            name: "saveNote",
            description: "Save a new note, only if user explicitly asks to save a note or save something for later",
            parameters: {
                type: "object",
                properties: {
                    note: {
                        type: "string",
                        description: "The note text to save"
                    }
                },
                required: ["note"]
            }
        }
    },
    {
        type: "function",
        function: {
            name: "readNotes",
            description: "Read all saved notes, only if user explicitly asks to read notes or see saved notes",
            parameters: {
                type: "object",
                properties: {},
                required: []
            }
        }
    },
    {
        type: "function",
        function: {
            name: "deleteNotes",
            description: "Delete all saved notes, only if user explicitly asks to delete all notes",
            parameters: {
                type: "object",
                properties: {},
                required: []
            }
        }
    }
]

//step3: Map tool names to actual functions
const toolFunctions = {
    calculator: calculator,
    weather: getWeather,
    saveNote: saveNote,
    readNotes: readNotes,
    deleteNotes: deleteNotes
}

// At the bottom of agent.js, replace your console.log with:
export async function runAgent(messages) {
    try {
        //Day 22 implementation to store chat history

        const MAX_HISTORY = 10;

        // Always keep system message + last MAX_HISTORY messages
        const trimmedMessages = [
            messages[0], // system message
            ...messages.slice(1).slice(-MAX_HISTORY)
        ];

        let response = await groq.chat.completions.create({
            model,
            tools,
            messages: trimmedMessages, // use trimmed version for API call
            tool_choice: "auto"
        });

        let message = response.choices[0].message;

        // Safety counter — stops after 10 iterations no matter what
        let iterations = 0;
        const MAX_ITERATIONS = 5;

        while (message.tool_calls && message.tool_calls.length > 0) {

            // Increment and check limit
            iterations++;
            if (iterations > MAX_ITERATIONS) {
                logger.info("Max iterations reached, stopping loop.");
                break; // ← exits the while loop
            }

            trimmedMessages.push(message);

            for (const toolCall of message.tool_calls) {
                const toolName = toolCall.function.name;
                const toolArgs = JSON.parse(toolCall.function.arguments);

                const toolFunction = toolFunctions[toolName];

                if (!toolFunction) {
                    trimmedMessages.push({
                        role: "tool",
                        tool_call_id: toolCall.id,
                        content: `Tool "${toolName}" is not available.`
                    });
                    continue;
                }

                const toolResult = await toolFunction(toolArgs);
                logger.info(`Tool result: ${toolResult}`);

                trimmedMessages.push({
                    role: "tool",
                    tool_call_id: toolCall.id,
                    content: String(toolResult)
                });
            }

            response = await groq.chat.completions.create({ model, tools, messages: trimmedMessages, tool_choice: "auto" });
            message = response.choices[0].message;
        }

        return message.content;
    } catch (error) {
        logger.error("Error in Agent:", { message: error.message, stack: error.stack });
        return "Sorry, something went wrong while processing your request.";
    }
}