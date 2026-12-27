// 教师双图层日历 v2.0 增强功能引擎
// 涵盖：滑动分段控制器、撤销栈与操作时间轴/回收站、子任务与图片附件、原生右键菜单、
// 云游迷你小窗与番茄钟、Spotlight 速记浮窗、.ics 导入导出、可视化周报图表、4位隐私锁屏、快照与配对码
(function () {
  const CAT_COLORS = {
    '教学': '#007aff',
    '班主任': '#5856d6',
    '教研': '#ff9500',
    '家校': '#34c759',
    '个人': '#af52de',
  };

  let ctx = null;
  let undoStack = [];
  let historyTab = 'timeline';
  let editingSubtasks = [];
  let editingAttachments = [];
  let pomoSeconds = 1500;
  let pomoRunning = false;
  let pomoTimer = null;
  let pinInput = '';
  let startupOverdueShown = false;

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const sf = (name, size = 15, cls = '') => (window.SFIcons ? window.SFIcons.svg(name, size, cls) : '');

  function toast(msg, canUndo = false) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.innerHTML = `<span>${esc(msg)}</span>${canUndo ? '<button type="button" class="toast-undo" id="btn-toast-undo">撤销</button>' : ''}`;
    if (canUndo) {
      el.querySelector('#btn-toast-undo')?.addEventListener('click', (e) => {
        e.stopPropagation();
        el.classList.remove('show');
        performUndo();
      });
    }
    el.classList.add('show');
    clearTimeout(el._timer);
    el._timer = setTimeout(() => el.classList.remove('show'), canUndo ? 4400 : 2800);
  }

  function recordOp(label, undoFn) {
    const st = ctx?.getState();
    if (st && st.data) {
      if (!Array.isArray(st.data.historyLog)) st.data.historyLog = [];
      const now = new Date();
      const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      st.data.historyLog.unshift({
        id: `h_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        time: timeStr,
        date: ctx.fmtDate(now),
        label,
        hasUndo: !!undoFn,
      });
      if (st.data.historyLog.length > 120) st.data.historyLog.length = 120;
    }
    if (undoFn) {
      undoStack.push({ label, undoFn });
      if (undoStack.length > 50) undoStack.shift();
    }
  }

  async function performUndo() {
    const item = undoStack.pop();
    if (!item) {
      toast('当前没有可撤销的操作');
      return;
    }
    await item.undoFn();
    recordOp(`已撤销：${item.label}`, null);
    ctx.render();
    await ctx.persist(true);
    if (!document.getElementById('modal-history')?.classList.contains('hidden')) renderHistoryModal();
    toast(`已撤销：${item.label}`);
  }

  /* ================= 滑动分段控制器（iOS Segmented Control） ================= */
  function syncSegment(seg) {
    if (!seg) return;
    let thumb = seg.querySelector('.ios-seg-thumb');
    if (!thumb) {
      thumb = document.createElement('div');
      thumb.className = 'ios-seg-thumb';
      seg.prepend(thumb);
    }
    const active = seg.querySelector('.seg-btn.active') || seg.querySelector('.seg-btn');
    if (!active || active.offsetWidth === 0) return;
    thumb.style.width = `${active.offsetWidth}px`;
    thumb.style.transform = `translateX(${active.offsetLeft - 2}px)`;
  }

  function syncSegments(root = document) {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll('.seg-group').forEach(syncSegment);
  }

  /* ================= 操作时间轴与回收站 ================= */
  function renderHistoryModal() {
    const listEl = document.getElementById('history-list');
    const emptyBtn = document.getElementById('btn-history-empty-trash');
    const undoBtn = document.getElementById('btn-history-undo');
    if (!listEl || !ctx) return;
    const st = ctx.getState();
    const isTrash = historyTab === 'trash';
    if (emptyBtn) emptyBtn.style.display = isTrash ? 'inline-flex' : 'none';
    if (undoBtn) undoBtn.style.display = isTrash ? 'none' : 'inline-flex';
    document.querySelectorAll('[data-history-tab]').forEach((b) => b.classList.toggle('active', b.dataset.historyTab === historyTab));
    syncSegments(document.getElementById('modal-history'));

    if (isTrash) {
      const deletedWorks = (st.data.works || []).filter((w) => w.deleted)
        .sort((a, b) => (b.deletedAt || b.updatedAt || 0) - (a.deletedAt || a.updatedAt || 0));
      if (!deletedWorks.length) {
        listEl.innerHTML = '<div class="empty-tip">回收站为空</div>';
        return;
      }
      listEl.innerHTML = deletedWorks.map((w) => {
        const dt = new Date(w.deletedAt || w.updatedAt || Date.now());
        const dLabel = `${dt.getMonth() + 1}/${dt.getDate()} ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
        return `<div class="mgr-row">
          <div style="min-width:0;flex:1;">
            <div style="font-weight:600;color:var(--text-main);">${esc(w.title)}</div>
            <div style="font-size:11px;color:var(--text-muted);">${esc(w.date || '')} ${w.allDay ? '全天' : esc(w.start || '')} · 删除于 ${dLabel}</div>
          </div>
          <div style="display:flex;gap:6px;flex-shrink:0;">
            <button type="button" class="btn btn-primary" data-trash-restore="${esc(w.id)}" style="padding:3px 9px;font-size:11.5px;">恢复</button>
            <button type="button" class="btn btn-danger" data-trash-purge="${esc(w.id)}" style="padding:3px 9px;font-size:11.5px;">彻底清除</button>
          </div>
        </div>`;
      }).join('');
      listEl.querySelectorAll('[data-trash-restore]').forEach((b) => b.addEventListener('click', async () => {
        const w = (st.data.works || []).find((x) => x.id === b.dataset.trashRestore);
        if (!w) return;
        w.deleted = false;
        delete w.deletedAt;
        w.updatedAt = Date.now();
        recordOp(`从回收站恢复「${w.title}」`, () => { w.deleted = true; w.deletedAt = Date.now(); w.updatedAt = Date.now(); });
        renderHistoryModal();
        ctx.render();
        await ctx.persist(true);
        toast(`已恢复：${w.title}`, true);
      }));
      listEl.querySelectorAll('[data-trash-purge]').forEach((b) => b.addEventListener('click', async () => {
        st.data.works = (st.data.works || []).filter((x) => x.id !== b.dataset.trashPurge);
        renderHistoryModal();
        await ctx.persist(true);
        toast('已彻底删除该记录');
      }));
    } else {
      const logs = Array.isArray(st.data.historyLog) ? st.data.historyLog : [];
      if (!logs.length) {
        listEl.innerHTML = '<div class="empty-tip">暂无操作记录，后续新增、编辑、完成或删除待办都会自动记录</div>';
        return;
      }
      listEl.innerHTML = logs.map((h) => `<div class="mgr-row">
        <div style="display:flex;align-items:center;gap:10px;min-width:0;">
          <span style="font-size:11px;font-weight:700;color:var(--text-muted);font-variant-numeric:tabular-nums;white-space:nowrap;">${esc(h.time || '')}</span>
          <span style="font-size:12.5px;color:var(--text-main);">${esc(h.label || '')}</span>
        </div>
        ${h.hasUndo ? '<span style="font-size:10.5px;color:var(--apple-blue);font-weight:600;flex-shrink:0;">可撤销</span>' : ''}
      </div>`).join('');
    }
  }

  /* ================= 子任务清单 & 压缩图片附件 ================= */
  function setWorkExtras(subtasks = [], attachments = []) {
    editingSubtasks = Array.isArray(subtasks) ? subtasks.map((s) => ({ ...s })) : [];
    editingAttachments = Array.isArray(attachments) ? [...attachments] : [];
    renderSubtasksEditor();
    renderAttachmentsEditor();
  }

  function getWorkExtras() {
    return {
      subtasks: editingSubtasks.map((s) => ({ ...s })),
      attachments: [...editingAttachments],
    };
  }

  function renderSubtasksEditor() {
    const box = document.getElementById('wk-subtask-list');
    if (!box) return;
    box.innerHTML = editingSubtasks.map((s) => `<div class="subtask-row ${s.done ? 'done' : ''}">
      <button type="button" class="rem-radio ${s.done ? 'done' : ''}" data-st-toggle="${esc(s.id)}" style="width:16px;height:16px;margin-top:0;"></button>
      <span>${esc(s.text)}</span>
      <button type="button" class="icon-btn" style="width:22px;height:22px;" data-st-del="${esc(s.id)}">${sf('x', 12)}</button>
    </div>`).join('');
    box.querySelectorAll('[data-st-toggle]').forEach((btn) => btn.addEventListener('click', () => {
      const it = editingSubtasks.find((x) => x.id === btn.dataset.stToggle);
      if (it) it.done = !it.done;
      renderSubtasksEditor();
    }));
    box.querySelectorAll('[data-st-del]').forEach((btn) => btn.addEventListener('click', () => {
      editingSubtasks = editingSubtasks.filter((x) => x.id !== btn.dataset.stDel);
      renderSubtasksEditor();
    }));
  }

  function renderAttachmentsEditor() {
    const grid = document.getElementById('wk-attach-grid');
    if (!grid) return;
    grid.innerHTML = editingAttachments.map((src, i) => `<div class="attach-thumb" data-att-zoom="${i}">
      <img src="${src}" alt="附件${i + 1}" />
      <button type="button" class="attach-del" data-att-del="${i}">${sf('x', 10)}</button>
    </div>`).join('');
    grid.querySelectorAll('[data-att-del]').forEach((btn) => btn.addEventListener('click', (e) => {
      e.stopPropagation();
      editingAttachments.splice(Number(btn.dataset.attDel), 1);
      renderAttachmentsEditor();
    }));
    grid.querySelectorAll('[data-att-zoom]').forEach((el) => el.addEventListener('click', () => {
      const img = document.getElementById('lightbox-img');
      if (img) img.src = editingAttachments[Number(el.dataset.attZoom)];
      document.getElementById('modal-lightbox')?.classList.remove('hidden');
    }));
  }

  function compressImageFile(file) {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (ev) => {
        const img = new Image();
        img.onload = () => {
          const maxSide = 640;
          let { width, height } = img;
          if (width > maxSide || height > maxSide) {
            if (width >= height) { height = Math.round(height * (maxSide / width)); width = maxSide; }
            else { width = Math.round(width * (maxSide / height)); height = maxSide; }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          canvas.getContext('2d').drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', 0.78));
        };
        img.onerror = () => resolve(ev.target.result);
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /* ================= 原生 iOS 毛玻璃右键菜单 ================= */
  function hideCtxMenu() {
    document.getElementById('ios-ctx-menu')?.classList.add('hidden');
  }

  function showCtxMenu(x, y, items) {
    const menu = document.getElementById('ios-ctx-menu');
    if (!menu) return;
    menu.innerHTML = items.map((it, i) => (it === 'sep'
      ? '<div class="dropdown-divider"></div>'
      : `<button type="button" class="dropdown-item ${it.danger ? 'danger-item' : ''}" data-ctx-i="${i}">
          <span class="dropdown-item-icon">${sf(it.icon, 15)}</span>
          <span class="dropdown-item-text">${esc(it.label)}</span>
        </button>`)).join('');
    menu.classList.remove('hidden');
    const r = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - r.width - 10))}px`;
    menu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - r.height - 10))}px`;
    menu.querySelectorAll('[data-ctx-i]').forEach((btn) => btn.addEventListener('click', () => {
      hideCtxMenu();
      items[Number(btn.dataset.ctxI)].action();
    }));
  }

  function showWorkCtxMenu(x, y, workId, effDate) {
    const st = ctx.getState();
    const w = (st.data.works || []).find((it) => it.id === workId);
    if (!w) return;
    const ds = effDate || w.date || ctx.fmtDate(new Date());
    const done = ctx.isWorkDoneOnDate ? ctx.isWorkDoneOnDate(w, ds) : !!w.done;
    showCtxMenu(x, y, [
      { icon: done ? 'rotateCcw' : 'checkCircle', label: done ? '标记为未完成' : '标记已完成', action: () => ctx.toggleWorkDone(workId, ds) },
      { icon: 'flag', label: w.urgent ? '取消重要标红' : '标为重要', action: async () => {
        const prev = !!w.urgent;
        w.urgent = !prev;
        w.updatedAt = Date.now();
        recordOp(`切换重要「${w.title}」`, () => { w.urgent = prev; w.updatedAt = Date.now(); });
        ctx.render();
        await ctx.persist(true);
        toast(w.urgent ? '已标为重要' : '已取消重要', true);
      } },
      'sep',
      { icon: 'arrowRight', label: '顺延到明天', action: async () => {
        const prev = w.date;
        w.date = ctx.fmtDate(ctx.addDays(ctx.parseDate(w.date || ds), 1));
        w.updatedAt = Date.now();
        recordOp(`顺延「${w.title}」至 ${w.date}`, () => { w.date = prev; w.updatedAt = Date.now(); });
        ctx.render();
        await ctx.persist(true);
        toast(`已顺延至 ${w.date}`, true);
      } },
      { icon: 'calendar', label: '推迟一周', action: async () => {
        const prev = w.date;
        w.date = ctx.fmtDate(ctx.addDays(ctx.parseDate(w.date || ds), 7));
        w.updatedAt = Date.now();
        recordOp(`推迟「${w.title}」一周至 ${w.date}`, () => { w.date = prev; w.updatedAt = Date.now(); });
        ctx.render();
        await ctx.persist(true);
        toast(`已推迟至 ${w.date}`, true);
      } },
      { icon: 'sticky', label: '单独云游便签', action: () => spawnStickyNote(w) },
      'sep',
      { icon: 'edit', label: '编辑详情', action: () => ctx.openWorkModal(workId) },
      { icon: 'trash', label: '删除（移入回收站）', danger: true, action: () => ctx.softDeleteWork(workId) },
    ]);
  }

  function showCellCtxMenu(x, y, ds, start = '09:00') {
    showCtxMenu(x, y, [
      { icon: 'plus', label: `在此新建待办（${ds.slice(5)}）`, action: () => ctx.openWorkModal(null, { date: ds, start, end: ctx.fromMin(ctx.toMin(start) + 60) }) },
      'sep',
      { icon: 'flag', label: '标记放假 / 调休补课…', action: () => ctx.openDayModeModal(ds) },
    ]);
  }

  /* ================= 单独云游便签 & 迷你小窗（含番茄钟） ================= */
  function makeDraggable(el, handle) {
    if (!el || !handle) return;
    let sx = 0, sy = 0, ox = 0, oy = 0, dragging = false;
    handle.addEventListener('mousedown', (e) => {
      if (e.target.closest('button, input, select, textarea')) return;
      dragging = true;
      sx = e.clientX;
      sy = e.clientY;
      const r = el.getBoundingClientRect();
      ox = r.left;
      oy = r.top;
      el.style.right = 'auto';
      el.style.bottom = 'auto';
      el.style.left = `${ox}px`;
      el.style.top = `${oy}px`;
      e.preventDefault();
    });
    window.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      el.style.left = `${Math.max(8, Math.min(window.innerWidth - 48, ox + e.clientX - sx))}px`;
      el.style.top = `${Math.max(8, Math.min(window.innerHeight - 40, oy + e.clientY - sy))}px`;
    });
    window.addEventListener('mouseup', () => {
      if (!dragging) return;
      dragging = false;
      if (el.id === 'mini-float-widget') {
        const r = el.getBoundingClientRect();
        el.classList.toggle('edge-docked', r.right > window.innerWidth - 36);
      }
    });
  }

  function spawnStickyNote(work) {
    const el = document.createElement('div');
    el.className = 'sticky-note';
    el.style.left = `${72 + Math.round(Math.random() * 120)}px`;
    el.style.top = `${96 + Math.round(Math.random() * 80)}px`;
    el.innerHTML = `<div class="sticky-hdr"><span>${sf('pin', 12)} 云游便签</span><button type="button" class="icon-btn" style="width:20px;height:20px;">${sf('x', 11)}</button></div>
      <div style="font-size:13px;font-weight:700;line-height:1.35;">${esc(work.title)}</div>
      <div style="font-size:11px;opacity:0.78;">${esc(work.date || '')} ${work.allDay ? '全天' : esc(work.start || '')}</div>
      ${work.note ? `<div style="font-size:11.5px;line-height:1.45;opacity:0.9;">${esc(work.note)}</div>` : ''}`;
    el.querySelector('button').addEventListener('click', () => el.remove());
    makeDraggable(el, el.querySelector('.sticky-hdr'));
    document.body.appendChild(el);
    toast('已钉出单独云游便签');
  }

  function renderMiniWidget() {
    const widget = document.getElementById('mini-float-widget');
    if (!widget || !ctx || widget.classList.contains('hidden')) return;
    const todayStr = ctx.fmtDate(new Date());
    const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
    const courses = ctx.getEffectiveCoursesForDate ? ctx.getEffectiveCoursesForDate(todayStr, 'my').activeList : [];
    const nextCourse = courses.slice().sort((a, b) => ctx.toMin(a.start) - ctx.toMin(b.start)).find((c) => ctx.toMin(c.end) > nowMin);
    const ncEl = document.getElementById('mini-next-class');
    if (ncEl) ncEl.textContent = nextCourse ? `${nextCourse.start} ${nextCourse.title}` : '今日无后续课程';

    const pmEl = document.getElementById('mini-pomo-time');
    if (pmEl) pmEl.textContent = `${String(Math.floor(pomoSeconds / 60)).padStart(2, '0')}:${String(pomoSeconds % 60).padStart(2, '0')}`;
    const toggleBtn = document.getElementById('btn-pomo-toggle');
    if (toggleBtn) toggleBtn.textContent = pomoRunning ? '暂停' : '开始';

    const todoBox = document.getElementById('mini-todo-list');
    if (todoBox) {
      const works = ctx.getVisibleWorksForDate ? ctx.getVisibleWorksForDate(todayStr).slice(0, 5) : [];
      todoBox.innerHTML = works.length
        ? works.map((w) => {
            const done = ctx.isWorkDoneOnDate(w, todayStr);
            return `<div class="mini-todo-row ${done ? 'done' : ''}" data-mini-wk="${esc(w.id)}">
              <span class="rem-radio ${done ? 'done' : ''} ${w.urgent ? 'important' : ''}" style="width:15px;height:15px;margin-top:0;"></span>
              <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(w.title)}</span>
            </div>`;
          }).join('')
        : '<div style="font-size:11.5px;color:var(--text-muted);">今日暂无待办</div>';
      todoBox.querySelectorAll('[data-mini-wk]').forEach((row) => {
        row.addEventListener('click', () => ctx.toggleWorkDone(row.dataset.miniWk, todayStr));
      });
    }
  }

  function toggleMiniWidget(forceOpen) {
    const el = document.getElementById('mini-float-widget');
    if (!el) return;
    const willOpen = forceOpen !== undefined ? !!forceOpen : el.classList.contains('hidden');
    el.classList.toggle('hidden', !willOpen);
    document.getElementById('btn-toggle-mini')?.classList.toggle('active', willOpen);
    if (willOpen) renderMiniWidget();
  }

  /* ================= Spotlight 全局速记浮窗 ================= */
  function parseQuickCapture(raw) {
    const base = ctx.parseNaturalLanguageWork(raw) || {
      date: ctx.fmtDate(new Date()), start: '14:00', end: '15:00', title: String(raw || '').trim(), urgent: false,
    };
    let title = base.title || '';
    const catM = String(raw || '').match(/#(教学|班主任|教研|家校|个人)/);
    const category = catM ? catM[1] : '教学';
    if (catM) title = title.replace(catM[0], '').trim();
    const allDay = /全天|截止/.test(String(raw || ''));
    title = title.replace(/全天/g, '').replace(/\s+/g, ' ').trim() || '新建待办';
    return { ...base, title, category, allDay };
  }

  function openQuickCapture() {
    const bd = document.getElementById('quick-capture-backdrop');
    const inp = document.getElementById('qc-input');
    if (!bd || !inp) return;
    bd.classList.remove('hidden');
    inp.value = '';
    updateQcPreview();
    setTimeout(() => inp.focus(), 40);
  }

  function updateQcPreview() {
    const inp = document.getElementById('qc-input');
    const chips = document.getElementById('qc-chips');
    if (!inp || !chips) return;
    if (!inp.value.trim()) {
      chips.textContent = '支持自然语言日期、时间、全天、#分类、重要';
      return;
    }
    const p = parseQuickCapture(inp.value);
    chips.innerHTML = `<span class="meta-pill">${esc(p.date)}</span>
      <span class="meta-pill">${p.allDay ? '全天' : esc(p.start)}</span>
      <span class="meta-pill">${esc(p.category)}</span>
      ${p.urgent ? '<span class="meta-pill" style="color:var(--apple-red);">重要标红</span>' : ''}`;
  }

  async function submitQuickCapture() {
    const inp = document.getElementById('qc-input');
    if (!inp || !inp.value.trim()) return;
    const p = parseQuickCapture(inp.value);
    const st = ctx.getState();
    const item = {
      id: ctx.uid('w'),
      date: p.date,
      start: p.start,
      end: p.end,
      allDay: p.allDay,
      category: p.category,
      title: p.title,
      note: '由全局速记添加',
      urgent: !!p.urgent,
      repeatNag: !!p.urgent,
      done: false,
      repeat: 'none',
      repeatUntil: '',
      subtasks: [],
      attachments: [],
      updatedAt: Date.now(),
      deleted: false,
    };
    st.data.works.push(item);
    recordOp(`速记添加「${item.title}」`, () => { st.data.works = st.data.works.filter((x) => x.id !== item.id); });
    document.getElementById('quick-capture-backdrop')?.classList.add('hidden');
    ctx.render();
    await ctx.persist(true);
    toast(`已速记：${item.title}`, true);
  }

  /* ================= .ics (RFC 5545) 导入导出 ================= */
  function exportIcs() {
    const st = ctx.getState();
    const works = (st.data.works || []).filter((w) => !w.deleted);
    const rruleMap = {
      daily: 'RRULE:FREQ=DAILY',
      weekly: 'RRULE:FREQ=WEEKLY',
      biweekly: 'RRULE:FREQ=WEEKLY;INTERVAL=2',
      workdays: 'RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR',
      statutoryWorkday: 'RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR',
      monthly: 'RRULE:FREQ=MONTHLY',
      yearly: 'RRULE:FREQ=YEARLY',
    };
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//TeacherLayerCalendar//v2.0//CN', 'CALSCALE:GREGORIAN'];
    works.forEach((w) => {
      const ds = (w.date || ctx.fmtDate(new Date())).replace(/-/g, '');
      const s = (w.start || '09:00').replace(':', '') + '00';
      const e = (w.end || '10:00').replace(':', '') + '00';
      lines.push('BEGIN:VEVENT', `UID:${w.id}@teacher-layer-calendar`);
      if (w.allDay) {
        const nextDs = ctx.fmtDate(ctx.addDays(ctx.parseDate(w.date || ctx.fmtDate(new Date())), 1)).replace(/-/g, '');
        lines.push(`DTSTART;VALUE=DATE:${ds}`, `DTEND;VALUE=DATE:${nextDs}`);
      } else {
        lines.push(`DTSTART:${ds}T${s}`, `DTEND:${ds}T${e}`);
      }
      if (rruleMap[w.repeat]) lines.push(rruleMap[w.repeat]);
      lines.push(`SUMMARY:${String(w.title || '').replace(/\r?\n/g, ' ')}`);
      if (w.note) lines.push(`DESCRIPTION:${String(w.note).replace(/\r?\n/g, '\\n')}`);
      lines.push('END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `教师双图层日历-${ctx.fmtDate(new Date())}.ics`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(`已导出 ${works.length} 条待办至 .ics 标准日历`);
  }

  async function importIcsFile(file) {
    if (!file) return;
    const raw = await file.text();
    const blocks = raw.split(/BEGIN:VEVENT/i).slice(1);
    const st = ctx.getState();
    const addedIds = [];
    blocks.forEach((b) => {
      const sum = (b.match(/SUMMARY(?:;[^:]*)?:(.*)/i) || [])[1]?.trim();
      const dtM = b.match(/DTSTART(?:;[^:]*)?:(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2}))?/i);
      const endM = b.match(/DTEND(?:;[^:]*)?:(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2}))?/i);
      if (!sum || !dtM) return;
      const date = `${dtM[1]}-${dtM[2]}-${dtM[3]}`;
      const allDay = !dtM[4];
      const start = allDay ? '09:00' : `${dtM[4]}:${dtM[5]}`;
      const end = (endM && endM[4]) ? `${endM[4]}:${endM[5]}` : ctx.fromMin(ctx.toMin(start) + 60);
      const desc = ((b.match(/DESCRIPTION(?:;[^:]*)?:(.*)/i) || [])[1] || '').replace(/\\n/g, '\n').trim();
      let repeat = 'none';
      if (/FREQ=DAILY/i.test(b)) repeat = 'daily';
      else if (/FREQ=WEEKLY.*INTERVAL=2/i.test(b)) repeat = 'biweekly';
      else if (/FREQ=WEEKLY/i.test(b)) repeat = 'weekly';
      else if (/FREQ=MONTHLY/i.test(b)) repeat = 'monthly';
      else if (/FREQ=YEARLY/i.test(b)) repeat = 'yearly';
      const id = ctx.uid('w');
      addedIds.push(id);
      st.data.works.push({
        id, date, start, end, allDay, category: '教学', title: sum, note: desc || '由 .ics 文件导入',
        urgent: false, repeatNag: false, done: false, repeat, repeatUntil: '',
        subtasks: [], attachments: [], updatedAt: Date.now(), deleted: false,
      });
    });
    if (addedIds.length) {
      recordOp(`导入 .ics 日程 ${addedIds.length} 条`, () => {
        const set = new Set(addedIds);
        st.data.works = st.data.works.filter((x) => !set.has(x.id));
      });
      ctx.render();
      await ctx.persist(true);
      toast(`成功导入 ${addedIds.length} 条 .ics 日程`, true);
    } else {
      toast('未检测到有效的 VEVENT 日程记录');
    }
  }

  /* ================= 可视化周报图表（SVG 环形图与柱图） ================= */
  function renderReportVisuals() {
    const host = document.getElementById('wr-visual-charts');
    if (!host || !ctx) return;
    const st = ctx.getState();
    const todayStr = ctx.fmtDate(new Date());
    const works = (st.data.works || []).filter((w) => !w.deleted);
    const done = works.filter((w) => ctx.isWorkDoneOnDate(w, w.date || todayStr)).length;
    const overdue = works.filter((w) => !ctx.isWorkDoneOnDate(w, w.date || todayStr) && (w.date || todayStr) < todayStr).length;
    const courses = (st.data.timetable?.courses || []).filter((c) => !c.deleted);
    const total = works.length;
    const rate = total ? Math.round((done / total) * 100) : 0;
    const r = 42, circ = 2 * Math.PI * r, dash = circ * (rate / 100);

    const cats = Object.keys(CAT_COLORS);
    const catHtml = cats.map((cat) => {
      const cnt = works.filter((w) => (w.category || '教学') === cat).length;
      const pct = Math.round((cnt / Math.max(1, total)) * 100);
      return `<div class="bar-row"><span style="width:44px;">${cat}</span><div class="bar-track"><div class="bar-fill" style="width:${pct}%;background:${CAT_COLORS[cat]};"></div></div><span style="width:24px;text-align:right;font-weight:600;">${cnt}</span></div>`;
    }).join('');

    const dayCounts = [1, 2, 3, 4, 5].map((wd) => ({
      label: ['','周一','周二','周三','周四','周五'][wd],
      cnt: courses.filter((c) => c.weekday === wd).length,
    }));
    const maxDay = Math.max(1, ...dayCounts.map((x) => x.cnt));
    const dayHtml = dayCounts.map((d) => `<div class="bar-row"><span style="width:36px;">${d.label}</span><div class="bar-track"><div class="bar-fill" style="width:${Math.round((d.cnt / maxDay) * 100)}%;"></div></div><span style="width:24px;text-align:right;font-weight:600;">${d.cnt}</span></div>`).join('');

    host.innerHTML = `
      <div class="report-kpis">
        <div class="kpi-card"><span class="kpi-val" style="color:var(--apple-blue);">${courses.length}</span><span class="kpi-lbl">周固定课时</span></div>
        <div class="kpi-card"><span class="kpi-val" style="color:var(--apple-green);">${done}/${total}</span><span class="kpi-lbl">待办完成率</span></div>
        <div class="kpi-card"><span class="kpi-val" style="color:var(--apple-red);">${overdue}</span><span class="kpi-lbl">已逾期项</span></div>
        <div class="kpi-card"><span class="kpi-val" style="color:var(--apple-indigo);">${works.filter((w) => w.urgent && !w.done).length}</span><span class="kpi-lbl">重要未完</span></div>
      </div>
      <div class="chart-grid">
        <div class="chart-card" style="align-items:center;justify-content:center;">
          <svg width="118" height="118" viewBox="0 0 110 110">
            <circle cx="55" cy="55" r="${r}" fill="none" stroke="var(--border-soft)" stroke-width="10"/>
            <circle cx="55" cy="55" r="${r}" fill="none" stroke="var(--apple-green)" stroke-width="10"
              stroke-dasharray="${dash} ${circ}" stroke-linecap="round" transform="rotate(-90 55 55)"/>
            <text x="55" y="53" text-anchor="middle" font-size="20" font-weight="700" fill="var(--text-main)">${rate}%</text>
            <text x="55" y="70" text-anchor="middle" font-size="10" fill="var(--text-muted)">待办完成</text>
          </svg>
        </div>
        <div class="chart-card">
          <div style="font-size:11.5px;font-weight:700;color:var(--text-sub);">待办分类占比</div>
          ${catHtml}
          <div style="font-size:11.5px;font-weight:700;color:var(--text-sub);margin-top:4px;">每日课时分布</div>
          ${dayHtml}
        </div>
      </div>`;
  }

  /* ================= 4 位隐私密码锁屏 ================= */
  function getActivePin() {
    const p = ctx?.getState()?.config?.ui?.privacyPin;
    return (p && /^\d{4}$/.test(p)) ? p : '1234';
  }
  function updatePinDots() {
    document.querySelectorAll('#pin-dots .pin-dot').forEach((d, i) => {
      d.classList.remove('err');
      d.classList.toggle('filled', i < pinInput.length);
    });
  }
  function openPinOverlay() {
    pinInput = '';
    const custom = /^\d{4}$/.test(ctx?.getState()?.config?.ui?.privacyPin || '');
    const hint = document.getElementById('pin-hint-text');
    if (hint) hint.textContent = custom ? '请输入 4 位隐私密码解锁' : '请输入 4 位密码解锁（默认 1234）';
    updatePinDots();
    document.getElementById('privacy-lock-overlay')?.classList.remove('hidden');
  }

  /* ================= 快照与局域网配对码 ================= */
  async function refreshSyncExtras() {
    const st = ctx?.getState();
    const etagEl = document.getElementById('dav-etag-badge');
    if (etagEl) etagEl.textContent = st?.lastEtagSummary ? `ETag 校验：${st.lastEtagSummary}` : 'ETag 冲突保护已启用（首次同步后显示校验摘要）';

    const pairEl = document.getElementById('lan-pair-code');
    if (pairEl && window.SyncBridge?.getLanInfo) {
      const info = await window.SyncBridge.getLanInfo();
      pairEl.textContent = info?.pairCode || '------';
    }
    const snapBox = document.getElementById('snapshot-list');
    if (snapBox && window.SyncBridge?.listSnapshots) {
      const list = await window.SyncBridge.listSnapshots();
      if (!list.length) {
        snapBox.innerHTML = '<div class="empty-tip" style="padding:12px;">暂无本地快照（桌面端每日与同步前会自动创建）</div>';
        return;
      }
      snapBox.innerHTML = list.slice(0, 12).map((s) => {
        const dt = new Date(s.createdAt);
        const t = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')} ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
        return `<div class="mgr-row" style="padding:6px 10px;">
          <div>
            <div style="font-size:12px;font-weight:600;">${t} · ${esc(s.note)}</div>
            <div style="font-size:10.5px;color:var(--text-muted);">${s.coursesCount} 节课 · ${s.worksCount} 条待办</div>
          </div>
          <button type="button" class="btn" data-snap-restore="${esc(s.id)}" style="padding:2px 8px;font-size:11px;">回滚</button>
        </div>`;
      }).join('');
      snapBox.querySelectorAll('[data-snap-restore]').forEach((b) => b.addEventListener('click', async () => {
        const res = await window.SyncBridge.restoreSnapshot(b.dataset.snapRestore);
        if (res && res.ok && res.state) {
          ctx.setState(res.state);
          ctx.render();
          refreshSyncExtras();
          toast('已从本地快照无损回滚');
        } else {
          toast(res?.message || '回滚失败');
        }
      }));
    }
  }

  /* ================= 节假日在线同步 ================= */
  async function syncHolidaysOnline() {
    const statusEl = document.getElementById('holiday-sync-status');
    if (statusEl) statusEl.textContent = '正在校验最新中国大陆法定节假日表…';
    try {
      const year = new Date().getFullYear();
      const resp = await fetch(`https://timor.tech/api/holiday/year/${year}`, { method: 'GET' });
      if (resp.ok) {
        const data = await resp.json();
        const st = ctx.getState();
        if (!st.data.customStatutory) st.data.customStatutory = {};
        if (data && data.holiday && typeof data.holiday === 'object') {
          let cnt = 0;
          Object.values(data.holiday).forEach((h) => {
            if (!h || !h.date) return;
            st.data.customStatutory[h.date] = { type: h.holiday ? 'rest' : 'work', name: h.name || (h.holiday ? '休' : '补班') };
            cnt++;
          });
          await ctx.persist(false);
          ctx.render();
          if (statusEl) statusEl.textContent = `已在线同步 ${year} 年节假日（${cnt} 条记录）`;
          toast(`节假日已更新（${cnt} 条）`);
          return;
        }
      }
      throw new Error('在线接口暂不可达');
    } catch {
      if (statusEl) statusEl.textContent = '当前使用内置 2025–2027 年权威节假日与调休数据（离线可用）';
      toast('已校验内置 2025–2027 年节假日表');
    }
  }

  /* ================= 开机逾期补报 & 外部 Webhook 推送 ================= */
  function checkStartupOverdueSummary() {
    if (startupOverdueShown || !ctx) return;
    startupOverdueShown = true;
    const st = ctx.getState();
    if (st?.config?.ui?.reminderEnabled === false) return;
    const todayStr = ctx.fmtDate(new Date());
    const overdue = (st.data.works || []).filter((w) => !w.deleted && (w.repeat || 'none') === 'none' && !w.done && w.date && w.date < todayStr);
    if (!overdue.length) return;
    const first = overdue.sort((a, b) => a.date.localeCompare(b.date))[0];
    if (typeof ctx.showReminderCard === 'function') {
      ctx.showReminderCard({
        title: `逾期补报（${overdue.length} 项未完成）`,
        body: `最早：<strong>${esc(first.title)}</strong><br/>原定：${first.date} ${first.allDay ? '全天' : first.start}`,
        urgent: true,
        workId: first.id,
        workDate: first.date,
      });
    }
  }

  async function dispatchWebhook(title, body) {
    const ui = ctx?.getState()?.config?.ui;
    if (!ui || !ui.webhookUrl || !window.SyncBridge?.sendWebhook) return;
    try {
      await window.SyncBridge.sendWebhook({ type: ui.webhookType || 'bark', url: ui.webhookUrl, title, body });
    } catch {}
  }

  /* ================= 初始化绑定 ================= */
  function bindEvents() {
    document.getElementById('btn-quick-capture')?.addEventListener('click', openQuickCapture);
    document.getElementById('btn-open-history')?.addEventListener('click', () => {
      renderHistoryModal();
      document.getElementById('modal-history')?.classList.remove('hidden');
      syncSegments(document.getElementById('modal-history'));
    });
    document.getElementById('btn-toggle-mini')?.addEventListener('click', () => toggleMiniWidget());
    document.getElementById('btn-mini-close')?.addEventListener('click', () => toggleMiniWidget(false));
    document.getElementById('btn-mini-dock-edge')?.addEventListener('click', () => document.getElementById('mini-float-widget')?.classList.toggle('edge-docked'));
    makeDraggable(document.getElementById('mini-float-widget'), document.getElementById('mini-drag-handle'));

    // 番茄钟
    document.getElementById('btn-pomo-toggle')?.addEventListener('click', () => {
      pomoRunning = !pomoRunning;
      if (pomoRunning) {
        pomoTimer = setInterval(() => {
          if (pomoSeconds > 0) {
            pomoSeconds--;
          } else {
            pomoRunning = false;
            clearInterval(pomoTimer);
            pomoSeconds = 1500;
            if (ctx?.playSound) ctx.playSound('chime');
            toast('专注番茄钟完成，休息一下吧');
          }
          renderMiniWidget();
        }, 1000);
      } else {
        clearInterval(pomoTimer);
      }
      renderMiniWidget();
    });
    document.getElementById('btn-pomo-reset')?.addEventListener('click', () => {
      pomoRunning = false;
      clearInterval(pomoTimer);
      pomoSeconds = 1500;
      renderMiniWidget();
    });

    // History tabs & actions
    document.querySelectorAll('[data-history-tab]').forEach((b) => b.addEventListener('click', () => {
      historyTab = b.dataset.historyTab;
      renderHistoryModal();
    }));
    document.getElementById('btn-history-undo')?.addEventListener('click', performUndo);
    document.getElementById('btn-history-empty-trash')?.addEventListener('click', async () => {
      const st = ctx.getState();
      st.data.works = (st.data.works || []).filter((w) => !w.deleted);
      renderHistoryModal();
      await ctx.persist(true);
      toast('已清空回收站');
    });

    // Subtask & attachment inside #modal-work
    document.getElementById('btn-wk-subtask-add')?.addEventListener('click', () => {
      const inp = document.getElementById('wk-subtask-input');
      const v = inp?.value.trim();
      if (!v) return;
      editingSubtasks.push({ id: ctx.uid('st'), text: v, done: false });
      inp.value = '';
      renderSubtasksEditor();
    });
    document.getElementById('wk-subtask-input')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); document.getElementById('btn-wk-subtask-add')?.click(); }
    });
    document.getElementById('btn-wk-attach')?.addEventListener('click', () => document.getElementById('wk-attach-file')?.click());
    document.getElementById('wk-attach-file')?.addEventListener('change', async (e) => {
      for (const file of Array.from(e.target.files || [])) {
        const dataUrl = await compressImageFile(file);
        editingAttachments.push(dataUrl);
      }
      renderAttachmentsEditor();
      e.target.value = '';
    });
    document.getElementById('wk-note')?.addEventListener('paste', async (e) => {
      const items = Array.from(e.clipboardData?.items || []);
      const imgItem = items.find((i) => i.type && i.type.startsWith('image/'));
      if (!imgItem) return;
      const file = imgItem.getAsFile();
      if (!file) return;
      const dataUrl = await compressImageFile(file);
      editingAttachments.push(dataUrl);
      renderAttachmentsEditor();
      toast('已粘贴并压缩截图附件');
    });
    document.getElementById('btn-wk-float')?.addEventListener('click', () => {
      const title = document.getElementById('wk-title')?.value.trim();
      if (!title) return;
      spawnStickyNote({
        title,
        date: document.getElementById('wk-date')?.value || ctx.fmtDate(new Date()),
        start: document.getElementById('wk-start')?.value || '',
        allDay: !!document.getElementById('wk-allday')?.checked,
        note: document.getElementById('wk-note')?.value || '',
      });
    });

    // Quick capture events
    document.getElementById('qc-input')?.addEventListener('input', updateQcPreview);
    document.getElementById('qc-submit')?.addEventListener('click', submitQuickCapture);
    document.getElementById('qc-input')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') submitQuickCapture();
      if (e.key === 'Escape') document.getElementById('quick-capture-backdrop')?.classList.add('hidden');
    });
    document.getElementById('quick-capture-backdrop')?.addEventListener('click', (e) => {
      if (e.target.id === 'quick-capture-backdrop') e.target.classList.add('hidden');
    });

    // .ics import input
    document.getElementById('ics-file-input')?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (f) await importIcsFile(f);
      e.target.value = '';
    });

    // PIN pad
    document.getElementById('pin-pad')?.addEventListener('click', (e) => {
      const key = e.target.closest('.pin-key');
      if (!key) return;
      if (key.dataset.action === 'cancel') pinInput = '';
      else if (key.dataset.action === 'back') pinInput = pinInput.slice(0, -1);
      else if (key.dataset.digit && pinInput.length < 4) pinInput += key.dataset.digit;
      updatePinDots();
      if (pinInput.length === 4) {
        if (pinInput === getActivePin()) {
          setTimeout(() => {
            document.getElementById('privacy-lock-overlay')?.classList.add('hidden');
            pinInput = '';
            updatePinDots();
          }, 120);
        } else {
          document.querySelectorAll('#pin-dots .pin-dot').forEach((d) => d.classList.add('err'));
          const hint = document.getElementById('pin-hint-text');
          if (hint) hint.textContent = '密码错误，请重试';
          setTimeout(() => { pinInput = ''; updatePinDots(); }, 420);
        }
      }
    });

    // Sync extras buttons
    document.getElementById('btn-refresh-lan-code')?.addEventListener('click', async () => {
      const res = await window.SyncBridge.refreshLanCode();
      const el = document.getElementById('lan-pair-code');
      if (el && res?.pairCode) el.textContent = res.pairCode;
      toast('已刷新 6 位局域网配对码');
    });
    document.getElementById('btn-snap-create')?.addEventListener('click', async () => {
      await window.SyncBridge.createSnapshot('手动备份快照');
      await refreshSyncExtras();
      toast('已创建本地备份快照');
    });

    // Pass-through exit
    document.getElementById('btn-exit-passthrough')?.addEventListener('click', async () => {
      await window.SyncBridge.setPassThrough(false);
    });

    // Holiday sync & Webhook test
    document.getElementById('btn-sync-holidays')?.addEventListener('click', syncHolidaysOnline);
    document.getElementById('btn-test-webhook')?.addEventListener('click', async () => {
      const type = document.getElementById('set-webhook-type')?.value || 'bark';
      const url = document.getElementById('set-webhook-url')?.value.trim() || '';
      if (!url) { toast('请先填入 Webhook 推送地址'); return; }
      const st = ctx.getState();
      st.config.ui.webhookType = type;
      st.config.ui.webhookUrl = url;
      await ctx.persist(false);
      const res = await window.SyncBridge.sendWebhook({ type, url, title: '教师双图层日历测试提醒', body: 'Webhook 外部推送连接正常。' });
      toast(res?.message || '已发送测试推送');
    });

    // Dismiss context menu on global click
    document.addEventListener('click', (e) => {
      if (!e.target.closest('#ios-ctx-menu')) hideCtxMenu();
    });
    document.addEventListener('keydown', (e) => {
      const tag = document.activeElement?.tagName;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !['INPUT', 'TEXTAREA'].includes(tag)) {
        e.preventDefault();
        performUndo();
      } else if (e.ctrlKey && e.altKey && e.key.toLowerCase() === 'q') {
        e.preventDefault();
        openQuickCapture();
      } else if (e.key === 'Escape') {
        hideCtxMenu();
        document.getElementById('quick-capture-backdrop')?.classList.add('hidden');
      }
    });
    window.addEventListener('resize', () => syncSegments());
  }

  function init(context) {
    ctx = context;
    bindEvents();
    if (window.SFIcons) window.SFIcons.hydrate(document);
    requestAnimationFrame(() => syncSegments());
  }

  window.TLCv2 = {
    CAT_COLORS,
    init,
    toast,
    recordOp,
    performUndo,
    syncSegment,
    syncSegments,
    renderHistoryModal,
    setWorkExtras,
    getWorkExtras,
    showCtxMenu,
    showWorkCtxMenu,
    showCellCtxMenu,
    hideCtxMenu,
    spawnStickyNote,
    renderMiniWidget,
    toggleMiniWidget,
    openQuickCapture,
    exportIcs,
    importIcsFile,
    renderReportVisuals,
    openPinOverlay,
    refreshSyncExtras,
    syncHolidaysOnline,
    checkStartupOverdueSummary,
    dispatchWebhook,
  };
})();
