/* Administração do acervo. Os dados vêm do servidor e são gravados como rascunho ou publicados. */

const $ = id => document.getElementById(id);

let albuns = [];
let atual = -1;          // índice do álbum selecionado (-1 = vista da biblioteca)
let filtroLista = "todos";
let termoBusca = "";
let sujo = false;        // há alterações não gravadas no GitHub?
let ctxFaixa = -1;       // faixa cujo vídeo está no painel
let playerAdmin = null, playerPronto = false, ytPronto = false, videoPendente = null;
let timerAdmin = null, ultimaTocandoKey = "", seguirVideoAdmin = true, ultimoTecladoTextoTs = 0;
let alvoMidia = null;    // textarea aguardando inserção de imagem ilustrativa
let letrasRecolhidas = new Set(); // índices das faixas com a letra recolhida

/* ---------- utilidades ---------- */
function slug(s) {
  return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
function alb() { return atual >= 0 ? albuns[atual] : null; }
function msg(t, erro = false) {
  const el = $("status");
  el.textContent = t || "";
  el.classList.toggle("erro", !!erro);
}
function marcarSujo() { sujo = true; }
window.addEventListener("beforeunload", e => {
  if (sujo) { e.preventDefault(); e.returnValue = ""; }
});

/* ---------- pré-visualização preliminar (localStorage + ?preview=1) ---------- */
function salvarEstadoPreview() {
  try {
    localStorage.setItem(PREVIEW_STORAGE_KEY, JSON.stringify(albuns));
    return true;
  } catch (e) {
    msg("Não foi possível preparar a pré-visualização local.", true);
    return false;
  }
}

function abrirPreviewAlbum() {
  const a = alb();
  if (!a) return;
  if (!a.id) { msg("Defina um título/endereço antes de pré-visualizar.", true); return; }
  if (!salvarEstadoPreview()) return;
  window.open(`album.html?id=${encodeURIComponent(a.id)}&preview=1`, "_blank", "noopener");
}

function abrirPreviewFaixa(indiceFaixa) {
  const a = alb();
  if (!a || !a.id) { msg("Defina um título/endereço do álbum antes de pré-visualizar.", true); return; }
  const f = a.faixas && a.faixas[indiceFaixa];
  if (!f || !f.youtubeId) {
    msg("Informe o link ou ID do YouTube desta faixa antes de pré-visualizar.", true);
    return;
  }
  if (!salvarEstadoPreview()) return;
  window.open(`faixa.html?album=${encodeURIComponent(a.id)}&faixa=${indiceFaixa}&preview=1`, "_blank", "noopener");
}

/* ---------- editor Markdown: botões + atalhos ---------- */
function dispararMudanca(ta) {
  ta.dispatchEvent(new Event("input", { bubbles: true }));
  ta.dispatchEvent(new Event("change", { bubbles: true }));
}

function inserirNoCursor(ta, trecho) {
  const inicio = ta.selectionStart ?? ta.value.length;
  const fim = ta.selectionEnd ?? ta.value.length;
  ta.value = ta.value.slice(0, inicio) + trecho + ta.value.slice(fim);
  const pos = inicio + trecho.length;
  ta.focus();
  ta.setSelectionRange(pos, pos);
  dispararMudanca(ta);
}

function inserirImagemNoTextarea(ta, url, legenda, emBloco) {
  const md = `![${String(legenda || "").trim()}](${String(url || "").trim()})`;
  const ehNotas = ta.matches("textarea[data-c='notas']");

  if (ehNotas) {
    // Nas notas de rodapé: se estiver vazio, cria nota da linha 1; caso contrário, insere na linha atual ou abaixo da nota
    if (!ta.value.trim()) {
      inserirNoCursor(ta, `1 | ${md}`);
      return;
    }
    const inicio = ta.selectionStart ?? ta.value.length;
    const antes = ta.value.slice(0, inicio);
    const trecho = (antes && !antes.endsWith("\n")) ? `\n${md}` : md;
    inserirNoCursor(ta, trecho);
    return;
  }

  const trecho = emBloco ? `\n\n${md}\n\n` : ` ${md}`;
  inserirNoCursor(ta, trecho);
}

function inserirImagemViaUrl(ta, emBloco = true) {
  if (!ta) return;
  if (ta.id === "a-intro" && ta.hidden) fecharPreviewIntro();
  const url = prompt("Cole o link (URL) da imagem na internet:", "https://");
  if (!url || !url.trim()) return;
  const limpa = url.trim();
  if (!urlImagemValida(limpa)) {
    msg("Link de imagem inválido. Use um endereço completo começando com https:// (ou imagens/...).", true);
    return;
  }
  const legenda = prompt("Legenda da imagem (opcional):", "") ?? "";
  inserirImagemNoTextarea(ta, limpa, legenda, emBloco);
  msg("Imagem por link inserida no texto.");
}

function envolverSelecao(ta, marcador, placeholder) {
  const valor = ta.value;
  let inicio = ta.selectionStart ?? valor.length;
  let fim = ta.selectionEnd ?? valor.length;
  const mLen = marcador.length;
  const sel = valor.slice(inicio, fim);

  if (sel.length >= mLen * 2 && sel.startsWith(marcador) && sel.endsWith(marcador)) {
    const miolo = sel.slice(mLen, sel.length - mLen);
    ta.value = valor.slice(0, inicio) + miolo + valor.slice(fim);
    ta.focus();
    ta.setSelectionRange(inicio, inicio + miolo.length);
    dispararMudanca(ta);
    return;
  }

  if (inicio >= mLen && valor.slice(inicio - mLen, inicio) === marcador && valor.slice(fim, fim + mLen) === marcador) {
    ta.value = valor.slice(0, inicio - mLen) + sel + valor.slice(fim + mLen);
    ta.focus();
    ta.setSelectionRange(inicio - mLen, fim - mLen);
    dispararMudanca(ta);
    return;
  }

  const conteudo = sel || placeholder;
  ta.value = valor.slice(0, inicio) + marcador + conteudo + marcador + valor.slice(fim);
  ta.focus();
  ta.setSelectionRange(inicio + mLen, inicio + mLen + conteudo.length);
  dispararMudanca(ta);
}

function aplicarLink(ta) {
  const valor = ta.value;
  const inicio = ta.selectionStart ?? valor.length;
  const fim = ta.selectionEnd ?? valor.length;
  const sel = valor.slice(inicio, fim);

  const texto = sel || prompt("Texto do link:", "");
  if (texto === null) return;
  const url = prompt("Endereço do link (URL):", "https://");
  if (!url || !url.trim()) return;

  const trecho = `[${texto || url.trim()}](${url.trim()})`;
  ta.value = valor.slice(0, inicio) + trecho + valor.slice(fim);
  ta.focus();
  const pos = inicio + trecho.length;
  ta.setSelectionRange(pos, pos);
  dispararMudanca(ta);
}

function alternarCitacao(ta) {
  const valor = ta.value;
  const inicio = ta.selectionStart ?? valor.length;
  const fim = ta.selectionEnd ?? valor.length;
  const ehNotas = ta.matches("textarea[data-c='notas']");

  const inicioLinha = valor.lastIndexOf("\n", Math.max(0, inicio - 1)) + 1;
  let fimLinha = valor.indexOf("\n", fim);
  if (fimLinha === -1) fimLinha = valor.length;

  const bloco = valor.slice(inicioLinha, fimLinha);
  const linhas = bloco.split("\n");

  const ehCitada = l => {
    if (!l.trim()) return true;
    if (ehNotas) {
      const m = l.match(/^(\s*\d+\s*\|\s*)(.*)$/);
      if (m) return /^\s*>/.test(m[2]);
    }
    return /^\s*>/.test(l);
  };
  const todasCitadas = linhas.every(ehCitada);

  const novoBloco = linhas
    .map(l => {
      if (ehNotas) {
        const m = l.match(/^(\s*\d+\s*\|\s*)(.*)$/);
        if (m) {
          const corpo = todasCitadas
            ? m[2].replace(/^\s*>\s?/, "")
            : (m[2].trim() ? `> ${m[2]}` : "> ");
          return m[1] + corpo;
        }
      }
      if (todasCitadas) return l.replace(/^\s*>\s?/, "");
      return l.trim() ? `> ${l}` : ">";
    })
    .join("\n");

  ta.value = valor.slice(0, inicioLinha) + novoBloco + valor.slice(fimLinha);
  ta.focus();
  ta.setSelectionRange(inicioLinha, inicioLinha + novoBloco.length);
  dispararMudanca(ta);
}

function executarAcaoMd(ta, acao) {
  if (!ta) return;
  if (acao === "bold") envolverSelecao(ta, "**", "texto");
  else if (acao === "italic") envolverSelecao(ta, "*", "texto");
  else if (acao === "link") aplicarLink(ta);
  else if (acao === "quote") alternarCitacao(ta);
}

function fecharPreviewIntro() {
  const ta = $("a-intro");
  const pv = $("preview-a-intro");
  const btn = document.querySelector("button[data-preview='a-intro']");
  if (ta) ta.hidden = false;
  if (pv) pv.hidden = true;
  if (btn) btn.textContent = "Pré-visualizar";
}

function alternarPreviewIntro() {
  const ta = $("a-intro");
  const pv = $("preview-a-intro");
  const btn = document.querySelector("button[data-preview='a-intro']");
  const a = alb();
  if (!ta || !pv || !btn || !a) return;

  const abrindo = pv.hidden;
  if (!abrindo) {
    fecharPreviewIntro();
    return;
  }

  const bgPv = hexValido(a.corFundo) || "#0b0b0b";
  const accPv = hexValido(a.corComplementar) || "#ffffff";
  pv.dataset.tema = corClara(bgPv) ? "claro" : "escuro";
  pv.style.setProperty("--bg", bgPv);
  pv.style.setProperty("--acc", accPv);
  pv.style.setProperty("--acc-texto", corTextoSobreDestaque(bgPv, accPv));
  pv.innerHTML = ta.value.trim() ? paragrafos(ta.value) : '<p class="ajuda">Nada escrito ainda.</p>';
  diagramarMidiasTexto(pv);
  ta.hidden = true;
  pv.hidden = false;
  btn.textContent = "Voltar a editar";
}

// Delegação global para os botões da toolbar e atalhos Ctrl+B / Ctrl+I / Ctrl+K
document.addEventListener("click", e => {
  const btnPreview = e.target.closest("button[data-preview='a-intro']");
  if (btnPreview) {
    alternarPreviewIntro();
    return;
  }

  const btnImgUrl = e.target.closest("button[data-inserir-img-url]");
  if (btnImgUrl) {
    const alvoId = btnImgUrl.dataset.inserirImgUrl;
    let ta = alvoId ? $(alvoId) : null;
    if (!ta) {
      const editor = btnImgUrl.closest(".md-editor");
      ta = editor ? editor.querySelector("textarea") : null;
    }
    if (ta) inserirImagemViaUrl(ta, !ta.matches("textarea[data-c='notas']"));
    return;
  }

  const btnMd = e.target.closest("button[data-md]");
  if (!btnMd) return;

  const alvoId = btnMd.dataset.alvo;
  let ta = alvoId ? $(alvoId) : null;
  if (!ta) {
    const editor = btnMd.closest(".md-editor");
    ta = editor ? editor.querySelector("textarea") : null;
  }
  if (ta && !ta.hidden) {
    executarAcaoMd(ta, btnMd.dataset.md);
  }
});

document.addEventListener("keydown", e => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  const ta = e.target;
  if (!ta || !ta.matches("textarea")) return;
  const suportado = ta.id === "a-intro" || ta.matches("textarea[data-c='intro'], textarea[data-c='notas']");
  if (!suportado) return;

  const tecla = e.key.toLowerCase();
  if (tecla === "b") {
    e.preventDefault();
    executarAcaoMd(ta, "bold");
  } else if (tecla === "i") {
    e.preventDefault();
    executarAcaoMd(ta, "italic");
  } else if (tecla === "k") {
    e.preventDefault();
    executarAcaoMd(ta, "link");
  }
});

/* ---------- inserção de imagem ilustrativa por upload ---------- */
function iniciarUploadMidia(textarea, emBloco = true) {
  if (!alb()) return;
  if (textarea && textarea.id === "a-intro" && textarea.hidden) fecharPreviewIntro();
  alvoMidia = { textarea, emBloco };
  $("midia-arquivo").click();
}

/* ---------- vídeo no painel ---------- */
function checarYouTubePronto() {
  if (window.YT && typeof window.YT.Player === "function") {
    ytPronto = true;
    return true;
  }
  return false;
}

window.onYouTubeIframeAPIReady = () => {
  ytPronto = true;
  if (videoPendente) {
    const v = videoPendente;
    videoPendente = null;
    carregarVideo(v.id, v.i);
  }
};

function atualizarTituloPlayer(indiceFaixa) {
  const el = $("player-admin-titulo");
  const a = alb();
  if (!el) return;
  const f = a && a.faixas && a.faixas[indiceFaixa];
  el.textContent = f ? `Faixa ${indiceFaixa + 1}${f.titulo ? " · " + f.titulo : ""}` : "Player";
}

function carregarVideo(idBruto, indiceFaixa) {
  const id = idYouTube(idBruto);
  if (!id) {
    msg("Informe um link ou ID válido do YouTube antes de carregar o vídeo.", true);
    return;
  }
  ctxFaixa = indiceFaixa;
  atualizarTituloPlayer(indiceFaixa);

  const box = $("player-admin-box");
  if (box) box.hidden = false;

  if (!checarYouTubePronto()) {
    videoPendente = { id, i: indiceFaixa };
    msg("Carregando API do YouTube…");
    if (!document.querySelector('script[src*="youtube.com/iframe_api"]')) {
      const s = document.createElement("script");
      s.src = "https://www.youtube.com/iframe_api";
      document.head.appendChild(s);
    }
    return;
  }

  limparDestaqueTocando();

  if (playerAdmin) {
    if (playerPronto && typeof playerAdmin.loadVideoById === "function") {
      playerAdmin.loadVideoById(id);
      iniciarMonitorPlayerAdmin();
      msg("Vídeo carregado no painel. Toque a música e clique em marcar ou pressione M.");
    } else {
      videoPendente = { id, i: indiceFaixa };
      msg("Carregando vídeo no painel…");
    }
    return;
  }

  msg("Carregando vídeo no painel…");
  const playerVars = { rel: 0, modestbranding: 1 };
  if (location.protocol.startsWith("http")) playerVars.origin = location.origin;

  playerAdmin = new YT.Player("player-admin", {
    width: "100%",
    height: "100%",
    videoId: id,
    playerVars,
    events: {
      onReady: () => {
        playerPronto = true;
        if (videoPendente) {
          const v = videoPendente;
          videoPendente = null;
          ctxFaixa = v.i;
          atualizarTituloPlayer(v.i);
          playerAdmin.loadVideoById(v.id);
        }
        iniciarMonitorPlayerAdmin();
        msg("Vídeo carregado no painel. Toque a música e clique em marcar ou pressione M.");
      },
      onStateChange: ev => {
        if (window.YT && ev.data === YT.PlayerState.PLAYING) {
          atualizarDestaqueAdmin(true);
        }
      },
      onError: ev => {
        msg(`O YouTube não conseguiu reproduzir este vídeo (erro ${ev.data}). Verifique o link ou se a incorporação está liberada.`, true);
      }
    }
  });
}

function limparDestaqueTocando() {
  ultimaTocandoKey = "";
  document.querySelectorAll(".tempo-linha.tocando").forEach(el => el.classList.remove("tocando"));
}

function iniciarMonitorPlayerAdmin() {
  if (timerAdmin) clearInterval(timerAdmin);
  timerAdmin = setInterval(atualizarDestaqueAdmin, 90);
}

function pararMonitorPlayerAdmin() {
  if (timerAdmin) {
    clearInterval(timerAdmin);
    timerAdmin = null;
  }
  limparDestaqueTocando();
}

// Verifica se o elemento está fora da área confortável visível da janela.
function elementoForaDaTela(el) {
  if (!el || el.offsetParent === null) return false;
  const r = el.getBoundingClientRect();
  return r.top < 96 || r.bottom > (window.innerHeight - 110);
}

// Acompanha o tempo do vídeo no painel do admin e destaca a linha correspondente da faixa carregada.
// Quando o vídeo está tocando e o verso ativo está fora da área visível, rola automaticamente até ele.
function atualizarDestaqueAdmin(forcarScroll = false) {
  if (!playerAdmin || !playerPronto || !playerAdmin.getCurrentTime) return;
  const box = $("player-admin-box");
  if (!box || box.hidden) return;
  const a = alb();
  if (!a || ctxFaixa < 0 || !a.faixas || !a.faixas[ctxFaixa]) return;
  const f = a.faixas[ctxFaixa];

  if (playerAdmin.getVideoData && f.youtubeId) {
    const vd = playerAdmin.getVideoData();
    if (vd && vd.video_id && vd.video_id !== f.youtubeId) return;
  }

  const t = playerAdmin.getCurrentTime();
  let melhorIdx = -1;
  let melhorTempo = -Infinity;
  (f.linhas || []).forEach((l, k) => {
    if (l.t != null && l.t <= t && l.t >= melhorTempo) {
      melhorTempo = l.t;
      melhorIdx = k;
    }
  });

  const ativa = (melhorIdx >= 0 && !ehLinhaPausa(f.linhas[melhorIdx])) ? melhorIdx : -1;
  const key = `${atual}:${ctxFaixa}:${ativa}`;
  const mudouLinha = key !== ultimaTocandoKey;

  if (mudouLinha) {
    ultimaTocandoKey = key;
    document.querySelectorAll(".tempo-linha.tocando").forEach(el => el.classList.remove("tocando"));
  }

  if (ativa < 0) return;

  const row = document.querySelector(`.faixa-admin[data-f="${ctxFaixa}"] .tempo-linha[data-k="${ativa}"]`);
  if (!row) return;
  if (mudouLinha) row.classList.add("tocando");

  const tocando = Boolean(playerAdmin.getPlayerState && playerAdmin.getPlayerState() === 1);
  if (!seguirVideoAdmin || (!mudouLinha && !forcarScroll) || (!tocando && !forcarScroll)) return;

  // Permite rolar mesmo com foco em inputs de tempo ou na área de versos; só pausa se estiver digitando ativamente em textos fora dos tempos
  const foco = document.activeElement;
  const digitandoOutroCampo = Boolean(
    foco &&
    foco.matches("input:not([data-t]), textarea:not([data-c='letra']), select")
  );
  const digitandoLetraAgora = Boolean(
    foco && foco.matches("textarea[data-c='letra']") && (Date.now() - ultimoTecladoTextoTs < 1400)
  );
  if (digitandoOutroCampo || digitandoLetraAgora) return;

  if (elementoForaDaTela(row)) {
    row.scrollIntoView({ block: "center", behavior: "smooth" });
  }
}

function tempoAtual() {
  if (!playerAdmin || !playerPronto || !playerAdmin.getCurrentTime) return null;
  return Math.round(playerAdmin.getCurrentTime() * 100) / 100;
}

/* ---------- prévias ---------- */
function atualizarPreviaFonte() {
  const a = alb();
  const nome = ($("a-fonte").value || "").trim() || "Outfit";
  const ehOutfit = nome.toLowerCase() === "outfit";
  carregarFonteTitulo(nome);

  const bg = hexValido($("a-fundo").value) || (a && hexValido(a.corFundo)) || "#0b0b0b";
  const acc = hexValido($("a-acc").value) || (a && hexValido(a.corComplementar)) || "#ffffff";
  const claro = corClara(bg);

  const infoTema = $("previa-tema-info");
  if (infoTema) {
    infoTema.textContent = claro
      ? "Fundo claro · texto preto"
      : "Fundo escuro · texto branco";
  }

  const cartao = $("previa-titulo-cartao");
  if (cartao) {
    cartao.dataset.tema = claro ? "claro" : "escuro";
    cartao.style.setProperty("--bg", bg);
    cartao.style.setProperty("--acc", acc);
    cartao.style.setProperty("--acc-texto", corTextoSobreDestaque(bg, acc));
  }

  const el = $("previa-fonte");
  if (!el) return;

  const titulo = ($("a-titulo").value || "").trim() || "Babel's Discotheque";
  const mapaLh = { estreita: "0.82", normal: "0.96", larga: "1.14" };
  const lh = mapaLh[(a && a.tituloLinha) || "normal"] || mapaLh.normal;

  el.textContent = titulo;
  el.style.fontFamily = `"${nome.replace(/"/g, "")}", Outfit, Comfortaa, sans-serif`;
  el.style.fontWeight = ehOutfit ? "800" : "700";
  el.style.textTransform = ehOutfit ? "uppercase" : "none";
  el.style.lineHeight = lh;
  el.style.color = acc;

  // Atualiza barra do artista e origem (cidade, país — ano) na prévia
  const artista = ($("a-artista").value || "").trim();
  const boxArt = $("previa-artista");
  if (boxArt) {
    const spanArt = boxArt.querySelector(".artista-texto-real");
    if (artista) {
      if (spanArt) spanArt.textContent = artista;
      boxArt.hidden = false;
    } else {
      if (spanArt) spanArt.textContent = "";
      boxArt.hidden = true;
    }
  }

  const local = [($("a-cidade").value || "").trim(), ($("a-pais").value || "").trim()].filter(Boolean).join(", ");
  const ano = ($("a-ano").value || "").trim();
  const boxOrig = $("previa-origem");
  if (boxOrig) {
    boxOrig.hidden = !(local || ano);
    $("previa-local").textContent = local;
    $("previa-local").hidden = !local;
    $("previa-ano").textContent = ano;
    $("previa-ano").hidden = !ano;
    $("previa-linha").hidden = !(local && ano);
  }

  const refinar = () => {
    ajustarTamanhoPreviaTitulo();
    if (boxArt && !boxArt.hidden) aplicarFaixaVazada(boxArt);
  };
  requestAnimationFrame(refinar);
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(refinar);
  }
  setTimeout(refinar, 300);
}

// Replica exatamente o cálculo da página pública (album.html): maior tamanho em até 2 linhas proporcional à altura da capa.
function ajustarTamanhoPreviaTitulo() {
  const el = $("previa-fonte");
  if (!el || !el.parentElement) return;
  const largura = el.parentElement.clientWidth;
  if (!largura) return;

  const capa = $("previa-capa-palco");
  const alturaCapa = capa ? capa.getBoundingClientRect().height : 280;
  const isMobile = window.innerWidth <= 760;
  const maxFont = isMobile ? 64 : 136;
  const minFont = 22;
  const maxAltura = isMobile ? 150 : Math.max(150, Math.min(230, alturaCapa * 0.66));

  el.style.overflowWrap = "normal";
  el.style.wordBreak = "normal";

  let lo = minFont, hi = maxFont, melhor = minFont;
  for (let step = 0; step < 14; step++) {
    const mid = (lo + hi) / 2;
    el.style.fontSize = mid + "px";
    const rect = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const lh = parseFloat(cs.lineHeight) || (mid * 0.96);
    const linhas = Math.round(rect.height / lh);
    const cabeLargura = el.scrollWidth <= largura + 1.5;
    const cabeLinhas = linhas <= 2;
    const cabeAltura = rect.height <= maxAltura + 2;

    if (cabeLargura && cabeLinhas && cabeAltura) {
      melhor = mid;
      lo = mid;
    } else {
      hi = mid;
    }
  }

  el.style.fontSize = Math.floor(melhor) + "px";
  if (el.scrollWidth > largura + 1.5) {
    el.style.overflowWrap = "break-word";
  }
}

function atualizarCabecalhoEditor() {
  const a = alb();
  if (!a) return;
  $("editor-nome").textContent = a.titulo || "(sem título)";
  const rasc = Boolean(a.rascunho);
  const badge = $("editor-badge");
  badge.textContent = rasc ? "Rascunho" : "Publicado";
  badge.className = "badge-status " + (rasc ? "rascunho" : "publicado");

  $("btn-status-rascunho").classList.toggle("ativo", rasc);
  $("btn-status-publicado").classList.toggle("ativo", !rasc);
}

function atualizarBotoesBarra() {
  const editando = atual >= 0 && Boolean(alb());
  $("salvar-rascunho").hidden = !editando;
  $("publicar").textContent = editando ? "Salvar e publicar" : "Salvar alterações";
}

/* ---------- biblioteca visual de álbuns ---------- */
function popularListas() {
  FONTES_SUGERIDAS.forEach(f => $("lista-fontes").appendChild(new Option(f, f)));
}

function atualizarListasFicha() {
  const grupos = new Set(GRUPOS_SUGERIDOS);
  const funcoes = new Set(FUNCOES_SUGERIDAS);
  albuns.forEach(a => (a.ficha || []).forEach(p => {
    if (p.grupo) grupos.add(p.grupo);
    (p.funcoes || []).forEach(f => funcoes.add(f));
  }));
  $("lista-grupos").innerHTML = [...grupos].map(g => `<option value="${esc(g)}">`).join("");
  $("lista-funcoes").innerHTML = [...funcoes].map(f => `<option value="${esc(f)}">`).join("");
}

function renderBiblioteca() {
  const grade = $("grade-admin");
  const vazio = $("vazio-admin");
  const resumo = $("resumo-lista");
  grade.innerHTML = "";

  const total = albuns.length;
  const qtdRasc = albuns.filter(a => a.rascunho).length;
  const qtdPub = total - qtdRasc;
  resumo.textContent = total
    ? `${total} ${total === 1 ? "álbum" : "álbuns"} (${qtdPub} publicado${qtdPub === 1 ? "" : "s"}, ${qtdRasc} em rascunho). Clique em um card para editar.`
    : "Nenhum álbum cadastrado ainda. Clique em + Novo álbum para começar.";

  const q = termoBusca.trim().toLowerCase();
  const filtrados = albuns
    .map((a, i) => ({ a, i }))
    .filter(({ a }) => {
      if (filtroLista === "publicados" && a.rascunho) return false;
      if (filtroLista === "rascunhos" && !a.rascunho) return false;
      if (q) {
        const alvo = `${a.titulo || ""} ${a.artista || ""} ${a.ano || ""}`.toLowerCase();
        if (!alvo.includes(q)) return false;
      }
      return true;
    });

  if (!filtrados.length) {
    vazio.hidden = false;
    vazio.textContent = total ? "Nenhum álbum corresponde ao filtro atual." : "Nenhum álbum cadastrado ainda.";
    return;
  }

  vazio.hidden = true;
  filtrados.forEach(({ a, i }) => {
    const qtdFaixas = (a.faixas || []).length;
    const rasc = Boolean(a.rascunho);
    const card = document.createElement("button");
    card.type = "button";
    card.className = "admin-card glass";
    card.dataset.i = i;
    card.innerHTML = `
      <div class="admin-card-capa">
        ${a.capa
          ? `<img src="${esc(a.capa)}" alt="" referrerpolicy="no-referrer">`
          : `<span class="admin-card-vazio">${esc((a.titulo || "?").slice(0, 2).toUpperCase())}</span>`}
        <span class="badge-status ${rasc ? "rascunho" : "publicado"}">${rasc ? "Rascunho" : "Publicado"}</span>
      </div>
      <div class="admin-card-info">
        <strong>${esc(a.titulo || "(sem título)")}</strong>
        <span>${esc(a.artista || "Artista não informado")}${a.ano ? " · " + esc(a.ano) : ""}</span>
        <small>${qtdFaixas} ${qtdFaixas === 1 ? "faixa" : "faixas"}</small>
      </div>`;
    grade.appendChild(card);
  });
}

function mostrarBiblioteca() {
  atual = -1;
  ctxFaixa = -1;
  limparDestaqueTocando();
  fecharPreviewIntro();
  $("vista-editor").hidden = true;
  $("vista-lista").hidden = false;
  renderBiblioteca();
  atualizarBotoesBarra();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function abrirAlbum(indice) {
  if (indice < 0 || indice >= albuns.length) {
    mostrarBiblioteca();
    return;
  }
  atual = indice;
  ctxFaixa = -1;
  limparDestaqueTocando();
  letrasRecolhidas.clear();
  const alvo = albuns[indice];
  ((alvo && alvo.faixas) || []).forEach((_, idx) => letrasRecolhidas.add(idx));
  $("vista-lista").hidden = true;
  $("vista-editor").hidden = false;
  carregarForm();
  atualizarBotoesBarra();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function carregarForm() {
  fecharPreviewIntro();
  const a = alb();
  if (!a) {
    mostrarBiblioteca();
    return;
  }

  $("a-titulo").value = a.titulo || "";
  $("a-id").value = a.id || "";
  $("a-artista").value = a.artista || "";
  $("a-ano").value = a.ano || "";
  $("a-gravadora").value = a.gravadora || "";
  $("a-cidade").value = a.cidade || "";
  $("a-pais").value = a.pais || "";
  $("a-fonte").value = a.fonteTitulo || "Outfit";
  $("a-fundo").value = a.corFundo || "#0b0b0b";
  $("p-fundo").value = hexValido(a.corFundo) || "#0b0b0b";
  $("a-acc").value = a.corComplementar || "#ffffff";
  $("p-acc").value = hexValido(a.corComplementar) || "#ffffff";
  $("a-capa").value = a.capa || "";
  $("a-intro").value = a.intro || "";

  const lh = ["estreita", "normal", "larga"].includes(a.tituloLinha) ? a.tituloLinha : "normal";
  document.querySelectorAll("button[data-titulo-lh]").forEach(b => {
    b.classList.toggle("ativo", b.dataset.tituloLh === lh);
  });

  atualizarCabecalhoEditor();
  atualizarPrevia(a.capa);
  atualizarPreviaFonte();
  renderFicha();
  renderReferencias();
  renderFaixas();
}

function novoAlbum() {
  albuns.push({
    id: "novo-album-" + (albuns.length + 1),
    titulo: "Novo álbum", artista: "", ano: "", gravadora: "", cidade: "", pais: "",
    capa: "", corFundo: "#0b0b0b", corComplementar: "#ffffff", fonteTitulo: "Outfit",
    tituloLinha: "normal",
    rascunho: true,
    intro: "", ficha: [], referencias: [], faixas: []
  });
  marcarSujo();
  abrirAlbum(albuns.length - 1);
  msg("Novo álbum criado como rascunho. Você pode salvá-lo em rascunho ou publicar quando estiver pronto.");
}

// Campos de texto do álbum -> propriedades do objeto
const CAMPOS_ALBUM = {
  "a-artista": "artista", "a-ano": "ano",
  "a-gravadora": "gravadora", "a-cidade": "cidade", "a-pais": "pais",
  "a-capa": "capa", "a-intro": "intro"
};

function ligarCampos() {
  Object.entries(CAMPOS_ALBUM).forEach(([elId, campo]) => {
    $(elId).addEventListener("input", () => {
      const a = alb();
      if (!a) return;
      a[campo] = $(elId).value;
      if (campo === "capa") atualizarPrevia(a.capa);
      if (campo === "artista" || campo === "cidade" || campo === "pais" || campo === "ano") {
        atualizarPreviaFonte();
      }
      marcarSujo();
    });
  });

  // Navegação Biblioteca <-> Editor
  $("grade-admin").addEventListener("click", e => {
    const card = e.target.closest(".admin-card");
    if (!card) return;
    abrirAlbum(parseInt(card.dataset.i, 10));
  });

  $("voltar-lista").addEventListener("click", () => mostrarBiblioteca());

  $("busca-album").addEventListener("input", e => {
    termoBusca = e.target.value;
    renderBiblioteca();
  });

  document.querySelectorAll("button[data-filtro]").forEach(btn => {
    btn.addEventListener("click", () => {
      filtroLista = btn.dataset.filtro || "todos";
      document.querySelectorAll("button[data-filtro]").forEach(b => {
        b.classList.toggle("ativo", b === btn);
      });
      renderBiblioteca();
    });
  });

  // Status Rascunho / Publicado no editor
  document.querySelectorAll("button[data-status-album]").forEach(btn => {
    btn.addEventListener("click", () => {
      const a = alb();
      if (!a) return;
      a.rascunho = btn.dataset.statusAlbum === "rascunho";
      atualizarCabecalhoEditor();
      marcarSujo();
      msg(a.rascunho
        ? "Marcado como rascunho (ficará oculto no site público após salvar)."
        : "Marcado como publicado (ficará visível no site público após publicar).");
    });
  });

  // Altura da linha do título (Estreita / Normal / Larga)
  document.querySelectorAll("button[data-titulo-lh]").forEach(btn => {
    btn.addEventListener("click", () => {
      const a = alb();
      if (!a) return;
      a.tituloLinha = btn.dataset.tituloLh;
      document.querySelectorAll("button[data-titulo-lh]").forEach(b => {
        b.classList.toggle("ativo", b === btn);
      });
      atualizarPreviaFonte();
      marcarSujo();
    });
  });

  $("preview-album").addEventListener("click", abrirPreviewAlbum);

  // Botão Enviar sintetizado no campo Capa
  const btnEnviarCapa = $("btn-enviar-capa");
  if (btnEnviarCapa) {
    btnEnviarCapa.addEventListener("click", () => $("capa-arquivo").click());
  }

  // Botão Seguir do player flutuante
  const btnSeguir = $("btn-seguir-video");
  if (btnSeguir) {
    btnSeguir.addEventListener("click", () => {
      seguirVideoAdmin = !seguirVideoAdmin;
      btnSeguir.classList.toggle("ativo", seguirVideoAdmin);
      if (seguirVideoAdmin) {
        const atualRow = document.querySelector(".tempo-linha.tocando");
        if (atualRow) atualRow.scrollIntoView({ block: "center", behavior: "smooth" });
      }
    });
  }

  // Botão fechar do player flutuante
  const btnFechar = $("fechar-player-admin");
  if (btnFechar) {
    btnFechar.addEventListener("click", () => {
      if (playerAdmin && playerPronto && typeof playerAdmin.pauseVideo === "function") {
        playerAdmin.pauseVideo();
      }
      pararMonitorPlayerAdmin();
      const box = $("player-admin-box");
      if (box) box.hidden = true;
    });
  }

  // Botão de upload de imagem ilustrativa na introdução do álbum
  document.querySelectorAll("button[data-inserir-img]").forEach(btn => {
    btn.addEventListener("click", () => {
      const ta = $(btn.dataset.inserirImg);
      if (ta) iniciarUploadMidia(ta, true);
    });
  });

  // Upload de imagem ilustrativa para o GitHub
  $("midia-arquivo").addEventListener("change", async e => {
    const arq = e.target.files[0];
    const a = alb();
    const alvo = alvoMidia;
    alvoMidia = null;
    e.target.value = "";
    if (!arq || !a || !alvo) return;

    const legenda = prompt("Legenda da imagem (opcional):", "") ?? "";
    msg("Enviando imagem ilustrativa para o GitHub…");
    const fd = new FormData();
    fd.append("arquivo", arq);
    fd.append("nome", `${a.id || "album"}-midia-${Date.now()}`);

    try {
      const r = await fetch("/api/capa", { method: "POST", body: fd });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.erro || "falha no envio");
      inserirImagemNoTextarea(alvo.textarea, d.caminho, legenda, alvo.emBloco);
      msg("Imagem inserida no texto. Salve como rascunho ou publique para aplicar.");
    } catch (err) {
      msg("Não consegui enviar a imagem: " + err.message, true);
    }
  });

  // o endereço acompanha o título enquanto não foi editado à mão
  $("a-titulo").addEventListener("input", () => {
    const a = alb();
    if (!a) return;
    const antigo = slug(a.titulo);
    a.titulo = $("a-titulo").value;
    if (!a.id || a.id === antigo || /^novo-album-\d+$/.test(a.id)) {
      a.id = slug(a.titulo);
      $("a-id").value = a.id;
    }
    atualizarCabecalhoEditor();
    atualizarPreviaFonte();
    marcarSujo();
  });
  $("a-id").addEventListener("change", () => {
    const a = alb();
    if (!a) return;
    a.id = slug($("a-id").value);
    $("a-id").value = a.id;
    marcarSujo();
  });

  $("a-fonte").addEventListener("input", () => {
    const a = alb();
    if (!a) return;
    a.fonteTitulo = $("a-fonte").value.trim();
    atualizarPreviaFonte();
    marcarSujo();
  });

  // cores: campo de texto e seletor visual sincronizados
  ligarCor("a-fundo", "p-fundo", "corFundo");
  ligarCor("a-acc", "p-acc", "corComplementar");

  $("capa-arquivo").addEventListener("change", async e => {
    const arq = e.target.files[0];
    const a = alb();
    if (!arq || !a) return;
    atualizarPrevia(URL.createObjectURL(arq));
    msg("Enviando capa para o GitHub…");
    const fd = new FormData();
    fd.append("arquivo", arq);
    fd.append("nome", a.id || "capa");
    try {
      const r = await fetch("/api/capa", { method: "POST", body: fd });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.erro || "falha no envio");
      a.capa = d.caminho;
      $("a-capa").value = d.caminho;
      marcarSujo();
      msg("Capa enviada. Salve como rascunho ou publique para gravar no acervo.");
    } catch (err) {
      msg("Não consegui enviar a capa: " + err.message, true);
    } finally {
      e.target.value = "";
    }
  });
}

function atualizarPrevia(src) {
  const img = $("previa-capa");
  const vazio = $("previa-capa-vazio");
  const limpa = String(src || "").trim();
  if (limpa) {
    img.src = limpa;
    img.hidden = false;
    if (vazio) vazio.hidden = true;
  } else {
    img.removeAttribute("src");
    img.hidden = true;
    if (vazio) vazio.hidden = false;
  }
}

function ligarCor(textId, pickId, campo) {
  $(textId).addEventListener("input", () => {
    const v = hexValido($(textId).value);
    if (!v) return;
    $(pickId).value = v;
    const a = alb();
    if (a) { a[campo] = v; atualizarPreviaFonte(); marcarSujo(); }
  });
  $(pickId).addEventListener("input", () => {
    const v = $(pickId).value;
    $(textId).value = v;
    const a = alb();
    if (a) { a[campo] = v; atualizarPreviaFonte(); marcarSujo(); }
  });
}

/* ---------- ficha técnica ---------- */
function renderFicha() {
  const c = $("ficha");
  const a = alb();
  c.innerHTML = "";
  atualizarListasFicha();
  (a.ficha || []).forEach((p, i) => {
    const d = document.createElement("div");
    d.className = "ficha-linha";
    d.dataset.i = i;
    d.innerHTML = `
      <label>Grupo<input data-f="grupo" list="lista-grupos" value="${esc(p.grupo)}"></label>
      <label>Nome<input data-f="nome" value="${esc(p.nome)}"></label>
      <label>Funções<input data-f="funcoes" list="lista-funcoes" value="${esc((p.funcoes || []).join(", "))}" placeholder="vocals, acoustic guitar"></label>
      <button type="button" class="btn-fantasma" data-acao="remover-pessoa">Remover</button>`;
    c.appendChild(d);
  });
  if (!(a.ficha || []).length) c.innerHTML = '<p class="ajuda">Nenhuma pessoa cadastrada.</p>';
}

$("add-pessoa").addEventListener("click", () => {
  const a = alb();
  if (!a) return;
  a.ficha = a.ficha || [];
  const ultimo = a.ficha.length ? a.ficha[a.ficha.length - 1].grupo : "Band Members";
  a.ficha.push({ grupo: ultimo, nome: "", funcoes: [] });
  marcarSujo();
  renderFicha();
});

$("ficha").addEventListener("change", e => {
  const d = e.target.closest(".ficha-linha");
  if (!d || !e.target.dataset.f) return;
  const a = alb();
  const p = a.ficha[parseInt(d.dataset.i, 10)];
  const campo = e.target.dataset.f;
  if (campo === "funcoes") {
    p.funcoes = e.target.value.split(",").map(s => s.trim()).filter(Boolean);
  } else {
    p[campo] = e.target.value.trim();
  }
  marcarSujo();
  atualizarListasFicha();
});

$("ficha").addEventListener("click", e => {
  const btn = e.target.closest("button[data-acao='remover-pessoa']");
  if (!btn) return;
  const i = parseInt(btn.closest(".ficha-linha").dataset.i, 10);
  alb().ficha.splice(i, 1);
  marcarSujo();
  renderFicha();
});

/* ---------- referências bibliográficas ---------- */
function renderReferencias() {
  const c = $("referencias");
  const a = alb();
  if (!c || !a) return;
  c.innerHTML = "";
  const lista = a.referencias || [];
  if (!lista.length) {
    c.innerHTML = '<p class="ajuda">Nenhuma referência cadastrada.</p>';
    return;
  }
  lista.forEach((r, i) => {
    const d = document.createElement("div");
    d.className = "ref-admin";
    d.dataset.r = i;
    d.innerHTML = `
      <div class="ref-admin-topo">
        <strong>#${i + 1}</strong>
        <button type="button" class="btn-fantasma btn-mini" data-acao="remover-ref">Remover</button>
      </div>
      <div class="ref-admin-grid">
        <label>Título da referência<input data-ref="titulo" value="${esc(r.titulo || "")}" placeholder="Ex.: Entrevista com Mano Brown"></label>
        <label>Link<input data-ref="url" value="${esc(r.url || "")}" placeholder="https://..."></label>
        <label>Autoria<input data-ref="autoria" value="${esc(r.autoria || "")}" placeholder="Ex.: Revista Caros Amigos"></label>
        <label>Ano<input data-ref="ano" value="${esc(r.ano || "")}" placeholder="1998"></label>
      </div>
      <label>Descrição do conteúdo utilizado
        <textarea data-ref="descricao" class="textarea-editorial" rows="2" placeholder="O que foi usado desta referência…">${esc(r.descricao || "")}</textarea>
      </label>`;
    c.appendChild(d);
  });
}

$("add-referencia").addEventListener("click", () => {
  const a = alb();
  if (!a) return;
  a.referencias = a.referencias || [];
  a.referencias.push({ titulo: "", url: "", autoria: "", ano: "", descricao: "" });
  marcarSujo();
  renderReferencias();
});

$("referencias").addEventListener("input", e => {
  const d = e.target.closest(".ref-admin");
  if (!d || !e.target.dataset.ref) return;
  const a = alb();
  if (!a || !a.referencias) return;
  const r = a.referencias[parseInt(d.dataset.r, 10)];
  if (!r) return;
  r[e.target.dataset.ref] = e.target.value;
  marcarSujo();
});

$("referencias").addEventListener("click", e => {
  const btn = e.target.closest("button[data-acao='remover-ref']");
  if (!btn) return;
  const i = parseInt(btn.closest(".ref-admin").dataset.r, 10);
  alb().referencias.splice(i, 1);
  marcarSujo();
  renderReferencias();
});

/* ---------- faixas ---------- */
function rotuloToggleLetra(recolhida, qtdVersos) {
  const info = qtdVersos ? ` (${qtdVersos} ${qtdVersos === 1 ? "verso" : "versos"})` : " (instrumental)";
  return (recolhida ? "Expandir letra" : "Recolher letra") + info;
}

function atualizarBotaoToggleTodas() {
  const btn = $("toggle-todas-letras");
  const a = alb();
  const total = (a && a.faixas) ? a.faixas.length : 0;
  if (!btn) return;
  btn.hidden = total === 0;
  const todasRecolhidas = total > 0 && letrasRecolhidas.size >= total;
  btn.textContent = todasRecolhidas ? "Expandir todas as letras" : "Recolher todas as letras";
}

function renderFaixas() {
  const cont = $("faixas");
  cont.innerHTML = "";
  const a = alb();
  if (!a) return;
  (a.faixas || []).forEach((f, i) => {
    const recolhida = letrasRecolhidas.has(i);
    const qtd = (f.linhas || []).filter(l => !ehLinhaPausa(l)).length;
    const posIntro = f.introPosicao === "fim" ? "fim" : "inicio";
    const d = document.createElement("div");
    d.className = "faixa-admin glass";
    d.dataset.f = i;
    d.innerHTML = `
      <div class="faixa-admin-cabeca">
        <strong>Faixa ${i + 1}${f.titulo ? " · " + esc(f.titulo) : ""}</strong>
        <div class="linha-botoes">
          <button type="button" class="btn-fantasma btn-mini" data-acao="preview-faixa" title="Abrir pré-visualização desta faixa">Pré-visualizar</button>
          <button type="button" class="btn-fantasma btn-mini" data-acao="toggle-letra">${rotuloToggleLetra(recolhida, qtd)}</button>
        </div>
      </div>
      <div class="grid-form">
        <label>Título da faixa<input data-c="titulo" value="${esc(f.titulo)}"></label>
        <label>Tradução do título (inglês)<input data-c="tituloTraduzido" value="${esc(f.tituloTraduzido || "")}" placeholder="Ex.: Brazil Tambourine"></label>
        <label>Autores / Compositores<input data-c="autores" value="${esc(f.autores || "")}" placeholder="Ex.: Assis Valente ou [Assis Valente](https://...)" title="Aceita hiperlinks no formato [Nome](https://...)"></label>
        <label>Duração (m:ss)<input data-c="duracao" value="${esc(f.duracao)}"></label>
        <label>Link ou ID do YouTube<input data-c="youtubeId" value="${esc(f.youtubeId)}"></label>
      </div>
      <div class="campo-com-midia md-editor">
        <div class="campo-topo">
          <span><b>About this track</b> (texto contextual da faixa)</span>
          <div class="seg-pos-wrap">
            <div class="seg-pos" role="group" aria-label="Posição em Footnotes">
              <span class="seg-rot">Exibir em Footnotes:</span>
              <button type="button" class="seg-btn ${posIntro === "inicio" ? "ativo" : ""}" data-acao="intro-pos" data-pos="inicio">No começo</button>
              <button type="button" class="seg-btn ${posIntro === "fim" ? "ativo" : ""}" data-acao="intro-pos" data-pos="fim">No final</button>
            </div>
            <div class="intro-tempo-box" data-intro-tempo-box ${posIntro === "fim" ? "" : "hidden"}>
              <span class="seg-rot">Aparecer em:</span>
              <input type="text" class="input-tempo-curto" data-c="introTempo" value="${f.introTempo == null || f.introTempo === "" ? "" : fmtTempo(Number(f.introTempo))}" placeholder="00:00.00" title="Tempo em que About this track aparece (deixe vazio para aparecer após a última nota)">
              <button type="button" class="btn-fantasma btn-mini" data-acao="marcar-intro-tempo" title="Usar o tempo atual do vídeo">marcar</button>
              <span class="ajuda-inline">(vazio = após última nota)</span>
            </div>
          </div>
        </div>
        <div class="md-toolbar" role="toolbar" aria-label="Formatação de About this track">
          <button type="button" class="btn-tool" data-md="bold" title="Negrito (Ctrl+B)"><b>B</b></button>
          <button type="button" class="btn-tool" data-md="italic" title="Itálico (Ctrl+I)"><i>I</i></button>
          <button type="button" class="btn-tool" data-md="link" title="Hiperlink (Ctrl+K)">Link</button>
          <button type="button" class="btn-tool" data-md="quote" title="Citação em bloco">“ Citação</button>
          <span class="md-sep" aria-hidden="true"></span>
          <button type="button" class="btn-tool" data-acao="img-intro-faixa" title="Enviar imagem para o GitHub">+ Upload imagem</button>
          <button type="button" class="btn-tool" data-inserir-img-url="" title="Inserir imagem via link da internet">+ Imagem (URL)</button>
        </div>
        <textarea data-c="intro" class="textarea-editorial" rows="5" placeholder="Contexto geral sobre a música…">${esc(f.intro || "")}</textarea>
      </div>
      <div class="letra-colapsavel" data-letra-bloco ${recolhida ? "hidden" : ""}>
        <label class="largo">Letra (uma linha por verso — deixe em branco se for instrumental)
          <textarea data-c="letra" rows="8">${esc(textoLetra(f.linhas))}</textarea>
        </label>
        <div class="tempos" data-tempos></div>
      </div>
      <div class="campo-com-midia md-editor" style="margin-top:14px">
        <div class="campo-topo">
          <span><b>Notas de rodapé</b>: uma nota por entrada no formato <code>número da linha | texto</code> (linhas abaixo sem número continuam a mesma nota).</span>
        </div>
        <div class="md-toolbar" role="toolbar" aria-label="Formatação das notas de rodapé">
          <button type="button" class="btn-tool" data-md="bold" title="Negrito (Ctrl+B)"><b>B</b></button>
          <button type="button" class="btn-tool" data-md="italic" title="Itálico (Ctrl+I)"><i>I</i></button>
          <button type="button" class="btn-tool" data-md="link" title="Hiperlink (Ctrl+K)">Link</button>
          <button type="button" class="btn-tool" data-md="quote" title="Citação em bloco">“ Citação</button>
          <span class="md-sep" aria-hidden="true"></span>
          <button type="button" class="btn-tool" data-acao="img-nota" title="Enviar imagem para o GitHub">+ Upload imagem</button>
          <button type="button" class="btn-tool" data-inserir-img-url="" title="Inserir imagem via link da internet">+ Imagem (URL)</button>
        </div>
        <textarea data-c="notas" class="textarea-editorial" rows="5" placeholder="Ex.: 4 | Explicação do termo…">${esc(textoNotas(f))}</textarea>
      </div>
      <div class="linha-botoes">
        <button type="button" class="btn-fantasma" data-acao="video">Carregar vídeo no painel</button>
        <button type="button" class="btn-fantasma" data-acao="toggle-letra">${rotuloToggleLetra(recolhida, qtd)}</button>
        <button type="button" class="btn-fantasma" data-acao="remover">Remover faixa</button>
      </div>`;
    cont.appendChild(d);
    renderTempos(d, f);
  });
  atualizarBotaoToggleTodas();
}

function atualizarRotulosLetraFaixa(d, i, f) {
  const recolhida = letrasRecolhidas.has(i);
  const qtd = (f.linhas || []).filter(l => !ehLinhaPausa(l)).length;
  const bloco = d.querySelector("[data-letra-bloco]");
  if (bloco) bloco.hidden = recolhida;
  d.querySelectorAll("button[data-acao='toggle-letra']").forEach(b => {
    b.textContent = rotuloToggleLetra(recolhida, qtd);
  });
  atualizarBotaoToggleTodas();
}

function textoNotas(f) {
  return (f.notas || []).map(n => `${n.linha + 1} | ${n.texto}`).join("\n");
}

// Lê notas de rodapé suportando continuação em múltiplas linhas (ex.: imagem ou citação abaixo do texto).
function parseNotas(txt) {
  const saida = [];
  String(txt || "").replace(/\r\n?/g, "\n").split("\n").forEach(linha => {
    const m = linha.match(/^\s*(\d+)\s*\|\s*(.*)$/);
    if (m) {
      saida.push({ linha: parseInt(m[1], 10) - 1, texto: m[2].trim() });
    } else if (saida.length) {
      saida[saida.length - 1].texto += "\n" + linha;
    }
  });
  return saida
    .map(n => ({ linha: n.linha, texto: n.texto.trim() }))
    .filter(n => n.texto);
}

function mapaNotasPorLinha(f) {
  const mapa = new Map();
  (f.notas || []).forEach((n, idx) => {
    if (!mapa.has(n.linha)) mapa.set(n.linha, []);
    mapa.get(n.linha).push(idx + 1);
  });
  return mapa;
}

function htmlBadgeNotaLinha(nums, numLinha) {
  if (!nums || !nums.length) return '<span class="badge-nota-vazio" aria-hidden="true"></span>';
  const rotulo = nums.length === 1 ? `Nota #${nums[0]}` : `Notas (${nums.length})`;
  const titulo = nums.length === 1
    ? `Ir para a nota #${nums[0]} vinculada à linha ${numLinha}`
    : `Ir para as notas vinculadas à linha ${numLinha}`;
  return `<button type="button" class="badge-nota-link" data-acao="ir-nota-linha" title="${titulo}">${rotulo}</button>`;
}

function atualizarIndicadoresNotas(d, f) {
  if (!d || !f) return;
  const mapa = mapaNotasPorLinha(f);
  d.querySelectorAll(".tempo-linha").forEach(row => {
    const k = parseInt(row.dataset.k, 10);
    const slot = row.querySelector("[data-slot-nota]");
    if (slot) slot.innerHTML = htmlBadgeNotaLinha(mapa.get(k), k + 1);
  });
}

function renderTempos(d, f) {
  const c = d.querySelector("[data-tempos]");
  if (!(f.linhas || []).length) {
    c.innerHTML = '<p class="ajuda">Sem letra cadastrada (faixa instrumental) — ou cole a letra acima para criar as linhas.</p>';
    return;
  }
  const mapaNotas = mapaNotasPorLinha(f);
  c.innerHTML = f.linhas.map((l, k) => {
    const pausa = ehLinhaPausa(l);
    const miolo = pausa
      ? `<span class="pausa-txt">pausa — remove destaque</span>`
      : `<span class="txt-pt">${esc(l.pt)}</span>${l.en ? `<span class="txt-en">${esc(l.en)}</span>` : ""}`;
    return `
    <div class="tempo-linha${pausa ? " pausa" : ""}" data-k="${k}">
      <span class="tempo-num">${k + 1}</span>
      <div class="txt-bloco">${miolo}</div>
      <span class="slot-nota" data-slot-nota>${htmlBadgeNotaLinha(mapaNotas.get(k), k + 1)}</span>
      <input data-t value="${l.t == null ? "" : fmtTempo(l.t)}" placeholder="00:00.00">
      <button type="button" class="btn-fantasma" data-acao="marcar">marcar</button>
      <button type="button" class="btn-fantasma" data-acao="ir" title="Ir para este tempo">▶</button>
      <button type="button" class="btn-fantasma" data-acao="ir-texto" title="Ir para esta linha no texto da letra">✎</button>
    </div>`;
  }).join("");
  ultimaTocandoKey = "";
  atualizarDestaqueAdmin();
}

// Seleciona, centraliza e destaca um intervalo [inicio, fim] dentro de um textarea.
function focarTrechoTextarea(ta, inicio, fim) {
  if (!ta) return;
  const antes = ta.value.slice(0, inicio);
  const numLinha = antes.split("\n").length - 1;
  const cs = getComputedStyle(ta);
  const lh = parseFloat(cs.lineHeight) || 20;
  const padTop = parseFloat(cs.paddingTop) || 0;
  const destinoScroll = Math.max(0, padTop + numLinha * lh - (ta.clientHeight / 2) + (lh / 2));

  ta.scrollIntoView({ behavior: "smooth", block: "center" });
  ta.focus({ preventScroll: true });
  ta.setSelectionRange(inicio, fim);
  ta.scrollTop = destinoScroll;

  ta.classList.remove("destaque-pulso");
  void ta.offsetWidth;
  ta.classList.add("destaque-pulso");
  setTimeout(() => ta.classList.remove("destaque-pulso"), 1200);
}

// Localiza a k-ésima linha útil (correspondente a f.linhas[k]) dentro do textarea da letra.
function irParaLinhaNoCodigo(d, k) {
  const ta = d.querySelector("textarea[data-c='letra']");
  if (!ta) return;
  const linhas = ta.value.split("\n");
  let offset = 0;
  let indiceUtil = 0;

  for (let i = 0; i < linhas.length; i++) {
    const bruta = linhas[i];
    const limpa = bruta.trim();
    if (limpa) {
      if (indiceUtil === k) {
        focarTrechoTextarea(ta, offset, offset + bruta.length);
        msg(`Linha ${k + 1} destacada no texto da letra.`);
        return;
      }
      indiceUtil++;
    }
    offset += bruta.length + 1;
  }
  msg(`Não encontrei a linha ${k + 1} no texto da letra.`, true);
}

// Localiza a nota vinculada à linha k (1-indexed: k + 1) dentro do textarea de notas de rodapé.
function irParaNotaNoCodigo(d, k) {
  const ta = d.querySelector("textarea[data-c='notas']");
  if (!ta) return;
  const alvoNum = k + 1;
  const linhas = ta.value.split("\n");
  let offset = 0;
  let inicio = -1;
  let fim = -1;

  for (let i = 0; i < linhas.length; i++) {
    const bruta = linhas[i];
    const m = bruta.match(/^\s*(\d+)\s*\|/);
    if (inicio < 0) {
      if (m && parseInt(m[1], 10) === alvoNum) {
        inicio = offset;
        fim = offset + bruta.length;
      }
    } else {
      if (m) break;
      if (bruta.trim()) fim = offset + bruta.length;
    }
    offset += bruta.length + 1;
  }

  if (inicio >= 0) {
    focarTrechoTextarea(ta, inicio, fim);
    msg(`Nota vinculada à linha ${alvoNum} destacada.`);
  } else {
    msg(`Nenhuma nota encontrada para a linha ${alvoNum}.`, true);
  }
}

function atualizarTextoLetra(d, f) {
  const ta = d.querySelector("textarea[data-c='letra']");
  if (ta) ta.value = textoLetra(f.linhas);
}

function aplicarLetra(d, f, txt) {
  f.linhas = parseLetra(txt);
  renderTempos(d, f);
  const semTempo = f.linhas.filter(l => l.t == null).length;
  atualizarTextoLetra(d, f);
  atualizarRotulosLetraFaixa(d, parseInt(d.dataset.f, 10), f);
  marcarSujo();
  const versos = f.linhas.filter(l => !ehLinhaPausa(l)).length;
  const pausas = f.linhas.length - versos;
  if (!versos) {
    msg("Sem versos (faixa marcada como instrumental).");
  } else {
    const extraPausa = pausas ? ` e ${pausas} pausa(s)` : "";
    msg(semTempo
      ? `${versos} verso(s)${extraPausa} lidos. ${semTempo} linha(s) sem tempo ainda.`
      : `${versos} verso(s)${extraPausa} lidos com tempo.`);
  }
}

// Sincroniza campos de texto da faixa também no evento input (para pré-visualização imediata sem precisar sair do campo)
$("faixas").addEventListener("input", e => {
  const el = e.target;
  const d = el.closest(".faixa-admin");
  if (!d || !el.dataset.c) return;
  const a = alb();
  if (!a) return;
  const i = parseInt(d.dataset.f, 10);
  const f = a.faixas[i];
  const c = el.dataset.c;

  if (c === "letra") {
    ultimoTecladoTextoTs = Date.now();
  } else if (c === "notas") {
    f.notas = parseNotas(el.value);
    atualizarIndicadoresNotas(d, f);
    marcarSujo();
  } else if (c === "intro" || c === "titulo" || c === "tituloTraduzido" || c === "autores" || c === "duracao") {
    f[c] = el.value;
    if (c === "titulo") {
      const cab = d.querySelector(".faixa-admin-cabeca strong");
      if (cab) cab.textContent = `Faixa ${i + 1}${f.titulo ? " · " + f.titulo : ""}`;
    }
    marcarSujo();
  }
});

$("faixas").addEventListener("change", e => {
  const el = e.target;
  const d = el.closest(".faixa-admin");
  if (!d) return;
  const a = alb();
  const i = parseInt(d.dataset.f, 10);
  const f = a.faixas[i];

  if (el.dataset.c) {
    const c = el.dataset.c;
    if (c === "letra") {
      aplicarLetra(d, f, el.value);
      return;
    }
    if (c === "notas") { f.notas = parseNotas(el.value); atualizarIndicadoresNotas(d, f); }
    else if (c === "introTempo") {
      const v = lerTempo(el.value);
      f.introTempo = v;
      el.value = v == null ? "" : fmtTempo(v);
    }
    else if (c === "youtubeId") { f.youtubeId = idYouTube(el.value); el.value = f.youtubeId; }
    else {
      f[c] = el.value;
      if (c === "titulo") {
        const cab = d.querySelector(".faixa-admin-cabeca strong");
        if (cab) cab.textContent = `Faixa ${i + 1}${f.titulo ? " · " + f.titulo : ""}`;
      }
    }
    marcarSujo();
  } else if (el.hasAttribute("data-t")) {
    const k = parseInt(el.closest(".tempo-linha").dataset.k, 10);
    const v = lerTempo(el.value);
    f.linhas[k].t = v;
    el.value = v == null ? "" : fmtTempo(v);
    atualizarTextoLetra(d, f);
    marcarSujo();
  }
});

$("faixas").addEventListener("paste", e => {
  const el = e.target;
  if (!el.matches("textarea[data-c='letra']")) return;
  const d = el.closest(".faixa-admin");
  const f = alb().faixas[parseInt(d.dataset.f, 10)];
  setTimeout(() => aplicarLetra(d, f, el.value), 0);
});

function marcarLinha(f, k, linhaEl) {
  const t = tempoAtual();
  if (t == null) { msg("Carregue o vídeo no painel antes de marcar.", true); return; }
  f.linhas[k].t = t;
  const campo = linhaEl.querySelector("[data-t]");
  if (campo) campo.value = fmtTempo(t);
  atualizarTextoLetra(linhaEl.closest(".faixa-admin"), f);
  marcarSujo();
  msg(`Linha ${k + 1} marcada em ${fmtTempo(t)}.`);
}

$("faixas").addEventListener("click", e => {
  const btn = e.target.closest("button[data-acao]");
  if (!btn) return;
  const d = btn.closest(".faixa-admin");
  const a = alb();
  const i = d ? parseInt(d.dataset.f, 10) : -1;
  const f = d ? a.faixas[i] : null;
  const acao = btn.dataset.acao;

  if (acao === "remover") {
    if (confirm("Remover esta faixa?")) {
      a.faixas.splice(i, 1);
      const novoSet = new Set();
      letrasRecolhidas.forEach(idx => {
        if (idx < i) novoSet.add(idx);
        else if (idx > i) novoSet.add(idx - 1);
      });
      letrasRecolhidas = novoSet;
      marcarSujo();
      renderFaixas();
    }
  } else if (acao === "preview-faixa") {
    const campoYt = d.querySelector("input[data-c='youtubeId']");
    if (campoYt && campoYt.value.trim()) {
      const limpo = idYouTube(campoYt.value);
      if (limpo) { f.youtubeId = limpo; campoYt.value = limpo; }
    }
    abrirPreviewFaixa(i);
  } else if (acao === "intro-pos") {
    const pos = btn.dataset.pos === "fim" ? "fim" : "inicio";
    f.introPosicao = pos;
    d.querySelectorAll("button[data-acao='intro-pos']").forEach(b => {
      b.classList.toggle("ativo", b.dataset.pos === pos);
    });
    const boxTempo = d.querySelector("[data-intro-tempo-box]");
    if (boxTempo) boxTempo.hidden = pos !== "fim";
    marcarSujo();
    msg(pos === "fim"
      ? "About this track no final — defina o tempo desejado ou deixe vazio para entrar após a última nota."
      : "About this track configurado para aparecer no começo (antes das notas).");
  } else if (acao === "marcar-intro-tempo") {
    const t = tempoAtual();
    if (t == null) { msg("Carregue o vídeo no painel antes de marcar.", true); return; }
    f.introTempo = t;
    const campo = d.querySelector("input[data-c='introTempo']");
    if (campo) campo.value = fmtTempo(t);
    marcarSujo();
    msg(`About this track marcado para aparecer em ${fmtTempo(t)}.`);
  } else if (acao === "toggle-letra") {
    if (letrasRecolhidas.has(i)) letrasRecolhidas.delete(i);
    else letrasRecolhidas.add(i);
    atualizarRotulosLetraFaixa(d, i, f);
  } else if (acao === "video") {
    const campoYt = d.querySelector("input[data-c='youtubeId']");
    if (campoYt && campoYt.value.trim()) {
      const limpo = idYouTube(campoYt.value);
      if (limpo) {
        f.youtubeId = limpo;
        campoYt.value = limpo;
      }
    }
    carregarVideo(f.youtubeId || (campoYt ? campoYt.value : ""), i);
  } else if (acao === "img-nota") {
    const ta = d.querySelector("textarea[data-c='notas']");
    if (ta) iniciarUploadMidia(ta, false);
  } else if (acao === "img-intro-faixa") {
    const ta = d.querySelector("textarea[data-c='intro']");
    if (ta) iniciarUploadMidia(ta, true);
  } else if (acao === "marcar") {
    const linha = btn.closest(".tempo-linha");
    marcarLinha(f, parseInt(linha.dataset.k, 10), linha);
  } else if (acao === "ir") {
    const k = parseInt(btn.closest(".tempo-linha").dataset.k, 10);
    const t = f.linhas[k].t;
    if (t != null && playerAdmin && playerPronto && playerAdmin.seekTo) {
      playerAdmin.seekTo(t, true);
      setTimeout(() => atualizarDestaqueAdmin(true), 60);
    }
  } else if (acao === "ir-texto") {
    const k = parseInt(btn.closest(".tempo-linha").dataset.k, 10);
    irParaLinhaNoCodigo(d, k);
  } else if (acao === "ir-nota-linha") {
    const k = parseInt(btn.closest(".tempo-linha").dataset.k, 10);
    irParaNotaNoCodigo(d, k);
  }
});

// Tecla M: marca a primeira linha sem tempo da faixa cujo vídeo está no painel
document.addEventListener("keydown", e => {
  if (e.key.toLowerCase() !== "m" || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.matches("input, textarea, select")) return;
  const a = alb();
  if (!a || ctxFaixa < 0 || !a.faixas[ctxFaixa]) return;
  const f = a.faixas[ctxFaixa];
  const k = (f.linhas || []).findIndex(l => l.t == null);
  if (k < 0) { msg("Todas as linhas desta faixa já têm tempo."); return; }
  if (letrasRecolhidas.has(ctxFaixa)) {
    letrasRecolhidas.delete(ctxFaixa);
    const card = document.querySelector(`.faixa-admin[data-f="${ctxFaixa}"]`);
    if (card) atualizarRotulosLetraFaixa(card, ctxFaixa, f);
  }
  const linhaEl = document.querySelector(`.faixa-admin[data-f="${ctxFaixa}"] .tempo-linha[data-k="${k}"]`);
  if (!linhaEl) return;
  marcarLinha(f, k, linhaEl);
  linhaEl.scrollIntoView({ block: "center", behavior: "smooth" });
});

function adicionarNovaFaixa(rolarAteEla = false) {
  const a = alb();
  if (!a) return;
  a.faixas = a.faixas || [];
  a.faixas.push({
    titulo: "Nova faixa",
    tituloTraduzido: "",
    autores: "",
    intro: "",
    introPosicao: "inicio",
    introTempo: null,
    duracao: "",
    youtubeId: "",
    linhas: [],
    notas: []
  });
  marcarSujo();
  renderFaixas();
  if (rolarAteEla) {
    const ultima = document.querySelector(`.faixa-admin[data-f="${a.faixas.length - 1}"]`);
    if (ultima) ultima.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

$("add-faixa").addEventListener("click", () => adicionarNovaFaixa(true));
$("add-faixa-baixo").addEventListener("click", () => adicionarNovaFaixa(true));

$("toggle-todas-letras").addEventListener("click", () => {
  const a = alb();
  if (!a || !(a.faixas || []).length) return;
  const total = a.faixas.length;
  const recolherTodas = letrasRecolhidas.size < total;
  letrasRecolhidas.clear();
  if (recolherTodas) {
    for (let i = 0; i < total; i++) letrasRecolhidas.add(i);
  }
  document.querySelectorAll("#faixas .faixa-admin").forEach(d => {
    const i = parseInt(d.dataset.f, 10);
    atualizarRotulosLetraFaixa(d, i, a.faixas[i]);
  });
});

/* ---------- eventos gerais ---------- */
$("novo").addEventListener("click", novoAlbum);

$("excluir").addEventListener("click", () => {
  const a = alb();
  if (!a || !confirm(`Excluir o álbum “${a.titulo}”? Ele some do site depois de salvar.`)) return;
  albuns.splice(atual, 1);
  marcarSujo();
  mostrarBiblioteca();
  msg("Álbum removido da lista. Clique em Salvar alterações para confirmar.");
});

$("importar").addEventListener("change", e => {
  const arq = e.target.files[0];
  if (!arq) return;
  const leitor = new FileReader();
  leitor.onload = () => {
    try {
      const dados = JSON.parse(leitor.result);
      if (!Array.isArray(dados)) throw new Error("formato inválido");
      albuns = dados;
      marcarSujo();
      mostrarBiblioteca();
      msg(`${albuns.length} álbum(ns) importado(s). Clique em Salvar alterações para gravar.`);
    } catch (err) {
      msg("Não foi possível importar: o arquivo precisa ser um albums.json válido.", true);
    }
  };
  leitor.readAsText(arq);
  e.target.value = "";
});

$("baixar").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(albuns, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "albums.json";
  link.click();
  msg("Cópia baixada. Ela não foi enviada ao servidor.");
});

$("recarregar").addEventListener("click", async () => {
  if (sujo && !confirm("Descartar as alterações que ainda não foram gravadas?")) return;
  albuns = await carregarAlbuns({ incluirRascunhos: true });
  sujo = false;
  mostrarBiblioteca();
  msg("Dados recarregados do servidor.");
});

// Confere os dados antes de gravar
function validar() {
  const erros = [];
  const ids = new Set();
  albuns.forEach((a, i) => {
    const nome = a.titulo || `Álbum ${i + 1}`;
    if (!a.titulo) erros.push(`Álbum ${i + 1}: falta o título.`);
    if (!a.id) erros.push(`${nome}: falta o endereço da página.`);
    if (ids.has(a.id)) erros.push(`Endereço repetido: “${a.id}”. Cada álbum precisa de um endereço diferente.`);
    ids.add(a.id);
    if (!hexValido(a.corFundo)) erros.push(`${nome}: cor de fundo inválida. Use o formato #rrggbb.`);
    if (!hexValido(a.corComplementar)) erros.push(`${nome}: cor complementar inválida. Use o formato #rrggbb.`);
    (a.faixas || []).forEach((f, j) => {
      if (f.youtubeId && !/^[A-Za-z0-9_-]{11}$/.test(f.youtubeId)) {
        erros.push(`${nome}, faixa ${j + 1}: o ID do YouTube parece inválido.`);
      }
    });
  });
  return erros;
}

function contarSemTempo(listaAlbuns) {
  return (listaAlbuns || []).reduce((n, a) =>
    n + (a.faixas || []).reduce((m, f) => m + (f.linhas || []).filter(l => l.t == null).length, 0), 0);
}

$("validar").addEventListener("click", () => {
  const erros = validar();
  if (erros.length) { msg(erros[0], true); alert(erros.join("\n")); return; }
  const publicados = albuns.filter(a => !a.rascunho);
  const sem = contarSemTempo(publicados);
  msg(sem ? `Tudo certo nos dados, mas ${sem} linha(s) em álbuns publicados ainda estão sem tempo.` : "Tudo certo para salvar ou publicar.");
});

async function gravarNoGitHub(modo) {
  const a = alb();
  if (a && modo === "rascunho") {
    a.rascunho = true;
    atualizarCabecalhoEditor();
  } else if (a && modo === "publicar") {
    a.rascunho = false;
    if (!a.publicadoEm) a.publicadoEm = new Date().toISOString();
    atualizarCabecalhoEditor();
  }
  albuns.forEach(item => {
    if (!item.rascunho && !item.publicadoEm) item.publicadoEm = new Date().toISOString();
  });

  const erros = validar();
  if (erros.length) { msg(erros[0], true); alert(erros.join("\n")); return; }

  albuns.forEach(item => {
    item.corFundo = hexValido(item.corFundo);
    item.corComplementar = hexValido(item.corComplementar);
  });

  if (modo === "publicar") {
    const alvoTempo = a ? [a] : albuns.filter(x => !x.rascunho);
    const sem = contarSemTempo(alvoTempo);
    if (sem && !confirm(`${sem} linha(s) ainda não têm tempo e não vão sincronizar. Publicar mesmo assim?`)) return;
  }

  const btnPub = $("publicar");
  const btnRasc = $("salvar-rascunho");
  btnPub.disabled = true;
  btnRasc.disabled = true;
  msg(modo === "rascunho" ? "Salvando rascunho no GitHub…" : "Publicando no GitHub…");

  try {
    const r = await fetch("/api/publicar", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(albuns)
    });
    const d = await r.json().catch(() => ({}));
    if (r.status === 401) {
      msg("Sua sessão expirou. Recarregue a página para entrar de novo.", true);
      return;
    }
    if (!r.ok) throw new Error(d.erro || "falha desconhecida");
    sujo = false;
    salvarEstadoPreview();
    if (atual < 0) renderBiblioteca();
    msg(modo === "rascunho"
      ? "Rascunho salvo com segurança (oculto no site público)."
      : "Publicado! A página pública atualiza em cerca de 1 minuto.");
  } catch (err) {
    msg("Não foi possível gravar: " + err.message, true);
  } finally {
    btnPub.disabled = false;
    btnRasc.disabled = false;
  }
}

$("salvar-rascunho").addEventListener("click", () => gravarNoGitHub("rascunho"));
$("publicar").addEventListener("click", () => gravarNoGitHub(alb() ? "publicar" : "geral"));

window.addEventListener("resize", () => {
  if (atual >= 0) {
    ajustarTamanhoPreviaTitulo();
    const boxArt = $("previa-artista");
    if (boxArt && !boxArt.hidden) aplicarFaixaVazada(boxArt);
  }
});

/* ---------- início ---------- */
(async () => {
  carregarFontes();
  checarYouTubePronto();
  popularListas();
  ligarCampos();
  albuns = await carregarAlbuns({ incluirRascunhos: true });
  mostrarBiblioteca();
})();
