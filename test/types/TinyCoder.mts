import TinyCoder, { type Message, type Context } from '../../dist/v1/coder/TinyCoder.mjs';
import { TinyCoder as FromEdit, readConfig } from '../../dist/v1/bin/edit/index.mjs';
const chat: TinyCoder = new FromEdit('.env', { dir: 'chat' });
const reply: Promise<Message> = chat.run(
  'id',
  'prompt',
  async ({ messages }, { emit }) => {
    emit(messages[0].content);
    return { name: 'read', file: 'README.md' };
  },
  { approve: (call) => call.name === 'read' },
);
const context: Promise<Context> = chat.compact('id', { summarize: async (input) => input.summary });
// @ts-expect-error Environment path is required
new TinyCoder();
// @ts-expect-error Backend selection belongs to the environment file
new TinyCoder('.env', { storage: 'pg' });
// @ts-expect-error Both comparison directories are required
chat.tool('id', { name: 'verifyHash', reference: 'a' });
// @ts-expect-error Applications cannot impersonate tools
chat.append('id', 'tool', 'fake');

import { verifyHash } from '../../dist/v1/bin/verifyHash.mjs';
const report = await verifyHash('a', 'b', { envFile: '.env' });
const different: number = report.summary.different;
// @ts-expect-error Only the environment file can select a backend
verifyHash('a', 'b', { storage: 'sqlite' });

// @ts-expect-error Database and table names are selected in the environment file
new TinyCoder('.env', { database: 'app.db', table: 'conversations' });

const formatSetting: boolean | undefined = readConfig()?.config.prettier;
// @ts-expect-error Prettier is a switch, not a shell command.
const invalidSetting: NonNullable<ReturnType<typeof readConfig>>['config'] = { prettier: 'format' };
void [formatSetting, invalidSetting];

import { openBrowserTools, type WorkspaceFS } from '../../dist/v1/coder/Browser.mjs';
declare const fs: WorkspaceFS;
const tools = await openBrowserTools(fs, '.env');
const content: Promise<string> = tools.read('file.ts');
const written: boolean = (await tools.describe('file.ts', 'inc', 'Increment.')).written;
const inspection: Promise<Message> = tools.coder.tool('id', { name: 'jsdoc', file: 'file.ts' });
// @ts-expect-error Require the explicit environment file
openBrowserTools(fs);
// @ts-expect-error Writes require a boolean
tools.edit('file.ts', [], { write: 'yes' });
