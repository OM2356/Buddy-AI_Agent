import 'dotenv/config';
import {
  generateBuddyReply,
  isGeminiConfigured,
  resolveGeminiModels,
} from '../server/ai.ts';

async function main() {
  let exitCode = 0;

  try {
    const models = resolveGeminiModels();
    console.log(`PASS [model-config]: primary=${models.primary}, fallback=${models.fallback}`);
  } catch (err) {
    console.error(`FAIL [model-config]: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }

  if (!isGeminiConfigured()) {
    console.log('FAIL [api-key]: GEMINI_API_KEY is not configured in environment.');
    process.exitCode = 1;
    return;
  }
  console.log('PASS [api-key]: GEMINI_API_KEY is present.');

  try {
    const reply = await generateBuddyReply({
      history: [],
      userMessage: 'Reply in one short friendly sentence confirming you can help older adults stay safe online.',
      language: 'en',
    });
    console.log(`PASS [live-generate]: model=${reply.model}, sample="${reply.text.slice(0, 120)}"`);
  } catch (err) {
    console.error(`FAIL [live-generate]: ${err instanceof Error ? err.message : String(err)}`);
    exitCode = 1;
  }

  process.exitCode = exitCode;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
