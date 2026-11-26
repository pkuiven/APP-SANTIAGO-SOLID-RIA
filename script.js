
document.addEventListener("DOMContentLoaded", () => {

  // ELEMENTOS
  const registerSection = document.getElementById("registerSection");
  const dashboard = document.getElementById("dashboard");

  const registerForm = document.getElementById("registerForm");
  const callForm = document.getElementById("callForm");

  const callsList = document.getElementById("callsList");
  const statusFilter = document.getElementById("statusFilter");

  const totalCalls = document.getElementById("totalCalls");
  const completedCalls = document.getElementById("completedCalls");

  // ARMAZENAMENTO
  let user = JSON.parse(localStorage.getItem("conectaUser")) || null;

  let calls = JSON.parse(localStorage.getItem("conectaCalls")) || [];

  // MAPA
  let map;
  let markers = [];

  // UTILITÁRIOS
  function saveData() {
    localStorage.setItem("conectaCalls", JSON.stringify(calls));
  }

  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[char]);
  }

  function refreshIcons() {
    if (window.lucide) {
      lucide.createIcons();
    }
  }

  function formatDate(date) {
    return new Date(date).toLocaleDateString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric"
    });
  }

  // INICIALIZAÇÃO
  function init() {
    if (user) {
      showDashboard();
    } else {
      showRegister();
    }

    refreshIcons();
  }

  function showRegister() {
    registerSection.classList.remove("hidden");
    dashboard.classList.add("hidden");
  }

  function showDashboard() {
    registerSection.classList.add("hidden");
    dashboard.classList.remove("hidden");

    document.getElementById("welcomeName").textContent =
      user.name.split(" ")[0];

    renderCalls();
    updateStats();

    initializeMap();

    setTimeout(() => {
      if (map) map.invalidateSize();
    }, 200);
  }

  // CADASTRO DO USUÁRIO
  registerForm.addEventListener("submit", event => {
    event.preventDefault();

    const name = document.getElementById("userName").value.trim();
    const email = document.getElementById("userEmail").value.trim();
    const neighborhood = document.getElementById("userNeighborhood").value.trim();

    if (!name || !email || !neighborhood) {
      alert("Preencha todos os campos.");
      return;
    }

    user = {
      id: Date.now().toString(),
      name,
      email,
      neighborhood
    };

    localStorage.setItem("conectaUser", JSON.stringify(user));

    showDashboard();
  });

  // SAIR
  document.getElementById("logoutBtn").addEventListener("click", () => {
    if (!confirm("Deseja realmente sair da sua conta?")) return;

    user = null;
    localStorage.removeItem("conectaUser");

    showRegister();
  });

  // CRIAR PEDIDO
  callForm.addEventListener("submit", event => {
    event.preventDefault();

    const newCall = {
      id: Date.now().toString(),
      title: document.getElementById("callTitle").value.trim(),
      category: document.getElementById("callCategory").value,
      description: document.getElementById("callDescription").value.trim(),
      location: document.getElementById("callLocation").value.trim(),

      author: user.name,
      authorId: user.id,

      status: "open",
      acceptedBy: null,

      latitude: null,
      longitude: null,

      createdAt: new Date().toISOString()
    };

    if (
      !newCall.title ||
      !newCall.category ||
      !newCall.description ||
      !newCall.location
    ) {
      alert("Preencha todos os campos do pedido.");
      return;
    }

    // TENTA OBTER A LOCALIZAÇÃO
    function finishCreation() {
      calls.unshift(newCall);

      saveData();
      callForm.reset();

      renderCalls();
      updateStats();
      updateMap();

      alert("Pedido publicado com sucesso!");
    }

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        position => {
          newCall.latitude = position.coords.latitude;
          newCall.longitude = position.coords.longitude;

          finishCreation();
        },
        () => {
          // O PEDIDO TAMBÉM PODE SER CRIADO SEM GPS
          finishCreation();
        },
        {
          enableHighAccuracy: true,
          timeout: 8000
        }
      );
    } else {
      finishCreation();
    }
  });

  // ATUALIZAR ESTATÍSTICAS
  function updateStats() {
    totalCalls.textContent = calls.length;

    completedCalls.textContent = calls.filter(
      call => call.status === "done"
    ).length;
  }

  // STATUS
  function getStatus(status) {
    const statuses = {
      open: {
        label: "Aberto",
        class: "status-open"
      },

      accepted: {
        label: "Em andamento",
        class: "status-accepted"
      },

      done: {
        label: "Concluído",
        class: "status-done"
      }
    };

    return statuses[status] || statuses.open;
  }

  // RENDERIZAR PEDIDOS
  function renderCalls() {
    const filter = statusFilter.value;

    const filteredCalls = calls.filter(call => {
      return filter === "all" || call.status === filter;
    });

    if (filteredCalls.length === 0) {
      callsList.innerHTML = `
        <div class="empty-state">
          <i data-lucide="inbox"></i>
          <h4>Nenhum pedido encontrado</h4>
          <p>
            Não há pedidos nesta categoria no momento.
            Que tal publicar o primeiro?
          </p>
        </div>
      `;

      refreshIcons();
      return;
    }

    callsList.innerHTML = filteredCalls.map(call => {

      const status = getStatus(call.status);

      let actionButton = "";

      if (call.status === "open") {

        if (call.authorId === user.id) {
          actionButton = `
            <p class="accepted-info">
              Este pedido foi publicado por você.
            </p>
          `;
        } else {
          actionButton = `
            <button class="accept-btn" data-action="accept" data-id="${escapeHTML(call.id)}">
              <i data-lucide="hand-heart"></i>
              Quero ajudar
            </button>
          `;
        }

      } else if (call.status === "accepted") {

        const isHelper = call.acceptedBy === user.id;
        const isAuthor = call.authorId === user.id;

        if (isHelper || isAuthor) {
          actionButton = `
            <p class="accepted-info">
              <i data-lucide="user-check"></i>
              Em andamento por ${escapeHTML(
                calls.find(item => item.id === call.id)?.acceptedName || "um voluntário"
              )}.
            </p>

            ${isHelper ? `
              <button class="complete-btn" data-action="complete" data-id="${escapeHTML(call.id)}">
                <i data-lucide="check-circle-2"></i>
                Concluir pedido
              </button>
            ` : ""}
          `;
        } else {
          actionButton = `
            <p class="accepted-info">
              Este pedido já está recebendo ajuda.
            </p>
          `;
        }

      } else {
        actionButton = `
          <p class="completed-info">
            <i data-lucide="check-circle-2"></i>
            Este pedido foi concluído.
          </p>
        `;
      }

      return `
        <article class="call-card">

          <div class="call-card-top">
            <span class="category-tag">
              ${escapeHTML(call.category)}
            </span>

            <span class="status ${status.class}">
              ${status.label}
            </span>
          </div>

          <h4>${escapeHTML(call.title)}</h4>

          <p class="call-description">
            ${escapeHTML(call.description)}
          </p>

          <div class="call-meta">
            <span>
              <i data-lucide="map-pin"></i>
              ${escapeHTML(call.location)}
            </span>

            <span>
              <i data-lucide="user"></i>
              ${escapeHTML(call.author)}
            </span>
          </div>

          <p class="call-date">
            Publicado em ${formatDate(call.createdAt)}
          </p>

          ${actionButton}

        </article>
      `;

    }).join("");

    refreshIcons();
  }

  // FILTRO
  statusFilter.addEventListener("change", renderCalls);

  // ACEITAR E CONCLUIR PEDIDOS
  callsList.addEventListener("click", event => {

    const button = event.target.closest("button[data-action]");

    if (!button) return;

    const id = button.dataset.id;
    const action = button.dataset.action;

    const call = calls.find(item => item.id === id);

    if (!call) return;

    if (action === "accept") {

      if (call.status !== "open" || call.authorId === user.id) {
        return;
      }

      if (!confirm("Deseja aceitar este pedido de ajuda?")) return;

      call.status = "accepted";
      call.acceptedBy = user.id;
      call.acceptedName = user.name;

    }

    if (action === "complete") {

      if (
        call.status !== "accepted" ||
        call.acceptedBy !== user.id
      ) {
        return;
      }

      if (!confirm("Deseja marcar este pedido como concluído?")) return;

      call.status = "done";
    }

    saveData();
    renderCalls();
    updateStats();
    updateMap();
  });

  // INICIALIZAR MAPA
  function initializeMap() {

    if (map) {
      updateMap();
      return;
    }

    map = L.map("map").setView([-14.235, -51.9253], 4);

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19
    }).addTo(map);

    updateMap();
  }

  // ATUALIZAR MARCADORES
  function updateMap() {

    if (!map) return;

    markers.forEach(marker => map.removeLayer(marker));
    markers = [];

    const locatedCalls = calls.filter(call => {
      return (
        call.latitude !== null &&
        call.longitude !== null
      );
    });

    locatedCalls.forEach((call, index) => {

      const markerIcon = L.divIcon({
        className: "custom-marker-wrap",
        html: `<div class="custom-marker">${index + 1}</div>`,
        iconSize: [33, 33],
        iconAnchor: [16, 33]
      });

      const marker = L.marker(
        [call.latitude, call.longitude],
        { icon: markerIcon }
      ).addTo(map);

      marker.bindPopup(`
        <div class="popup-content">
          <strong>${escapeHTML(call.title)}</strong>
          <p>${escapeHTML(call.category)}</p>
          <p>${escapeHTML(call.location)}</p>
          <p>Status: ${getStatus(call.status).label}</p>
        </div>
      `);

      markers.push(marker);
    });

    if (markers.length > 0) {
      const group = L.featureGroup(markers);
      map.fitBounds(group.getBounds(), {
        padding: [40, 40],
        maxZoom: 14
      });
    }
  }

  // LIMPAR DADOS
  document.getElementById("clearDataBtn").addEventListener("click", () => {

    const confirmed = confirm(
      "Tem certeza? Todos os pedidos salvos neste navegador serão apagados."
    );

    if (!confirmed) return;

    calls = [];

    saveData();
    renderCalls();
    updateStats();
    updateMap();

    alert("Dados removidos com sucesso.");
  });

  // INICIAR APLICAÇÃO
  init();

});
