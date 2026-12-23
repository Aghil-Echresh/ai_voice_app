import OpenAI from "openai";

const apiKey = process.env.HACKROUTER_KEY;
if (!apiKey) {
  console.error("HACKROUTER_KEY is not configured. Add it as a GitHub Actions secret.");
  process.exit(1);
}

const client = new OpenAI({
  baseURL: "https://api.hackrouter.ai/v1",
  apiKey,
});

try {
  const answer = await client.chat.completions.create({
    model: "deepseek-v4.1-flash",
    messages: [{ role: "user", content: "Hello" }],
  });
  console.log(answer.choices[0]?.message?.content ?? "(No text returned)");
} catch (error) {
  console.error("HackRouter request failed:", error.message);
  process.exit(1);
}
