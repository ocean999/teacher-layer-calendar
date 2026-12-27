// 核心逻辑自检：单次调课、双向合并、富待办字段无损同步、GitHub URL 规范化
const assert = require('assert');
const webdav = require('../desktop/webdav');
const updater = require('../desktop/updater');

// 1. 双向合并测试（含 v2.0 富待办字段：allDay / category / subtasks / attachments）
const pcWorks = [
  {
    id: 'w1', date: '2026-12-28', start: '09:00', end: '10:00', title: '改作业（电脑修改）',
    allDay: false, category: '教学', subtasks: [{ id: 's1', text: '1-20号', done: true }], attachments: [],
    updatedAt: 300, deleted: false,
  },
  { id: 'w2', date: '2026-12-28', start: '15:00', end: '16:00', title: '备课组会', allDay: false, category: '教研', updatedAt: 100, deleted: false },
];
const phoneWorks = [
  { id: 'w1', date: '2026-12-28', start: '09:00', end: '10:00', title: '改作业（旧）', updatedAt: 200, deleted: false },
  { id: 'w3', date: '2026-12-29', start: '08:00', end: '09:00', title: '材料截稿', allDay: true, category: '教研', updatedAt: 250, deleted: false },
];
const mergedWorks = webdav.mergeItemList(pcWorks, phoneWorks);
assert.strictEqual(mergedWorks.length, 3);
const w1 = mergedWorks.find((x) => x.id === 'w1');
assert.strictEqual(w1.title, '改作业（电脑修改）');
assert.strictEqual(w1.category, '教学');
assert.strictEqual(w1.subtasks.length, 1);
const w3 = mergedWorks.find((x) => x.id === 'w3');
assert.strictEqual(w3.allDay, true);

// 2. 软删除（回收站）合并测试
const localOv = [{ id: 'ov1', courseId: 'c1', origDate: '2026-12-29', type: 'move', updatedAt: 100, deleted: false }];
const remoteOv = [{ id: 'ov1', courseId: 'c1', origDate: '2026-12-29', type: 'move', updatedAt: 400, deleted: true }];
const mergedOv = webdav.mergeItemList(localOv, remoteOv);
assert.strictEqual(mergedOv[0].deleted, true);

// 3. GitHub 更新源 URL 规范化测试（防止无效路径触发 HTTP 403/404）
assert.strictEqual(updater.normalizeGitHubSlug('ocean999/teacher-layer-calendar'), 'ocean999/teacher-layer-calendar');
assert.strictEqual(updater.normalizeGitHubSlug('https://github.com/ocean999/teacher-layer-calendar'), 'ocean999/teacher-layer-calendar');
assert.strictEqual(updater.normalizeGitHubSlug('https://github.com/ocean999/teacher-layer-calendar/releases/latest'), 'ocean999/teacher-layer-calendar');
assert.strictEqual(updater.normalizeGitHubSlug('https://github.com/ocean999/teacher-layer-calendar/releases/tag/v1.6.3'), 'ocean999/teacher-layer-calendar');
assert.strictEqual(updater.normalizeGitHubSlug('https://api.github.com/repos/ocean999/teacher-layer-calendar/releases/latest'), 'ocean999/teacher-layer-calendar');

console.log('CORE_V2_TESTS_PASSED');
