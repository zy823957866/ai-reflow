import assert from 'node:assert/strict'
import test from 'node:test'
import { sameAgentConfig } from '../../apps/web/src/pages/agents-page/config-draft'

test('agent config comparison ignores object key order', () => {
  assert.equal(
    sameAgentConfig(
      {
        instructions: '回答用户问题',
        modelConnectionId: 'mc_1',
        mcpTools: [],
      },
      {
        mcpTools: [],
        modelConnectionId: 'mc_1',
        instructions: '回答用户问题',
      },
    ),
    true,
  )
})

test('agent config comparison detects a newly selected knowledge base', () => {
  assert.equal(
    sameAgentConfig(
      {
        instructions: '回答用户问题',
        modelConnectionId: 'mc_1',
        mcpTools: [],
      },
      {
        instructions: '回答用户问题',
        modelConnectionId: 'mc_1',
        mcpTools: [],
        knowledge: {
          knowledgeBaseIds: ['kb_handbook'],
          topK: 5,
          scoreThreshold: 0.3,
          retrievalMode: 'hybrid',
        },
      },
    ),
    false,
  )
})
