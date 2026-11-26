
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
    migrateCallsWithoutCoordinates();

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

  // LOCALIZAR O ENDEREÇO DO PEDIDO EM SANTIAGO/RS
  async function geocodeRequestAddress(street, houseNumber, neighborhood) {
    const bounds = L.latLngBounds([-29.235, -54.920], [-29.150, -54.810]);
    const normalize = value => String(value || "")
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase().replace(/^(rua|r\.|avenida|av\.|travessa|tv\.)\s+/i, "")
      .replace(/[^a-z0-9]/g, "");

    // Consultas mais amplas primeiro: alguns mapas não cadastram o número do imóvel.
    const queries = [
      [street, neighborhood, "Santiago", "RS", "Brasil"].filter(Boolean).join(", "),
      [houseNumber, street, "Santiago", "RS", "Brasil"].filter(Boolean).join(", "),
      [street, "Santiago", "Rio Grande do Sul", "Brasil"].filter(Boolean).join(", ")
    ];

    try {
      let features = [];
      for (const query of queries) {
        const endpoint = "https://photon.komoot.io/api/?q=" +
          encodeURIComponent(query) + "&limit=15&lat=-29.190&lon=-54.866";
        const response = await fetch(endpoint, { headers: { "Accept": "application/json" } });
        if (!response.ok) throw new Error("Serviço de localização indisponível.");
        const data = await response.json();
        features = features.concat(data.features || []);
      }

      const streetKey = normalize(street);
      const numberKey = normalize(houseNumber);
      const candidates = features.filter(feature => {
        const coordinates = feature.geometry && feature.geometry.coordinates;
        if (!coordinates || coordinates.length < 2) return false;
        const [longitude, latitude] = coordinates;
        return Number.isFinite(latitude) && Number.isFinite(longitude) &&
          bounds.contains([latitude, longitude]);
      }).map(feature => {
        const props = feature.properties || {};
        const resultStreet = normalize(props.street || props.name || "");
        const resultNumber = normalize(props.housenumber || "");
        const streetMatches = resultStreet && (
          resultStreet.includes(streetKey) || streetKey.includes(resultStreet)
        );
        const numberMatches = resultNumber && resultNumber === numberKey;
        return { feature, streetMatches, numberMatches, hasNumber: Boolean(resultNumber) };
      });

      // Primeiro tenta o número exato; depois aceita um ponto da mesma rua,
      // deixando explícito que o mapa não confirmou o número do imóvel.
      const selected = candidates.find(item => item.streetMatches && item.numberMatches) ||
        candidates.find(item => item.streetMatches && !item.hasNumber);

      if (!selected) return null;
      const [longitude, latitude] = selected.feature.geometry.coordinates;
      return {
        latitude: Number(latitude),
        longitude: Number(longitude),
        precision: selected.numberMatches ? "exact" : "street"
      };
    } catch (error) {
      console.error("Erro ao localizar endereço:", error);
      throw new Error("Não foi possível consultar o mapa agora. Tente novamente em instantes.");
    }
  }

  // Recupera a localização de pedidos antigos que já tenham endereço completo salvo.
  async function migrateCallsWithoutCoordinates() {
    let changed = false;

    for (const call of calls) {
      const latitude = Number(call.latitude ?? call.lat);
      const longitude = Number(call.longitude ?? call.lng);
      if (Number.isFinite(latitude) && Number.isFinite(longitude)) continue;

      const street = call.street || call.addressStreet;
      const houseNumber = call.houseNumber || call.number;
      const neighborhood = call.neighborhood || call.location;

      // Não inventa um ponto quando o registro antigo só guarda o nome do bairro.
      if (!street || !houseNumber || !neighborhood) continue;

      try {
        const coordinates = await geocodeRequestAddress(street, houseNumber, neighborhood);
        if (!coordinates) continue;
        call.latitude = coordinates.latitude;
        call.longitude = coordinates.longitude;
        call.locationPrecision = coordinates.precision;
        changed = true;
      } catch (error) {
        console.warn("Não foi possível recuperar a localização de um pedido antigo:", call.id, error);
      }
    }

    if (changed) {
      saveData();
      updateMap();
    }
  }

  // CRIAR PEDIDO
  callForm.addEventListener("submit", async event => {
    event.preventDefault();

    const selectedCategories = [...document.querySelectorAll('input[name="callCategory"]:checked')]
      .map(input => input.value);
    const street = document.getElementById("callStreet").value.trim();
    const houseNumber = document.getElementById("callHouseNumber").value.trim();
    const neighborhood = document.getElementById("callNeighborhood").value.trim();

    const title = document.getElementById("callTitle").value.trim();
    const description = document.getElementById("callDescription").value.trim();

    if (!title || !selectedCategories.length || !description ||
        !street || !houseNumber || !neighborhood) {
      alert("Preencha o título, a descrição, selecione uma categoria e informe rua, número e bairro.");
      return;
    }

    const submitButton = callForm.querySelector('button[type="submit"]');
    const submitButtonLabel = submitButton ? submitButton.innerHTML : "";
    if (submitButton) {
      submitButton.disabled = true;
      submitButton.textContent = "Localizando endereço...";
    }

    let coordinates;
    try {
      coordinates = await geocodeRequestAddress(street, houseNumber, neighborhood);
    } catch (error) {
      alert(error.message);
      if (submitButton) {
        submitButton.disabled = false;
        submitButton.innerHTML = submitButtonLabel;
        refreshIcons();
      }
      return;
    }

    if (!coordinates) {
      alert("Não encontrei esse endereço com precisão no mapa de Santiago/RS. Confira a rua, o número e o bairro. O pedido não foi publicado para evitar marcar um local incorreto.");
      if (submitButton) {
        submitButton.disabled = false;
        submitButton.innerHTML = submitButtonLabel;
        refreshIcons();
      }
      return;
    }

    const newCall = {
      id: Date.now().toString(),
      title,
      category: selectedCategories,
      description,
      // Endereço completo é armazenado localmente, mas não aparece nos cartões públicos.
      street,
      houseNumber,
      neighborhood,
      location: neighborhood,
      author: user.name,
      authorId: user.id,
      status: "open",
      acceptedBy: null,
      // Coordenadas geocodificadas do endereço informado para posicionar o pedido no mapa.
      latitude: coordinates.latitude,
      longitude: coordinates.longitude,
      locationPrecision: coordinates.precision,
      createdAt: new Date().toISOString()
    };

    calls.unshift(newCall);
    saveData();
    callForm.reset();
    if (submitButton) {
      submitButton.disabled = false;
      submitButton.innerHTML = submitButtonLabel;
      refreshIcons();
    }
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

    // Aceita coordenadas numéricas ou armazenadas como texto e ignora valores inválidos.
    const santiagoBounds = map.getMaxBounds();
    const locatedCalls = calls.map(call => ({
      call,
      latitude: Number(call.latitude ?? call.lat),
      longitude: Number(call.longitude ?? call.lng)
    })).filter(item =>
      Number.isFinite(item.latitude) &&
      Number.isFinite(item.longitude) &&
      santiagoBounds.contains([item.latitude, item.longitude])
    );

    locatedCalls.forEach(({ call, latitude, longitude }) => {

      const markerIcon = L.divIcon({
        className: "custom-marker-wrap",
        html: '<span class="custom-marker" role="img" aria-label="Localização do pedido"></span>',
        iconSize: [24, 24],
        iconAnchor: [12, 12]
      });

      const marker = L.marker(
        [latitude, longitude],
        { icon: markerIcon, keyboard: true, title: call.title, zIndexOffset: 1000 }
      ).addTo(map);

      marker.bindPopup(`
        <div class="popup-content">
          <strong>${escapeHTML(call.title)}</strong>
          <p>${escapeHTML((Array.isArray(call.category) ? call.category : [call.category]).filter(Boolean).join(", "))}</p>
          <p>${escapeHTML(call.location)}</p>
          <small>${call.locationPrecision === "exact" ? "Número localizado" : "Ponto aproximado na rua; número não confirmado no mapa"}</small>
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
