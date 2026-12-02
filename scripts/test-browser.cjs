// Requires a running local server and a disposable Chrome/Edge CDP profile.
const {spawnSync} = require('node:child_process');
const suites = ['browser', 'dialog-browser', 'product-browser', 'lifecycle-browser', 'robustness-browser', 'import-browser', 'offline-controls'];
for (const suite of suites) {
  const result = spawnSync(process.execPath, [`tests/${suite}.cjs`], {
    stdio: 'inherit', env: process.env, timeout: 60000,
  });
  if (result.error) console.error(result.error.message);
  if (result.status !== 0) process.exit(result.status || 1);
}
