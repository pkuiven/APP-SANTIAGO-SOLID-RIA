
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

    const welcomeAvatar = document.getElementById("welcomeAvatar");
    welcomeAvatar.innerHTML = user.photo
      ? `<img src="${user.photo}" alt="Foto de perfil de ${escapeHTML(user.name)}">`
      : '<i data-lucide="user-round"></i>';

    renderCalls();
    updateStats();

    initializeMap();

    setTimeout(() => {
      if (map) map.invalidateSize();
    }, 200);
  }

  // FOTO DE PERFIL: REDUZ A IMAGEM ANTES DE SALVAR NO NAVEGADOR
  let profilePhotoData = null;

  function compressImage(file) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type.startsWith("image/")) {
        reject(new Error("Selecione um arquivo de imagem válido."));
        return;
      }

      const reader = new FileReader();
      reader.onload = () => {
        const image = new Image();
        image.onload = () => {
          const maxSize = 320;
          const scale = Math.min(1, maxSize / Math.max(image.width, image.height));
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(image.width * scale));
          canvas.height = Math.max(1, Math.round(image.height * scale));
          const context = canvas.getContext("2d");
          context.drawImage(image, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL("image/jpeg", 0.72));
        };
        image.onerror = () => reject(new Error("Não foi possível abrir essa imagem."));
        image.src = reader.result;
      };
      reader.onerror = () => reject(new Error("Não foi possível ler o arquivo."));
      reader.readAsDataURL(file);
    });
  }

  const photoInput = document.getElementById("userPhoto");
  const photoPreview = document.getElementById("photoPreview");

  photoInput.addEventListener("change", async () => {
    const file = photoInput.files[0];
    if (!file) {
      profilePhotoData = null;
      photoPreview.innerHTML = '<i data-lucide="user-round"></i>';
      refreshIcons();
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      alert("A imagem deve ter no máximo 5 MB.");
      photoInput.value = "";
      return;
    }

    try {
      profilePhotoData = await compressImage(file);
      photoPreview.innerHTML = `<img src="${profilePhotoData}" alt="Prévia da foto de perfil">`;
    } catch (error) {
      alert(error.message);
      photoInput.value = "";
      profilePhotoData = null;
    }
  });

  // CADASTRO DO USUÁRIO
  registerForm.addEventListener("submit", event => {
    event.preventDefault();

    const name = document.getElementById("userName").value.trim();
    const email = document.getElementById("userEmail").value.trim();
    const neighborhood = document.getElementById("userNeighborhood").value.trim();

    if (!name || !email || !neighborhood) {
      alert("Preencha todos os campos obrigatórios.");
      return;
    }

    user = {
      id: Date.now().toString(),
      name,
      email,
      neighborhood,
      photo: profilePhotoData
    };

    try {
      localStorage.setItem("conectaUser", JSON.stringify(user));
    } catch (error) {
      alert("Não foi possível salvar os dados. Tente escolher uma foto menor.");
      return;
    }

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

    const selectedCategories = [...document.querySelectorAll('input[name="callCategory"]:checked')]
      .map(input => input.value);
    const street = document.getElementById("callStreet").value.trim();
    const houseNumber = document.getElementById("callHouseNumber").value.trim();
    const neighborhood = document.getElementById("callNeighborhood").value.trim();

    const newCall = {
      id: Date.now().toString(),
      title: document.getElementById("callTitle").value.trim(),
      category: selectedCategories,
      description: document.getElementById("callDescription").value.trim(),
      // Endereço completo é armazenado localmente, mas não aparece nos cartões públicos.
      street,
      houseNumber,
      neighborhood,
      location: neighborhood,
      author: user.name,
      authorId: user.id,
      status: "open",
      acceptedBy: null,
      // Não coletamos GPS automaticamente para evitar publicar a localização exata da residência.
      latitude: null,
      longitude: null,
      createdAt: new Date().toISOString()
    };

    if (!newCall.title || !newCall.category.length || !newCall.description ||
        !newCall.street || !newCall.houseNumber || !newCall.neighborhood) {
      alert("Preencha os campos obrigatórios e selecione pelo menos uma opção.");
      return;
    }

    calls.unshift(newCall);
    saveData();
    callForm.reset();
    renderCalls();
    updateStats();
    updateMap();
    alert("Pedido publicado com sucesso!");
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
            <span class="category-tags">
              ${(Array.isArray(call.category) ? call.category : [call.category]).map(category => `<span class="category-tag">${escapeHTML(category)}</span>`).join("")}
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
              ${escapeHTML(call.neighborhood || call.location || "Bairro não informado")}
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

    // Limites aproximados da área urbana de Santiago/RS.
    // O mapa inicia na cidade e não permite navegar para outras regiões.
    const santiagoBounds = L.latLngBounds(
      [-29.235, -54.920],
      [-29.150, -54.810]
    );

    map = L.map("map", {
      minZoom: 12,
      maxZoom: 19,
      maxBounds: santiagoBounds,
      maxBoundsViscosity: 1
    }).setView([-29.190, -54.866], 13);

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

    // Exibe somente pedidos com coordenadas dentro da área urbana de Santiago.
    const santiagoBounds = map.getMaxBounds();
    const locatedCalls = calls.filter(call => {
      if (call.latitude === null || call.longitude === null) return false;
      return santiagoBounds.contains([Number(call.latitude), Number(call.longitude)]);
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

    // Mantém o enquadramento fixo em Santiago, sem afastar o mapa para outros municípios.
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
