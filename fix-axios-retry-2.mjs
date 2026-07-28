import fs from 'fs';
for (const file of ['api/search-content.js', 'api/generate-content.js']) {
  let content = fs.readFileSync(file, 'utf8');
  content = content.replace("import _axiosRetry from 'axios-retry';\nconst axiosRetry = _axiosRetry.default || _axiosRetry;", "import axiosRetryPkg from 'axios-retry';\nconst axiosRetry = (typeof axiosRetryPkg === 'function') ? axiosRetryPkg : axiosRetryPkg.default;");
  fs.writeFileSync(file, content);
}
