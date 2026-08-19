// 搜索纯函数：查询词编辑与按名称过滤。query 为 "" 表示已清空、
// 但可能仍处于搜索模式；null 表示退出搜索。纯函数便于单测。

// ch: 追加一个可见字符；null 表示 Esc（清空，或在空 query 时退出搜索）。
// 返回新 query；返回 null 表示"退出搜索"。
export function appendQuery(query, ch) {
  if (ch === null) {
    if (query.length === 0) return null; // 空查询按 Esc -> 退出
    return '';
  }
  return query + ch;
}

// 仅按 name 匹配，忽略大小写、子串包含。query 为 null/空时返回原数组。
export function filterGroupsByName(groups, query) {
  if (!query) return groups;
  const needle = query.toLowerCase();
  return groups.filter((group) => group.name.toLowerCase().includes(needle));
}