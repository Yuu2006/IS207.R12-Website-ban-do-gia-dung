// Public navigation omits hidden categories and descendants of hidden/missing parents.
export function visibleCategories(rows) {
  const byId = new Map(rows.map(item => [String(item.id), item]));
  return rows.filter(item => {
    const visited = new Set();
    for (let current = item; current; current = byId.get(String(current.parent_id))) {
      if (visited.has(String(current.id)) || Number(current.is_active ?? 1) !== 1 || Number(current.is_deleted ?? 0) !== 0) return false;
      visited.add(String(current.id));
      if (!current.parent_id) return true;
    }
    return false;
  });
}

// Group visible child categories while retaining the server's display order.
export function groupCategories(rows) {
  const visible = visibleCategories(rows);
  return visible
    .filter(item => !item.parent_id)
    .map(group => ({ ...group, items: visible.filter(item => String(item.parent_id) === String(group.id)) }))
    .filter(group => group.items.length);
}
