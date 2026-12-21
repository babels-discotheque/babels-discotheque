# Guia de configuração: Babel's Discotheque no Cloudflare Pages

Este guia cobre tudo o que falta depois de subir os arquivos no GitHub:
criar o token de acesso, conectar o projeto ao Cloudflare Pages, proteger o admin com login e testar a publicação.

Você precisa de: conta no GitHub, conta no Cloudflare (gratuita) e acesso ao repositório `babels-discotheque/babels-discotheque`.

---

## Parte 1: criar o token do GitHub

O token permite que o site grave o `data/albums.json` e envie capas para a pasta `imagens/` no repositório. Ele fica guardado no Cloudflare, e você não precisa colá-lo em nenhum arquivo.

1. No GitHub, clique na sua foto (canto superior direito) e depois em **Settings**.
2. Role até o final do menu lateral e clique em **Developer settings**.
3. Clique em **Personal access tokens** e depois em **Fine-grained tokens**.
4. Clique em **Generate new token**.
5. Preencha:
   - **Token name:** `babels-cloudflare`
   - **Expiration:** 90 days (depois você precisará renovar)
   - **Resource owner:** `babels-discotheque` (a conta/organização dona do repositório)
   - **Repository access:** marque **Only select repositories** e escolha `babels-discotheque`
6. Em **Permissions**, procure **Contents** e escolha **Read and write**. Não precisa de mais nenhuma permissão.
7. Clique em **Generate token** e **copie o token** (começa com `github_pat_`). Ele só aparece uma vez.

---

## Parte 2: criar o projeto no Cloudflare Pages (não Worker)

1. Entre em [dash.cloudflare.com](https://dash.cloudflare.com).
2. No menu lateral, clique em **Workers & Pages**.
3. Se existir algum projeto de teste antigo criado como Worker, exclua-o antes em **Settings > Delete**.
4. Clique em **Create application**, abra a aba **Pages** (ou clique no link **Looking to deploy Pages? Get started**) e escolha **Connect to Git** / **Import an existing Git repository**.
5. Autorize o Cloudflare a acessar sua conta do GitHub e selecione `babels-discotheque/babels-discotheque`.
6. Em **Project name**, escreva `babels-discotheque`. O endereço final será `babels-discotheque.pages.dev`.
7. Em **Production branch**, deixe `main`.
8. Em **Build settings**, deixe tudo em branco:
   - **Framework preset:** None
   - **Build command:** vazio
   - **Build output directory:** vazio ou `/`
9. Clique em **Save and Deploy**.

Quando terminar, abra o endereço `.pages.dev`. O acervo deve abrir vazio com a mensagem "Nenhum álbum cadastrado ainda."

---

## Parte 3: configurar as variáveis secretas

1. No projeto `babels-discotheque` (em **Workers & Pages**), clique na aba **Settings**.
2. Vá em **Environment variables** e clique em **Add variables** na seção **Production**.
3. Adicione estas três variáveis:

| Nome | Valor | Tipo |
|---|---|---|
| `GITHUB_TOKEN` | o token `github_pat_...` copiado na Parte 1 | **Secret** |
| `GITHUB_REPO` | `babels-discotheque/babels-discotheque` | Text |
| `GITHUB_BRANCH` | `main` | Text |

4. Clique em **Save**.
5. Vá na aba **Deployments**, clique nos três pontos da publicação mais recente e escolha **Retry deployment** para ativar as variáveis.

---

## Parte 4: proteger o admin com login (Cloudflare Access)

1. No painel do Cloudflare, abra **Zero Trust** no menu lateral e ative o plano **Free** (caso ainda não tenha ativado).
2. Em **Settings > Authentication > Login methods**, confirme que **One-time PIN** está ativo.
3. Vá em **Access > Applications** > **Add an application** > **Self-hosted**.
4. Preencha:
   - **Application name:** `Admin Babel's Discotheque`
   - **Session Duration:** `24 hours`
   - **Application domain:** `babels-discotheque.pages.dev`
   - **Paths protegidos:** `admin`, `admin.html` e `api/*` (se o painel aceitar apenas um caminho por aplicação, crie uma aplicação para cada caminho usando a mesma política abaixo).
5. Crie a política de acesso:
   - **Policy name:** `Só eu`
   - **Action:** `Allow`
   - **Include:** `Emails` -> informe o seu e-mail.
6. Conclua salvando a aplicação.

---

## Parte 5: testar tudo

1. **Acervo público:** abra `https://babels-discotheque.pages.dev` — deve abrir sem pedir login.
2. **Login do admin:** abra `https://babels-discotheque.pages.dev/admin` — deve pedir seu e-mail e enviar o código de acesso.
3. **Publicação e capa:** crie um álbum, envie uma capa, adicione uma faixa e clique em **Salvar e publicar**. Aguarde cerca de 1 minuto e atualize o acervo com `Ctrl+F5`.
