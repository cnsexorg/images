import fs from 'node:fs';
import path from 'node:path';

const dist = path.join(process.cwd(), 'dist');
fs.mkdirSync(dist, { recursive: true });
fs.writeFileSync(path.join(dist, 'CNAME'), 'images.cnsex.org\n');
console.log('wrote dist/CNAME');
