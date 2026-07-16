// Quick manual test for the AI module.
// Usage: AI_PROVIDER=gemini GEMINI_API_KEY=xxx node src/ai/demo.js "your prompt"
import { AIService } from "./index.js";

const prompt = process.argv.slice(2).join(" ") || "Give me a 3-line motivational fitness tip.";

const service = new AIService();
const result = await service.chat(prompt);

console.log(JSON.stringify(result, null, 2));
