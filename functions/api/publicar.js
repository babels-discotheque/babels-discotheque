// POST /api/publicar
// Recebe a lista de álbuns do admin e grava data/albums.json no GitHub.
// Só funciona para usuários autenticados pelo Cloudflare Access (ver GUIA-CLOUDFLARE.md).

const json = (obj, status = 200) => new Response(JSON.stringify(obj), {
  status,
  headers: { "content-type": "application/json; charset=utf-8" }
});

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

export async function onRequestPost({ request, env }) {
  // O Access envia este cabeçalho apenas para quem fez login.
  if (!request.headers.get("Cf-Access-Authenticated-User-Email")) {
    return json({ erro: "Não autorizado" }, 401);
  }

  if (!env.GITHUB_TOKEN || !env.GITHUB_REPO) {
    return json({ erro: "Variáveis GITHUB_TOKEN ou GITHUB_REPO não configuradas no Cloudflare Pages." }, 500);
  }

  const branch = env.GITHUB_BRANCH || "main";

  let dados;
  try {
    dados = await request.json();
  } catch (e) {
    return json({ erro: "O conteúdo enviado não é JSON válido." }, 400);
  }
  if (!Array.isArray(dados)) {
    return json({ erro: "O conteúdo precisa ser uma lista de álbuns." }, 400);
  }

  const texto = JSON.stringify(dados, null, 2) + "\n";
  if (texto.length > 5_000_000) {
    return json({ erro: "O arquivo ficou grande demais." }, 413);
  }

  // Descobre a versão atual do arquivo (necessária para atualizar).
  let sha;
  const atual = await github(env, `data/albums.json?ref=${branch}`);
  if (atual.ok) {
    sha = (await atual.json()).sha;
  } else if (atual.status !== 404) {
    return json({ erro: "Não consegui ler o arquivo no GitHub." }, 502);
  }

  const r = await github(env, "data/albums.json", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      message: `Atualiza acervo (${new Date().toISOString()})`,
      content: paraBase64(new TextEncoder().encode(texto)),
      branch,
      ...(sha ? { sha } : {})
    })
  });

  if (!r.ok) {
    const detalhe = await r.text();
    return json({ erro: "O GitHub recusou a gravação.", detalhe: detalhe.slice(0, 300) }, 502);
  }
  return json({ ok: true });
}
