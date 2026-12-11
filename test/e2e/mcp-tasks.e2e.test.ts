import { afterEach, expect, test } from 'bun:test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { delimiter, dirname, join, resolve } from 'node:path';
import { createIsolatedEnv } from './harness/cli-runner';
import { TspHarness } from './harness/tsp-emulator';

const mockAgent = resolve(import.meta.dir, 'fixtures/e2e-agent.ts');
const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => { for (const cleanup of cleanups.splice(0).reverse()) await cleanup(); });

test.skipIf(process.platform === 'win32')('native Tasks separates configured stdio helpers from real work', async () => {
  const global = { command: 'node', args: ['/example/editor/bridge.js', 'serve', '--local', 'fixture-argv-marker'] };
  const iso = await createIsolatedEnv();
  cleanups.push(() => iso.cleanup());
  const configPath = join(iso.home, '.gemini/config/mcp_config.json');
  await mkdir(dirname(configPath), { recursive: true });
  await writeFile(configPath, JSON.stringify({
    mcpServers: { 'editor-bridge': { ...global, env: { FIXTURE_KEY: 'fixture-env-marker' } } },
  }));

  const fixtureBin = join(iso.root, 'fixture-bin');
  const meta = join(iso.logsDir, 'synthetic-agent.jsonl');
  const scans = join(iso.logsDir, 'synthetic-ps-scans');
  const includeTask = join(iso.root, 'include-task');
  await mkdir(fixtureBin);
  // Only substitute the monitor's process query. The rows never start OS processes.
  await writeFile(join(fixtureBin, 'ps'), String.raw`#!/usr/bin/env bun
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
if (!process.argv.includes('pid=,ppid=,pgid=,stat=,etime=,args=')) process.exit(0);
const pid = readFileSync(${JSON.stringify(meta)}, 'utf8').trim().split('\n')
  .map(line => JSON.parse(line)).find(row => row.event === 'cli_acp').pid;
appendFileSync(${JSON.stringify(scans)}, 'scan\n');
console.log([
  [pid, 1, pid, 'S', '00:03', 'agy acp --sandbox'],
  [pid + 100, pid, pid + 100, 'S', '00:02', ${JSON.stringify('/example/bin/node ' + global.args.join(' '))}],
  [pid + 101, pid + 100, pid + 100, 'S', '00:02', 'fixture-ui-worker --local'],
  ...(existsSync(${JSON.stringify(includeTask)}) ? [
    [pid + 300, pid, pid + 300, 'S', '00:01', '/example/bin/node /example/editor/build.js serve']
  ] : []),
].map(row => row.join(' ')).join('\n'));
`, { mode: 0o700 });

  const harness = await TspHarness.launch({
    agyPath: mockAgent,
    isolatedEnv: iso,
    env: { PATH: fixtureBin + delimiter + iso.env.PATH, AGY_E2E_META_LOG: meta },
  });
  cleanups.push(() => harness.close());
  await harness.waitForReady();

  harness.sendText('/tasks');
  harness.sendKey('enter');
  const tasks = await harness.waitForNode(n => n.k === 'picker' && n.p.title === 'Tasks & live processes' &&
    String(n.p.subtitle).includes('2 MCP helper(s)'));
  expect(tasks.p.tab).toBe('all');
  expect(harness.extractText('dock')).not.toContain('Waiting output');

  harness.sendAction(tasks.id, 'tab', { value: 'mcp' });
  const mcp = await harness.waitForNode(n => n.id === tasks.id && n.p.tab === 'mcp');
  const renderedMcp = JSON.stringify(mcp.p);
  expect(renderedMcp).toContain('editor-bridge');
  for (const hidden of ['fixture-argv-marker', 'fixture-env-marker', 'fixture-ui-worker']) {
    expect(renderedMcp).not.toContain(hidden);
    expect(harness.extractText('layer')).not.toContain(hidden);
  }

  harness.sendKey('enter');
  await harness.waitForText('MCP stdio helper daemon (JSON-RPC stdio pipe;', 'layer');
  harness.sendKey('esc');
  await harness.waitForNode(n => n.id === tasks.id);
  harness.sendKey('esc');
  await harness.waitForNode(n => n.id === 'dock.shell.composer.line.draft' && n.p.sendable === true);
  // Allow any refresh already underway at close to finish, then exceed one poll interval.
  await Bun.sleep(250);
  const idleScans = await readFile(scans, 'utf8');
  await Bun.sleep(1_150);
  expect(await readFile(scans, 'utf8')).toBe(idleScans);
  expect(harness.extractText('dock')).not.toContain('Waiting output');
  expect(harness.extractText('dock')).not.toContain('Kill PID');

  harness.sendText('fixture-bridge-lookup');
  harness.sendKey('enter');
  await harness.waitForText('Running: Fixture bridge lookup', 'dock');
  expect(harness.extractText('dock')).not.toContain('Waiting output');
  await harness.waitForText('Fixture lookup finished.', 'main');
  await harness.waitForText('Ready', 'dock');

  await writeFile(includeTask, '');
  harness.sendText('/fixture-status');
  harness.sendKey('enter');
  await harness.waitForText('Waiting output:', 'dock');
  expect(harness.extractText('dock')).toContain('/example/editor/build');
  await harness.waitForText('Kill PID', 'dock');
  expect(harness.extractText('dock')).not.toContain('Waiting output (');
  harness.sendText('/tasks');
  harness.sendKey('enter');
  const sessionTasks = await harness.waitForNode(n => n.id === tasks.id && n.p.tab === 'live');
  expect(JSON.stringify(sessionTasks.p)).toContain('/example/editor/build.js');
}, 15_000);
