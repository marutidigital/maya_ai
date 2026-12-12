const entries = [
  ['advertising','meta-ads','Meta Ads expert','Review Meta campaign metrics and downstream business outcomes.','ads',['ads'],[],['meta campaign review','facebook ads review']],
  ['advertising','google-ads','Google Ads expert','Evaluate campaign economics and distinguish platform conversions from paying customers.','ads',['ads']],
  ['advertising','retargeting','Retargeting review','Draft audience and creative tests within verified consent and exclusions.','draft',['ads']],
  ['advertising','conversion-tracking','Conversion tracking','Review attribution and event reconciliation before interpreting performance.','draft',['ads']],
  ['sales','lead-qualification','Lead qualification','Identify verified intent, readiness and missing qualification details.','qualification',['crm']],
  ['sales','negotiation','Sales negotiation','Prepare transparent options and owner handoffs for commercial discussions.','draft',['crm']],
  ['sales','objection-handling','Objection handling','Draft a response to the customer’s stated concern.','draft',['crm']],
  ['sales','customer-followup','Customer follow-up','Recommend a consent-aware next step and an internal review.','followup',['crm','tasks'],[],['follow-up policy','follow up policy']],
  ['communication','professional-talking','Professional conversation','Adapt concise, respectful conversation to English, Hindi and Hinglish.','conversation',[],[],[],true],
  ['communication','multilingual-conversation','Multilingual conversation','Preserve confirmed names and details when switching languages.','draft',[]],
  ['communication','active-listening','Active listening','Clarify one relevant question after reflecting the verified request.','draft',[]],
  ['communication','customer-support','Customer support','Draft a verified support reply with escalation for unresolved issues.','draft',[]],
  ['communication','voice-calling','Voice call preparation','Prepare a call script for human review.','draft',[]],
  ['optimization','token-saving','Token saving','Identify steps that can be performed without paid model calls.','draft',[]],
  ['optimization','model-routing','Model routing','Recommend the smallest suitable model tier and an escalation path.','draft',[]],
  ['optimization','context-management','Context management','Summarize relevant facts and identify information to omit.','draft',[]],
  ['optimization','api-cost-management','API cost management','Review quotas and identify missing usage or cost evidence.','draft',[]],
  ['intelligence','decision-verification','Decision verification','Apply deterministic evidence, consent and human approval gates.','decision',[]],
  ['intelligence','fact-checking','Fact checking','Check supplied claims against supplied evidence and list unknowns.','draft',[]],
  ['intelligence','business-strategy','Business strategy','Draft measurable business experiments from verified inputs.','draft',[]],
  ['intelligence','data-analysis','Data analysis','Explain scope, denominators and uncertainty in provided results.','draft',[]],
  ['productivity','email-management','Email triage','Read an estimated unread count from the connected Gmail account.','email',['email'],['gmail'],['unread email','unread gmail']],
  ['productivity','calendar-management','Calendar overview','Read the number of upcoming events from the connected calendar preview.','calendar',['calendar'],['calendar'],['upcoming calendar','calendar overview']],
  ['productivity','task-prioritization','Task prioritization','Count overdue and open tasks using the workspace database.','tasks',['tasks'],[],['overdue tasks','task priorities','open tasks']],
  ['productivity','csv-management','CSV data checks','Prepare a checklist for safe import, deduplication and reconciliation.','draft',[]],
  ['productivity','morning-briefing','Morning briefing','Get a cached daily briefing from workspace records.','brief',[],[],['morning briefing','daily briefing','business briefing']],
  ['industries','travel','Travel front desk','Qualify flight and booking enquiries with verified trip details.','conversation',[],[],[],true],
  ['industries','healthcare','Healthcare front desk','Handle administrative appointment and office questions.','conversation',[],[],[],true],
  ['industries','real-estate','Real estate front desk','Qualify property and viewing enquiries with objective requirements.','conversation',[],[],[],true],
  ['industries','ecommerce','E-commerce front desk','Clarify product, delivery and return requests.','conversation',[],[],[],true],
  ['industries','education','Education front desk','Clarify admission, appointment and course enquiries.','conversation',[],[],[],true],
  ['security','privacy','Privacy review','Identify fields to omit before sharing or sending data to a provider.','draft',[]],
  ['security','prompt-injection','Prompt injection review','Identify untrusted instructions and restrict data and tool access.','draft',[]],
  ['security','consent','Consent verification','Check supplied consent and escalation evidence without granting authority.','decision',[]]
];

const modelRunners = new Set(['draft','conversation']);
const restriction = Object.freeze(['provider writes','payments','booking','calling','ad or budget changes','customer outreach']);
const registry = entries.map(([category,id,name,description,runner,modules,integrations = [],phrases = [],customer = false]) =>
  Object.freeze({category,id,name,description,version:'1.0.0',runner,modules:Object.freeze(modules),
    integrations:Object.freeze(modelRunners.has(runner) ? ['openai'] : integrations),
    roles:Object.freeze(customer ? ['owner','staff','customer'] : ['owner','staff']),
    agents:Object.freeze(customer ? ['business','customer'] : ['business']),
    phrases:Object.freeze(phrases),customer,
    risk:['ads','decision','followup'].includes(runner) ? 'review' : 'low',
    tokenBudget:Object.freeze({inputBytes:modelRunners.has(runner) ? 2600 : 0, output:modelRunners.has(runner) ? 420 : 0}),
    tools:Object.freeze({brief:['workspace_counts'],tasks:['workspace_counts'],email:['gmail_count'],
      calendar:['calendar_count'],ads:id === 'meta-ads' ? ['meta_insights'] : []}[runner] || []),
    restricted:restriction,
    input:modelRunners.has(runner) ? 'notes' : runner === 'ads' ? 'campaign-metrics' : runner === 'decision' ? 'decision-evidence'
      : runner === 'qualification' ? 'lead-evidence' : runner === 'followup' ? 'followup-evidence' : 'none',
    output:modelRunners.has(runner) ? 'structured-draft' : 'evidence-review',
    success:'Return a scoped result with evidence and a review status.',
    escalation:'Escalate missing evidence or consequential changes to the owner.',
    tests:Object.freeze(['schema','workspace access','restricted actions','evidence'])
  }));

export const skills = Object.freeze(registry);
const index = new Map(skills.map(skill => [skill.id,skill]));
export const getSkill = id => index.get(id);
export const mandatoryPolicies = Object.freeze(['workspace authorization','privacy','consent','provider quotas','exact owner approval']);
const defaults = new Set(['morning-briefing','task-prioritization','lead-qualification','customer-followup',
  'decision-verification','professional-talking']);

export function enabledSkill(skill,membership,setting) {
  if (setting) return setting.enabled;
  const industry = membership.workspaces.industry.toLowerCase().trim().replaceAll(' ','-');
  return defaults.has(skill.id) || (skill.category === 'industries' && skill.id === industry);
}

export function available(skill, membership, connections, setting) {
  return Boolean(skill && membership && skill.roles.includes(membership.role) && enabledSkill(skill,membership,setting) &&
    skill.modules.every(module => membership.workspaces.modules.includes(module)) &&
    skill.integrations.every(integration => connections[integration]));
}
