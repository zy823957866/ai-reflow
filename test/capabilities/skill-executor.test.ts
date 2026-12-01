import assert from 'node:assert/strict'
import test from 'node:test'
import type { NodeExecutionContext } from '@ai-reflow/core'
import {
  NodeExecutionError,
} from '@ai-reflow/core'
import { createCapabilityRegistry } from '../../packages/capabilities/src'

test('skill executor runs a prompt skill through one model call', async () => {
  const registry = createCapabilityRegistry()
  const executor = registry.get('skill')
  assert.ok(executor)
  let systemPrompt = ''
  const context = makeContext({
    skills: {
      async load() {
        return {
          skillId: 'acme/tools/review',
          name: 'Review',
          version: '1.0.0',
          contentHash: 'a'.repeat(64),
          body: '按清单逐项检查。',
          scripts: [],
          type: 'prompt',
        }
      },
    },
    llm: {
      async generate(input) {
        systemPrompt = input.systemPrompt ?? ''
        return {
          text: '检查完成',
          structured: undefined,
          usage: { totalTokens: 12 },
          model: 'test-model',
        }
      },
    },
  })

  const result = await executor!.execute(
    context,
    'n_skill',
    {
      installId: 'ski_1',
      modelConnectionId: 'mc_1',
      input: '{{ $input.question }}',
    },
  )

  assert.equal(result.output.text, '检查完成')
  assert.equal(
    (result.output.skill as Record<string, unknown>).contentHash,
    'a'.repeat(64),
  )
  assert.match(systemPrompt, /按清单逐项检查/)
  assert.match(systemPrompt, /安全边界/)
})

test('skill executor fails closed for script skills before P1 runner exists', async () => {
  const registry = createCapabilityRegistry()
  const executor = registry.get('skill')
  assert.ok(executor)
  const context = makeContext({
    skills: {
      async load() {
        return {
          skillId: 'acme/tools/lint',
          name: 'Lint',
          version: '1.0.0',
          contentHash: 'b'.repeat(64),
          body: 'Run lint.',
          scripts: [{
            id: 'lint',
            path: 'scripts/lint.py',
            description: '',
            networkDomains: [],
            requires: [],
          }],
          type: 'script',
        }
      },
    },
  })

  await assert.rejects(
    () => executor!.execute(context, 'n_skill', {
      installId: 'ski_2',
      modelConnectionId: 'mc_1',
      input: 'lint',
    }),
    (error: unknown) =>
      error instanceof NodeExecutionError &&
      error.code === 'SKILL_SCRIPT_RUNNER_UNAVAILABLE',
  )
})

function makeContext(
  services: NonNullable<NodeExecutionContext['services']>,
): NodeExecutionContext {
  return {
    runId: 'run_1',
    userId: '00000000-0000-7000-8000-000000000001',
    workflowId: 'wf_1',
    runKind: 'preview',
    trigger: 'manual_preview',
    input: { question: '检查一下' },
    variables: {},
    outputs: {},
    signal: new AbortController().signal,
    async emit() {},
    services,
  }
}
