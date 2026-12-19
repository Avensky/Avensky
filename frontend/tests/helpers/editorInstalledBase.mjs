/** Independent model of the server's fixed installed-base merge contract. */
export function resolveInstalledEditorRequest(request, base) {
  if (!request.installed_base) return request.document;
  const layout = request.document.authored_layout;
  const upserts = new Map(layout.objects.map(item => [item.id, item]));
  const originalIds = new Set(base.authored_layout.objects.map(item => item.id));
  const removed = new Set(request.installed_base.remove);
  const objects = base.authored_layout.objects.filter(item => !removed.has(item.id)).map(item => upserts.get(item.id) ?? item);
  objects.push(...layout.objects.filter(item => !originalIds.has(item.id)));
  return { ...request.document, authored_layout: { ...layout, objects } };
}
