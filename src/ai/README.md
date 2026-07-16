# AI Module

Provider-agnostic AI chat support for FitAI. Written in plain JavaScript (ESM).

## Folder structure

```
src/ai/
├── providers/
│   └── GeminiProvider.js   # ONLY implemented provider (Gemini 2.5 Flash)
├── AIProvider.js           # Base "interface" every provider must implement
├── AIService.js            # Picks a provider based on AI_PROVIDER, exposes chat()
├── index.js                # Public entry point for the rest of the app
├── demo.js                 # Small manual test script
└── README.md               # This file

src/config/ai.js             # Central AI configuration (model, temperature, etc.)
```

## How it works

1. The rest of the app imports `AIService` from `src/ai/index.js` and calls
   `service.chat(prompt)`. That's the only method the app should ever call.
2. `AIService` reads `config/ai.js`, which reads `AI_PROVIDER` from the
   environment, and instantiates the matching provider class.
3. The provider (e.g. `GeminiProvider`) implements the actual API call and
   returns plain text back to `AIService`.
4. `AIService` wraps the result in a consistent response shape:

   ```json
   {
     "success": true,
     "provider": "gemini",
     "answer": "..."
   }
   ```

   On failure, `success` is `false` and `answer` contains a friendly error
   message — raw SDK errors are never leaked to callers.

## Switching providers (now vs. future)

Today, only `gemini` is supported. Switching providers in the future is
designed to be a **one-line env change**, nothing else:

```env
AI_PROVIDER=gemini
```

No application code outside `src/ai/` should ever import a provider
directly, or check which provider is active. Everything goes through
`AIService`.

## Adding a new provider later

When you're ready to add another provider (OpenAI, Claude, Groq, Ollama,
Azure, etc.), follow these steps:

1. Create a new file: `src/ai/providers/<Name>Provider.js`.
2. Extend `AIProvider` (from `src/ai/AIProvider.js`) and implement:

   ```js
   export class OpenAIProvider extends AIProvider {
     async chat(prompt) {
       // provider-specific SDK call here
       // return the answer as a plain string
     }
   }
   ```

3. Keep ALL vendor-specific code (SDK client setup, request/response
   shaping, error classification) inside that one file — exactly like
   `GeminiProvider.js` does for Gemini.
4. Register it in `AIService._createProvider()`:

   ```js
   // Future:
   // if (providerName === "openai") return new OpenAIProvider();
   ```

5. Add its env vars to `.env` (commented placeholders already exist, see
   `.env.example` at the project root).
6. Set `AI_PROVIDER=openai` to switch — no other file needs to change.

## Files you should never touch when adding a provider

- `AIService.js` — only add the one `if` branch described above.
- `index.js` — no changes needed.
- Any route/controller/screen that calls `AIService` — no changes needed.
