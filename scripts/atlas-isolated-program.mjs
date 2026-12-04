import { spawn, execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';

const command = promisify(execFile);

export function makeIsolatedProgram(image) {
  if (!image) return null;
  let observed;
  const inspect = () => {
    if (observed?.until > Date.now()) return observed.result;
    const result = command('docker', ['image', 'inspect', '--format', '{{.Id}}', image], { windowsHide: true, timeout: 2000 })
      .then(({ stdout }) => {
        const id = stdout.trim();
        return /^sha256:[a-f0-9]{64}$/u.test(id) ? id : null;
      }).catch(() => null);
    observed = { until: Date.now() + 10_000, result };
    return result;
  };
  // The image and runtime are operator configuration. Request arguments cross only stdin.
  const run = async ({ signal, ...request }) => {
    const imageId = await inspect();
    if (!imageId) throw Object.assign(new Error('The isolated program image is not available'), { code: 'compute_engine_unavailable' });
    const deadline = AbortSignal.timeout(110000);
    const budget = signal ? AbortSignal.any([signal, deadline]) : deadline;
    budget.throwIfAborted();
    const name = 'intmap-atlas-' + randomUUID();
    const args = ['run', '--rm', '--interactive', '--pull=never', '--name', name, '--network=none',
      '--read-only', '--cap-drop=ALL', '--security-opt=no-new-privileges', '--user=65534:65534',
      '--memory=512m', '--memory-swap=512m', '--cpus=2', '--pids-limit=32',
      '--tmpfs=/work:rw,noexec,nosuid,nodev,size=128m,mode=1777', imageId];
    try {
      const output = await new Promise((resolve, reject) => {
        const child = spawn('docker', args, { signal: budget, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
        const chunks = [];
        let bytes = 0;
        child.stdout.on('data', (chunk) => {
          bytes += chunk.length;
          if (bytes > 8 * 1024 * 1024) {
            child.kill();
            reject(Object.assign(new Error('Program output exceeded the transfer envelope'), { code: 'program_output_too_large' }));
          } else chunks.push(chunk);
        });
        child.on('error', reject);
        child.on('close', (code) => code === 0 ? resolve(Buffer.concat(chunks).toString('utf8'))
          : reject(Object.assign(new Error('The isolated program container exited before reporting a result'), { code: 'program_unobserved' })));
        child.stdin.on('error', () => {});
        child.stdin.end(JSON.stringify(request));
      });
      const result = JSON.parse(output);
      if (!result.ok) throw Object.assign(new Error(result.message), { code: 'program_error' });
      return { ...result.result, programResources: { ...result.result.programResources, image: imageId } };
    } finally {
      // Stopping the Docker client alone does not stop the container.
      await command('docker', ['rm', '--force', name], { windowsHide: true, timeout: 8000 }).catch(() => {});
    }
  };
  run.probe = inspect;
  return run;
}
