/* Funções usadas em todas as páginas. */

// Fontes que aparecem como sugestão no admin. Qualquer outro nome do Google Fonts também funciona.
const FONTES_SUGERIDAS = [
  "Outfit", "Comfortaa", "Playfair Display", "Cormorant Garamond", "Cinzel", "Bebas Neue",
  "Abril Fatface", "Unbounded", "Space Grotesk", "Permanent Marker", "Lobster",
  "Pacifico", "Righteous", "Josefin Sans", "Oswald", "Bodoni Moda", "DM Serif Display"
];

// Sugestões de grupo e função da ficha técnica. O admin aceita qualquer texto além destas.
const GRUPOS_SUGERIDOS = ["Band Members", "Technical Crew", "Production", "Art Direction", "Guest Musicians"];
const FUNCOES_SUGERIDAS = [
  "vocals", "acoustic guitar", "electric guitar", "bass", "drums", "percussion", "keyboards", "craviola",
  "cavaquinho", "pandeiro", "lyrics", "songwriting", "arrangement", "production", "recording",
  "mixing", "mastering", "art direction", "photography", "design"
];

// Carrega Comfortaa (fonte padrão do site) e Outfit (fonte padrão da marca e dos títulos em negrito).
function carregarFontes() {
  if (document.getElementById("gf-padrao")) return;
  const link = document.createElement("link");
  link.id = "gf-padrao";
  link.rel = "stylesheet";
  link.href = "https://fonts.googleapis.com/css2?family=Comfortaa:wght@300;400;500;600;700&family=Outfit:wght@500;600;700;800&display=swap";
  document.head.appendChild(link);
}

// Carrega qualquer fonte do Google Fonts pelo nome. Nomes com caracteres estranhos são ignorados.
function carregarFonteTitulo(nome) {
  const limpa = String(nome || "").trim();
  if (!limpa || limpa.toLowerCase() === "outfit" || limpa.toLowerCase() === "comfortaa") return;
  if (!/^[A-Za-z0-9 ]{2,60}$/.test(limpa)) return;
  const id = "gf-" + limpa.replace(/ /g, "-").toLowerCase();
  if (document.getElementById(id)) return;
  const link = document.createElement("link");
  link.id = id;
  link.rel = "stylesheet";
  link.href = "https://fonts.googleapis.com/css2?family=" + limpa.replace(/ /g, "+") + "&display=swap";
  document.head.appendChild(link);
}

// Aceita #abc ou #aabbcc. Devolve a cor normalizada ou null.
function hexValido(h) {
  const t = String(h || "").trim();
  if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(t)) return null;
  if (t.length === 4) return "#" + t[1] + t[1] + t[2] + t[2] + t[3] + t[3];
  return t.toLowerCase();
}

// Aplica as cores e a fonte especial do título do álbum e da música no player.
// Os demais títulos e subtítulos permanecem em Outfit (em maiúsculo).
function aplicarTema(album) {
  const s = document.documentElement.style;
  s.setProperty("--bg", hexValido(album.corFundo) || "#0b0b0b");
  s.setProperty("--acc", hexValido(album.corComplementar) || "#ffffff");

  const fonteInformada = (album.fonteTitulo || "").trim();
  const fonte = fonteInformada || "Outfit";
  const ehOutfit = fonte.toLowerCase() === "outfit";

  carregarFonteTitulo(fonte);
  s.setProperty("--fonte-titulo", `"${fonte.replace(/"/g, "")}", Outfit, Comfortaa, sans-serif`);
  s.setProperty("--titulo-transform", ehOutfit ? "uppercase" : "none");
  s.setProperty("--titulo-peso", ehOutfit ? "800" : "700");
}

// Escapa texto antes de colocá-lo no HTML.
function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

// Aceita URL http(s) ou caminho local dentro de imagens/.
function urlImagemValida(url) {
  const u = String(url || "").trim();
  if (!u || /\.\./.test(u)) return false;
  return /^(https?:\/\/|\/?imagens\/)[^\s"'<>]+$/i.test(u);
}

// Extrai alinhamento opcional no final da legenda: ![Legenda|left](url), |right, |center
function parseLegendaAlinhamento(altBruto) {
  const t = String(altBruto || "").trim();
  const m = t.match(/^(.*?)\s*\|\s*(left|right|center|esquerda|direita|centro)$/i);
  if (!m) return { legenda: t, alinhamento: "auto" };
  const mapa = {
    left: "left", esquerda: "left",
    right: "right", direita: "right",
    center: "center", centro: "center"
  };
  return { legenda: m[1].trim(), alinhamento: mapa[m[2].toLowerCase()] || "auto" };
}

// Aplica **negrito** e *itálico* em texto já escapado.
function formatarEstilos(s) {
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  return s;
}

// Marcação aceita no texto: **negrito**, *itálico*, [texto](https://endereco) e ![legenda](imagens/foto.jpg).
// O texto é escapado primeiro, então nenhum HTML digitado é executado.
function renderInline(txt) {
  let s = esc(txt);
  const tokens = [];
  const guardar = html => {
    const idx = tokens.length;
    tokens.push(html);
    return `\u0000T${idx}\u0000`;
  };

  // Imagens inline: ![legenda](url)
  s = s.replace(/!\[([^\]]*)\]\(([^\s)]+)\)/g, (match, alt, url) => {
    if (!urlImagemValida(url)) return match;
    const { legenda } = parseLegendaAlinhamento(alt);
    return guardar(
      `<span class="midia-inline">` +
        `<img src="${url}" alt="${legenda}" loading="lazy" data-zoom>` +
        (legenda ? `<span class="midia-legenda">${legenda}</span>` : "") +
      `</span>`
    );
  });

  // Links: [texto](url) — suporta negrito/itálico dentro do texto do link
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)/g, (_, texto, url) =>
    guardar(`<a href="${url}" target="_blank" rel="noopener">${formatarEstilos(texto)}</a>`)
  );

  // Negrito e itálico no restante do texto
  s = formatarEstilos(s);

  // Restaura tokens preservados
  return s.replace(/\u0000T(\d+)\u0000/g, (_, i) => tokens[Number(i)]);
}

// Transforma um texto com parágrafos (linha em branco separa parágrafos) em HTML.
// Suporta: imagens em bloco (![legenda](url) ou ![legenda|right](url)) e citações em bloco (> texto).
function paragrafos(txt) {
  const blocos = String(txt || "").replace(/\r\n?/g, "\n").split(/\n\s*\n/);
  const html = [];

  for (const bruto of blocos) {
    const b = bruto.trim();
    if (!b) continue;

    // Parágrafo composto apenas por uma imagem vira figura
    const mImg = b.match(/^!\[([^\]]*)\]\(([^\s)]+)\)$/);
    if (mImg && urlImagemValida(mImg[2])) {
      const { legenda, alinhamento } = parseLegendaAlinhamento(mImg[1]);
      const alt = esc(legenda);
      const url = esc(mImg[2].trim());
      const clsExtra =
        alinhamento === "right" ? " flutuar-dir" :
        alinhamento === "left" ? " flutuar-esq" : "";
      html.push(
        `<figure class="midia-bloco${clsExtra}" data-align="${alinhamento}">` +
          `<img src="${url}" alt="${alt}" loading="lazy" data-zoom>` +
          (alt ? `<figcaption>${alt}</figcaption>` : "") +
        `</figure>`
      );
      continue;
    }

    // Separa linhas iniciadas por ">" (blockquote) de linhas normais
    const linhas = b.split("\n");
    let i = 0;
    while (i < linhas.length) {
      if (/^\s*>/.test(linhas[i])) {
        const cit = [];
        while (i < linhas.length && /^\s*>/.test(linhas[i])) {
          cit.push(linhas[i].replace(/^\s*>\s?/, ""));
          i++;
        }
        const subBlocos = cit.join("\n").split(/\n\s*\n/).map(s => s.trim()).filter(Boolean);
        const interno = subBlocos
          .map(sb => `<p>${renderInline(sb).replace(/\n/g, "<br>")}</p>`)
          .join("");
        if (interno) html.push(`<blockquote>${interno}</blockquote>`);
      } else {
        const norm = [];
        while (i < linhas.length && !/^\s*>/.test(linhas[i])) {
          norm.push(linhas[i]);
          i++;
        }
        const texto = norm.join("\n").trim();
        if (texto) html.push(`<p>${renderInline(texto).replace(/\n/g, "<br>")}</p>`);
      }
    }
  }

  return html.join("");
}

// Diagrama automaticamente imagens verticais ou quase quadradas ao lado do texto (alternando direita/esquerda).
function diagramarMidiasTexto(container, aoAtualizar) {
  if (!container) return;
  const figuras = [...container.querySelectorAll("figure.midia-bloco")];
  let contadorAuto = 0;

  figuras.forEach(fig => {
    const align = fig.dataset.align || "auto";
    const img = fig.querySelector("img");
    if (!img) return;

    const aplicar = () => {
      if (align === "auto" && img.naturalWidth && img.naturalHeight) {
        const proporcao = img.naturalWidth / img.naturalHeight;
        // Imagens verticais ou quase quadradas (<= 1.15) flutuam para o lado para o texto preencher o espaço
        if (proporcao <= 1.15) {
          const lado = (contadorAuto % 2 === 0) ? "flutuar-dir" : "flutuar-esq";
          contadorAuto++;
          fig.classList.remove("flutuar-dir", "flutuar-esq");
          fig.classList.add(lado);
        }
      }
      if (typeof aoAtualizar === "function") aoAtualizar();
    };

    if (img.complete && img.naturalWidth) aplicar();
    else img.addEventListener("load", aplicar, { once: true });
  });
}

// Lightbox simples para ampliar imagens ilustrativas ao clicar.
function ativarLightbox() {
  if (document.getElementById("lightbox")) return;
  const box = document.createElement("div");
  box.id = "lightbox";
  box.className = "lightbox";
  box.innerHTML = `<div class="lightbox-conteudo"><img alt=""><p class="lightbox-legenda"></p></div>`;
  document.body.appendChild(box);

  const img = box.querySelector("img");
  const leg = box.querySelector(".lightbox-legenda");

  const fechar = () => box.classList.remove("aberto");
  box.addEventListener("click", fechar);
  document.addEventListener("keydown", e => { if (e.key === "Escape") fechar(); });

  document.addEventListener("click", e => {
    const alvo = e.target.closest("img[data-zoom]");
    if (!alvo) return;
    img.src = alvo.src;
    img.alt = alvo.alt || "";
    leg.textContent = alvo.alt || "";
    leg.hidden = !alvo.alt;
    box.classList.add("aberto");
  });
}

// Lê /data/albums.json. Se não existir ou estiver inválido, devolve lista vazia.
async function carregarAlbuns() {
  try {
    const r = await fetch("/data/albums.json?v=" + Date.now(), { cache: "no-store" });
    if (!r.ok) return [];
    const dados = await r.json();
    return Array.isArray(dados) ? dados : [];
  } catch (e) {
    return [];
  }
}

/* ---------- tempos com centésimos: mm:ss.cc ---------- */

const doisDigitos = n => String(n).padStart(2, "0");

// 2.03 -> "00:02.03"
function fmtTempo(seg) {
  const cs = Math.max(0, Math.round((seg || 0) * 100));
  const m = Math.floor(cs / 6000);
  const s = Math.floor((cs % 6000) / 100);
  return `${doisDigitos(m)}:${doisDigitos(s)}.${doisDigitos(cs % 100)}`;
}

// Aceita "[00:02.03]", "00:02.03", "2,03", "1:23" ou "83.5". Vazio ou inválido vira null.
function lerTempo(txt) {
  if (txt == null) return null;
  const t = String(txt).trim().replace(/^\[|\]$/g, "").replace(",", ".");
  if (!t) return null;
  if (t.includes(":")) {
    const [m, s] = t.split(":");
    const v = (parseFloat(m) || 0) * 60 + (parseFloat(s) || 0);
    return isNaN(v) ? null : v;
  }
  const n = parseFloat(t);
  return isNaN(n) ? null : n;
}

// Aceita link completo do YouTube ou só o ID de 11 caracteres.
function idYouTube(txt) {
  const t = String(txt || "").trim();
  const m = t.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([A-Za-z0-9_-]{11})/);
  if (m) return m[1];
  return /^[A-Za-z0-9_-]{11}$/.test(t) ? t : "";
}

/* ---------- letra no formato colado ----------
   [00:02.03] Linha em português | Linha em inglês
   Linha apenas com tempo (ex.: [01:00.00]) marca pausa e encerra o destaque anterior.
   Sem tempo, a linha entra mesmo assim (tempo vazio). */
function ehLinhaPausa(l) {
  return Boolean(l && !String(l.pt || "").trim() && !String(l.en || "").trim());
}

function parseLetra(txt) {
  const linhas = [];
  String(txt || "").split(/\r?\n/).forEach(bruta => {
    const s = bruta.trim();
    if (!s) return;
    const m = s.match(/^\[(\d{1,2}:\d{1,2}(?:[.,]\d{1,3})?)\]\s*(.*)$/);
    const t = m ? lerTempo(m[1]) : null;
    const resto = m ? m[2] : s;
    const partes = resto.split("|");
    const pt = (partes[0] || "").trim();
    const en = partes.slice(1).join("|").trim();
    if (!m && !pt && !en) return;
    linhas.push({ t, pt, en });
  });
  return linhas;
}

function textoLetra(linhas) {
  return (linhas || []).map(l => {
    if (ehLinhaPausa(l)) {
      return l.t == null ? "" : `[${fmtTempo(l.t)}]`;
    }
    const tempo = l.t == null ? "" : `[${fmtTempo(l.t)}] `;
    return tempo + l.pt + (l.en ? " | " + l.en : "");
  }).filter(Boolean).join("\n");
}
