import test from 'node:test';
import assert from 'node:assert/strict';
import { appendQuery, filterGroupsByName } from '../src/search.js';

function group(name) {
  return { name };
}

test('appendQuery 追加可见字符', () => {
  assert.equal(appendQuery('sky', 'l'), 'skyl');
  assert.equal(appendQuery('', 'a'), 'a');
});

test('appendQuery 接受空格字符（作为查询的一部分）', () => {
  assert.equal(appendQuery('a', ' '), 'a ');
});

test('appendQuery 在非空 query 时按下 Esc 清空为 ""', () => {
  assert.equal(appendQuery('abc', null), '');
});

test('appendQuery 在空 query 时按下 Esc 返回 null 表示退出搜索', () => {
  assert.equal(appendQuery('', null), null);
});

test('filterGroupsByName 忽略大小写做子串匹配', () => {
  const groups = [group('Frontend-Design'), group('nova-stack'), group('paas')];
  assert.deepEqual(filterGroupsByName(groups, 'front').map((g) => g.name), ['Frontend-Design']);
  assert.deepEqual(filterGroupsByName(groups, 'NOVA').map((g) => g.name), ['nova-stack']);
});

test('filterGroupsByName 空 query 或 null 返回全部', () => {
  const groups = [group('a'), group('b')];
  assert.equal(filterGroupsByName(groups, '').length, 2);
  assert.equal(filterGroupsByName(groups, null).length, 2);
});

test('filterGroupsByName 无匹配时返回空数组', () => {
  assert.deepEqual(filterGroupsByName([group('a')], 'zzz'), []);
});

test('filterGroupsByName 名字为空字符串永远不匹配任何查询', () => {
  assert.deepEqual(filterGroupsByName([group('')], 'a'), []);
});