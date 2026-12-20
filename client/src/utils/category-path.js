// Category pages use a stable slug URL; query filters never define the page's category scope.
export function categoryPath(category) {
  return `/products/category/${encodeURIComponent(category.slug)}`;
}
