// Creates an intentionally oversized local image fixture without storing 5 MB in Git.
const fs = require('node:fs');
const path = require('node:path');
const target = path.join(__dirname, 'fixtures', 'oversized-export-image.png');
fs.writeFileSync(target, Buffer.alloc(5 * 1024 * 1024 + 1));
console.log(target);
