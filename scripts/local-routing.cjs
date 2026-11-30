/* Reuse an existing OSRM dataset; never downloads, preprocesses or installs. */
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

function probeUrl(env) {
  const base = new URL(env.OSRM_MOTORBIKE_BASE_URL);
  if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password)
    throw new Error('OSRM_MOTORBIKE_BASE_URL must be an HTTP(S) URL without credentials.');
  const latitude = Number(env.EXPO_PUBLIC_SERVICE_CENTER_LATITUDE);
  const longitude = Number(env.EXPO_PUBLIC_SERVICE_CENTER_LONGITUDE);
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    Math.abs(latitude) > 90 ||
    Math.abs(longitude) > 180
  )
    throw new Error('Set the service-area center in .env to verify OSRM.');
  const profile = env.OSRM_PROFILE || 'driving';
  if (!/^[a-z0-9_-]{2,40}$/.test(profile)) throw new Error('Invalid OSRM_PROFILE.');
  return `${base.href.replace(/\/+$/, '')}/table/v1/${profile}/${longitude},${latitude};${longitude},${latitude}?sources=0&destinations=1&annotations=duration,distance`;
}
async function ready(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(3000) });
    const data = await response.json();
    return (
      response.ok &&
      data.code === 'Ok' &&
      Number.isFinite(data.durations?.[0]?.[0]) &&
      Number.isFinite(data.distances?.[0]?.[0])
    );
  } catch {
    return false;
  }
}
async function ensureRouting(env, root) {
  const url = probeUrl(env);
  if (await ready(url)) {
    console.log('OSRM READY: reusing existing routing service.');
    return () => {};
  }
  const base = new URL(env.OSRM_MOTORBIKE_BASE_URL);
  const distro = env.DEV_OSRM_WSL_DISTRO;
  const executable = env.DEV_OSRM_WSL_EXECUTABLE;
  const directory = env.DEV_OSRM_DATA_DIR;
  if (
    process.platform !== 'win32' ||
    !['localhost', '127.0.0.1'].includes(base.hostname) ||
    !distro ||
    !executable ||
    !directory
  )
    throw new Error(
      'OSRM is not responding. Start the configured routing service or configure DEV_OSRM_WSL_DISTRO, DEV_OSRM_WSL_EXECUTABLE and DEV_OSRM_DATA_DIR in .env. No app routing can run without OSRM.',
    );
  const dataset = path.join(path.resolve(directory), 'map.osrm');
  if (!fs.existsSync(dataset + '.properties'))
    throw new Error('Existing processed OSRM data not found; nothing was downloaded.');
  const logPath = path.join(root, '.tmp', 'local-development', 'osrm.log');
  fs.mkdirSync(path.dirname(logPath), { recursive: true });
  const log = fs.openSync(logPath, 'w');
  // The shell waits on this launcher's stdin. Closing it stops only its own worker,
  // including if Node exits unexpectedly; existing external OSRM is never stopped.
  const script =
    '"$@" & worker=$!; trap \'kill "$worker" 2>/dev/null; wait "$worker" 2>/dev/null\' EXIT; read -r finished';
  const child = spawn(
    'wsl.exe',
    [
      '-d',
      distro,
      '--cd',
      path.dirname(dataset),
      '--exec',
      'sh',
      '-c',
      script,
      'local-osrm',
      executable,
      '--algorithm',
      'mld',
      '--ip',
      '0.0.0.0',
      '--port',
      base.port || '80',
      '--threads',
      '2',
      '--verbosity',
      'WARNING',
      // This OSRM build rejects a non-ASCII absolute dataset path. WSL changes
      // directory first, so OSRM receives only the ASCII basename.
      'map.osrm',
    ],
    { cwd: root, windowsHide: true, stdio: ['pipe', log, log] },
  );
  fs.closeSync(log);
  let failure;
  child.on('error', (error) => {
    failure = error;
  });
  child.stdin.on('error', () => {});
  const stop = () => {
    if (!child.stdin.destroyed) child.stdin.end();
  };
  process.once('exit', stop);
  console.log('Starting existing OSRM in WSL (2 threads, no downloads)...');
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline && !failure && child.exitCode === null) {
    if (await ready(url)) {
      console.log('OSRM READY: routing table verified.');
      return stop;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  stop();
  throw new Error(`OSRM did not become ready. See ${logPath}`);
}
module.exports = { probeUrl, ready, ensureRouting };
