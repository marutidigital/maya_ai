import {parseArgs} from 'node:util';
import {writeFile} from 'node:fs/promises';
import {getSkill,skills} from '../skills/registry.js';
import {loadSkill} from '../skills/loader.js';

try {
  const {values,positionals:[action = 'check']} = parseArgs({
    allowPositionals:true,
    options:{skill:{type:'string'},output:{type:'string'}}
  });
  if (!['check','publish','retire'].includes(action)) throw new Error('Use check, publish or retire.');
  if (action === 'check') {
    for (const skill of skills) await loadSkill(skill.id);
    console.log('Verified ' + skills.length + ' bundled skill procedures.');
  } else {
    const skill = getSkill(values.skill);
    if (!skill || !values.output) throw new Error('Provide a bundled --skill and an unused --output path.');
    await loadSkill(skill.id);
    if (!/^[a-z0-9-]+$/.test(skill.id) || !/^\d+\.\d+\.\d+$/.test(skill.version)) {
      throw new Error('Invalid release metadata.');
    }
    const state = action === 'publish' ? 'published' : 'retired';
    const sql = `INSERT INTO skill_versions (skill_id,version,state,updated_at)
VALUES ('${skill.id}','${skill.version}','${state}',UTC_TIMESTAMP(3))
ON DUPLICATE KEY UPDATE state=VALUES(state),updated_at=VALUES(updated_at);
`;
    await writeFile(values.output,sql,{flag:'wx',mode:0o600});
    console.log('Prepared release SQL for ' + skill.id + ' v' + skill.version + '.');
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
