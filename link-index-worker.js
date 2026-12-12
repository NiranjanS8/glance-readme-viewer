const { parentPort } = require('worker_threads');
const { LinkIndex } = require('./link-index');
const index = new LinkIndex();
let pending = null, running = false;
parentPort.on('message', async (request) => {
  pending = request;
  if (running) return;
  running = true;
  while (pending) {
    const job = pending; pending = null;
    try { parentPort.postMessage({ id: job.id, result: await index.build(job.root, job.files, job.single) }); }
    catch { parentPort.postMessage({ id: job.id, error: 'Could not check links' }); }
  }
  running = false;
});
