# Bolão Fácil 14.3

Organizador privado de bolões de Mega-Sena. O dinheiro, os jogos e a conferência do extrato continuam sendo feitos por você, fora do sistema.

## Ver funcionando em um minuto

Instale o [Node.js](https://nodejs.org/) 24 ou superior, abra o terminal nesta pasta e rode `node local/demo.mjs`. Ele mostra um convite, um e-mail e uma senha de demonstração. Os dados são fictícios e somem ao encerrar.

## Usar com dados permanentes

1. No Windows, abra **Iniciar.cmd**. No Mac, **Iniciar.command**. Em qualquer sistema, `node local/iniciar.mjs`.
2. Acesse http://127.0.0.1:8787/ no mesmo computador.
3. Clique em **Configurar primeiro acesso** e use o código que aparece no terminal.
4. Em **Ajustes**, troque o nome do sistema, se quiser.
5. Em **Bolões**, cadastre titular, chave Pix, prazo, valor da cota e prêmio anunciado. Marque **Bolão de empresa** se cada pessoa deve informar filial e setor. Depois use **Copiar link** ou **Enviar no WhatsApp**.

A cópia local só abre neste computador. Para o grupo participar pelo celular é preciso publicar com HTTPS (veja abaixo).

## Aproveitar os dados de uma versão anterior

Feche a versão antiga e copie a pasta `dados-locais` dela para dentro desta. Ao iniciar, o sistema guarda uma cópia (`antes-da-v14.3-….sqlite`) e aplica as migrações que faltam. Vindo da 14.1 ou da 14.2, é só a 0012: a cota começa vazia e nenhuma inscrição muda. O aviso "Sua participação" só reconhece inscrições enviadas a partir da 14.3. Vindo da versão 12:

- os administradores atuais viram proprietários;
- os links antigos continuam funcionando até você clicar em **Trocar link**;
- pagamentos já confirmados continuam confirmados, com aviso de que não têm ID do Pix;
- comprovantes antigos não entram na detecção de repetidos;
- a opção **Bolão de empresa** começa desligada nos bolões que já existem. Ao ligar, complete quem já estava inscrito em **Participações → Filial e setor**.

## Passo a passo de um bolão

1. O participante abre o link, faz o Pix, anexa o comprovante, confere a imagem e escolhe seis dezenas. O nome dele aparece na lista na hora.
2. Em **Participações**, veja o comprovante, localize o crédito no extrato e informe o valor que entrou e o ID da transação Pix. Se o comprovante for igual ao de outra pessoa, ou o ID for quase igual, o sistema pede uma segunda confirmação.
   Se o Pix não entrou ou o nome é falso, use **Recusar** e escreva o motivo. A inscrição some para o grupo, continua no filtro **Recusadas** e pode voltar em **Desfazer recusa**. O sistema não devolve dinheiro.
3. Na **Calculadora**, simule os jogos que cabem na verba.
4. Depois de apostar, use **Fechamento → Registrar compra** e anexe a foto do bilhete. Todos que têm o link veem o comprovante na hora. Antes de anexar, cubra CPF, código de barras e QR Code.
5. **Fechar bolão** congela as contas e publica o resumo para o grupo.
6. Depois do sorteio, use **Prêmio** e informe quanto o bolão ganhou. Cada pessoa vê a própria parte, e você vê a lista do que pagar.

## Publicar em uma VPS com Docker

Siga [docs/INSTALAR-NA-VPS.md](docs/INSTALAR-NA-VPS.md). Banco e anexos ficam na própria VPS, em um volume do Docker, com uma cópia automática por dia. Não usa D1 nem R2.

## Publicar no Cloudflare Workers

O pacote mantém a estrutura `dist/` da hospedagem original. Troque o marcador em `.openai/hosting.json` e rode `npm run build`. Antes, faça uma cópia do banco e teste em um projeto separado.

Para uma conta Cloudflare própria, copie `wrangler.exemplo.toml` para `wrangler.toml`, crie o banco D1 e o bucket R2, preencha o ID e rode:

```
npx wrangler d1 migrations apply bolao-facil --remote
npx wrangler secret put ADMIN_SETUP_TOKEN
npx wrangler deploy
```

O comando de migrações acima é para banco novo. Em um banco que já tem as migrações 0000 a 0005, aplique somente 0006 a 0012. Vindo da 14.1 ou da 14.2, somente a 0012. Aplique as migrações antes de publicar o código novo.

## Comandos

| Objetivo | Comando |
|---|---|
| Gerar o sistema depois de editar `src/` | `npm run build` |
| Testes de cálculo, API, migração e reinício | `npm test` |
| Testes de tela (requer `npm i --no-save playwright` e `npx playwright install chromium`) | `node testes/telas.mjs` (dá para rodar em partes, veja o início do arquivo) |

Edite somente `src/` e `drizzle/` (novas migrações a partir de 0013). `worker/` e `dist/` são gerados.

## Cuidados

`dados-locais/` guarda nomes, chaves Pix e comprovantes sem criptografia. Faça cópias em local privado e nunca envie essa pasta a ninguém.
