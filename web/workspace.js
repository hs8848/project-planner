export async function request(path, body, fetcher = fetch) {
  const response = await fetcher(`/api${path}`, body === undefined ? undefined : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  if (!response.ok) {
    const payload = response.headers.get('content-type')?.includes('application/json') ? await response.json() : {};
    const detail = Array.isArray(payload.detail)
      ? payload.detail.map(item => `${item.loc.join('.')}: ${item.msg}`).join('; ') : payload.detail;
    throw new Error(detail ?? `Request failed (${response.status}).`);
  }
  return response;
}

export const api = async (path, body) => (await request(path, body)).json();

export function workspace(call = api, makeId = () => crypto.randomUUID()) {
  const drafts = new Map();
  const dirty = new Set();
  return {
    drafts, dirty,
    create(project) {
      const id = makeId();
      this.update(id, project);
      return id;
    },
    update(id, project) {
      drafts.set(id, project);
      dirty.add(id);
    },
    async load(id, version, restore = false) {
      const project = await call(`/projects/${id}/${version}`);
      if (restore) this.update(id, project);
      else drafts.set(id, project);
    },
    async save(id) {
      const result = await call(`/projects/${id}`, drafts.get(id));
      dirty.delete(id);
      return result.version;
    },
    async logout() {
      await call('/logout', Object.fromEntries([...dirty].map(id => [id, drafts.get(id)])));
      drafts.clear();
      dirty.clear();
    },
  };
}
