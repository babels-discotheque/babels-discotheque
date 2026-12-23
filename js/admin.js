/* Administração do acervo. Os dados vêm do servidor e são gravados com "Salvar e publicar". */

const $ = id => document.getElementById(id);

let albuns = [];
let atual = -1;          // índice do álbum selecionado
let sujo = false;        // há alterações não publicadas?
let ctxFaixa = -1;       // faixa cujo vídeo está no painel
let playerAdmin = null, playerPronto = false, ytPronto = false, videoPendente = null;
let alvoMidia = null;    // textarea aguardando inserção de imagem ilustrativa
let letrasRecolhidas = new Set(); // índices das faixas com a letra recolhida

/* ---------- utilidades ---------- */
function slug(s) {
  return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
function alb() { return albuns[atual]; }
function msg(t, erro = false) {
  const el = $("status");
  el.textContent = t || "";
  el.classList.toggle("erro", !!erro);
}
function marcarSujo() { sujo = true; }
window.addEventListener("beforeunload", e => {
  if (sujo) { e.preventDefault(); e.returnValue = ""; }
});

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

function envolverSelecao(ta, marcador, placeholder) {
  const valor = ta.value;
  let inicio = ta.selectionStart ?? valor.length;
  let fim = ta.selectionEnd ?? valor.length;
  const mLen = marcador.length;
  const sel = valor.slice(inicio, fim);

  // Se o próprio trecho selecionado já está cercado pelo marcador, remove
  if (sel.length >= mLen * 2 && sel.startsWith(marcador) && sel.endsWith(marcador)) {
    const miolo = sel.slice(mLen, sel.length - mLen);
    ta.value = valor.slice(0, inicio) + miolo + valor.slice(fim);
    ta.focus();
    ta.setSelectionRange(inicio, inicio + miolo.length);
    dispararMudanca(ta);
    return;
  }

  // Se logo antes e logo depois da seleção já existe o marcador, remove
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

  const inicioLinha = valor.lastIndexOf("\n", Math.max(0, inicio - 1)) + 1;
  let fimLinha = valor.indexOf("\n", fim);
  if (fimLinha === -1) fimLinha = valor.length;

  const bloco = valor.slice(inicioLinha, fimLinha);
  const linhas = bloco.split("\n");
  const todasCitadas = linhas.every(l => !l.trim() || /^\s*>/.test(l));

  const novoBloco = linhas
    .map(l => {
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

  pv.style.setProperty("--bg", hexValido(a.corFundo) || "#0b0b0b");
  pv.style.setProperty("--acc", hexValido(a.corComplementar) || "#ffffff");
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

/* ---------- inserção de imagem ilustrativa em textos e notas ---------- */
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

  if (playerAdmin) {
    if (playerPronto && typeof playerAdmin.loadVideoById === "function") {
      playerAdmin.loadVideoById(id);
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
        msg("Vídeo carregado no painel. Toque a música e clique em marcar ou pressione M.");
      },
      onError: ev => {
        msg(`O YouTube não conseguiu reproduzir este vídeo (erro ${ev.data}). Verifique o link ou se a incorporação está liberada.`, true);
      }
    }
  });
}

function tempoAtual() {
  if (!playerAdmin || !playerPronto || !playerAdmin.getCurrentTime) return null;
  return Math.round(playerAdmin.getCurrentTime() * 100) / 100;
}

/* ---------- prévias ---------- */
function atualizarPreviaFonte() {
  const nome = $("a-fonte").value.trim() || "Outfit";
  const ehOutfit = nome.toLowerCase() === "outfit";
  carregarFonteTitulo(nome);
  const el = $("previa-fonte");
  el.style.fontFamily = `"${nome.replace(/"/g, "")}", Outfit, Comfortaa, sans-serif`;
  el.style.fontWeight = ehOutfit ? "800" : "700";
  el.style.textTransform = ehOutfit ? "uppercase" : "none";
}

/* ---------- álbuns ---------- */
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

function renderSeletor() {
  const s = $("seletor");
  s.innerHTML = "";
  albuns.forEach((a, i) => s.add(new Option(a.titulo || "(sem título)", i)));
  if (atual >= 0) s.value = atual;
}

function carregarForm() {
  fecharPreviewIntro();
  renderSeletor();
  const a = alb();
  $("area").style.display = a ? "block" : "none";
  if (!a) { $("faixas").innerHTML = ""; $("ficha").innerHTML = ""; return; }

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
  atualizarPrevia(a.capa);
  atualizarPreviaFonte();
  renderFicha();
  renderFaixas();
}

function novoAlbum() {
  albuns.push({
    id: "novo-album-" + (albuns.length + 1),
    titulo: "Novo álbum", artista: "", ano: "", gravadora: "", cidade: "", pais: "",
    capa: "", corFundo: "#0b0b0b", corComplementar: "#ffffff", fonteTitulo: "Outfit",
    intro: "", ficha: [], faixas: []
  });
  atual = albuns.length - 1;
  letrasRecolhidas.clear();
  marcarSujo();
  carregarForm();
  msg("Álbum criado. Preencha os dados e adicione as faixas.");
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
      marcarSujo();
      renderSeletor();
    });
  });

  // Botão fechar do player flutuante
  const btnFechar = $("fechar-player-admin");
  if (btnFechar) {
    btnFechar.addEventListener("click", () => {
      if (playerAdmin && playerPronto && typeof playerAdmin.pauseVideo === "function") {
        playerAdmin.pauseVideo();
      }
      const box = $("player-admin-box");
      if (box) box.hidden = true;
    });
  }

  // Botão de inserir imagem ilustrativa na introdução do álbum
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
      const md = `![${legenda.trim()}](${d.caminho})`;
      const trecho = alvo.emBloco ? `\n\n${md}\n\n` : ` ${md}`;
      inserirNoCursor(alvo.textarea, trecho);
      msg("Imagem inserida no texto. Clique em Salvar e publicar para aplicar.");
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
    marcarSujo();
    renderSeletor();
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
      msg("Capa enviada. Clique em Salvar e publicar para exibi-la no acervo.");
    } catch (err) {
      msg("Não consegui enviar a capa: " + err.message, true);
    } finally {
      e.target.value = "";
    }
  });
}

function atualizarPrevia(src) {
  const img = $("previa-capa");
  if (src) {
    img.src = src;
    img.hidden = false;
  } else {
    img.removeAttribute("src");
    img.hidden = true;
  }
}

function ligarCor(textId, pickId, campo) {
  $(textId).addEventListener("input", () => {
    const v = hexValido($(textId).value);
    if (!v) return;
    $(pickId).value = v;
    const a = alb();
    if (a) { a[campo] = v; marcarSujo(); }
  });
  $(pickId).addEventListener("input", () => {
    const v = $(pickId).value;
    $(textId).value = v;
    const a = alb();
    if (a) { a[campo] = v; marcarSujo(); }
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
      <button class="btn-fantasma" data-acao="remover-pessoa">Remover</button>`;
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
        <button type="button" class="btn-fantasma btn-mini" data-acao="toggle-letra">${rotuloToggleLetra(recolhida, qtd)}</button>
      </div>
      <div class="grid-form">
        <label>Título da faixa<input data-c="titulo" value="${esc(f.titulo)}"></label>
        <label>Tradução do título (inglês)<input data-c="tituloTraduzido" value="${esc(f.tituloTraduzido || "")}" placeholder="Ex.: Brazil Tambourine"></label>
        <label>Autores / Compositores<input data-c="autores" value="${esc(f.autores || "")}" placeholder="Ex.: Assis Valente"></label>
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
          <button type="button" class="btn-tool" data-acao="img-intro-faixa">+ Imagem</button>
        </div>
        <textarea data-c="intro" class="textarea-editorial" rows="5" placeholder="Contexto geral sobre a música…">${esc(f.intro || "")}</textarea>
      </div>
      <div class="letra-colapsavel" data-letra-bloco ${recolhida ? "hidden" : ""}>
        <label class="largo">Letra (uma linha por verso — deixe em branco se for instrumental)
          <textarea data-c="letra" rows="8">${esc(textoLetra(f.linhas))}</textarea>
        </label>
        <div class="tempos" data-tempos></div>
      </div>
      <div class="campo-com-midia" style="margin-top:14px">
        <div class="campo-topo">
          <span>Notas de rodapé: uma por linha, no formato “número da linha | texto”. Aceita <code>![legenda](imagens/foto.jpg)</code> e atalhos <code>Ctrl+B / I / K</code>.</span>
          <button type="button" class="btn-fantasma btn-mini" data-acao="img-nota">+ Inserir imagem na nota</button>
        </div>
        <textarea data-c="notas" rows="3">${esc(textoNotas(f))}</textarea>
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
function parseNotas(txt) {
  const saida = [];
  txt.split("\n").forEach(linha => {
    const m = linha.match(/^\s*(\d+)\s*\|\s*(.+)$/);
    if (m) saida.push({ linha: parseInt(m[1], 10) - 1, texto: m[2].trim() });
  });
  return saida;
}

function renderTempos(d, f) {
  const c = d.querySelector("[data-tempos]");
  if (!(f.linhas || []).length) {
    c.innerHTML = '<p class="ajuda">Sem letra cadastrada (faixa instrumental) — ou cole a letra acima para criar as linhas.</p>';
    return;
  }
  c.innerHTML = f.linhas.map((l, k) => {
    const pausa = ehLinhaPausa(l);
    return `
    <div class="tempo-linha${pausa ? " pausa" : ""}" data-k="${k}">
      <span>${k + 1}</span>
      <span class="txt${pausa ? " pausa-txt" : ""}">${pausa ? "pausa — remove destaque" : esc(l.pt)}</span>
      <input data-t value="${l.t == null ? "" : fmtTempo(l.t)}" placeholder="00:00.00">
      <button type="button" class="btn-fantasma" data-acao="marcar">marcar</button>
      <button type="button" class="btn-fantasma" data-acao="ir" title="Ir para este tempo">▶</button>
    </div>`;
  }).join("");
}

// Atualiza o texto da letra para refletir os tempos atuais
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
    if (c === "notas") f.notas = parseNotas(el.value);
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

// Colar na letra também aplica na hora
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
    if (t != null && playerAdmin && playerPronto && playerAdmin.seekTo) playerAdmin.seekTo(t, true);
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
$("seletor").addEventListener("change", e => {
  atual = parseInt(e.target.value, 10);
  ctxFaixa = -1;
  letrasRecolhidas.clear();
  carregarForm();
});

$("novo").addEventListener("click", novoAlbum);

$("excluir").addEventListener("click", () => {
  const a = alb();
  if (!a || !confirm(`Excluir o álbum “${a.titulo}”? Ele some do site depois de publicar.`)) return;
  albuns.splice(atual, 1);
  atual = albuns.length ? 0 : -1;
  letrasRecolhidas.clear();
  marcarSujo();
  carregarForm();
  msg("Álbum removido da lista. Clique em Salvar e publicar para confirmar.");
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
      atual = albuns.length ? 0 : -1;
      letrasRecolhidas.clear();
      marcarSujo();
      carregarForm();
      msg(`${albuns.length} álbum(ns) importado(s). Clique em Salvar e publicar para aplicar.`);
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
  msg("Cópia baixada. Ela não foi publicada.");
});

$("recarregar").addEventListener("click", async () => {
  if (sujo && !confirm("Descartar as alterações que ainda não foram publicadas?")) return;
  albuns = await carregarAlbuns();
  atual = albuns.length ? 0 : -1;
  letrasRecolhidas.clear();
  sujo = false;
  carregarForm();
  msg("Dados recarregados do site publicado.");
});

// Confere os dados antes de publicar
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

function contarSemTempo() {
  return albuns.reduce((n, a) =>
    n + (a.faixas || []).reduce((m, f) => m + (f.linhas || []).filter(l => l.t == null).length, 0), 0);
}

$("validar").addEventListener("click", () => {
  const erros = validar();
  if (erros.length) { msg(erros[0], true); alert(erros.join("\n")); return; }
  const sem = contarSemTempo();
  msg(sem ? `Tudo certo, mas ${sem} linha(s) ainda sem tempo.` : "Tudo certo para publicar.");
});

$("publicar").addEventListener("click", async () => {
  const erros = validar();
  if (erros.length) { msg(erros[0], true); alert(erros.join("\n")); return; }

  // normaliza cores antes de gravar
  albuns.forEach(a => {
    a.corFundo = hexValido(a.corFundo);
    a.corComplementar = hexValido(a.corComplementar);
  });

  const sem = contarSemTempo();
  if (sem && !confirm(`${sem} linha(s) ainda não têm tempo e não vão sincronizar. Publicar mesmo assim?`)) return;

  const botao = $("publicar");
  botao.disabled = true;
  msg("Publicando no GitHub…");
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
    msg("Publicado. A página pública atualiza em cerca de 1 minuto.");
  } catch (err) {
    msg("Não foi possível publicar: " + err.message, true);
  } finally {
    botao.disabled = false;
  }
});

/* ---------- início ---------- */
(async () => {
  carregarFontes();
  checarYouTubePronto();
  popularListas();
  ligarCampos();
  albuns = await carregarAlbuns();
  atual = albuns.length ? 0 : -1;
  carregarForm();
})();
