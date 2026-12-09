import assert from "node:assert/strict";
import test from "node:test";
import { buildCategoryFacets, buildPriceBounds } from "../src/utils/category-facets.js";

const row = (brand_id, brand_name, warranty_months, min_price) => ({ brand_id, brand_name, warranty_months, min_price });

test("thanh giá bao hết khoảng giá của loại và làm tròn theo bước kéo", () => {
  const bounds = buildPriceBounds([6490000, 9490000, 32000000]);
  assert.equal(bounds.step, 1e6);
  assert.ok(bounds.min <= 6490000 && bounds.max >= 32000000);
  assert.equal(bounds.min % bounds.step, 0);
  assert.equal(bounds.max % bounds.step, 0);
});

test("loại chỉ có một mức giá thì không có thanh giá", () => {
  assert.equal(buildPriceBounds([500000, 500000]), null);
  assert.equal(buildPriceBounds([500000]), null);
});

test("hãng và bảo hành chỉ hiện khi có từ hai lựa chọn trở lên", () => {
  const facets = buildCategoryFacets([row(2, "LG", 24, 5e6), row(1, "Casper", 12, 6e6), row(2, "LG", 24, 9e6), row(3, "Sony", 36, 2e7)]);
  assert.deepEqual(facets.brands.map((brand) => [brand.name, brand.count]), [["Casper", 1], ["LG", 2], ["Sony", 1]]);
  assert.deepEqual(facets.warranties, [12, 24, 36]);
  const single = buildCategoryFacets([row(1, "LG", 12, 5e6), row(1, "LG", 12, 9e6)]);
  assert.deepEqual([single.brands, single.warranties], [[], []]);
});
