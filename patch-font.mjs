import fs from 'fs';
let content = fs.readFileSync('index.html', 'utf8');

if (!content.includes('fonts.googleapis.com')) {
    content = content.replace('</head>', `    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
    <style>body { font-family: 'Inter', sans-serif; }</style>
  </head>`);
    fs.writeFileSync('index.html', content);
    console.log('Font updated');
} else {
    console.log('Font already updated');
}
