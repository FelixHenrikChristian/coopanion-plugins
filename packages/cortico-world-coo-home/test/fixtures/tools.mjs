import assert from 'node:assert/strict';
import { DESCRIBE } from '../../src/index.js';

export function getTool(tools, name) {
  const tool = tools.find(spec => spec.name === name);
  assert.ok(tool, 'Missing tool ' + name);
  return tool;
}

export function strictArgs(name, fields) {
  const { required } = getTool(DESCRIBE.tools, name).parameters;
  return { ...Object.fromEntries(required.map(key => [key, null])), ...fields };
}
