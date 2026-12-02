const PLAYLIST_URL="https://raw.githubusercontent.com/bruno084i-cyber/Brunocanais/main/CanaisBR.m3U";
const grid=document.querySelector("#channel-grid"),filters=document.querySelector("#category-filters"),video=document.querySelector("#tv-player");
const placeholder=document.querySelector("#video-placeholder"),playingName=document.querySelector("#playing-name"),status=document.querySelector("#player-status"),message=document.querySelector("#player-message"),searchInput=document.querySelector("#channel-search");
let epgPromise=null,epgPrograms=new Map(),epgChannelNames=new Map(),epgSelectedChannel=null,epgCurrentId=null,epgRequestToken=0;
let channels=[],activeCategory="Todos",activeCard=null,hls=null,visibleChannels=[],currentChannelIndex=-1,currentChannel=null,connectionTimer=null,searchTerm="",playbackAttemptId=0,lastFailedAttemptId=-1,navigationDirection=1,autoSkipActive=false,playbackStartTime=0,playbackConfirmed=false;
function parsePlaylist(source){
 const result=[];let info="";
 for(const raw of source.split(/\r?\n/)){const line=raw.trim();if(!line)continue;
  if(line.startsWith("#EXTINF")){info=line;continue}
  if(line.startsWith("#")||!info)continue;
  const attr=name=>{const m=info.match(new RegExp(name+'="([^"]*)"',"i"));return m?m[1]:""};
  const comma=info.indexOf(",");const title=(comma>=0?info.slice(comma+1).trim():attr("tvg-name"))||attr("tvg-name")||"Canal sem nome";
  if(/^https?:\/\//i.test(line))result.push({name:title,tvgName:attr("tvg-name"),tvgId:attr("tvg-id"),logo:attr("tvg-logo"),group:attr("group-title")||"Outros",url:line});
  info="";
 }
 return result;
}
function normalizeSearch(value){return String(value||"").toLowerCase().trim()}
function filteredChannels(){
 const term=normalizeSearch(searchTerm);
 return channels.filter(c=>{
  const matchesCategory=activeCategory==="Todos"||c.group===activeCategory;
  const channelName=normalizeSearch(c.tvgName);
  return matchesCategory&&(!term||channelName.includes(term));
 });
}
function renderFilters(){
 const groups=[...new Set(channels.map(c=>c.group))].sort((a,b)=>a.localeCompare(b,"pt-BR"));
 filters.innerHTML="";
 ["Todos",...groups].forEach(group=>{const b=document.createElement("button");b.className="filter-button"+(group===activeCategory?" active":"");b.type="button";const count=group==="Todos"?channels.length:channels.filter(c=>c.group===group).length;b.innerHTML="<span>"+group+"</span><b>"+count+"</b>";b.addEventListener("click",()=>{activeCategory=group;renderFilters();renderChannels()});filters.append(b)});
 document.querySelector("#category-total").textContent=groups.length;
}
function updateChannelNavigation(){
 const previous=document.querySelector("#previous-channel"),next=document.querySelector("#next-channel");
 if(!previous||!next)return;
 previous.disabled=currentChannelIndex<=0;
 next.disabled=currentChannelIndex<0||currentChannelIndex>=visibleChannels.length-1;
}
function failChannel(attemptId){
 if(attemptId!==playbackAttemptId||lastFailedAttemptId===attemptId)return;
 lastFailedAttemptId=attemptId;
 if(connectionTimer){clearTimeout(connectionTimer);connectionTimer=null}
 if(hls){hls.destroy();hls=null}
 video.pause();video.removeAttribute("src");video.load();
 status.textContent="INDISPONÍVEL";
 status.classList.remove("playing");
 message.textContent="Canal sem sinal. Procurando outro canal…";
 if(autoSkipActive){
  const nextIndex=currentChannelIndex+navigationDirection;
  if(nextIndex>=0&&nextIndex<visibleChannels.length){
   setTimeout(()=>{if(attemptId===playbackAttemptId)playChannel(visibleChannels[nextIndex],grid.children[nextIndex],navigationDirection,true)},250);
  }else{
   autoSkipActive=false;
   message.textContent="Não há mais canais disponíveis nessa direção.";
   updateChannelNavigation();
  }
 }
}
function markChannelPlaying(attemptId){
 if(attemptId!==playbackAttemptId||playbackConfirmed)return;
 playbackConfirmed=true;
 if(connectionTimer){clearTimeout(connectionTimer);connectionTimer=null}
 autoSkipActive=false;
 status.textContent="AO VIVO";
 status.classList.add("playing");
 message.textContent="Reproduzindo transmissão ao vivo.";
 updateChannelNavigation();
}
function playChannel(channel,card,direction=1,continueScan=false){
 if(connectionTimer){clearTimeout(connectionTimer);connectionTimer=null}
 playbackAttemptId++;
 const attemptId=playbackAttemptId;
 navigationDirection=direction;
 if(!continueScan)autoSkipActive=true;
 currentChannel=channel;loadEpgForChannel(channel);
 currentChannelIndex=visibleChannels.findIndex(c=>c===channel);
 playbackStartTime=0;
 playbackConfirmed=false;
 updateChannelNavigation();
 if(hls){hls.destroy();hls=null}
 video.pause();video.removeAttribute("src");video.load();
 video.onplaying=()=>{if(attemptId===playbackAttemptId)playbackStartTime=video.currentTime};
 video.ontimeupdate=()=>{
  if(attemptId===playbackAttemptId&&video.currentTime>playbackStartTime+0.15)markChannelPlaying(attemptId);
 };
 video.onloadedmetadata=()=>{if(attemptId===playbackAttemptId){playbackStartTime=video.currentTime;message.textContent="Sinal recebido. Verificando reprodução…"}};
 video.onerror=()=>failChannel(attemptId);
 activeCard?.classList.remove("selected");activeCard=card;activeCard?.classList.add("selected");
 playingName.textContent=channel.name;document.querySelector("#player-channel-name").textContent=channel.name;status.textContent="CONECTANDO";status.classList.remove("playing");placeholder.hidden=true;
 message.textContent="Conectando à transmissão de "+channel.name+"…";
 connectionTimer=setTimeout(()=>{
  if(attemptId!==playbackAttemptId)return;
  if(playbackConfirmed)return;
  failChannel(attemptId);
 },3000);
 const url=channel.url;
 if(window.Hls&&Hls.isSupported()&&/\.m3u8(\?|$)/i.test(url)){
  hls=new Hls({enableWorker:true,lowLatencyMode:true});
  hls.loadSource(url);hls.attachMedia(video);
  hls.on(Hls.Events.MANIFEST_PARSED,()=>{
   if(attemptId!==playbackAttemptId)return;
   video.play().catch(()=>{if(attemptId===playbackAttemptId)message.textContent="Sem reprodução automática. Verificando sinal…"});
  });
  hls.on(Hls.Events.ERROR,(_,data)=>{
   if(data.fatal)failChannel(attemptId);
  });
 }else{
  video.src=url;
  video.play().catch(()=>{if(attemptId===playbackAttemptId)message.textContent="Verificando sinal da transmissão…"});
 }
}
function renderChannels(){
 const list=filteredChannels();visibleChannels=list;currentChannelIndex=visibleChannels.findIndex(c=>c===currentChannel);grid.innerHTML="";
 document.querySelector("#channel-count").textContent=list.length+" CANAIS";
 document.querySelector("#selected-category-title").textContent=activeCategory==="Todos"?"TODOS OS CANAIS":activeCategory.toLocaleUpperCase("pt-BR");
 list.forEach((channel,index)=>{
  const card=document.createElement("button");card.type="button";card.className="channel-card";card.setAttribute("aria-label","Assistir "+channel.name);
  let logo;if(channel.logo&&/^https?:\/\//i.test(channel.logo)){logo=document.createElement("img");logo.className="channel-logo";logo.alt="";logo.loading="lazy";logo.src=channel.logo;logo.onerror=()=>{const fallback=document.createElement("div");fallback.className="channel-logo channel-logo-fallback";fallback.textContent=channel.name.slice(0,1).toUpperCase();logo.replaceWith(fallback)}}else{logo=document.createElement("div");logo.className="channel-logo channel-logo-fallback";logo.textContent=channel.name.slice(0,1).toUpperCase()}
  const number=document.createElement("span");number.className="channel-number";number.textContent=String(index+1).padStart(2,"0");
  const copy=document.createElement("div");copy.className="channel-copy";const name=document.createElement("strong");name.textContent=channel.name;const group=document.createElement("span");group.textContent=channel.group;copy.append(name,group);card.append(number,logo,copy);card.addEventListener("click",()=>playChannel(channel,card));grid.append(card);
 });
 const empty=list.length===0;document.querySelector("#empty-state").hidden=!empty;
 document.querySelector("#empty-title").textContent=searchTerm.trim()?"Nenhum canal encontrado":"Nenhum canal nesta categoria";
 document.querySelector("#empty-description").textContent=searchTerm.trim()?"Tente outro nome ou escolha a categoria Todos.":"Selecione outra categoria para ver os canais disponíveis.";
 updateChannelNavigation();
}
document.querySelector("#previous-channel").addEventListener("click",()=>{if(currentChannelIndex>0){const index=currentChannelIndex-1;playChannel(visibleChannels[index],grid.children[index],-1)}});
document.querySelector("#next-channel").addEventListener("click",()=>{if(currentChannelIndex>=0&&currentChannelIndex<visibleChannels.length-1){const index=currentChannelIndex+1;playChannel(visibleChannels[index],grid.children[index],1)}});
searchInput.addEventListener("input",()=>{searchTerm=searchInput.value;if(searchTerm.trim()&&activeCategory!=="Todos"){activeCategory="Todos";renderFilters()}renderChannels()});

const EPG_URL="https://raw.githubusercontent.com/limaalef/BrazilTVEPG/main/claro.xml";
function normalizeEpg(value){return String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim()}
function normalizeEpgId(value){return normalizeEpg(value).replace(/\s+/g,"")}
function parseXmltvDate(value){
 const m=String(value||"").match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?\s*([+-]\d{4})?/);
 if(!m)return NaN;
 const utc=Date.UTC(+m[1],+m[2]-1,+m[3],+m[4],+m[5],+(m[6]||0));
 if(!m[7])return utc;
 const sign=m[7][0]==="-"?-1:1,offset=(+m[7].slice(1,3)*60)+(+m[7].slice(3,5));
 return utc-sign*offset*60000;
}
function epgText(node,tag){return node.getElementsByTagName(tag)[0]?.textContent?.trim()||""}
function loadEpg(){
 if(epgPromise)return epgPromise;
 epgPromise=fetch(EPG_URL,{cache:"no-cache"}).then(response=>{if(!response.ok)throw new Error("HTTP "+response.status);return response.text()}).then(xml=>{
  const doc=new DOMParser().parseFromString(xml,"application/xml");
  if(doc.querySelector("parsererror"))throw new Error("XML inválido");
  const channelIds=new Map(),channelNames=new Map();
  [...doc.getElementsByTagName("channel")].forEach(node=>{
   const id=node.getAttribute("id");if(!id)return;
   channelIds.set(normalizeEpgId(id),id);
   [...node.getElementsByTagName("display-name")].forEach(n=>{
    const name=normalizeEpg(n.textContent);if(name){if(!channelNames.has(name))channelNames.set(name,[]);channelNames.get(name).push(id)}
   });
  });
  const now=Date.now(),min=now-12*3600000,max=now+48*3600000,programs=new Map();
  [...doc.getElementsByTagName("programme")].forEach(node=>{
   const id=node.getAttribute("channel"),start=parseXmltvDate(node.getAttribute("start")),stop=parseXmltvDate(node.getAttribute("stop"));
   if(!id||!Number.isFinite(start)||!Number.isFinite(stop)||stop<min||start>max)return;
   if(!programs.has(id))programs.set(id,[]);
   programs.get(id).push({start,stop,title:epgText(node,"title"),description:epgText(node,"desc")});
  });
  programs.forEach(list=>list.sort((a,b)=>a.start-b.start));
  epgPrograms=programs;epgChannelNames=channelNames;
  return {channelIds,channelNames};
 }).catch(error=>{epgPromise=null;throw error});
 return epgPromise;
}
function findEpgId(channel,index){
 const exact=index.channelIds.get(normalizeEpgId(channel.tvgId));
 if(exact)return exact;
 const names=[channel.tvgName,channel.name].map(normalizeEpg).filter(Boolean);
 for(const name of names){const ids=index.channelNames.get(name);if(ids?.length)return ids[0]}
 const simplify=s=>normalizeEpg(s).replace(/\b(hd|sd|fhd|uhd|4k)\b/g,"").replace(/\s+/g," ").trim();
 for(const name of names){const target=simplify(name);if(!target)continue;const matches=[...index.channelNames.entries()].filter(([label])=>simplify(label)===target).flatMap(([,ids])=>ids);if(matches.length)return matches[0]}
 return null;
}
function formatEpgTime(timestamp){return new Intl.DateTimeFormat("pt-BR",{hour:"2-digit",minute:"2-digit"}).format(new Date(timestamp))}
function setEpgText(id,value){const el=document.getElementById(id);if(el)el.textContent=value}
function loadEpgForChannel(channel){
 const token=++epgRequestToken;epgSelectedChannel=channel;epgCurrentId=null;
 const now=document.getElementById("epg-now"),track=document.getElementById("epg-progress-track"),times=document.getElementById("epg-times"),next=document.getElementById("epg-next"),foot=document.getElementById("epg-foot");
 now.textContent="Consultando a grade de programação…";track.hidden=true;times.hidden=true;next.hidden=true;foot.textContent="Carregando guia de programação";
 loadEpg().then(index=>{
  if(token!==epgRequestToken)return;
  const id=findEpgId(channel,index);epgCurrentId=id;
  renderEpgSchedule(id?(epgPrograms.get(id)||[]):[],channel,id);
 }).catch(error=>{
  if(token!==epgRequestToken)return;
  console.warn("EPG indisponível:",error);
  now.textContent="Não foi possível carregar a programação agora.";
  foot.textContent="Tente novamente mais tarde • Fonte externa";
 });
}
function renderEpgSchedule(list,channel,matchedId){
 const now=Date.now(),current=list.find(p=>p.start<=now&&p.stop>now),upcoming=list.find(p=>p.start>now);
 const track=document.getElementById("epg-progress-track"),bar=document.getElementById("epg-progress"),times=document.getElementById("epg-times"),next=document.getElementById("epg-next"),foot=document.getElementById("epg-foot");
 if(!matchedId||(!current&&!upcoming)){
  setEpgText("epg-now","Programação não encontrada para este canal.");
  track.hidden=true;times.hidden=true;next.hidden=true;
  foot.textContent="Este canal ainda não possui correspondência na grade disponível.";
  return;
 }
 if(current){
  setEpgText("epg-now",current.title||"Programa sem título");
  const pct=Math.max(0,Math.min(100,((now-current.start)/(current.stop-current.start))*100));
  bar.style.width=pct.toFixed(1)+"%";track.hidden=false;
  times.textContent=formatEpgTime(current.start)+" — "+formatEpgTime(current.stop)+" • "+Math.round(pct)+"%";times.hidden=false;
 }else{
  setEpgText("epg-now","Nenhum programa identificado neste horário.");
  track.hidden=true;times.hidden=true;
 }
 if(upcoming){next.textContent="A SEGUIR  "+formatEpgTime(upcoming.start)+"  •  "+(upcoming.title||"Programa sem título");next.hidden=false}else{next.hidden=true}
 foot.textContent="Grade prevista • Fonte: BrazilTVEPG / Claro TV+";
}
setInterval(()=>{if(epgSelectedChannel&&epgCurrentId)renderEpgSchedule(epgPrograms.get(epgCurrentId)||[],epgSelectedChannel,epgCurrentId)},60000);

async function init(){
 try{const response=await fetch(PLAYLIST_URL,{cache:"no-store"});if(!response.ok)throw new Error("HTTP "+response.status);channels=parsePlaylist(await response.text());if(!channels.length)throw new Error("Playlist vazia");renderFilters();renderChannels();document.querySelector("#load-error").hidden=true}
 catch(error){console.error("Erro ao carregar canais:",error);document.querySelector("#channel-count").textContent="Falha ao carregar a lista";document.querySelector("#load-error").hidden=false}
}
init();