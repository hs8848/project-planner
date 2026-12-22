export const roles = ['ba', 'dev', 'qa'];
export const labels = { ba: 'Analysis', dev: 'Build', qa: 'Testing' };
export const featureKey = ({ stream, id }) => JSON.stringify([stream, id]);
const points = (value = 0) => Object.fromEntries(roles.map(role => [role, value]));

export function newProject(name) {
  return { schema_version: 1, name, capacity: {}, features: [], assignments: [] };
}

export function allocate(project, sprints, key, role, sprint) {
  const feature = project.features.find(item => featureKey(item) === key);
  if (!feature || !roles.includes(role) || !feature[role] || !sprints.some(item => item.id === sprint)) {
    throw new Error('Choose a sprint and a role with remaining effort.');
  }
  if (project.assignments.some(item => featureKey(item) === key && item.role === role)) {
    throw new Error('This role is already allocated.');
  }
  const { stream, id } = feature;
  return { ...project, assignments: [...project.assignments, { stream, id, role, sprint }] };
}

export function remove(project, assignment) {
  return { ...project, assignments: project.assignments.filter(item => item !== assignment) };
}

// Normalize ordinary decimal story-point rounding noise before classifying a balance.
const round = value => Number(value.toPrecision(15));

export function planningView(project, sprints) {
  const features = new Map(project.features.map(feature => [featureKey(feature), feature]));
  const assigned = new Map();
  const rowsBySprint = new Map();
  for (const item of project.assignments) {
    const key = featureKey(item);
    if (!assigned.has(key)) assigned.set(key, new Set());
    assigned.get(key).add(item.role);
    if (!rowsBySprint.has(item.sprint)) rowsBySprint.set(item.sprint, []);
    const feature = features.get(key);
    rowsBySprint.get(item.sprint).push({ item, feature, effort: feature[item.role] });
  }
  const tasks = project.features.map(feature => {
    const used = assigned.get(featureKey(feature));
    return { feature, remaining: Object.fromEntries(roles.map(role => [role, used?.has(role) ? 0 : feature[role]])) };
  }).filter(({ remaining }) => roles.some(role => remaining[role] > 0));

  let capacity = null;
  const schedule = sprints.map(sprint => {
    const uploaded = project.capacity[sprint.id];
    capacity = uploaded ?? capacity;
    const totals = points();
    const rows = rowsBySprint.get(sprint.id) ?? [];
    for (const { item, effort } of rows) totals[item.role] = round(totals[item.role] + effort);
    const balance = capacity && Object.fromEntries(roles.map(role => [role, round(capacity[role] - totals[role])]));
    return { ...sprint, rows, totals, capacity, balance, carried: Boolean(capacity && !uploaded) };
  });
  return { tasks, schedule };
}
