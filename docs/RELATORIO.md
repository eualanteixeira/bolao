# Relatório da versão 14.3

## Pedidos da 14.3

| Pedido | Como ficou |
|---|---|
| Recusar inscrição | Botão Recusar em Participações, com motivo obrigatório. Some para o grupo, fica no filtro Recusadas e pode ser desfeito |
| Valor da cota | Campo opcional no bolão. Aparece no início, junto da chave Pix, na mensagem do WhatsApp e já preenchido na inscrição |
| Reconhecer quem já participa | "Sua participação" no início do bolão, com situação e motivo de recusa, no aparelho em que a pessoa se inscreveu |

Há uma migração nova, a 0012. Aplique antes de publicar o código.

## Pedido da 14.2

Teste de usabilidade e responsividade com vários agentes. O que foi testado, corrigido e o que ficou de fora está em `TESTE-DE-USABILIDADE.md`. Não há migração nova: o banco da 14.1 funciona sem mudança.

## Pedidos da 14.1

| Pedido | Como ficou |
|---|---|
| Filial e setor da pessoa quando o bolão é de empresa | Opção “Bolão de empresa” no cadastro do bolão. Ligada, os dois campos são obrigatórios na inscrição e sugerem as grafias já usadas. Aparecem na lista, na conferência, na divisão do prêmio e no CSV |
| Voltar à tela inicial padrão depois de sair | Sair leva à tela inicial, também para quem estava vendo um bolão. O logo passa a levar para ela |
| Botão de participar na tela inicial | **Participar do bolão** pede o link recebido, aceita a mensagem inteira do WhatsApp e abre o formulário. A lista de bolões continua fora da tela pública |

O organizador também pode completar ou corrigir a filial e o setor de quem já se inscreveu.

## Pedidos da 14

| Pedido | Como ficou |
|---|---|
| Todos os nomes na lista | A opção de ocultar saiu. O nome aparece desde a inscrição, antes da conferência |
| Só o organizador vê todos os bolões | Mantido e testado: o participante só alcança o bolão do próprio link |
| Link de compartilhamento | Visível em cada bolão, com Copiar link e Enviar no WhatsApp. O participante também pode compartilhar |
| Ver o comprovante anexado | A imagem aparece antes do envio, com ampliar, trocar e remover, e de novo na confirmação |
| Nome do sistema editável | Em Ajustes. Muda no topo, na aba e na prévia do link |
| Cadastro do prêmio | Prêmio anunciado e prêmio ganho. Preenchem o rateio e mostram a parte de cada um |
| Comprovante da compra visível a todos | Aparece para o grupo assim que é anexado, sem esperar o fechamento. Aceita vários arquivos |
| Logo e nome como botão de início | Leva à visão geral do bolão ou do painel |
| Trevo mais bonito | Novo desenho no logo, no ícone da aba, no ícone do celular e na prévia do link |

## Ajustes que vieram junto

- O comprovante do Pix aparece dentro da janela de conferência do organizador.
- Fotos acima de 5 MB são reduzidas no aparelho, em vez de recusadas.
- A página pede para não aparecer em buscadores.

## Herdado das versões 13 e 13.1

Pix com ID único em todo o sistema, envio repetido sem duplicar, revalidação da chave antes de copiar, links difíceis de adivinhar, colaborador por bolão, histórico, busca no bolão inteiro, rateio exato, fechamento versionado e limite adequado a redes compartilhadas. As seis migrações originais não foram alteradas.

## Testes executados

- 36 testes de cálculo, API, migração, reinício e modo VPS (endereço público, cookie seguro, limite por visitante e cópia do banco).
- 604 verificações de tela no Chrome em 16 tamanhos, de 280 a 2.560 px, também com o celular deitado e o teclado aberto, com a jornada completa de participante e organizador, foto acima de 5 MB e arquivo inválido.
- Na 14.2, e não repetido na 14.3: Worker executado no runtime local da Cloudflare (workerd) com D1 e R2 simulados.
- Na 14.2, e não repetido na 14.3: as doze migrações de então aplicadas do zero pelo Wrangler em modo local.

## Não testado

- Publicação real, em VPS, na hospedagem original ou em conta Cloudflare.
- Construção da imagem Docker: o computador de desenvolvimento não tem Docker. O programa foi testado fora do contêiner com os mesmos ajustes.
- Aparelhos físicos, Safari, Firefox e leitores de tela.
- Migração com uma cópia do banco de produção.
- A prévia do link dentro do WhatsApp, que só existe com o site publicado.

## Proposto para depois

Consulta de recebimentos no Asaas somente para conciliação, recuperação de senha por e-mail e arquivamento de bolões antigos.
