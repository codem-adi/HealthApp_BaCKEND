/**
 * @typedef {Object} AIProvider
 * @property {(prompt: string) => Promise<string>} chat
 *   Sends a prompt to the underlying AI model and resolves with the
 *   generated answer text.
 */

/**
 * Base class describing the AIProvider contract.
 *
 * Every concrete provider (Gemini today; OpenAI/Claude/Groq/etc. in the
 * future) MUST extend this class and implement `chat()`. The rest of the
 * application only ever talks to this shape, never to a specific provider,
 * which is what makes providers swappable via a single env variable.
 */
export class AIProvider {
  /**
   * @param {string} prompt
   * @returns {Promise<string>}
   */
  // eslint-disable-next-line no-unused-vars
  async chat(prompt) {
    throw new Error("AIProvider.chat() must be implemented by a subclass.");
  }
}

export default AIProvider;
