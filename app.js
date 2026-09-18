(function () {
  const App = {};
  let state = { entries: [], categories: [], activeTab: 'home' };

  async function loadData() {
    await SEDB.open();
    state.entries = await SEDB.listEntries();
    state.categories = await SEDB.listCategories();
  }

  App.refresh = async function () {
    await loadData();
    renderActive();
  };

  App.showTab = function (name) {
    state.activeTab = name;
    document.querySelectorAll('.tab-page').forEach(p => (p.hidden = p.id !== 'tab-' + name));
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
    renderActive();
  };

  function renderActive() {
    if (state.activeTab === 'home') renderHome();
    if (state.activeTab === 'entries') renderEntries();
    if (state.activeTab === 'reports') renderCategories();
  }

  // Stubs — implemented in Tasks 7–9
  function renderHome() { /* Task 9 */ }
  function renderEntries() { /* Task 8 */ }

  document.getElementById('category-form').addEventListener('submit', async e => {
    e.preventDefault();
    const input = document.getElementById('new-category-name');
    const name = input.value.trim();
    if (!name) return;
    try {
      await SEDB.addCategory({ name });
      input.value = '';
      await App.refresh();
    } catch (err) {
      alert(err.message === 'category exists' ? 'A category with that name already exists.' : err.message);
    }
  });

  function renderCategories() {
    const ul = document.getElementById('category-list');
    ul.innerHTML = '';
    for (const cat of state.categories) {
      const li = document.createElement('li');
      const count = state.entries.filter(e => e.categoryId === cat.id).length;
      li.textContent = cat.name + ' (' + count + ')';
      const del = document.createElement('button');
      del.className = 'btn-small danger';
      del.textContent = 'Delete';
      del.onclick = async () => {
        if (!confirm('Delete category "' + cat.name + '"?')) return;
        try {
          await SEDB.deleteCategory(cat.id);
          await App.refresh();
        } catch (err) {
          alert('Cannot delete: entries still use this category. Move or delete them first.');
        }
      };
      const rename = document.createElement('button');
      rename.className = 'btn-small';
      rename.textContent = 'Rename';
      rename.onclick = async () => {
        const newName = prompt('New name for "' + cat.name + '":', cat.name);
        if (!newName || newName.trim() === cat.name) return;
        try {
          await SEDB.renameCategory(cat.id, newName.trim());
          await App.refresh();
        } catch (err) {
          alert('A category with that name already exists.');
        }
      };
      li.append(rename, del);
      ul.appendChild(li);
    }
    // also refresh any category <select> options
    App.populateCategorySelects();
  }

  App.populateCategorySelects = function () {
    const opts = state.categories.map(c => `<option value="${c.id}">${c.name}</option>`).join('');
    const fcat = document.getElementById('f-category');
    const cur = fcat.value;
    fcat.innerHTML = opts + '<option value="__new__">+ New category…</option>';
    if ([...fcat.options].some(o => o.value === cur)) fcat.value = cur;
    const fcat2 = document.getElementById('filter-category');
    const cur2 = fcat2.value;
    fcat2.innerHTML = '<option value="">All categories</option>' + opts;
    if ([...fcat2.options].some(o => o.value === cur2)) fcat2.value = cur2;
  };

  document.querySelectorAll('.tab-btn').forEach(btn =>
    btn.addEventListener('click', () => App.showTab(btn.dataset.tab))
  );

  window.App = App;
  App.refresh().catch(err => alert('Failed to start: ' + err.message));
})();
