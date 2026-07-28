import { exec } from 'child_process';
const child = exec('node dist/server.cjs');
child.stdout.on('data', data => console.log('OUT:', data));
child.stderr.on('data', data => console.error('ERR:', data));
setTimeout(() => child.kill(), 3000);
