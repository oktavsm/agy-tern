import { afterEach, expect, test } from 'bun:test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createIsolatedEnv, runCli, type IsolatedEnv } from './harness/cli-runner';
import { TspHarness } from './harness/tsp-emulator';
import { mergeLaunchWithWorkspaceProfile, normalizeWorkspaceProfile } from '../../src/workspace-profiles';
import { normalizePrefs } from '../../src/prefs';

const agent = resolve(import.meta.dir, 'fixtures/e2e-agent.ts');
const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => { for (const fn of cleanups.splice(0).reverse()) await fn(); });
async function setup() {
  const iso = await createIsolatedEnv();
  cleanups.push(() => iso.cleanup());
  const log = join(iso.logsDir, 'synthetic-meta.jsonl');
  const state = join(iso.xdgStateHome, 'agy-tern');
  await mkdir(state);
  await writeFile(log, '');
  // Historical front-end state must never override current official ACP values.
  await writeFile(join(state, 'prefs.json'), JSON.stringify({ rememberModel: true, lastModel: 'fixture-large', lastThinking: 'high', yolo: true }));
  return { iso, log, state };
}
async function records(log: string): Promise<Array<Record<string, any>>> {
  return (await readFile(log, 'utf8')).trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
}
async function launch(iso: IsolatedEnv, log: string, args: string[] = [], scenario = '') {
  const harness = await TspHarness.launch({ agyPath: agent, isolatedEnv: iso, args: ['-i', '/fixture-status', ...args],
    env: { AGY_E2E_META_LOG: log, AGY_E2E_SCENARIO: scenario } });
  cleanups.push(() => harness.close());
  await harness.waitForReady();
  return harness;
}
async function status(harness: TspHarness, expected: string) {
  await harness.waitForText(expected, 'main');
  await harness.waitForReady();
}

test('explicit YOLO uses the official ACP flag without sandboxing or an ACP mode setter', async () => {
  const { iso, log } = await setup();
  const harness = await launch(iso, log, ['--yolo', '--sandbox']);
  await status(harness, 'mode=default');
  await harness.waitForText('YOLO', 'dock');
  const seen = await records(log);
  expect(seen.find(r => r.event === 'cli_acp')?.argv).toEqual(['acp', '--dangerously-skip-permissions']);
  expect(seen.filter(r => r.event === 'session/set_config_option' && r.configId === 'mode')).toEqual([]);

  const mode = await harness.waitForNode(node => node.p['role'] === 'agy.composer.mode');
  expect(mode.p['text']).toBe('YOLO');
  harness.sendAction(mode.id, 'click');
  const picker = await harness.waitForNode(node => node.k === 'picker' && node.p['title'] === 'Session mode');
  expect(picker.p['subtitle']).toBe('YOLO active · Terminal sandbox off for this launch');
  expect(picker.p['current']).toEqual(['default']);
  expect(picker.p['items']).toEqual([
    expect.objectContaining({ id: 'default', label: 'Default', badges: [{ text: 'Current ACP mode', tone: 'success' }] }),
    expect.objectContaining({ id: 'plan', label: 'Plan' }),
  ]);
  harness.sendKey('esc');
  harness.sendText('/permissions');
  harness.sendKey('enter');
  await harness.waitForText('Off for this launch', 'layer');
  expect(harness.extractText('layer')).toContain('YOLO permission bypass (--dangerously-skip-permissions) is enabled');
  expect(harness.extractText('layer')).not.toContain('No permission bypass flag is enabled');
  harness.sendKey('esc');
  harness.sendText('permission');
  harness.sendKey('enter');
  await harness.waitForNode(node => node.k === 'button' && String(node.p['text']).includes('Allow'));
  expect((await records(log)).filter(r => r.event === 'permission_outcome')).toEqual([]);
});

test('the user settings switch affects future launches and no-yolo overrides it', async () => {
  const { iso, log, state } = await setup();
  const harness = await launch(iso, log);
  await status(harness, 'mode=default');
  harness.sendText('/settings');
  harness.sendKey('enter');
  await harness.waitForNode(node => node.k === 'prefs');
  harness.sendAction('layer.prefs', 'page', { value: 'permissions' });
  await harness.waitForNode(node => node.k === 'prefs' && node.p['page'] === 'permissions');
  harness.sendChange('layer.prefs', { item: 'defaultYolo', on: true });
  await harness.waitForNode(node => node.k === 'prefs' && /"id":"defaultYolo"[^}]*"on":true/.test(JSON.stringify(node.p)));
  await harness.close();
  expect(JSON.parse(await readFile(join(state, 'prefs.json'), 'utf8')).defaultYolo).toBe(true);

  const next = await launch(iso, log);
  await status(next, 'mode=default');
  await next.waitForText('YOLO', 'dock');
  await next.close();

  for (const args of [[], ['--no-yolo'], ['--sandbox']]) {
    const result = await runCli(['--agy', agent, ...args], { isolatedEnv: iso, env: { AGY_E2E_META_LOG: log } });
    expect(result.exitCode).toBe(0);
  }
  const seen = await records(log);
  expect(seen.filter(r => r.event === 'cli_acp').map(r => r.argv)).toEqual([
    ['acp', '--sandbox'], ['acp', '--dangerously-skip-permissions'],
  ]);
  expect(seen.filter(r => r.event === 'fallback_sandbox').map(r => r.argv)).toEqual([
    ['--dangerously-skip-permissions'], ['--sandbox'], ['--sandbox'],
  ]);
}, 15_000);

test('permission bypass stays separate from ACP mode and passthrough commands', async () => {
  const { iso, log } = await setup();
  const invocations = [
    ['--agy', agent, '--yolo', '-p', 'fixture prompt'],
    ['acp', '--agy', agent, '--yolo'],
    ['--agy', agent, '--mode', 'yolo'],
    ['--agy', agent, '--yolo', '--no-yolo'],
  ];
  for (const args of invocations) {
    const result = await runCli(args, {
      isolatedEnv: iso,
      env: { AGY_E2E_META_LOG: log },
    });
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('--yolo');
    expect(await records(log)).toEqual([]);
  }
}, 15_000);

test('workspace profiles and invalid user preferences cannot enable permission bypass', () => {
  const normalized = normalizeWorkspaceProfile({ model: 'fixture-large', defaultYolo: true, yolo: true });
  const merged = mergeLaunchWithWorkspaceProfile({ additionalDirectories: [] }, normalized, () => false);
  expect('yolo' in merged).toBe(false);
  expect('defaultYolo' in merged).toBe(false);
  expect('yolo' in normalizePrefs({ yolo: true })).toBe(false);
  expect(normalizePrefs({ defaultYolo: 'true' }).defaultYolo).toBe(false);
  expect(normalizeWorkspaceProfile({ model: 'fixture-small', mode: 'bypassPermissions' })?.mode).toBeUndefined();
});

test('a profile cannot activate an advertised bypass mode under an opaque ID', async () => {
  const { iso, log, state } = await setup();
  iso.env.AGY_E2E_CONFIG_OVERRIDE = JSON.stringify([{
    id: 'mode', name: 'Mode', category: 'mode', type: 'select', currentValue: 'default',
    options: [{ value: 'default', name: 'Default' }, { value: 'opaque', name: 'Bypass permissions' }],
  }]);
  await writeFile(join(state, 'profiles.json'), JSON.stringify({ [iso.cwd]: { mode: 'opaque', updatedAt: '2026-01-01T00:00:00Z' } }));
  const harness = await launch(iso, log);
  await status(harness, 'mode=default');
  expect((await records(log)).filter(r => r.event === 'session/set_config_option')).toEqual([]);
});

test('explicit advertised Auto mode requests sandboxing and leaves ACP permission prompts interactive', async () => {
  const { iso, log } = await setup();
  iso.env.AGY_E2E_CONFIG_OVERRIDE = JSON.stringify([{
    id: 'mode', name: 'Mode', category: 'mode', type: 'select', currentValue: 'default',
    options: [{ value: 'default', name: 'Default' }, { value: 'auto', name: 'Auto' }],
  }]);
  const harness = await launch(iso, log, ['--mode', 'auto']);
  await status(harness, 'mode=auto');
  const seen = await records(log);
  expect(seen.find(r => r.event === 'cli_acp')?.argv).toEqual(['acp', '--sandbox']);
  expect(seen.filter(r => r.event === 'session/set_config_option').map(r => r.value)).toEqual(['auto']);
  harness.sendText('permission');
  harness.sendKey('enter');
  await harness.waitForNode(node => node.k === 'button' && String(node.p['text']).includes('Allow'));
  expect((await records(log)).filter(r => r.event === 'permission_outcome')).toEqual([]);
});
