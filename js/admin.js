/* Administração do acervo. Tudo fica salvo no navegador até você baixar o albums.json. */

const $ = id => document.getElementById(id);

let albuns = [];
let atual = -1;               // índice do álbum selecionado
let ctxFaixa = -1;            // faixa cujo vídeo está no painel
let playerAdmin = null, ytPronto = false, videoPendente = null;

/* ---------- utilidades ---------- */
function slug(s) {
  return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
function msg(t) { $("status").textContent = t || ""; }
function alb() { return albuns[atual]; }
function salvarLocal() { localStorage.setItem("babel-admin-albuns", JSON.stringify(albuns)); }

// Letra: cada bloco separado por linha em branco; 1ª linha = português, 2ª = inglês.
function textoLetra(f) {
  return (f.linhas || []).map(l => l.pt + "\n" + l.en).join("\n\n");
}
function parseLetra(txt, anteriores) {
  return txt.split(/\n\s*\n/)
    .map(b => b.split("\n").map(s => s.trim()).filter(Boolean))
    .filter(b => b.length)
    .map((b, i) => ({
      t: anteriores[i] ? anteriores[i].t : null,   // mantém os tempos já marcados
      pt: b[0],
      en: b.slice(1).join(" ")
    }));
}

// Notas: uma por linha, "número da linha da letra | texto"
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

/* ---------- vídeo no painel ---------- */
window.onYouTubeIframeAPIReady = () => {
  ytPronto = true;
  if (videoPendente) { const v = videoPendente; videoPendente = null; carregarVideo(v.id, v.i); }
};

function carregarVideo(id, indiceFaixa) {
  if (!id) { msg("Informe o link ou o ID do YouTube antes de carregar o vídeo."); return; }
  ctxFaixa = indiceFaixa;
  if (!ytPronto) { videoPendente = { id, i: indiceFaixa }; return; }
  if (playerAdmin && playerAdmin.loadVideoById) {
    playerAdmin.loadVideoById(id);
  } else {
    playerAdmin = new YT.Player("player-admin", { videoId: id, playerVars: { rel: 0, modestbranding: 1 } });
  }
}

function tempoAtual() {
  if (!playerAdmin || !playerAdmin.getCurrentTime) return null;
  return Math.round(playerAdmin.getCurrentTime() * 10) / 10;
}

function marcar(f, k, linhaEl) {
  const t = tempoAtual();
  if (t == null) { msg("Carregue o vídeo no painel antes de marcar."); return; }
  f.linhas[k].t = t;
  const campo = linhaEl.querySelector("[data-t]");
  if (campo) campo.value = fmtTempo(t);
  salvarLocal();
  msg(`Linha ${k + 1} marcada em ${fmtTempo(t)}.`);
}

/* ---------- álbuns ---------- */
function popularFontes() {
  const s = $("a-fonte");
  ["Quicksand"].concat(FONTES_TITULO).forEach(f => s.add(new Option(f, f)));
}

function renderSeletor() {
  const s = $("seletor");
  s.innerHTML = "";
  albuns.forEach((a, i) => s.add(new Option(a.titulo || "(sem título)", i)));
  if (atual >= 0) s.value = atual;
}

function carregarForm() {
  renderSeletor();
  const a = alb();
  $("area").style.display = a ? "block" : "none";
  if (!a) return;
  $("a-titulo").value = a.titulo || "";
  $("a-id").value = a.id || "";
  $("a-artista").value = a.artista || "";
  $("a-ano").value = a.ano || "";
  $("a-capa").value = a.capa || "";
  $("a-fundo").value = a.corFundo || "#0b0b0b";
  $("a-acc").value = a.corComplementar || "#ffffff";
  $("a-fonte").value = a.fonteTitulo || "Quicksand";
  $("a-intro").value = a.intro || "";
  $("a-notas").value = a.notasTecnicas || "";
  renderFaixas();
}

function novoAlbum() {
  albuns.push({
    id: "novo-album-" + (albuns.length + 1),
    titulo: "Novo álbum", artista: "", ano: "", capa: "",
    corFundo: "#0b0b0b", corComplementar: "#ffffff", fonteTitulo: "Quicksand",
    intro: "", notasTecnicas: "", faixas: []
  });
  atual = albuns.length - 1;
  salvarLocal();
  carregarForm();
  msg("Álbum criado. Preencha os dados e adicione as faixas.");
}

function ligarCampos() {
  const mapa = {
    "a-titulo": "titulo", "a-id": "id", "a-artista": "artista", "a-ano": "ano",
    "a-capa": "capa", "a-fundo": "corFundo", "a-acc": "corComplementar",
    "a-fonte": "fonteTitulo", "a-intro": "intro", "a-notas": "notasTecnicas"
  };
  Object.entries(mapa).forEach(([elId, campo]) => {
    $(elId).addEventListener("input", () => {
      const a = alb();
      if (!a) return;
      const valor = $(elId).value;
      if (campo === "titulo") {
        // o endereço acompanha o título enquanto não foi editado à mão
        const antigo = slug(a.titulo);
        if (!a.id || a.id === antigo) {
          a.id = slug(valor);
          $("a-id").value = a.id;
        }
      }
      if (campo === "id") a.id = slug(valor);
      else a[campo] = valor;
      salvarLocal();
      renderSeletor();
    });
  });
}

/* ---------- faixas ---------- */
function renderFaixas() {
  const cont = $("faixas");
  cont.innerHTML = "";
  const a = alb();
  if (!a) return;
  (a.faixas || []).forEach((f, i) => {
    const d = document.createElement("div");
    d.className = "faixa-admin glass";
    d.dataset.f = i;
    d.innerHTML = `
      <div class="grid-form">
        <label>Título da faixa<input data-c="titulo" value="${esc(f.titulo)}"></label>
        <label>Duração (m:ss)<input data-c="duracao" value="${esc(f.duracao)}"></label>
        <label>Link ou ID do YouTube<input data-c="youtubeId" value="${esc(f.youtubeId)}"></label>
      </div>
      <label class="largo">Letra: português e tradução em linhas seguidas, pares separados por linha em branco
        <textarea data-c="letra" rows="7">${esc(textoLetra(f))}</textarea>
      </label>
      <div class="tempos" data-tempos></div>
      <label class="largo" style="margin-top:14px">Notas de rodapé: uma por linha, no formato “número da linha | texto”
        <textarea data-c="notas" rows="3">${esc(textoNotas(f))}</textarea>
      </label>
      <div class="linha-botoes">
        <button class="btn-fantasma" data-acao="video">Carregar vídeo no painel</button>
        <button class="btn-fantasma" data-acao="remover">Remover faixa</button>
      </div>`;
    cont.appendChild(d);
    renderTempos(d, f);
  });
}

function renderTempos(d, f) {
  const c = d.querySelector("[data-tempos]");
  if (!(f.linhas || []).length) {
    c.innerHTML = '<p class="vazio-n">Cole a letra acima para criar as linhas.</p>';
    return;
  }
  c.innerHTML = f.linhas.map((l, k) => `
    <div class="tempo-linha" data-k="${k}">
      <span>${k + 1}</span>
      <span class="txt">${esc(l.pt)}</span>
      <input data-t value="${l.t == null ? "" : fmtTempo(l.t)}" placeholder="m:ss">
      <button class="btn-fantasma" data-acao="marcar">marcar</button>
      <button class="btn-fantasma" data-acao="ir" title="Ir para este tempo">▶</button>
    </div>`).join("");
}

// Alterações nos campos da faixa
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
      f.linhas = parseLetra(el.value, f.linhas || []);
      renderTempos(d, f);
    } else if (c === "notas") {
      f.notas = parseNotas(el.value);
    } else if (c === "youtubeId") {
      f.youtubeId = idYouTube(el.value);
      el.value = f.youtubeId;
    } else {
      f[c] = el.value;
    }
    salvarLocal();
    msg("Alterações salvas neste navegador.");
  } else if (el.hasAttribute("data-t")) {
    const k = parseInt(el.closest(".tempo-linha").dataset.k, 10);
    const v = lerTempo(el.value);
    f.linhas[k].t = v;
    el.value = v == null ? "" : fmtTempo(v);
    salvarLocal();
  }
});

// Botões de cada faixa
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
      salvarLocal();
      renderFaixas();
    }
  } else if (acao === "video") {
    carregarVideo(f.youtubeId, i);
  } else if (acao === "marcar") {
    const linha = btn.closest(".tempo-linha");
    marcar(f, parseInt(linha.dataset.k, 10), linha);
    salvarLocal();
  } else if (acao === "ir") {
    const k = parseInt(btn.closest(".tempo-linha").dataset.k, 10);
    const t = f.linhas[k].t;
    if (t != null && playerAdmin && playerAdmin.seekTo) playerAdmin.seekTo(t, true);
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
  const linhaEl = document.querySelector(`.faixa-admin[data-f="${ctxFaixa}"] .tempo-linha[data-k="${k}"]`);
  if (!linhaEl) return;
  marcar(f, k, linhaEl);
  salvarLocal();
  linhaEl.scrollIntoView({ block: "center", behavior: "smooth" });
});

/* ---------- eventos gerais ---------- */
$("seletor").addEventListener("change", e => {
  atual = parseInt(e.target.value, 10);
  ctxFaixa = -1;
  carregarForm();
});
$("novo").addEventListener("click", novoAlbum);
$("excluir").addEventListener("click", () => {
  const a = alb();
  if (!a || !confirm(`Excluir o álbum “${a.titulo}”? Isso não pode ser desfeito.`)) return;
  albuns.splice(atual, 1);
  atual = albuns.length ? 0 : -1;
  salvarLocal();
  carregarForm();
  msg("Álbum excluído.");
});
$("add-faixa").addEventListener("click", () => {
  const a = alb();
  if (!a) return;
  a.faixas = a.faixas || [];
  a.faixas.push({ titulo: "Nova faixa", duracao: "", youtubeId: "", linhas: [], notas: [] });
  salvarLocal();
  renderFaixas();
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
      salvarLocal();
      carregarForm();
      msg(`${albuns.length} álbum(ns) importado(s).`);
    } catch (err) {
      msg("Não foi possível importar: o arquivo precisa ser um albums.json válido.");
    }
  };
  leitor.readAsText(arq);
  e.target.value = "";
});
$("salvar").addEventListener("click", () => { salvarLocal(); msg("Rascunho salvo neste navegador."); });
$("baixar").addEventListener("click", () => {
  const semTempo = albuns.reduce((n, a) =>
    n + (a.faixas || []).reduce((m, f) => m + (f.linhas || []).filter(l => l.t == null).length, 0), 0);
  if (semTempo && !confirm(`${semTempo} linha(s) ainda não têm tempo. Essas linhas não vão sincronizar. Baixar mesmo assim?`)) return;
  salvarLocal();
  const blob = new Blob([JSON.stringify(albuns, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "albums.json";
  a.click();
  msg("Arquivo albums.json gerado. Suba-o em data/ no GitHub.");
});

/* ---------- início ---------- */
(async () => {
  popularFontes();
  ligarCampos();
  const local = localStorage.getItem("babel-admin-albuns");
  albuns = local ? JSON.parse(local) : await carregarAlbuns();
  atual = albuns.length ? 0 : -1;
  carregarForm();
})();
