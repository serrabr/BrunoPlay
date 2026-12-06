(() => {
  "use strict";
  const DATA_ROOT = "https://raw.githubusercontent.com/serrabr/Brunocanais/main/catalog/";
  const $ = (id) => document.getElementById(id);
  const state = { index: null, current: null, season: null, detailCache: new Map(), page: 1, pageSize: 30, currentData: null, activePlayback: null, selectedCategory: null, filters: {year:"",rating:""} };
  const SERIES_PROGRESS_KEY = "brunoplay.continue.series.v1";
  let lastSeriesProgressSave = 0;
  function readSeriesProgress() { try { const value=JSON.parse(localStorage.getItem(SERIES_PROGRESS_KEY)||"[]"); return Array.isArray(value)?value:[]; } catch { return []; } }
  function writeSeriesProgress(items) { try { localStorage.setItem(SERIES_PROGRESS_KEY,JSON.stringify(items.slice(0,30))); } catch(error) { console.warn("Não foi possível salvar o progresso das séries:",error); } }
  function renderSeriesContinue() {
    const section=$("continue-series-section"),grid=$("continue-series-grid");
    if(!section||!grid||!state.index)return;
    const items=readSeriesProgress().filter(item=>item&&item.seriesId&&item.url&&item.position>0);
    grid.innerHTML=""; section.hidden=items.length===0;
    items.slice(0,8).forEach(item=>{
      const series=state.index.series.find(entry=>entry.id===item.seriesId); if(!series)return;
      const wrapper=document.createElement("div");wrapper.className="continue-series-item";
      const card=document.createElement("button");card.type="button";card.className="continue-series-card";
      const poster=document.createElement("img");poster.loading="lazy";poster.alt="Capa de "+series.title;poster.src=series.poster||"";
      const info=document.createElement("span");info.className="continue-series-info";
      const title=document.createElement("strong");title.textContent=series.title;
      const episode=document.createElement("small");episode.textContent="Temporada "+item.season+" · Episódio "+item.episode;
      const track=document.createElement("span");track.className="continue-series-track";
      const fill=document.createElement("i");fill.style.width=(item.duration>0?Math.min(100,item.position/item.duration*100):0)+"%";
      track.append(fill);info.append(title,episode,track);card.append(poster,info);
      card.addEventListener("click",()=>loadSeries(series.id,item));
      const remove=document.createElement("button");remove.type="button";remove.className="continue-remove";remove.textContent="×";remove.setAttribute("aria-label","Remover "+series.title+" de Continuar assistindo");remove.title="Remover da lista";
      remove.addEventListener("click",event=>{event.stopPropagation();writeSeriesProgress(readSeriesProgress().filter(entry=>!(entry.seriesId===item.seriesId&&entry.season===item.season&&entry.episode===item.episode&&entry.url===item.url)));renderSeriesContinue();});
      wrapper.append(card,remove);grid.append(wrapper);
    });
    section.hidden=grid.children.length===0;
  }
  function saveSeriesProgress(force=false) {
    const video=$("video"),active=state.activePlayback;
    if(!active||!Number.isFinite(video.currentTime)||video.currentTime<3)return;
    const now=Date.now();if(!force&&now-lastSeriesProgressSave<7000)return;lastSeriesProgressSave=now;
    const items=readSeriesProgress().filter(item=>!(item.seriesId===active.seriesId&&item.season===active.season&&item.episode===active.episode));
    if(Number.isFinite(video.duration)&&video.duration>0&&video.currentTime>=video.duration-20)writeSeriesProgress(items);
    else{items.unshift({...active,position:video.currentTime,duration:Number.isFinite(video.duration)?video.duration:0,updated:now});writeSeriesProgress(items);}
    renderSeriesContinue();
  }
  const grid = $("grid"), search = $("search");
  const safe = (value) => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  function showCatalogStatus(message) { $("status").textContent = message; }
  let seriesFichaIndex = new Map();
  let seriesDetailsIndex = new Map();
  let seriesPosterBase = "https://image.tmdb.org/t/p/w342";
  function normalizeSeriesTitle(value) {
    return String(value || "").toLocaleLowerCase("pt-BR").normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "").replace(/\(\d{4}\)/g, "")
      .replace(/\b(legendado|dublado|dual audio|dual-audio|nacional|original)\b/gi, " ")
      .replace(/\[[^\]]*\]/g, " ").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  }
  function seriesMetadataRows(source) {
    return source.split(/\r?\n/).filter(line => line.trim() && !line.trim().startsWith("#") && !line.trim().startsWith("capa:")).map(line => line.split("\t"));
  }
  function parseSeriesFichaIndex(source) {
    const index = new Map(), base = source.match(/^capa:\s*(https?:\/\/\S+)/mi);
    if (base) seriesPosterBase = base[1].replace(/\/+$/, "");
    for (const fields of seriesMetadataRows(source)) {
      if (fields[0] !== "s" || fields.length < 5) continue;
      const key = normalizeSeriesTitle(fields[1]); if (!key) continue;
      const item = {tmdbId:fields[2]||"",posterPath:fields[3]||"",genres:fields[4]||"",originCountry:fields[5]||""};
      const old = index.get(key);
      if (!old || (!old.tmdbId && item.tmdbId) || (!old.posterPath && item.posterPath)) index.set(key,item);
    }
    return index;
  }
  function parseSeriesDetailsIndex(source) {
    const index = new Map();
    for (const fields of seriesMetadataRows(source)) {
      if (fields[0] !== "s" || fields.length < 6) continue;
      const key = normalizeSeriesTitle(fields[1]); if (!key) continue;
      const num = v => v && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null;
      const item = {year:num(fields[2]),rating:num(fields[3]),certification:(fields[4]||"").trim(),popularity:num(fields[5])};
      const rows = index.get(key) || []; rows.push(item); index.set(key,rows);
    }
    return index;
  }
  function enrichAndSortSeries(list) {
    for (const s of list) {
      const key = normalizeSeriesTitle(s.title), ficha = seriesFichaIndex.get(key);
      if (ficha) {
        s.tmdb_id=ficha.tmdbId; s.genres=ficha.genres;
        if (ficha.originCountry) s.origin_country=ficha.originCountry.split(/[;,|]/).map(v=>v.trim()).filter(Boolean);
        if ((!s.poster || !/^https?:\/\//i.test(s.poster)) && ficha.posterPath)
          s.poster=seriesPosterBase+(ficha.posterPath.startsWith("/")?ficha.posterPath:"/"+ficha.posterPath);
      }
      const rows=seriesDetailsIndex.get(key)||[], d=rows.length===1?rows[0]:null;
      if (d) {s.year=d.year;s.rating=d.rating;s.certification=d.certification;s.popularity=d.popularity;}
    }
    return [...list].map((s,i)=>({...s,_order:i})).sort((a,b)=>{
      const ay=Number.isFinite(a.year)?a.year:null, by=Number.isFinite(b.year)?b.year:null;
      if(ay!==by){if(ay===null)return 1;if(by===null)return -1;return by-ay;}
      const ap=Number.isFinite(a.popularity)&&a.popularity>0?a.popularity:null, bp=Number.isFinite(b.popularity)&&b.popularity>0?b.popularity:null;
      if(ap!==bp){if(ap===null)return 1;if(bp===null)return -1;return bp-ap;}
      const ar=Number.isFinite(a.rating)?a.rating:null, br=Number.isFinite(b.rating)?b.rating:null;
      if(ar!==br){if(ar===null)return 1;if(br===null)return -1;return br-ar;}
      return a._order-b._order;
    }).map(({_order,...s})=>s);
  }

  function seriesGenres(series) {
    return String(series.genres || "").split(",").map(g=>g.trim()).filter(Boolean);
  }
  function isJapaneseAnime(series) {
    const genres=seriesGenres(series).map(g=>g.toLocaleLowerCase("pt-BR"));
    const animation=genres.some(g=>g==="animação"||g==="animation");
    const rawCountry=series.origin_country ?? series.originCountry ?? series.origin_countries ?? series.country ?? "";
    const countries=(Array.isArray(rawCountry)?rawCountry:String(rawCountry).split(/[;,|]/))
      .map(value=>String(value).trim().toUpperCase()).filter(Boolean);
    const japanese=countries.includes("JP")||countries.includes("JPN")||
      String(series.original_language||"").toLowerCase()==="ja";
    return animation && japanese;
  }
  function createSeriesCard(s) {
    const image = s.poster ? '<img loading="lazy" src="'+safe(s.poster)+'" alt="Capa de '+safe(s.title)+'">' : '<div class="poster-fallback">'+safe(s.title.slice(0,1).toUpperCase())+'</div>';
    const year = Number.isFinite(s.year) ? String(s.year) : "Ano não informado";
    const rating = Number.isFinite(s.rating) ? '★ '+s.rating.toFixed(1) : "Nota não informada";
    const genres = seriesGenres(s).join(" · ");
    const genreLine = genres ? '<p class="series-genres">'+safe(genres)+'</p>' : '<p class="series-genres">Gêneros não informados</p>';
    return '<article class="series-card" data-id="'+safe(s.id)+'">'+image+'<h3>'+safe(s.title)+'</h3><p class="series-year-rating">'+safe(year)+' <span>·</span> '+safe(rating)+'</p>'+genreLine+'<p class="series-episodes">'+s.season_count+' temporadas · '+s.episode_count+' episódios</p></article>';
  }
  function getSeriesGroups(term = "") {
    const normalizedTerm=term.trim().toLocaleLowerCase("pt-BR");
    const all=(state.index?.series||[]).filter(s=>s.title.toLocaleLowerCase("pt-BR").includes(normalizedTerm));
    const catalogYears=(state.index?.series||[]).map(s=>s.year).filter(Number.isFinite);
    const latestYear=catalogYears.length?Math.max(...catalogYears):null;
    const groups=[];
    if(latestYear!==null){
      const launches=all.filter(s=>s.year===latestYear);
      if(launches.length)groups.push({name:"Lançamentos "+latestYear,items:launches});
    }
    const animes=all.filter(isJapaneseAnime);
    if(animes.length)groups.push({name:"Animes",items:animes});
    const nonAnime=all.filter(s=>!isJapaneseAnime(s));
    const genres=[...new Set(nonAnime.flatMap(seriesGenres))].sort((a,b)=>a.localeCompare(b,"pt-BR"));
    for(const genre of genres){
      const items=nonAnime.filter(s=>seriesGenres(s).some(g=>g.toLocaleLowerCase("pt-BR")===genre.toLocaleLowerCase("pt-BR")));
      if(items.length)groups.push({name:genre,items});
    }
    if(all.length)groups.push({name:"Todas as séries",items:all});
    return groups;
  }
  function renderSeriesShelves() {
    const rows=$("category-rows"), term=search.value.trim();
    rows.innerHTML="";
    for(const group of getSeriesGroups(term)){
      const section=document.createElement("section");section.className="series-category-row";
      const heading=document.createElement("div");heading.className="series-category-heading";
      const title=document.createElement("h3");title.textContent=group.name;
      const view=document.createElement("button");view.type="button";view.className="series-view-category";
      view.textContent="Ver todos ("+group.items.length+") →";
      view.addEventListener("click",()=>openSeriesCategory(group.name));
      heading.append(title,view);
      const preview=document.createElement("div");preview.className="series-preview-grid";
      group.items.slice(0,8).forEach(series=>preview.insertAdjacentHTML("beforeend",createSeriesCard(series)));
      section.append(heading,preview);rows.append(section);
    }
    if(!rows.children.length){const note=document.createElement("p");note.className="empty";note.textContent="Nenhuma série encontrada.";rows.append(note);}
  }
  function openSeriesCategory(name) {
    state.selectedCategory=name;state.page=1;
    $("category-view").hidden=false;$("shelves-view").hidden=true;
    renderGrid();window.scrollTo({top:0,behavior:"smooth"});
  }
  function showSeriesShelves() {
    state.selectedCategory=null;state.page=1;
    $("category-view").hidden=true;$("shelves-view").hidden=false;
    renderSeriesShelves();window.scrollTo({top:0,behavior:"smooth"});
  }
  function populateSeriesFilterYears() {
    const select=$("series-filter-year");
    const years=[...new Set((state.index?.series||[]).map(s=>s.year).filter(Number.isFinite))].sort((a,b)=>b-a);
    select.innerHTML='<option value="">Todos os anos</option>'+years.map(year=>'<option value="'+year+'">'+year+'</option>').join("");
    select.value=state.filters.year;
  }
  function setupSeriesFilters() {
    const toggle=$("series-filter-toggle"),panel=$("series-filter-panel");
    toggle.addEventListener("click",()=>{panel.hidden=!panel.hidden;toggle.setAttribute("aria-expanded",String(!panel.hidden));});
    $("series-filter-year").addEventListener("change",e=>{state.filters.year=e.target.value;state.page=1;if(!state.selectedCategory)openSeriesCategory("Todas as séries");else renderGrid();});
    $("series-filter-rating").addEventListener("change",e=>{state.filters.rating=e.target.value;state.page=1;if(!state.selectedCategory)openSeriesCategory("Todas as séries");else renderGrid();});
    $("series-filter-reset").addEventListener("click",()=>{
      state.filters.year="";state.filters.rating="";
      $("series-filter-year").value="";$("series-filter-rating").value="";
      state.page=1;if(state.selectedCategory)renderGrid();
    });
  }
  setupSeriesFilters();
  function renderGrid() {
    populateSeriesFilterYears();
    state.pageSize = window.matchMedia("(min-width: 901px)").matches ? 35 : 30;
    const term = search.value.trim().toLocaleLowerCase("pt-BR");
    let items=(state.index?.series||[]).filter(s=>{
      const yearMatches=!state.filters.year||String(s.year||"")===state.filters.year;
      return yearMatches&&s.title.toLocaleLowerCase("pt-BR").includes(term);
    });
    if(!term){
      if(state.selectedCategory==="Todas as séries"){} 
      else if(state.selectedCategory==="Animes"){items=items.filter(isJapaneseAnime);}
      else if(state.selectedCategory?.startsWith("Lançamentos ")){const year=Number(state.selectedCategory.slice(12));items=items.filter(s=>s.year===year);}
      else if(state.selectedCategory){items=items.filter(s=>!isJapaneseAnime(s)&&seriesGenres(s).some(g=>g.toLocaleLowerCase("pt-BR")===state.selectedCategory.toLocaleLowerCase("pt-BR")));}
    }
    if(state.filters.rating==="top"){
      items=items.filter(s=>Number.isFinite(s.rating)&&s.rating>9).sort((a,b)=>b.rating-a.rating);
    }else if(state.filters.rating){
      const minimum=Number(state.filters.rating);
      items=items.filter(s=>Number.isFinite(s.rating)&&s.rating>=minimum).sort((a,b)=>a.rating-b.rating);
    }
    const totalPages=Math.max(1,Math.ceil(items.length/state.pageSize));
    state.page=Math.min(state.page,totalPages);
    const start=(state.page-1)*state.pageSize;
    $("grid").innerHTML=items.slice(start,start+state.pageSize).map(createSeriesCard).join("");
    $("category-title").textContent=term?"Resultados da busca":(state.selectedCategory||"Todas as séries");
    $("category-status").textContent=items.length+(items.length===1?" série encontrada":" séries encontradas")+" · "+state.pageSize+" por página";
    $("category-count").textContent=items.length.toLocaleString("pt-BR")+" séries";
    $("empty").hidden=items.length!==0;
    renderPagination(totalPages,items.length);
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
  async function loadSeries(id, resumeRecord = null) {
    const item = state.index.series.find(s => s.id === id);
    if (!item) return;
    $("catalog-view").hidden = true; $("detail-view").hidden = false;
    $("detail-title").textContent = item.title;
    const detailYear=Number.isFinite(item.year)?String(item.year):"Ano não informado";
    const detailRating=Number.isFinite(item.rating)?"★ "+item.rating.toFixed(1):"Nota não informada";
    const detailGenres=String(item.genres||"").split(",").map(g=>g.trim()).filter(Boolean).join(" · ")||"Gêneros não informados";
    $("detail-meta").textContent = detailYear+" · "+detailRating+" · "+detailGenres+" · "+item.season_count+" temporadas · "+item.episode_count+" episódios";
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
      if (resumeRecord) {
        const savedSeason=seasons.find(s=>s.number===resumeRecord.season);
        const savedEpisode=savedSeason?.episodes.find(ep=>ep.number===resumeRecord.episode);
        const savedSourceIndex=savedEpisode?.sources.findIndex(src=>src.url===resumeRecord.url) ?? -1;
        if(savedSeason&&savedEpisode&&savedSourceIndex>=0){selectSeason(savedSeason.number);openPlayer(savedEpisode.number,savedSourceIndex,resumeRecord);return;}
      }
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
  function openPlayer(episodeNumber, sourceIndex, resumeRecord = null) {
    const season = state.currentData.seasons.find(s => s.number === state.season);
    const episode = season?.episodes.find(e => e.number === episodeNumber);
    const source = episode?.sources[sourceIndex];
    if (!source) return;
    const video = $("video");
    state.activePlayback={seriesId:state.current.id,seriesTitle:state.current.title,season:state.season,episode:episodeNumber,url:source.url,language:source.language};
    video.onloadedmetadata=()=>{
      const saved=resumeRecord||readSeriesProgress().find(item=>item.seriesId===state.current?.id&&item.season===state.season&&item.episode===episodeNumber&&item.url===source.url);
      if(saved&&saved.position>0&&saved.position<video.duration-20)video.currentTime=saved.position;
    };
    video.ontimeupdate=()=>saveSeriesProgress(false);
    video.onpause=()=>saveSeriesProgress(true);
    video.onended=()=>{
      writeSeriesProgress(readSeriesProgress().filter(item=>!(item.seriesId===state.current?.id&&item.season===state.season&&item.episode===episodeNumber)));
      renderSeriesContinue();state.activePlayback=null;
    };
    $("playing-title").textContent = state.current.title+" · "+(state.season ? "T"+state.season+" " : "")+"E"+episodeNumber+" · "+source.language;
    $("player").hidden = false;
    video.src = source.url; video.load();
    const play = video.play(); if (play?.catch) play.catch(() => {});
  }
  grid.addEventListener("click", e => { const card=e.target.closest(".series-card"); if(card) loadSeries(card.dataset.id); });
  $("category-rows").addEventListener("click", e => { const card=e.target.closest(".series-card"); if(card) loadSeries(card.dataset.id); });
  $("category-back").addEventListener("click", showSeriesShelves);
  $("seasons").addEventListener("click", e => { const b=e.target.closest("button[data-season]"); if(b) selectSeason(Number(b.dataset.season)); });
  $("episodes").addEventListener("click", e => { const b=e.target.closest("button[data-source]"); if(b) openPlayer(Number(b.dataset.episode),Number(b.dataset.source)); });
  $("back").addEventListener("click", () => { $("detail-view").hidden=true; $("catalog-view").hidden=false; state.current=null; });
  $("close-player").addEventListener("click", () => { $("video").pause(); saveSeriesProgress(true); $("video").removeAttribute("src"); $("video").load(); $("player").hidden=true; state.activePlayback=null; });
  $("player").addEventListener("click", e => { if(e.target === $("player")) $("close-player").click(); });
  search.addEventListener("input", () => {
    state.page=1;
    if(search.value.trim()){
      $("category-view").hidden=false;
      $("shelves-view").hidden=true;
      renderGrid();
    } else if(state.selectedCategory){
      $("category-view").hidden=false;
      $("shelves-view").hidden=true;
      renderGrid();
    } else {
      $("category-view").hidden=true;
      $("shelves-view").hidden=false;
      renderSeriesShelves();
    }
  });
  let lastResponsivePageSize = state.pageSize;
  window.addEventListener("resize", () => {
    const nextPageSize = window.matchMedia("(min-width: 901px)").matches ? 35 : 30;
    if (nextPageSize !== lastResponsivePageSize) {
      lastResponsivePageSize = nextPageSize;
      state.page = 1;
      if(state.selectedCategory)renderGrid(); else renderSeriesShelves();
    }
  });
  $("pagination").addEventListener("click", e => {
    const button = e.target.closest("button[data-page]");
    if (!button || button.disabled) return;
    state.page = Number(button.dataset.page);
    renderGrid();
    window.scrollTo({top:grid.getBoundingClientRect().top + window.scrollY - 80,behavior:"smooth"});
  });
  async function init() {
    try {
      const response = await fetch(DATA_ROOT+"series-index.json", {cache:"no-store"});
      if (!response.ok) throw new Error("HTTP "+response.status);
      state.index = await response.json();
      const metadata = await Promise.allSettled([
        fetch("https://raw.githubusercontent.com/serrabr/Brunocanais/main/fichas.txt", {cache:"no-store"}).then(r => {if(!r.ok) throw new Error("fichas HTTP "+r.status); return r.text();}),
        fetch("https://raw.githubusercontent.com/serrabr/Brunocanais/main/detalhes.txt", {cache:"no-store"}).then(r => {if(!r.ok) throw new Error("detalhes HTTP "+r.status); return r.text();})
      ]);
      if(metadata[0].status==="fulfilled") seriesFichaIndex=parseSeriesFichaIndex(metadata[0].value);
      if(metadata[1].status==="fulfilled") seriesDetailsIndex=parseSeriesDetailsIndex(metadata[1].value);
      state.index.series=enrichAndSortSeries(state.index.series||[]);
      $("series-count").textContent = state.index.series_count.toLocaleString("pt-BR");
      $("episode-count").textContent = state.index.episode_count.toLocaleString("pt-BR");
      populateSeriesFilterYears();
      renderSeriesShelves();
      renderSeriesContinue();
      showCatalogStatus("Catálogo atualizado · "+state.index.source_count.toLocaleString("pt-BR")+" opções de reprodução");
    } catch (error) {
      showCatalogStatus("O catálogo está sendo preparado ou ainda não foi publicado. Atualize esta página em alguns instantes.");
      grid.innerHTML = "";
      console.error("Falha ao carregar índice de séries:", error);
    }
  }
  init();
})();