import { featureKey, labels, planningView, roles } from './model.js';

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatDate(isoDate) {
  const [year, month, day] = isoDate.split('-');
  return `${day}-${months[Number(month) - 1]}-${year.slice(-2)}`;
}

export function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined && text !== null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

export function option(value, text) {
  const node = element('option', text);
  node.value = value;
  return node;
}

function button(text, action) {
  const node = element('button', text);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}

function table(headers) {
  const node = element('table');
  const head = node.createTHead().insertRow();
  for (const header of headers) head.append(element('th', header));
  return [node, node.createTBody()];
}

function row(body, values) {
  const tr = body.insertRow();
  for (const value of values) {
    const td = tr.insertCell();
    if (value instanceof Node) td.append(value);
    else td.textContent = value ?? 'Unknown';
  }
  return tr;
}

const roleHeaders = ['BA SP', 'Dev SP', 'QA SP'];

function autoScroll(pane) {
  let frame = 0;
  let speed = 0;
  const stop = () => {
    cancelAnimationFrame(frame);
    frame = 0;
  };
  const tick = () => {
    pane.scrollTop += speed;
    frame = requestAnimationFrame(tick);
  };
  pane.addEventListener('dragover', event => {
    const { top, bottom } = pane.getBoundingClientRect();
    const edge = Math.min(64, (bottom - top) / 4);
    speed = event.clientY < top + edge ? -14 : event.clientY > bottom - edge ? 14 : 0;
    if (!speed) stop();
    else if (!frame) frame = requestAnimationFrame(tick);
  });
  pane.addEventListener('dragleave', event => { if (!pane.contains(event.relatedTarget)) stop(); });
  pane.addEventListener('drop', stop);
  return stop;
}

function planView(view, actions) {
  const split = element('div', null, 'split');
  const plan = element('section', null, 'pane panel');
  const tasks = element('section', null, 'pane panel');
  const planScroll = element('div', null, 'scroll plan-scroll');
  const taskScroll = element('div', null, 'scroll task-scroll');
  const stopScroll = autoScroll(planScroll);
  plan.append(element('h3', 'Sprint plan'), planScroll);
  tasks.append(element('h3', 'Unallocated tasks'), taskScroll);
  split.append(plan, tasks);
  let dragging = null;

  for (const sprint of view.schedule) {
    const start = formatDate(sprint.start);
    const end = formatDate(sprint.end);
    const card = element('section', null, 'sprint');
    card.dataset.sprint = sprint.id;
    card.append(element('h4', `${sprint.id} · ${start} to ${end}`));
    const [grid, body] = table(['Stream', 'Start', 'End', 'Feature ID', 'Feature', 'Task', ...roleHeaders, '']);
    for (const { item, feature, effort } of sprint.rows) {
      row(body, [feature.stream, start, end, feature.id, feature.name, labels[item.role],
        ...roles.map(role => item.role === role ? effort : '—'), button('Remove', () => actions.remove(item))]);
    }
    const foot = grid.createTFoot();
    const dropRow = foot.insertRow();
    const title = dropRow.insertCell();
    title.colSpan = 6;
    title.textContent = 'Drop a feature to allocate its role';
    for (const role of roles) {
      const target = dropRow.insertCell();
      target.className = 'drop';
      target.dataset.role = role;
      target.textContent = role.toUpperCase();
      target.addEventListener('dragover', event => {
        if (dragging?.remaining[role]) event.preventDefault();
      });
      target.addEventListener('drop', event => {
        event.preventDefault();
        if (dragging?.remaining[role]) actions.allocate(featureKey(dragging.feature), role, sprint.id);
      });
    }
    dropRow.insertCell();
    for (const [label, points] of [['Planned effort', sprint.totals], ['Capacity', sprint.capacity], ['Surplus / Deficit', sprint.balance]]) {
      const tr = foot.insertRow();
      const cell = tr.insertCell();
      cell.colSpan = 6;
      cell.textContent = label;
      for (const role of roles) {
        const value = points?.[role];
        const number = tr.insertCell();
        number.textContent = value ?? 'Unknown';
        if (label === 'Surplus / Deficit' && value) number.className = value < 0 ? 'deficit' : 'surplus';
      }
      tr.insertCell();
    }
    card.append(grid);
    planScroll.append(card);
  }

  if (!view.tasks.length) taskScroll.append(element('p', 'No unallocated tasks. Import features in Estimates to get started.', 'empty'));
  for (const task of view.tasks) {
    const { feature, remaining } = task;
    const card = element('article', null, 'feature');
    card.draggable = true;
    card.dataset.feature = feature.id;
    card.addEventListener('dragstart', event => {
      dragging = task;
      event.dataTransfer.setData('text/plain', featureKey(feature));
      event.dataTransfer.effectAllowed = 'move';
    });
    card.addEventListener('dragend', () => { dragging = null; stopScroll(); });
    card.append(element('p', `${feature.stream} / ${feature.id}`, 'eyebrow'), element('h4', feature.name),
      element('p', roles.map(role => `${role.toUpperCase()} ${remaining[role]}`).join(' · '), 'points'));
    const controls = element('div', null, 'actions');
    const roleSelect = element('select');
    roleSelect.setAttribute('aria-label', `Role for ${feature.name}`);
    roleSelect.append(...roles.filter(role => remaining[role]).map(role => option(role, labels[role])));
    const sprintSelect = element('select');
    sprintSelect.setAttribute('aria-label', `Sprint for ${feature.name}`);
    sprintSelect.append(...view.schedule.map(sprint => option(sprint.id, sprint.id)));
    controls.append(roleSelect, sprintSelect, button('Allocate', () => actions.allocate(featureKey(feature), roleSelect.value, sprintSelect.value)));
    card.append(controls);
    taskScroll.append(card);
  }
  return split;
}

export function projectView(project, sprints, tab, actions) {
  const view = planningView(project, sprints);
  if (tab === 'plan') return planView(view, actions);

  const panel = element('section', null, 'panel import-panel');
  const capacity = tab === 'capacity';
  const heading = capacity ? 'Capacity' : 'Estimates';
  const file = element('input');
  file.type = 'file';
  file.hidden = true;
  file.accept = '.csv,text/csv';
  file.addEventListener('change', () => {
    const [selected] = file.files;
    file.value = '';
    if (selected) actions.import(tab, selected);
  });
  panel.append(element('h3', heading), button(`Upload ${heading} CSV`, () => file.click()), file);
  if (capacity ? !Object.keys(project.capacity).length : !project.features.length) {
    panel.append(element('p', `No ${tab} uploaded.`, 'empty'));
    return panel;
  }
  const [grid, body] = table(capacity
    ? ['Sprint', 'Start', 'End', ...roleHeaders, 'Total SP', 'Source']
    : ['Stream', 'Feature ID', 'Feature', ...roleHeaders, 'Total Effort Estimate']);
  if (capacity) {
    for (const sprint of view.schedule) {
      const { capacity: points } = sprint;
      row(body, [sprint.id, formatDate(sprint.start), formatDate(sprint.end), ...roles.map(role => points?.[role]),
        points && Number(roles.reduce((sum, role) => sum + points[role], 0).toPrecision(15)),
        points ? (sprint.carried ? 'Carried forward' : 'Uploaded') : 'Unknown']);
    }
  } else {
    for (const feature of project.features) row(body, [feature.stream, feature.id, feature.name,
      ...roles.map(role => feature[role]), feature.total]);
  }
  const wrapper = element('div', null, 'scroll');
  wrapper.append(grid);
  panel.append(wrapper);
  return panel;
}
