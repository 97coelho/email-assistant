/* A dedicated sidebar is bound to one tab, never to the last focused window. */
(() => {
  const hosts = new Set(['outlook.office.com', 'outlook.office365.com', 'outlook.live.com', 'outlook.cloud.microsoft']);
  function isOutlook(tab) {
    try { const url = new URL(tab.url); return url.protocol === 'https:' && hosts.has(url.hostname); } catch { return false; }
  }
  function binding(search) {
    const params = new URLSearchParams(search);
    if (!params.has('dedicatedTab') && !params.has('dedicatedWindow')) return null;
    const tabId = Number(params.get('dedicatedTab'));
    const windowId = Number(params.get('dedicatedWindow'));
    if (!/^\d+$/.test(params.get('dedicatedTab') || '') || !/^\d+$/.test(params.get('dedicatedWindow') || '') || !Number.isSafeInteger(tabId) || tabId < 0 || !Number.isSafeInteger(windowId) || windowId < 0) throw new Error('Janela dedicada: vínculo inválido. Crie outra janela de coleta.');
    return {tabId, windowId};
  }
  async function target(api, session, ownerWindowId) {
    if (ownerWindowId !== session.windowId) throw new Error('Janela dedicada: abra o painel na janela de coleta.');
    let tab;
    try { tab = await api.tabs.get(session.tabId); } catch { throw new Error('Janela dedicada: a aba foi fechada. Crie outra janela e liste novamente.'); }
    if (tab.windowId !== session.windowId) throw new Error('Janela dedicada: a aba foi movida. Retorne-a à janela de coleta e liste novamente.');
    if (!isOutlook(tab)) throw new Error('Janela dedicada: a aba saiu do Outlook. Entre na conta e liste novamente.');
    if (!tab.active) throw new Error('Janela dedicada: mantenha a aba do Outlook selecionada nessa janela. Use outra janela para trabalhar.');
    return tab;
  }
  async function create(api, source) {
    if (!isOutlook(source)) throw new Error('Selecione sua aba do Outlook antes de criar a janela dedicada.');
    // Duplicate preserves Firefox container/private context without accessing cookies.
    const tab = await api.tabs.duplicate(source.id, {active: false});
    let win;
    try { win = await api.windows.create({tabId: tab.id, focused: true, type: 'normal', incognito: Boolean(source.incognito)}); }
    catch (error) { await api.tabs.remove(tab.id).catch(() => {}); throw error; }
    const session = {tabId: tab.id, windowId: win.id};
    try {
      await api.sidebarAction.setPanel({windowId: win.id, panel: api.runtime.getURL(`panel.html?dedicatedTab=${tab.id}&dedicatedWindow=${win.id}`)});
    } catch (error) {
      await api.windows.remove(win.id).catch(() => {});
      throw error;
    }
    return session;
  }
  globalThis.emailDedicated = {binding, target, create, isOutlook};
})();
