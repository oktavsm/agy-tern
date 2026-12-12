import { afterEach, expect, test } from 'bun:test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createIsolatedEnv, type IsolatedEnv } from './harness/cli-runner';
import { TspHarness } from './harness/tsp-emulator';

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
  await writeFile(join(state, 'prefs.json'), JSON.stringify({ rememberModel: true, lastModel: 'fixture-large', lastThinking: 'high' }));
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

test('formal CLI keeps current ACP model, thinking and mode despite saved history, and sends no configuration setter', async () => {
  const { iso, log } = await setup();
  const harness = await launch(iso, log);
  await status(harness, 'model=fixture-small, thought_level=medium, mode=default');
  const seen = await records(log);
  expect(seen.filter(r => r.event === 'session/set_config_option')).toEqual([]);
  expect(seen.find(r => r.event === 'cli_acp')?.argv).toEqual(['acp', '--sandbox']);
});

test('explicit workspace profile overrides ACP, and explicit CLI wins each profile field', async () => {
  for (const cliWins of [false, true]) {
    const { iso, log, state } = await setup();
    await writeNativeSettings(iso, JSON.stringify({ model: 'Rejected synthetic model' }));
    await writeFile(join(state, 'profiles.json'), JSON.stringify({ [iso.cwd]: { model: 'fixture-large', thinking: 'high', mode: 'plan', updatedAt: '2026-01-01T00:00:00Z' } }));
    const harness = await launch(iso, log, cliWins ? ['--model', 'fixture-small', '--thinking', 'low', '--mode', 'default'] : []);
    await status(harness, cliWins ? 'model=fixture-small, thought_level=low, mode=default' : 'model=fixture-large, thought_level=high, mode=plan');
    const seen = await records(log);
    const setters = seen.filter(r => r.event === 'session/set_config_option');
    expect(setters.map(s => [s.configId, s.value])).toEqual(cliWins ? [['thought_level', 'low']] : [['model', 'fixture-large'], ['mode', 'plan'], ['thought_level', 'high']]);
    expect(seen.find(r => r.event === 'cli_acp')?.argv).toEqual(['acp', '--sandbox']);
    await harness.close();
  }
}, 15_000);

test('missing ACP model and permission options cause no guessed setter, even with explicit requests', async () => {
  const { iso, log } = await setup();
  iso.env.AGY_E2E_CONFIG_OVERRIDE = '[]';
  const harness = await launch(iso, log, ['--model', 'fixture-large', '--mode', 'plan']);
  await status(harness, 'Local fixture configuration:');
  expect((await records(log)).filter(r => r.event === 'session/set_config_option')).toEqual([]);
});

async function writeNativeSettings(iso: IsolatedEnv, content: string) {
  const directory = join(iso.home, '.gemini', 'antigravity-cli');
  await mkdir(directory, { recursive: true });
  const file = join(directory, 'settings.json');
  await writeFile(file, content);
  return file;
}

test('new chat selects the advertised label from native settings before the first prompt and leaves the file intact', async () => {
  const { iso, log } = await setup();
  const settings = JSON.stringify({ model: 'Large synthetic model', agentMode: 'plan' });
  const file = await writeNativeSettings(iso, settings);
  const harness = await launch(iso, log);
  await status(harness, 'model=fixture-large, thought_level=high, mode=default');
  const seen = await records(log);
  const setters = seen.filter(r => r.event === 'session/set_config_option');
  expect(setters.map(r => [r.configId, r.value])).toEqual([['model', 'fixture-large']]);
  expect(seen.indexOf(setters[0])).toBeLessThan(seen.findIndex(r => r.event === 'session/prompt'));
  expect(await readFile(file, 'utf8')).toBe(settings);
});

test('the official Orchestrator (Neon) preference selects the corresponding advertised planner', async () => {
  const { iso, log } = await setup();
  await writeNativeSettings(iso, JSON.stringify({ model: 'Orchestrator (Neon)' }));
  iso.env.AGY_E2E_CONFIG_OVERRIDE = JSON.stringify([{
    id: 'model', name: 'Model', category: 'model', type: 'select', currentValue: 'fixture-small',
    options: [
      { value: 'fixture-small', name: 'Small synthetic model' },
      { value: 'fixture-neon', name: 'Gemini 4 Neon' },
      { value: 'gemini-pro-orchestrator-neon', name: 'Orchestrator (Gemini 4 Neon)' },
      { value: 'fixture-orchestrator-carbon', name: 'Orchestrator (Carbon)' },
    ],
  }]);
  const harness = await launch(iso, log);
  await status(harness, 'model=gemini-pro-orchestrator-neon');
  const seen = await records(log);
  expect(seen.filter(r => r.event === 'session/set_config_option').map(r => [r.configId, r.value]))
    .toEqual([['model', 'gemini-pro-orchestrator-neon']]);
});

test('new conversations reread the native model and skip a setter when ACP already uses it', async () => {
  const { iso, log } = await setup();
  const file = await writeNativeSettings(iso, JSON.stringify({ model: 'Small synthetic model' }));
  const harness = await launch(iso, log, [], 'new-with-config');
  await status(harness, 'model=fixture-small');
  expect((await records(log)).filter(r => r.event === 'session/set_config_option')).toEqual([]);
  await writeFile(file, JSON.stringify({ model: 'Large synthetic model' }));
  harness.sendText('/new');
  harness.sendKey('enter');
  await harness.waitForText('Large synthetic model', 'dock');
  expect((await records(log)).filter(r => r.event === 'session/set_config_option').map(r => r.value)).toEqual(['fixture-large']);
});

test('native model defaults preserve loaded conversation settings and ignore unavailable labels', async () => {
  const invalid = await setup();
  await writeNativeSettings(invalid.iso, JSON.stringify({ model: 'Unavailable synthetic choice' }));
  const fresh = await launch(invalid.iso, invalid.log);
  await status(fresh, 'model=fixture-small');
  expect((await records(invalid.log)).filter(r => r.event === 'session/set_config_option')).toEqual([]);
  await fresh.close();

  const resumed = await setup();
  await writeNativeSettings(resumed.iso, JSON.stringify({ model: 'Small synthetic model' }));
  const reopened = await launch(resumed.iso, resumed.log, ['--resume', 'e2e-session-1']);
  await status(reopened, 'model=fixture-large');
  const seen = await records(resumed.log);
  expect(seen.some(r => ['session/load', 'session/resume'].includes(r.event))).toBe(true);
  expect(seen.filter(r => r.event === 'session/set_config_option')).toEqual([]);
}, 15_000);

test('native settings with parenthesized reasoning effort inherits both model and thinking level cleanly', async () => {
  const { iso, log } = await setup();
  await writeNativeSettings(iso, JSON.stringify({ model: 'Large synthetic model (Low)' }));
  const harness = await launch(iso, log);
  await status(harness, 'model=fixture-large, thought_level=low, mode=default');
  const seen = await records(log);
  const setters = seen.filter(r => r.event === 'session/set_config_option');
  expect(setters.map(r => [r.configId, r.value])).toEqual([['model', 'fixture-large'], ['thought_level', 'low']]);
  expect(harness.extractText('main')).not.toContain('saved agy model is unavailable');
});
