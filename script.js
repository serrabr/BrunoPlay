const PLAYLIST_URL = "https://raw.githubusercontent.com/bruno084i-cyber/Brunocanais/main/BRUNOFILMES.M3U";
const PAGE_SIZE = 100;
const grid = document.querySelector("#movie-grid"), search = document.querySelector("#search");
const count = document.querySelector("#movie-count"), status = document.querySelector("#catalog-status");
const empty = document.querySelector("#empty-state"), loadError = document.querySelector("#load-error");
const loadMore = document.querySelector("#load-more"), modal = document.querySelector("#player-modal");
const video = document.querySelector("#video-player"), playerTitle = document.querySelector("#player-title");
const playerNote = document.querySelector("#player-note"), categoryRows = document.querySelector("#category-rows");
let movies = [], activeFilter = "TODOS", shownCount = PAGE_SIZE, featuredMovie = null;

function parseM3U(source) {
  const items = []; let pendingInfo = null;
  for (const rawLine of source.split(String.fromCharCode(10))) {
    const line = rawLine.trim().replace(String.fromCharCode(13),"");
    if (!line) continue;
    if (line.startsWith("#EXTINF")) { pendingInfo = line; continue; }
    if (line.startsWith("#") || !pendingInfo) continue;
    const info = pendingInfo, title = info.split(",").slice(1).join(",").trim() || "Sem título";
    const attr = name => { const match = info.match(new RegExp(name + '="([^"]*)"', "i")); return match ? match[1] : ""; };
    items.push({title:attr("tvg-name") || title,logo:attr("tvg-logo"),group:attr("group-title") || "Outros",url:line});
    pendingInfo = null;
  }
  return items;
}
function isHttp(url) { return url.startsWith("https://") || url.startsWith("http://"); }
function fallbackPoster() { return "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 300 450'%3E%3Crect width='300' height='450' fill='%23171c26'/%3E%3Ctext x='150' y='225' fill='%23a8f05a' font-size='28' text-anchor='middle' font-family='Arial'%3EBRUNOPLAY%3C/text%3E%3C/svg%3E"; }
function setFeatured(movie) {
  featuredMovie = movie; if (!movie) return;
  document.querySelector("#featured-title").textContent = movie.title;
  document.querySelector("#featured-category").textContent = movie.group || "EM DESTAQUE";
  document.querySelector("#featured-description").textContent = "Uma história esperando por você. Prepare a pipoca e aproveite no BrunoPlay.";
  const backdrop = document.querySelector("#featured-backdrop");
  backdrop.style.backgroundImage = isHttp(movie.logo) ? "linear-gradient(90deg,rgba(7,10,15,.15),transparent),url('" + movie.logo.replaceAll("'","%27") + "')" : "radial-gradient(ellipse at 75% 40%,#354b2a,#111722 65%)";
}
function createMovieCard(movie, compact = false) {
  const card = document.createElement(compact ? "button" : "article");
  card.className = compact ? "category-card" : "movie-card";
  if (compact) card.type = "button"; else { card.tabIndex = 0; card.setAttribute("role","button"); card.setAttribute("aria-label","Assistir " + movie.title); }
  const poster = document.createElement("div"); poster.className = "poster-wrap";
  const img = document.createElement("img"); img.loading = "lazy"; img.alt = "Pôster de " + movie.title;
  img.src = isHttp(movie.logo) ? movie.logo : fallbackPoster();
  img.onerror = () => { img.onerror = null; img.src = fallbackPoster(); };
  const shade = document.createElement("div"); shade.className = "poster-shade";
  const play = document.createElement("span"); play.className = "play-icon"; play.textContent = "▶";
  poster.append(img,shade,play);
  const info = document.createElement("div"); info.className = "movie-info";
  const title = document.createElement("h3"); title.className = "movie-title"; title.textContent = movie.title;
  const meta = document.createElement("span"); meta.className = "movie-meta"; meta.textContent = movie.group;
  info.append(title,meta); card.append(poster,info);
  card.addEventListener("click",() => openPlayer(movie));
  if (!compact) card.addEventListener("keydown",e => {if(e.key === "Enter" || e.key === " "){e.preventDefault();openPlayer(movie);}});
  return card;
}
function renderCategories(term = "") {
  categoryRows.innerHTML = "";
  const groups = [...new Set(movies.map(movie => movie.group || "Outros"))];
  for (const group of groups) {
    const groupMovies = movies.filter(movie => (movie.group || "Outros") === group && movie.title.toLocaleLowerCase("pt-BR").includes(term));
    if (!groupMovies.length) continue;
    const section = document.createElement("section"); section.className = "category-row";
    const heading = document.createElement("h3"); heading.textContent = group;
    const track = document.createElement("div"); track.className = "category-track";
    groupMovies.slice(0,30).forEach(movie => track.append(createMovieCard(movie,true)));
    section.append(heading,track); categoryRows.append(section);
  }
  if (!categoryRows.children.length) { const note = document.createElement("p"); note.className = "category-empty"; note.textContent = "Nenhum título encontrado nesta busca."; categoryRows.append(note); }
}
function render(reset = false) {
  if (reset) shownCount = PAGE_SIZE;
  const term = search.value.trim().toLocaleLowerCase("pt-BR");
  const visible = movies.filter(movie => movie.title.toLocaleLowerCase("pt-BR").includes(term) && (activeFilter === "TODOS" || movie.group.toLocaleUpperCase("pt-BR").includes(activeFilter)));
  grid.innerHTML = ""; count.textContent = visible.length + (visible.length === 1 ? " filme" : " filmes"); empty.hidden = visible.length !== 0;
  visible.slice(0,shownCount).forEach(movie => grid.append(createMovieCard(movie)));
  loadMore.hidden = shownCount >= visible.length; loadMore.textContent = "Carregar mais filmes (" + (visible.length - shownCount) + " restantes)";
  renderCategories(term);
}
function openPlayer(movie) {
  playerTitle.textContent = movie.title; playerNote.textContent = "Carregando vídeo…"; modal.hidden = false; document.body.style.overflow = "hidden";
  video.src = movie.url; video.load();
  video.play().then(() => {playerNote.textContent = " ";}).catch(() => {playerNote.textContent = "Aperte play para tentar novamente. Se não funcionar, a fonte pode estar indisponível ou bloquear reprodução externa.";});
  video.onerror = () => {playerNote.textContent = "Não foi possível reproduzir esta fonte. O servidor pode estar fora do ar ou não permitir reprodução neste site.";};
}
function closePlayer() { video.pause(); video.removeAttribute("src"); video.load(); modal.hidden = true; document.body.style.overflow = ""; }
document.querySelector("#featured-play").addEventListener("click",() => {if(featuredMovie) openPlayer(featuredMovie);});
document.querySelector("#close-player").addEventListener("click",closePlayer);
modal.addEventListener("click",e => {if(e.target === modal) closePlayer();});
document.addEventListener("keydown",e => {if(e.key === "Escape" && !modal.hidden) closePlayer();});
search.addEventListener("input",() => render(true));
loadMore.addEventListener("click",() => {shownCount += PAGE_SIZE;render();});
document.querySelectorAll(".filter").forEach(button => button.addEventListener("click",() => {activeFilter = button.dataset.filter;document.querySelectorAll(".filter").forEach(item => item.classList.toggle("active",item === button));render(true);}));
async function loadCatalog() {
  try {
    status.textContent = "Atualizando pela lista M3U…";
    const response = await fetch(PLAYLIST_URL,{cache:"no-store"}); if(!response.ok) throw new Error("HTTP " + response.status);
    movies = parseM3U(await response.text()); if(!movies.length) throw new Error("Lista sem entradas válidas");
    setFeatured(movies[0]); status.textContent = "Catálogo sincronizado com a lista M3U."; loadError.hidden = true; render(true);
  } catch(error) { console.error("Falha ao carregar a lista M3U:",error); status.textContent = "Não foi possível sincronizar o catálogo."; loadError.hidden = false; count.textContent = "0 filmes"; }
}
loadCatalog();