(() => {
  "use strict";

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const localPreview = ["localhost", "127.0.0.1", ""].includes(window.location.hostname);

  const profiles = {
    maria: { id: "maria", name: "Maria Luisa", partner: "Evelyn", partnerId: "evelyn", initial: "M", avatar: "assets/avatar-maria.jpg" },
    evelyn: { id: "evelyn", name: "Evelyn", partner: "Maria Luisa", partnerId: "maria", initial: "E", avatar: "assets/avatar-evelyn.jpg" },
  };

  const state = {
    user: null,
    letters: [],
    filter: "inbox",
    search: "",
    sort: "newest",
    selectedProfile: null,
    selectedLetterId: null,
    pendingDeleteId: null,
    csrf: "",
    demo: false,
    backendMessage: "",
  };

  function refreshIcons() {
    if (window.lucide) window.lucide.createIcons({ attrs: { "aria-hidden": "true" } });
  }

  function escapeHtml(value = "") {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function dateValue(value) {
    if (!value) return null;
    const normalized = String(value).includes("T") ? value : String(value).replace(" ", "T") + "Z";
    const result = new Date(normalized);
    return Number.isNaN(result.getTime()) ? new Date(value) : result;
  }

  function formatDate(value, full = false) {
    const date = dateValue(value);
    if (!date) return "";
    if (full) {
      return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(date);
    }
    const today = new Date();
    const sameDay = date.toDateString() === today.toDateString();
    if (sameDay) return `Hoje, ${date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
    return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", year: date.getFullYear() === today.getFullYear() ? undefined : "numeric" }).format(date).replace(".", "");
  }

  function avatarHtml(profileId, extraClass = "") {
    const profile = profiles[profileId] || profiles.maria;
    return `<span class="mini-avatar ${extraClass}"><span class="avatar-fallback">${profile.initial}</span><img src="${profile.avatar}" alt="Avatar de ${escapeHtml(profile.name)}" onerror="this.style.display='none'"></span>`;
  }

  function setAvatar(img, profileId) {
    const profile = profiles[profileId] || profiles.maria;
    img.style.display = "block";
    img.src = profile.avatar;
    img.onerror = () => { img.style.display = "none"; };
  }

  function showToast(message, type = "success") {
    const toast = document.createElement("div");
    toast.className = `toast ${type}`;
    toast.innerHTML = `<i data-lucide="${type === "error" ? "circle-alert" : "circle-check"}"></i><span>${escapeHtml(message)}</span>`;
    $("#toastRegion").appendChild(toast);
    refreshIcons();
    window.setTimeout(() => {
      toast.classList.add("out");
      window.setTimeout(() => toast.remove(), 260);
    }, 3200);
  }

  async function api(action, { method = "GET", data } = {}) {
    const options = { method, credentials: "same-origin", headers: { Accept: "application/json" } };
    if (method !== "GET") {
      options.headers["Content-Type"] = "application/json";
      if (state.csrf) options.headers["X-CSRF-Token"] = state.csrf;
      options.body = JSON.stringify(data || {});
    }
    let response;
    try {
      response = await fetch(`api.php?action=${encodeURIComponent(action)}`, options);
    } catch (error) {
      const networkError = new Error("Não consegui alcançar o servidor agora.");
      networkError.code = "NETWORK";
      throw networkError;
    }
    const type = response.headers.get("content-type") || "";
    if (!type.includes("application/json")) {
      const serverError = new Error("A conexão com o banco ainda não foi configurada.");
      serverError.code = "SERVER_UNAVAILABLE";
      throw serverError;
    }
    const payload = await response.json();
    if (!response.ok || payload.ok === false) {
      const error = new Error(payload.message || "Não foi possível concluir esta ação.");
      error.code = payload.code || `HTTP_${response.status}`;
      if (response.status === 401 && action !== "login" && action !== "session") return forceLogout("Sua sessão expirou. Entre novamente.");
      throw error;
    }
    return payload;
  }

  const demoStore = {
    key: "cartas-entre-nos-demo-v1",
    load() {
      const saved = localStorage.getItem(this.key);
      if (saved) return JSON.parse(saved);
      const now = Date.now();
      const sample = [
        {
          id: 1, author_id: "maria", recipient_id: "evelyn", author_name: "Maria Luisa", recipient_name: "Evelyn",
          subject: "Para o nosso começo", body: "Quero que este seja o nosso cantinho: um lugar onde cada palavra possa ficar guardada, esperando o momento certo de ser lida.\n\nQue nunca nos faltem cartas, carinho e histórias para contar. ♡",
          parent_id: null, parent_subject: null, created_at: new Date(now - 1000 * 60 * 47).toISOString(), updated_at: new Date(now - 1000 * 60 * 47).toISOString(), read_at: null,
          is_archived: 0, is_favorite: 0, reply_count: 0, replied_at: null,
        },
        {
          id: 2, author_id: "evelyn", recipient_id: "maria", author_name: "Evelyn", recipient_name: "Maria Luisa",
          subject: "Um lugar só nosso", body: "Algumas lembranças cabem em fotografias. Outras precisam de palavras. Fiz este lugar para que a gente possa guardar as duas coisas que mais importam: o que sentimos e o tempo que dividimos.",
          parent_id: null, parent_subject: null, created_at: new Date(now - 1000 * 60 * 60 * 30).toISOString(), updated_at: new Date(now - 1000 * 60 * 60 * 30).toISOString(), read_at: new Date(now - 1000 * 60 * 60 * 25).toISOString(),
          is_archived: 0, is_favorite: 1, reply_count: 1, replied_at: new Date(now - 1000 * 60 * 60 * 20).toISOString(),
        },
        {
          id: 3, author_id: "maria", recipient_id: "evelyn", author_name: "Maria Luisa", recipient_name: "Evelyn",
          subject: "Re: Um lugar só nosso", body: "Então vamos preencher este lugar devagarinho, uma carta de cada vez. Eu amei a ideia — e amo ter um pedacinho nosso para voltar sempre.",
          parent_id: 2, parent_subject: "Um lugar só nosso", created_at: new Date(now - 1000 * 60 * 60 * 20).toISOString(), updated_at: new Date(now - 1000 * 60 * 60 * 20).toISOString(), read_at: null,
          is_archived: 0, is_favorite: 0, reply_count: 0, replied_at: null,
        },
      ];
      localStorage.setItem(this.key, JSON.stringify(sample));
      return sample;
    },
    save(letters) { localStorage.setItem(this.key, JSON.stringify(letters)); },
  };

  async function demoAction(action, data = {}) {
    const letters = demoStore.load();
    const currentId = state.user.id;
    const find = () => letters.find((letter) => Number(letter.id) === Number(data.id));
    if (action === "list") return { letters };
    if (action === "create_letter") {
      const parent = data.parent_id ? letters.find((item) => Number(item.id) === Number(data.parent_id)) : null;
      const now = new Date().toISOString();
      const letter = {
        id: Math.max(0, ...letters.map((item) => Number(item.id))) + 1,
        author_id: currentId, recipient_id: state.user.partner_id, author_name: state.user.name, recipient_name: state.user.partner_name,
        subject: data.subject, body: data.body, parent_id: parent ? parent.id : null, parent_subject: parent ? parent.subject : null,
        created_at: now, updated_at: now, read_at: null, is_archived: 0, is_favorite: 0, reply_count: 0, replied_at: null,
      };
      letters.push(letter);
      if (parent) { parent.reply_count = Number(parent.reply_count || 0) + 1; parent.replied_at = now; }
      demoStore.save(letters);
      return { letter };
    }
    const letter = find();
    if (!letter) throw new Error("Carta não encontrada.");
    if (action === "update_letter") {
      letter.subject = data.subject; letter.body = data.body; letter.updated_at = new Date().toISOString();
    } else if (action === "toggle_favorite") {
      letter.is_favorite = letter.is_favorite ? 0 : 1;
    } else if (action === "toggle_archive") {
      letter.is_archived = letter.is_archived ? 0 : 1;
    } else if (action === "delete_letter") {
      const index = letters.indexOf(letter); letters.splice(index, 1);
    } else if (action === "mark_read") {
      letter.read_at ||= new Date().toISOString();
    }
    demoStore.save(letters);
    return { letter };
  }

  async function action(actionName, data = {}) {
    if (state.demo) return demoAction(actionName, data);
    return api(actionName, { method: actionName === "list" ? "GET" : "POST", data });
  }

  async function initialize() {
    prepareAvatarFallbacks();
    bindEvents();
    refreshIcons();
    try {
      const session = await api("session");
      state.csrf = session.csrf || "";
      if (session.user) {
        state.user = normalizeUser(session.user);
        await enterDashboard();
      } else {
        showLogin();
      }
    } catch (error) {
      if (localPreview && ["NETWORK", "SERVER_UNAVAILABLE"].includes(error.code)) {
        state.demo = true;
        const demoUser = sessionStorage.getItem("cartas-demo-user");
        if (demoUser && profiles[demoUser]) {
          state.user = normalizeUser(profiles[demoUser]);
          await enterDashboard();
        } else {
          showLogin();
        }
      } else {
        state.backendMessage = error.message;
        showLogin();
      }
    } finally {
      window.setTimeout(() => $("#loadingScreen").classList.add("fade-out"), 260);
      window.setTimeout(() => $("#loadingScreen").classList.add("hidden"), 780);
    }
  }

  function normalizeUser(user) {
    const local = profiles[user.id] || {};
    return {
      id: user.id,
      name: user.name || local.name,
      partner_id: user.partner_id || local.partnerId,
      partner_name: user.partner_name || local.partner,
      initial: local.initial,
      avatar: local.avatar,
    };
  }

  function prepareAvatarFallbacks() {
    $$('[data-avatar]').forEach((img) => {
      img.onerror = () => { img.style.display = "none"; };
    });
  }

  function showLogin() {
    $("#dashboard").classList.add("hidden");
    $("#loginScreen").classList.remove("hidden");
    document.body.removeAttribute("data-user");
  }

  async function enterDashboard() {
    document.body.dataset.user = state.user.id;
    $("#loginScreen").classList.add("hidden");
    $("#dashboard").classList.remove("hidden");
    closeAllModals();
    hydrateProfileUi();
    await loadLetters();
  }

  function hydrateProfileUi() {
    const profile = profiles[state.user.id];
    $("#sideName").textContent = state.user.name;
    $("#sideInitial").textContent = profile.initial;
    setAvatar($("#sideAvatar"), state.user.id);
    const hour = new Date().getHours();
    const salutation = hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
    $("#greeting").textContent = `${salutation}, ${state.user.name}`;
    $("#todayLabel").textContent = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "2-digit", month: "long" }).format(new Date());
    $("#recipientName").textContent = state.user.partner_name;
  }

  async function loadLetters() {
    try {
      const response = await action("list");
      state.letters = (response.letters || []).map((letter) => ({
        ...letter,
        id: Number(letter.id),
        parent_id: letter.parent_id ? Number(letter.parent_id) : null,
        is_archived: Number(letter.is_archived || 0),
        is_favorite: Number(letter.is_favorite || 0),
        reply_count: Number(letter.reply_count || 0),
      }));
      renderDashboard();
    } catch (error) {
      showToast(error.message, "error");
    }
  }

  function getVisibleLetters() {
    const query = state.search.trim().toLocaleLowerCase("pt-BR");
    let letters = state.letters.filter((letter) => {
      const incoming = letter.recipient_id === state.user.id;
      if (state.filter === "inbox") return incoming && !letter.is_archived;
      if (state.filter === "sent") return !incoming && !letter.is_archived;
      if (state.filter === "favorites") return incoming && letter.is_favorite && !letter.is_archived;
      if (state.filter === "archived") return Boolean(letter.is_archived);
      return true;
    });
    if (query) {
      letters = letters.filter((letter) => `${letter.subject} ${letter.body} ${letter.author_name} ${letter.recipient_name}`.toLocaleLowerCase("pt-BR").includes(query));
    }
    return letters.sort((a, b) => {
      const delta = dateValue(b.created_at) - dateValue(a.created_at);
      return state.sort === "newest" ? delta : -delta;
    });
  }

  function renderDashboard() {
    const unread = state.letters.filter((letter) => letter.recipient_id === state.user.id && !letter.read_at && !letter.is_archived).length;
    const sent = state.letters.filter((letter) => letter.author_id === state.user.id).length;
    const favorites = state.letters.filter((letter) => letter.recipient_id === state.user.id && letter.is_favorite).length;
    $("#unreadCount").textContent = unread;
    $("#sentCount").textContent = sent;
    $("#favoriteCount").textContent = favorites;
    $("#unreadBadge").textContent = unread;
    $("#mobileUnreadBadge").textContent = unread;
    $("#unreadBadge").classList.toggle("hidden", unread === 0);
    $("#mobileUnreadBadge").classList.toggle("hidden", unread === 0);
    $("#headerMessage").textContent = unread ? `${unread} ${unread === 1 ? "carta não lida" : "cartas não lidas"}.` : "Nenhuma carta não lida.";
    updateFilterUi();
    renderLetters();
  }

  const sectionCopy = {
    inbox: ["", "Recebidas"],
    sent: ["", "Enviadas"],
    favorites: ["", "Favoritas"],
    archived: ["", "Arquivadas"],
  };

  function updateFilterUi() {
    const copy = sectionCopy[state.filter];
    $("#sectionKicker").textContent = copy[0];
    $("#sectionTitle").textContent = copy[1];
    $$('[data-filter]').forEach((button) => button.classList.toggle("active", button.dataset.filter === state.filter));
  }

  function renderLetters() {
    const letters = getVisibleLetters();
    const grid = $("#lettersGrid");
    grid.innerHTML = letters.map(letterCardHtml).join("");
    grid.classList.toggle("hidden", letters.length === 0);
    $("#emptyState").classList.toggle("hidden", letters.length > 0);
    if (!letters.length) {
      const searching = Boolean(state.search.trim());
      $("#emptyTitle").textContent = searching ? "Nenhuma lembrança encontrada" : "Nenhuma carta por aqui";
      $("#emptyText").textContent = searching ? "Tente outra busca." : "As cartas aparecerão aqui.";
    }
    refreshIcons();
  }

  function letterCardHtml(letter) {
    const incoming = letter.recipient_id === state.user.id;
    const otherId = incoming ? letter.author_id : letter.recipient_id;
    const unread = incoming && !letter.read_at;
    const statuses = [];
    if (unread) statuses.push('<em class="status-chip unread"><i data-lucide="sparkles"></i>Não lida</em>');
    if (!incoming && letter.reply_count > 0) statuses.push('<em class="status-chip replied"><i data-lucide="reply"></i>Respondida</em>');
    else if (!incoming && letter.read_at) statuses.push('<em class="status-chip read"><i data-lucide="check-check"></i>Lida</em>');
    const favoriteAction = incoming ? `<button class="card-action ${letter.is_favorite ? "favorite" : ""}" data-action="favorite" data-id="${letter.id}" title="${letter.is_favorite ? "Desfavoritar" : "Favoritar"}" aria-label="${letter.is_favorite ? "Desfavoritar" : "Favoritar"}"><i data-lucide="heart"></i></button>` : "";
    const editAction = !incoming ? `<button class="card-action" data-action="edit" data-id="${letter.id}" title="Editar" aria-label="Editar"><i data-lucide="pencil"></i></button>` : "";
    const parent = letter.parent_id ? `<div class="parent-pill"><i data-lucide="corner-up-left"></i><span>Resposta a “${escapeHtml(letter.parent_subject || "outra carta")}”</span></div>` : "";
    return `
      <article class="letter-card ${unread ? "unread" : ""}">
        <div class="letter-card-top">
          <div class="sender-row">${avatarHtml(otherId)}<span class="sender-copy"><small>${incoming ? "De" : "Para"}</small><strong>${escapeHtml(incoming ? letter.author_name : letter.recipient_name)}</strong></span></div>
          <div class="card-statuses">${statuses.join("")}</div>
        </div>
        <h4>${escapeHtml(letter.subject)}</h4>
        <p class="letter-preview">${escapeHtml(letter.body).replaceAll("\n", " ")}</p>
        ${parent}
        <footer class="letter-card-footer">
          <time class="letter-date">${formatDate(letter.created_at)}</time>
          <div class="letter-actions">
            ${favoriteAction}${editAction}
            <button class="card-action" data-action="archive" data-id="${letter.id}" title="${letter.is_archived ? "Desarquivar" : "Arquivar"}" aria-label="${letter.is_archived ? "Desarquivar" : "Arquivar"}"><i data-lucide="${letter.is_archived ? "archive-restore" : "archive"}"></i></button>
            <button class="card-action danger" data-action="delete" data-id="${letter.id}" title="Remover" aria-label="Remover"><i data-lucide="trash-2"></i></button>
            <button class="open-letter-button" data-action="open" data-id="${letter.id}">${unread ? "Abrir carta" : "Ler novamente"}</button>
          </div>
        </footer>
      </article>`;
  }

  function openPasswordModal(profileId) {
    state.selectedProfile = profileId;
    const profile = profiles[profileId];
    document.body.dataset.user = profileId;
    $("#passwordTitle").textContent = profile.name;
    $("#passwordInitial").textContent = profile.initial;
    setAvatar($("#passwordAvatar"), profileId);
    $("#passwordInput").value = "";
    $("#loginError").classList.add("hidden");
    $("#passwordModal").classList.remove("hidden");
    window.setTimeout(() => $("#passwordInput").focus(), 150);
  }

  async function submitLogin(event) {
    event.preventDefault();
    const button = $("#loginSubmit");
    const errorLabel = $("#loginError");
    button.disabled = true;
    errorLabel.classList.add("hidden");
    try {
      if (state.backendMessage && !state.demo) throw new Error(state.backendMessage);
      let response;
      if (state.demo) {
        const passwords = { maria: "0303", evelyn: "1008" };
        if ($("#passwordInput").value !== passwords[state.selectedProfile]) throw new Error("Essa senha não está certa. Tente novamente.");
        response = { user: profiles[state.selectedProfile], csrf: "demo" };
        sessionStorage.setItem("cartas-demo-user", state.selectedProfile);
      } else {
        response = await api("login", { method: "POST", data: { profile_id: state.selectedProfile, password: $("#passwordInput").value } });
      }
      state.csrf = response.csrf || state.csrf;
      state.user = normalizeUser(response.user);
      state.filter = "inbox";
      await enterDashboard();
      showToast(`Olá, ${state.user.name}.`);
    } catch (error) {
      errorLabel.textContent = error.message;
      errorLabel.classList.remove("hidden");
      $("#passwordInput").select();
    } finally {
      button.disabled = false;
    }
  }

  async function forceLogout(message = "") {
    state.user = null;
    state.letters = [];
    state.csrf = "";
    sessionStorage.removeItem("cartas-demo-user");
    showLogin();
    if (message) showToast(message, "error");
    return Promise.reject(new Error(message || "Sessão encerrada."));
  }

  async function logout() {
    try { if (!state.demo) await api("logout", { method: "POST" }); } catch (_) { /* A interface pode sair mesmo se a conexão falhar. */ }
    await forceLogout("").catch(() => {});
  }

  function openCompose({ edit = null, reply = null } = {}) {
    $("#letterIdInput").value = edit ? edit.id : "";
    $("#parentIdInput").value = reply ? reply.id : edit?.parent_id || "";
    $("#subjectInput").value = edit ? edit.subject : reply ? `Re: ${reply.subject.replace(/^Re:\s*/i, "")}` : "";
    $("#bodyInput").value = edit ? edit.body : "";
    $("#composeEyebrow").textContent = "";
    $("#composeTitle").innerHTML = edit ? "Editar carta" : reply ? `Responder para <span>${escapeHtml(state.user.partner_name)}</span>` : `Nova carta para <span>${escapeHtml(state.user.partner_name)}</span>`;
    $("#sendButton").innerHTML = edit ? '<i data-lucide="save"></i><span>Salvar alterações</span>' : '<i data-lucide="send"></i><span>Enviar carta</span>';
    const referenceLetter = reply || (edit?.parent_id ? state.letters.find((item) => item.id === edit.parent_id) : null);
    $("#replyReference").classList.toggle("hidden", !referenceLetter);
    if (referenceLetter) $("#replySubject").textContent = referenceLetter.subject;
    updateCounters();
    $("#composeModal").classList.remove("hidden");
    refreshIcons();
    window.setTimeout(() => $("#subjectInput").focus(), 120);
  }

  async function submitCompose(event) {
    event.preventDefault();
    const id = Number($("#letterIdInput").value) || null;
    const data = {
      id,
      parent_id: Number($("#parentIdInput").value) || null,
      subject: $("#subjectInput").value.trim(),
      body: $("#bodyInput").value.trim(),
    };
    if (!data.subject || !data.body) return showToast("Escreva o assunto e a carta antes de enviar.", "error");
    const button = $("#sendButton");
    button.disabled = true;
    try {
      await action(id ? "update_letter" : "create_letter", data);
      closeModal($("#composeModal"));
      await loadLetters();
      showToast(id ? "Carta atualizada." : "Carta enviada.");
    } catch (error) {
      showToast(error.message, "error");
    } finally {
      button.disabled = false;
    }
  }

  function updateCounters() {
    $("#subjectCount").textContent = $("#subjectInput").value.length;
    $("#bodyCount").textContent = $("#bodyInput").value.length;
  }

  function openLetter(id) {
    const letter = state.letters.find((item) => item.id === Number(id));
    if (!letter) return;
    state.selectedLetterId = letter.id;
    const incoming = letter.recipient_id === state.user.id;
    const otherId = incoming ? letter.author_id : letter.recipient_id;
    const other = profiles[otherId];
    $("#letterAuthorInitial").textContent = other.initial;
    setAvatar($("#letterAuthorAvatar"), otherId);
    $("#letterAuthorName").textContent = incoming ? letter.author_name : `Você, para ${letter.recipient_name}`;
    $("#letterFullDate").textContent = formatDate(letter.created_at, true);
    $("#viewLetterTitle").textContent = letter.subject;
    $("#letterBody").textContent = letter.body;
    $("#editedLabel").classList.toggle("hidden", String(letter.updated_at) === String(letter.created_at));
    $("#parentContext").classList.toggle("hidden", !letter.parent_id);
    if (letter.parent_id) $("#parentContextSubject").textContent = letter.parent_subject || "outra carta";
    const replies = state.letters.filter((item) => item.parent_id === letter.id);
    $("#linkedReplies").classList.toggle("hidden", replies.length === 0);
    $("#linkedRepliesList").innerHTML = replies.map((reply) => `<div class="linked-reply-item"><span><small>${escapeHtml(reply.author_name)} · ${formatDate(reply.created_at)}</small><strong>${escapeHtml(reply.subject)}</strong></span><button type="button" data-linked-id="${reply.id}">Abrir</button></div>`).join("");
    $("#recipientActions").classList.toggle("hidden", !incoming);
    $("#authorStatus").classList.toggle("hidden", incoming);
    if (incoming) {
      const favoriteButton = $("#favoriteLetterButton");
      favoriteButton.classList.toggle("active", Boolean(letter.is_favorite));
      favoriteButton.innerHTML = `<i data-lucide="heart"></i><span>${letter.is_favorite ? "Favoritada" : "Favoritar"}</span>`;
      const readButton = $("#markReadButton");
      readButton.disabled = Boolean(letter.read_at);
      readButton.innerHTML = letter.read_at ? `<i data-lucide="check-check"></i><span>Lida em ${formatDate(letter.read_at)}</span>` : '<i data-lucide="check"></i><span>Pronto, eu li</span>';
    } else {
      const statuses = [];
      statuses.push(letter.read_at ? `<em class="status-chip read"><i data-lucide="check-check"></i>Lida em ${formatDate(letter.read_at)}</em>` : '<em class="status-chip"><i data-lucide="clock-3"></i>Ainda não lida</em>');
      if (letter.reply_count > 0) statuses.push(`<em class="status-chip replied"><i data-lucide="reply"></i>Respondida em ${formatDate(letter.replied_at)}</em>`);
      $("#authorStatus").innerHTML = statuses.join("");
    }
    $("#letterModal").classList.remove("hidden");
    refreshIcons();
  }

  async function toggleFavorite(id) {
    try {
      await action("toggle_favorite", { id });
      await loadLetters();
      if (!$("#letterModal").classList.contains("hidden")) openLetter(id);
      const letter = state.letters.find((item) => item.id === Number(id));
      showToast(letter?.is_favorite ? "Carta guardada no coração." : "Carta removida dos favoritos.");
    } catch (error) { showToast(error.message, "error"); }
  }

  async function toggleArchive(id) {
    try {
      const before = state.letters.find((item) => item.id === Number(id));
      await action("toggle_archive", { id });
      closeModal($("#letterModal"));
      await loadLetters();
      showToast(before?.is_archived ? "Carta devolvida à caixa." : "Carta arquivada.");
    } catch (error) { showToast(error.message, "error"); }
  }

  async function markRead() {
    const id = state.selectedLetterId;
    try {
      await action("mark_read", { id });
      await loadLetters();
      openLetter(id);
      showToast("Pronto — ela poderá ver que você leu.");
    } catch (error) { showToast(error.message, "error"); }
  }

  function requestDelete(id) {
    state.pendingDeleteId = Number(id);
    $("#confirmModal").classList.remove("hidden");
  }

  async function confirmDelete() {
    if (!state.pendingDeleteId) return;
    const button = $("#confirmDeleteButton");
    button.disabled = true;
    try {
      await action("delete_letter", { id: state.pendingDeleteId });
      closeAllModals();
      await loadLetters();
      showToast("A carta foi removida da sua conta.");
    } catch (error) { showToast(error.message, "error"); }
    finally { button.disabled = false; state.pendingDeleteId = null; }
  }

  function closeModal(modal) {
    if (!modal) return;
    modal.classList.add("hidden");
  }
  function closeAllModals() { $$(".modal-backdrop").forEach((modal) => modal.classList.add("hidden")); }

  function bindEvents() {
    $$(".profile-card").forEach((button) => button.addEventListener("click", () => openPasswordModal(button.dataset.profile)));
    $("#loginForm").addEventListener("submit", submitLogin);
    $("#togglePassword").addEventListener("click", () => {
      const input = $("#passwordInput");
      input.type = input.type === "password" ? "text" : "password";
      $("#togglePassword").innerHTML = `<i data-lucide="${input.type === "password" ? "eye" : "eye-off"}"></i>`;
      refreshIcons();
    });
    $$('[data-close-modal]').forEach((button) => button.addEventListener("click", () => closeModal(button.closest(".modal-backdrop"))));
    $$(".modal-backdrop").forEach((backdrop) => backdrop.addEventListener("mousedown", (event) => { if (event.target === backdrop) closeModal(backdrop); }));
    document.addEventListener("keydown", (event) => { if (event.key === "Escape") closeAllModals(); });
    $$('[data-filter]').forEach((button) => button.addEventListener("click", () => {
      state.filter = button.dataset.filter; state.search = ""; $("#searchInput").value = ""; renderDashboard();
    }));
    $("#searchInput").addEventListener("input", (event) => { state.search = event.target.value; renderLetters(); });
    $("#sortSelect").addEventListener("change", (event) => { state.sort = event.target.value; renderLetters(); });
    ["#newLetterButton", "#mobileComposeButton", "#emptyComposeButton"].forEach((selector) => $(selector).addEventListener("click", () => openCompose()));
    ["#logoutButton", "#mobileLogoutButton"].forEach((selector) => $(selector).addEventListener("click", logout));
    $("#lettersGrid").addEventListener("click", (event) => {
      const button = event.target.closest("[data-action]");
      if (!button) return;
      const id = Number(button.dataset.id);
      const letter = state.letters.find((item) => item.id === id);
      if (button.dataset.action === "open") openLetter(id);
      if (button.dataset.action === "favorite") toggleFavorite(id);
      if (button.dataset.action === "edit" && letter) openCompose({ edit: letter });
      if (button.dataset.action === "archive") toggleArchive(id);
      if (button.dataset.action === "delete") requestDelete(id);
    });
    $("#composeForm").addEventListener("submit", submitCompose);
    $("#subjectInput").addEventListener("input", updateCounters);
    $("#bodyInput").addEventListener("input", updateCounters);
    $("#removeReplyLink").addEventListener("click", () => { $("#parentIdInput").value = ""; $("#replyReference").classList.add("hidden"); });
    $("#favoriteLetterButton").addEventListener("click", () => toggleFavorite(state.selectedLetterId));
    $("#replyLetterButton").addEventListener("click", () => {
      const letter = state.letters.find((item) => item.id === state.selectedLetterId);
      closeModal($("#letterModal"));
      if (letter) openCompose({ reply: letter });
    });
    $("#markReadButton").addEventListener("click", markRead);
    $("#linkedRepliesList").addEventListener("click", (event) => {
      const button = event.target.closest("[data-linked-id]");
      if (button) openLetter(Number(button.dataset.linkedId));
    });
    $("#confirmDeleteButton").addEventListener("click", confirmDelete);
  }

  document.addEventListener("DOMContentLoaded", initialize);
})();
