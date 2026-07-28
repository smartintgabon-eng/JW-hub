import fs from 'fs';

for (const file of ['api/search-content.js', 'api/generate-content.js']) {
  let content = fs.readFileSync(file, 'utf8');
  content = content.replace("import { kv } from '@vercel/kv';", "import { Redis } from '@upstash/redis';\nconst kv = new Redis({ url: process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL, token: process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN });");
  
  // also update process.env checks
  content = content.replace(/process\.env\.KV_REST_API_URL && process\.env\.KV_REST_API_TOKEN/g, "(process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL) && (process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN)");
  
  fs.writeFileSync(file, content);
}
