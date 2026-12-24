// Build isolated benchmarks from the production worker; no wallet or RPC is used.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const root = path.resolve(__dirname, '../..');
const modules = process.env.STRUCTS_NODE_MODULES || path.join(root, 'src/node_modules');
const webpack = require(path.join(modules, 'webpack'));
const output = path.resolve(process.argv[2] || '');
if (!process.argv[2] || !fs.existsSync(output)) throw new Error('Supply the isolated preview JS directory');
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'structs-worker-benchmark-'));
let source = fs.readFileSync(path.join(root, 'src/js/workers/TaskWorker.js'), 'utf8');
source = source.replace(/from "\.\.\//g, `from "${root}/src/js/`);
function patch(text, from, to) {
  if (text.split(from).length !== 2) throw new Error('Worker changed; review the benchmark adapter: ' + from);
  return text.replace(from, to);
}
source = patch(source, 'let sessionIterations = 0;', 'let sessionIterations = 0; let benchmarkStart;');
source = patch(source, 'function work() {', 'function work() { benchmarkStart ??= performance.now();');
const counted = 'state.iterations_since_last_start = sessionIterations += TASK.HASH_BATCH_SIZE;';
source = patch(source, counted, `${counted}
    if (sessionIterations === 8388608) {
        postMessage({benchmark: {iterations: sessionIterations, elapsedMs: performance.now() - benchmarkStart}});
        return;
    }`);
const channel = source;
const timer = patch(patch(source, 'const batchChannel = new MessageChannel();\nbatchChannel.port1.onmessage = work;\n', ''),
  'batchChannel.port2.postMessage(null);', 'setTimeout(work, 0);');
if (timer.includes('batchChannel.')) throw new Error('Worker scheduler changed; review the benchmark adapter');
fs.writeFileSync(path.join(temporary, 'timer.js'), timer);
fs.writeFileSync(path.join(temporary, 'channel.js'), channel);
const entry = Object.fromEntries(['timer', 'channel'].map(name => [name, path.join(temporary, name + '.js')]));
webpack({mode:'production',target:'webworker',entry,output:{path:output,filename:'review-worker-[name].js'},
  resolve:{modules:[modules,'node_modules']}}, (error, stats) => {
  try {
    if (error || stats.hasErrors()) throw error || new Error(stats.toString({all:false,errors:true}));
    fs.copyFileSync(path.join(__dirname, 'worker-benchmark.html'), path.join(output, 'worker-benchmark.html'));
    console.log('Built timer/MessageChannel benchmark with identical hashes and batches.');
  } catch (failure) { console.error(failure); process.exitCode = 1; }
  finally { fs.rmSync(temporary, {recursive:true,force:true}); }
});
