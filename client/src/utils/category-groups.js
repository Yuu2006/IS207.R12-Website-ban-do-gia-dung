// Nhóm danh mục cha -> danh mục con; bỏ nhóm không có danh mục con.
export function groupCategories(rows) {
  return rows
    .filter((item) => !item.parent_id)
    .map((group) => ({ ...group, items: rows.filter((item) => item.parent_id === group.id) }))
    .filter((group) => group.items.length);
}
