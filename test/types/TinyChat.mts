import TinyChat, { type Message, type Context } from '../../dist/v1/coder/TinyChat.mjs';
import { TinyChat as FromEdit } from '../../dist/v1/bin/edit/index.mjs';
const chat: TinyChat = new FromEdit('.env', { dir: 'chat' });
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
new TinyChat();
// @ts-expect-error Backend selection belongs to the environment file
new TinyChat('.env', { storage: 'pg' });
// @ts-expect-error Both comparison directories are required
chat.tool('id', { name: 'verifyHash', reference: 'a' });
// @ts-expect-error Applications cannot impersonate tools
chat.append('id', 'tool', 'fake');

import { verifyHash } from '../../dist/v1/bin/verifyHash.mjs';
const report = await verifyHash('a', 'b', { envFile: '.env' });
const different: number = report.summary.different;
// @ts-expect-error Only the environment file can select a backend
verifyHash('a', 'b', { storage: 'sqlite' });
