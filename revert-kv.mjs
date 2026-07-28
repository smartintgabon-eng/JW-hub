import fs from 'fs';

for (const file of ['api/search-content.js', 'api/generate-content.js']) {
  let content = fs.readFileSync(file, 'utf8');
  content = content.replace("import { Redis } from '@upstash/redis';\nconst kv = new Redis({ url: process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL, token: process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN });", "import { kv } from '@vercel/kv';");
  
  content = content.replace(/\(process\.env\.KV_REST_API_URL \|\| process\.env\.UPSTASH_REDIS_REST_URL\) && \(process\.env\.KV_REST_API_TOKEN \|\| process\.env\.UPSTASH_REDIS_REST_TOKEN\)/g, "process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN");
  
  fs.writeFileSync(file, content);
}
