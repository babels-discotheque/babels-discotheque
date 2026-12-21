/* Funções usadas em todas as páginas. */

// Fontes que aparecem como sugestão no admin. Qualquer outro nome do Google Fonts também funciona.
const FONTES_SUGERIDAS = [
  "Quicksand", "Playfair Display", "Cormorant Garamond", "Cinzel", "Bebas Neue",
  "Abril Fatface", "Unbounded", "Space Grotesk", "Permanent Marker", "Lobster",
  "Pacifico", "Righteous", "Josefin Sans", "Oswald", "Bodoni Moda", "DM Serif Display"
];

// Sugestões de grupo e função da ficha técnica. O admin aceita qualquer texto além destas.
const GRUPOS_SUGERIDOS = ["Membros da banda", "Equipe técnica", "Produção", "Direção de arte", "Convidados"];
const FUNCOES_SUGERIDAS = [
  "voz", "violão", "guitarra", "baixo", "bateria", "percussão", "teclado", "craviola",
  "cavaquinho", "pandeiro", "letra", "composição", "arranjo", "produção", "gravação",
  "mixagem", "masterização", "direção", "fotografia", "design"
];

// Carrega Quicksand, que é a fonte fixa do site.
function carregarFontes() {
  if (document.getElementById("gf-quicksand")) return;
  const link = document.createElement("link");
  link.id = "gf-quicksand";
  link.rel = "stylesheet";
  link.href = "https://fonts.googleapis.com/css2?family=Quicksand:wght@300;400;500;600&display=swap";
  document.head.appendChild(link);
}

// Carrega qualquer fonte do Google Fonts pelo nome. Nomes com caracteres estranhos são ignorados.
function carregarFonteTitulo(nome) {
  if (!nome || !/^[A-Za-z0-9 ]{2,60}$/.test(nome)) return;
  const id = "gf-" + nome.replace(/ /g, "-");
  if (document.getElementById(id)) return;
  const link = document.createElement("link");
  link.id = id;
  link.rel = "stylesheet";
  link.href = "https://fonts.googleapis.com/css2?family=" + nome.trim().replace(/ /g, "+") + "&display=swap";
  document.head.appendChild(link);
}

// Aceita #abc ou #aabbcc. Devolve a cor normalizada ou null.
function hexValido(h) {
  const t = String(h || "").trim();
  if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(t)) return null;
  if (t.length === 4) return "#" + t[1] + t[1] + t[2] + t[2] + t[3] + t[3];
  return t.toLowerCase();
}

// Aplica as cores e a fonte de título do álbum à página.
function aplicarTema(album) {
  const s = document.documentElement.style;
  s.setProperty("--bg", hexValido(album.corFundo) || "#0b0b0b");
  s.setProperty("--acc", hexValido(album.corComplementar) || "#ffffff");
  const fonte = (album.fonteTitulo || "Quicksand").trim();
  carregarFonteTitulo(fonte);
  s.setProperty("--fonte-titulo", `"${fonte.replace(/"/g, "")}", Quicksand, sans-serif`);
}

// Escapa texto antes de colocá-lo no HTML.
function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

// Marcação aceita no texto: **negrito**, *itálico* e [texto](https://endereco).
// O texto é escapado primeiro, então nenhum HTML digitado é executado.
function renderInline(txt) {
  let s = esc(txt);
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)/g,
    (_, texto, url) => `<a href="${url}" target="_blank" rel="noopener">${texto}</a>`);
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  return s;
}

// Transforma um texto com parágrafos (linha em branco separa parágrafos) em HTML.
function paragrafos(txt) {
  return String(txt || "")
    .split(/\n\s*\n/)
    .map(p => p.trim())
    .filter(Boolean)
    .map(p => `<p>${renderInline(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

// Lê data/albums.json. Se não existir ou estiver inválido, devolve lista vazia.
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
   Sem tempo, a linha entra mesmo assim (tempo vazio). */
function parseLetra(txt) {
  const linhas = [];
  String(txt || "").split(/\r?\n/).forEach(bruta => {
    const s = bruta.trim();
    if (!s) return;
    const m = s.match(/^\[(\d{1,2}:\d{1,2}(?:[.,]\d{1,3})?)\]\s*(.*)$/);
    const t = m ? lerTempo(m[1]) : null;
    const resto = m ? m[2] : s;
    const partes = resto.split("|");
    linhas.push({
      t,
      pt: (partes[0] || "").trim(),
      en: partes.slice(1).join("|").trim()
    });
  });
  return linhas;
}

function textoLetra(linhas) {
  return (linhas || []).map(l => {
    const tempo = l.t == null ? "" : `[${fmtTempo(l.t)}] `;
    return tempo + l.pt + (l.en ? " | " + l.en : "");
  }).join("\n");
}
