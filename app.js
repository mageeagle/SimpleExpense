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
  }

  // Stubs — implemented in Tasks 7–9
  function renderHome() { /* Task 9 */ }
  function renderEntries() { /* Task 8 */ }

  document.querySelectorAll('.tab-btn').forEach(btn =>
    btn.addEventListener('click', () => App.showTab(btn.dataset.tab))
  );

  window.App = App;
  App.refresh().catch(err => alert('Failed to start: ' + err.message));
})();
