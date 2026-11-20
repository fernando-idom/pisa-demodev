import { spawn } from 'node:child_process';

const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

// Compila tipos compartidos antes de arrancar API y Web
const buildShared = spawn(npmCmd, ['run', 'build', '--workspace=@pisa/shared'], {
  stdio: 'inherit',
  shell: isWin,
});

buildShared.on('exit', (code) => {
  if (code !== 0) process.exit(code ?? 1);

  const procs = [
    spawn(npmCmd, ['run', 'dev', '--workspace=@pisa/api'], { stdio: 'inherit', shell: isWin }),
    spawn(npmCmd, ['run', 'dev', '--workspace=@pisa/web'], { stdio: 'inherit', shell: isWin }),
  ];

  const stop = () => {
    for (const p of procs) p.kill();
    process.exit(0);
  };

  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
});
