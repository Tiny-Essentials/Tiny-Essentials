export async function checks(tools, file) {
  const before = await tools.read(file);
  const preview = await tools.edit(file, [
    { op: 'replace', pattern: before, replacement: 'preview', literal: true, expect: 1 },
  ]);
  return [
    ['Preview leaves the file intact', !preview.written && (await tools.read(file)) === before],
    ['JSDoc finds a block', (await tools.jsdoc(file)).blocks.length === 1],
    [
      'Environment is private',
      await tools.read('.env').then(
        () => false,
        () => true,
      ),
    ],
    [
      'Chats are private',
      await tools.read('.tiny-coder/test').then(
        () => false,
        () => true,
      ),
    ],
  ];
}
