import {uuid} from '../lib/core.js';
import {MayaError} from '../lib/maya.js';
import {getSkill,skills,mandatoryPolicies,enabledSkill} from '../skills/registry.js';
import {inputFields} from '../skills/validator.js';
import {skillConnections} from '../skills/executor.js';

const actions = new Set(['skill_catalog','skill_configure','skill_run','skill_feedback']);
export const isSkillAction = action => actions.has(action);

export async function skillRequest(service,scope,membership,credentials,body) {
  if (!service) throw new MayaError(503,'The skill engine is unavailable.');
  if (body.action === 'skill_catalog') {
    const {config,stats,role} = await service.store.list(scope);
    const byId = new Map(stats.map(stat => [stat.skill_id,stat]));
    const connections = skillConnections(credentials);
    return {role,mandatoryPolicies,skills:skills.map(skill => {
      const {id,name,description,version,category,modules,integrations,input,risk,tools,agents,tokenBudget} = skill;
      const requirements = integrations.map(key => ({id:key,configured:connections[key]}));
      const missingModules = modules.filter(module => !membership.workspaces.modules.includes(module));
      return {id,name,description,version,category,input,risk,tools,agents,tokenBudget,requirements,missingModules,
        retired:Boolean(config.get(id)?.retired),
        fields:inputFields[input] || [],
        supervisorConfigured:id === 'decision-verification' ? Boolean(connections.openai && credentials.skillSupervisorModel) : undefined,
        optionalMetaConnection:id === 'meta-ads' ? connections.meta : undefined,
        enabled:enabledSkill(skill,membership,config.get(id)),stats:byId.get(id) || null};
    })};
  }
  if (body.action === 'skill_feedback') {
    if (!uuid(body.request_id) || !['helpful','inaccurate','needs_context'].includes(body.rating)) throw new MayaError(400,'Invalid feedback.');
    await service.store.feedback(scope,body.request_id.toLowerCase(),body.rating);
    return {ok:true};
  }
  const skill = getSkill(body.skill_id);
  if (!skill) throw new MayaError(404,'Skill unavailable.');
  if (body.action === 'skill_configure') {
    if (typeof body.enabled !== 'boolean') throw new MayaError(400,'Choose a valid skill setting.');
    await service.store.setEnabled(scope,skill,body.enabled);
    return {ok:true};
  }
  if (!uuid(body.request_id) || (body.refresh !== undefined && typeof body.refresh !== 'boolean')) {
    throw new MayaError(400,'Invalid skill request.');
  }
  return service.run(scope,credentials,skill,body.request_id.toLowerCase(),body.input,body.refresh === true);
}
