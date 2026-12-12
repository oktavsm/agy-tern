import { afterEach, describe, expect, test } from 'bun:test';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ToolStep } from '../src/model';
import {
  extractBackgroundTaskRef,
  killLiveChildProcess,
  listSessionTaskLogs,
  matchLiveProcessToToolStep,
  matchToolStepToLiveProcess,
  parseDescendantPsOutput,
  parseWindowsProcessJson,
  readNativeMcpProcessCommands,
  readTaskLogTail,
} from '../src/task-monitor';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('task-monitor live process tree helpers', () => {
  test('extracts strict descendant tree under rootPid while excluding rootPid, zombies, ps, and unrelated PIDs', () => {
    const samplePs = [
      '    1     0     1 Ss   10:00 /sbin/init',
      '  500     1   500 Ss   01:20 agy acp --sandbox',
      '  510   500   510 S+   00:15 /bin/sh -c npm run dev',
      '  511   510   510 S+   00:15 vite --port 5173',
      '  512   500   500 Z    00:00 [defunct]',
      '  513   500   513 R+   00:00 ps -eo pid=,ppid=,pgid=,stat=,etime=,args=',
      '  999     1   999 Ss   05:00 unrelated-daemon',
    ].join('\n');

    const tree = parseDescendantPsOutput(samplePs, 500);
    expect(tree.map(item => item.pid)).toEqual([510, 511]);
    expect(tree[0]?.summary).toBe('npm run dev');
    expect(tree[1]?.summary).toBe('vite --port 5173');
  });

  test('correlates execute tool steps and live processes bidirectionally and guards invalid kill targets', async () => {
    const samplePs = [
      '  500     1   500 Ss   01:20 agy acp --sandbox',
      '  620   500   620 S+   00:42 /bin/sh -c npm run dev',
    ].join('\n');
    const procs = parseDescendantPsOutput(samplePs, 500);
    const step: ToolStep = {
      type: 'tool',
      id: 'entry-1',
      call: {
        toolCallId: 'call-dev',
        kind: 'execute',
        name: 'run_command',
        title: 'npm run dev',
        status: 'in_progress',
        rawInput: { CommandLine: 'npm run dev' },
      },
    };

    expect(matchToolStepToLiveProcess(step, procs, '/tmp/app')?.pid).toBe(620);
    expect(matchLiveProcessToToolStep(procs[0]!, [step], '/tmp/app')?.id).toBe('entry-1');

    await expect(killLiveChildProcess(undefined, 620)).rejects.toThrow('not active');
    await expect(killLiveChildProcess(process.pid, 999999)).rejects.toThrow('no longer running');
  });

  test('separates agy MCP helper daemons and their descendants from session child processes', () => {
    const samplePs = [
      '  500     1   500 Ss   01:20 agy acp --sandbox',
      '  501   500   501 Sl   00:40 /opt/bin/uv tool uvx mcp-server-fetch',
      '  502   500   502 Sl   00:40 npm exec rea-agents@6.7.0 mcp',
      '  503   502   502 Sl   00:39 node /home/user/.npm/_npx/123/node_modules/.bin/rea mcp',
      '  504   503   502 S    00:39 "rea" mcp',
      '  505   500   505 Sl   21:03 /home/user/.local/bin/figcraft-cli mcp --automation-read-root /tmp',
      '  506   500   506 Sl   21:03 /home/user/.local/bin/zapfast-mcp',
      '  507   500   507 Sl   21:03 /opt/bin/uv tool uvx workspace-mcp --tools drive docs sheets',
      '  508   507   507 Sl   21:02 /home/user/.cache/uv/bin/python /home/user/.cache/uv/bin/workspace-mcp --tools drive',
      '  550   500   550 S+   00:12 /bin/bash ./scripts/backup_cluster_data.sh',
      '  551   500   551 S+   00:05 git commit -m "fix mcp classifier"',
    ].join('\n');

    const tree = parseDescendantPsOutput(samplePs, 500);
    const mcpProcs = tree.filter(item => item.category === 'mcp');
    const sessionProcs = tree.filter(item => item.category === 'session');
    expect(mcpProcs.map(item => item.pid)).toEqual([501, 502, 503, 504, 505, 506, 507, 508]);
    expect(sessionProcs.map(item => item.pid)).toEqual([550, 551]);
    expect(sessionProcs[0]?.summary).toBe('/bin/bash ./scripts/backup_cluster_data.sh');
  });

  test('classifies a configured stdio command and its descendants without hiding other runtime tasks', () => {
    const commands = [{ name: 'editor-bridge', command: 'node', args: ['/opt/example/bridge.js', 'serve', '--local'] }];
    const samplePs = [
      '  500     1   500 Ss   01:20 agy acp --sandbox',
      '  510   500   510 Sl   00:40 /opt/bin/node /opt/example/bridge.js serve --local',
      '  511   510   510 Sl   00:39 renderer --local',
      '  512   511   510 Sl   00:38 worker --local',
      '  520   500   520 Sl   00:15 /opt/bin/node /opt/example/build.js serve --local',
      '  521   500   521 Sl   00:15 /opt/bin/node /other/bridge.js serve --local',
      '  522   500   522 Sl   00:15 /opt/bin/node /opt/example/bridge.js serve --local --extra',
      '  523   500   523 Sl   00:15 /opt/bin/node /opt/example/bridge.js serve --other',
      '  524   500   524 Sl   00:15 /opt/bin/node-extra /opt/example/bridge.js serve --local',
    ].join('\n');
    const tree = parseDescendantPsOutput(samplePs, 500, commands);
    expect(tree.filter(p => p.category === 'mcp').map(p => p.pid)).toEqual([510, 511, 512]);
    expect(tree.filter(p => p.category === 'session').map(p => p.pid)).toEqual([520, 521, 522, 523, 524]);
    expect(tree[0]?.summary).toBe('MCP helper · editor-bridge');
    expect(tree[1]?.summary).toBe('MCP helper · editor-bridge (child)');
    expect(tree[0]?.commandLine).not.toContain('/opt/example/bridge.js');
    expect(tree[1]?.commandLine).not.toContain('renderer');

    const heuristicTree = parseDescendantPsOutput([
      '  500     1   500 Ss   01:20 agy acp --sandbox',
      '  505   500   505 Sl   21:03 /home/user/.local/bin/figcraft-cli mcp --automation-read-root /tmp/secret',
      '  506   500   506 Sl   21:03 /home/user/.local/bin/zapfast-mcp',
      '  507   500   507 Sl   21:03 /opt/bin/uv tool uvx mcp-server-fetch',
    ].join('\n'), 500);
    expect(heuristicTree.map(p => p.summary)).toEqual([
      'MCP helper · figcraft-cli',
      'MCP helper · zapfast-mcp',
      'MCP helper · mcp-server-fetch',
    ]);
    expect(heuristicTree[0]?.commandLine).not.toContain('/tmp/secret');
  });

  test('matches quoted Windows paths with spaces and leaves ambiguous POSIX paths visible', () => {
    const winCommand = String.raw`C:\Program Files\Node\node.exe`;
    const winScript = String.raw`C:\Example Workspace\bridge.js`;
    const winRows = JSON.stringify([
      { ProcessId: 110, ParentProcessId: 100, CommandLine: `"${winCommand}" "${winScript}" serve` },
      { ProcessId: 111, ParentProcessId: 110, CommandLine: 'worker.exe' },
      { ProcessId: 112, ParentProcessId: 100, CommandLine: `"${winCommand}" "${winScript.replace('bridge', 'build')}" serve` },
    ]);
    const windows = parseWindowsProcessJson(winRows, 100, 0, [
      { name: 'editor-bridge', command: winCommand, args: [winScript, 'serve'] },
    ]);
    expect(windows.map(p => p.category)).toEqual(['mcp', 'mcp', 'session']);
    const posix = parseDescendantPsOutput(
      '110 100 110 S 00:03 /opt/Node Setup/node /opt/Example Workspace/bridge.js serve',
      100,
      [{ name: 'editor-bridge', command: '/opt/Node Setup/node', args: ['/opt/Example Workspace/bridge.js', 'serve'] }],
    );
    expect(posix[0]?.category).toBe('session');
  });

  test('native config contributes enabled stdio only and tolerates malformed or missing files', () => {
    const configDir = mkdtempSync(join(tmpdir(), 'agy-tern-monitor-config-'));
    tempDirs.push(configDir);
    const file = join(configDir, 'fixture.json');
    const server = { command: 'node', args: ['bridge.js'], env: { FIXTURE_KEY: 'fixture-env-marker' } };
    expect(readNativeMcpProcessCommands(file)).toEqual([]);
    writeFileSync(file, '{broken');
    expect(readNativeMcpProcessCommands(file)).toEqual([]);
    writeFileSync(file, JSON.stringify({ mcpServers: {
      active: server,
      disabled: { ...server, args: ['disabled.js'], disabled: true },
      off: { ...server, enabled: false },
      remote: { ...server, type: 'http', url: 'https://example.invalid' },
      malformed: { ...server, args: 1 },
    } }));
    const commands = readNativeMcpProcessCommands(file);
    expect(commands).toEqual([{ name: 'active', command: 'node', args: ['bridge.js'] }]);
    expect(parseDescendantPsOutput('110 100 110 S 00:03 node disabled.js', 100, commands)[0]?.category).toBe('session');
  });

  test('extracts safe session background task log paths and reads bounded tail output', async () => {
    const appData = mkdtempSync(join(tmpdir(), 'agy-tern-tasklog-'));
    tempDirs.push(appData);
    const sessionUuid = '16653416-77b5-4a12-9012-abcdef123456';
    const tasksDir = join(appData, 'brain', sessionUuid, '.system_generated', 'tasks');
    mkdirSync(tasksDir, { recursive: true });
    const logFile = join(tasksDir, 'task-9a1b.log');
    writeFileSync(logFile, '\u001b[32mStarting backup\u001b[0m\nDumping sqlite...\nUpload 100%\n', 'utf8');

    const outsideFile = join(appData, 'secret.log');
    writeFileSync(outsideFile, 'do not leak', 'utf8');

    const step: ToolStep = {
      type: 'tool',
      id: 'entry-bg',
      call: {
        toolCallId: 'call-bg-1',
        kind: 'execute',
        name: 'run_command',
        title: 'Run ./backup_cluster_data.sh',
        status: 'completed',
        rawInput: { CommandLine: './scripts/backup_cluster_data.sh' },
        rawOutput: {
          output: `Tool is running as a background task with task id: ${sessionUuid}/task-9a1b. Task logs are available at: file://${logFile}`,
        },
      },
    };

    const ref = extractBackgroundTaskRef(step, '/tmp/project', appData);
    expect(ref?.taskId).toBe('task-9a1b');
    expect(ref?.logPath).toBe(logFile);

    const tail = await readTaskLogTail(logFile, 4096, appData);
    expect(tail?.text).toContain('Starting backup');
    expect(tail?.text).toContain('Upload 100%');
    expect(await readTaskLogTail(outsideFile, 4096, appData)).toBeUndefined();

    const listed = await listSessionTaskLogs(sessionUuid, 5, appData);
    expect(listed.map(item => item.taskId)).toEqual(['task-9a1b']);
  });

  test('parses Windows Get-CimInstance JSON trees into descendant MCP and session processes', () => {
    const nowMs = Date.parse('2026-12-06T10:05:30Z');
    const json = JSON.stringify([
      { ProcessId: 100, ParentProcessId: 4, CommandLine: 'agy.exe acp --sandbox', CreationDate: '2026-12-06T10:00:00Z' },
      { ProcessId: 110, ParentProcessId: 100, CommandLine: 'cmd.exe /c npm run dev', CreationDate: `/Date(${nowMs - 75_000})/` },
      { ProcessId: 111, ParentProcessId: 110, CommandLine: 'bun.exe run vite', CreationDate: `/Date(${nowMs - 65_000})/` },
      { ProcessId: 112, ParentProcessId: 100, CommandLine: 'uvx mcp-server-fetch', CreationDate: `/Date(${nowMs - 30_000})/` },
      {
        ProcessId: 113,
        ParentProcessId: 100,
        CommandLine: 'powershell.exe -Command "@(Get-CimInstance Win32_Process | Select-Object ...) | ConvertTo-Json -Compress"',
      },
      { ProcessId: 999, ParentProcessId: 4, CommandLine: 'explorer.exe' },
    ]);

    const tree = parseWindowsProcessJson(json, 100, nowMs);
    expect(tree.map(item => item.pid)).toEqual([110, 111, 112]);
    expect(tree.find(item => item.pid === 110)).toMatchObject({ category: 'session', elapsed: '01:15' });
    expect(tree.find(item => item.pid === 112)).toMatchObject({ category: 'mcp', elapsed: '00:30' });

    const singleObj = parseWindowsProcessJson(
      JSON.stringify({ ProcessId: 201, ParentProcessId: 200, CommandLine: 'node.exe worker.js' }),
      200,
      nowMs,
    );
    expect(singleObj.map(item => item.pid)).toEqual([201]);
  });
});
