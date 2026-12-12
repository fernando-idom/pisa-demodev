import { spawn } from 'node:child_process';

// Compila tipos compartidos antes de arrancar API y Web
const buildShared = spawn('npm run build --workspace=@pisa/shared', {
  stdio: 'inherit',
  shell: true,
});

buildShared.on('exit', (code) => {
  if (code !== 0) process.exit(code ?? 1);

  const procs = [
    spawn('npm run dev --workspace=@pisa/api', { stdio: 'inherit', shell: true }),
    spawn('npm run dev --workspace=@pisa/web', { stdio: 'inherit', shell: true }),
  ];

  const stop = () => {
    for (const p of procs) p.kill();
    process.exit(0);
  };

  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
});
