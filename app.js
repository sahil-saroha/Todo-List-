// ----- Utilities -----
const $ = (sel, ctx = document) => ctx.querySelector(sel);
const $$ = (sel, ctx = document) => [...ctx.querySelectorAll(sel)];
const uid = () => crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random());

// ----- State + Storage -----
const STORAGE_KEY = "beautiful_todo_v1";
let state = {
  theme: (localStorage.getItem("theme") || "dark"),
  filter: "all",
  search: "",
  tasks: []
};

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      state = { ...state, ...parsed };
    }
  } catch (e) { console.error("Failed to load", e); }
  document.body.classList.toggle("light", state.theme === "light");
}

function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({
    theme: state.theme,
    filter: state.filter,
    search: state.search,
    tasks: state.tasks
  }));
}

// ----- DOM refs -----
const listEl = $("#taskList");
const emptyState = $("#emptyState");
const newTaskForm = $("#newTaskForm");
const inputTitle = $("#taskInput");
const inputDue = $("#taskDue");
const inputPriority = $("#taskPriority");
const itemsLeftEl = $("#itemsLeft");
const clearCompletedBtn = $("#clearCompleted");
const exportBtn = $("#exportTasks");
const importInput = $("#importTasks");
const themeToggle = $("#themeToggle");
const chips = $$(".chip");
const searchInput = $("#searchInput");
const tmpl = $("#taskItemTemplate");

// ----- Render -----
function render() {
  listEl.innerHTML = "";
  const filtered = getVisibleTasks();

  filtered.forEach(task => {
    const node = tmpl.content.firstElementChild.cloneNode(true);
    node.dataset.id = task.id;
    node.classList.toggle("completed", task.completed);

    // toggle
    const toggle = $(".task__toggle", node);
    toggle.checked = task.completed;

    // title
    const title = $(".task__title", node);
    title.textContent = task.title;

    // priority pill
    const pr = $(".pill--priority", node);
    pr.dataset.priority = task.priority;
    pr.textContent = task.priority[0].toUpperCase() + task.priority.slice(1);

    // due pill
    const dueText = $(".due-text", node);
    dueText.textContent = task.due ? formatDate(task.due) : "No due";

    // listeners
    toggle.addEventListener("change", () => toggleTask(task.id));
    $(".btn-delete", node).addEventListener("click", () => removeTask(task.id));
    $(".btn-edit", node).addEventListener("click", () => enableInlineEdit(task.id, title));

    // drag & drop
    node.addEventListener("dragstart", dragStart);
    node.addEventListener("dragover", dragOver);
    node.addEventListener("drop", drop);
    node.addEventListener("dragend", dragEnd);

    listEl.appendChild(node);
  });

  // empty state
  emptyState.hidden = filtered.length !== 0;

  // footer counts
  const activeCount = state.tasks.filter(t => !t.completed).length;
  itemsLeftEl.textContent = `${activeCount} item${activeCount !== 1 ? "s" : ""}`;

  save();
}

function getVisibleTasks() {
  return state.tasks
    .filter(t => {
      if (state.filter === "active" && t.completed) return false;
      if (state.filter === "completed" && !t.completed) return false;
      if (state.search) {
        const q = state.search.toLowerCase();
        const hay = [t.title, t.priority, t.due || ""].join(" ").toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
}

function formatDate(iso) {
  // pretty date like "17 Aug 2025"
  const d = new Date(iso + "T00:00:00");
  const opts = { day: "2-digit", month: "short", year: "numeric" };
  return d.toLocaleDateString(undefined, opts);
}

// ----- Actions -----
function addTask(title, due, priority) {
  state.tasks.unshift({
    id: uid(),
    title: title.trim(),
    createdAt: Date.now(),
    due: due || "",
    priority: priority || "normal",
    completed: false
  });
  render();
}

function toggleTask(id) {
  const t = state.tasks.find(x => x.id === id);
  if (!t) return;
  t.completed = !t.completed;
  render();
}

function removeTask(id) {
  state.tasks = state.tasks.filter(t => t.id !== id);
  render();
}

function updateTask(id, patch) {
  const t = state.tasks.find(x => x.id === id);
  if (!t) return;
  Object.assign(t, patch);
  render();
}

function clearCompleted() {
  state.tasks = state.tasks.filter(t => !t.completed);
  render();
}

// ----- Inline edit -----
function enableInlineEdit(id, titleEl) {
  const t = state.tasks.find(x => x.id === id);
  if (!t) return;

  titleEl.contentEditable = "true";
  titleEl.focus();
  selectAllText(titleEl);

  const finish = (commit) => {
    titleEl.contentEditable = "false";
    titleEl.removeEventListener("keydown", onKey);
    titleEl.removeEventListener("blur", onBlur);
    if (commit) {
      const text = titleEl.textContent.trim();
      if (text) updateTask(id, { title: text });
      else render(); // revert
    } else {
      render(); // revert changes
    }
  };

  const onKey = (e) => {
    if (e.key === "Enter") { e.preventDefault(); finish(true); }
    if (e.key === "Escape") { e.preventDefault(); finish(false); }
  };
  const onBlur = () => finish(true);

  titleEl.addEventListener("keydown", onKey);
  titleEl.addEventListener("blur", onBlur);
}

function selectAllText(el) {
  const range = document.createRange();
  range.selectNodeContents(el);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
}

// ----- Drag & Drop -----
let dragId = null;

function dragStart(e) {
  dragId = this.dataset.id;
  this.classList.add("dragging");
  e.dataTransfer.effectAllowed = "move";
}

function dragOver(e) {
  e.preventDefault();
  const dragging = $(".task.dragging");
  const afterEl = getDragAfterElement(e.clientY);
  if (!afterEl) {
    listEl.appendChild(dragging);
  } else {
    listEl.insertBefore(dragging, afterEl);
  }
}

function drop() {
  this.classList.remove("dragging");
}

function dragEnd() {
  const ids = $$(".task", listEl).map(li => li.dataset.id);
  // reorder state.tasks according to ids
  state.tasks.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  dragId = null;
  render();
}

function getDragAfterElement(y) {
  const els = $$(".task:not(.dragging)", listEl);
  let closest = null;
  let closestOffset = Number.NEGATIVE_INFINITY;
  els.forEach(el => {
    const box = el.getBoundingClientRect();
    const offset = y - (box.top + box.height / 2);
    if (offset < 0 && offset > closestOffset) {
      closestOffset = offset;
      closest = el;
    }
  });
  return closest;
}

// ----- Events -----
newTaskForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const title = inputTitle.value.trim();
  if (!title) return;
  addTask(title, inputDue.value, inputPriority.value);
  newTaskForm.reset();
  inputTitle.focus();
});

chips.forEach(chip => {
  chip.addEventListener("click", () => {
    chips.forEach(c => { c.classList.remove("is-active"); c.setAttribute("aria-selected", "false"); });
    chip.classList.add("is-active");
    chip.setAttribute("aria-selected", "true");
    state.filter = chip.dataset.filter;
    render();
  });
});

searchInput.addEventListener("input", () => {
  state.search = searchInput.value.trim();
  render();
});

clearCompletedBtn.addEventListener("click", clearCompleted);

themeToggle.addEventListener("click", () => {
  const next = document.body.classList.toggle("light");
  state.theme = next ? "light" : "dark";
  save();
});

// ----- Export / Import -----
exportBtn.addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(state.tasks, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "tasks.json";
  document.body.appendChild(a);
  a.click();
  URL.revokeObjectURL(url);
  a.remove();
});

importInput.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const text = await file.text();
  try {
    const imported = JSON.parse(text);
    if (Array.isArray(imported)) {
      // Normalize imported tasks
      const cleaned = imported.map(t => ({
        id: t.id || uid(),
        title: String(t.title || "").trim(),
        createdAt: t.createdAt || Date.now(),
        due: t.due || "",
        priority: ["low","normal","high"].includes(t.priority) ? t.priority : "normal",
        completed: !!t.completed
      })).filter(t => t.title);
      state.tasks = cleaned.concat(state.tasks); // prepend imported
      render();
    } else {
      alert("Invalid file format.");
    }
  } catch {
    alert("Could not read that file.");
  } finally {
    importInput.value = "";
  }
});

// ----- Init -----
load();
render();
