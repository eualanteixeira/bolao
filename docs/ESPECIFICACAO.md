# Especificação técnica da versão 14.3

## Estrutura

| Pasta | Conteúdo |
|---|---|
| `src/comum/calculo.js` | Combinações, custo, rateio e leitura de valores. Usado pelo servidor, pela página e pelos testes. |
| `src/servidor/` | Módulos do Worker: acesso, grupos, inscrições, pagamentos, anexos, fechamento, relatórios, ajustes e rotas. |
| `src/pagina/` | HTML, CSS e JavaScript da interface. `trevo.svg` é a fonte do logo e do ícone da aba; `icone.png` aparece na tela inicial do celular e na prévia do link. |
| `drizzle/` | Migrações 0000 a 0012. As seis primeiras não foram alteradas. |
| `local/` | Adaptador SQLite, cópia permanente e demonstração. |

`scripts/montar.mjs` junta tudo em um Worker ES module sem dependências e calcula o hash do script para a política de conteúdo.

## Papéis

| Ação | Proprietário | Colaborador |
|---|---|---|
| Conferir e reverter pagamentos, recusar inscrição e desfazer a recusa, corrigir filial e setor da pessoa, ver anexos e chave pessoal, simular, registrar compras, exportar CSV | Todos os bolões | Só os permitidos |
| Criar ou editar bolão, chave Pix e prêmio, trocar link, fechar, reabrir, apagar comprovantes Pix, trocar o nome do sistema, gerir acessos, ver histórico | Sim | Não |

O participante vê somente o bolão do link que recebeu.

## Rotas

Valores em centavos, exceto `amount` de `/api/join` (reais). Datas em milissegundos UTC. Erros trazem `error`; o 429 traz `Retry-After`. Falha interna responde 500, não mais 400.

| Rota | Entrada e saída |
|---|---|
| GET `/?bolao=` | Página. Título e descrição trazem o nome do bolão e do sistema, para a prévia do link. |
| GET `/icone.png` | Ícone do trevo. |
| GET `/api/overview?bolao=` | Dados do bolão, `closed`, `quota` (centavos ou vazio), `prize_estimate`, `prize_won`, `prize_won_at`, `brand` (nome do sistema) e `now`. `company` indica bolão de empresa e traz `branches` e `sectors`, as grafias já usadas. `id` devolve a referência do link, nunca o ID interno. Sem convite, `groups` é sempre vazio. |
| GET `/api/follow?id=&offset=&limit=&status=&q=` | `people`, `matched` e totais do bolão inteiro. Em bolão de empresa, `people` traz `branch` e `sector`, e a busca também olha esses campos. |
| GET `/api/split?id=` | Todas as contribuições confirmadas em uma única consulta. |
| GET `/api/closing?id=` | Totais da última prestação de contas. |
| GET `/api/bets?id=` | Compras das apostas com valor, jogos e comprovantes, visíveis antes mesmo do fechamento. |
| GET `/api/game-receipt/ID?bolao=` | Arquivo do comprovante da aposta, para quem tem o link do bolão. |
| POST `/api/join` | Arquivo obrigatório. Em bolão de empresa, `branch` e `sector` são obrigatórios; nos outros, ignorados. Campo opcional `submission` (evita duplicar). O nome sempre aparece para o grupo. Devolve `protocol`; `repeated` em reenvio. |
| POST `/api/mine` | `group, submissions` (até 50 códigos de envio). Devolve só as inscrições daquele bolão com esses códigos: protocolo, nome, valor, dezenas, `status` (`pending`, `paid`, `rejected`) e motivo da recusa. Nunca traz a chave Pix. |
| POST `/api/reject` | `id, rejected:true, reason` recusa; `id, rejected:false` desfaz. Só pendente e com o bolão aberto. |
| POST `/api/paid` | Confirmar: `id, paid:true, received, txid, checked:true`. Responde 409 com `distinct:true` se o arquivo for o mesmo de alguém já confirmado ou se o ID diferir em até duas letras de outro usado; reenviar com `distinct:true` confirma. Reverter: `id, paid:false, reason`. |
| POST `/api/participant-place` | `id, branch, sector`. Corrige a filial e o setor de quem já se inscreveu, com registro no histórico. |
| POST `/api/plans` | Como antes. Acima da verba exige `draft:true`. |
| POST `/api/admins` | Sem `id` cria. Com `id` altera. Campos `role`, `groups`, `active`, `password`. A própria senha só muda em `/api/password`. |
| POST `/api/groups` | Só proprietário. Aceita `company` (sim ou não), `prizeEstimate` e `quota` em centavos; sem esses campos, a edição mantém o que havia. Com `seen` (dados de quando a janela abriu), responde 409 se o bolão mudou depois. |
| POST `/api/prize` | `group, estimate, won` em centavos; vazio apaga. `won` igual a 0 significa não premiado. Funciona com o bolão fechado. |
| POST `/api/settings` | `name`: nome do sistema, de 2 a 40 letras. |
| POST `/api/invite` | `id`. Gera link novo e invalida os anteriores. |
| POST `/api/purchases`, `/api/purchases/remove` | Multipart com `group, amount, games, description, receipt`; remoção com `id, reason`. |
| POST `/api/purchases/file`, `/api/purchases/file/remove` | Multipart com `purchase, receipt`; remoção com `id`. Até 20 arquivos por compra, também com o bolão fechado. |
| POST `/api/close`, `/api/reopen` | `group, acceptPending`; `group, reason`. |
| POST `/api/reveal-pix/ID` | Chave pessoal completa, com registro no histórico. |
| POST `/api/purge-receipts` | `group, confirm:"APAGAR"`. Só com bolão fechado. |
| POST `/api/password` | `current, password`. Encerra as outras sessões. |
| GET `/api/export?group=&status=&q=&tz=` | CSV para a administração. |
| POST `/api/setup`, `/api/login`, `/api/logout`; GET `/api/admin`, `/api/attachment/ID` | Preservadas. `/api/admin` respeita o papel e mascara a chave pessoal. `?ver=1` abre o anexo no navegador. |

## Dados novos

| Migração | O que acrescenta |
|---|---|
| 0006 | Convite aleatório de 128 bits, link antigo opcional, revisão e fechamento do bolão; papel, situação e bolões do administrador. |
| 0007 | Código de envio e ID do Pix com índice único, resumo do arquivo, valor recebido e quem confirmou. |
| 0008 | `audit_log`: quem fez, quando, em qual bolão e o detalhe. |
| 0009 | `purchases`, `closings` (versões congeladas) e rascunho na simulação. |
| 0010 | `app_settings` (nome do sistema), prêmio anunciado e ganho, e `purchase_files` (vários comprovantes por compra). |
| 0011 | `boloes.company` e `participants.branch` e `sector`. |
| 0012 | `boloes.quota` e `participants.rejected_at`, `rejected_by` e `rejected_reason`. |

## Regras

- **Bolão de empresa.** Cada pessoa informa filial e setor, visíveis para o grupo abaixo do nome, no painel e no CSV. Se a opção for desligada, os dados ficam guardados, mas somem da consulta do grupo.
- **Pagamento.** O ID precisa ter 32 caracteres no formato do Pix. O banco recusa o mesmo ID em duas participações confirmadas, mesmo em pedidos simultâneos. O valor que conta é o recebido.
- **Recusa.** Exige motivo, fica no histórico e não apaga nada. A recusada sai da lista, da busca, dos totais, das sugestões de filial e das pendentes do fechamento. No CSV aparece como "Recusado", com o motivo. Pagamento confirmado precisa ser revertido antes.
- **Cota.** É uma orientação: preenche o campo de valor, mas o servidor aceita outro valor.
- **Sua participação.** O aparelho guarda só os códigos aleatórios dos envios (`localStorage`, até 50). Continua funcionando depois de trocar o link. Quem usa o mesmo navegador vê a mesma informação; "Esquecer neste aparelho" apaga os códigos.
- **Rateio.** Divisão inteira com maiores restos; empate por ordem de inscrição e ID. Registros antigos privados entram agrupados, como uma linha no fim.
- **Anexos.** A página mostra a imagem antes do envio. Foto acima de 5 MB é reduzida no próprio aparelho; em comprovantes de aposta, acima de 1,5 MB. O servidor confere tipo e tamanho de novo.
- **Inscrição.** Encerra no prazo, no fechamento ou assim que o prêmio ganho é registrado, mesmo com o bolão reaberto. O rascunho do formulário fica só na aba do navegador, junto com o código do envio.
- **Prêmio.** O valor ganho tem prioridade sobre o anunciado e preenche o rateio. O sistema calcula, não paga.
- **Fechamento.** Exige valor confirmado, compra registrada e gasto dentro do confirmado. Trava pagamentos, compras, inscrições e dados do bolão. Reabrir exige motivo e gera nova versão.
- **Limites.** Por rede: 600 envios em 10 minutos. Por rede e bolão, por hora: 400 inscrições válidas e 120 inválidas. Por chave pessoal: 15 inscrições por hora. Login: 10 tentativas por conta e rede em 15 minutos.

## Limitações conhecidas

- O sistema não consulta o banco. Um ID digitado errado, mas no formato certo, é aceito.
- O sistema não detecta CPF ou código de barras na foto do bilhete. Cubra antes de anexar.
- Quem já abriu um comprovante de aposta pode manter a imagem por até 10 minutos depois de removida.
- Não há recuperação de senha por e-mail. Outro proprietário pode redefinir. Mantenha dois proprietários.
- Pix recebido sem ID de transação e dinheiro vivo não podem ser confirmados.
- A Calculadora ainda grava por cima se duas pessoas a usarem ao mesmo tempo.
- Dois arquivos diferentes do mesmo comprovante (nova captura de tela) não são marcados como repetidos. A proteção nesse caso é o ID do Pix.
- "Sua participação" não aparece em outro aparelho, em janela anônima, depois de limpar os dados do navegador nem para inscrições anteriores à 14.3.
- O painel carrega todas as participações de uma vez. É adequado para centenas ou poucos milhares.
