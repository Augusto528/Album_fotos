# 📷 Álbum de fotos

Um mural para fotos antigas de família. A página principal mostra **só as fotos**: a cada poucos segundos ela sorteia algumas fotos do acervo e as arruma na tela como cópias em papel espalhadas sobre uma mesa, cada uma no seu tamanho e formato original, com o fundo nas cores das fotos. O envio e a organização ficam numa página separada, protegida por senha.

Feito com **Next.js + TypeScript**, hospedado na **Vercel**, com fotos e dados no **Supabase** (Storage + Postgres).

## As duas páginas

### Mural: `/`

- Mostra apenas as fotos. Ideal para deixar numa TV, monitor ou tablet.
- **Controles discretos** no canto inferior direito, que só aparecem quando o mouse se mexe (ou ao tocar a tela): ↻ sorteia outras fotos na hora, 🔈 liga/desliga o som e ⏭ pula para a próxima música.
- **Passe o mouse** numa foto para ela se endireitar e ganhar destaque; **clique** para abri-la ocupando a tela inteira (← → ou espaço navegam, Esc fecha). Enquanto uma foto está aberta, o sorteio automático espera.
- A cada 15 segundos sorteia fotos novas, evitando repetir as que acabaram de aparecer.
- **A quantidade muda a cada sorteio** (normalmente de 3 a 6; de 2 a 4 em celular em pé), conforme o formato das fotos sorteadas.
- Respeita as **dimensões de cada foto** (retrato, paisagem, quadrada, panorâmica), com borda de papel, sombra e um leve giro.
- **O fundo acompanha as cores das fotos**, em tons escuros e suaves, mudando devagar.
- Atalhos: **espaço** ou **→** sorteia na hora, **F** ou clique duplo entra em tela cheia, **M** liga/desliga o som, **N** próxima música.
- Pela URL: `/?n=3` fixa a quantidade; `/?intervalo=30` muda o tempo entre sorteios (segundos); `/?modo=cronologico` já abre no modo cronológico.
- **Dois modos**, trocados pelo botão de modo nos controles (ou tecla **C**), e lembrados no navegador:
  - **Aleatório**: sorteia fotos do álbum todo.
  - **Cronológico**: mostra os **períodos** (intervalos de anos, como 1990 – 1995) na ordem definida em `/enviar`, um de cada vez, até passar por todas as fotos do período. Os anos aparecem escritos num canto sorteado, numa faixa reservada onde nenhuma foto entra, com uma letra bonita sorteada a cada período (Cormorant, Playfair, Dancing Script ou Parisienne). Fotos sem período não aparecem nesse modo.

### Envio e organização: `/enviar`

- Pede a senha do álbum (fica lembrada por 90 dias naquele navegador).
- **Envio em massa**: arraste muitas fotos ou **pastas inteiras** (inclusive subpastas), use "Escolher fotos" / "Escolher uma pasta", ou cole com Ctrl+V. Envia 3 por vez, com barra de progresso geral.
- **Fotos repetidas são puladas** automaticamente (compara uma impressão digital de cada arquivo).
- Fotos muito grandes são reduzidas para 2048 px no maior lado antes do envio (o mural nunca mostra maior que isso e economiza espaço). Também é gerada uma miniatura para a página de envio.
- **Exclusão em massa**: clique nas fotos para selecionar, **Shift+clique** seleciona um intervalo, "Selecionar todas" (ou Ctrl+A), e apague todas de uma vez. Delete/Backspace também abre a confirmação.
- Botão ⤢ em cada foto abre a foto grande (setas ← → navegam).
- Formatos: JPG, PNG, WebP, GIF, AVIF. Fotos HEIC (iPhone) só abrem pelo Safari; em outros navegadores, converta para JPG.
- **Períodos** (para o modo cronológico): crie um período com o ano inicial e final, edite os anos, mude a ordem com ↑ ↓ (ou "Ordenar por ano") e apague (as fotos continuam no álbum, sem período).
- **Período no envio**: escolha "Período destas fotos" antes de enviar, e todas as fotos daquela leva já entram no período. Fotos repetidas enviadas com um período escolhido mudam para esse período.
- **Mudar o período de várias fotos**: selecione as fotos e use "Colocar no período…". Os botões acima da grade filtram as fotos por período.
- **Músicas do mural**: envie arquivos MP3, M4A ou OGG (até 50 MB cada), ouça e apague por ali.

## Som do mural

- Os navegadores só deixam tocar som depois de um clique ou tecla, então o som começa **desligado**. Ligue pelo botão 🔈 (ou tecla M); a escolha fica lembrada e o som volta no primeiro toque da próxima visita.
- **Sem músicas enviadas**, toca uma **trilha ambiente gerada no próprio navegador** (piano suave, caixinha de música, pads e um leve chiado de vinil), com 4 climas que se alternam a cada ~4 minutos. É composição original do código, então não tem questão de direitos autorais.
- **Com músicas enviadas**, elas tocam em ordem aleatória, com transição suave entre faixas.
- **Licenças**: envie só músicas que você pode usar publicamente, porque o site é público. Boas fontes gratuitas e calmas:
  - [Musopen](https://musopen.org/music/) — gravações em **domínio público** de Satie (Gymnopédies), Debussy (Clair de lune), Chopin (Noturnos), Schumann (Träumerei).
  - [Wikimedia Commons — áudio](https://commons.wikimedia.org/wiki/Category:Audio_files_of_classical_music) — filtre por **Public domain** ou **CC0**.
  - [Pixabay Music](https://pixabay.com/music/search/calm%20piano/) — licença Pixabay, uso livre sem atribuição.
  - Evite músicas compradas ou de streaming (Spotify, YouTube etc.): a licença delas não permite tocar num site público. Ao enviar algo com licença CC-BY, anote aqui o autor e a fonte.

## Rodar no seu computador

Precisa do [Node.js](https://nodejs.org) 22.

```bash
npm install
npm run dev
```

Abra <http://localhost:3000> (mural) e <http://localhost:3000/enviar> (envio).

Sem as variáveis do Supabase, o site roda em **modo local**: as fotos ficam na pasta `.dados/` do projeto e não precisa de senha (a menos que você defina `ALBUM_SENHA`). Bom para testar.

Para usar o Supabase também no computador, copie `.env.example` para `.env.local` e preencha.

## Publicar (Supabase + Vercel)

### 1. Supabase (fotos e dados)

1. Crie uma conta em <https://supabase.com> e um projeto novo (plano Free serve). Anote a senha do banco num lugar seguro (o site não usa, mas o Supabase pede).
2. No projeto, abra **SQL Editor → New query**, cole todo o conteúdo de [`supabase/schema.sql`](supabase/schema.sql) e clique **Run**. Isso cria as tabelas e os buckets `fotos` e `musicas`. O script pode ser rodado de novo sem perder nada (por exemplo, para ativar as músicas num projeto criado antes delas).
3. Em **Project Settings → API Keys** (ou **Data API**), copie:
   - a **Project URL** (algo como `https://abcd1234.supabase.co`);
   - a chave **secret** / **service_role**. Ela é secreta: só vai na Vercel, nunca no código nem em mensagens.

### 2. Vercel (site)

1. Entre em <https://vercel.com> com sua conta do GitHub e clique em **Add New → Project**.
2. Importe o repositório `Album_fotos`. Em **Framework Preset**, confira que está **Next.js** (o `vercel.json` do repositório já força isso).
3. Em **Environment Variables**, adicione:

   | Nome                         | Valor                                           |
   | ---------------------------- | ----------------------------------------------- |
   | `SUPABASE_URL`               | a Project URL do Supabase                       |
   | `SUPABASE_SERVICE_ROLE_KEY`  | a chave secret / service_role do Supabase       |
   | `ALBUM_SENHA`                | a senha que você quer usar para enviar e apagar |

4. Clique **Deploy**. O site fica em `https://<nome-do-projeto>.vercel.app`. Cada mudança na branch `main` publica sozinha.

> Sem `ALBUM_SENHA`, o site publicado se recusa a aceitar envios e exclusões: assim ninguém mexe no álbum por engano.

### Trazer as fotos da versão antiga

Na página `/enviar` do site novo, clique em **Escolher uma pasta** e escolha a pasta `data/fotos` da versão antiga (ou arraste a pasta). Todas são enviadas de uma vez e as repetidas são puladas.

## Limites do plano gratuito do Supabase

- **1 GB** de arquivos: com as fotos reduzidas (cerca de 300 a 800 KB cada), cabem de 1.500 a 3.000 fotos. A página `/enviar` mostra o espaço usado.
- **5 GB** de tráfego por mês. O navegador guarda as fotos já vistas (cache de 1 ano), então uma TV mostrando o mural baixa cada foto praticamente uma vez só.
- Projetos gratuitos **pausam depois de 1 semana sem nenhum acesso**. Um mural aberto ou uma visita por semana evita isso; se pausar, é só reativar no painel do Supabase.

Valores conferidos em <https://supabase.com/pricing> (dezembro de 2026).

## Como funciona

- **`app/page.tsx` + `components/Mural.tsx`**: o mural. Pede 10 fotos candidatas a `/api/aleatorias`, decide quantas mostrar com base nas dimensões guardadas no banco (sem baixar as que não vão aparecer), baixa só as escolhidas e as arruma (`lib/layout.ts`). O fundo usa a cor média de cada foto, calculada no envio (`lib/cores.ts`).
- **`app/enviar/page.tsx` + `components/PainelEnvio.tsx`**: envio e organização. O navegador prepara cada foto (`lib/imagem.ts`), pergunta ao servidor quais já existem, pede endereços de envio assinados e manda os arquivos **direto para o Supabase Storage** (fotos grandes não passam pelo servidor da Vercel, que limita o tamanho das requisições). Depois registra os dados da foto.
- **`app/api/*`**: rotas do servidor. Só `/api/aleatorias` é pública; listar, enviar e apagar exigem o cookie de sessão obtido em `/api/entrar`.
- **`lib/repo.ts`**: guarda e lê as fotos no Supabase, ou na pasta `.dados/` no modo local.
- **`lib/auth.ts`**: senha do álbum. O cookie é uma assinatura derivada da senha: trocar `ALBUM_SENHA` desconecta todo mundo.

## Testes

```bash
npm test        # testes do layout do mural e das cores
npm run lint    # checagem de tipos do TypeScript
npm run build   # build de produção
```
