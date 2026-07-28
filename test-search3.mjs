import fetch from 'node-fetch';
async function test() {
  try {
    const res = await fetch('http://localhost:3000/api/search-content', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ questionOrSubject: "jw.org/fr/biblioth%C3%A8que/revues/tour-de-garde-etude-mai-2026/Envisages-tu-de-faire-des-%C3%A9tudes-Prends-de-sages-d%C3%A9cisions/", language: "fr", confirmMode: false })
    });
    // This will return stream if confirmMode is false, let's just use the server code directly
  } catch (e) {
    console.error(e);
  }
}
test();
