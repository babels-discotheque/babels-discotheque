// POST /api/capa  (multipart/form-data: campo "arquivo" e, opcional, campo "nome")
// Envia a imagem para imagens/ no GitHub e devolve o caminho para usar como capa.

const json = (obj, status = 200) => new Response(JSON.stringify(obj), {
  status,
  headers: { "content-type": "application/json; charset=utf-8" }
});

const TIPOS = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const TAMANHO_MAX = 5 * 1024 * 1024; // 5 MB

function paraBase64(bytes) {
  let bin = "";
  const pedaco = 0x8000;
  for (let i = 0; i < bytes.length; i += pedaco) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + pedaco));
  }
  return btoa(bin);
}

function github(env, caminho, init = {}) {
  return fetch(`https://api.github.com/repos/${env.GITHUB_REPO}/contents/${caminho}`, {
    ...init,
    headers: {
      "Authorization": `Bearer ${env.GITHUB_TOKEN}`,
      "Accept": "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "babels-discotheque",
      ...(init.headers || {})
    }
  });
}

function nomeSeguro(base) {
  return String(base || "")
    .replace(/\.[^.]+$/, "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export async function onRequestPost({ request, env }) {
  if (!request.headers.get("Cf-Access-Authenticated-User-Email")) {
    return json({ erro: "Não autorizado" }, 401);
  }

  if (!env.GITHUB_TOKEN || !env.GITHUB_REPO) {
    return json({ erro: "Variáveis GITHUB_TOKEN ou GITHUB_REPO não configuradas no Cloudflare Pages." }, 500);
  }

  const branch = env.GITHUB_BRANCH || "main";

  let form;
  try {
    form = await request.formData();
  } catch (e) {
    return json({ erro: "Envio inválido." }, 400);
  }

  const arquivo = form.get("arquivo");
  if (!arquivo || typeof arquivo === "string") {
    return json({ erro: "Nenhuma imagem foi enviada." }, 400);
  }
  const ext = TIPOS[arquivo.type];
  if (!ext) {
    return json({ erro: "Use uma imagem JPG, PNG ou WebP." }, 415);
  }
  if (arquivo.size > TAMANHO_MAX) {
    return json({ erro: "A imagem passa de 5 MB." }, 413);
  }

  const base = nomeSeguro(form.get("nome") || arquivo.name) || "capa";
  const nome = `${base}.${ext}`;
  const caminho = `imagens/${nome}`;

  // Se já existir uma capa com esse nome, precisamos da versão atual para substituí-la.
  let sha;
  const existente = await github(env, `${caminho}?ref=${branch}`);
  if (existente.ok) sha = (await existente.json()).sha;

  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  const r = await github(env, caminho, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      message: `Capa: ${nome}`,
      content: paraBase64(bytes),
      branch,
      ...(sha ? { sha } : {})
    })
  });

  if (!r.ok) {
    const detalhe = await r.text();
    return json({ erro: "O GitHub recusou o envio da imagem.", detalhe: detalhe.slice(0, 300) }, 502);
  }
  return json({ ok: true, caminho });
}
