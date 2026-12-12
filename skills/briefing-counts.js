const definitions = [
  [['crm'],'openLeads','leads',"stage NOT IN ('Won','Lost')"],
  [['inbox'],'unread','messages',"direction='in' AND is_read=FALSE"],
  [['tasks'],'openTasks','tasks','done=FALSE'],
  [['tasks'],'overdueTasks','tasks','done=FALSE AND due_at<UTC_TIMESTAMP(3)'],
  [['crm','tasks'],'approvals','followup_proposals',"status IN ('pending','needs_info') AND expires_at>UTC_TIMESTAMP(3)"]
];

export async function briefingCounts(query,workspaceId,modules,authorization = null) {
  const counts = {};
  for (const [required,label,table,filter] of definitions) {
    if (!required.every(module => modules.includes(module))) continue;
    const [row] = await query(`SELECT COUNT(*) AS total FROM ${table}
      WHERE workspace_id=? AND ${filter}${authorization ? ' AND ' + authorization.predicate : ''}`,
    [workspaceId,...(authorization?.args || [])]);
    counts[label] = Number(row.total);
  }
  return counts;
}
