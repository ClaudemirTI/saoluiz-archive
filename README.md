# São Luiz Archive

Portal único das aplicações da São Luiz Supermercados: login por CPF, perfis por área e filial, e registro de atividades.

## O que já existe

- **Login** com CPF e senha (`/login`)
- **Cadastro** com nome completo, data de nascimento, CPF, e-mail e senha (`/cadastro`). A conta nasce pendente.
- **Início** do portal com as aplicações
- **Usuários** (só master): aprovar cadastros, definir perfil e filiais, bloquear acesso
- **Atividades** (só master): o que cada pessoa fez no sistema

## Peças

- **Front-end:** React + Vite (esta pasta), publicado na Vercel
- **Banco e login:** Supabase, projeto `saoluiz-archive`
  - Estrutura do banco: `supabase/migrations/`
  - Função de login por CPF: `supabase/functions/login-cpf/`

## Publicar na Vercel

1. Na Vercel: **Add New → Project** e importe este repositório do GitHub.
2. Framework: **Vite** (detectado sozinho). Build: `npm run build`. Pasta de saída: `dist`.
3. Em **Environment Variables**, adicione:
   - `VITE_SUPABASE_URL` = `https://biegtsflczhvnwtuqbru.supabase.co`
   - `VITE_SUPABASE_PUBLISHABLE_KEY` = a chave pública (publishable) do projeto, a mesma do `.env.example`
4. Clique em **Deploy**. Cada mudança enviada ao GitHub publica sozinha.

## Configurar o Supabase depois do primeiro deploy

No painel do Supabase, projeto **saoluiz-archive** → **Authentication → URL Configuration**:

- **Site URL:** o endereço que a Vercel gerou (ex.: `https://saoluiz-archive.vercel.app`)
- **Redirect URLs:** o mesmo endereço seguido de `/**`

Isso faz o link de confirmação do e-mail voltar para o sistema.

## Rodar no computador (opcional)

```bash
cp .env.example .env
npm install
npm run dev
```

## Segurança

- Nunca coloque a chave **service_role** no front-end nem no repositório.
- As regras de quem vê o quê ficam no próprio banco (RLS), não só nas telas.
- Senhas nunca são enviadas por chat ou e-mail: cada pessoa define a sua no cadastro.
