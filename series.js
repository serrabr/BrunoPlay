(() => {
  "use strict";
  const DATA_ROOT = "https://raw.githubusercontent.com/bruno084i-cyber/Brunocanais/main/catalog/";
  const $ = (id) => document.getElementById(id);
  const state = { index: null, current: null, season: null, detailCache: new Map(), page: 1, pageSize: 30 };
  const grid = $("grid"), search = $("search");
  const safe = (value) => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  function showCatalogStatus(message) { $("status").textContent = message; }
  function renderGrid() {
    const term = search.value.trim().toLocaleLowerCase("pt-BR");
    const items = (state.index?.series || []).filter(s => s.title.toLocaleLowerCase("pt-BR").includes(term));
    const totalPages = Math.max(1, Math.ceil(items.length / state.pageSize));
    state.page = Math.min(state.page, totalPages);
    const start = (state.page - 1) * state.pageSize;
    const visible = items.slice(start, start + state.pageSize);
    grid.innerHTML = visible.map(s => {
      const image = s.poster ? '<img loading="lazy" src="'+safe(s.poster)+'" alt="Capa de '+safe(s.title)+'">' : '<div class="poster-fallback">'+safe(s.title.slice(0,1).toUpperCase())+'</div>';
      return '<article class="series-card" data-id="'+safe(s.id)+'">'+image+'<h3>'+safe(s.title)+'</h3><p>'+s.season_count+' temporadas · '+s.episode_count+' episódios</p></article>';
    }).join("");
    $("empty").hidden = items.length !== 0;
    renderPagination(totalPages, items.length);
  }
  function renderPagination(totalPages, totalItems) {
    const nav = $("pagination");
    if (totalItems <= state.pageSize) { nav.innerHTML = ""; nav.hidden = true; return; }
    nav.hidden = false;
    const pages = [];
    const first = Math.max(1, state.page - 2);
    const last = Math.min(totalPages, first + 4);
    if (first > 1) pages.push('<button data-page="1">1</button>');
    if (first > 2) pages.push('<span class="page-ellipsis">…</span>');
    for (let p = first; p <= last; p++) {
      pages.push('<button data-page="'+p+'"'+(p === state.page ? ' class="active" aria-current="page"' : '')+'>'+p+'</button>');
    }
    if (last < totalPages - 1) pages.push('<span class="page-ellipsis">…</span>');
    if (last < totalPages) pages.push('<button data-page="'+totalPages+'">'+totalPages+'</button>');
    nav.innerHTML = '<button class="page-step" data-page="'+(state.page-1)+'" '+(state.page===1?'disabled':'')+'>‹ Anterior</button>'+pages.join("")+'<button class="page-step" data-page="'+(state.page+1)+'" '+(state.page===totalPages?'disabled':'')+'>Próxima ›</button>';
  }
  async function loadSeries(id) {
    const item = state.index.series.find(s => s.id === id);
    if (!item) return;
    $("catalog-view").hidden = true; $("detail-view").hidden = false;
    $("detail-title").textContent = item.title;
    $("detail-meta").textContent = item.season_count+" temporadas · "+item.episode_count+" episódios";
    $("poster").src = item.poster || ""; $("poster").hidden = !item.poster;
    $("seasons").innerHTML = ""; $("episodes").innerHTML = "<p>Carregando episódios desta série…</p>";
    state.current = item;
    try {
      let data = state.detailCache.get(id);
      if (!data) {
        const response = await fetch(DATA_ROOT + item.data, {cache:"force-cache"});
        if (!response.ok) throw new Error("HTTP "+response.status);
        data = await response.json(); state.detailCache.set(id, data);
      }
      if (state.current?.id !== id) return;
      state.currentData = data;
      const seasons = data.seasons || [];
      $("seasons").innerHTML = seasons.map(s => '<button data-season="'+s.number+'">'+(s.number === 0 ? "Extras" : "Temporada "+s.number)+'</button>').join("");
      const first = seasons.find(s => s.number > 0) || seasons[0];
      if (first) selectSeason(first.number);
      else $("episodes").innerHTML = "<p>Nenhum episódio cadastrado.</p>";
    } catch (error) {
      $("episodes").innerHTML = "<p>Não foi possível carregar os episódios. Tente novamente.</p>";
      console.error("Falha ao carregar série:", error);
    }
  }
  function selectSeason(number) {
    state.season = number;
    const season = (state.currentData?.seasons || []).find(s => s.number === number);
    document.querySelectorAll("#seasons button").forEach(b => b.classList.toggle("active", Number(b.dataset.season) === number));
    if (!season) { $("episodes").innerHTML = ""; return; }
    $("episodes").innerHTML = season.episodes.map(ep => {
      const sourceButtons = ep.sources.map((src,i) => '<button class="source-button" data-episode="'+ep.number+'" data-source="'+i+'">'+safe((src.language && src.language !== "Não informado") ? src.language : "Dublado")+'</button>').join("");
      return '<div class="episode"><div><strong>'+(number ? "T"+String(number).padStart(2,"0")+" · " : "")+'E'+String(ep.number).padStart(2,"0")+'</strong><small>'+ep.sources.length+' opção(ões) de reprodução</small></div><div class="sources">'+sourceButtons+'</div></div>';
    }).join("");
  }
  function openPlayer(episodeNumber, sourceIndex) {
    const season = state.currentData.seasons.find(s => s.number === state.season);
    const episode = season?.episodes.find(e => e.number === episodeNumber);
    const source = episode?.sources[sourceIndex];
    if (!source) return;
    const video = $("video");
    $("playing-title").textContent = state.current.title+" · "+(state.season ? "T"+state.season+" " : "")+"E"+episodeNumber+" · "+source.language;
    $("player").hidden = false;
    video.src = source.url; video.load();
    const play = video.play(); if (play?.catch) play.catch(() => {});
  }
  grid.addEventListener("click", e => { const card=e.target.closest(".series-card"); if(card) loadSeries(card.dataset.id); });
  $("seasons").addEventListener("click", e => { const b=e.target.closest("button[data-season]"); if(b) selectSeason(Number(b.dataset.season)); });
  $("episodes").addEventListener("click", e => { const b=e.target.closest("button[data-source]"); if(b) openPlayer(Number(b.dataset.episode),Number(b.dataset.source)); });
  $("back").addEventListener("click", () => { $("detail-view").hidden=true; $("catalog-view").hidden=false; state.current=null; });
  $("close-player").addEventListener("click", () => { $("video").pause(); $("video").removeAttribute("src"); $("video").load(); $("player").hidden=true; });
  $("player").addEventListener("click", e => { if(e.target === $("player")) $("close-player").click(); });
  search.addEventListener("input", () => { state.page = 1; renderGrid(); });
  $("pagination").addEventListener("click", e => {
    const button = e.target.closest("button[data-page]");
    if (!button || button.disabled) return;
    state.page = Number(button.dataset.page);
    renderGrid();
    $("catalog-view").scrollIntoView({behavior:"smooth", block:"start"});
  });
  async function init() {
    try {
      const response = await fetch(DATA_ROOT+"series-index.json", {cache:"no-store"});
      if (!response.ok) throw new Error("HTTP "+response.status);
      state.index = await response.json();
      $("series-count").textContent = state.index.series_count.toLocaleString("pt-BR");
      $("episode-count").textContent = state.index.episode_count.toLocaleString("pt-BR");
      renderGrid();
      showCatalogStatus("Catálogo atualizado · "+state.index.source_count.toLocaleString("pt-BR")+" opções de reprodução");
    } catch (error) {
      showCatalogStatus("O catálogo está sendo preparado ou ainda não foi publicado. Atualize esta página em alguns instantes.");
      grid.innerHTML = "";
      console.error("Falha ao carregar índice de séries:", error);
    }
  }
  init();
})();