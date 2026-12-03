import assert from 'node:assert/strict'
import test from 'node:test'
import { createDesignerStore } from '../../apps/web/src/workflow/stores/designerStore'
import type {
  WorkflowDefinition,
  WorkflowEdge,
  WorkflowNode,
} from '../../apps/web/src/shared/types'

function node(id: string, type: string, x: number, y: number): WorkflowNode {
  return {
    id,
    type,
    title: id,
    x,
    y,
    config: {},
    manifestVersion: '1.0.0',
  }
}

function edge(id: string, source: string, target: string): WorkflowEdge {
  return {
    id,
    source,
    target,
    sourceHandle: 'out',
    targetHandle: 'in',
    type: 'default',
  }
}

test('insertNodeOnEdge replaces the original edge and undoes atomically', () => {
  const definition: WorkflowDefinition = {
    schemaVersion: '1.0',
    name: 'insertion',
    nodes: [node('start', 'start', 0, 0), node('output', 'output', 320, 0)],
    edges: [edge('edge-old', 'start', 'output')],
  }
  const store = createDesignerStore(definition)
  const inserted = node('template', 'template', 160, 0)
  const replacement = [
    edge('edge-in', 'start', 'template'),
    edge('edge-out', 'template', 'output'),
  ]

  store.insertNodeOnEdge(inserted, definition.edges[0]!, replacement)

  assert.deepEqual(store.definition.value.nodes.map((item) => item.id), [
    'start',
    'output',
    'template',
  ])
  assert.deepEqual(store.definition.value.edges.map((item) => item.id), [
    'edge-in',
    'edge-out',
  ])

  store.undo()

  assert.deepEqual(store.definition.value.nodes.map((item) => item.id), ['start', 'output'])
  assert.deepEqual(store.definition.value.edges.map((item) => item.id), ['edge-old'])

  store.redo()

  assert.deepEqual(store.definition.value.nodes.map((item) => item.id), [
    'start',
    'output',
    'template',
  ])
  assert.deepEqual(store.definition.value.edges.map((item) => item.id), [
    'edge-in',
    'edge-out',
  ])
})
