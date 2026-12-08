# 📷 Álbum de fotos

Um mural para fotos antigas de família. A página principal mostra **só as fotos**: a cada poucos segundos ela sorteia algumas fotos do acervo e as arruma na tela como cópias em papel espalhadas sobre uma mesa, cada uma no seu tamanho e formato original. O envio de fotos fica numa página separada, que não aparece no mural.

## As duas páginas

### Mural: `http://localhost:3000/`

- Mostra apenas as fotos, sem botões nem menus. Ideal para deixar numa TV, monitor ou tablet.
- A cada 15 segundos sorteia fotos novas, evitando repetir as que acabaram de aparecer.
- **A quantidade muda a cada sorteio** (normalmente de 3 a 6; de 2 a 4 em celular em pé). O mural testa várias combinações das fotos sorteadas e escolhe uma quantidade que o formato delas permite: fotos que ficam grandes juntas vêm em menor número, fotos que se encaixam bem vêm em maior número.
- Respeita as **dimensões de cada foto** (retrato, paisagem, quadrada, panorâmica). O tamanho na tela também varia um pouco a cada sorteio, e a arrumação (uma, duas ou mais linhas) muda de vez em quando.
- Cada foto ganha borda de papel, sombra e um leve giro, como uma cópia antiga.
- **O fundo acompanha as cores das fotos**: o mural tira a cor de cada foto e pinta o fundo com versões escuras e suaves dessas cores, mudando devagar a cada sorteio. Fotos em preto e branco ou sépia deixam o fundo num marrom acinzentado quente.
- **Espaçamento equilibrado**: o espaço que sobra é repartido entre as fotos, sem apertar nem deixar buracos grandes.
- Atalhos: **espaço** ou **→** sorteia na hora, **F** ou clique duplo entra em tela cheia. O cursor some quando o mouse fica parado.
- Dá para ajustar pela URL:
  - `/?n=3` fixa a quantidade de fotos por sorteio (1 a 12), em vez de variar
  - `/?intervalo=30` muda o tempo entre sorteios, em segundos
  - os dois juntos: `/?n=5&intervalo=20`

### Envio: `http://localhost:3000/enviar`

- Arraste fotos para a página, clique para escolher ou cole com Ctrl+V. Várias de uma vez, com barra de progresso por foto. Aceita JPG, PNG, GIF, WebP, AVIF e HEIC (até 25 MB cada, configurável).
- Aba **Todas**: grade com todas as fotos, para ver em tela cheia (setas ← → navegam) ou apagar.
- **Senha opcional** para enviar e apagar fotos (veja `ALBUM_SENHA` abaixo).

> Fotos escaneadas: quanto melhor a digitalização, mais bonito fica o mural. Não precisa cortar as fotos num tamanho padrão, o mural se adapta a qualquer formato.

## Como rodar

Precisa do [Node.js](https://nodejs.org) 18 ou mais novo.

```bash
npm install
npm start
```

Abra <http://localhost:3000> para ver o mural e <http://localhost:3000/enviar> para enviar fotos.

### Com Docker

```bash
docker build -t album-fotos .
docker run -d -p 3000:3000 -v album-dados:/data --name album album-fotos
```

As fotos ficam salvas no volume `album-dados`.

## Configuração (variáveis de ambiente)

| Variável       | Padrão    | Para que serve                                             |
| -------------- | --------- | ---------------------------------------------------------- |
| `PORT`         | `3000`    | Porta do servidor                                          |
| `DATA_DIR`     | `./data`  | Onde ficam as fotos (`fotos/`) e o banco (`fotos.json`)    |
| `ALBUM_SENHA`  | (vazio)   | Se definida, pede essa senha para enviar ou apagar fotos   |
| `MAX_MB`       | `25`      | Tamanho máximo de cada foto, em MB                         |

Exemplo: `ALBUM_SENHA=minhasenha npm start`

> Se o site ficar acessível pela internet, defina `ALBUM_SENHA`. Sem ela, qualquer pessoa com o link pode enviar ou apagar fotos.

## Como funciona

- **Servidor** (`server.js`): Node.js + Express. As fotos são salvas em disco com nome aleatório e os dados de cada uma (nome original, data, tamanho) num arquivo JSON. Sem banco de dados para instalar.
- **Sorteio**: o endpoint `/api/aleatorias?n=4` embaralha todas as fotos com o algoritmo Fisher-Yates (usando aleatoriedade criptográfica) e devolve as primeiras `n`, então nunca repete foto no mesmo sorteio. O mural manda junto as fotos da rodada anterior em `excluir`, que só voltam se faltar foto.
- **Arrumação**: o mural (`public/mural.js`) pede 10 fotos candidatas, carrega cada uma para saber suas dimensões e, para cada quantidade possível, testa combinações e divisões em linhas mantendo a proporção de cada foto. Cada arrumação ganha uma nota pela área de tela que as fotos ocupam, perdendo pontos se ficar apertada (mais de ~62% da tela) ou se uma foto ficar minúscula. Entre as boas, sorteia uma.
- **Cores do fundo**: cada foto é reduzida a 24×24 pixels num canvas para tirar a cor média (pixels com mais cor pesam mais). O fundo usa essas cores bem escurecidas e com saturação limitada.
- **Interface** (`public/`): HTML, CSS e JavaScript puros, sem etapa de build. `index.html` + `mural.js` são o mural; `enviar.html` + `enviar.js` são a página de envio.

### API

| Método   | Rota                    | Descrição                                     |
| -------- | ----------------------- | --------------------------------------------- |
| `GET`    | `/api/fotos`            | Lista todas as fotos (mais recentes primeiro) |
| `GET`    | `/api/aleatorias?n=4`   | Sorteia `n` fotos (1 a 60, padrão 5); `excluir=id1,id2` evita fotos |
| `POST`   | `/api/fotos`            | Envia fotos (multipart, campo `fotos`)        |
| `DELETE` | `/api/fotos/:id`        | Apaga uma foto                                |

## Backup

Basta copiar a pasta `data/` (ou o volume do Docker). Ela tem tudo: as fotos e o `fotos.json`.

## Testes

```bash
npm test
```

## Onde hospedar

Qualquer serviço que rode Node.js ou Docker **com disco persistente** serve: um VPS, Render ou Railway com volume, Fly.io com volume, ou um Raspberry Pi em casa. Serviços "serverless" sem disco (como Vercel) apagariam as fotos.
