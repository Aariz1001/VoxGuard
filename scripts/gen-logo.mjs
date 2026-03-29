// Generate the VoxGuard logo via OpenRouter
import OpenRouter from "@openrouter/sdk";
import { writeFileSync, mkdirSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUTPUT = join(__dirname, "..", "assets", "logo.png");

const client = new OpenRouter({
  apiKey: process.env.OPENROUTER_API_KEY,
});

async function main() {
  console.log("Generating VoxGuard logo via OpenRouter gpt-image-1...");

  const result = await client.chat.completions.create({
    model: "openai/gpt-image-1",
    messages: [
      {
        role: "user",
        content:
          "Generate a sleek, modern logo icon for VOXGUARD - an AI voice intent classification system. " +
          "Dark background (#0a0a0f). The logo features a stylized audio waveform morphing into " +
          "a shield shape, with electric indigo (#6366f1) as the primary accent color, and subtle " +
          "emerald green (#10b981) and crimson red (#f43f5e) gradient highlights representing " +
          "backchannel and interrupt detection. Minimalist, tech-forward, suitable as an app icon. " +
          "No text in the logo - just the icon mark. Clean vector style with subtle glow effects.",
      },
    ],
  });

  // Inspect full response structure
  console.log("Response keys:", Object.keys(result));
  const msg = result.choices?.[0]?.message;
  console.log("Message keys:", msg ? Object.keys(msg) : "no message");
  console.log("Content type:", typeof msg?.content);
  
  // Try to find image data
  const content = msg?.content;
  
  if (Array.isArray(content)) {
    for (const part of content) {
      if (part.type === "image_url") {
        const url = part.image_url?.url || "";
        if (url.startsWith("data:")) {
          const b64 = url.split(",")[1];
          mkdirSync(dirname(OUTPUT), { recursive: true });
          writeFileSync(OUTPUT, Buffer.from(b64, "base64"));
          console.log("SUCCESS: Logo saved to", OUTPUT);
          return;
        }
      }
    }
    console.log("Parts found:", JSON.stringify(content).slice(0, 500));
  }

  // Check for output_images or other fields
  if (result.output) {
    console.log("Output field:", JSON.stringify(result.output).slice(0, 500));
  }
  
  // Full dump for debugging
  console.log("Full response:", JSON.stringify(result, null, 2).slice(0, 2000));
}

main().catch(console.error);
