# 📷 Álbum de fotos

Um álbum de fotos simples de rodar: você envia fotos arrastando, escolhendo ou colando (Ctrl+V), e o **mural** sorteia algumas fotos aleatórias do seu acervo e as arruma de um jeito bonito.

## O que ele faz

- **Enviar fotos**: arraste para a página, clique para escolher ou cole com Ctrl+V. Envia várias de uma vez, com barra de progresso por foto. Aceita JPG, PNG, GIF, WebP, AVIF e HEIC (até 25 MB cada, configurável).
- **Mural aleatório**: a cada sorteio, escolhe fotos aleatórias do banco e mostra em três estilos:
  - **Polaroids na mesa**: fotos espalhadas com giro, fita adesiva e data escrita à mão.
  - **Mosaico**: colunas no estilo "masonry", respeitando o formato de cada foto.
  - **Rolo de filme**: uma tira de filme que rola na horizontal.
- **Modo automático**: sorteia novas fotos a cada 9 segundos (bom para deixar numa TV ou porta-retrato).
- **Todas**: grade com todas as fotos, para ver em tela cheia (setas ← → navegam) ou apagar.
- **Senha opcional** para enviar e apagar fotos.

## Como rodar

Precisa do [Node.js](https://nodejs.org) 18 ou mais novo.

```bash
npm install
npm start
```

Abra <http://localhost:3000>.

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
- **Sorteio**: o endpoint `/api/aleatorias?n=12` embaralha todas as fotos com o algoritmo Fisher-Yates (usando aleatoriedade criptográfica) e devolve as primeiras `n`, então nunca repete foto no mesmo sorteio.
- **Interface** (`public/`): HTML, CSS e JavaScript puros, sem etapa de build.

### API

| Método   | Rota                    | Descrição                                     |
| -------- | ----------------------- | --------------------------------------------- |
| `GET`    | `/api/fotos`            | Lista todas as fotos (mais recentes primeiro) |
| `GET`    | `/api/aleatorias?n=12`  | Sorteia `n` fotos (1 a 60)                    |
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
