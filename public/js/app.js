const STORAGE_KEY = 'todo_tasks';

const state = {
  tasks: [],
  filter: 'all',
  sortBy: 'plannedDate',
  sortDir: 'asc',
  editingId: null
};

const $ = s => document.querySelector(s);
const $$ = s => document.querySelectorAll(s);

// DataStore - localStorage CRUD
const DataStore = {
  _read() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
    } catch {
      return [];
    }
  },

  _write(tasks) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
    } catch (e) {
      console.warn('localStorage write failed:', e);
    }
  },

  _genId() {
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  },

  computeStatus(task) {
    if (task.completedAt) return 'completed';
    if (task.plannedDate && new Date(task.plannedDate) < new Date()) return 'overdue';
    return 'pending';
  },

  getAll({ status, sort = 'plannedDate', dir = 'asc' } = {}) {
    let tasks = this._read().map(t => ({ ...t, status: this.computeStatus(t) }));
    if (status && status !== 'all') tasks = tasks.filter(t => t.status === status);
    const p = { high: 0, medium: 1, low: 2 };
    const cmp = dir === 'asc' ? 1 : -1;
    switch (sort) {
      case 'plannedDate':
        tasks.sort((a, b) => {
          const va = a.plannedDate ? new Date(a.plannedDate).getTime() : (dir === 'asc' ? Infinity : -Infinity);
          const vb = b.plannedDate ? new Date(b.plannedDate).getTime() : (dir === 'asc' ? Infinity : -Infinity);
          return (va - vb) * cmp;
        });
        break;
      case 'createdAt':
        tasks.sort((a, b) => (new Date(a.createdAt) - new Date(b.createdAt)) * cmp);
        break;
      case 'priority':
        tasks.sort((a, b) => ((p[a.priority] || 1) - (p[b.priority] || 1)) * cmp);
        break;
    }
    return tasks;
  },

  getById(id) {
    return this._read().find(t => t.id === id) || null;
  },

  create(data) {
    const tasks = this._read();
    const task = {
      id: this._genId(),
      title: data.title.trim(),
      description: data.description || '',
      priority: data.priority || 'medium',
      plannedDate: data.plannedDate || null,
      completedAt: null,
      createdAt: new Date().toISOString()
    };
    tasks.push(task);
    this._write(tasks);
    return { ...task, status: this.computeStatus(task) };
  },

  update(id, data) {
    const tasks = this._read();
    const idx = tasks.findIndex(t => t.id === id);
    if (idx === -1) return null;
    if (data.title !== undefined) tasks[idx].title = data.title.trim();
    if (data.description !== undefined) tasks[idx].description = data.description;
    if (data.priority !== undefined) tasks[idx].priority = data.priority;
    if (data.plannedDate !== undefined) tasks[idx].plannedDate = data.plannedDate;
    this._write(tasks);
    return { ...tasks[idx], status: this.computeStatus(tasks[idx]) };
  },

  complete(id) {
    const tasks = this._read();
    const idx = tasks.findIndex(t => t.id === id);
    if (idx === -1) return null;
    tasks[idx].completedAt = new Date().toISOString();
    this._write(tasks);
    return { ...tasks[idx], status: this.computeStatus(tasks[idx]) };
  },

  uncomplete(id) {
    const tasks = this._read();
    const idx = tasks.findIndex(t => t.id === id);
    if (idx === -1) return null;
    tasks[idx].completedAt = null;
    this._write(tasks);
    return { ...tasks[idx], status: this.computeStatus(tasks[idx]) };
  },

  delete(id) {
    let tasks = this._read();
    const idx = tasks.findIndex(t => t.id === id);
    if (idx === -1) return;
    tasks.splice(idx, 1);
    this._write(tasks);
  },

  getStats() {
    const tasks = this._read().map(t => ({ ...t, status: this.computeStatus(t) }));
    const total = tasks.length;
    const completed = tasks.filter(t => t.status === 'completed').length;
    const pending = tasks.filter(t => t.status === 'pending').length;
    const overdue = tasks.filter(t => t.status === 'overdue').length;
    const completedOnTime = tasks.filter(t =>
      t.completedAt && t.plannedDate && new Date(t.completedAt) <= new Date(t.plannedDate)
    ).length;
    return { total, completed, pending, overdue, onTimeRate: completed > 0 ? Math.round(completedOnTime / completed * 100) : 0 };
  }
};

// Data operations
function loadTasks() {
  state.tasks = DataStore.getAll({ status: state.filter, sort: state.sortBy, dir: state.sortDir });
  render();
}

function loadStats() {
  const stats = DataStore.getStats();
  $('#stat-total').textContent = stats.total;
  $('#stat-completed').textContent = stats.completed;
  $('#stat-pending').textContent = stats.pending;
  $('#stat-overdue').textContent = stats.overdue;
}

function createTask(data) {
  DataStore.create(data);
  loadTasks();
  loadStats();
}

function updateTask(id, data) {
  DataStore.update(id, data);
  loadTasks();
  loadStats();
}

function completeTask(id) {
  DataStore.complete(id);
  loadTasks();
  loadStats();
}

function uncompleteTask(id) {
  DataStore.uncomplete(id);
  loadTasks();
  loadStats();
}

function deleteTask(id) {
  if (!confirm('确定要删除这个任务吗？')) return;
  DataStore.delete(id);
  loadTasks();
  loadStats();
}

// Render
function render() {
  const list = $('#task-list');
  const tasks = state.tasks;
  const groupByDate = state.sortBy === 'plannedDate';

  if (tasks.length === 0) {
    list.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">📋</div>
        <div class="empty-state-text">还没有任务，点击下方按钮创建</div>
      </div>`;
    return;
  }

  // Group by date label if sorting by plannedDate
  const renderTask = task => {
    const isOverdue = task.status === 'overdue';
    const isCompleted = task.status === 'completed';
    const timeStr = task.plannedDate ? formatTime(task.plannedDate) : '';
    const completedStr = task.completedAt ? `完成于 ${formatTime(task.completedAt)}` : '';
    const label = groupByDate ? getDateLabel(task.plannedDate) : '';

    return `
      <div class="task-card priority-${task.priority} ${isCompleted ? 'completed' : ''}">
        <div class="task-header">
          <div class="task-title">${esc(task.title)}</div>
          <span class="task-priority-badge badge-${task.priority}">${priorityLabel(task.priority)}</span>
        </div>
        ${task.description ? `<div class="task-desc">${esc(task.description)}</div>` : ''}
        <div class="task-meta">
          <div class="task-time">
            ${timeStr ? `📅 ${timeStr}` : ''}
            ${isOverdue ? '<span class="overdue-tag">已逾期</span>' : ''}
            ${completedStr ? `<br>✅ ${completedStr}` : ''}
          </div>
          <div class="task-actions">
            ${isCompleted
              ? `<button class="task-btn btn-undo" onclick="uncompleteTask('${task.id}')">↩</button>`
              : `<button class="task-btn btn-done" onclick="completeTask('${task.id}')">✓</button>`
            }
            <button class="task-btn btn-edit" onclick="editTask('${task.id}')">✎</button>
            <button class="task-btn btn-delete" onclick="deleteTask('${task.id}')">✕</button>
          </div>
        </div>
      </div>`;
  };

  if (groupByDate) {
    // Group by date label
    const groups = {};
    tasks.forEach(task => {
      const label = getDateLabel(task.plannedDate);
      if (!groups[label]) groups[label] = [];
      groups[label].push(task);
    });
    list.innerHTML = Object.entries(groups).map(([label, items]) =>
      `<div class="date-group-header">${label}</div>` +
      items.map(renderTask).join('')
    ).join('');
  } else {
    list.innerHTML = tasks.map(renderTask).join('');
  }
}

function isoToLocalInput(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const h = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day}T${h}:${min}`;
}

function formatTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function getDateLabel(iso) {
  if (!iso) return '无期限';
  const d = new Date(iso);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diffDays = Math.round((target - today) / 86400000);
  const weekdays = ['日', '一', '二', '三', '四', '五', '六'];

  if (diffDays < 0) return `已逾期 ${Math.abs(diffDays)}天`;
  if (diffDays === 0) return '今天';
  if (diffDays === 1) return '明天';
  if (diffDays === 2) return '后天';
  if (diffDays < 7) return `本周${weekdays[target.getDay()]}`;
  if (diffDays < 14) return '下周';
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

function pad(n) { return String(n).padStart(2, '0'); }

function priorityLabel(p) {
  return { high: '高优先级', medium: '中优先级', low: '低优先级' }[p] || p;
}

function esc(s) {
  const div = document.createElement('div');
  div.textContent = s;
  return div.innerHTML;
}

// Form
function showForm(task) {
  state.editingId = task?.id || null;
  $('#form-overlay').classList.add('show');
  $('#form-title').textContent = task ? '编辑任务' : '新建任务';

  if (task) {
    $('#task-title').value = task.title;
    $('#task-desc').value = task.description || '';
    $('#task-date').value = task.plannedDate ? isoToLocalInput(task.plannedDate) : '';
    setPriority(task.priority || 'medium');
  } else {
    $('#task-title').value = '';
    $('#task-desc').value = '';
    $('#task-date').value = '';
    setPriority('medium');
  }

  setTimeout(() => $('#task-title').focus(), 100);
}

function hideForm() {
  $('#form-overlay').classList.remove('show');
  state.editingId = null;
}

function setPriority(p) {
  $$('.priority-option').forEach(el => {
    el.className = 'priority-option' + (el.dataset.value === p ? ` active-priority-${p}` : '');
  });
  state._priority = p;
}

function handleSubmit(e) {
  e.preventDefault();
  const title = $('#task-title').value.trim();
  if (!title) { alert('请输入任务标题'); return; }

  const data = {
    title,
    description: $('#task-desc').value.trim(),
    priority: state._priority || 'medium',
    plannedDate: $('#task-date').value ? new Date($('#task-date').value).toISOString() : null
  };

  if (state.editingId) {
    updateTask(state.editingId, data);
  } else {
    createTask(data);
  }
  hideForm();
}

function editTask(id) {
  const task = state.tasks.find(t => t.id === id);
  if (task) showForm(task);
}

// Sort
function setSort(by) {
  if (state.sortBy === by) {
    toggleSortDir();
    return;
  }
  state.sortBy = by;
  $$('.sort-btn').forEach(el => el.classList.toggle('active', el.dataset.sort === by));
  // PlannedDate asc by default, others desc
  state.sortDir = (by === 'plannedDate') ? 'asc' : 'desc';
  updateSortDirBtn();
  loadTasks();
}

function toggleSortDir() {
  state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
  updateSortDirBtn();
  loadTasks();
}

function updateSortDirBtn() {
  const btn = $('#sort-direction');
  btn.textContent = state.sortDir === 'asc' ? '↑' : '↓';
  btn.classList.toggle('active', state.sortDir === 'desc');
}

// Filter
function setFilter(filter) {
  state.filter = filter;
  $$('.filter-btn').forEach(el => el.classList.toggle('active', el.dataset.filter === filter));
  loadTasks();
}

// Init
function init() {
  // Register service worker
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/service-worker.js').catch(() => {});
  }

  // Header date
  const now = new Date();
  const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
  $('#header-date').textContent = `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日 星期${weekdays[now.getDay()]}`;

  // Init sort UI
  setSort('plannedDate');

  // Load data
  loadTasks();
  loadStats();

  // Poll for overdue updates
  setInterval(() => { loadTasks(); loadStats(); }, 60000);

  // Cross-tab sync
  window.addEventListener('storage', e => {
    if (e.key === STORAGE_KEY) { loadTasks(); loadStats(); }
  });
}

document.addEventListener('DOMContentLoaded', init);
