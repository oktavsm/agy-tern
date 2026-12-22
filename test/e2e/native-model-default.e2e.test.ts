import { SessionModels } from '../../src/session-names';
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

test('versioned saved Gemini label matches unversioned ACP display label without warning', async () => {
  const { iso, log } = await setup();
  await writeNativeSettings(iso, JSON.stringify({ model: 'Gemini 4 Hydrogen (High)' }));
  iso.env.AGY_E2E_CONFIG_OVERRIDE = JSON.stringify([{
    id: 'model', name: 'Model', category: 'model', type: 'select', currentValue: 'gemini-4-neon-high',
    options: [
      { value: 'gemini-4-neon-high', name: 'Gemini Neon (High)' },
      { value: 'gemini-4-hydrogen-low', name: 'Gemini Hydrogen (Low)' },
      { value: 'gemini-4-hydrogen-high', name: 'Gemini Hydrogen (High)' },
    ],
  }]);
  const harness = await launch(iso, log);
  await status(harness, 'model=gemini-4-hydrogen-high');
  const seen = await records(log);
  expect(seen.filter(r => r.event === 'session/set_config_option').map(r => [r.configId, r.value]))
    .toEqual([['model', 'gemini-4-hydrogen-high']]);
  expect(harness.extractText('main')).not.toContain('saved agy model is unavailable');
});

test('versioned saved Gemini label resolves split base model and rejects ambiguous versionless matches', async () => {
  const split = await setup();
  await writeNativeSettings(split.iso, JSON.stringify({ model: 'Gemini 4 Hydrogen (Low)' }));
  split.iso.env.AGY_E2E_CONFIG_OVERRIDE = JSON.stringify([
    {
      id: 'model', name: 'Model', category: 'model', type: 'select', currentValue: 'fixture-small',
      options: [
        { value: 'fixture-small', name: 'Small synthetic model' },
        { value: 'hydrogen-base', name: 'Gemini Hydrogen' },
      ],
    },
    {
      id: 'thought_level', name: 'Thinking', category: 'thought_level', type: 'select', currentValue: 'high',
      options: [
        { value: 'low', name: 'Low' },
        { value: 'high', name: 'High' },
      ],
    },
  ]);
  const splitHarness = await launch(split.iso, split.log);
  await status(splitHarness, 'model=hydrogen-base, thought_level=low');
  expect((await records(split.log)).filter(r => r.event === 'session/set_config_option').map(r => [r.configId, r.value]))
    .toEqual([['model', 'hydrogen-base'], ['thought_level', 'low']]);
  expect(splitHarness.extractText('main')).not.toContain('saved agy model is unavailable');
  await splitHarness.close();

  const ambiguous = await setup();
  await writeNativeSettings(ambiguous.iso, JSON.stringify({ model: 'Gemini Hydrogen (High)' }));
  ambiguous.iso.env.AGY_E2E_CONFIG_OVERRIDE = JSON.stringify([{
    id: 'model', name: 'Model', category: 'model', type: 'select', currentValue: 'fixture-small',
    options: [
      { value: 'fixture-small', name: 'Small synthetic model' },
      { value: 'gemini-4-hydrogen-high', name: 'Gemini 4 Hydrogen (High)' },
      { value: 'gemini-5-hydrogen-high', name: 'Gemini 5 Hydrogen (High)' },
    ],
  }]);
  const ambiguousHarness = await launch(ambiguous.iso, ambiguous.log);
  await status(ambiguousHarness, 'model=fixture-small');
  expect((await records(ambiguous.log)).filter(r => r.event === 'session/set_config_option')).toEqual([]);
  await ambiguousHarness.close();

  const conflicting = await setup();
  await writeNativeSettings(conflicting.iso, JSON.stringify({ model: 'Gemini 4 Hydrogen (High)' }));
  conflicting.iso.env.AGY_E2E_CONFIG_OVERRIDE = JSON.stringify([{
    id: 'model', name: 'Model', category: 'model', type: 'select', currentValue: 'fixture-small',
    options: [
      { value: 'fixture-small', name: 'Small synthetic model' },
      { value: 'opaque-v5-hydrogen', name: 'Gemini 5 Hydrogen (High)' },
    ],
  }]);
  const conflictingHarness = await launch(conflicting.iso, conflicting.log);
  await status(conflictingHarness, 'model=fixture-small');
  expect((await records(conflicting.log)).filter(r => r.event === 'session/set_config_option')).toEqual([]);
  await conflictingHarness.close();
}, 20_000);

function advertiseNeon(iso: IsolatedEnv) {
  iso.env.AGY_E2E_CONFIG_OVERRIDE = JSON.stringify([{
    id: 'model', name: 'Model', category: 'model', type: 'select', currentValue: 'fixture-small',
    options: [
      { value: 'fixture-small', name: 'Small synthetic model' },
      { value: 'fixture-large', name: 'Large synthetic model' },
      { value: 'fixture-neon', name: 'Gemini 4 Neon' },
      { value: 'gemini-pro-orchestrator-neon', name: 'Orchestrator (Gemini 4 Neon)' },
      { value: 'fixture-orchestrator-carbon', name: 'Orchestrator (Carbon)' },
    ],
  }]);
}

for (const action of ['open', 'resume']) {
  test(`/sessions ${action} restores the target conversation model before the native default`, async () => {
    const { iso, log, state } = await setup();
    const models = new SessionModels(iso.cwd, join(state, 'session-models'));
    await models.set('e2e-session-1', 'gemini-pro-orchestrator-neon');
    advertiseNeon(iso);
    const file = await writeNativeSettings(iso, JSON.stringify({ model: 'Small synthetic model' }));
    const harness = await launch(iso, log);
    await status(harness, 'model=fixture-small');
    await writeFile(file, JSON.stringify({ model: 'Orchestrator (Carbon)' }));
    harness.sendText('/sessions');
    harness.sendKey('enter');
    const picker = await harness.waitForNode(n => n.k === 'picker' && n.p.title === 'Conversations' &&
      n.p.state === 'ready' && Array.isArray(n.p.order) && n.p.order.includes('e2e-session-1'));
    harness.sendSelect(picker.id, 'e2e-session-1');
    await harness.waitForNode(n => n.id === picker.id && n.p.selected === 'e2e-session-1');
    harness.sendAction(picker.id, action);
    await harness.waitForText('Orchestrator (Gemini 4 Neon)', 'dock', 3_000);
    await harness.close();
    expect(await models.get('e2e-session-active')).toBe('fixture-small');
    expect(await models.get('e2e-session-1')).toBe('gemini-pro-orchestrator-neon');
    const seen = await records(log);
    expect(seen.some(r => r.event === (action === 'open' ? 'session/load' : 'session/resume') &&
      r.sessionId === 'e2e-session-1')).toBe(true);
    expect(seen.filter(r => r.event === 'session/set_config_option').map(r => [r.sessionId, r.configId, r.value]))
      .toEqual([['e2e-session-1', 'model', 'gemini-pro-orchestrator-neon']]);
  }, 12_000);
}

test('continue and explicit resume recall distinct main models across restarts and changed defaults', async () => {
  const { iso, log } = await setup();
  advertiseNeon(iso);
  const settings = await writeNativeSettings(iso, JSON.stringify({ model: 'Orchestrator (Neon)' }));
  const first = await launch(iso, log, ['-c', '--model', 'gemini-pro-orchestrator-neon']);
  await status(first, 'model=gemini-pro-orchestrator-neon');
  await first.close();

  const second = await launch(iso, log, ['--resume', 'e2e-session-2']);
  await status(second, 'model=fixture-large');
  second.sendText('/model fixture-orchestrator-carbon');
  second.sendKey('enter');
  await second.waitForText('Orchestrator (Carbon)', 'dock');
  await second.waitForReady();
  await second.close();

  await writeFile(settings, JSON.stringify({ model: 'Small synthetic model' }));
  await writeFile(log, '');
  const continued = await launch(iso, log, ['-c']);
  await continued.waitForText('Orchestrator (Gemini 4 Neon)', 'dock');
  await status(continued, 'model=gemini-pro-orchestrator-neon');
  await continued.close();
  const resumed = await launch(iso, log, ['--resume', 'e2e-session-2']);
  await status(resumed, 'model=fixture-orchestrator-carbon');
  expect((await records(log)).filter(r => r.event === 'session/set_config_option').map(r => [r.sessionId, r.value]))
    .toEqual([['e2e-session-1', 'gemini-pro-orchestrator-neon'], ['e2e-session-2', 'fixture-orchestrator-carbon']]);
}, 25_000);

test('disabled or unavailable session history keeps ACP without losing the saved model', async () => {
  for (const rememberModel of [true, false]) {
    const { iso, log, state } = await setup();
    advertiseNeon(iso);
    const models = new SessionModels(iso.cwd, join(state, 'session-models'));
    // Even an exact display label is not a valid stored ID.
    const id = rememberModel ? 'Orchestrator (Carbon)' : 'fixture-orchestrator-carbon';
    await models.set('e2e-session-1', id);
    await writeFile(join(state, 'prefs.json'), JSON.stringify({ rememberModel }));
    await writeNativeSettings(iso, JSON.stringify({ model: 'Orchestrator (Neon)' }));
    const harness = await launch(iso, log, ['-c']);
    await status(harness, 'model=fixture-large');
    await harness.close();
    expect(await models.get('e2e-session-1')).toBe(id);
  }
}, 15_000);

test('one-shot prompts and rejected switches leave the confirmed main model intact', async () => {
  const { iso, log, state } = await setup();
  const models = new SessionModels(iso.cwd, join(state, 'session-models'));
  await models.set('e2e-session-1', 'fixture-large');
  await writeNativeSettings(iso, JSON.stringify({ model: 'Small synthetic model' }));
  const harness = await launch(iso, log, ['-c']);
  await status(harness, 'model=fixture-large');
  expect((await records(log)).filter(r => r.event === 'session/set_config_option')).toEqual([]);
  harness.sendText('/model fixture-small /fixture-status');
  harness.sendKey('enter');
  await status(harness, 'model=fixture-small');
  await harness.waitForText('Large synthetic model', 'dock');
  harness.sendText('/model fixture-rejected');
  harness.sendKey('enter');
  await harness.waitForText('fixture config selection rejected');
  await harness.close();
  expect(await models.get('e2e-session-1')).toBe('fixture-large');
}, 15_000);

test('Settings forgets only the active conversation and the next continue keeps ACP', async () => {
  const { iso, log, state } = await setup();
  const models = new SessionModels(iso.cwd, join(state, 'session-models'));
  await models.set('e2e-session-1', 'fixture-small');
  await models.set('e2e-session-2', 'fixture-large');
  await writeNativeSettings(iso, JSON.stringify({ model: 'Small synthetic model' }));
  const harness = await launch(iso, log, ['-c']);
  await status(harness, 'model=fixture-small');
  harness.sendText('/settings');
  harness.sendKey('enter');
  await harness.waitForNode(node => node.k === 'prefs');
  harness.sendAction('layer.prefs', 'page', { value: 'session' });
  await harness.waitForNode(node => node.k === 'prefs' && node.p.page === 'session');
  harness.sendAction('layer.prefs', 'clear-remembered-model');
  await harness.waitForText('Model forgotten');
  await harness.close();
  expect(await models.get('e2e-session-1')).toBeUndefined();
  expect(await models.get('e2e-session-2')).toBe('fixture-large');
  const reopened = await launch(iso, log, ['-c']);
  await reopened.waitForText('Large synthetic model', 'dock');
}, 15_000);

test('native /fork records the inherited main model for the forked conversation', async () => {
  const { iso, log, state } = await setup();
  advertiseNeon(iso);
  await writeNativeSettings(iso, JSON.stringify({ model: 'Orchestrator (Neon)' }));
  const harness = await launch(iso, log, [], 'fork-and-models');
  await status(harness, 'model=gemini-pro-orchestrator-neon');
  harness.sendText('/fork');
  await harness.waitForNode(n => n.id === 'dock.shell.composer.line.draft' && n.p['sendable'] === true, 4_000);
  harness.sendKey('enter');
  await harness.waitForText('Forked', undefined, 6_000);
  await harness.waitForReady();
  await harness.close();
  const seen = await records(log);
  expect(seen.some(r => r.event === 'session/fork')).toBe(true);
  const models = new SessionModels(iso.cwd, join(state, 'session-models'));
  expect(await models.get('e2e-session-fork-2')).toBe('gemini-pro-orchestrator-neon');
}, 15_000);

test('switching model and effort persists to native settings and restores on next launch', async () => {
  const { iso, log } = await setup();
  const settingsFile = await writeNativeSettings(iso, JSON.stringify({
    customKey: 'keep',
    model: 'Small synthetic model (Medium)',
  }));
  const first = await launch(iso, log);
  await status(first, 'model=fixture-small, thought_level=medium, mode=default');

  first.sendText('/model fixture-large');
  first.sendKey('enter');
  await first.waitForText('Large synthetic model', 'dock');
  await first.waitForReady();

  first.sendText('/effort low');
  first.sendKey('enter');
  await first.waitForText('Low', 'dock');
  await first.waitForReady();
  first.sendText('/fixture-status');
  first.sendKey('enter');
  await status(first, 'model=fixture-large, thought_level=low, mode=default');
  await first.close();

  const saved = JSON.parse(await readFile(settingsFile, 'utf8')) as Record<string, unknown>;
  expect(saved.customKey).toBe('keep');
  expect(saved.model).toBe('Large synthetic model (Low)');

  await writeFile(log, '');
  const second = await launch(iso, log);
  await status(second, 'model=fixture-large, thought_level=low, mode=default');
  const seen = await records(log);
  expect(seen.filter(r => r.event === 'session/set_config_option').map(r => [r.configId, r.value]))
    .toEqual([['model', 'fixture-large'], ['thought_level', 'low']]);
}, 15_000);

test('one-shot model prompt and rejected switch do not overwrite native settings', async () => {
  const { iso, log } = await setup();
  const settingsFile = await writeNativeSettings(iso, JSON.stringify({ model: 'Large synthetic model (High)' }));
  const harness = await launch(iso, log);
  await status(harness, 'model=fixture-large, thought_level=high, mode=default');

  harness.sendText('/model fixture-small /fixture-status');
  harness.sendKey('enter');
  await status(harness, 'model=fixture-small');
  await harness.waitForText('Large synthetic model', 'dock');

  harness.sendText('/model fixture-rejected');
  harness.sendKey('enter');
  await harness.waitForText('fixture config selection rejected');
  await harness.close();

  const saved = JSON.parse(await readFile(settingsFile, 'utf8')) as Record<string, unknown>;
  expect(saved.model).toBe('Large synthetic model (High)');
}, 15_000);
