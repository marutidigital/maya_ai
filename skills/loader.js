import {readFile} from 'node:fs/promises';
import {getSkill} from './registry.js';

const root = new URL('./',import.meta.url);
const cache = new Map();

export async function loadSkill(id) {
  const skill = getSkill(id);
  if (!skill) throw new Error('Unknown skill');
  if (!cache.has(skill.id)) {
    const path = new URL(skill.category + '/' + skill.id + '/SKILL.md',root);
    const instruction = await readFile(path,'utf8');
    if (Buffer.byteLength(instruction) > 4200 || !instruction.startsWith('# ')) throw new Error('Invalid skill document');
    cache.set(skill.id,instruction);
  }
  return cache.get(skill.id);
}
