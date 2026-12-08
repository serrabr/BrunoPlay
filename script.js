const BRUNOCANAIS_RAW = "https://raw.githubusercontent.com/serrabr/Brunocanais/main/";
const PLAYLIST_PARTS = Array.from({length:10}, (_, index) => "filmes_parte_" + String(index + 1).padStart(2, "0") + ".m3u");
function getPageSize() { return window.matchMedia("(max-width: 700px)").matches ? 20 : 24; }
const search = document.querySelector("#search");
const categoryRows = document.querySelector("#category-rows");
const categoryPage = document.querySelector("#category-page");
const categoryGrid = document.querySelector("#category-movie-grid");
const loadError = document.querySelector("#load-error");
const modal = document.querySelector("#player-modal");
const video = document.querySelector("#video-player");
const playerTitle = document.querySelector("#player-title");
const playerNote = document.querySelector("#player-note");
const detailsPoster = document.querySelector("#details-poster");
const detailsMeta = document.querySelector("#details-meta");
const sourceOptions = document.querySelector("#source-options");
const detailsDescription = document.querySelector("#details-description");
const detailsPlay = document.querySelector("#details-play");
const movieDetails = document.querySelector("#movie-details");
const playbackSection = document.querySelector("#playback-section");
const playbackTitle = document.querySelector("#playback-title");
let selectedMovie = null;
let movies = [];
let featuredMovie = null;
let defaultFeaturedMovie = null;
let selectedCategory = null;
let currentPage = 1;
const movieFilters = {year:"", rating:""};

// Oculta categorias/títulos proibidos e filmes sem nenhum link de reprodução permitido.
function isBlockedMoviePlaybackUrl(value) {
  return String(value || "").trim().toLowerCase().endsWith(".m3u8?economy=1");
}
function isExcludedFromMovieCatalog(movie) {
  const title = String(movie?.title || "").toLocaleLowerCase("pt-BR");
  const group = String(movie?.group || "").toLocaleLowerCase("pt-BR");
  // Compacta espaços e separadores para reconhecer "4K", "4 K", "FILMES / 4K" etc.
  const combined = (title + " " + group).replaceAll(" ", "").replaceAll("/", "").replaceAll("-", "");
  const urls = Array.isArray(movie?.urls) && movie.urls.length ? movie.urls : [movie?.url];
  const hasAllowedPlayback = urls.some(url => url && !isBlockedMoviePlaybackUrl(url));
  return combined.includes("4k") || combined.includes("adult") || !hasAllowedPlayback;
}
function isExcludedMovieCategory(group) {
  const value = String(group || "").toLocaleLowerCase("pt-BR")
    .replaceAll(" ", "").replaceAll("/", "").replaceAll("-", "");
  return value.includes("4k") || value.includes("adult");
}
function getVisibleMovies() {
  return movies.filter(movie => !isExcludedFromMovieCatalog(movie));
}
const MOVIE_PROGRESS_KEY = "brunoplay.continue.movies.v1";
let lastMovieProgressSave = 0;
function readMovieProgress() {
  try { const value = JSON.parse(localStorage.getItem(MOVIE_PROGRESS_KEY) || "[]"); return Array.isArray(value) ? value : []; }
  catch { return []; }
}
function writeMovieProgress(items) {
  try { localStorage.setItem(MOVIE_PROGRESS_KEY, JSON.stringify(items.slice(0, 30))); }
  catch (error) { console.warn("Não foi possível salvar o progresso dos filmes:", error); }
}
function saveMovieProgress(force = false) {
  if (!selectedMovie || !Number.isFinite(video.currentTime) || video.currentTime < 3) return;
  const now = Date.now();
  if (!force && now - lastMovieProgressSave < 7000) return;
  lastMovieProgressSave = now;
  const progressUrl = selectedMovie.activeUrl || selectedMovie.url;
  const items = readMovieProgress().filter(item => item.url !== progressUrl);
  if (Number.isFinite(video.duration) && video.duration > 0 && video.currentTime >= video.duration - 20) writeMovieProgress(items);
  else { items.unshift({url:progressUrl,title:selectedMovie.title,logo:selectedMovie.logo,year:selectedMovie.year,group:selectedMovie.group,position:video.currentTime,duration:Number.isFinite(video.duration)?video.duration:0,updated:now}); writeMovieProgress(items); }
  renderMovieContinue();
}
function renderMovieContinue() {
  const section = document.querySelector("#continue-section"), grid = document.querySelector("#continue-grid");
  if (!section || !grid) return;
  const items = readMovieProgress().filter(item => item && item.url && item.position > 0 && !isExcludedFromMovieCatalog(item));
  grid.innerHTML = ""; section.hidden = items.length === 0;
  items.slice(0, 8).forEach(item => {
    const card = document.createElement("button"); card.type = "button"; card.className = "continue-card";
    const poster = document.createElement("img"); poster.loading = "lazy"; poster.alt = "Pôster de " + item.title;
    poster.src = isHttp(item.logo || "") ? item.logo : fallbackPoster();
    poster.onerror = () => { poster.onerror = null; poster.src = fallbackPoster(); };
    const info = document.createElement("span"); info.className = "continue-info";
    const title = document.createElement("strong"); title.textContent = item.title;
    const meta = document.createElement("small"); const remaining = item.duration > 0 ? Math.max(0,item.duration-item.position) : 0;
    meta.textContent = remaining ? Math.ceil(remaining/60) + " min restantes" : "Continuar de onde parou";
    const track = document.createElement("span"); track.className = "continue-progress";
    const fill = document.createElement("i"); fill.style.width = (item.duration > 0 ? Math.min(100,item.position/item.duration*100) : 0) + "%";
    track.append(fill); info.append(title,meta,track); card.append(poster,info);
    card.addEventListener("click", () => { const movie = movies.find(candidate => candidate.url === item.url || (candidate.urls || []).includes(item.url)) || {title:item.title,url:item.url,urls:[item.url],logo:item.logo,year:item.year,group:item.group}; openPlayer(movie); startPlayback(item.url); });
    const wrapper = document.createElement("div"); wrapper.className = "continue-item";
    const remove = document.createElement("button"); remove.type = "button"; remove.className = "continue-remove"; remove.textContent = "×"; remove.setAttribute("aria-label", "Remover " + item.title + " de Continuar assistindo"); remove.title = "Remover da lista";
    remove.addEventListener("click", event => { event.stopPropagation(); writeMovieProgress(readMovieProgress().filter(entry => entry.url !== item.url)); renderMovieContinue(); });
    wrapper.append(card, remove); grid.append(wrapper);
  });
}
function cleanMovieSourceLabels(value) {
  return String(value || "")
    .replace(/\s*\[(?:BASE|COMP|BASE\+COMP|L)\]\s*/gi, " ")
    .replace(/\s*\[\d+\]\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseM3U(source) {
  const items = [];
  let pendingInfo = null;
  let order = 0;
  for (const rawLine of source.split(String.fromCharCode(10))) {
    const line = rawLine.trim().replace(String.fromCharCode(13), "");
    if (!line) continue;
    if (line.startsWith("#EXTINF")) { pendingInfo = line; continue; }
    if (line.startsWith("#") || !pendingInfo) continue;
    const info = pendingInfo;
    const comma = info.indexOf(",");
    const rawTitle = comma >= 0 ? info.slice(comma + 1).trim() : "Sem título";
    const attr = name => {
      const match = info.match(new RegExp(name + '="([^"]*)"', "i"));
      return match ? match[1] : "";
    };
    const cleanTitle = cleanMovieSourceLabels(rawTitle) || cleanMovieSourceLabels(attr("tvg-name")) || "Sem título";
    const yearMatch = (rawTitle + " " + attr("tvg-name")).match(/\((19\d{2}|20\d{2})\)/);
    items.push({
      title: cleanTitle,
      year: yearMatch ? Number(yearMatch[1]) : null,
      logo: attr("tvg-logo"),
      group: cleanMovieSourceLabels(attr("group-title")) || "Outros",
      url: line,
      urls: [line],
      order: order++
    });
    pendingInfo = null;
  }
  return items;
}
let movieFichaIndex = new Map();
let movieDetailsIndex = new Map();
let moviePosterBase = "https://image.tmdb.org/t/p/w342";

function normalizeCatalogTitle(value) {
  return cleanMovieSourceLabels(value)
    .replace(/\s*\((?:19\d{2}|20\d{2})\)\s*/g, " ")
    .replace(/\s*\((?:dublado|legendado|dual[\s-]*audio|nacional|original)\)\s*/gi, " ")
    .toLocaleLowerCase("pt-BR")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ").trim();
}

function metadataRows(source) {
  return source.split(/\r?\n/)
    .filter(line => line.trim() && !line.trim().startsWith("#") && !line.trim().startsWith("capa:"))
    .map(line => line.split("\t"));
}

function parseFichaIndex(source) {
  const index = new Map();
  const base = source.match(/^capa:\s*(https?:\/\/\S+)/mi);
  if (base) moviePosterBase = base[1].replace(/\/+$/, "");
  for (const fields of metadataRows(source)) {
    if (fields[0] !== "f" || fields.length < 5) continue;
    const key = normalizeCatalogTitle(fields[1]);
    if (!key) continue;
    const item = {
      tmdbId: fields[2] || "",
      posterPath: fields[3] || "",
      genres: fields[4] || ""
    };
    const previous = index.get(key);
    if (!previous || (!previous.tmdbId && item.tmdbId) || (!previous.posterPath && item.posterPath)) {
      index.set(key, item);
    }
  }
  return index;
}

function parseDetailsIndex(source) {
  const index = new Map();
  for (const fields of metadataRows(source)) {
    if (fields[0] !== "f" || fields.length < 6) continue;
    const key = normalizeCatalogTitle(fields[1]);
    if (!key) continue;
    const numberOrNull = value => value && value.trim() !== "" && Number.isFinite(Number(value)) ? Number(value) : null;
    const item = {
      year: numberOrNull(fields[2]),
      rating: numberOrNull(fields[3]),
      certification: (fields[4] || "").trim(),
      popularity: numberOrNull(fields[5])
    };
    const list = index.get(key) || [];
    list.push(item);
    index.set(key, list);
  }
  return index;
}

function findMovieDetails(movie) {
  const candidates = movieDetailsIndex.get(normalizeCatalogTitle(movie.title)) || [];
  if (!candidates.length) return null;
  if (movie.year !== null && movie.year !== undefined) {
    const exactYear = candidates.find(item => item.year === movie.year);
    if (exactYear) return exactYear;
  }
  return candidates.length === 1 ? candidates[0] : null;
}

function enrichMoviesFromMetadata(list) {
  for (const movie of list) {
    const key = normalizeCatalogTitle(movie.title);
    const ficha = movieFichaIndex.get(key);
    if (ficha) {
      movie.tmdbId = ficha.tmdbId;
      movie.genres = ficha.genres;
      if (!isHttp(movie.logo) && ficha.posterPath) {
        movie.logo = moviePosterBase + (ficha.posterPath.startsWith("/") ? ficha.posterPath : "/" + ficha.posterPath);
      }
    }
    const details = findMovieDetails(movie);
    if (details) {
      if (details.year !== null) movie.year = details.year;
      movie.rating = details.rating;
      movie.certification = details.certification;
      movie.popularity = details.popularity;
    }
  }
}

function mergeMovieSources(list) {
  const merged = new Map();

  for (const source of list) {
    const titleKey = normalizeCatalogTitle(source.title);
    if (!titleKey) continue;

    // O ano faz parte da identidade: filmes homônimos de anos diferentes nunca se misturam.
    const year = Number.isInteger(source.year) ? source.year : null;
    const identity = titleKey + "|" + (year === null ? "sem-ano" : String(year));
    const sourceUrls = Array.isArray(source.urls) ? source.urls : [source.url];
    const validUrls = sourceUrls.filter(url =>
      typeof url === "string" &&
      /^https?:\/\//i.test(url) &&
      !isBlockedMoviePlaybackUrl(url)
    );
    const existing = merged.get(identity);

    if (!existing) {
      const urls = [...new Set(validUrls)];
      if (!urls.length) continue;
      merged.set(identity, {
        ...source,
        year,
        urls,
        // O primeiro endereço permanece como padrão e cada alternativa fica anexada ao card.
        url: urls[0]
      });
      continue;
    }

    for (const url of validUrls) {
      if (!existing.urls.includes(url)) existing.urls.push(url);
    }
    // Completa dados ausentes sem sobrescrever informações já encontradas.
    if (!existing.logo && source.logo) existing.logo = source.logo;
    if (!existing.group && source.group) existing.group = source.group;
    if (!existing.tmdbId && source.tmdbId) existing.tmdbId = source.tmdbId;
    if (!existing.genres && source.genres) existing.genres = source.genres;
    if (!Number.isFinite(existing.rating) && Number.isFinite(source.rating)) existing.rating = source.rating;
    if (!existing.popularity && source.popularity) existing.popularity = source.popularity;
  }

  return [...merged.values()];
}

function markLegendadoDuplicates(list) {
  const normalVersions = new Set();
  const getPairKey = movie => normalizeCatalogTitle(movie.title) + "|" +
    (movie.year !== null && movie.year !== undefined ? movie.year : "sem-ano");
  for (const movie of list) {
    const isLegendado = /\blegendad[oa]s?\b/i.test(movie.title);
    if (!isLegendado) normalVersions.add(getPairKey(movie));
  }
  for (const movie of list) {
    const isLegendado = /\blegendad[oa]s?\b/i.test(movie.title);
    movie._legendadoComDublado = isLegendado && normalVersions.has(getPairKey(movie));
  }
}

function sortByReleaseAndPopularity(list) {
  return [...list].sort((a, b) => {
    if (a.year !== b.year) {
      if (a.year !== null && b.year !== null) return b.year - a.year;
      if (a.year !== null) return -1;
      if (b.year !== null) return 1;
    }
    // A versão legendada fica depois das demais somente quando há versão dublada/normal do mesmo filme.
    if (!!a._legendadoComDublado !== !!b._legendadoComDublado) {
      return a._legendadoComDublado ? 1 : -1;
    }
    const pa = Number.isFinite(a.popularity) && a.popularity > 0 ? a.popularity : null;
    const pb = Number.isFinite(b.popularity) && b.popularity > 0 ? b.popularity : null;
    if (pa !== pb) {
      if (pa === null) return 1;
      if (pb === null) return -1;
      return pb - pa;
    }
    const ra = Number.isFinite(a.rating) ? a.rating : null;
    const rb = Number.isFinite(b.rating) ? b.rating : null;
    if (ra !== rb) {
      if (ra === null) return 1;
      if (rb === null) return -1;
      return rb - ra;
    }
    return a.order - b.order;
  });
}

function isHttp(url) { return url.startsWith("https://") || url.startsWith("http://"); }
function fallbackPoster() {
  return "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 300 450'%3E%3Crect width='300' height='450' fill='%23171c26'/%3E%3Ctext x='150' y='225' fill='%23a8f05a' font-size='28' text-anchor='middle' font-family='Arial'%3EBRUNOPLAY%3C/text%3E%3C/svg%3E";
}
function setFeatured(movie) {
  featuredMovie = movie;
  if (!movie) return;
  document.querySelector("#featured-title").textContent = movie.title;
  document.querySelector("#featured-category").textContent = movie.group || "EM DESTAQUE";
  document.querySelector("#featured-description").textContent = movie.year
    ? "Lançamento de " + movie.year + ". Prepare a pipoca e aproveite no BrunoPlay."
    : "Uma história esperando por você. Prepare a pipoca e aproveite no BrunoPlay.";
  const backdrop = document.querySelector("#featured-backdrop");
  backdrop.style.backgroundImage = isHttp(movie.logo)
    ? "linear-gradient(90deg,rgba(7,10,15,.15),transparent),url('" + movie.logo.replaceAll("'", "%27") + "')"
    : "radial-gradient(ellipse at 75% 40%,#354b2a,#111722 65%)";
}
const synopsisCache = new Map();

function normalizeMovieText(value) {
  return String(value || "").toLocaleLowerCase("pt-BR")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/\((?:dublado|legendado|dual[\s-]*audio|nacional)\)/gi, " ")
    .replace(/\(\d{4}\)/g, "")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
}

const TMDB_WORKER_URL = "https://brunoplay-tmdb.bruno084i.workers.dev/";
const TMDB_FICHAS_URL = BRUNOCANAIS_RAW + "fichas.txt";
const TMDB_DETALHES_URL = BRUNOCANAIS_RAW + "detalhes.txt";
let tmdbIndexPromise = null;
let synopsisRequest = 0;

async function loadTmdbIndex() {
  if (tmdbIndexPromise) return tmdbIndexPromise;

  tmdbIndexPromise = (async () => {
    const [fichasResponse, detalhesResponse] = await Promise.all([
      fetch(TMDB_FICHAS_URL, { cache: "no-store" }),
      fetch(TMDB_DETALHES_URL, { cache: "no-store" })
    ]);
    if (!fichasResponse.ok) throw new Error("Não foi possível carregar fichas.txt (HTTP " + fichasResponse.status + ").");
    if (!detalhesResponse.ok) throw new Error("Não foi possível carregar detalhes.txt (HTTP " + detalhesResponse.status + ").");

    const [fichasText, detalhesText] = await Promise.all([
      fichasResponse.text(),
      detalhesResponse.text()
    ]);
    const detailsByTitle = new Map();

    for (const line of detalhesText.split(/\r?\n/)) {
      if (!line || line.startsWith("#")) continue;
      const fields = line.split("\t");
      const type = fields[0];
      if ((type !== "f" && type !== "s") || !fields[1]) continue;
      const key = type + "|" + normalizeMovieText(fields[1]);
      const yearValue = Number(fields[2]);
      const ratingValue = Number(String(fields[3] || "").replace(",", "."));
      const detail = {
        year: Number.isInteger(yearValue) && yearValue > 1800 && yearValue < 2200 ? yearValue : null,
        rating: Number.isFinite(ratingValue) && ratingValue > 0 ? ratingValue : null
      };
      if (!detailsByTitle.has(key)) detailsByTitle.set(key, []);
      detailsByTitle.get(key).push(detail);
    }

    const byTitleAndYear = new Map();
    const byTitle = new Map();
    const cardByTitle = new Map();

    for (const line of fichasText.split(/\r?\n/)) {
      if (!line || line.startsWith("#")) continue;
      const fields = line.split("\t");
      const type = fields[0];
      if ((type !== "f" && type !== "s") || !fields[1] || !/^\d+$/.test(fields[2] || "")) continue;

      const title = fields[1].trim();
      const id = Number(fields[2]);
      const normalizedTitle = normalizeMovieText(title);
      if (!normalizedTitle) continue;

      const embeddedYear = title.match(/\((19\d{2}|20\d{2})\)\s*$/);
      const fichaYear = embeddedYear ? Number(embeddedYear[1]) : null;
      const candidates = detailsByTitle.get(type + "|" + normalizedTitle) || [];
      const detail = (fichaYear && candidates.find(item => item.year === fichaYear)) ||
        [...candidates].sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1) || (b.year ?? 0) - (a.year ?? 0))[0] ||
        null;
      const item = {
        id,
        year: detail?.year || fichaYear,
        rating: detail?.rating ?? null
      };

      const cardKey = type + "|" + normalizedTitle;
      if (!cardByTitle.has(cardKey)) cardByTitle.set(cardKey, []);
      cardByTitle.get(cardKey).push(item);

      if (type === "f") {
        if (item.year) byTitleAndYear.set(normalizedTitle + "|" + item.year, item);
        if (!byTitle.has(normalizedTitle)) byTitle.set(normalizedTitle, []);
        byTitle.get(normalizedTitle).push(item);
      }
    }

    return { byTitleAndYear, byTitle, cardByTitle };
  })().catch(error => {
    tmdbIndexPromise = null;
    throw error;
  });

  return tmdbIndexPromise;
}

function getCatalogMetadata(type, title, year = null) {
  const key = type + "|" + normalizeMovieText(title);
  return loadTmdbIndex().then(index => {
    const matches = index.cardByTitle.get(key) || [];
    if (!matches.length) return null;
    if (year) {
      const exact = matches.find(item => item.year === year);
      if (exact) return exact;
    }
    return [...matches].sort((a, b) =>
      (b.rating ?? -1) - (a.rating ?? -1) || (b.year ?? 0) - (a.year ?? 0)
    )[0] || null;
  });
}

async function searchTmdbSynopsis(movie) {
  const index = await loadTmdbIndex();
  const title = normalizeMovieText(movie.title);
  const exact = movie.year ? index.byTitleAndYear.get(title + "|" + movie.year) : null;
  const candidates = index.byTitle.get(title) || [];
  const uniqueIds = [...new Set(candidates.map(item => item.id))];
  const match = exact || (uniqueIds.length === 1 ? candidates.find(item => item.id === uniqueIds[0]) : null);

  if (!match) {
    console.warn("ID do TMDB não encontrado de forma segura para:", movie.title, movie.year || "");
    return "";
  }

  const cacheKey = "tmdb:" + match.id;
  if (synopsisCache.has(cacheKey)) return synopsisCache.get(cacheKey);

  const response = await fetch(TMDB_WORKER_URL + "?id=" + encodeURIComponent(match.id), {
    method: "GET",
    headers: { "Accept": "application/json" }
  });
  if (!response.ok) throw new Error("Worker TMDB respondeu HTTP " + response.status + ".");

  const data = await response.json();
  if (Number(data.id) !== match.id) throw new Error("A resposta do Worker não corresponde ao filme solicitado.");

  const synopsis = typeof data.overview === "string" ? data.overview.replace(/\s+/g, " ").trim() : "";
  synopsisCache.set(cacheKey, synopsis);
  return synopsis;
}

async function loadMovieSynopsis(movie) {
  const fallback = "Sinopse não encontrada para este título.";
  const request = ++synopsisRequest;
  detailsDescription.textContent = "Buscando sinopse…";

  try {
    const synopsis = await searchTmdbSynopsis(movie);
    if (request !== synopsisRequest || selectedMovie !== movie || !modal || modal.hidden) return;
    detailsDescription.textContent = synopsis || fallback;
  } catch (error) {
    console.warn("Não foi possível carregar a sinopse do TMDB:", error);
    if (request !== synopsisRequest || selectedMovie !== movie || !modal || modal.hidden) return;
    detailsDescription.textContent = fallback;
  }
}

function openPlayer(movie) {
  selectedMovie = movie;
  selectedMovie.urls = Array.isArray(movie.urls) && movie.urls.length ? movie.urls : [movie.url];
  selectedMovie.url = selectedMovie.urls[0];
  selectedMovie.activeUrl = selectedMovie.url;
  playerTitle.textContent = movie.title;
  detailsPoster.src = isHttp(movie.logo) ? movie.logo : fallbackPoster();
  detailsPoster.onerror = () => { detailsPoster.onerror = null; detailsPoster.src = fallbackPoster(); };
  detailsPoster.alt = "Pôster de " + movie.title;
  detailsMeta.innerHTML = "";
  const detailTags = [
    { className: "detail-year", text: movie.year || "Ano não informado" },
    ...(Number.isFinite(movie.rating) ? [{ className: "movie-rating", text: "★ " + movie.rating.toLocaleString("pt-BR", {minimumFractionDigits: 1, maximumFractionDigits: 1}) }] : []),
    { className: "detail-genre", text: movie.group || "Gênero não informado" }
  ];
  for (const item of detailTags) {
    const tag = document.createElement("span");
    tag.className = item.className;
    tag.textContent = item.text;
    detailsMeta.append(tag);
  }
  sourceOptions.innerHTML = "";
  const hasAlternatives = selectedMovie.urls.length > 1;
  sourceOptions.hidden = !hasAlternatives;
  detailsPlay.hidden = hasAlternatives;
  if (hasAlternatives) {
    const heading = document.createElement("strong");
    heading.className = "source-options-heading";
    heading.textContent = "Escolha uma opção de reprodução";
    sourceOptions.append(heading);
    selectedMovie.urls.forEach((url, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "source-option";
      const label = document.createElement("span");
      label.textContent = "Opção " + (index + 1) + (index === 0 ? " · Principal" : " · Alternativa");
      const hint = document.createElement("small");
      hint.textContent = (index === 0 ? "Primeiro link da lista" : "Link alternativo") + (url.startsWith("http://") ? " · HTTP (pode exigir abertura externa)" : " · HTTPS");
      button.append(label, hint);
      button.addEventListener("click", () => {
        if (url.startsWith("http://")) openHttpSourceExternally(url);
        else startPlayback(url);
      });
      sourceOptions.append(button);
    });
  }
  detailsDescription.textContent = "Buscando sinopse…";
  movieDetails.hidden = false;
  detailsPlay.hidden = false;
  playbackSection.hidden = true;
  playerNote.textContent = "Carregando vídeo…";
  modal.hidden = false;
  document.body.style.overflow = "hidden";
  loadMovieSynopsis(movie);
}

function openHttpSourceExternally(url) {
  if (!selectedMovie || !url) return;
  selectedMovie.activeUrl = url;
  video.pause();
  video.removeAttribute("src");
  video.load();
  movieDetails.hidden = true;
  detailsPlay.hidden = true;
  playbackSection.hidden = false;
  playbackTitle.textContent = selectedMovie.title;
  playerNote.textContent = "Esta fonte usa HTTP. Para evitar o bloqueio de conteúdo misto, ela será aberta fora do player do BrunoPlay.";
  const link = document.createElement("a");
  link.className = "player-external-link";
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.textContent = "Abrir esta fonte em uma nova aba";
  playerNote.append(" ", link);
  window.open(url, "_blank", "noopener,noreferrer");
}

function startPlayback(url = selectedMovie?.url) {
  if (!selectedMovie) return;
  if (typeof url === "string" && url.startsWith("http://")) {
    openHttpSourceExternally(url);
    return;
  }
  selectedMovie.activeUrl = url || selectedMovie.url;
  movieDetails.hidden = true;
  detailsPlay.hidden = true;
  playbackSection.hidden = false;
  playbackTitle.textContent = selectedMovie.title;
  playerNote.textContent = "Carregando vídeo…";
  video.onerror = () => {
    const failedUrl = selectedMovie?.activeUrl || "";
    playerNote.textContent = failedUrl.startsWith("http://")
      ? "Esta fonte usa HTTP. Em páginas HTTPS, o navegador pode tentar convertê-la para HTTPS e bloquear a reprodução quando o servidor não oferece HTTPS."
      : "Não foi possível reproduzir esta fonte. O servidor pode estar indisponível ou não aceitar reprodução incorporada.";
    if (failedUrl) {
      const externalLink = document.createElement("a");
      externalLink.className = "player-external-link";
      externalLink.href = failedUrl;
      externalLink.target = "_blank";
      externalLink.rel = "noopener noreferrer";
      externalLink.textContent = "Abrir esta fonte em uma nova aba";
      playerNote.append(" ", externalLink);
    }
  };
  video.src = selectedMovie.activeUrl;
  video.onloadedmetadata = () => {
    const saved = readMovieProgress().find(item => item.url === (selectedMovie?.activeUrl || selectedMovie?.url));
    if (saved && saved.position > 0 && saved.position < video.duration - 20) { video.currentTime = saved.position; playerNote.textContent = "Retomando de " + Math.floor(saved.position/60) + " min."; }
  };
  video.ontimeupdate = () => saveMovieProgress(false);
  video.onpause = () => saveMovieProgress(true);
  video.onended = () => { const finishedUrl = selectedMovie?.activeUrl || selectedMovie?.url; writeMovieProgress(readMovieProgress().filter(item => item.url !== finishedUrl)); renderMovieContinue(); };
  video.load();
  video.play().then(() => { playerNote.textContent = " "; }).catch(() => {
    playerNote.textContent = "Aperte play para tentar novamente. Se não funcionar, a fonte pode estar indisponível ou bloquear reprodução externa.";
  });
}
function closePlayer() {
  video.pause();
  video.removeAttribute("src");
  video.load();
  modal.hidden = true;
  document.body.style.overflow = "";
}
function createMovieCard(movie) {
  const card = document.createElement("article");
  card.className = "movie-card";
  card._movie = movie;
  card.tabIndex = 0;
  card.setAttribute("role", "button");
  card.setAttribute("aria-label", "Assistir " + movie.title);
  const poster = document.createElement("div");
  poster.className = "poster-wrap";
  const img = document.createElement("img");
  img.loading = "lazy";
  img.alt = "Pôster de " + movie.title;
  img.src = isHttp(movie.logo) ? movie.logo : fallbackPoster();
  img.onerror = () => { img.onerror = null; img.src = fallbackPoster(); };
  const shade = document.createElement("div");
  shade.className = "poster-shade";
  const play = document.createElement("span");
  play.className = "play-icon";
  play.textContent = "▶";
  poster.append(img, shade, play);
  const info = document.createElement("div");
  info.className = "movie-info";
  const title = document.createElement("h3");
  title.className = "movie-title";
  title.textContent = movie.title;
  const meta = document.createElement("span");
  meta.className = "movie-meta";
  const cardMeta = [
    { className: "meta-year", text: movie.year || "Ano não informado" },
    ...(Number.isFinite(movie.rating) ? [{ className: "meta-rating", text: "★ " + movie.rating.toLocaleString("pt-BR", {minimumFractionDigits: 1, maximumFractionDigits: 1}) }] : []),
    ...(movie.group ? [{ className: "meta-genre", text: movie.group }] : [])
  ];
  for (const item of cardMeta) {
    const tag = document.createElement("span");
    tag.className = item.className;
    tag.textContent = item.text;
    meta.append(tag);
  }
  info.append(title, meta);
  card.append(poster, info);
  card.addEventListener("click", () => openPlayer(movie));
  card.addEventListener("keydown", event => {
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openPlayer(movie); }
  });
  return card;
}

const CATEGORY_ORDER = [
  "Filmes - Aventura",
  "Filmes - Ação",
  "Filmes - Crime",
  "Filmes - Ficção científica",
  "Filmes - Guerra",
  "Filmes - Terror",
  "Filmes - Thriller"
];
function normalizeCategory(value) {
  return String(value || "").trim().normalize("NFD").replace(/[\\u0300-\\u036f]/g, "").toLocaleLowerCase("pt-BR");
}
function getGroups(term = "") {
  const normalized = term.toLocaleLowerCase("pt-BR");
  if (normalized) {
    const results = sortByReleaseAndPopularity(getVisibleMovies().filter(movie =>
      movie.title.toLocaleLowerCase("pt-BR").includes(normalized)
    ));
    return results.length ? [{ name: "Filmes", items: results }] : [];
  }

  const catalogMovies = getVisibleMovies();
  const available = [...new Set(catalogMovies.map(movie => movie.group))]
    .filter(group => normalizeCategory(group) !== "filmes" &&
      !isExcludedMovieCategory(group));
  const orderedNames = CATEGORY_ORDER.map(normalizeCategory);
  const ordered = [
    ...available.filter(group => orderedNames.includes(normalizeCategory(group)))
      .sort((a, b) => orderedNames.indexOf(normalizeCategory(a)) - orderedNames.indexOf(normalizeCategory(b))),
    ...available.filter(group => !orderedNames.includes(normalizeCategory(group)))
      .sort((a, b) => a.localeCompare(b, "pt-BR"))
  ];
  const groups = [];
  const launches = sortByReleaseAndPopularity(catalogMovies.filter(movie => movie.year === 2026));
  if (launches.length) groups.push({ name: "Lançamentos 2026", items: launches });
  for (const group of ordered) {
    const items = sortByReleaseAndPopularity(catalogMovies.filter(movie => movie.group === group));
    if (items.length) groups.push({ name: group, items });
  }
  if (catalogMovies.length) groups.push({ name: "Filmes", items: sortByReleaseAndPopularity(catalogMovies) });
  return groups;
}
function closeGenreMenu() {
  const dropdown = document.querySelector("#genres-dropdown");
  const trigger = document.querySelector("#genres-trigger");
  dropdown.hidden = true;
  trigger.setAttribute("aria-expanded", "false");
}
function renderGenreMenu() {
  const dropdown = document.querySelector("#genres-dropdown");
  dropdown.innerHTML = "";
  for (const group of getGroups()) {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "genre-dropdown-item";
    item.setAttribute("role", "menuitem");
    item.textContent = group.name;
    item.addEventListener("click", () => {
      closeGenreMenu();
      openCategory(group.name);
    });
    dropdown.append(item);
  }
}
function openCategory(name, preserveSearch = false) {
  if (!preserveSearch) search.value = "";
  selectedCategory = name;
  currentPage = 1;
  document.querySelector("#featured").hidden = true;
  document.querySelector("#categorias").hidden = true;
  categoryPage.hidden = false;
  renderCategoryPage();
  window.scrollTo({ top: 0, behavior: "smooth" });
}
function showHome() {
  search.value = "";
  selectedCategory = null;
  categoryPage.hidden = true;
  document.querySelector("#featured").hidden = false;
  document.querySelector("#categorias").hidden = false;
  renderCategories();
  window.scrollTo({ top: 0, behavior: "smooth" });
}
function renderCategories() {
  const term = search.value.trim();
  categoryRows.innerHTML = "";
  for (const group of getGroups(term)) {
    const section = document.createElement("section");
    section.className = "category-row";
    const header = document.createElement("div");
    header.className = "category-row-heading";
    const title = document.createElement("h3");
    title.textContent = group.name;
    const view = document.createElement("button");
    view.type = "button";
    view.className = "view-category";
    view.textContent = "Ver todos (" + group.items.length + ") →";
    view.addEventListener("click", () => openCategory(group.name, true));
    header.append(title, view);
    const preview = document.createElement("div");
    preview.className = "category-preview-grid";
    group.items.slice(0, 8).forEach(movie => preview.append(createMovieCard(movie)));
    section.append(header, preview);
    categoryRows.append(section);
  }
  if (!categoryRows.children.length) {
    const note = document.createElement("p");
    note.className = "category-empty";
    note.textContent = "Nenhuma categoria ou filme encontrado nesta busca.";
    categoryRows.append(note);
  }
}
function renderPagination(totalPages, totalItems) {
  const nav = document.querySelector("#pagination");
  if (totalItems <= getPageSize()) { nav.innerHTML = ""; nav.hidden = true; return; }
  nav.hidden = false;
  const pages = [];
  const first = Math.max(1, currentPage - 2);
  const last = Math.min(totalPages, first + 4);
  if (first > 1) pages.push('<button data-page="1">1</button>');
  if (first > 2) pages.push('<span class="page-ellipsis">…</span>');
  for (let p = first; p <= last; p++) {
    pages.push('<button data-page="'+p+'"'+(p === currentPage ? ' class="active" aria-current="page"' : '')+'>'+p+'</button>');
  }
  if (last < totalPages - 1) pages.push('<span class="page-ellipsis">…</span>');
  if (last < totalPages) pages.push('<button data-page="'+totalPages+'">'+totalPages+'</button>');
  nav.innerHTML = '<button class="page-step" data-page="'+(currentPage-1)+'" '+(currentPage===1?'disabled':'')+'>‹ Anterior</button>'+pages.join("")+'<button class="page-step" data-page="'+(currentPage+1)+'" '+(currentPage===totalPages?'disabled':'')+'>Próxima ›</button>';
}
function populateMovieFilterYears() {
  const select = document.querySelector("#movie-filter-year");
  const years = [...new Set(getVisibleMovies().map(movie => movie.year).filter(Number.isFinite))].sort((a,b) => b-a);
  select.innerHTML = '<option value="">Todos os anos</option>' + years.map(year => '<option value="'+year+'">'+year+'</option>').join("");
  select.value = movieFilters.year;
}
function setupMovieFilters() {
  const toggle = document.querySelector("#movie-filter-toggle"), panel = document.querySelector("#movie-filter-panel");
  toggle.addEventListener("click", () => {
    panel.hidden = !panel.hidden;
    toggle.setAttribute("aria-expanded", String(!panel.hidden));
  });
  document.querySelector("#movie-filter-year").addEventListener("change", event => { movieFilters.year=event.target.value;currentPage=1;if(!selectedCategory)openCategory("Filmes");else renderCategoryPage(); });
  document.querySelector("#movie-filter-rating").addEventListener("change", event => { movieFilters.rating=event.target.value;currentPage=1;if(!selectedCategory)openCategory("Filmes");else renderCategoryPage(); });
  document.querySelector("#movie-filter-reset").addEventListener("click", () => {
    movieFilters.year="";movieFilters.rating="";
    document.querySelector("#movie-filter-year").value="";
    document.querySelector("#movie-filter-rating").value="";
    currentPage=1;if(selectedCategory)renderCategoryPage();
  });
}
setupMovieFilters();
function renderCategoryPage() {
  if (!selectedCategory) return;
  populateMovieFilterYears();
  const term = search.value.trim().toLocaleLowerCase("pt-BR");
  let all = getVisibleMovies().filter(movie => {
    const belongs = selectedCategory === "Filmes" ||
      (selectedCategory === "Lançamentos 2026" ? movie.year === 2026 : movie.group === selectedCategory);
    const yearMatches = !movieFilters.year || String(movie.year || "") === movieFilters.year;
    return belongs && yearMatches && movie.title.toLocaleLowerCase("pt-BR").includes(term);
  });
  if (movieFilters.rating === "top") {
    all = all.filter(movie => Number.isFinite(movie.rating) && movie.rating > 9)
      .sort((a,b) => b.rating-a.rating || a.order-b.order);
  } else if (movieFilters.rating) {
    const minimum = Number(movieFilters.rating);
    all = all.filter(movie => Number.isFinite(movie.rating) && movie.rating >= minimum)
      .sort((a,b) => a.rating-b.rating || a.order-b.order);
  } else {
    all = sortByReleaseAndPopularity(all);
  }
  const pageSize = getPageSize();
  const totalPages = Math.max(1, Math.ceil(all.length / pageSize));
  currentPage = Math.min(Math.max(1, currentPage), totalPages);
  const start = (currentPage - 1) * pageSize;
  const pageItems = all.slice(start, start + pageSize);
  document.querySelector("#category-page-title").textContent = selectedCategory;
  document.querySelector("#category-page-status").textContent = all.length + (all.length === 1 ? " filme nesta categoria" : " filmes nesta categoria") + " • " + pageSize + " por página";
  document.querySelector("#category-page-count").textContent = all.length + " filmes";
  categoryGrid.innerHTML = "";
  pageItems.forEach(movie => categoryGrid.append(createMovieCard(movie)));
  document.querySelector("#category-empty").hidden = all.length !== 0;
  renderPagination(totalPages, all.length);
}
document.querySelector("#featured-play").addEventListener("click", () => { if (featuredMovie) openPlayer(featuredMovie); });
document.querySelector("#close-player").addEventListener("click", closePlayer);
detailsPlay.addEventListener("click", startPlayback);
document.querySelector("#details-back").addEventListener("click", () => {
  video.pause();
  video.removeAttribute("src");
  video.load();
  playbackSection.hidden = true;
  movieDetails.hidden = false;
  const hasAlternatives = (selectedMovie?.urls || []).length > 1;
  sourceOptions.hidden = !hasAlternatives;
  detailsPlay.hidden = hasAlternatives;
});
modal.addEventListener("click", event => { if (event.target === modal) closePlayer(); });
document.addEventListener("keydown", event => { if (event.key === "Escape" && !modal.hidden) closePlayer(); });
document.querySelector("#back-categories").addEventListener("click", showHome);
document.querySelector("#pagination").addEventListener("click", event => {
  const button = event.target.closest("button[data-page]");
  if (!button || button.disabled) return;
  currentPage = Number(button.dataset.page);
  renderCategoryPage();
  window.scrollTo({ top: categoryGrid.getBoundingClientRect().top + window.scrollY - 80, behavior: "smooth" });
});
for (const id of ["home-brand", "home-link", "footer-home"]) {
  document.querySelector("#" + id).addEventListener("click", event => { event.preventDefault(); showHome(); });
}
const genresTrigger = document.querySelector("#genres-trigger");
const genresDropdown = document.querySelector("#genres-dropdown");
genresTrigger.addEventListener("click", () => {
  const opening = genresDropdown.hidden;
  genresDropdown.hidden = !opening;
  genresTrigger.setAttribute("aria-expanded", String(opening));
});
document.addEventListener("click", event => {
  if (!event.target.closest(".genre-menu-wrap")) closeGenreMenu();
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape") closeGenreMenu();
});
search.addEventListener("input", () => {
  if (selectedCategory) { currentPage = 1; renderCategoryPage(); }
  else renderCategories();
});
// Prévia dinâmica do destaque ao passar o mouse ou navegar pelo teclado.
categoryRows.addEventListener("pointerover", event => {
  const card = event.target.closest(".movie-card");
  if (card && categoryRows.contains(card) && card._movie && card._movie !== featuredMovie && !document.querySelector("#featured").hidden) setFeatured(card._movie);
});
categoryRows.addEventListener("pointerleave", () => {
  if (!document.querySelector("#featured").hidden && defaultFeaturedMovie) setFeatured(defaultFeaturedMovie);
});
categoryRows.addEventListener("focusin", event => {
  const card = event.target.closest(".movie-card");
  if (card && card._movie && !document.querySelector("#featured").hidden) setFeatured(card._movie);
});
categoryRows.addEventListener("focusout", event => {
  if (!categoryRows.contains(event.relatedTarget) && !document.querySelector("#featured").hidden && defaultFeaturedMovie) setFeatured(defaultFeaturedMovie);
});

async function loadCatalog() {
  try {
    const playlistResponses = await Promise.all(PLAYLIST_PARTS.map(file =>
      fetch(BRUNOCANAIS_RAW + file)
    ));
    const failedPlaylist = playlistResponses.findIndex(response => !response.ok);
    if (failedPlaylist !== -1) {
      throw new Error(PLAYLIST_PARTS[failedPlaylist] + " respondeu HTTP " + playlistResponses[failedPlaylist].status);
    }
    const playlistTexts = await Promise.all(playlistResponses.map(response => response.text()));
    const sourceMovies = playlistTexts.flatMap(text => parseM3U(text));
    if (!sourceMovies.length) throw new Error("As 10 listas não possuem entradas válidas");

    const metadataResults = await Promise.allSettled([
      fetch(BRUNOCANAIS_RAW + "fichas.txt", { cache: "no-store" }).then(response => {
        if (!response.ok) throw new Error("fichas.txt: HTTP " + response.status);
        return response.text();
      }),
      fetch(BRUNOCANAIS_RAW + "detalhes.txt", { cache: "no-store" }).then(response => {
        if (!response.ok) throw new Error("detalhes.txt: HTTP " + response.status);
        return response.text();
      })
    ]);
    const fichasText = metadataResults[0].status === "fulfilled" ? metadataResults[0].value : "";
    const detalhesText = metadataResults[1].status === "fulfilled" ? metadataResults[1].value : "";
    if (fichasText) movieFichaIndex = parseFichaIndex(fichasText);
    if (detalhesText) movieDetailsIndex = parseDetailsIndex(detalhesText);
    if (!fichasText || !detalhesText) {
      console.warn("Não foi possível carregar todos os metadados de fichas.txt e detalhes.txt; usando os dados disponíveis.");
      if (metadataResults[0].status === "rejected") console.warn(metadataResults[0].reason);
      if (metadataResults[1].status === "rejected") console.warn(metadataResults[1].reason);
    }

    enrichMoviesFromMetadata(sourceMovies);
    movies = mergeMovieSources(sourceMovies);
    if (!movies.length) throw new Error("Nenhum filme válido após consolidar as fontes");

    movies = sortByReleaseAndPopularity(movies);
    const sourceCount = sourceMovies.length;
    const optionCount = movies.reduce((total, movie) => total + movie.urls.length, 0);
    console.info("BrunoPlay: " + sourceCount.toLocaleString("pt-BR") + " entradas recebidas; " +
      movies.length.toLocaleString("pt-BR") + " filmes únicos; " +
      optionCount.toLocaleString("pt-BR") + " links de reprodução preservados.");

    const visibleMovies = getVisibleMovies();
    document.querySelector("#movie-count").textContent = visibleMovies.length.toLocaleString("pt-BR");
    defaultFeaturedMovie = visibleMovies.find(movie => movie.title.toLocaleLowerCase("pt-BR") === "a odisseia (2026)".toLocaleLowerCase("pt-BR")) || visibleMovies[0];
    setFeatured(defaultFeaturedMovie);
    loadError.hidden = true;
    populateMovieFilterYears();
    renderCategories();
    renderGenreMenu();
    renderMovieContinue();
  } catch (error) {
    console.error("Falha ao carregar as 10 listas M3U:", error);
    loadError.hidden = false;
  }
}
loadCatalog();