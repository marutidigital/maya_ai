import {skills, available} from './registry.js';

export function resolveSkill(command) {
  if (typeof command !== 'string' || command.length > 2000) return null;
  const normalized = command.normalize('NFKC').toLowerCase().trim()
    .replace(/^(?:maya[, ]+)?(?:show me |give me |what are my |show my |show )/, '').replace(/[.!?]+$/, '');
  return skills.find(skill => skill.phrases.includes(normalized)) || null;
}

export function routeCommand(command) {
  const direct = resolveSkill(command);
  if (direct) return {skill:direct,input:{}};
  const named = /^(?:maya[, ]+)?use ([a-z][a-z0-9 -]{1,65}):\s+([\s\S]+)$/i.exec(command);
  if (!named) return null;
  const alias = named[1].toLowerCase().trim();
  const skill = skills.find(entry => entry.input === 'notes' && (entry.id === alias || entry.name.toLowerCase() === alias));
  return skill ? {skill,input:{notes:named[2]}} : null;
}

export function customerSkill(membership, connections, settings) {
  const industry = membership.workspaces.industry.toLowerCase().trim().replaceAll(' ','-');
  const selected = skills.find(skill => skill.category === 'industries' && skill.id === industry &&
    available(skill,membership,connections,settings.get(skill.id)));
  return selected || skills.find(skill => skill.id === 'professional-talking' &&
    available(skill,membership,connections,settings.get(skill.id))) || null;
}
