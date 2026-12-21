/* Funções usadas em todas as páginas. */

// Fontes disponíveis para os títulos de cada álbum (Google Fonts).
const FONTES_TITULO = [
  "Playfair Display",
  "Cormorant Garamond",
  "Cinzel",
  "Bebas Neue",
  "Abril Fatface",
  "Unbounded",
  "Space Grotesk",
  "Permanent Marker"
];

function carregarFontes() {
  const familias = ["family=Quicksand:wght@300;400;500;600"]
    .concat(FONTES_TITULO.map(f => "family=" + f.replace(/ /g, "+")));
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = "https://fonts.googleapis.com/css2?" + familias.join("&") + "&display=swap";
  document.head.appendChild(link);
}

// Lê data/albums.json. Se o arquivo não existir ou estiver vazio, devolve lista vazia.
async function carregarAlbuns() {
  try {
    const r = await fetch("data/albums.json?v=" + Date.now());
    if (!r.ok) return [];
    const dados = await r.json();
    return Array.isArray(dados) ? dados : [];
  } catch (e) {
    return [];
  }
}

// Escapa texto vindo do admin antes de colocar no HTML.
function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

// Aplica as cores e a fonte de título do álbum à página inteira.
function aplicarTema(album) {
  const s = document.documentElement.style;
  s.setProperty("--bg", album.corFundo || "#0b0b0b");
  s.setProperty("--acc", album.corComplementar || "#ffffff");
  s.setProperty("--fonte-titulo", `"${album.fonteTitulo || "Quicksand"}", Quicksand, sans-serif`);
}

// 83 segundos -> "1:23"
function fmtTempo(seg) {
  const s = Math.max(0, Math.floor(seg || 0));
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
}

// "1:23" ou "83" -> 83. Texto vazio vira null.
function lerTempo(txt) {
  if (txt == null) return null;
  const t = String(txt).trim();
  if (!t) return null;
  if (t.includes(":")) {
    const [m, s] = t.split(":");
    return (parseFloat(m) || 0) * 60 + (parseFloat(s) || 0);
  }
  const n = parseFloat(t.replace(",", "."));
  return isNaN(n) ? null : n;
}

// Aceita link completo do YouTube ou só o ID de 11 caracteres.
function idYouTube(txt) {
  const t = String(txt || "").trim();
  const m = t.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([A-Za-z0-9_-]{11})/);
  if (m) return m[1];
  return /^[A-Za-z0-9_-]{11}$/.test(t) ? t : "";
}
