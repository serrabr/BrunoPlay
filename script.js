const PLAYLIST_URL = "https://raw.githubusercontent.com/bruno084i-cyber/Brunocanais/main/BRUNOFILMES.M3U";
const grid = document.querySelector("#movie-grid");
const search = document.querySelector("#search");
const count = document.querySelector("#movie-count");
const status = document.querySelector("#catalog-status");
const empty = document.querySelector("#empty-state");
const loadError = document.querySelector("#load-error");
const modal = document.querySelector("#player-modal");
const video = document.querySelector("#video-player");
const playerTitle = document.querySelector("#player-title");
const playerNote = document.querySelector("#player-note");
let movies = [];
let activeFilter = "TODOS";

function parseM3U(source) {
  const lines = source.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const items = [];
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].startsWith("#EXTINF")) continue;
    const info = lines[i];
    const url = lines.slice(i + 1).find(line => line && !line.startsWith("#"));
    if (!url) continue;
    const title = info.split(",").slice(1).join(",").trim() || "Sem título";
    const attr = name => {
      const match = info.match(new RegExp(name + '="([^"]*)"', "i"));
      return match ? match[1] : "";
    };
    items.push({ title: attr("tvg-name") || title, logo: attr("tvg-logo"), group: attr("group-title") || "Outros", url });
  }
  return items;
}

function safeImage(url) {
  return /^https?:\/\//i.test(url) ? url : "";
}

function render() {
  const term = search.value.trim().toLocaleLowerCase("pt-BR");
  const visible = movies.filter(movie => {
    const matchesSearch = movie.title.toLocaleLowerCase("pt-BR").includes(term);
    const matchesFilter = activeFilter === "TODOS" || movie.group.toLocaleUpperCase("pt-BR").includes(activeFilter);
    return matchesSearch && matchesFilter;
  });
  grid.innerHTML = "";
  count.textContent = visible.length + (visible.length === 1 ? " filme" : " filmes");
  empty.hidden = visible.length !== 0;
  for (const movie of visible) {
    const card = document.createElement("article");
    card.className = "movie-card";
    card.tabIndex = 0;
    card.setAttribute("role", "button");
    card.setAttribute("aria-label", "Assistir " + movie.title);
    const poster = document.createElement("div");
    poster.className = "poster-wrap";
    const img = document.createElement("img");
    img.loading = "lazy";
    img.alt = "Pôster de " + movie.title;
    img.src = safeImage(movie.logo) || "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 300 450'%3E%3Crect width='300' height='450' fill='%23171c26'/%3E%3Ctext x='150' y='225' fill='%23a8f05a' font-size='28' text-anchor='middle' font-family='Arial'%3EBRUNOPLAY%3C/text%3E%3C/svg%3E";
    img.onerror = () => { img.onerror = null; img.src = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 300 450'%3E%3Crect width='300' height='450' fill='%23171c26'/%3E%3Ctext x='150' y='225' fill='%23a8f05a' font-size='28' text-anchor='middle' font-family='Arial'%3EBRUNOPLAY%3C/text%3E%3C/svg%3E"; };
    const shade = document.createElement("div"); shade.className = "poster-shade";
    const play = document.createElement("span"); play.className = "play-icon"; play.textContent = "▶";
    poster.append(img, shade, play);
    const info = document.createElement("div"); info.className = "movie-info";
    const title = document.createElement("h3"); title.className = "movie-title"; title.textContent = movie.title;
    const meta = document.createElement("span"); meta.className = "movie-meta"; meta.textContent = movie.group;
    info.append(title, meta); card.append(poster, info);
    card.addEventListener("click", () => openPlayer(movie));
    card.addEventListener("keydown", event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openPlayer(movie); } });
    grid.append(card);
  }
}

function openPlayer(movie) {
  playerTitle.textContent = movie.title;
  playerNote.textContent = "Carregando vídeo…";
  modal.hidden = false;
  document.body.style.overflow = "hidden";
  video.src = movie.url;
  video.load();
  video.play().then(() => { playerNote.textContent = " "; }).catch(() => {
    playerNote.textContent = "Aperte play para tentar novamente. Se não funcionar, a fonte pode estar indisponível ou bloquear reprodução externa.";
  });
  video.onerror = () => { playerNote.textContent = "Não foi possível reproduzir esta fonte. O servidor pode estar fora do ar ou não permitir reprodução neste site."; };
}

function closePlayer() {
  video.pause();
  video.removeAttribute("src");
  video.load();
  modal.hidden = true;
  document.body.style.overflow = "";
}

document.querySelector("#close-player").addEventListener("click", closePlayer);
modal.addEventListener("click", event => { if (event.target === modal) closePlayer(); });
document.addEventListener("keydown", event => { if (event.key === "Escape" && !modal.hidden) closePlayer(); });
search.addEventListener("input", render);
document.querySelectorAll(".filter").forEach(button => button.addEventListener("click", () => {
  activeFilter = button.dataset.filter;
  document.querySelectorAll(".filter").forEach(item => item.classList.toggle("active", item === button));
  render();
}));

async function loadCatalog() {
  try {
    status.textContent = "Atualizando pela lista M3U…";
    const response = await fetch(PLAYLIST_URL, { cache: "no-store" });
    if (!response.ok) throw new Error("HTTP " + response.status);
    movies = parseM3U(await response.text());
    if (!movies.length) throw new Error("Lista sem entradas válidas");
    status.textContent = "Catálogo sincronizado com a lista M3U.";
    loadError.hidden = true;
    render();
  } catch (error) {
    console.error("Falha ao carregar a lista M3U:", error);
    status.textContent = "Não foi possível sincronizar o catálogo.";
    loadError.hidden = false;
    count.textContent = "0 filmes";
  }
}
loadCatalog();