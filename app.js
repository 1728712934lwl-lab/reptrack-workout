const STORAGE_KEY = 'reptrack-pwa-data-v1';
const BACKUP_STORAGE_KEY = 'reptrack-pwa-data-backup-v1';
const LEGACY_STORAGE_KEYS = ['reptrack-pwa-data', 'reptrack-pwa-data-v0'];
const calendar = new Date();
const weekdayNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const shortWeekday = ['日', '一', '二', '三', '四', '五', '六'];
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const clone = value => JSON.parse(JSON.stringify(value));
const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
const pad = value => String(value).padStart(2, '0');
const dateKey = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const monthKey = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
const fromDateKey = key => { const [year, month, day] = key.split('-').map(Number); return new Date(year, month - 1, day); };
const monthDate = key => { const [year, month] = key.split('-').map(Number); return new Date(year, month - 1, 1); };
const formatDate = key => { const date = fromDateKey(key); return `${date.getMonth() + 1}月${date.getDate()}日`; };
const formatMonth = key => { const date = monthDate(key); return `${date.getFullYear()}年${date.getMonth() + 1}月`; };
const formatNumber = value => Number(value || 0).toLocaleString('zh-CN', { maximumFractionDigits: 1 });
function formatDuration(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours) return `${hours}小时${minutes ? `${minutes}分` : ''}`;
  if (minutes) return `${minutes}分${secs ? `${secs}秒` : ''}`;
  return `${secs}秒`;
}
const normalizeWeight = value => Math.min(200, Math.max(0, Math.round((Number(value) || 0) / 2.5) * 2.5));
const selectOptions = (start, end, step, selected, label = value => value) => {
  const current = Number(selected);
  return Array.from({ length: Math.floor((end - start) / step) + 1 }, (_, index) => start + index * step)
    .map(value => `<option value="${value}" ${value === current ? 'selected' : ''}>${label(value)}</option>`).join('');
};
const wheelSelect = (name, selected, options, label) => `<select class="input wheel-select" name="${name}" aria-label="${label}">${options}</select>`;
const escapeHtml = value => String(value ?? '').replace(/[&<>'"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[char]));

const todayKey = dateKey(new Date());
const starterPlans = [
  { weekday: new Date().getDay(), name: '杠铃卧推', targetSets: 4, targetReps: 8, defaultWeight: 40, superset: 'A', order: 0 },
  { weekday: new Date().getDay(), name: '坐姿划船', targetSets: 3, targetReps: 10, defaultWeight: 35, superset: 'A', order: 1 },
  { weekday: 3, name: '杠铃深蹲', targetSets: 4, targetReps: 8, defaultWeight: 50, superset: '', order: 0 },
  { weekday: 5, name: '哑铃肩推', targetSets: 3, targetReps: 10, defaultWeight: 15, superset: '', order: 0 }
].map(plan => ({ ...plan, id: uid() }));

function normalizeStoredData(saved) {
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return null;
  const plans = Array.isArray(saved.plans) ? saved.plans : [];
  const sessions = Array.isArray(saved.sessions) ? saved.sessions : [];
  const notes = saved.notes && typeof saved.notes === 'object' && !Array.isArray(saved.notes) ? saved.notes : {};
  const dailyPlans = saved.dailyPlans && typeof saved.dailyPlans === 'object' && !Array.isArray(saved.dailyPlans) ? saved.dailyPlans : {};
  plans.forEach(plan => { if (plan.superset === undefined) plan.superset = ''; });
  return { ...saved, plans, sessions, notes, dailyPlans };
}
function readStoredData(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? normalizeStoredData(JSON.parse(raw)) : null;
  } catch (_) { return null; }
}
function loadData() {
  const saved = [STORAGE_KEY, BACKUP_STORAGE_KEY, ...LEGACY_STORAGE_KEYS].map(readStoredData).find(Boolean);
  if (saved) {
    try {
      const serialized = JSON.stringify(saved);
      localStorage.setItem(STORAGE_KEY, serialized);
      localStorage.setItem(BACKUP_STORAGE_KEY, serialized);
    } catch (_) { /* keep the in-memory copy when storage is restricted */ }
    return saved;
  }
  const fresh = { plans: starterPlans, sessions: [], notes: {}, dailyPlans: {} };
  try {
    const serialized = JSON.stringify(fresh);
    localStorage.setItem(STORAGE_KEY, serialized);
    localStorage.setItem(BACKUP_STORAGE_KEY, serialized);
  } catch (_) { /* keep the in-memory copy when storage is restricted */ }
  return fresh;
}

const data = loadData();
const state = { tab: 'today', selectedDate: todayKey, selectedDay: new Date().getDay(), reviewMonth: monthKey(new Date()) };
const ui = { modal: null, timer: null };
let timerInterval = null;

function clearTimerInterval() {
  if (timerInterval) window.clearInterval(timerInterval);
  timerInterval = null;
}
function syncTimerDisplay() {
  clearTimerInterval();
  const node = $('[data-timer-display]');
  if (!ui.timer || !node) return;
  const update = () => {
    const current = $('[data-timer-display]');
    if (!current) { clearTimerInterval(); return; }
    current.textContent = formatDuration((Date.now() - ui.timer.startedAt) / 1000);
  };
  update();
  timerInterval = window.setInterval(update, 1000);
}
function openLog(date, askTimer = false) {
  const existing = sessionForDate(date);
  if (ui.timer && ui.timer.date !== date) ui.timer = null;
  if (askTimer && !existing) {
    const shouldTime = window.confirm('是否为本次训练计时？\n选择“确定”后开始计时，保存记录时自动停止。');
    ui.timer = shouldTime ? { date, startedAt: Date.now() } : null;
  }
  ui.modal = { type: 'log', draft: draftForDate(date) };
  render();
}

function persist() {
  try {
    const serialized = JSON.stringify(data);
    localStorage.setItem(STORAGE_KEY, serialized);
    localStorage.setItem(BACKUP_STORAGE_KEY, serialized);
  } catch (_) { /* keep the in-memory copy when storage is restricted */ }
}
function longTermPlansForDate(key) {
  const weekday = fromDateKey(key).getDay();
  return data.plans.filter(plan => plan.weekday === weekday).sort((a, b) => (a.order || 0) - (b.order || 0));
}
function hasDailyPlanOverride(key) { return Array.isArray(data.dailyPlans?.[key]); }
function plansForDate(key) {
  if (hasDailyPlanOverride(key)) return data.dailyPlans[key].map(plan => clone(plan)).sort((a, b) => (a.order || 0) - (b.order || 0));
  return longTermPlansForDate(key).map(plan => clone(plan));
}
function plansForDay(day) { return data.plans.filter(plan => plan.weekday === day).sort((a, b) => (a.order || 0) - (b.order || 0)); }
const weekdayTokens = { '日': 0, '天': 0, '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6 };
function parsePlanLine(line, fallbackDay = state.selectedDay) {
  const raw = String(line || '').trim();
  if (!raw) return null;
  const weekdayMatch = raw.match(/(?:星期|周)(日|天|一|二|三|四|五|六)/);
  const weekday = weekdayMatch ? weekdayTokens[weekdayMatch[1]] : fallbackDay;
  const supersetMatch = raw.match(/([a-z])\s*$/i);
  const superset = supersetMatch ? supersetMatch[1].toUpperCase() : '';
  const setsMatch = raw.match(/(\d+(?:\.\d+)?)\s*组/);
  const repsMatch = raw.match(/(\d+(?:\.\d+)?)\s*次/);
  if (!setsMatch || !repsMatch) return null;
  const weightMatch = raw.match(/(\d+(?:\.\d+)?)\s*(?:kg|公斤|千克)/i);
  const name = raw
    .replace(/(?:星期|周)(日|天|一|二|三|四|五|六)/, '')
    .replace(/\d+(?:\.\d+)?\s*组/g, '')
    .replace(/\d+(?:\.\d+)?\s*次/g, '')
    .replace(/\d+(?:\.\d+)?\s*(?:kg|公斤|千克)/gi, '')
    .replace(/([a-z])\s*$/i, '')
    .replace(/[：:，,、|/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!name) return null;
  return {
    id: uid(), weekday, name, targetSets: Math.min(20, Math.max(1, Math.round(Number(setsMatch[1])))),
    targetReps: Math.min(100, Math.max(1, Math.round(Number(repsMatch[1])))),
    defaultWeight: weightMatch ? normalizeWeight(weightMatch[1]) : 0,
    superset, order: plansForDay(weekday).length
  };
}
function parsePlanText(text, fallbackDay = state.selectedDay) {
  let currentDay = fallbackDay;
  const plans = [];
  const invalid = [];
  String(text || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean).forEach(line => {
    const dayOnly = line.match(/^(?:星期|周)(日|天|一|二|三|四|五|六)[：:、,，]?$/);
    if (dayOnly) { currentDay = weekdayTokens[dayOnly[1]]; return; }
    const plan = parsePlanLine(line, currentDay);
    if (plan) plans.push(plan); else invalid.push(line);
  });
  return { plans, invalid };
}
function sessionForDate(key) { return data.sessions.find(session => session.date === key); }
function totalSets(session) { return (session?.exercises || []).reduce((sum, exercise) => sum + exercise.sets.filter(set => Number(set.reps) > 0).length, 0); }
function totalVolume(session) { return (session?.exercises || []).reduce((sum, exercise) => sum + exercise.sets.reduce((setSum, set) => setSum + Number(set.reps || 0) * Number(set.weight || 0), 0), 0); }
function plannedSetCount(key) { return plansForDate(key).reduce((sum, plan) => sum + Number(plan.targetSets || 0), 0); }
function draftForDate(key) {
  const existing = sessionForDate(key);
  if (existing) return clone(existing);
  return { id: uid(), date: key, note: '', durationSeconds: 0, exercises: plansForDate(key).map(plan => ({ id: uid(), planId: plan.id, name: plan.name, superset: plan.superset || '', sets: Array.from({ length: Math.max(1, Number(plan.targetSets)) }, (_, index) => ({ id: uid(), setNumber: index + 1, reps: plan.targetReps, weight: plan.defaultWeight })) })) };
}
function completionForDate(key) { const planned = plannedSetCount(key); return planned ? Math.min(1, totalSets(sessionForDate(key)) / planned) : 0; }
function saveSession(session) {
  const index = data.sessions.findIndex(item => item.date === session.date);
  if (index >= 0) data.sessions[index] = session; else data.sessions.push(session);
  data.sessions.sort((a, b) => b.date.localeCompare(a.date));
  persist();
}
function removePlan(id) { data.plans = data.plans.filter(plan => plan.id !== id); persist(); }
function normalizeImportedData(value) {
  const incoming = value?.data || value;
  if (!incoming || !Array.isArray(incoming.plans) || !Array.isArray(incoming.sessions)) throw new Error('文件不是 RepTrack 备份');
  if (incoming.notes !== undefined && (typeof incoming.notes !== 'object' || Array.isArray(incoming.notes))) throw new Error('备注数据格式不正确');
  if (incoming.dailyPlans !== undefined && (typeof incoming.dailyPlans !== 'object' || Array.isArray(incoming.dailyPlans))) throw new Error('今日计划数据格式不正确');
  const plans = incoming.plans.map((plan, index) => ({
    id: String(plan.id || uid()), weekday: Math.min(6, Math.max(0, Number(plan.weekday) || 0)),
    name: String(plan.name || '未命名动作').trim() || '未命名动作', targetSets: Math.min(20, Math.max(1, Number(plan.targetSets) || 1)),
    targetReps: Math.min(100, Math.max(1, Number(plan.targetReps) || 1)), defaultWeight: normalizeWeight(plan.defaultWeight),
    superset: String(plan.superset || '').trim(), order: Number.isFinite(Number(plan.order)) ? Number(plan.order) : index
  }));
  const sessions = incoming.sessions.map(session => ({
    id: String(session.id || uid()), date: String(session.date || ''), note: String(session.note || ''), durationSeconds: Math.max(0, Math.round(Number(session.durationSeconds) || 0)),
    exercises: Array.isArray(session.exercises) ? session.exercises.map(exercise => ({
      id: String(exercise.id || uid()), planId: String(exercise.planId || ''), name: String(exercise.name || '未命名动作'), superset: String(exercise.superset || ''),
      sets: Array.isArray(exercise.sets) ? exercise.sets.map((set, index) => ({ id: String(set.id || uid()), setNumber: index + 1, reps: Math.min(100, Math.max(0, Number(set.reps) || 0)), weight: normalizeWeight(set.weight) })) : []
    })) : []
  })).filter(session => /^\d{4}-\d{2}-\d{2}$/.test(session.date));
  const dailyPlans = {};
  Object.entries(incoming.dailyPlans || {}).forEach(([key, items]) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !Array.isArray(items)) return;
    const weekday = fromDateKey(key).getDay();
    dailyPlans[key] = items.map((plan, index) => ({
      id: String(plan.id || uid()), weekday, name: String(plan.name || '未命名动作').trim() || '未命名动作',
      targetSets: Math.min(20, Math.max(1, Number(plan.targetSets) || 1)), targetReps: Math.min(100, Math.max(1, Number(plan.targetReps) || 1)),
      defaultWeight: normalizeWeight(plan.defaultWeight), superset: String(plan.superset || '').trim(), order: Number.isFinite(Number(plan.order)) ? Number(plan.order) : index
    }));
  });
  return { plans, sessions, notes: incoming.notes && typeof incoming.notes === 'object' ? clone(incoming.notes) : {}, dailyPlans };
}
async function exportData() {
  const payload = { app: 'RepTrack', version: 1, exportedAt: new Date().toISOString(), data: clone(data) };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const filename = `reptrack-backup-${dateKey(new Date())}.json`;
  const file = typeof File === 'function' ? new File([blob], filename, { type: 'application/json' }) : null;
  if (file && navigator.share && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
    try { await navigator.share({ title: 'RepTrack 数据备份', files: [file] }); toast('已打开分享面板'); return; } catch (error) { if (error?.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = filename;
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000); toast('备份文件已生成');
}
async function importDataFromFile(file) {
  try {
    const imported = normalizeImportedData(JSON.parse(await file.text()));
    if (!window.confirm(`将替换当前数据（${imported.plans.length} 个动作、${imported.sessions.length} 条训练记录）。继续吗？`)) return;
    data.plans = imported.plans; data.sessions = imported.sessions; data.notes = imported.notes; data.dailyPlans = imported.dailyPlans; persist(); ui.modal = null; state.selectedDay = new Date().getDay(); toast('数据已导入'); render();
  } catch (_) { toast('导入失败，请选择 RepTrack 的 JSON 备份文件'); }
}
function chooseImportFile() {
  const input = document.createElement('input'); input.type = 'file'; input.accept = 'application/json,.json'; input.style.display = 'none';
  input.addEventListener('change', () => { if (input.files?.[0]) importDataFromFile(input.files[0]); input.remove(); });
  document.body.appendChild(input); input.click();
}
function moveMonth(key, offset) { const date = monthDate(key); date.setMonth(date.getMonth() + offset); return monthKey(date); }
function monthSessions(key) { return data.sessions.filter(session => session.date.startsWith(`${key}-`) && totalSets(session) > 0); }
function plannedOccurrences(key) {
  const date = monthDate(key); const year = date.getFullYear(); const month = date.getMonth(); let count = 0;
  for (let day = 1; day <= new Date(year, month + 1, 0).getDate(); day += 1) if (plansForDate(dateKey(new Date(year, month, day))).length) count += 1;
  return count;
}
function monthlySummary(key) {
  const sessions = monthSessions(key);
  const days = new Set(sessions.map(session => session.date)).size;
  const volume = sessions.reduce((sum, session) => sum + totalVolume(session), 0);
  const sets = sessions.reduce((sum, session) => sum + totalSets(session), 0);
  const planned = plannedOccurrences(key);
  const exerciseMap = {};
  sessions.forEach(session => session.exercises.forEach(exercise => {
    if (!exerciseMap[exercise.name]) exerciseMap[exercise.name] = { name: exercise.name, volume: 0 };
    exercise.sets.forEach(set => { if (Number(set.reps) > 0) exerciseMap[exercise.name].volume += Number(set.reps) * Number(set.weight || 0); });
  }));
  return { days, volume, sets, completion: planned ? Math.min(1, days / planned) : (days ? 1 : 0), exercises: Object.values(exerciseMap).sort((a, b) => b.volume - a.volume).slice(0, 5) };
}
function longTermSummary() {
  const sessions = data.sessions.filter(session => totalSets(session) > 0);
  const bestWeightMap = {};
  sessions.forEach(session => session.exercises.forEach(exercise => {
    if (!bestWeightMap[exercise.name]) bestWeightMap[exercise.name] = { name: exercise.name, weight: 0 };
    exercise.sets.forEach(set => { bestWeightMap[exercise.name].weight = Math.max(bestWeightMap[exercise.name].weight, Number(set.weight || 0)); });
  }));
  return { days: new Set(sessions.map(session => session.date)).size, sets: sessions.reduce((sum, session) => sum + totalSets(session), 0), volume: sessions.reduce((sum, session) => sum + totalVolume(session), 0), bestWeights: Object.values(bestWeightMap).sort((a, b) => a.name.localeCompare(b.name, 'zh-CN')) };
}
function icon(name) { return ({ calendar: '▣', plan: '☷', review: '▥', back: '‹', next: '›', plus: '+', check: '✓', edit: '✎', trash: '×', muscle: '◉', scale: '◒', stack: '▤', trophy: '♢' }[name] || '•'); }
function supersetHint(plan) { return plan.superset ? `<span class="superset-hint">超级组 ${escapeHtml(plan.superset)} · 已绑定</span>` : ''; }
const SUPERSET_COLORS = ['#d95c5c', '#7c5ce0', '#0f8b8d', '#d97706', '#db2777', '#2f7cc0'];
function supersetColor(label) { return SUPERSET_COLORS[[...String(label)].reduce((sum, char) => sum + char.charCodeAt(0), 0) % SUPERSET_COLORS.length]; }
function groupedSupersetItems(items) {
  const groups = []; const lookup = new Map();
  items.forEach(item => {
    if (!item.superset) { groups.push({ superset: '', items: [item] }); return; }
    let group = lookup.get(item.superset);
    if (!group) { group = { superset: item.superset, items: [] }; lookup.set(item.superset, group); groups.push(group); }
    group.items.push(item);
  });
  return groups;
}
function supersetFrame(group, content, sortable = false) {
  if (!group.superset) return content;
  const dragAttrs = sortable ? ` data-drag-group data-superset="${escapeHtml(group.superset)}"` : '';
  const handleAttrs = sortable ? ' data-drag-group-handle role="button" tabindex="0" aria-label="长按拖动整个超级组"' : '';
  return `<div class="superset-frame${sortable ? ' sortable-superset' : ''}" style="--superset-color:${supersetColor(group.superset)}"${dragAttrs}><div class="superset-frame-label"${handleAttrs}><strong>超级组 ${escapeHtml(group.superset)}</strong><span>长按拖动 · 同组动作</span></div>${content}</div>`;
}
function renderTodayPlanRow(plan, session) {
  const logged = session?.exercises.find(exercise => exercise.planId === plan.id || exercise.name === plan.name);
  const done = logged ? logged.sets.filter(set => Number(set.reps) > 0).length : 0;
  return `<div class="plan-row"><span class="exercise-symbol">${icon('muscle')}</span><span class="row-copy"><strong>${escapeHtml(plan.name)}</strong><span>目标 ${plan.targetSets} 组 × ${plan.targetReps} 次${Number(plan.defaultWeight) ? ` · ${formatNumber(normalizeWeight(plan.defaultWeight))} kg` : ''}</span></span><span class="row-status ${done ? 'done' : ''}">${done ? `${icon('check')} ${done} 组` : '未开始'}</span></div>`;
}
function renderPlanEditRow(plan) {
  return `<div class="plan-edit-row draggable-plan" data-drag-item data-plan-id="${escapeHtml(plan.id)}"><span class="drag-grip" aria-hidden="true">⋮⋮</span><span class="exercise-symbol">${icon('muscle')}</span><span class="row-copy"><strong>${escapeHtml(plan.name)}</strong><span>${plan.targetSets} 组 × ${plan.targetReps} 次${Number(plan.defaultWeight) ? ` · ${formatNumber(normalizeWeight(plan.defaultWeight))} kg` : ''}</span></span><button class="small-icon-button" data-action="open-plan" data-id="${plan.id}" aria-label="编辑">${icon('edit')}</button><button class="small-icon-button danger" data-action="delete-plan" data-id="${plan.id}" aria-label="删除">${icon('trash')}</button></div>`;
}


function render() {
  $$('.nav-item').forEach(button => button.classList.toggle('active', button.dataset.tab === state.tab));
  $('#screen').innerHTML = state.tab === 'today' ? renderToday() : state.tab === 'plan' ? renderPlan() : renderReview();
  $('#modal-root').innerHTML = ui.modal ? renderModal() : '';
  syncTimerDisplay();
}

function renderToday() {
  const plans = plansForDate(state.selectedDate); const session = sessionForDate(state.selectedDate); const completed = totalSets(session); const planned = plannedSetCount(state.selectedDate); const progress = planned ? Math.min(100, completed / planned * 100) : 0; const date = fromDateKey(state.selectedDate); const note = data.notes?.[date.getDay()] || ''; const sessionNote = String(session?.note || '').trim(); const sessionDuration = Number(session?.durationSeconds || 0);
  const planContent = groupedSupersetItems(plans).map(group => supersetFrame(group, group.items.map(plan => renderTodayPlanRow(plan, session)).join(''))).join('');
  const sessionDurationRow = sessionDuration > 0 ? `<div class="session-duration-row"><span class="session-duration-icon">◷</span><div><strong>本次训练用时</strong><p>${formatDuration(sessionDuration)}</p></div></div>` : '';
  const sessionNoteRow = sessionNote ? `<div class="session-note-row"><span class="session-note-icon">◎</span><div><strong>本次训练体感</strong><p>${escapeHtml(sessionNote)}</p></div></div>` : '';
  const planStatus = session ? '已完成' : '未完成';
  const planSource = hasDailyPlanOverride(state.selectedDate) ? '已修改今日预览' : '同步长期计划预览';
  return `<div class="date-switcher"><button class="circle-button" data-action="date-shift" data-offset="-1">${icon('back')}</button><div><strong>${formatDate(state.selectedDate)}</strong><span>${weekdayNames[date.getDay()]}</span></div><button class="circle-button" data-action="date-shift" data-offset="1">${icon('next')}</button></div>
    <section class="hero-card"><div class="hero-top"><div><h1>${progress === 0 ? '准备好了吗？' : progress >= 100 ? '训练完成' : '记录进行中'}</h1><p>${plans.length ? `完成 ${completed} / ${planned} 组` : '先建立今天的训练计划'}</p></div><strong class="progress-number">${Math.round(progress)}%</strong></div><div class="progress-track"><span style="--progress:${progress}%"></span></div><button class="primary-button" data-action="${session ? 'open-log' : 'start-log'}" ${plans.length ? '' : 'disabled'}>${icon('plus')} ${session ? '继续记录' : '开始记录'}</button></section>
    ${note ? `<div class="note-card"><span class="note-icon">✎</span><div><strong>训练前提醒 / 热身</strong><p>${escapeHtml(note)}</p></div></div>` : ''}
    <div class="section-title today-plan-title"><div><h2>今日计划</h2><p class="today-plan-status ${session ? 'done' : ''}">${planStatus} · ${plans.length ? `${plans.length} 个动作` : '暂无动作'} · ${planSource}</p></div><button class="ghost-button" data-action="open-day-plan">编辑</button></div>
    ${plans.length ? `${planContent}${sessionDurationRow}${sessionNoteRow}` : `<div class="empty-state"><div class="empty-icon">${icon('calendar')}</div><strong>今天还没有动作</strong><p>去“计划”里添加动作，记录会自动出现在这里。</p><button class="ghost-button" data-tab="plan">去设置计划</button></div>${sessionDurationRow}${sessionNoteRow}`}`;
}

function renderPlan() {
  const plans = plansForDay(state.selectedDay); const note = data.notes?.[state.selectedDay] || '';
  const planContent = groupedSupersetItems(plans).map(group => supersetFrame(group, group.items.map(renderPlanEditRow).join(''), true)).join('');
  return `<div class="section-title plan-section-title"><h2>训练计划</h2><div class="plan-tools"><button class="ghost-button" data-action="open-plan">${icon('plus')} 添加动作</button><button class="ghost-button" data-action="open-copy-day">复制到其他日</button><button class="ghost-button" data-action="export-data">导出备份</button><button class="ghost-button" data-action="import-data">导入备份</button><button class="ghost-button danger-action" data-action="clear-day-plans" title="只删除当前星期的计划动作，历史训练记录会保留">清空当天动作</button></div></div><form class="smart-plan-card" data-form="smart-plan"><div class="smart-plan-head"><div><strong>文字识别添加计划</strong><span>一行日期，下一行一个动作，例如“周六”后写“杠铃深蹲 3组12次”</span></div><span class="smart-plan-icon">✦</span></div><div class="smart-plan-input-row"><textarea class="input text-input smart-plan-textarea" name="smartText" rows="4" placeholder="周六\n杠铃深蹲 3组12次 A\n坐姿划船 3组10次 a\n硬拉 3组8次 B\n俯身飞鸟 3组12次 C" aria-label="用文字添加训练计划"></textarea><button class="primary-button" type="submit">识别并添加</button></div><p class="form-help">单独一行写星期，后面每行写一个动作和组次。行末写任意英文字母会自动绑定对应超级组，例如 A、B、C、D，大小写均可。</p></form><div class="day-picker">${[0, 1, 2, 3, 4, 5, 6].map(day => `<button class="day-button ${state.selectedDay === day ? 'selected' : ''}" data-action="select-day" data-day="${day}">${shortWeekday[day]}<span>${data.plans.filter(plan => plan.weekday === day).length} 个</span></button>`).join('')}</div><div class="section-title"><h2>${weekdayNames[state.selectedDay]}</h2><p>${plans.length ? '长按拖动排序 · 点击动作编辑' : '休息日'}</p></div><form class="day-note-form" data-form="day-note"><label class="form-label">训练前提醒 / 热身</label><textarea class="input note-input" name="note" rows="2" placeholder="例如：动态热身 5 分钟，肩袖激活 2 组">${escapeHtml(note)}</textarea><button class="ghost-button" type="submit">保存训练前提醒</button></form>${plans.length ? `<div class="list-card plan-sort-list" data-plan-sort-list>${planContent}</div>` : `<div class="empty-state"><div class="empty-icon">${icon('plus')}</div><strong>给这天安排动作</strong><p>添加动作后，今天页会自动生成记录表。</p></div>`}`;
}

function renderSessionNoteHistory() {
  const notes = data.sessions.filter(session => String(session.note || '').trim()).sort((a, b) => b.date.localeCompare(a.date));
  const content = notes.length ? notes.map(session => { const date = fromDateKey(session.date); return `<article class="training-note-history-row"><div class="training-note-history-meta"><strong>${formatDate(session.date)}</strong><span>${weekdayNames[date.getDay()]}</span></div><p>${escapeHtml(String(session.note).trim())}</p></article>`; }).join('') : `<div class="empty-state training-note-history-empty"><strong>还没有训练体感记录</strong><p>在训练记录窗口填写体感后，这里会按日期保留历史。</p></div>`;
  return `<div class="section-title"><h2>训练体感记录</h2><p>${notes.length ? `${notes.length} 次训练` : '按日期保存'}</p></div><div class="training-note-history">${content}</div>`;
}
function renderSessionHistoryEntry() {
  const count = data.sessions.length;
  return `<div class="section-title training-history-title"><h2>训练记录与体感</h2><p>${count ? `${count} 条记录` : '按日期保存'}</p></div><div class="long-term-card training-history-entry-card"><button type="button" class="long-term-row best-weight-entry session-history-entry" data-action="open-session-history" aria-label="查看训练记录与体感"><span>训练记录与体感</span><strong>${count ? `${count} 条记录 <em>查看详情 ›</em>` : '暂无训练记录'}</strong></button></div>`;
}
function renderSessionHistoryModal() {
  const sessions = data.sessions.slice().sort((a, b) => b.date.localeCompare(a.date));
  const rows = sessions.length ? sessions.map(session => {
    const date = fromDateKey(session.date);
    const note = String(session.note || '').trim();
    return `<article class="session-history-detail"><div class="session-history-detail-main"><div class="training-note-history-meta"><strong>${formatDate(session.date)}</strong><span>${weekdayNames[date.getDay()]}</span></div><p>${totalSets(session)} 组 · ${formatNumber(totalVolume(session))} kg${session.durationSeconds ? ` · ${formatDuration(session.durationSeconds)}` : ''}</p>${note ? `<small>${escapeHtml(note)}</small>` : '<small class="session-history-no-note">未填写体感</small>'}</div><button type="button" class="small-icon-button danger" data-action="delete-session" data-date="${escapeHtml(session.date)}" aria-label="删除${formatDate(session.date)}训练记录">${icon('trash')}</button></article>`;
  }).join('') : `<div class="empty-state training-history-empty"><strong>还没有训练记录</strong><p>完成训练并保存后，这里会按日期显示记录。</p></div>`;
  return `<div class="modal-backdrop"><div class="modal-sheet session-history-modal" role="dialog" aria-modal="true" aria-labelledby="session-history-title"><div class="modal-head"><div><h2 id="session-history-title">训练记录与体感</h2><p class="modal-subtitle">${sessions.length} 条按日期保存的记录</p></div><button class="modal-close" data-action="close-modal" aria-label="关闭">×</button></div><div class="session-history-detail-list">${rows}</div><button class="primary-button" type="button" data-action="close-modal">完成</button></div></div>`;
}

function renderReview() {
  const summary = monthlySummary(state.reviewMonth); const long = longTermSummary(); const maxVolume = Math.max(1, ...summary.exercises.map(exercise => exercise.volume));
  const bestWeights = long.bestWeights || [];
  const bestWeightRows = `<button type="button" class="long-term-row best-weight-entry" data-action="open-best-weights" aria-label="查看每个动作的历史最佳重量"><span>历史最佳重量</span><strong>${bestWeights.length ? `${bestWeights.length} 个动作记录 <em>查看详情 ›</em>` : '暂无动作记录'}</strong></button>`;
  return `<div class="month-switcher"><button class="circle-button" data-action="month-shift" data-offset="-1">${icon('back')}</button><strong>${formatMonth(state.reviewMonth)}</strong><button class="circle-button" data-action="month-shift" data-offset="1">${icon('next')}</button></div><div class="section-title"><h2>本月</h2><p>训练表现</p></div><div class="metric-grid"><div class="metric-card"><div class="metric-icon">${icon('calendar')}</div><label>训练天数</label><div class="metric-value">${summary.days}<small>天</small></div></div><div class="metric-card"><div class="metric-icon">${icon('check')}</div><label>完成率</label><div class="metric-value">${Math.round(summary.completion * 100)}<small>%</small></div></div><div class="metric-card"><div class="metric-icon">${icon('scale')}</div><label>训练总量</label><div class="metric-value">${formatNumber(summary.volume)}<small>kg</small></div></div><div class="metric-card"><div class="metric-icon">${icon('stack')}</div><label>完成组数</label><div class="metric-value">${summary.sets}<small>组</small></div></div></div>${summary.exercises.length ? `<div class="section-title"><h2>动作训练量</h2></div><div class="chart-card">${summary.exercises.map(exercise => `<div class="chart-row"><strong>${escapeHtml(exercise.name)}</strong><div class="chart-bar"><span style="width:${Math.max(5, exercise.volume / maxVolume * 100)}%"></span></div><span class="chart-value">${formatNumber(exercise.volume)}</span></div>`).join('')}</div>` : `<div class="empty-state"><div class="empty-icon">${icon('review')}</div><strong>还没有训练数据</strong><p>完成一次训练后，这里会显示动作趋势和训练量。</p></div>`}<div class="section-title"><h2>长期累计</h2></div><div class="long-term-card"><div class="long-term-row"><span>训练天数</span><strong>${long.days} 天</strong></div><div class="long-term-row"><span>完成组数</span><strong>${long.sets} 组</strong></div><div class="long-term-row"><span>累计训练量</span><strong>${formatNumber(long.volume)} kg</strong></div>${bestWeightRows}</div>${renderSessionHistoryEntry()}`;
}

function renderBestWeightsModal(weights) {
  const rows = weights.length ? `<div class="best-weight-detail-list">${weights.map(item => `<div class="best-weight-detail"><span>${escapeHtml(item.name)}</span><strong>${formatNumber(item.weight)} kg</strong></div>`).join('')}</div>` : `<div class="empty-state best-weight-empty"><strong>暂无动作记录</strong><p>完成训练后，这里会显示每个动作的最佳重量。</p></div>`;
  return `<div class="modal-backdrop"><div class="modal-sheet best-weights-modal" role="dialog" aria-modal="true" aria-labelledby="best-weights-title"><div class="modal-head"><div><h2 id="best-weights-title">历史最佳重量</h2><p class="modal-subtitle">${weights.length} 个动作记录</p></div><button class="modal-close" data-action="close-modal" aria-label="关闭">×</button></div>${rows}<button class="primary-button" type="button" data-action="close-modal">完成</button></div></div>`;
}
function renderModal() {
  if (ui.modal.type === 'plan') return renderPlanModal(ui.modal.plan);
  if (ui.modal.type === 'day-plan') return renderDayPlanModal(ui.modal.date, ui.modal.draft);
  if (ui.modal.type === 'copy-day') return renderCopyDayModal();
  if (ui.modal.type === 'best-weights') return renderBestWeightsModal(ui.modal.weights || []);
  if (ui.modal.type === 'session-history') return renderSessionHistoryModal();
  return renderLogModal(ui.modal.draft);
}
function renderCopyDayModal() {
  const sourcePlans = plansForDay(state.selectedDay);
  return `<div class="modal-backdrop"><div class="modal-sheet" role="dialog" aria-modal="true"><div class="modal-head"><h2>复制本日计划</h2><button class="modal-close" data-action="close-modal">×</button></div><form data-form="copy-day"><div class="form-section"><p class="copy-summary">会复制当前日的 ${sourcePlans.length} 个动作，目标日已有动作会保留。</p><label class="form-label">复制到</label><select class="input text-input" name="targetWeekday">${weekdayNames.map((name, day) => `<option value="${day}" ${day === state.selectedDay ? 'disabled' : ''}>${name}${day === state.selectedDay ? '（当前）' : ''}</option>`).join('')}</select></div><div class="modal-actions"><button type="button" class="secondary-button" data-action="close-modal">取消</button><button class="primary-button" type="submit" ${sourcePlans.length ? '' : 'disabled'}>复制计划</button></div></form></div></div>`;
}
function renderPlanModal(plan) {
  const isNew = !plan.id || !data.plans.some(item => item.id === plan.id);
  const sets = Math.min(20, Math.max(1, Number(plan.targetSets || 3)));
  const reps = Math.min(100, Math.max(1, Number(plan.targetReps || 8)));
  const weight = normalizeWeight(plan.defaultWeight);
  return `<div class="modal-backdrop"><div class="modal-sheet" role="dialog" aria-modal="true"><div class="modal-head"><h2>${isNew ? '添加动作' : '编辑动作'}</h2><button class="modal-close" data-action="close-modal">×</button></div><form data-form="plan"><input type="hidden" name="id" value="${escapeHtml(plan.id || '')}"><div class="form-section"><label class="form-label">动作名称</label><input class="input text-input" name="name" required placeholder="例如：杠铃深蹲" value="${escapeHtml(plan.name)}"></div><div class="form-section"><label class="form-label">安排在</label><select class="input text-input" name="weekday">${weekdayNames.map((name, day) => `<option value="${day}" ${Number(plan.weekday) === day ? 'selected' : ''}>${name}</option>`).join('')}</select></div><div class="form-section"><div class="plan-form-grid"><label><span class="form-label">目标组数（滚轮）</span>${wheelSelect('targetSets', sets, selectOptions(1, 20, 1, sets, value => `${value} 组`), '目标组数')}</label><label><span class="form-label">每组次数（滚轮）</span>${wheelSelect('targetReps', reps, selectOptions(1, 100, 1, reps, value => `${value} 次`), '每组次数')}</label></div><label class="form-field-spaced"><span class="form-label">默认重量（滚轮，kg）</span>${wheelSelect('defaultWeight', weight, selectOptions(0, 200, 2.5, weight, value => `${formatNumber(value)} kg`), '默认重量')}</label><label class="form-field-spaced"><span class="form-label">超级组（可选）</span><input class="input text-input" name="superset" placeholder="例如：A，或胸+三头" value="${escapeHtml(plan.superset || '')}"></label><p class="form-help">同一标记的动作会红框显示为已绑定超级组。重量最高 200 kg，每次增加 2.5 kg。</p></div><div class="modal-actions"><button type="button" class="secondary-button" data-action="close-modal">取消</button><button class="primary-button" type="submit">保存</button></div></form></div></div>`;
}
function renderDayPlanEditRow(plan, index) {
  const sets = Math.min(20, Math.max(1, Number(plan.targetSets || 3)));
  const reps = Math.min(100, Math.max(1, Number(plan.targetReps || 8)));
  const weight = normalizeWeight(plan.defaultWeight);
  return `<div class="day-plan-edit-row" data-day-plan-index="${index}"><div class="day-plan-edit-head"><input class="input text-input" name="day-plan-name" required value="${escapeHtml(plan.name)}" aria-label="动作名称"><button type="button" class="small-icon-button danger" data-action="delete-day-plan" data-index="${index}" aria-label="删除当天动作">${icon('trash')}</button></div><div class="day-plan-edit-grid"><label><span class="form-label">组数</span>${wheelSelect('day-plan-sets', sets, selectOptions(1, 20, 1, sets, value => `${value} 组`), '组数')}</label><label><span class="form-label">次数</span>${wheelSelect('day-plan-reps', reps, selectOptions(1, 100, 1, reps, value => `${value} 次`), '次数')}</label><label><span class="form-label">重量 kg</span>${wheelSelect('day-plan-weight', weight, selectOptions(0, 200, 2.5, weight, value => `${formatNumber(value)} kg`), '重量')}</label></div><label class="form-field-spaced"><span class="form-label">超级组</span><input class="input text-input" name="day-plan-superset" value="${escapeHtml(plan.superset || '')}" placeholder="可选，例如 A"></label></div>`;
}
function renderDayPlanModal(date, draft) {
  const content = draft.length ? draft.map(renderDayPlanEditRow).join('') : `<div class="empty-state day-plan-empty"><strong>当天暂时没有动作</strong><p>点击下方添加动作，保存后只影响这一天。</p></div>`;
  return `<div class="modal-backdrop"><div class="modal-sheet" role="dialog" aria-modal="true"><div class="modal-head"><div><h2>编辑${formatDate(date)}计划</h2><span style="color:var(--muted);font-size:12px">这是当天预览，不会改动长期计划</span></div><button class="modal-close" data-action="close-modal">×</button></div><form data-form="day-plan"><div class="day-plan-edit-list">${content}</div><button type="button" class="secondary-button day-plan-add" data-action="add-day-plan">${icon('plus')} 添加当天动作</button><div class="modal-actions"><button type="button" class="secondary-button" data-action="close-modal">取消</button><button class="primary-button" type="submit">保存</button></div></form></div></div>`;
}
function renderLogExercise(exercise) {
  const exerciseIndex = exercise.__index;
  return `<section class="form-section log-exercise" data-exercise-index="${exerciseIndex}"><h3><input class="input text-input" name="exercise-name" value="${escapeHtml(exercise.name)}"><small>${exercise.superset ? `超级组 ${escapeHtml(exercise.superset)} · 已绑定 · ` : ''}${exercise.sets.filter(set => Number(set.reps) > 0).length} 组</small></h3><div class="set-header"><span>组数</span><span>次数（滚轮）</span><span>重量 kg（滚轮）</span><span></span></div>${exercise.sets.map((set, setIndex) => `<div class="set-row" data-set-index="${setIndex}"><span class="set-number">${setIndex + 1}</span>${wheelSelect('reps', Math.min(100, Math.max(0, Number(set.reps || 0))), selectOptions(0, 100, 1, Math.min(100, Math.max(0, Number(set.reps || 0))), value => `${value} 次`), '次数')}${wheelSelect('weight', normalizeWeight(set.weight), selectOptions(0, 200, 2.5, normalizeWeight(set.weight), value => `${formatNumber(value)} kg`), '重量') }<button type="button" class="delete-set" data-action="delete-set" data-exercise-index="${exerciseIndex}" data-set-index="${setIndex}">${icon('trash')}</button></div>`).join('')}<button type="button" class="add-row-button" data-action="add-set" data-exercise-index="${exerciseIndex}">${icon('plus')} 添加一组</button></section>`;
}
function renderLogModal(draft) {
  const indexedExercises = draft.exercises.map((exercise, index) => ({ ...exercise, __index: index }));
  const exerciseContent = groupedSupersetItems(indexedExercises).map(group => supersetFrame(group, group.items.map(renderLogExercise).join(''))).join('');
  const timerStatus = ui.timer?.date === draft.date ? `<div class="timer-status"><span class="timer-status-icon">◷</span><div><strong>训练计时中</strong><span data-timer-display>${formatDuration((Date.now() - ui.timer.startedAt) / 1000)}</span></div></div>` : '';
  return `<div class="modal-backdrop"><div class="modal-sheet" role="dialog" aria-modal="true"><div class="modal-head"><div><h2>${formatDate(draft.date)}训练</h2><span style="color:var(--muted);font-size:12px">点击次数和重量，使用滚轮选择</span></div><button class="modal-close" data-action="close-modal">×</button></div>${timerStatus}<form data-form="log">${draft.exercises.length ? exerciseContent : `<div class="empty-state"><div class="empty-icon">${icon('muscle')}</div><strong>还没有动作</strong><p>先去计划页添加动作，再回来记录。</p></div>`}<button type="button" class="secondary-button" style="width:100%;margin-top:4px" data-action="add-temp-exercise">${icon('plus')} 添加临时动作</button><div class="session-note-section"><label class="form-label">本次训练体感</label><textarea class="input note-input session-note-input" name="session-note" rows="2" placeholder="例如：状态不错，最后一组接近力竭">${escapeHtml(draft.note || '')}</textarea><p class="form-help">记录今天训练后的身体感受、疲劳程度或需要调整的地方。</p></div><div class="modal-actions"><button type="button" class="secondary-button" data-action="close-modal">取消</button><button class="primary-button" type="submit">保存记录</button></div></form></div></div>`;
}
function readLogDraftFromDOM() {
  if (!ui.modal || ui.modal.type !== 'log') return;
  const draft = ui.modal.draft; $$('.log-exercise').forEach((section, exerciseIndex) => { const exercise = draft.exercises[exerciseIndex]; exercise.name = $('[name="exercise-name"]', section).value.trim() || '未命名动作'; exercise.sets = $$('.set-row', section).map((row, setIndex) => ({ id: exercise.sets[setIndex]?.id || uid(), setNumber: setIndex + 1, reps: Math.min(100, Math.max(0, Number($('[name="reps"]', row).value || 0))), weight: normalizeWeight($('[name="weight"]', row).value) })); });
  const note = $('[name="session-note"]'); if (note) draft.note = note.value.trim();
}
function readDayPlanDraftFromDOM() {
  if (!ui.modal || ui.modal.type !== 'day-plan') return;
  ui.modal.draft = $$('.day-plan-edit-row').map((row, index) => {
    const original = ui.modal.draft[index] || {};
    return {
      id: original.id || uid(), weekday: fromDateKey(ui.modal.date).getDay(),
      name: $('[name="day-plan-name"]', row).value.trim() || '未命名动作',
      targetSets: Math.min(20, Math.max(1, Number($('[name="day-plan-sets"]', row).value || 3))),
      targetReps: Math.min(100, Math.max(1, Number($('[name="day-plan-reps"]', row).value || 8))),
      defaultWeight: normalizeWeight($('[name="day-plan-weight"]', row).value),
      superset: String($('[name="day-plan-superset"]', row).value || '').trim(), order: index
    };
  });
}
function resizeSessionExercise(exercise, plan) {
  const targetSets = Math.max(1, Number(plan.targetSets) || 1);
  const sets = (exercise?.sets || []).slice(0, targetSets).map((set, index) => ({ ...set, setNumber: index + 1 }));
  while (sets.length < targetSets) sets.push({ id: uid(), setNumber: sets.length + 1, reps: plan.targetReps, weight: plan.defaultWeight });
  return sets;
}
function applyDailyPlans(date, draft) {
  const weekday = fromDateKey(date).getDay();
  const plans = draft.map((plan, index) => ({ ...clone(plan), id: plan.id || uid(), weekday, order: index }));
  data.dailyPlans[date] = plans;
  const session = sessionForDate(date);
  if (session) {
    const previous = new Map(session.exercises.map(exercise => [exercise.planId, exercise]));
    const nextExercises = plans.map(plan => {
      const previousExercise = previous.get(plan.id);
      const exercise = previousExercise || { id: uid(), planId: plan.id, sets: [] };
      return { ...exercise, planId: plan.id, name: plan.name, superset: plan.superset || '', sets: resizeSessionExercise(exercise, plan) };
    });
    const planIds = new Set(plans.map(plan => plan.id));
    const extras = session.exercises.filter(exercise => !planIds.has(exercise.planId));
    session.exercises = [...nextExercises, ...extras];
    saveSession(session);
  } else persist();
}
function toast(message) { const node = document.createElement('div'); node.className = 'toast'; node.textContent = message; document.body.appendChild(node); setTimeout(() => node.remove(), 2300); }

let planDrag = null;
function savePlanOrderFromDOM() {
  const list = $('[data-plan-sort-list]');
  if (!list) return;
  let order = 0;
  [...list.children].forEach(child => {
    const rows = child.matches('[data-drag-group]') ? $$('[data-drag-item]', child) : child.matches('[data-drag-item]') ? [child] : [];
    rows.forEach(row => {
      const plan = data.plans.find(item => item.id === row.dataset.planId);
      if (plan) { plan.order = order; plan.weekday = state.selectedDay; order += 1; }
    });
  });
  persist();
}
function endPlanDrag(save = false) {
  if (!planDrag) return;
  clearTimeout(planDrag.timer);
  const element = planDrag.element;
  if (element) { element.classList.remove('is-dragging'); element.style.pointerEvents = ''; try { element.releasePointerCapture?.(planDrag.pointerId); } catch (_) {} }
  document.body.classList.remove('plan-dragging');
  const wasActive = planDrag.active;
  planDrag = null;
  if (save && wasActive) { savePlanOrderFromDOM(); toast('动作顺序已保存'); }
}
function startPlanDrag() {
  if (!planDrag || planDrag.active) return;
  planDrag.active = true;
  const element = planDrag.element;
  element.classList.add('is-dragging');
  element.style.pointerEvents = 'none';
  document.body.classList.add('plan-dragging');
  try { element.setPointerCapture?.(planDrag.pointerId); } catch (_) {}
}
function movePlanDrag(event) {
  if (!planDrag) return;
  if (!planDrag.active) {
    if (Math.hypot(event.clientX - planDrag.startX, event.clientY - planDrag.startY) > 8) endPlanDrag(false);
    return;
  }
  event.preventDefault();
  const targetNode = document.elementFromPoint(event.clientX, event.clientY);
  if (planDrag.kind === 'group') {
    const targetGroup = targetNode?.closest('[data-drag-group]');
    const target = targetGroup || targetNode?.closest('[data-drag-item]');
    if (!target || target === planDrag.element || target.parentElement !== planDrag.element.parentElement) return;
    const rect = target.getBoundingClientRect();
    target.parentElement.insertBefore(planDrag.element, event.clientY < rect.top + rect.height / 2 ? target : target.nextSibling);
  } else {
    const target = targetNode?.closest('[data-drag-item]');
    if (!target || target === planDrag.element || target.parentElement !== planDrag.element.parentElement) return;
    const rect = target.getBoundingClientRect();
    target.parentElement.insertBefore(planDrag.element, event.clientY < rect.top + rect.height / 2 ? target : target.nextSibling);
  }
}
document.addEventListener('pointerdown', event => {
  const groupHandle = event.target.closest('[data-drag-group-handle]');
  const row = event.target.closest('[data-drag-item]');
  const group = event.target.closest('[data-drag-group]');
  if (!groupHandle && !row && !group) return;
  if (event.target.closest('button, input, textarea, select')) return;
  const element = groupHandle ? groupHandle.closest('[data-drag-group]') : row || group;
  if (!element || !element.closest('[data-plan-sort-list]')) return;
  endPlanDrag(false);
  planDrag = { element, kind: row ? 'item' : 'group', pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, active: false, timer: setTimeout(startPlanDrag, 320) };
});
document.addEventListener('pointermove', movePlanDrag, { passive: false });
document.addEventListener('pointerup', () => endPlanDrag(true));
document.addEventListener('pointercancel', () => endPlanDrag(false));

document.addEventListener('click', event => {
  const tab = event.target.closest('[data-tab]'); if (tab) { state.tab = tab.dataset.tab; ui.modal = null; render(); return; }
  const button = event.target.closest('[data-action]'); if (!button) return; const action = button.dataset.action;
  if (action === 'go-today') { state.selectedDate = todayKey; state.tab = 'today'; render(); }
  if (action === 'date-shift') { const date = fromDateKey(state.selectedDate); date.setDate(date.getDate() + Number(button.dataset.offset)); state.selectedDate = dateKey(date); render(); }
  if (action === 'start-log') { openLog(state.selectedDate, true); }
  if (action === 'open-log') { openLog(state.selectedDate); }
  if (action === 'open-day-plan') { ui.modal = { type: 'day-plan', date: state.selectedDate, draft: plansForDate(state.selectedDate) }; render(); }
  if (action === 'close-modal') { ui.modal = null; render(); }
  if (action === 'open-best-weights') { ui.modal = { type: 'best-weights', weights: longTermSummary().bestWeights || [] }; render(); }
  if (action === 'open-session-history') { ui.modal = { type: 'session-history' }; render(); }
  if (action === 'add-set') { readLogDraftFromDOM(); const exercise = ui.modal.draft.exercises[Number(button.dataset.exerciseIndex)]; exercise.sets.push({ id: uid(), setNumber: exercise.sets.length + 1, reps: 0, weight: 0 }); render(); }
  if (action === 'delete-set') { readLogDraftFromDOM(); const exercise = ui.modal.draft.exercises[Number(button.dataset.exerciseIndex)]; if (exercise.sets.length > 1) exercise.sets.splice(Number(button.dataset.setIndex), 1); render(); }
  if (action === 'add-temp-exercise') { readLogDraftFromDOM(); ui.modal.draft.exercises.push({ id: uid(), name: '新动作', superset: '', sets: [{ id: uid(), setNumber: 1, reps: 0, weight: 0 }] }); render(); }
  if (action === 'add-day-plan') { readDayPlanDraftFromDOM(); ui.modal.draft.push({ id: uid(), weekday: fromDateKey(ui.modal.date).getDay(), name: '新动作', targetSets: 3, targetReps: 8, defaultWeight: 0, superset: '', order: ui.modal.draft.length }); render(); }
  if (action === 'delete-day-plan') { readDayPlanDraftFromDOM(); ui.modal.draft.splice(Number(button.dataset.index), 1); render(); }
  if (action === 'select-day') { state.selectedDay = Number(button.dataset.day); render(); }
  if (action === 'open-copy-day') { if (!plansForDay(state.selectedDay).length) { toast('今天没有可复制的动作'); return; } ui.modal = { type: 'copy-day' }; render(); }
  if (action === 'clear-day-plans') { const count = plansForDay(state.selectedDay).length; if (!count) { toast('当天没有可删除的动作'); return; } if (!window.confirm(`确定删除${weekdayNames[state.selectedDay]}的全部 ${count} 个计划动作吗？历史训练记录不会删除。`)) return; data.plans = data.plans.filter(plan => Number(plan.weekday) !== state.selectedDay); persist(); toast(`已删除 ${count} 个动作`); render(); }
  if (action === 'export-data') exportData();
  if (action === 'import-data') chooseImportFile();
  if (action === 'open-plan') { const plan = data.plans.find(item => item.id === button.dataset.id) || { id: '', weekday: state.selectedDay, name: '', targetSets: 3, targetReps: 8, defaultWeight: 0 }; ui.modal = { type: 'plan', plan: clone(plan) }; render(); }
  if (action === 'delete-plan') { if (window.confirm('确定删除这个动作吗？')) { removePlan(button.dataset.id); toast('已删除动作'); render(); } }
  if (action === 'delete-session') {
    const date = button.dataset.date;
    const session = sessionForDate(date);
    if (!session) return;
    if (!window.confirm(`确定删除 ${formatDate(date)} 的训练记录吗？删除后无法恢复。`)) return;
    data.sessions = data.sessions.filter(item => item.date !== date);
    persist();
    ui.modal = null;
    toast(`已删除 ${formatDate(date)} 训练记录`);
    render();
  }
  if (action === 'month-shift') { state.reviewMonth = moveMonth(state.reviewMonth, Number(button.dataset.offset)); render(); }
});
document.addEventListener('submit', event => {
  event.preventDefault(); const form = event.target;
  if (form.dataset.form === 'smart-plan') {
    const parsed = parsePlanText(new FormData(form).get('smartText'), state.selectedDay);
    if (!parsed.plans.length) { toast('没有识别到动作，请按“星期”与“动作 3组12次”的格式填写'); return; }
    const counts = {};
    parsed.plans.forEach(plan => { const current = counts[plan.weekday] || 0; plan.order = plansForDay(plan.weekday).length + current; counts[plan.weekday] = current + 1; data.plans.push(plan); });
    state.selectedDay = parsed.plans[0].weekday; persist(); render();
    toast(parsed.invalid.length ? `已添加 ${parsed.plans.length} 个动作，${parsed.invalid.length} 行未识别` : `已添加 ${parsed.plans.length} 个动作`);
    return;
  }
  if (form.dataset.form === 'plan') { const formData = new FormData(form); const plan = { id: formData.get('id') || uid(), name: String(formData.get('name')).trim(), weekday: Number(formData.get('weekday')), targetSets: Math.min(20, Math.max(1, Number(formData.get('targetSets') || 3))), targetReps: Math.min(100, Math.max(1, Number(formData.get('targetReps') || 8))), defaultWeight: normalizeWeight(formData.get('defaultWeight')), superset: String(formData.get('superset') || '').trim(), order: 0 }; if (!plan.name) return; const index = data.plans.findIndex(item => item.id === plan.id); if (index >= 0) { plan.order = data.plans[index].order; data.plans[index] = plan; } else { plan.order = plansForDay(plan.weekday).length; data.plans.push(plan); } state.selectedDay = plan.weekday; persist(); ui.modal = null; toast('计划已保存'); render(); }
  if (form.dataset.form === 'day-plan') { readDayPlanDraftFromDOM(); const date = ui.modal.date; const count = ui.modal.draft.length; applyDailyPlans(date, ui.modal.draft); ui.modal = null; toast(sessionForDate(date) ? '今日计划和训练记录已更新' : `今日计划已保存${count ? `，共 ${count} 个动作` : ''}`); render(); }
  if (form.dataset.form === 'copy-day') { const targetWeekday = Number(new FormData(form).get('targetWeekday')); const sourcePlans = plansForDay(state.selectedDay); const startOrder = plansForDay(targetWeekday).length; sourcePlans.forEach((plan, index) => data.plans.push({ ...clone(plan), id: uid(), weekday: targetWeekday, order: startOrder + index })); persist(); state.selectedDay = targetWeekday; ui.modal = null; toast(`已复制 ${sourcePlans.length} 个动作`); render(); }
  if (form.dataset.form === 'day-note') { data.notes[state.selectedDay] = String(new FormData(form).get('note') || '').trim(); persist(); toast('备注已保存'); render(); }
  if (form.dataset.form === 'log') {
    readLogDraftFromDOM();
    const draft = ui.modal.draft;
    if (ui.timer?.date === draft.date) {
      draft.durationSeconds = Math.max(1, Math.round((Date.now() - ui.timer.startedAt) / 1000));
      ui.timer = null;
      clearTimerInterval();
    }
    saveSession(draft); ui.modal = null; toast('训练记录已保存'); render();
  }
});
window.addEventListener('load', () => { render(); if ('serviceWorker' in navigator) navigator.serviceWorker.register('./service-worker.js?v=10').catch(() => {}); });
