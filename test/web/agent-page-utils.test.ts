import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildOutputSchema,
  buildOutputSchemaValue,
  buildToolTimelineDetail,
  isConversationRequestCurrent,
  parseOutputSchema,
  renderZodSchema,
  serializeOutputSchema,
  type OutputFieldDraft,
} from '../../apps/web/src/pages/agents-page/utils'

let sequence = 0

function field(
  name: string,
  type: OutputFieldDraft['type'],
  patch: Partial<OutputFieldDraft> = {},
): OutputFieldDraft {
  sequence += 1
  return {
    id: `field-${sequence}`,
    name,
    type,
    required: false,
    description: '',
    ...patch,
  }
}

test('empty output schemas open in the visual field view', () => {
  assert.deepEqual(parseOutputSchema(undefined), {
    fields: [],
    supported: true,
  })
})

test('blank output schemas stay blank in the JSON editor', () => {
  assert.equal(serializeOutputSchema([], undefined), '')
  assert.equal(
    serializeOutputSchema([], {
      type: 'object',
      properties: {},
    }),
    JSON.stringify({
      type: 'object',
      properties: {},
    }, null, 2),
  )
})

test('primitive fields preserve required flags and descriptions', () => {
  const source = {
    type: 'object',
    properties: {
      title: {
        type: 'string',
        description: '文档标题',
      },
      score: { type: 'number' },
      enabled: { type: 'boolean' },
    },
    required: ['title', 'enabled'],
  }

  const parsed = parseOutputSchema(source)
  assert.equal(parsed.supported, true)
  assert.deepEqual(
    parsed.fields.map(({ id: _id, ...item }) => item),
    [
      {
        name: 'title',
        type: 'string',
        required: true,
        description: '文档标题',
      },
      {
        name: 'score',
        type: 'number',
        required: false,
        description: '',
      },
      {
        name: 'enabled',
        type: 'boolean',
        required: true,
        description: '',
      },
    ],
  )
  assert.deepEqual(
    buildOutputSchema(parsed.fields),
    source,
  )
})

test('nested objects and object arrays round-trip through recursive drafts', () => {
  const source = {
    type: 'object',
    properties: {
      profile: {
        type: 'object',
        description: '用户资料',
        properties: {
          name: { type: 'string' },
          address: {
            type: 'object',
            properties: {
              city: { type: 'string' },
            },
            required: ['city'],
          },
        },
        required: ['name'],
      },
      items: {
        type: 'array',
        description: '明细',
        items: {
          type: 'object',
          properties: {
            sku: { type: 'string' },
            quantity: { type: 'integer' },
          },
          required: ['sku'],
        },
      },
    },
    required: ['profile'],
  }

  const parsed = parseOutputSchema(source)
  assert.equal(parsed.supported, true)
  assert.equal(parsed.fields[0]?.children?.[1]?.children?.[0]?.name, 'city')
  assert.equal(parsed.fields[1]?.item?.type, 'object')
  assert.equal(parsed.fields[1]?.item?.children?.[1]?.type, 'integer')
  assert.deepEqual(buildOutputSchema(parsed.fields), source)
})

test('the same field name is allowed in different object scopes', () => {
  const source = {
    type: 'object',
    properties: {
      billing: {
        type: 'object',
        properties: {
          name: { type: 'string' },
        },
      },
      shipping: {
        type: 'object',
        properties: {
          name: { type: 'string' },
        },
      },
    },
  }

  const parsed = parseOutputSchema(source)
  assert.equal(parsed.supported, true)
  assert.equal(parsed.fields[0]?.children?.[0]?.name, 'name')
  assert.equal(parsed.fields[1]?.children?.[0]?.name, 'name')
  assert.deepEqual(buildOutputSchema(parsed.fields), source)
})

test('duplicate sibling field names are rejected when building schema', () => {
  const fields = [
    field('title', 'string'),
    field('title', 'string'),
  ]

  assert.throws(
    () => buildOutputSchema(fields),
    /字段名重复/,
  )
})

test('invalid field names are rejected with the field path', () => {
  assert.throws(
    () => buildOutputSchema([field('bad-name', 'string')]),
    /字段名不合法：root\.bad-name/,
  )
})

test('output fields render as a readable Zod schema', () => {
  const fields = [
    field('city', 'string', {
      required: true,
      description: '城市',
    }),
    field('forecast', 'array', {
      description: '预报',
      item: {
        type: 'object',
        children: [
          field('date', 'string', { required: true }),
          field('temperature', 'number'),
        ],
      },
    }),
  ]

  assert.equal(
    renderZodSchema(fields),
    [
      'z.object({',
      "  city: z.string().describe('城市'),",
      "  forecast: z.array(z.object({",
      '    date: z.string(),',
      '    temperature: z.number().optional(),',
      "  })).describe('预报').optional(),",
      '})',
    ].join('\n'),
  )
})

test('empty output fields render as an empty Zod object', () => {
  assert.equal(renderZodSchema([]), 'z.object({})')
})

test('advanced composition schemas stay in JSON view', () => {
  const parsed = parseOutputSchema({
    type: 'object',
    properties: {
      value: {
        oneOf: [
          { type: 'string' },
          { type: 'number' },
        ],
      },
    },
  })

  assert.equal(parsed.supported, false)
  assert.deepEqual(parsed.fields, [])
})

test('unknown field keywords survive a visual round-trip', () => {
  const source = {
    type: 'object',
    properties: {
      status: {
        type: 'string',
        description: '状态',
        enum: ['open', 'closed'],
        format: 'hostname',
      },
    },
    required: ['status'],
  }

  const parsed = parseOutputSchema(source)
  assert.deepEqual(
    parsed.fields[0]?.jsonSchemaExtras,
    {
      enum: ['open', 'closed'],
      format: 'hostname',
    },
  )
  assert.deepEqual(buildOutputSchema(parsed.fields), source)
})

test('root schema keywords survive a visual round-trip', () => {
  const source = {
    $id: 'https://example.com/agent-output',
    title: 'Agent 输出',
    description: '对客回复结构',
    type: 'object',
    additionalProperties: false,
    properties: {
      answer: {
        type: 'string',
        description: '回复正文',
      },
    },
    required: ['answer'],
  }

  const parsed = parseOutputSchema(source)
  assert.equal(parsed.supported, true)
  assert.deepEqual(
    buildOutputSchema(parsed.fields, parsed.rootExtras),
    source,
  )
})

test('nested array schemas stay in JSON instead of losing inner items', () => {
  const parsed = parseOutputSchema({
    type: 'object',
    properties: {
      matrix: {
        type: 'array',
        items: {
          type: 'array',
          items: { type: 'number' },
        },
      },
    },
  })

  assert.equal(parsed.supported, false)
})

test('only the latest request for the active conversation is accepted', () => {
  assert.equal(
    isConversationRequestCurrent(2, 2, 'conversation-b', 'conversation-b'),
    true,
  )
  assert.equal(
    isConversationRequestCurrent(1, 2, 'conversation-a', 'conversation-b'),
    false,
  )
  assert.equal(
    isConversationRequestCurrent(2, 2, 'conversation-a', 'conversation-b'),
    false,
  )
})

test('clearing every visual field removes an empty output schema', () => {
  assert.equal(buildOutputSchemaValue([], {}), undefined)
  assert.deepEqual(
    buildOutputSchemaValue([], { additionalProperties: false }),
    {
      additionalProperties: false,
      type: 'object',
      properties: {},
    },
  )
})

test('tool timeline details expose the real local command and its result', () => {
  assert.deepEqual(
    buildToolTimelineDetail({
      name: 'local__browser_use',
      arguments: {
        args: ['--doctor', 'a b'],
        stdin: 'print("hello")',
        timeoutMs: 120000,
      },
      result: {
        ok: true,
        output: 'browser-use 1.0.9',
        exitCode: 0,
      },
      startedAt: '2026-12-02T10:23:23.192Z',
      finishedAt: '2026-12-02T10:23:25.475Z',
    }),
    {
      command: 'browser-use --doctor "a b"',
      args: ['--doctor', 'a b'],
      stdin: 'print("hello")',
      output: 'browser-use 1.0.9',
      exitCode: 0,
      startedAt: '2026-12-02T10:23:23.192Z',
      finishedAt: '2026-12-02T10:23:25.475Z',
      durationMs: 2283,
    },
  )
})

test('tool timeline details keep failure codes and tolerate sparse data', () => {
  assert.deepEqual(
    buildToolTimelineDetail({
      name: 'local__browser_use',
      arguments: { args: ['browser-use'] },
      error: {
        code: 'LOCAL_RUNNER_EXIT_NONZERO',
        message: '本机命令退出码为 1。',
      },
    }),
    {
      command: 'browser-use browser-use',
      args: ['browser-use'],
      errorCode: 'LOCAL_RUNNER_EXIT_NONZERO',
      errorMessage: '本机命令退出码为 1。',
    },
  )
  assert.deepEqual(
    buildToolTimelineDetail({
      name: 'lookup_order',
      arguments: { orderId: 'A-1' },
    }),
    {},
  )
})
