export function evaluateDecision({evidence,permission,consent,financial,external}) {
  if (!permission) return {status:'rejected',summary:'The required permission is missing.'};
  if (external && !consent) return {status:'rejected',summary:'The required consent has not been established.'};
  if (!evidence) return {status:'needs_information',summary:'Verify the underlying evidence before proceeding.'};
  if (financial || external) return {status:'owner_review',summary:'Obtain independent review and exact owner approval through the applicable workflow.'};
  return {status:'policy_review',summary:'The submitted evidence passes the preliminary checks. Verify business policy in the applicable workflow.'};
}

const ratio = (value, base, scale = 1) => base > 0 ? Number((value/base*scale).toFixed(2)) : null;

export function evaluateAds(data) {
  const {days,impressions,clicks,spend,leads,qualified,bookings,revenue,profit,attributionVerified} = data;
  const metrics = {ctr:ratio(clicks,impressions,100),cpm:ratio(spend,impressions,1000),cpc:ratio(spend,clicks),
    cpl:ratio(spend,leads),qualifiedLeadCost:ratio(spend,qualified),
    cpa:attributionVerified ? ratio(spend,bookings) : null,roas:attributionVerified ? ratio(revenue,spend) : null};
  let summary = 'Review lead quality and profit alongside the platform metrics.';
  let nextStep = 'Compare creative and audience cohorts against the same baseline and attribution window.';
  let expectedBenefit = 'Identify which cohorts contribute verified bookings and profit.';
  let success = 'Track verified booking cost and net profit against the baseline.';
  let status = 'owner_review';
  if (!attributionVerified || days < 7 || clicks < 30 || bookings < 3) {
    status = 'needs_information';
    summary = !attributionVerified ? 'Reconcile attribution against confirmed bookings and revenue first.'
      : 'The reporting window or outcome sample is small. Gather more data before recommending changes.';
    nextStep = 'Extend the window and reconcile the results to confirmed bookings using the same attribution rule.';
    expectedBenefit = 'Build a comparable baseline for a future campaign review.';
    success = 'Record a reconciled reporting window with verified spend, bookings and revenue.';
  } else if (profit < 0) {
    summary = 'Net profit after ad spend is negative. Investigate conversion and margin before changing budget.';
    nextStep = 'Compare booking value, cancellations and variable costs by cohort.';
  } else if (leads && qualified/leads < 0.25) {
    summary = 'Fewer than one in four leads qualified. Check audience and lead quality before judging performance.';
    nextStep = 'Compare qualification and booking rates across cohorts with the same objective.';
  }
  return {status,summary,metrics,evidence:'Operator-supplied figures for a single window and currency.',
    nextStep,expectedBenefit,success,monitoringDays:7,risk:status === 'needs_information' ? 'Insufficient evidence' : 'Commercial review',
    approval:'Exact owner approval is required before any campaign or budget change.'};
}

export function qualifyLead({requirement,timeline,callback,priceConfirmed}) {
  const missing = [];
  if (!requirement) missing.push('requirement');
  if (!timeline) missing.push('decision timeline');
  if (!priceConfirmed) missing.push('approved quote');
  return {status:missing.length ? 'needs_information' : 'owner_review',
    summary:missing.length ? 'Confirm ' + missing.join(', ') + '.' : 'The lead has the facts needed for operator review.',
    nextStep:callback ? 'Review the requested callback and confirm consent and timing.' : 'Ask one relevant follow-up question.'};
}

export function evaluateFollowup({consent,optOut,responded,attempts,requestedTime}) {
  if (optOut || !consent || responded || attempts >= 3) {
    return {status:'stop',summary:optOut ? 'The customer opted out.' : !consent ? 'Confirm consent first.'
      : responded ? 'The customer replied. Close the existing sequence and review their reply.' : 'Three unanswered attempts reached.'};
  }
  if (requestedTime) return {status:'owner_review',summary:'Use the requested time after confirming time zone and contact hours.'};
  return {status:'owner_review',summary:'Review a follow-up at ' + ['24 hours','3 days','7 days'][attempts] +
    ' from the initial interaction. Confirm channel and contact hours before approval.'};
}

const labels = {openLeads:'open leads',unread:'unread messages',openTasks:'open tasks',overdueTasks:'overdue tasks',
  approvals:'pending follow-up approvals'};
export function summarizeCounts(counts) {
  return Object.entries(counts).map(([key,value]) => value + ' ' + labels[key]).join(', ') || 'No reporting modules are enabled.';
}
