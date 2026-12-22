import { allocate, newProject, remove } from './model.js';
import { api, request, workspace } from './workspace.js';
import { formatDate, option, projectView } from './views.js';

const $ = id => document.getElementById(id);
const store = workspace();
let saved = [];
let sprints = [];
let active = '';
let tab = 'plan';
let busy = false;

function status(message = '', failed = false) {
  $('status').textContent = message;
  $('status').classList.toggle('error', failed);
}

async function run(action) {
  if (busy) return;
  busy = true;
  $('workspace').inert = $('login').inert = true;
  $('logout').disabled = true;
  status();
  try {
    await action();
  } catch (error) {
    status(error.message, true);
  } finally {
    busy = false;
    $('workspace').inert = $('login').inert = false;
    $('logout').disabled = false;
  }
}

const project = () => store.drafts.get(active);
const update = next => { store.update(active, next); render(); };
const actions = {
  allocate: (key, role, sprint) => run(() => update(allocate(project(), sprints, key, role, sprint))),
  remove: item => run(() => update(remove(project(), item))),
  import: (kind, file) => run(async () => {
    const result = await api(`/import/${kind}`, { project: project(), csv: await file.text() });
    if (result.dropped.length) {
      const list = result.dropped.map(({ stream, id, role, sprint }) => `${stream} / ${id} / ${role.toUpperCase()} / ${sprint}`);
      if (!confirm(`Remove ${list.length} incompatible assignments?\n\n${list.join('\n')}`)) {
        status('Import canceled. No changes made.');
        return;
      }
    }
    update(result.project);
    status(result.skipped ? `Imported. Skipped ${result.skipped} incomplete rows.` : 'Imported.');
  }),
};

function versions() {
  const choices = saved.find(item => item.id === active)?.versions ?? [];
  $('version').replaceChildren(...choices.map(value => {
    const m = value.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(\d{6})Z/);
    return option(value, `${formatDate(`${m[1]}-${m[2]}-${m[3]}`)} ${m[4]}:${m[5]}:${m[6]}.${m[7]} UTC`);
  }));
  $('version').disabled = $('restore').disabled = !choices.length;
}

function render(resetScroll = false) {
  const current = project();
  const entries = new Map(saved.map(({ id, name }) => [id, name]));
  for (const [id, draft] of store.drafts) entries.set(id, draft.name);
  $('project').replaceChildren(option('', 'Choose a project'), ...[...entries].map(([id, name]) =>
    option(id, store.dirty.has(id) ? `${name} • unsaved` : name)));
  $('project').value = active;
  $('editor').hidden = !current;
  $('welcome').hidden = $('load-new').hidden = Boolean(current);
  versions();
  if (!current) return;
  $('project-name').textContent = current.name;
  $('save').disabled = !store.dirty.has(active);
  for (const control of document.querySelectorAll('[data-tab]')) {
    control.setAttribute('aria-pressed', String(control.dataset.tab === tab));
  }
  const content = $('content');
  const scroll = resetScroll ? [] : [...content.querySelectorAll('.scroll')].map(node => [node.scrollLeft, node.scrollTop]);
  content.replaceChildren(projectView(current, sprints, tab, actions));
  content.querySelectorAll('.scroll').forEach((node, index) => {
    if (scroll[index]) node.scrollTo(...scroll[index]);
  });
}

async function openSession(session) {
  sprints = session.sprints;
  saved = await api('/projects');
  $('login').hidden = true;
  $('workspace').hidden = $('logout').hidden = false;
  render();
}

function showLogin() {
  $('login').hidden = false;
  $('workspace').hidden = $('logout').hidden = true;
}

$('login').addEventListener('submit', event => {
  event.preventDefault();
  const fields = Object.fromEntries(new FormData(event.currentTarget));
  run(async () => {
    await api('/login', fields);
    $('login').reset();
    await openSession(await api('/session'));
  });
});

$('create').addEventListener('submit', event => {
  event.preventDefault();
  const form = event.currentTarget;
  run(() => {
    const name = new FormData(form).get('name').trim();
    if (!name) throw new Error('Enter a project name.');
    active = store.create(newProject(name));
    tab = 'plan';
    form.reset();
    render(true);
  });
});

$('project').addEventListener('change', event => {
  const id = event.target.value;
  event.target.value = active;
  run(async () => {
    if (id && !store.drafts.has(id)) await store.load(id, saved.find(item => item.id === id).versions[0]);
    active = id;
    tab = 'plan';
    render(true);
  });
});

$('restore').addEventListener('click', () => run(async () => {
  if (store.dirty.has(active) && !confirm('Replace unsaved changes with this saved version?')) return;
  await store.load(active, $('version').value, true);
  tab = 'plan';
  render(true);
  status('Version opened. Save to make it the latest version.');
}));

$('save').addEventListener('click', () => run(async () => {
  const version = await store.save(active);
  const previous = saved.find(item => item.id === active)?.versions ?? [];
  saved = [...saved.filter(item => item.id !== active), { id: active, name: project().name, versions: [version, ...previous] }];
  render();
  status('Project saved.');
}));

$('logout').addEventListener('click', () => run(async () => {
  await store.logout();
  active = '';
  saved = [];
  render(true);
  $('content').replaceChildren();
  showLogin();
  status('Signed out.');
}));

for (const button of document.querySelectorAll('[data-tab]')) {
  button.addEventListener('click', () => { tab = button.dataset.tab; status(); render(true); });
}

for (const id of ['load', 'load-new']) $(id).addEventListener('click', () => $('snapshot-file').click());
$('snapshot-file').addEventListener('change', event => {
  const [file] = event.target.files;
  event.target.value = '';
  if (!file) return;
  run(async () => {
    const imported = await api('/snapshot', JSON.parse(await file.text()));
    active = store.create(imported);
    tab = 'plan';
    render(true);
    status('Plan loaded as a new project.');
  });
});

$('download').addEventListener('click', () => run(async () => {
  const response = await request('/snapshot/download', project());
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = `${project().name}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}));

$('theme').addEventListener('click', event => {
  const dark = document.documentElement.classList.toggle('dark');
  event.currentTarget.setAttribute('aria-pressed', String(dark));
  event.currentTarget.textContent = dark ? 'Light mode' : 'Dark mode';
});

window.addEventListener('beforeunload', event => {
  if (store.dirty.size) { event.preventDefault(); event.returnValue = true; }
});

run(async () => {
  const response = await fetch('/api/session');
  if (response.status === 401) showLogin();
  else if (response.ok) await openSession(await response.json());
  else throw new Error(`Could not open the workspace (${response.status}).`);
});
