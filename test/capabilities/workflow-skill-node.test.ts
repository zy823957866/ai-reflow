import assert from 'node:assert/strict'
import test from 'node:test'
import { validateWorkflowDefinition } from '@ai-reflow/core'

test('workflow validation accepts a skill node between start and output', () => {
  const result = validateWorkflowDefinition({
    schemaVersion: '1.0',
    name: 'skill workflow',
    nodes: [
      { id: 'n_start', type: 'start', title: '开始', x: 0, y: 0, config: {} },
      {
        id: 'n_skill',
        type: 'skill',
        title: '技能',
        x: 200,
        y: 0,
        config: {
          installId: 'ski_1',
          modelConnectionId: 'mc_1',
          input: '{{ $input.question }}',
        },
      },
      { id: 'n_out', type: 'output', title: '输出', x: 400, y: 0, config: {} },
    ],
    edges: [
      { id: 'e1', source: 'n_start', target: 'n_skill' },
      { id: 'e2', source: 'n_skill', target: 'n_out' },
    ],
  })

  assert.equal(result.valid, true)
  assert.deepEqual(result.errors, [])
})
